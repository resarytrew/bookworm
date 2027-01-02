import { MAX_FILE_SIZE } from "../types";
import { labels, volume, type BookDetails } from "./classification";
import { translate as tr } from "./i18n";
import { extension, preference, type ImportItem } from "./importBooks";

type Access = { origin: string; authorization: string };
export function basicAccess(url: string, username: string, password: string): Access | undefined {
  if (!username && !password) return;
  const { origin, protocol, hostname } = new URL(url);
  if (protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(hostname))
    throw new Error(tr("Для входа нужен HTTPS или localhost."));
  if (!username || username.includes(":")) throw new Error(tr("Укажите логин без двоеточия."));
  const bytes = new TextEncoder().encode(username + ":" + password);
  return { origin, authorization: "Basic " + btoa(String.fromCharCode(...bytes)) };
}

type Link = { length?: number; href: string; title?: string; type?: string; rel?: string | string[] };
type Named = string | { name: string; position?: number };
type Metadata = { identifier?: string; publisher?: Named | Named[]; language?: string | string[];
  description?: string; published?: string; modified?: string; custom?: string; title?: string; author?: Named | Named[]; subject?: Named[];
  belongsTo?: { series?: Named | Named[]; collection?: Named[] } };
type Publication = { images?: Link[]; metadata: Metadata; links: Link[] };
type Feed = { metadata?: Metadata; publications?: Publication[]; navigation?: Link[]; groups?: Feed[]; links?: Link[] };
export type Catalog = { title: string; url: string; navigation: Link[]; books: ImportItem[]; next?: string };

const formats = new Map([
  ["application/epub+zip", "epub"], ["application/pdf", "pdf"], ["text/plain", "txt"],
  ["application/fb2+xml", "fb2"], ["application/x-fictionbook+xml", "fb2"],
  ["application/x-fb2", "fb2"], ["application/vnd.comicbook+zip", "cbz"], ["application/x-cbz", "cbz"],
]);

function resolve(href: string, base?: string) {
  if (!href || typeof href !== "string") return;
  try {
    const url = new URL(href, base);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Ignore invalid links in a feed. */ }
}

export function catalogUrl(input: string, calibre: boolean) {
  const href = resolve(input.trim());
  if (!href) throw new Error(tr("Укажите адрес HTTP или HTTPS без логина и пароля."));
  const url = new URL(href);
  url.hash = "";
  if (calibre && !/\/opds(?:\/|$)/i.test(url.pathname)) url.pathname = url.pathname.replace(/\/?$/, "/opds");
  return url.href;
}

async function request(href: string, book: boolean, access?: Access, signal?: AbortSignal) {
  if (process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE === "true") throw Error("Offline edition");
  const limit = book ? MAX_FILE_SIZE : 8 * 1024 * 1024;
  const timeout = AbortSignal.timeout(book ? 120000 : 30000);
  function networkError(error: unknown): never {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new Error(tr("Сервер не ответил вовремя. Повторите попытку позже."));
    // Browsers hide the precise cause of a blocked cross-origin request.
    const url = new URL(href);
    const local = /^(?:localhost|.*\.localhost|127\.[\d.]+|\[::1\])$/.test(url.hostname);
    if (location.protocol === "https:" && url.protocol === "http:" && !local)
      throw new Error(tr("Браузер мог заблокировать HTTP-запрос со страницы HTTPS. Используйте адрес HTTPS или запустите Bookworm на localhost."));
    throw new Error(tr("Не удалось связаться с сервером. Проверьте адрес, подключение к сети и разрешения CORS для каталога и файлов книг."));
  }
  const response = await fetch(href, {
    redirect: "error",
    credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      ...(!book ? { Accept: "application/atom+xml, application/opds+json, application/json, application/xml" } : {}),
      ...(access && new URL(href).origin === access.origin ? { Authorization: access.authorization } : {}),
    },
  }).catch(networkError);
  if (response.status === 401) throw new Error(tr("Сервер требует авторизации (HTTP 401). Проверьте логин и пароль."));
  if (response.status === 403) throw new Error(tr("Сервер запретил доступ (HTTP 403). Проверьте права на каталог и файлы."));
  if (response.status === 404) throw new Error(tr("Адрес не найден (HTTP 404). Проверьте ссылку на каталог или книгу."));
  if (!response.ok) throw new Error(tr("Ошибка сервера ({0})", response.status));
  if (!response.body) throw new Error(tr("Сервер вернул пустой ответ."));
  const type = response.headers.get("content-type") ?? "";
  if (/^text\/html/i.test(type)) throw new Error(tr("Вместо каталога или книги получена веб-страница."));
  const tooLarge = () => new Error(tr(book ? "Файл больше 300 МБ." : "Страница каталога больше 8 МБ."));
  if (!response.headers.has("content-encoding") && Number(response.headers.get("content-length")) > limit) {
    await response.body.cancel();
    throw tooLarge();
  }
  let size = 0;
  const bounded = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(value, controller) {
      size += value.length;
      if (size > limit) throw tooLarge();
      controller.enqueue(value);
    },
  }));
  const blob = await new Response(bounded, { headers: { "Content-Type": type } }).blob()
    .catch(error => { if (size > limit) throw tooLarge(); return networkError(error); });
  return { blob, url: response.url || href };
}

