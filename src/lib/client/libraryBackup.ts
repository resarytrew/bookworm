import { deskStore } from "./deskStore";
import { decodeDesks, deskPositions, hasDeskContent, mapDesks, mergeDesks, remapDesk } from "./deskState";
import { type Annotation, type BookMeta, MAX_FILE_SIZE } from "../types";
import { bookHash } from "./bookSource";
import { checkSpace, warnMobile } from "./capacity";
import { isHash } from "./reading";
import { archiveWriter, archiveReader } from "./archiveFile";
import { canonical, fingerprint, portable, valid } from "./backup";
import { annotationHistory, cloudCode, downloadBook, getBook, importVersion, isStatic, libraryKey,
  listBooks, saveAnnotation, uploadBook } from "./api";
import { remoteLibrary } from "./storage";
import { createJournal } from "./journal";
import { findByContent } from "./matching";
import { DEFAULT_SETTINGS, localSettings, sanitize, saveLocalSettings, type Settings } from "./settings";
import type { NoteVersion } from "./conflicts";
import { translate as tr } from "./i18n";

type Progress = (current: number, total: number, title: string) => void;
type Entry = {
  book: BookMeta;
  marks: Annotation[];
  history: NoteVersion[];
  preferences: Partial<Settings>;
  position: unknown;
};
const prefs = "bookworm.preferences.", focus = "bookworm.sheet.";
const identity = () => isStatic ? cloudCode() ?? "browser" : libraryKey();
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
const snapshot = (a: NoteVersion) => ({ ...portable(a), ...(a.draft ? { draft: true } : {}) });

// Keep only known reader preferences. Connection codes and device credentials never enter the archive.
function preferences(value: Partial<Settings>) {
  const clean = sanitize(value);
  return Object.fromEntries([...Object.keys(DEFAULT_SETTINGS), "reducedMotion", "morningScene"].filter(k =>
    Object.hasOwn(value, k)).map(k => [k, clean[k as keyof Settings]]));
}

function validCover(value: unknown) {
  return typeof value === "string" && value.length <= 300000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value);
}

function checkEntry(entry: Entry) {
  const { book: b, marks, history } = entry;
  if ((b?.format != null && !["epub", "fb2", "pdf", "txt", "cbz"].includes(b.format)) ||
      (b?.linkedHashes != null && (!Array.isArray(b.linkedHashes) || b.linkedHashes.length > 4 ||
        !b.linkedHashes.every(isHash) || b.linkedHashes.includes(b.sha256!))) ||
      (b?.preferredHash != null && (!isHash(b.preferredHash) || !b.linkedHashes?.includes(b.preferredHash))))
    throw new Error(tr("Некорректные данные книги"));
  if (b?.coverJpeg != null && !validCover(b.coverJpeg)) throw new Error(tr("Некорректные данные книги"));
  if (b?.catalogHistory != null && (!Array.isArray(b.catalogHistory) || b.catalogHistory.length > 5 ||
      b.catalogHistory.some(change => !date(change?.date) || !/^\/books\/OL\d+M$/.test(change.source) ||
        !Array.isArray(change.fields) || change.fields.some(field =>
          !["title", "author", "coverJpeg", "isbn", "publisher", "published", "language", "description"].includes(field?.key) ||
          [field.before, field.after].some(v => typeof v !== "string" || (field.key === "coverJpeg" && !!v && !validCover(v)))))))
    throw new Error(tr("Некорректные данные книги"));
  if (b?.publication != null && (typeof b.publication !== "object" || Array.isArray(b.publication) ||
      Object.values(b.publication).some(v => typeof v !== "string"))) throw new Error(tr("Некорректные данные книги"));
  if (!b || typeof b.title !== "string" || !b.title.trim() || typeof b.author !== "string" ||
      typeof b.lastDevice !== "string" || typeof (b.shelf ?? "") !== "string" ||
      typeof (b.series ?? "") !== "string" || (b.seriesIndex != null && !Number.isFinite(b.seriesIndex)) ||
      [b.collections, b.genres, b.tags].some(list => list != null &&
        (!Array.isArray(list) || !list.every(value => typeof value === "string"))) ||
      typeof b.color !== "string" || !/^#[a-f0-9]{6}$/i.test(b.color) ||
      !Number.isSafeInteger(b.pageCount) || b.pageCount < 1 || !Number.isSafeInteger(b.lastPage) ||
      b.lastPage < 1 || b.lastPage > b.pageCount || !date(b.createdAt) ||
      (b.lastOpenedAt != null && !date(b.lastOpenedAt)) || (b.archivedAt != null && !date(b.archivedAt)) ||
      !Number.isSafeInteger(b.size) || b.size < 1 || b.size > MAX_FILE_SIZE ||
      !Array.isArray(marks) || !marks.every(a => valid(a, b.pageCount))) throw new Error(tr("Некорректные данные книги"));
  const types = new Map(marks.map(a => [a.id, a.type]));
  if (types.size !== marks.length || !Array.isArray(history) ||
      !history.every(a => valid(a, b.pageCount) && types.get(a.id) === a.type)) throw new Error(tr("Некорректная заметка"));
  preferences(entry.preferences);
}

