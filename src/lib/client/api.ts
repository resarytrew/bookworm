import { forgetDeskBook } from "./deskStore";
import { readerRoute } from "./readerRoute";
import { trailKey } from "./readingTrail";
import { dismissScan, saveScanNavigation } from "./backgroundScans";
import type { BookMeta } from "../types";
import { newRevision } from "./conflicts";
import { bookHash, source, type BookStream } from "./bookSource";
import { storageError } from "./capacity";
import { valid } from "./backup";
import { openDevice, type Snapshot } from "./offlineBooks";
import { isHash } from "./reading";
import { libraryScope, remoteLibrary } from "./storage";
import { translate as tr } from "./i18n";
import * as local from "./browser";
import * as server from "./remote";

export const isStatic = process.env.NEXT_PUBLIC_BOOKWORM_STATIC === "true";
export const basePath = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";
export const readerPath = (id: string, page?: number) => readerRoute(isStatic, id, page);
export function navigate(router: { push(path: string): void }, path: string) {
  if (!navigator.onLine && navigator.serviceWorker?.controller) {
    saveScanNavigation();
    location.assign(basePath + path);
  }
  else router.push(path);
}
export { normalizeKey, libraryKey, setLibraryKey, formatKey } from "./remote";

import { approval, credential, pauseKey, loadVault, authorized, savedCode, remember, disconnect } from "./privacy";
export const setCloudCode = (code: string) => remember(code);
export const cloudCode = () => isStatic && typeof window !== "undefined" ? savedCode() || null : null;
export function switchLibrary(code?: string) {
  if (code) setCloudCode(code);
  else return disconnect();
  window.location.replace(basePath + "/");
}

type Device = Awaited<ReturnType<typeof openDevice>>;

export async function service() {
  if (!navigator.onLine) throw new Error(tr("Для этого действия нужен интернет."));
  if (!authorized()) throw Error("Sync disabled");
  const code = cloudCode();
  if (code) return (await loadVault()).currentVault(code);
  if (!isStatic) return server;
  throw new Error("No sync library");
}

const registered = new Set<string>();
async function syncTarget(device: Device, book: BookMeta) {
  const sha256 = book.sha256;
  if (!isHash(sha256)) throw new Error("Missing SHA-256");
  const remote = await service();
  if (device.scope !== libraryScope()) throw new Error("Library changed");
  const key = device.scope + "/" + sha256;
  if (!registered.has(key)) {
    await remote.ensure(sha256);
    registered.add(key);
  }
  if (device.scope !== libraryScope()) throw new Error("Library changed");
  return { remote, sha256 };
}

export function watchCloud(id: string | null, refresh: () => void, error: () => void) {
  const code = cloudCode();
  if (!authorized() || !code || !id || !remoteLibrary()) return;
  let stopped = false;
  let stop: (() => void) | undefined;
  const allowed = () => !stopped && authorized() && cloudCode() === code;
  function cancel() {
    if (stopped) return;
    stopped = true;
    window.removeEventListener("storage", changed);
    window.removeEventListener("bookworm:pause", cancel);
    window.removeEventListener("pageshow", verify);
    document.removeEventListener("visibilitychange", verify);
    stop?.();
  }
  function verify() { if (!allowed()) cancel(); }
  function changed(e: StorageEvent) {
    if (e.key === null || e.key === pauseKey || e.key === credential || e.key === approval) cancel();
  }
  window.addEventListener("storage", changed);
  window.addEventListener("bookworm:pause", cancel);
  window.addEventListener("pageshow", verify);
  document.addEventListener("visibilitychange", verify);
  void openDevice().then(device => device.get(id)).then(async ({ book }) => {
    if (!allowed() || !isHash(book.sha256)) return;
    const cloud = await loadVault();
    if (!allowed()) return;
    const v = await cloud.currentVault(code);
    if (allowed()) stop = v.watch(book.sha256, () => { if (allowed()) refresh(); }, error);
  }).catch(() => { if (allowed()) error(); });
  return cancel;
}