function atom(raw: string, base: string): Feed {
  const xml = new DOMParser().parseFromString(raw, "application/xml");
  const root = xml.documentElement;
  if (!["feed", "entry"].includes(root.localName) || xml.querySelector("parsererror")) throw new Error();
  const children = (el: Element, name: string) => Array.from(el.children).filter(c => c.localName === name);
  const text = (el: Element, name: string) => children(el, name)[0]?.textContent?.trim();
  const baseOf = (el: Element, fallback: string) => resolve(el.getAttribute("xml:base") ?? "", fallback) ?? fallback;
  const rootUrl = baseOf(root, base);
  const links = (el: Element) => children(el, "link").map(link => ({
    href: resolve(link.getAttribute("href") ?? "", baseOf(link, el === root ? rootUrl : baseOf(el, rootUrl))) ?? "",
    length: Number(link.getAttribute("length")) || undefined,
    type: link.getAttribute("type") ?? "", rel: link.getAttribute("rel") ?? "",
  }));
  const navigation: Link[] = [], publications: Publication[] = [];
  for (const el of root.localName === "entry" ? [root] : children(root, "entry")) {
    const title = text(el, "title");
    const list = links(el);
    const categories = children(el, "category");
    const scheme = (c: Element) => c.getAttribute("scheme") ?? "";
    const custom = categories.filter(c => scheme(c).startsWith("custom_column:"))
      .map(c => [c.getAttribute("term"), c.getAttribute("label")].join(": ")).join(" · ");
    const nav = list.find(l => /application\/(atom\+xml|opds\+json)/i.test(l.type) &&
      !["self", "start", "up", "search", "related"].includes(l.rel));
    if (nav && !list.some(l => l.rel.includes("/acquisition"))) navigation.push({ ...nav, title });
    else publications.push({ links: list, metadata: {
      title, author: children(el, "author").map(a => text(a, "name") ?? ""),
      identifier: text(el, "id"), language: text(el, "language"), publisher: text(el, "publisher"),
      description: text(el, "summary") || text(el, "content"), published: text(el, "published"),
      modified: text(el, "updated"), custom,
      subject: categories.filter(c => !scheme(c).startsWith("custom_column:") && !scheme(c).endsWith("#series")).map(c => c.getAttribute("label") || c.getAttribute("term") || ""),
      belongsTo: { series: { name: text(el, "series") ?? "", position: Number(text(el, "series_index")?.replace(",", ".")) } },
    } });
  }
  return { metadata: { title: text(root, "title") }, navigation, publications, links: links(root) };
}

const names = (items?: Named | Named[]) => [items ?? []].flat()
  .map(item => typeof item === "string" ? item : item.name).filter(name => typeof name === "string" && name.trim());
const relations = (l: Link) => Array.isArray(l.rel) ? l.rel : (l.rel ?? "").split(/\s+/);