async function versions(id: string, marks: Annotation[]) {
  const result: NoteVersion[] = [];
  // Firestore records changes to all annotation types. Other stores usually have only note versions.
  for (let i = 0; i < marks.length; i += 6) {
    const batch = await Promise.all(marks.slice(i, i + 6).map(a => annotationHistory(id, a.id)));
    for (const records of batch) result.push(...records.map(snapshot));
  }
  return result;
}

export async function exportLibrary(password: string, progress: Progress) {
  const owner = identity();
  const books = await listBooks();
  const savedDesk = await (await deskStore()).read();
  if (!books.length && !hasDeskContent(savedDesk)) throw new Error(tr("Библиотека пуста"));
  const ids = new Map(books.map(b => [b.id, b.id]));
  const desk = savedDesk ? mapDesks(savedDesk, state => remapDesk(state, ids)) : undefined;
  const writer = await archiveWriter(password, !!desk);
  const settings = preferences(localSettings());
  await writer.json({ count: books.length, settings, desk, lamp: localStorage.getItem("bookworm.shelf.lamp") !== "off" });
  for (const [i, item] of books.entries()) {
    if (identity() !== owner) throw new Error(tr("Библиотека изменилась. Обновите страницу."));
    progress(i, books.length, item.title);
    const { book, annotations } = await getBook(item.id);
    const { edits } = await createJournal(item.id, () => {}, () => {});
    if (edits.length) throw new Error(tr("Откройте «{0}» и дождитесь сохранения пометок.", item.title));
    const history = await versions(item.id, annotations);
    const input = await downloadBook(book, () => {});
    const sha256 = book.sha256 || await bookHash(input);
    const entry: Entry = {
      book: { ...book, sha256, formatSource: undefined }, marks: annotations.map(portable), history,
      preferences: preferences(JSON.parse(localStorage.getItem(prefs + book.id) ?? "{}")),
      position: JSON.parse(localStorage.getItem(focus + (book.sha256 || book.id)) ?? "null"),
    };
    checkEntry(entry);
    await writer.json(entry);
    const digest = await bookHash(input, async (part, offset) => {
      await writer.append(part);
      progress(i + (offset + part.length) / book.size, books.length, book.title);
    });
    if (digest !== sha256) throw new Error(tr("Файл книги повреждён."));
  }
  if (identity() !== owner) throw new Error(tr("Библиотека изменилась. Обновите страницу."));
  return writer.finish();
}

async function addVersions(id: string, history: NoteVersion[], existing: NoteVersion[]) {
  const known = new Set(existing.map(canonical));
  for (const a of history) {
    const value = snapshot(a);
    const json = canonical(value);
    if (known.has(json)) continue;
    const hex = await fingerprint(new TextEncoder().encode(json));
    const key = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20,32)].join("-");
    await importVersion(id, key, value);
    known.add(json);
  }
}

