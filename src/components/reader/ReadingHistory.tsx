"use client";

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowLeft, ArrowRight, History, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { sessionOnly } from "@/lib/client/privacy";
import { ReadingTrail, trailKey, type View } from "@/lib/client/readingTrail";
import type { BookScene } from "@/lib/three/BookScene";
import type { OutlineItem } from "@/lib/client/pdf";
import type { Annotation } from "@/lib/types";

export function loadTrail(id: string, count: number, page: number) {
  let saved = null;
  try { saved = (sessionOnly() ? sessionStorage : localStorage).getItem(trailKey(id)); }
  catch { /* Storage may be disabled. */ }
  return new ReadingTrail(count, page, saved);
}

export function useReadingTrail(id: string, trail: ReadingTrail | null, scene: RefObject<BookScene | null>,
  page: number, view: View, paused: boolean, leaving: boolean) {
  const jumping = useRef(false);
  const skip = useCallback(() => { jumping.current = true; }, []);
  const elapsed = useRef(0);
  const [open, setOpen] = useState(false);
  const idle = paused || open || leaving;

  useLayoutEffect(() => {
    if (!trail) return;
    if (trail.current !== page && !jumping.current) {
      const distance = page - trail.current;
      const spread = view === "book" && distance === 2 && scene.current &&
        scene.current.spreadOf(page) === scene.current.spreadOf(trail.current) + 1;
      if (distance === 1 || spread) trail.sample(elapsed.current, distance);
    }
    elapsed.current = 0;
    jumping.current = false;
    trail.visit(page, view);
  }, [page, view, trail, scene]);

  useLayoutEffect(() => {
    if (!trail || idle) return;
    let start = document.hidden ? null : performance.now();
    function stop() {
      if (start !== null) elapsed.current += (performance.now() - start) / 1000;
      start = null;
    }
    function change() {
      stop();
      if (!document.hidden) start = performance.now();
    }
    document.addEventListener("visibilitychange", change);
    return () => {
      document.removeEventListener("visibilitychange", change);
      stop();
    };
  }, [trail, idle, page, view]);

  useLayoutEffect(() => {
    if (!trail || leaving) return;
    const storageKey = trailKey(id);
    let previous = "";
    const save = () => {
      if (trail.view === "book" && scene.current && !scene.current.closing) trail.setCamera(scene.current.viewport());
      const data = JSON.stringify(trail);
      if (data === previous) return;
      try {
        (sessionOnly() ? sessionStorage : localStorage).setItem(storageKey, data);
        previous = data;
      } catch { /* Continue in memory. */ }
    };
    save();
    const timer = window.setInterval(save, 1500);
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
      save();
    };
  }, [id, trail, page, view, leaving, scene]);

  return { open, setOpen, skip };
}

export function HistoryButton({ onClick }: { onClick: () => void }) {
  const { tr } = useLanguage();
  return <button className="icon-btn shrink-0" aria-label={tr("История чтения")} title={tr("История чтения")}
    aria-haspopup="dialog" onClick={onClick}><History size={18}/></button>;
}

export default function ReadingHistory({ trail, outline, notes, close, go }: {
  trail: ReadingTrail;
  outline: OutlineItem[];
  notes: Annotation[];
  close: () => void;
  go: (page: number, note?: Annotation) => void;
}) {
  const { tr } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const chapters = outline.filter(c => c.page >= 1 && c.page <= trail.count).sort((a,b) => a.page - b.page);
  const chapter = chapters.findLast(c => c.page <= trail.current);
  const next = chapters.find(c => c.page > trail.current);
  const remaining = trail.minutes(trail.count);
  const recent = notes.filter(a => !a.deletedAt && a.type === "note")
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  return <dialog ref={dialog} aria-label={tr("История чтения")} onCancel={close}
    onClick={e => { if (e.target === dialog.current) close(); }}
    className="thin-scroll m-auto max-h-[85dvh] w-[min(420px,94vw)] overflow-y-auto rounded-3xl border border-white/15 bg-[#28221d] text-sm text-[#f6eddf] shadow-2xl backdrop:bg-black/45">
    <div className="p-5">
      <header className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{tr("История чтения")}</h2>
        <button className="icon-btn" onClick={close} aria-label={tr("Закрыть")}><X size={18}/></button>
      </header>
      <div className="my-3 rounded-2xl bg-white/6 p-4">
        <div className="mb-2 flex items-center justify-between">
          {([-1, 1] as const).map(delta => {
            const target = trail.pages[trail.cursor + delta];
            return <button key={delta} disabled={!target} className="flex cursor-pointer items-center gap-1 py-2 text-[#edd298] disabled:cursor-default disabled:opacity-40"
              onClick={() => go(trail.move(delta))}>
              {delta < 0 && <ArrowLeft size={16}/>}
              {delta < 0 ? tr("Назад по истории") : tr("Вперёд по истории")}{target ? " · " + target : ""}
              {delta > 0 && <ArrowRight size={16}/>}
            </button>;
          })}
        </div>
        <p className="font-medium">{tr("Страница {0}", trail.current)} / {trail.count}</p>
        {chapter && <p className="mt-1 break-words">{chapter.title}</p>}
        <div className="mt-2 text-xs leading-5 text-white/75">
          {remaining === null ? tr("Оценка времени появится после трёх перелистываний в темпе чтения.") : <>
            {chapter && <p>{tr("До конца главы ≈ {0} мин", trail.minutes(next ? next.page - 1 : trail.count)!)}</p>}
            <p>{tr("До конца книги ≈ {0} мин", remaining)}</p>
          </>}
        </div>
      </div>
      <h3 className="mb-2 font-medium">{tr("Недавние страницы")}</h3>
      <div className="flex flex-wrap gap-2">
        {trail.recent.map(p => <button key={p} className="min-w-10 cursor-pointer rounded-xl bg-white/10 px-2 py-2 hover:bg-white/20 disabled:text-[#edce8c]"
          disabled={p === trail.current} aria-label={tr("Страница {0}", p)} onClick={() => go(p)}>{p}</button>)}
      </div>
      <h3 className="mt-5 mb-2 font-medium">{tr("Недавние заметки")}</h3>
      {!recent.length && <p className="text-white/60">{tr("В этой книге пока нет заметок.")}</p>}
      {recent.map(note => <button key={note.id} onClick={() => go(note.page, note)}
        className="mb-2 block w-full cursor-pointer rounded-r-lg border-l-2 px-3 py-2 text-left hover:bg-white/5" style={{ borderColor: note.color }}>
        <span className="block text-xs opacity-70">{tr("Страница {0}", note.page)}</span>
        <span className="line-clamp-2 break-words">{note.data.text}</span>
      </button>)}
    </div>
  </dialog>;
}