function acquisition(pub: Publication, base: string, sourceId: string, access?: Access): ImportItem | undefined {
  const m = pub.metadata;
  if (typeof m?.title !== "string" || !Array.isArray(pub.links)) return;
  const choices: ImportItem[] = [];
  const string = (value: unknown) => typeof value === "string" ? value : undefined;
  const identifier = string(m.identifier);
  const series = [m.belongsTo?.series ?? []].flat()[0];
  const details: BookDetails = {
    publication: {
      identifier: identifier?.replace(/^urn:uuid:/i, ""),
      isbn: identifier?.match(/^urn:isbn:(.+)$/i)?.[1], publisher: names(m.publisher)[0],
      language: [m.language ?? []].flat().filter(v => typeof v === "string").join(", "),
      description: string(m.description)?.slice(0, 8000), published: string(m.published),
      updated: string(m.modified), custom: string(m.custom),
    },
    title: m.title.trim(), author: names(m.author).join(", "), tags: labels(names(m.subject)),
    collections: labels(names(m.belongsTo?.collection)), series: names(series)[0],
    seriesIndex: volume(typeof series === "object" ? series.position : null),
  };
  const art = pub.images?.[0] ?? pub.links.find(l => relations(l).some(r =>
    /^https?:\/\/opds-spec\.org\/image(\/thumbnail)?$/.test(r)));
  function approve(url: string) {
    if (new URL(url).origin !== new URL(base).origin && !confirm(tr("Разрешить загрузку с другого сайта {0}? Он увидит ваш IP и адрес приложения.", new URL(url).origin))) throw Error(tr("Отмена"));
  }
  const cover = art && resolve(art.href, base);
  for (const link of pub.links) {
    if (!relations(link).some(r => /^https?:\/\/opds-spec\.org\/acquisition(\/open-access)?$/.test(r))) continue;
    const url = resolve(link.href, base);
    if (!url) continue;
    const ext = formats.get(link.type?.split(";")[0].trim().toLowerCase() ?? "") ??
      new URL(url).pathname.match(extension)?.[1].toLowerCase();
    if (!ext) continue;
    const name = m.title + "." + ext;
    choices.push({
      name, author: details.author, sourceId, details, size: Number(link.length) || undefined,
      cover: cover ? async () => { approve(cover); return (await request(cover, false, access)).blob; } : undefined,
      load: async () => {
        approve(url);
        const { blob } = await request(url, true, access);
        return { file: new File([blob], name, { type: blob.type }), details };
      },
    });
  }
  const rank = (item: ImportItem) => preference.indexOf(item.name.split(".").pop()!);
  choices.sort((a, b) => rank(a) - rank(b));
  if (choices.length > 1) {
    const formatSource = {
      sourceId, feed: new URL(base).search ? undefined : base, identifier: details.publication?.identifier,
      title: details.title, author: details.author,
      choices: choices.map(c => ({ format: c.name.split(".").pop()!, size: c.size })),
    };
    return { ...choices[0], formatSource, formats: choices.map(c => ({ ...c, formatSource })) };
  }
  return choices[0];
}

export async function readCatalog(href: string, signal: AbortSignal, sourceId: string, access?: Access): Promise<Catalog> {
  if (process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE === "true") throw Error("Offline edition");
  const { blob, url } = await request(href, false, access, signal);
  const raw = (await blob.text()).trim();
  try {
    const feed: Feed = raw.startsWith("{") ? JSON.parse(raw) : atom(raw, url);
    if (![feed.publications, feed.navigation, feed.groups].some(Array.isArray)) throw new Error();
    const navigation: Link[] = [], books: ImportItem[] = [];
    for (const group of [feed, ...(feed.groups ?? [])]) {
      for (const link of group.navigation ?? []) {
        const target = resolve(link.href, url);
        if (target && typeof link.title === "string" && link.type !== "text/html")
          navigation.push({ title: link.title, href: target });
      }
      for (const pub of group.publications ?? []) {
        const item = acquisition(pub, url, sourceId, access);
        if (item) books.push(item);
      }
    }
    const next = resolve(feed.links?.find(l => relations(l).includes("next"))?.href ?? "", url);
    const title = feed.metadata?.title;
    return { title: typeof title === "string" && title.trim() ? title : new URL(url).host, url, navigation, books, next };
  } catch { throw new Error(tr("Не удалось прочитать каталог OPDS.")); }
}
