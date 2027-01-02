"use client";

import { privateEdition } from "@/lib/client/privacy";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, FolderOpen, LibraryBig, Link2Off, RefreshCw, Rss } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import type { ImportItem } from "@/lib/client/importBooks";
import { basicAccess, catalogUrl, readCatalog, type Catalog } from "@/lib/client/opds";
import { listSources, pickFolder, saveSource, scanFolder, unlink, type Folder, type Source } from "@/lib/client/sources";
import Publication from "./Publication";
import { newRevision } from "@/lib/client/conflicts";

type Result = { missing?: string[]; items?: ImportItem[]; error?: string; busy?: boolean };

export function useSources() {
  const [links, setLinks] = useState<Source[]>([]);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [error, setError] = useState("");
  const scans = useRef(new Map<string, AbortController>());
  const scan = useCallback(async (source: Folder, interactive: boolean) => {
    const { id } = source;
    if (scans.current.has(id)) return;
    const controller = new AbortController();
    scans.current.set(id, controller);
    setResults(prev => ({ ...prev, [id]: { ...prev[id], busy: true } }));
    try {
      const result = await scanFolder(source, interactive, controller.signal);
      if (!controller.signal.aborted) setResults(prev => ({ ...prev, [id]: result }));
    } catch (e) {
      if (!controller.signal.aborted)
        setResults(prev => ({ ...prev, [id]: { error: (e as Error).message } }));
    } finally {
      if (scans.current.get(id) === controller) scans.current.delete(id);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const saved = await listSources();
      setLinks(saved);
      setError("");
      for (const source of saved) if (source.kind !== "opds") void scan(source, false);
    } catch (e) { setError((e as Error).message); }
  }, [scan]);

  useEffect(() => {
    const active = scans.current;
    const check = () => { if (!document.hidden) void refresh(); };
    check();
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      active.forEach(controller => controller.abort());
      active.clear();
    };
  }, [refresh]);

  async function remove(source: Source) {
    await unlink(source);
    scans.current.get(source.id)?.abort();
    setLinks(prev => prev.filter(s => s.id !== source.id));
    setResults(prev => { const next = { ...prev }; delete next[source.id]; return next; });
  }
  const count = links.reduce((n, s) => n + (results[s.id]?.items?.length ?? 0), 0);
  return { links, results, error, count, refresh, scan, remove };
}

