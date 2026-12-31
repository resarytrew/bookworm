import { openPdf, readOutline } from "./pdf";
import { translate as tr } from "./i18n";
import type { BookSource } from "./bookSource";
import { paginate, type Block, type Picture } from "./flow";
import { labels, volume, type BookDetails } from "./classification";

function invalid(): never {
  throw new Error(tr("Не удалось прочитать содержимое книги."));
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1251").decode(bytes); }
}

function xml(text: string) {
  const doc = new DOMParser().parseFromString(text.replace(/&nbsp;/g, " "), "application/xml");
  if (doc.querySelector("parsererror")) invalid();
  return doc;
}

const elements = (root: Document | Element, tag: string) =>
  Array.from(root.getElementsByTagNameNS("*", tag));
const value = (root: Document | Element, tag: string) =>
  elements(root, tag)[0]?.textContent?.trim() ?? "";
const imageName = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;

// Only extract text and embedded illustrations. Never mount book markup in the app.
function content(root: Element, picture: (src: string) => Picture | undefined, blocks: Block[]) {
  let buffer = "";
  function flush(heading: boolean) {
    const text = buffer.trim();
    if (text) blocks.push({ text, heading });
    buffer = "";
  }
  function walk(el: Element, heading = false) {
    const tag = el.localName.toLowerCase();
    if (/^(script|style|head|binary|iframe|object|noscript)$/.test(tag)) return;
    const separate = /^(p|div|section|article|br|li|tr|title|subtitle|h[1-6]|v|blockquote|pre|figcaption|empty-line)$/.test(tag);
    if (separate) flush(heading);
    heading ||= /^(title|subtitle|h[1-6])$/.test(tag);
    if (tag === "image" || tag === "img") {
      const src = el.getAttribute("src") || el.getAttributeNS("http://www.w3.org/1999/xlink", "href") || el.getAttribute("href");
      const image = src && picture(src);
      if (image) { flush(heading); blocks.push({ image }); }
      else buffer += el.getAttribute("alt") ?? "";
      return;
    }
    if (tag === "td" || tag === "th") buffer += " ";
    for (const node of el.childNodes) {
      if (node instanceof Element) walk(node, heading);
      else if (node.nodeType === 3 || node.nodeType === 4) buffer += node.textContent;
    }
    if (separate) flush(heading);
  }
  walk(root);
  flush(false);
}

function fb2(text: string, blocks: Block[]) {
  const doc = xml(text);
  const info = elements(doc, "title-info")[0] ?? doc.documentElement;
  const author = elements(info, "author").map(a =>
    ["first-name", "middle-name", "last-name"].map(k => value(a, k)).filter(Boolean).join(" ") || value(a, "nickname")
  ).join(", ");
  const pictures = new Map(elements(doc, "binary").map(el => ["#" + el.getAttribute("id"), el]));
  const picture = (src: string) => {
    const data = pictures.get(src)?.textContent;
    if (data) {
      const image = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]);
      return () => createImageBitmap(image);
    }
  };
  for (const el of [...elements(info, "coverpage"), ...elements(doc, "body")]) {
    blocks.push({ break: true });
    content(el, picture, blocks);
  }
  const sequence = elements(info, "sequence")[0];
  return { title: value(info, "book-title"), author,
    series: sequence?.getAttribute("name")?.trim(), seriesIndex: volume(sequence?.getAttribute("number")),
    genres: labels(elements(info, "genre").map(el => el.textContent ?? "")),
    tags: labels([value(info, "keywords")]) };
}

// Calibre writes the same package metadata to metadata.opf and EPUB files.
export function packageDetails(pkg: Document): BookDetails {
  const root = elements(pkg, "metadata")[0] ?? pkg;
  const meta = elements(root, "meta");
  const calibre = (name: string) => meta.find(el => el.getAttribute("name") === "calibre:" + name)
    ?.getAttribute("content")?.trim();
  const group = meta.find(el => el.getAttribute("property") === "belongs-to-collection");
  const position = meta.find(el => el.getAttribute("property") === "group-position" &&
    (!group?.id || el.getAttribute("refines") === "#" + group.id));
  const identifiers = elements(root, "identifier");
  const byScheme = (scheme: string) => identifiers.find(el =>
    Array.from(el.attributes).some(a => a.localName === "scheme" && a.value.toLowerCase() === scheme)
    || el.id.toLowerCase() === scheme || el.textContent?.toLowerCase().startsWith("urn:" + scheme + ":")
  )?.textContent?.trim().replace(/^urn:(uuid|isbn):/i, "");
  return {
    publication: {
      identifier: byScheme("uuid") || value(root, "identifier"), isbn: byScheme("isbn"),
      publisher: value(root, "publisher"), language: value(root, "language"),
      description: value(root, "description").slice(0, 8000), published: value(root, "date"),
      updated: meta.find(el => el.getAttribute("property") === "dcterms:modified")?.textContent?.trim()
        || calibre("timestamp"),
    },
    title: value(root, "title"),
    author: elements(root, "creator").map(el => el.textContent?.trim()).filter(Boolean).join(", "),
    series: calibre("series") || group?.textContent?.trim(),
    seriesIndex: volume(calibre("series_index") || position?.textContent),
    tags: labels(elements(root, "subject").map(el => el.textContent ?? "")),
  };
}

function relative(path: string, href: string) {
  const base = path.split("/").map(encodeURIComponent).join("/");
  const url = new URL(href, new URL(base, "https://book.invalid/"));
  return decodeURIComponent(url.pathname.slice(1));
}

