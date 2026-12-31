import { openDB } from "idb";
import { isStatic, patchBook, saveAnnotation, getBook as readSnapshot, refreshOfflineBooks } from "./api";
import { Outbox, overlay, type Edit } from "./outbox";
import { libraryScope, owner as identity, remoteLibrary, storageId } from "./storage";
import { deviceSeed } from "./profile";

import { authorized } from "./privacy";
const connect = () => openDB("bookworm-pending", 1, { upgrade(db) { db.createObjectStore("edits"); } });
let connection: ReturnType<typeof connect> | undefined;
const pending = () => connection ??= connect();
const text = new TextEncoder();

export async function createJournal(id: string, status: (failed: boolean, unsafe: boolean) => void, saved: (stamp: string) => void) {
  const owner = identity();
  const seed = remoteLibrary() ? await deviceSeed(libraryScope()) : owner;
  const scope = [isStatic ? "site" : "server", id, seed].join("/");
  // Plain HTTP self-hosting lacks Web Crypto. Never store a library code or
  // plaintext remote notes in the journal in that case.
  const durable = owner === "browser" || !!crypto.subtle;
  const secret = owner === "browser" || !durable ? null : await crypto.subtle.digest("SHA-256", text.encode(scope));
  const key = secret && await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const prefix = secret ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", secret))).join(".") : scope;
  const db = pending();
  const library = key && await storageId();
  const versions = new Map<string, string>();
  const address = (name: string) => [prefix, name];
  const journal = {
    durable,
    async put(edit: Edit) {
      if (!durable) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const record = key ? { library, id, iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key,
        text.encode(JSON.stringify(edit))) } : edit;
      await (await db).put("edits", record, address(edit.key));
      if (key) versions.set(edit.key, iv.join("."));
    },
    async remove(name: string) {
      if (!durable) return;
      const tx = (await db).transaction("edits", "readwrite");
      const row = await tx.store.get(address(name));
      // A late reply from another tab must not clear a newer edit.
      if (!key || row?.iv.join(".") === versions.get(name)) await tx.store.delete(address(name));
      await tx.done;
      versions.delete(name);
    },
  };
  // A large JSON restore may contain thousands of strokes. Bound the number
  // of simultaneous requests without blocking the local journal.
  const waiters: (() => void)[] = [];
  let slots = 6;
  const send = async ({ value, bases, restore }: Edit) => {
    if (owner !== identity()) throw new Error("Library changed");
    if (typeof value === "number") {
      const { book } = await patchBook(id, { lastPage: value });
      saved([book.lastPage, book.lastDevice].join("|"));
      return undefined;
    }
    // Replay old unversioned deletions conservatively.
    if (!value) return "rejected" as const;
    return saveAnnotation(id, value, bases, restore);
  };
  const queue = new Outbox(journal, async edit => {
    if (slots) slots--;
    else await new Promise<void>(resolve => waiters.push(resolve));
    try {
      return await send(edit);
    } finally {
      const next = waiters.shift();
      if (next) next();
      else slots++;
    }
  }, (failed, unsafe) => status(failed, unsafe || !durable), () => owner === "browser" || authorized());
  const range = IDBKeyRange.bound(address(""), address("\uffff"));
  const rows = durable ? await (await db).getAll("edits", range) : [];
  const edits: Edit[] = await Promise.all(rows.map(async row => key
    ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv }, key, row.data)))
    : row));
  if (key) edits.forEach((edit, i) => versions.set(edit.key, rows[i].iv.join(".")));
  async function replay() {
    for (const edit of edits) {
      const row = await (await db).get("edits", address(edit.key));
      if (!row || row.iv.join(".") !== versions.get(edit.key)) continue;
      await send(edit);
      await journal.remove(edit.key);
    }
    if (edits.length) await readSnapshot(id);
  }
  return { queue, edits, replay };
}

// The offline shelf and notebook should include edits that have not reached the server.
export async function withPending(data: Awaited<ReturnType<typeof readSnapshot>>) {
  if (!remoteLibrary()) return data;
  const { edits } = await createJournal(data.book.id, () => {}, () => {});
  const page = edits.find(edit => edit.key === "page");
  if (typeof page?.value === "number") {
    data.book.lastPage = page.value;
    if (page.at) data.book.lastOpenedAt = page.at;
  }
  data.annotations = overlay(data.annotations, edits);
  return data;
}

// Replay journals for closed books, including after a cold start on the shelf.
let syncing = false;
export async function syncClosedBooks(refreshCopies = false) {
  if (!authorized() || syncing || !navigator.onLine || !remoteLibrary() || !crypto.subtle) return;
  syncing = true;
  try {
    const library = await storageId();
    const rows = await (await pending()).getAll("edits");
    const ids = new Set<string>(rows.filter(r => r.library === library).map(r => r.id));
    let failed = false;
    const active = new URLSearchParams(location.search).get("id") ?? location.pathname.split("/").pop();
    for (const id of ids) {
      if (active === id) continue;
      try {
        if (library !== await storageId()) break;
        const journal = await createJournal(id, () => {}, () => {});
        await journal.replay();
        window.dispatchEvent(new Event("bookworm:synced"));
      } catch { failed = true; }
    }
    if (active) ids.add(active);
    if (refreshCopies) await refreshOfflineBooks(ids).catch(() => {});
    return failed;
  } finally { syncing = false; }
}