type Start = (files: ImportItem[]) => void;
function Candidates({ items, start }: { items: ImportItem[]; start: Start }) {
  const { tr } = useLanguage();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const [formats, setFormats] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState(new Set<string>());
  const q = query.trim().toLowerCase();
  const rows = items.map((item, i) => ({ item, key: item.imported ? item.name : String(i) }))
    .filter(({ item }) => !q || [item.name, item.author].join(" ").toLowerCase().includes(q));
  const selected = rows.filter(row => checked.has(row.key));
  return <div className="space-y-2">
    {items.length > 8 && <input className="field" type="search" value={query} placeholder={tr("Поиск")}
      onChange={e => { setQuery(e.target.value); setLimit(60); }} />}
    <div className="flex items-center justify-between gap-2">
      <button className="cursor-pointer text-[#ebd4a1]" onClick={() =>
        setChecked(new Set(rows.length === selected.length ? [] : rows.map(r => r.key)))}>
        {rows.length === selected.length && rows.length ? tr("Снять выбор") : tr("Выбрать все")} · {rows.length}
      </button>
      <button className="btn-gold disabled:opacity-50" disabled={!selected.length}
        onClick={() => start(selected.map(({ item, key }) => item.formats?.[formats[key] ?? 0] ?? item))}>{tr("Добавить")} · {selected.length}</button>
    </div>
    <div className="thin-scroll max-h-[32dvh] overflow-auto">
      {rows.slice(0, limit).map(({ item, key }) => {
        const choice = item.formats?.[formats[key] ?? 0] ?? item;
        return <div key={key} className="border-t border-white/10 py-2">
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-4 shrink-0 accent-[#d8bc7a]" checked={checked.has(key)}
                onChange={() => {
                  const next = new Set(checked);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  setChecked(next);
                }} />
              <span className="min-w-0 break-words"><span>{choice.name}</span>
                {item.update && <span className="block text-xs text-[#ebd4a1]">{tr("Изменения в Calibre")}</span>}
                {item.author && <span className="block text-xs text-[#ebd4a1]">{item.author}</span>}
              </span>
            </label>
            {!!choice.size && <span className="text-xs text-white/60">{Math.ceil(choice.size / 1024)} KiB</span>}
            {item.formats && <select className="rounded bg-stone-800 p-1" aria-label={tr("Формат") + " · " + item.name}
              value={formats[key] ?? 0} onChange={e => setFormats({ ...formats, [key]: Number(e.target.value) })}>
              {item.formats.map((f, index) => <option key={index} value={index}>{f.name.split(".").pop()?.toUpperCase()}</option>)}
            </select>}
          </div>
          {item.details && <Publication details={item.details} />}
        </div>;
      })}
      {limit < rows.length && <button className="btn-ghost" onClick={() => setLimit(limit + 60)}>{tr("Показать ещё")}</button>}
    </div>
  </div>;
}

export default function Sources({ sources, start }: { sources: ReturnType<typeof useSources>; start: Start }) {
  const { tr } = useLanguage();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const session = useRef<{ id: string; access?: ReturnType<typeof basicAccess> }>({ id: "" });
  const [address, setAddress] = useState("");
  const [calibre, setCalibre] = useState(false);
  const [selected, setSelected] = useState("");
  const [catalog, setCatalog] = useState<Catalog>();
  const [trail, setTrail] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const folder = sources.links.find(s => s.id === selected);
  const result = sources.results[selected];
  const calibreHint = <p className="text-sm text-white/70">
    {tr("Bookworm импортирует книги из Calibre и не вносит изменений в библиотеку Calibre.")}
  </p>;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (e) { if ((e as Error).name !== "AbortError") setError((e as Error).message); }
    finally { setBusy(false); }
  }

  function open(url: string, history: string[], save = false) {
    void run(async () => {
      const controller = pending.current = new AbortController();
      if (privateEdition) return;
      const href = catalogUrl(url, save && calibre);
      if (history.length && new URL(history.at(-1)!).origin !== new URL(href).origin &&
          !confirm(tr("Разрешить загрузку с другого сайта {0}? Он увидит ваш IP и адрес приложения.", new URL(href).origin))) return;
      const saved = sources.links.find(s => s.kind === "opds" && s.url === href);
      if (!history.length) {
        if (!save) setAddress(href);
        session.current = { id: saved?.id ?? newRevision(), access: save ? basicAccess(href, username, password) : undefined };
      }
      const { id, access } = session.current;
      const page = await readCatalog(href, controller.signal, id, access);
      if (controller.signal.aborted) return;
      if (save && !saved && (!new URL(href).search || confirm(tr("Сохранить адрес каталога с параметрами на устройстве? Они могут содержать секретный токен. При отказе каталог откроется однократно.")))) {
        await saveSource({ kind: "opds", id, name: page.title, url: href });
        await sources.refresh();
      }
      setPassword("");
      setUsername("");
      setCatalog(page);
      setTrail(history);
    });
  }

  function linkFolder(kind: Folder["kind"]) {
    void run(async () => {
      const handle = await pickFolder();
      for (const source of sources.links) {
        if (source.kind !== "opds" && await handle.isSameEntry(source.handle)) {
          setSelected(source.id);
          await sources.scan(source, false);
          return;
        }
      }
      const source = { id: newRevision(), name: handle.name, kind, handle };
      await saveSource(source);
      await sources.refresh();
      setSelected(source.id);
    });
  }

  const back = () => {
    if (trail.length) open(trail[trail.length - 1], trail.slice(0, -1));
    else {
      session.current = { id: "" };
      setPassword(""); setCatalog(undefined); setSelected(""); setError("");
    }
  };
  const row = "flex w-full min-w-0 cursor-pointer items-center gap-2 py-2 text-left hover:text-[#ebd4a1]";
  return <div className="space-y-3 text-sm">
    {(error || sources.error) && <p role="alert" className="break-words text-red-200">{error || sources.error}</p>}
    {busy && <p role="status" className="text-[#ebd4a1]">{tr("Подключение…")}</p>}
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      {catalog || folder ? <>
        <button className={row} onClick={back}><ArrowLeft size={18} />
          <strong className="truncate">{catalog?.title || folder?.name}</strong>
        </button>
        {catalog && <>
          <div className="thin-scroll max-h-[34dvh] overflow-auto">
            {catalog.navigation.map((l, i) => <button key={i} className={row + " border-t border-white/10"}
              onClick={() => open(l.href, [...trail, catalog.url])}>
              <span className="flex-1 truncate">{l.title}</span><ChevronRight size={16} />
            </button>)}
          </div>
          {!!catalog.books.length && <Candidates key={catalog.url} items={catalog.books} start={start} />}
          {!catalog.books.length && !catalog.navigation.length && <p>{tr("Нет доступных книг в поддерживаемых форматах.")}</p>}
          {catalog.next && <button className="btn-ghost" onClick={() => open(catalog.next!, [...trail, catalog.url])}>
            {tr("Следующая страница")}</button>}
        </>}
        {folder && folder.kind !== "opds" && <>
          {folder.kind === "calibre" && calibreHint}
          <button className="btn-ghost inline-flex items-center gap-2" disabled={result?.busy}
            onClick={() => sources.scan(folder, true)}><RefreshCw size={15} className={result?.busy ? "animate-spin" : ""} />
            {tr("Проверить")}</button>
          {result?.error && <p role="alert" className="text-red-200">{result.error}</p>}
          {!!result?.missing?.length && <details className="text-white/70">
            <summary className="cursor-pointer">{tr("Нет в папке: {0}", result.missing.length)}</summary>
            <ul className="thin-scroll max-h-32 overflow-auto break-words text-xs">
              {result.missing.map(path => <li key={path}>{path}</li>)}
            </ul>
          </details>}
          {result?.items && (result.items.length ? <Candidates items={result.items} start={start} /> : <p>{tr("Новых книг нет")}</p>)}
        </>}
      </> : <>
        {sources.links.filter(s => !privateEdition || s.kind !== "opds").map(source => {
          const state = sources.results[source.id];
          const Icon = source.kind === "opds" ? Rss : source.kind === "calibre" ? LibraryBig : FolderOpen;
          return <div key={source.id} className="flex items-center gap-2 border-b border-white/10">
            <button className={row} onClick={() => {
              setError("");
              if (source.kind === "opds") {
                setPassword(""); setUsername(""); setCalibre(false); open(source.url, []);
              }
              else { setSelected(source.id); void sources.scan(source, false); }
            }}>
              <Icon size={18} className="shrink-0 text-[#ebd4a1]" />
              <span className="min-w-0 flex-1"><strong className="block truncate">{source.name}</strong>
                <span className="block truncate text-xs text-white/65">{source.kind === "opds" ? new URL(source.url).origin :
                  state?.busy ? tr("Проверяем…") : state?.error || (source.kind === "calibre"
                    ? tr("Новых: {0} · Изменено: {1}", state?.items?.filter(i => !i.update).length ?? 0,
                      state?.items?.filter(i => i.update).length ?? 0)
                    : tr("Новых книг: {0}", state?.items?.length ?? 0))}</span>
              </span><ChevronRight size={16} />
            </button>
            <button className="icon-btn shrink-0" title={tr("Отключить источник")} aria-label={tr("Отключить источник")}
              onClick={() => {
                if (confirm(tr("Отключить «{0}»? Добавленные книги останутся.", source.name))) void run(() => sources.remove(source));
              }}><Link2Off size={16} /></button>
          </div>;
        })}
        <p className="text-[#ebd4a1]">{tr("Связанные папки")}</p>
        {"showDirectoryPicker" in window ? <>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost inline-flex items-center gap-2" onClick={() => linkFolder("folder")}>
              <FolderOpen size={17} />{tr("Папка")}</button>
            <button className="btn-ghost inline-flex items-center gap-2" onClick={() => linkFolder("calibre")}>
              <LibraryBig size={17} />{tr("Папка Calibre")}</button>
          </div>
          {!calibre && calibreHint}
          <p className="text-white/65">{tr("Пока библиотека открыта, проверяем папки каждую минуту. Вы сами выбираете, что добавить.")}</p>
        </> : <p className="text-white/65">{tr("Браузер не поддерживает связывание папок. Для разового импорта перетащите папку на полку.")}</p>}
        {!privateEdition && <form className="space-y-3 border-t border-white/10 pt-3" onSubmit={e => { e.preventDefault(); open(address, [], true); }}>
          <div className="flex gap-4 text-[#ebd4a1]">
            {[false, true].map(value => <label key={String(value)} className="flex cursor-pointer items-center gap-2">
              <input type="radio" className="accent-[#d8bc7a]" checked={calibre === value}
                onChange={() => setCalibre(value)} />{value ? tr("Сервер Calibre") : tr("Каталог OPDS")}
              </label>)}
          </div>
          {calibre && calibreHint}
          <input type="url" required className="field" aria-label={tr("Адрес каталога")} value={address}
            placeholder={calibre ? "http://localhost:8080" : "https://example.org/opds"} onChange={e => { setAddress(e.target.value); setPassword(""); }} />
          <div className="flex gap-2">
            <input className="field min-w-0" autoComplete="off" maxLength={256} value={username}
              placeholder={tr("Логин")} aria-label={tr("Логин")} onChange={e => setUsername(e.target.value)} />
            <input type="password" autoComplete="off" className="field min-w-0" maxLength={1024} value={password}
              placeholder={tr("Пароль")} aria-label={tr("Пароль")} onChange={e => setPassword(e.target.value)} />
          </div>
          <p className="text-xs text-white/65">{tr("Вход необязателен. Bookworm не сохраняет пароль.")}</p>
          <button className="btn-gold w-full">{tr("Подключить")}</button>
        </form>}
      </>}
    </fieldset>
  </div>;
}