export async function inspectLibrary(file: Blob, password: string, progress: Progress) {
  const owner = identity();
  const cursor = await archiveReader(file, password);
  const reader = cursor();
  const { count, settings, lamp, desk: rawDesk } = await reader.json();
  if (!reader.withDesk && rawDesk !== undefined) throw Error("Invalid desk version");
  const desk = reader.withDesk ? decodeDesks(rawDesk) : undefined;
  const positions = deskPositions(desk);
  const found = new Set<string>();
  if (!Number.isSafeInteger(count) || count < (hasDeskContent(desk) ? 0 : 1) || count > file.size / 40 || typeof lamp !== "boolean")
    throw new Error("Invalid library");
  const defaults = sanitize(preferences(settings));
  let annotations = 0, archived = 0, largest = 0;
  for (let i = 0; i < count; i++) {
    const entry: Entry = await reader.json();
    checkEntry(entry);
    const position = positions.get(entry.book.id);
    if (position !== undefined) {
      if (found.has(entry.book.id) || position > entry.book.pageCount) throw Error("Invalid desk position");
      found.add(entry.book.id);
    }
    progress(i, count, entry.book.title);
    const { size, sha256 } = entry.book;
    largest = Math.max(largest, size);
    const hash = await bookHash({ size, parts: reader.parts(size) }, (part, offset) => {
      progress(i + (offset + part.length) / size, count, entry.book.title);
    });
    if (hash !== sha256) throw new Error("Invalid file");
    annotations += entry.marks.length;
    if (entry.book.archivedAt) archived++;
  }
  reader.finish();
  if (positions.size !== found.size) throw Error("Missing desk book");

  async function restore(includeSettings: boolean, report: Progress, includeDesks = true) {
    warnMobile(largest);
    const source = cursor();
    await source.json();
    const books = await listBooks();
    const restoredIds = new Map<string, string>();
    let added = 0, merged = 0, conflicts = 0, imported = 0;
    for (let i = 0; i < count; i++) {
      if (identity() !== owner) throw new Error("Library changed");
      const { book, marks, history, preferences: overrides, position }: Entry = await source.json();
      const { title, author, pageCount, color, shelf, lastPage, lastOpenedAt, createdAt, sha256 } = book;
      report(i, count, title);
      const input = { size: book.size, parts: source.parts(book.size) };
      let dest = await findByContent(books, sha256!, book.size);
      let existing: Annotation[] = [];
      if (dest) {
        if (await bookHash(input) !== sha256) throw new Error("Invalid file");
        if (dest.pageCount !== pageCount) throw new Error("Different edition");
        existing = (await getBook(dest.id)).annotations;
        merged++;
      } else {
        const { collections, series, seriesIndex, genres, tags } = book;
        const meta = { title, author, pageCount, color, shelf: shelf ?? "", sha256, lastPage, lastDevice: "",
          collections, series, seriesIndex, genres, tags, publication: book.publication, coverJpeg: book.coverJpeg,
          catalogHistory: book.catalogHistory, format: book.format,
          linkedHashes: book.linkedHashes, preferredHash: book.preferredHash,
          lastOpenedAt, createdAt, ...(book.archivedAt ? { archivedAt: book.archivedAt } : {}) };
        await checkSpace(book.size);
        dest = await uploadBook(input, meta, p => report(i + p * .7, count, title));
        if (remoteLibrary()) existing = (await getBook(dest.id)).annotations;
        books.push(dest);
        added++;
        if (includeSettings) {
          localStorage.setItem(prefs + dest.id, JSON.stringify(preferences(overrides)));
          if (position) localStorage.setItem(focus + sha256, JSON.stringify(position));
        }
      }
      restoredIds.set(book.id, dest.id);
      const known = new Map(existing.map(a => [a.id, a]));
      for (const a of marks) {
        const old = known.get(a.id);
        if (old) {
          if (canonical(portable(old)) !== canonical(portable(a))) conflicts++;
          continue;
        }
        const action = await saveAnnotation(dest.id, portable(a));
        if (action === "write") imported++;
        else if (action !== "skip") conflicts++;
      }
      if (history.length) await addVersions(dest.id, history.filter(a => !known.has(a.id) || known.get(a.id)?.type === a.type),
        await versions(dest.id, existing));
    }
    source.finish();
    if (identity() !== owner) throw Error("Library changed");
    let desksAdded = 0;
    if (desk && includeDesks) {
      const store = await deskStore();
      const incoming = mapDesks(desk, state => remapDesk(state, restoredIds));
      const merge = async () => {
        const local = await store.read();
        const next = mergeDesks(local, incoming, tr("Мой стол"));
        desksAdded = next.desks.length - (local?.desks.length ?? 0);
        if (desksAdded) await store.write(next);
      };
      if (navigator.locks) await navigator.locks.request(store.name, { ifAvailable: true }, lock => {
        if (!lock) throw new DOMException(tr("Стол открыт в другой вкладке."), "AbortError");
        return merge();
      });
      else await merge();
    }
    if (includeSettings) {
      if (identity() !== owner) throw Error("Library changed");
      saveLocalSettings(defaults);
      localStorage.setItem("bookworm.shelf.lamp", lamp ? "on" : "off");
    }
    return { added, merged, conflicts, imported, desksAdded };
  }
  return { count: count as number, annotations, archived, withDesk: reader.withDesk, restore };
}
