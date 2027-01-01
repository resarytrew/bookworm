"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, LampDesk, Pencil, Plus, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { DESK_NAME_LIMIT } from "@/lib/client/deskState";

export type DeskAction = { open: string } | { create: string } | { rename: string };
export type DeskNavigation = {
  activeId: string;
  desks: { id: string; name?: string }[];
  change: (action: DeskAction) => Promise<void>;
};

export default function DeskMenu({ navigation, disabled }: { navigation: DeskNavigation; disabled?: boolean }) {
  const { tr } = useLanguage();
  const { activeId, desks, change } = navigation;
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"list" | "create" | "rename">("list");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = desks.find(d => d.id === activeId)?.name ?? tr("Мой стол");
  const name = value.trim();
  const duplicate = desks.some(d => (mode === "create" || d.id !== activeId) &&
    (d.name ?? tr("Мой стол")).toLowerCase() === name.toLowerCase());
  const title = tr(mode === "list" ? "Мои столы" : mode === "create" ? "Добавить стол" : "Переименовать стол");
  const close = () => dialog.current?.close();
  async function apply(action: DeskAction) {
    setBusy(true);
    setFailed(false);
    try {
      await change(action);
      close();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" aria-haspopup="dialog" disabled={disabled} title={current}
      className="inline-flex min-w-0 max-w-full cursor-pointer items-center justify-center gap-2 rounded-full px-2 py-1.5 font-['PT_Serif'] text-[#f3d99a] hover:bg-white/10 disabled:opacity-50"
      onClick={() => { setMode("list"); setFailed(false); dialog.current?.showModal(); }}>
      <LampDesk size={17} className="shrink-0" />
      <span className="truncate">{current}</span>
      <ChevronDown size={16} className="shrink-0" />
    </button>
    <dialog ref={dialog} aria-label={title} onCancel={e => { if (busy) e.preventDefault(); }}
      onClick={e => { if (!busy && e.target === e.currentTarget) close(); }}
      className="fixed inset-x-0 top-16 bottom-auto mx-auto max-h-[calc(100dvh-84px)] w-[min(360px,92vw)] rounded-2xl border border-[#d9b777]/30 bg-[#241d19] text-left text-sm text-[#fff6e4] shadow-2xl backdrop:bg-black/25">
      <fieldset disabled={busy} className="min-w-0 p-4">
        <div className="mb-2 flex items-center justify-between pl-2">
          <h2 className="font-['PT_Serif'] text-lg">{title}</h2>
          <button type="button" className="icon-btn" aria-label={tr("Закрыть")} onClick={close}><X size={18}/></button>
        </div>
        {mode === "list" ? <>
          <div className="max-h-[42vh] overflow-auto">
            {desks.map(d => <button key={d.id} type="button" aria-current={d.id === activeId}
              onClick={() => d.id === activeId ? close() : void apply({ open: d.id })}
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-white/5 aria-[current=true]:bg-[#c9a367]/15 aria-[current=true]:text-[#f3d99a]">
              <LampDesk className="shrink-0" size={17}/>
              <span className="flex-1 font-['PT_Serif'] wrap-anywhere">{d.name ?? tr("Мой стол")}</span>
              {d.id === activeId && <Check className="shrink-0" size={17}/>}
            </button>)}
          </div>
          <div className="mt-3 border-t border-white/10 pt-2">
            <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-[#f3d99a] hover:bg-white/5"
              onClick={() => { setMode("create"); setValue(""); setFailed(false); }}>
              <Plus size={18}/>{tr("Добавить стол")}
            </button>
            <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 hover:bg-white/5"
              onClick={() => { setMode("rename"); setValue(current); setFailed(false); }}>
              <Pencil size={16}/>{tr("Переименовать стол")}
            </button>
          </div>
        </> : <form onSubmit={e => {
          e.preventDefault();
          if (name && !duplicate && !busy) void apply(mode === "create" ? { create: name } : { rename: name });
        }}>
          <label className="block">{tr("Название стола")}
            <input autoFocus onFocus={e => e.target.select()} required maxLength={DESK_NAME_LIMIT}
              value={value} onChange={e => setValue(e.target.value)} placeholder={tr("Лекция о Достоевском")}
              className="field mt-2 w-full" aria-invalid={duplicate}/>
          </label>
          {duplicate && <p className="mt-2 text-amber-200" role="alert">{tr("Стол с таким названием уже есть.")}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => { setMode("list"); setFailed(false); }}>{tr("Отмена")}</button>
            <button type="submit" className="btn-gold disabled:opacity-40" disabled={!name || duplicate}>
              {tr(mode === "create" ? "Создать" : "Сохранить")}
            </button>
          </div>
        </form>}
        {failed && <p className="mt-3 text-red-200" role="alert">{tr("Не удалось сохранить стол.")}</p>}
      </fieldset>
    </dialog>
  </>;
}