async function archive(input: BookSource, blocks: Block[], expected?: string) {
  const { Reader, ZipReader, BlobWriter, Uint8ArrayWriter } = await import("@zip.js/zip.js/lib/zip-core-native.js");
  const MiB = 1024 * 1024;
  function tooLarge(): never { throw new Error(tr("Слишком большой объём данных в архиве.")); }
  const reader = new Reader(input);
  reader.size = input.size;
  reader.readUint8Array = (offset, length) => {
    // This also bounds allocations for the central directory itself.
    if (length > 16 * MiB) tooLarge();
    return input.read(offset, length);
  };
  const zip = new ZipReader(reader, { useWebWorkers: false, checkSignature: true });
  const files = new Map<string, import("@zip.js/zip.js").FileEntry>();
  let size = 0, count = 0;
  for await (const entry of zip.getEntriesGenerator()) {
    if (++count > 12000 || !Number.isSafeInteger(entry.uncompressedSize) ||
        (size += entry.uncompressedSize) > 1024 * MiB) tooLarge();
    if (entry.directory || entry.filename.startsWith("__MACOSX/")) continue;
    if (entry.encrypted) invalid();
    files.set(entry.filename, entry);
  }
  // Pagination keeps text, but only references illustrations. Serialize image
  // extraction even when the renderer prefetches both sides of a spread.
  let pending = Promise.resolve();
  function picture(path: string): Picture | undefined {
    const entry = files.get(path);
    if (!entry) return;
    if (entry.uncompressedSize > 64 * MiB) tooLarge();
    return () => {
      const next = pending.then(async () => createImageBitmap(await entry.getData(new BlobWriter())));
      pending = next.then(() => {}, () => {});
      return next;
    };
  }
  let markup = 0;
  async function documentAt(path: string) {
    const entry = files.get(path);
    if (!entry) invalid();
    if (entry.uncompressedSize > 16 * MiB || (markup += entry.uncompressedSize) > 64 * MiB) tooLarge();
    return xml(decode(await entry.getData(new Uint8ArrayWriter())));
  }

  const container = "META-INF/container.xml";
  if (!files.has(container)) {
    if (expected === "epub") invalid();
    const names = [...files.keys()].filter(name => imageName.test(name))
      .sort(new Intl.Collator("en", { numeric: true }).compare);
    for (const name of names) blocks.push({ image: picture(name)! });
    return { title: "", author: "", format: "cbz" };
  }
  if (expected === "cbz") invalid();
  const fullPath = elements(await documentAt(container), "rootfile")[0]?.getAttribute("full-path");
  if (!fullPath) invalid();
  // The container stores a relative URL. Fall back to the literal ZIP name
  // for books that used an unescaped path.
  let path = fullPath;
  try {
    const decoded = relative("", fullPath);
    if (files.has(decoded)) path = decoded;
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  const pkg = await documentAt(path);
  const manifest = new Map(elements(pkg, "item").map(el =>
    [el.getAttribute("id"), relative(path, el.getAttribute("href") ?? "")]));
  const coverId = elements(pkg, "meta").find(el => el.getAttribute("name") === "cover")?.getAttribute("content");
  const coverItem = elements(pkg, "item").find(el => el.getAttribute("properties")?.split(/\s+/).includes("cover-image"));
  const coverPath = manifest.get(coverItem?.getAttribute("id") || coverId || "");
  const cover = coverPath ? picture(coverPath) : undefined;
  for (const item of elements(pkg, "itemref")) {
    if (item.getAttribute("linear") === "no") continue;
    const file = manifest.get(item.getAttribute("idref"));
    if (!file || !files.has(file)) invalid();
    blocks.push({ break: true });
    if (imageName.test(file)) {
      blocks.push({ image: picture(file)! });
      continue;
    }
    const chapter = await documentAt(file);
    const body = elements(chapter, "body")[0] ?? chapter.documentElement;
    content(body, src => picture(relative(file, src)), blocks);
  }
  return { cover, ...packageDetails(pkg), format: "epub" };
}

// Storage retains original bytes, including for libraries created before multi-format support.
export async function openBook(input: BookSource, expected?: string) {
  const head = new TextDecoder().decode(await input.read(0, Math.min(1024, input.size)));
  if (expected === "pdf" || (!expected && head.includes("%PDF-") && !head.startsWith("PK"))) {
    const pdf = await openPdf(input).catch(error => {
      if (error?.name === "InvalidPDFException") invalid();
      throw error;
    });
    const info = ((await pdf.getMetadata().catch(() => null))?.info ?? {}) as { Title?: string; Author?: string };
    return { pdf, format: "pdf", title: info.Title?.trim(), author: info.Author, numPages: pdf.numPages };
  }
  const blocks: Block[] = [];
  let format = "txt";
  let meta: BookDetails & { cover?: Picture } = { title: "", author: "" };
  if (head.startsWith("PK\u0003\u0004") || expected === "epub" || expected === "cbz") {
    const contents = await archive(input, blocks, expected);
    format = contents.format;
    meta = contents;
  } else {
    const text = decode(await input.read(0, input.size));
    if (/<(?:\w+:)?FictionBook[\s>]/i.test(text)) { meta = fb2(text, blocks); format = "fb2"; }
    else {
      if (expected === "fb2" || text.includes("\0")) invalid();
      for (const line of text.split(/\r\n?|\n/)) if (line.trim()) blocks.push({ text: line });
    }
  }
  const flow = await paginate(blocks);
  const first = blocks.find(b => !("break" in b));
  const cover = meta.cover ?? (first && "image" in first ? first.image : undefined);
  return { flow, ...meta, format, cover, numPages: flow.numPages };
}

export type BookDocument = Awaited<ReturnType<typeof openBook>>;
export const bookOutline = async (book: BookDocument) => book.pdf ? readOutline(book.pdf) : book.flow.outline;
