"use client";

import { useEffect, useState } from "react";
import { deskStore } from "@/lib/client/deskStore";
import { hasDeskContent } from "@/lib/client/deskState";
import { Download, FileLock2, Upload } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { exportLibrary, inspectLibrary } from "@/lib/client/libraryBackup";
import { StorageProtection } from "./StorageProtection";
import Modal from "./Modal";

export default function LibraryBackup({ count, refresh, onClose, onLamp, last, onExport, onRestore }: {
  onRestore: () => void;
  last: number; onExport: () => void;
  count: number; refresh: () => Promise<void>; onClose: () => void; onLamp: (on: boolean) => void;
}) {
  const { tr } = useLanguage();
  const [restore, setRestore] = useState(false);
  const [hasDesks,setHasDesks] = useState(false);
  useEffect(()=>{
    if (!count) void deskStore().then(store=>store.read()).then(d=>setHasDesks(hasDeskContent(d))).catch(()=>{});
  },[count]);
  const [file, setFile] = useState<File>();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof inspectLibrary>>>();
  const [settings, setSettings] = useState(true);
  const [desks, setDesks] = useState(true);
  const [status, setStatus] = useState("");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const busy = !!status;
  const supported = !!crypto.subtle;
  const progress = (n: number, total: number, title: string) => {
    setStatus(Math.min(total, Math.floor(n) + 1) + " / " + total + " · " + title);
    setPercent(Math.round(100 * n / total));
  };

  async function run() {
    if (busy || !supported) return;
    setError("");
    if (!restore && password !== confirmation) return setError(tr("Пароли не совпадают"));
    setStatus(tr("Подготовка…"));
    setPercent(0);
    try {
      if (preview) {
        const { added, merged, conflicts, imported, desksAdded } = await preview.restore(settings, progress, desks);
        if (!count && !merged && !conflicts && !hasDesks) onRestore();
        if (settings) onLamp(localStorage.getItem("bookworm.shelf.lamp") !== "off");
        setResult(tr("Новых книг {0} · Совпадений {1} · Добавлено пометок {2} · Конфликтов {3}", added, merged, imported, conflicts)
          + (preview.withDesk && desks ? " · " + tr("Добавлено столов: {0}", desksAdded) : ""));
        setPreview(undefined);
        await refresh();
      } else if (restore && file) {
        setPreview(await inspectLibrary(file, password, progress));
      } else if (!restore) {
        const data = await exportLibrary(password, progress);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(data);
        link.download = "Bookworm-" + new Date().toISOString().slice(0, 10) + ".bookworm";
        link.click();
        onExport();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        setResult(tr("Архив подготовлен. Проверьте загрузки браузера и сохраните пароль отдельно."));
      }
      setPassword("");
      setConfirmation("");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") setError(e.message);
      else if (preview) {
        await refresh();
        setError(tr("Восстановление прервано. Уже добавленные книги сохранены. Проверьте свободное место и подключение, затем повторите."));
      } else if (restore) setError(tr("Проверьте пароль и целостность архива. Библиотека не изменена."));
      else setError((e as Error).message || tr("Не удалось завершить операцию. Проверьте файл и подключение."));
    } finally { setStatus(""); }
  }

  return <Modal title={tr("Копия библиотеки")} onClose={() => { if (!busy) onClose(); }}>
    {!restore && !result && <StorageProtection last={last} />}
    {!supported ? <p>{tr("Для резервных копий откройте книгу через HTTPS или localhost.")}</p> :
      result ? <div className="space-y-5">
        <p role="status" className="text-sm leading-6 text-[#ebd4a1]">{result}</p>
        <button className="btn-gold w-full" onClick={onClose}>{tr("Готово")}</button>
      </div> :
      <form className="space-y-3 text-sm" onSubmit={e => { e.preventDefault(); void run(); }}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 rounded-full bg-black/25 p-1">
            {[false, true].map(mode => <button key={String(mode)} type="button" aria-pressed={mode === restore}
              className="cursor-pointer rounded-full px-2 py-2 text-white/70 aria-pressed:bg-[#e5ca91] aria-pressed:text-[#29190e]"
              onClick={() => {
                if (restore === mode) return;
                setRestore(mode); setFile(undefined); setPreview(undefined); setError(""); setPassword(""); setConfirmation("");
              }}>{mode ? tr("Восстановить") : tr("Создать копию")}</button>)}
          </div>
          {preview ? <>
            <p className="text-[#ebd4a1]">{tr("Книг {0} · В корзине {1} · Пометок {2}", preview.count, preview.archived, preview.annotations)}</p>
            <p className="leading-5 text-white/75">{tr("Добавим недостающие книги и пометки. У имеющихся книг сохраним текущие названия, место чтения и правки.")}</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 accent-[#ebd4a1]" checked={settings} onChange={e => setSettings(e.target.checked)} />
              <span>{tr("Применить общие настройки и оформление новых книг")}</span>
            </label>
            {preview.withDesk && <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 accent-[#ebd4a1]" checked={desks} onChange={e => setDesks(e.target.checked)} />
              <span>{tr("Добавить столы из архива. Отличающиеся версии сохранятся отдельно.")}</span>
            </label>}
          </> : <>
            {restore ? <label className="block">
              <span className="mb-2 block">{tr("Архив Bookworm")}</span>
              <input type="file" required accept=".bookworm" className="field cursor-pointer text-xs file:mr-2 file:text-[#ebd4a1]"
                onChange={e => { setFile(e.target.files?.[0]); setError(""); }} />
            </label> : <div className="flex gap-3 text-white/75">
              <FileLock2 size={26} className="shrink-0 text-[#ebd4a1]" />
              <p className="leading-5">{tr("В зашифрованный архив войдут файлы книг ({0}), полки, прогресс, пометки с историей и настройки. Восстановить забытый пароль нельзя.", count)}</p>
            </div>}
            <label className="block">{tr("Пароль архива")}
              <input required type="password" autoComplete="new-password" minLength={restore ? 1 : 8} value={password}
                placeholder={restore ? "" : tr("Не менее 8 символов")} onChange={e => setPassword(e.target.value)} className="field mt-2" />
            </label>
            {!restore && <label className="block">{tr("Повторите пароль")}
              <input required type="password" autoComplete="new-password" value={confirmation}
                onChange={e => setConfirmation(e.target.value)} className="field mt-2" />
            </label>}
          </>}
        </fieldset>
        {busy && <div role="status"><p className="truncate">{status}</p>
          <progress className="mt-2 h-2 w-full accent-[#d8bc7a]" value={percent} max={100} /></div>}
        {error && <p role="alert" className="text-red-200">{tr(error)}</p>}
        <button disabled={busy || (!restore && !count && !hasDesks)} className="btn-gold flex w-full items-center justify-center gap-2 disabled:opacity-50">
          {restore ? <Upload size={16} /> : <Download size={16} />}
          {preview ? tr("Восстановить библиотеку") : restore ? tr("Проверить архив") : count || hasDesks ? tr("Скачать архив") : tr("Библиотека пуста")}
        </button>
      </form>}
  </Modal>;
}
