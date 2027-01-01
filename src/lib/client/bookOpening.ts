import { downloadBook, getBook } from "./api";
import { bookHash } from "./bookSource";
import { libraryScope } from "./storage";
import { translate } from "./i18n";

type Snapshot = Awaited<ReturnType<typeof getBook>>;

async function readFile(id: string, snapshot?: Snapshot) {
  const data = snapshot ?? await getBook(id);
  const input = await downloadBook(data.book, () => {});
  const hash = crypto.subtle ? await bookHash(input) : "";
  if (data.book.sha256 && hash && data.book.sha256 !== hash)
    throw new Error(translate("Файл книги повреждён."));
  return { data, input, hash };
}

async function prepare(id: string, snapshot?: Snapshot) {
  const [file, { PageStore }, { BookScene }] = await Promise.all([
    readFile(id, snapshot), import("./pageStore"), import("../three/BookScene"),
  ]);
  return { ...file, PageStore, BookScene };
}

// One short-lived handoff between routes. Never cache a file across library changes.
let pending: {
  id: string;
  scope: string;
  result: ReturnType<typeof prepare>;
  expiry: number;
  frame?: HTMLCanvasElement;
  lit?: boolean;
} | undefined;

export function startOpening(id: string) {
  const result = prepare(id);
  clearTimeout(pending?.expiry);
  const expiry = window.setTimeout(() => { pending = undefined; }, 15000);
  pending = { id, scope: libraryScope(), result, expiry };
  // The reader reports failures even if the request rejects during the shelf animation.
  void result.catch(() => {});
}

// The WebGL drawing buffer is only valid in the frame that rendered the cover.
export function keepCover(id: string, source: HTMLCanvasElement, lit: boolean) {
  if (pending?.id !== id) return;
  const frame = document.createElement("canvas");
  frame.width = source.clientWidth;
  frame.height = source.clientHeight;
  frame.getContext("2d")?.drawImage(source, 0, 0, frame.width, frame.height);
  pending.frame = frame;
  pending.lit = lit;
}

export function showCover(id: string, host: HTMLElement) {
  if (pending?.id !== id || pending.scope !== libraryScope() || !pending.frame) return;
  if (host.parentElement) host.parentElement.dataset.lit = String(pending.lit);
  host.appendChild(pending.frame);
}

export function openFromShelf(id: string, snapshot?: Snapshot) {
  const entry = pending;
  clearTimeout(entry?.expiry);
  pending = undefined;
  return entry?.id === id && entry.scope === libraryScope() ? entry.result : prepare(id, snapshot);
}
