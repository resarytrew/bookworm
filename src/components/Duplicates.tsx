import { useEffect, useMemo, useState } from "react";
import { listBooks, localSnapshot, patchBook } from "@/lib/client/api";
import { linkFormat } from "@/lib/client/formats";
import { duplicates, combined, reasons } from "@/lib/client/duplicates";
import { useLanguage } from "@/lib/client/i18n";
import { formatBytes } from "@/lib/client/storage";
import type { BookMeta } from "@/lib/types";
import Publication from "./Publication";
import Modal from "./Modal";

export default function Duplicates({ books, archived, refresh, close }: {
  books: BookMeta[]; archived: BookMeta[]; refresh: () => Promise<void>; close: () => void;
}) {
  const { tr, language } = useLanguage();
  const pairs = useMemo(() => duplicates(books), [books]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [limit, setLimit] = useState(20);
  const [counts,setCounts] = useState<Record<string,number>>({});
  useEffect(()=>{
    let active=true;
    const ids=new Set(pairs.slice(0,limit).flatMap(p=>[p.left.id,p.right.id]));
    void Promise.all([...ids].map(async id=>{
      const data=await localSnapshot(id).catch(()=>null);
      if (data && active) setCounts(old=>({...old,[id]:data.annotations.filter(a=>!a.deletedAt).length}));
    }));
    return ()=>{active=false;};
  },[pairs,limit]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(false);
    try { await action(); }
    catch { setError(true); }
    finally { await refresh(); setBusy(false); }
  }
  function merge(primary: BookMeta, secondary: BookMeta) {
    if (!confirm(tr("Объединить") + " · " + primary.title + "?")) return;
    void run(async () => {
      const latest = await listBooks();
      const keep = latest.find(b => b.id === primary.id && !b.archivedAt);
      const other = latest.find(b => b.id === secondary.id && !b.archivedAt);
      if (!keep || !other || other.linkedHashes?.length || !duplicates([keep, other]).length) throw new Error();
      await patchBook(keep.id, combined(keep, other));
      await patchBook(other.id, { archivedAt: new Date().toISOString(), mergedInto: keep.id });
    });
  }
  return <Modal title={tr("Дубликаты")} onClose={() => { if (!busy) close(); }}>
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      {error && <p role="alert">{tr("Не удалось сохранить. Повторите попытку.")}</p>}
      <p className="text-white/70">{tr("Выберите основную книгу. Добавим метки и недостающие данные. Второй файл с прогрессом и пометками останется в корзине.")}</p>
      {!pairs.length && <p>{tr("Ничего не найдено")}</p>}
      {pairs.slice(0, limit).map(({ left, right, reason }) => {
        const key = left.id + "/" + right.id;
        const keep = choices[key] === right.id ? right : left;
        const other = keep === left ? right : left;
        return <section key={key} className="space-y-2 border-t border-white/15 pt-3">
          <strong className="text-[#ebd4a1]">{tr(reasons[reason])}</strong>
          {[left, right].map(b => <div key={b.id} className="rounded-lg bg-black/20 p-2">
            <label className="flex cursor-pointer items-start gap-2">
              <input type="radio" className="mt-1 accent-[#ebd4a1]" checked={keep === b} name={key} onChange={() => setChoices({ ...choices, [key]: b.id })} />
              <span className="min-w-0 break-words">{b.title} · {b.author}
                <span className="block text-xs text-white/70">{[(b.format ?? "pdf").toUpperCase(),formatBytes(b.size, language), tr("{0} стр.", b.pageCount),
                  b.lastOpenedAt && new Date(b.lastOpenedAt).toLocaleDateString(language),
                  counts[b.id]!==undefined && tr("Пометок: {0}",counts[b.id]),
                  tr("прочитано {0}%", b.lastOpenedAt ? Math.round(100 * b.lastPage / b.pageCount) : 0),
                  b.shelf, b.sha256?.slice(0, 8)].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
            <Publication details={b} />
          </div>)}
          <div className="flex flex-wrap justify-between gap-2">
            {keep.format && other.format && keep.format!==other.format && !other.linkedHashes?.length &&
              <button className="btn-ghost" onClick={()=>run(()=>linkFormat(keep.id,other.id))}>{tr("Связать форматы")}</button>}
            <button className="btn-ghost" onClick={() => run(() => patchBook(left.id, {
              distinctFrom: [...(left.distinctFrom ?? []), right.id],
            }).then(() => {}))}>{tr("Разные книги")}</button>
            {other.linkedHashes?.length ? <span className="text-xs">{tr("Сначала отсоедините форматы.")}</span> :
            <button className="btn-gold" onClick={() => merge(keep, other)}>{tr("Объединить")}</button>}
          </div>
        </section>;
      })}
      {pairs.length > limit && <button className="btn-ghost" onClick={() => setLimit(limit + 20)}>{tr("Показать ещё")}</button>}
      {books.some(b => b.distinctFrom?.length) && <button className="btn-ghost" onClick={() => run(async () => {
        for (const book of books) if (book.distinctFrom?.length) await patchBook(book.id, { distinctFrom: [] });
      })}>{tr("Показать скрытые пары")}</button>}
      {archived.filter(b => b.mergedInto).map(book => <button key={book.id} className="btn-ghost block break-words"
        onClick={() => run(async () => { await patchBook(book.id, { archivedAt: null, mergedInto: undefined }); })}>
        {tr("Вернуть на полку")} · {book.title}
      </button>)}
    </fieldset>
  </Modal>;
}
