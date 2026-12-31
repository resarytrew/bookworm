"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import NoteHistory from "./NoteHistory";
import { revise, versionOf } from "@/lib/client/conflicts";
import { Download, History, RotateCcw } from "lucide-react";
import type { Annotation, BookMeta } from "@/lib/types";
import { withPending } from "@/lib/client/journal";
import { getBook, navigate, patchBook, readerPath, saveAnnotation } from "@/lib/client/api";
import { downloadBackup, parseBackup, planRestore } from "@/lib/client/backup";
import { findByContent, verifiedHash } from "@/lib/client/matching";
import { KIND } from "@/lib/client/markLabels";
import { useLanguage } from "@/lib/client/i18n";
import { filterAnnotations, type AnnotationTypeFilter } from "@/lib/client/annotationFilters";
import { ANNOTATION_TYPES } from "@/lib/types";
import Modal from "./Modal";

export default function Notebook({ books, archived, refresh, onClose }: {
  books: BookMeta[]; archived: BookMeta[]; refresh: () => Promise<void>; onClose: () => void;
}) {
  const { tr } = useLanguage();
  const router = useRouter();
  const [history, setHistory] = useState<{ id: string; mark: Annotation } | null>(null);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<AnnotationTypeFilter>("all");
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<{ book: BookMeta; annotations: Annotation[] }[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let stopped = false;
    (async () => {
      const result = [];
      for (const book of books) {
        if (stopped) return;
        result.push(await getBook(book.id).then(withPending));
      }
      if (!stopped) setRows(result);
    })().catch(() => { if (!stopped) setMessage(tr("Не удалось загрузить пометки.")); });
    return () => { stopped = true; };
  }, [books, revision, tr]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch { setMessage(tr("Не удалось завершить операцию. Проверьте файл и подключение.")); }
    finally { setBusy(false); reload(n => n + 1); }
  }

  async function importFile(file: File) {
    const data = await parseBackup(await file.text());
    let book = await findByContent(books, data.hash);
    const different = !book;
    if (!book) {
      const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
      const candidates = books.filter(b => b.pageCount === data.count && data.author &&
        same(b.title, data.title) && same(b.author, data.author));
      if (candidates.length !== 1) return setMessage(tr("Добавьте исходный файл книги и повторите импорт."));
      book = candidates[0];
      if (!confirm(tr("У «{0}» совпадают название и автор, но файл другой. Выделения могут сместиться. Продолжить?", book.title))) return;
    }
    const hash = await verifiedHash(book);
    const { annotations } = await getBook(book.id);
    const plan = planRestore(data, book, hash, annotations, different);
    if (!confirm(book.title + "\n" + tr("Добавить пометки ({0}) и открыть стр. {1}? Конфликты ({2}) останутся без изменений.",
      plan.additions.length, plan.page, plan.conflicts))) return;
    for (const mark of plan.additions) await saveAnnotation(book.id, mark, []);
    navigate(router, readerPath(book.id, plan.page));
  }

  const groups = rows.map(({ book, annotations }) => ({
    book, marks: filterAnnotations(annotations, type, trash).filter(a =>
      [book.title, book.author, a.data.quote, a.data.text, a.data.label, tr(KIND[a.type])]
        .join(" ").toLowerCase().includes(query.trim().toLowerCase())).sort((a,b) => a.page - b.page),
  })).filter(g => g.marks.length);

  return <Modal title={tr("Все пометки")} onClose={() => { if (!busy && !history) onClose(); }}>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <input className="field w-full" type="search" value={query} placeholder={tr("Книга, автор, цитата или заметка")}
        onChange={e => setQuery(e.target.value)} />
      <select className="field w-full" aria-label={tr("Тип пометок")} value={type}
        onChange={e => setType(e.target.value as AnnotationTypeFilter)}>
        <option value="all">{tr("Все типы")}</option>
        {ANNOTATION_TYPES.map(kind => <option key={kind} value={kind}>{tr(KIND[kind])}</option>)}
      </select>
      <div className="flex items-center gap-2 text-sm">
        <label className="btn-ghost cursor-pointer">{tr("Загрузить JSON")}
          <input hidden type="file" accept=".json,application/json" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(() => importFile(file));
          }} />
        </label>
        <button className="btn-ghost" aria-pressed={trash} onClick={() => setTrash(!trash)}>
          {trash ? tr("Все пометки") : tr("Корзина")}
        </button>
      </div>
      <p className="text-xs text-white/65">{tr("JSON содержит позицию и пометки без шифрования. Сохраните книгу отдельно.")} {tr("В копию входят и удалённые пометки.")}</p>
      <p role="status" className="text-sm text-[#f3d99a]">{busy ? "…" : message}</p>
      {trash && archived.map(b => <button key={b.id} className="btn-ghost block" onClick={() => run(async () => {
        await patchBook(b.id, { archivedAt: null });
        await refresh();
      })}>{tr("Вернуть на полку")} · {b.title}</button>)}
      {!groups.length && !message && !(trash && archived.length) &&
        <p className="text-sm text-white/60">{rows.length < books.length ? "…" : tr("Ничего не найдено")}</p>}
      {groups.map(({ book, marks }) => <section key={book.id} className="border-t border-white/15 pt-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate font-['PT_Serif'] text-lg text-[#f3d99a]">{book.title} · {marks.length}</h3>
          <button className="icon-btn" title={tr("Сохранить JSON")} aria-label={tr("Сохранить JSON")}
            onClick={() => run(async () => {
              const latest = await getBook(book.id).then(withPending);
              await downloadBackup(book, await verifiedHash(book), latest.book.lastPage, latest.annotations);
            })}><Download size={17} /></button>
        </div>
        {marks.map(a => <div key={a.id} className="my-2 flex items-center gap-2 border-l-2 pl-3" style={{borderColor: a.color}}>
          <button className="min-w-0 flex-1 cursor-pointer text-left text-sm hover:underline"
            onClick={() => navigate(router, readerPath(book.id, a.page))}>
            <span className="text-xs text-white/60">{tr(KIND[a.type])} · {tr("стр.")} {a.page}</span>
            <span className="line-clamp-3 break-words">{[a.data.quote, a.data.text, a.data.label].filter(Boolean).join(" · ")}</span>
          </button>
          {a.type === "note" && <button className="icon-btn" aria-label={tr("История изменений")} title={tr("История изменений")}
            onClick={() => setHistory({ id: book.id, mark: a })}><History size={16} /></button>}
          {trash && <button className="icon-btn" aria-label={tr("Восстановить")} onClick={() => run(async () => {
            const action = await saveAnnotation(book.id, revise(a, { ...a, deletedAt: null }), [versionOf(a)], true);
            if (action !== "write") setMessage(tr("Пометка уже изменилась. Действие отменено."));
          })}><RotateCcw size={16} /></button>}
        </div>)}
      </section>)}
    </fieldset>
    {history && <NoteHistory bookId={history.id} note={history.mark} onClose={() => setHistory(null)}
      onRestored={() => { setTrash(false); setQuery(""); setType("all"); reload(n => n + 1); setMessage(tr("Версия восстановлена.")); }} />}
  </Modal>;
}