export const openScanCache = async (id: string, hash: string) =>
  remoteLibrary() ? (await openDevice()).scanCache(id, hash) : local.scanCache(id, hash);

export const listBooks = async () => remoteLibrary() ? (await openDevice()).list() : local.listBooks();
export async function deleteBook(id: string) {
  dismissScan(id);
  await forgetDeskBook(id, (await listBooks()).find(b=>b.id===id)?.sha256);
  await (remoteLibrary() ? (await openDevice()).remove(id) : local.deleteBook(id));
  try {
    localStorage.removeItem(trailKey(id));
    sessionStorage.removeItem(trailKey(id));
    const deskKey = trailKey("desk." + id);
    for (const store of [localStorage, sessionStorage]) {
      for (const key of Object.keys(store)) {
        if (key === deskKey || key.startsWith(deskKey + ".")) store.removeItem(key);
      }
    }
  } catch { /* Browser storage is optional. */ }
}

export async function downloadBook(book: BookMeta, progress: (p: number) => void) {
  if (!remoteLibrary()) return local.downloadBook(book, progress);
  const input = await (await openDevice()).file(book);
  progress(1);
  return input;
}

// The only file write is local. Even a disconnected import can be opened immediately.
export async function uploadBook(file: Blob | BookStream, meta: Parameters<typeof local.uploadBook>[1],
  progress: (p: number) => void) {
  try {
    return await storeBook(file, meta, progress);
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") throw storageError();
    throw error;
  }
}

async function storeBook(file: Blob | BookStream, meta: Parameters<typeof local.uploadBook>[1], progress: (p: number) => void) {
  if (!remoteLibrary()) {
    if (file instanceof Blob) return local.uploadBook(file, meta, progress);
    const parts: Blob[] = [];
    const hash = await bookHash(file, (part, offset) => {
      parts.push(new Blob([part]));
      progress((offset + part.length) / file.size);
    });
    if (hash !== meta.sha256) throw new Error(tr("Файл книги повреждён."));
    return local.uploadBook(new Blob(parts), meta, progress);
  }
  const device = await openDevice();
  if (!(file instanceof Blob) && !meta.sha256) throw new Error("Missing digest");
  const input = file instanceof Blob ? source(file) : file;
  const sha256 = meta.sha256 || await bookHash(input);
  const book: BookMeta = { createdAt: new Date().toISOString(), lastPage: 1, lastOpenedAt: null, lastDevice: "",
    ...meta, id: newRevision(), size: file.size, chunkCount: 1, sha256 };
  await device.save({ book, annotations: [] }, input, progress);
  if (navigator.onLine) return (await getBook(book.id)).book;
  return book;
}

// Serialize local snapshot changes so a slow poll never undoes a title or shelf edit.
const writes = new Map<string, Promise<unknown>>();
function update<T>(device: Device, id: string, fn: (data: Snapshot) => Promise<T>) {
  const task = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const current = await device.get(id);
    const result = await fn(current);
    await device.save(current);
    return result;
  }).finally(() => { if (writes.get(id) === task) writes.delete(id); });
  writes.set(id, task);
  return task;
}

// Passive desk previews must never trigger a sync or advance the reader.
export async function localSnapshot(id: string): Promise<Snapshot> {
  return remoteLibrary() ? (await openDevice()).get(id) : local.getBook(id);
}

