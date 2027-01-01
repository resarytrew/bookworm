import { deskStore, forgetDeskBook } from "./deskStore";
import { openDB } from "idb";
import { isStatic } from "./api";
import { openDevice } from "./offlineBooks";
import { pendingErase, pendingRotation, keepProfile } from "./profile";
import { project, authorized, disconnect, loadVault, remember, savedCode } from "./privacy";
import { libraryScope, storageId } from "./storage";
import { generateKey, eraseReading } from "./remote";
import { hasPendingEdits } from "./outbox";

type Action = "all" | "history" | "book";
type Job = { project: string; kind: Action; hash?: string; next: string; paths: string[] };
export async function unfinishedErase() {
  if (!authorized()) return null;
  const raw = await (await pendingErase(libraryScope())).get();
  if (!raw) return null;
  const { kind, hash } = JSON.parse(raw) as Job;
  return { kind, hash };
}

export async function eraseRemote(kind: Action, hash?: string) {
  if (!authorized() || !navigator.onLine || hasPendingEdits() || (kind === "book" && !hash)) throw Error("Unavailable");
  await requireSingleWindow();
  const previous = savedCode();
  const scope = libraryScope();
  const id = await storageId();
  const run = async () => {
    if (await (await pendingRotation(scope)).get()) throw Error("Finish rotation");
    const queue = await openDB("bookworm-pending", 1, { upgrade(db) { db.createObjectStore("edits"); } });
    const edits = await queue.getAll("edits");
    queue.close();
    if (edits.some(e => e.library === id) || !authorized() || previous !== savedCode()) throw Error("Sync pending");
    const device = await openDevice();
    const binding = await pendingErase(scope);
    const pending = await binding.get();
    const cloud = isStatic ? await loadVault() : null;
    const job: Job = pending ? JSON.parse(pending) : {
      project, kind, hash, next: cloud ? cloud.newCode() : generateKey(previous), paths: [],
    };
    if (job.project !== project || job.kind !== kind || job.hash !== hash) throw Error("Resume prior operation");
    if (!pending && cloud) await cloud.checkErasure(previous, kind);
    if (kind !== "all") await keepProfile(scope, job.next);
    if (!authorized() || previous !== savedCode()) throw Error("Profile changed");
    if (!pending) await binding.set(JSON.stringify(job));
    if (cloud) {
      await cloud.rotateVault(previous, job.next, () => {}, async () => {}, {
        ...job, save: paths => binding.set(JSON.stringify({ ...job, paths })),
      });
    } else await eraseReading(kind, job.next, hash);
    if (!authorized() || previous !== savedCode()) throw Error("Profile changed");
    // Do not silently upload the deleted annotations again on the next launch.
    if (kind === "book") {
      for (const book of await device.list()) {
        if (book.sha256 !== hash) continue;
        await forgetDeskBook(book.id);
        const data = await device.get(book.id);
        data.annotations = [];
        data.book.lastPage = 1;
        data.book.lastOpenedAt = null;
        await device.save(data);
      }
    }
    if (!authorized() || previous !== savedCode()) throw Error("Profile changed");
    if (kind === "all") (await deskStore()).clear();
    else remember(job.next);
    binding.clear();
    if (kind === "all") disconnect();
    else location.reload();
  };
  return navigator.locks ? navigator.locks.request("bookworm.rotate", run) : run();
}

// Only application-owned stores. Do not clear other applications on a shared origin.
export async function eraseDevice() {
  await requireSingleWindow();
  for (const store of [sessionStorage, localStorage]) {
    for (const name of Object.keys(store)) {
      if (name.startsWith("bookworm.") || ["folio.key", "folio.settings"].includes(name)) store.removeItem(name);
    }
  }
  for (const name of ["bookworm-library", "bookworm-offline", "bookworm-pending", "bookworm-sources"]) {
    let absent = false;
    const db = await openDB(name, undefined, { upgrade(_db, _v, _next, tx) { absent = true; tx.abort(); } })
      .catch(error => { if (!absent) throw error; });
    if (!db) continue;
    try {
      const stores = Array.from(db.objectStoreNames);
      if (stores.length) {
        const tx = db.transaction(stores, "readwrite");
        await Promise.all([...stores.map(s => tx.objectStore(s).clear()), tx.done]);
      }
    } finally { db.close(); }
  }
  location.replace((process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/");
}

async function requireSingleWindow() {
  if (navigator.serviceWorker?.controller) {
    const channel = new MessageChannel();
    const alone = await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), 3000);
      channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data === "alone"); };
      navigator.serviceWorker.controller!.postMessage("BOOKWORM_ALONE", [channel.port2]);
    });
    channel.port1.close();
    if (!alone) throw Error("Close other windows");
  }
}
