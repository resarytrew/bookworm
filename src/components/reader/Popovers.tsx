"use client";

import { useLanguage } from "@/lib/client/i18n";
import { Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Annotation } from "@/lib/types";

export interface NoteDraft {
  x: number;
  y: number;
  page: number;
  existing?: Annotation;
  px?: number;
  py?: number;
}

export const INK_COLORS = ["#1d3a8a", "#8a1c1c", "#1f6b3a", "#2b2b2b", "#7a2e8f"];
export const MARK_COLORS = ["#f7d648", "#8fd98a", "#ff8fb4", "#8ec5ff", "#ffad5c"];
export const MARK_COLOR_NAMES = ["Жёлтый", "Зелёный", "Розовый", "Голубой", "Оранжевый"];
const noteLimit = 5000;

function place(x: number, y: number, w: number, h: number) {
  return {
    left: Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)),
    top: y - h - 16 > 64 ? y - h - 16 : Math.min(window.innerHeight - h - 8, y + 24),
    width: w,
  };
}

export function NoteEditor({
  x,
  y,
  text,
  color,
  quote,
  page,
  onSave,
  onDelete,
  onClose,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
  quote?: string;
  page: number;
  onSave: (text: string, color: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { tr } = useLanguage();
  const [value, setValue] = useState(text);
  const [tint, setTint] = useState(color);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [dismiss, setDismiss] = useState(false);
  const dirty = value !== text || tint !== color;
  const full = value.length > noteLimit;
  const cancel = () => dirty ? setDismiss(true) : onClose();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    input.current?.focus();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const pos = place(x, y, Math.min(320, window.innerWidth - 16), 330);

  return (
    <dialog ref={dialog} aria-label={tr("Заметка на стр.")+" "+page}
      onKeyDown={e=>{
        if (e.key==="Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (value.trim() && !full) onSave(value.trim(),tint);
        }
      }}
      onCancel={e=>{ e.preventDefault(); e.stopPropagation(); cancel(); }}
      onPointerDown={e=>{
        // A touch that placed the note also emits a click after the dialog opens.
        if(e.target===e.currentTarget) {e.preventDefault(); cancel();}
      }}
      className="rise fixed m-0 max-h-[min(95dvh,420px)] overflow-auto rounded-sm text-[#2a2112] shadow-2xl backdrop:bg-black/10"
      style={{ ...pos, top: Math.max(4,pos.top), background: tint }}>
      <div className="p-3">
      <div className="flex items-center justify-between text-xs opacity-60">
        <span>{tr("Заметка на стр.")} {page}</span>
        <button className="cursor-pointer p-1" onClick={cancel} aria-label={tr("Закрыть")}>
          <X size={16} />
        </button>
      </div>
      {quote && <p className="line-clamp-2 font-['PT_Serif'] text-xs italic opacity-70">«{quote}»</p>}
      <textarea
        ref={input}
        rows={5}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={tr("Пишите на полях…")}
        className="w-full resize-none bg-transparent font-['Caveat'] text-2xl leading-7 outline-none placeholder:text-black/35"
      />
      <div className="mb-2 text-right text-xs tabular-nums">{value.length} / {noteLimit}</div>
      {full && <p role="alert" className="mb-2 text-sm font-bold">
        {tr("Превышение лимита: {0}",value.length-noteLimit)} · <button className="underline" onClick={()=>{
          input.current?.focus();
          input.current?.setSelectionRange(noteLimit,value.length);
        }}>{tr("Выделить остаток")}</button>
      </p>}
      {dismiss && <div role="alert" className="mb-2 flex justify-between gap-2 text-sm">
        <button className="underline" onClick={()=>{setDismiss(false);input.current?.focus();}}>{tr("Продолжить ввод")}</button>
        <button className="underline" onClick={onClose}>{tr("Не сохранять")}</button>
      </div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {MARK_COLORS.map((c,i) => (
          <button key={c} onClick={() => setTint(c)} className={`h-5 w-5 cursor-pointer rounded-full border ${tint === c ? "border-black" : "border-black/20"}`} style={{ background: c }} aria-label={tr(MARK_COLOR_NAMES[i])} title={tr(MARK_COLOR_NAMES[i])} aria-pressed={tint===c} />
        ))}
        {onDelete && (
          <button className="ml-auto cursor-pointer p-1" onClick={onDelete} aria-label={tr("Удалить заметку")}>
            <Trash2 size={17} />
          </button>
        )}
        <button
          className={`cursor-pointer rounded-full bg-black/80 px-3 py-1 text-sm text-white disabled:opacity-40 ${onDelete ? "" : "ml-auto"}`}
          disabled={!value.trim() || full}
          onClick={() => onSave(value.trim(), tint)}
        >
          {tr("Готово")}
        </button>
      </div>
      </div>
    </dialog>
  );
}