export async function getBook(id: string): Promise<Snapshot> {
  if (!remoteLibrary()) return local.getBook(id);
  const device = await openDevice();
  const data = await device.get(id);
  if (!navigator.onLine || !authorized()) return data;
  try {
    const { remote, sha256 } = await syncTarget(device, data.book);
    let { progress, annotations } = await remote.getReading(sha256);
    // A restored archive may be the first source of progress for this hash.
    if (!progress.lastOpenedAt && data.book.lastOpenedAt && !data.book.lastDevice) {
      await remote.saveProgress(sha256, data.book);
      progress = data.book;
    }
    // A missing remote mark can be an interrupted migration or a previous offline copy.
    // Deletions have explicit tombstones, so absence must never erase a local annotation.
    const known = new Set(annotations.map(mark => mark.id));
    for (const mark of data.annotations) {
      if (known.has(mark.id)) continue;
      if (device.scope !== libraryScope()) throw new Error("Library changed");
      await remote.saveAnnotation(sha256, mark);
      annotations.push(mark);
    }
    const excerpts = new Map(data.annotations.map(a => [a.id, a.data]));
    annotations = annotations.filter(a => valid(a, data.book.pageCount)).map(a => {
      const old = excerpts.get(a.id);
      return old ? { ...a, data: { ...a.data, quote: old.quote, prefix: old.prefix, suffix: old.suffix } } : a;
    });
    const page = Math.min(progress.lastPage, data.book.pageCount);
    const changed = progress.lastOpenedAt && (page !== data.book.lastPage || progress.lastOpenedAt !== data.book.lastOpenedAt);
    if (!changed && JSON.stringify(annotations) === JSON.stringify(data.annotations)) return data;
    return await update(device, id, async current => {
      if (changed && current.book.lastOpenedAt === data.book.lastOpenedAt) {
        current.book.lastPage = page;
        current.book.lastOpenedAt = progress.lastOpenedAt;
        current.book.lastDevice = "sync";
      }
      if (JSON.stringify(current.annotations) === JSON.stringify(data.annotations)) current.annotations = annotations;
      return current;
    });
  } catch {
    if (device.scope !== libraryScope()) throw new Error("Library changed");
    return data;
  }
}

export async function refreshOfflineBooks(skip: Set<string>) {
  const scope = libraryScope();
  for (const book of await listBooks()) {
    if (!navigator.onLine || libraryScope() !== scope) break;
    if (!skip.has(book.id)) await getBook(book.id);
  }
  window.dispatchEvent(new Event("bookworm:synced"));
}

export async function patchBook(id: string, patch: Record<string, unknown>) {
  if (!remoteLibrary()) return local.patchBook(id, patch);
  const device = await openDevice();
  if (typeof patch.lastPage === "number") {
    const { book } = await device.get(id);
    const { remote, sha256 } = await syncTarget(device, book);
    const progress = { lastPage: patch.lastPage, lastOpenedAt: new Date().toISOString() };
    await remote.saveProgress(sha256, progress);
    patch = { ...progress, lastDevice: "" };
  }
  return update(device, id, async data => {
    const { sha256 } = data.book;
    data.book = { ...data.book, ...patch, id, sha256 };
    return { book: data.book };
  });
}

async function target(id: string) {
  const device = await openDevice();
  return syncTarget(device, (await device.get(id)).book);
}
export async function annotationHistory(id: string, aid: string) {
  if (!remoteLibrary()) return local.annotationHistory(id, aid);
  const { remote, sha256 } = await target(id);
  return remote.annotationHistory(sha256, aid);
}
export async function importVersion(id: string, ...args: ParametersAfterId<typeof local.importVersion>) {
  if (!remoteLibrary()) return local.importVersion(id, ...args);
  const { remote, sha256 } = await target(id);
  return remote.importVersion(sha256, ...args);
}
type ParametersAfterId<F> = F extends (id: string, ...args: infer A) => unknown ? A : never;
export async function saveAnnotation(id: string, ...args: ParametersAfterId<typeof local.saveAnnotation>) {
  if (!remoteLibrary()) return local.saveAnnotation(id, ...args);
  const device = await openDevice();
  const { remote, sha256 } = await syncTarget(device, (await device.get(id)).book);
  const result = await remote.saveAnnotation(sha256, ...args);
  if (result === "write" || result === "skip") {
    const [mark] = args;
    await update(device, id, async data => {
      data.annotations = [...data.annotations.filter(a => a.id !== mark.id), mark];
    });
  }
  return result;
}
