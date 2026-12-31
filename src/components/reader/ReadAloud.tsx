"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Pause, Play, Square, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { basePath } from "@/lib/client/api";
import { Narration, type Spoken } from "@/lib/client/narration";
import type { PageStore } from "@/lib/client/pageStore";
import { rectsForRange } from "@/lib/client/pdf";
import type { BookScene } from "@/lib/three/BookScene";

const voices = ["Assistant ♀", "Assistant ♂", "News ♀", "News ♂", "Story ♀", "Story ♂", "Promo ♀", "Promo ♂"];

export default function ReadAloud({ store, scene, page, onPage, onLine, close, mode }: {
  store: PageStore;
  scene: React.RefObject<BookScene | null>;
  page: number;
  onPage: (page: number) => void;
  onLine: (line: Spoken | null) => void;
  close: () => void;
  mode: "book" | "text" | "sheet";
}) {
  const { tr } = useLanguage();
  const [voice, setVoice] = useState(4);
  const [speed, setSpeed] = useState(1);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "error" | "empty">("idle");
  const session = useRef<Narration | null>(null);
  const cursor = useRef<Spoken | null>(null);
  const expected = useRef(page);
  const busy = state === "loading" || state === "playing" || state === "paused";

  const clear = useCallback(() => {
    session.current?.close();
    session.current = null;
    cursor.current = null;
    store.setSpeech(null);
    onLine(null);
  }, [store, onLine]);

  useEffect(() => clear, [clear]);

  const stop = useCallback((next: "idle" | "empty" | "error" = "idle") => {
    clear();
    setState(next);
  }, [clear]);

  useEffect(() => {
    if (session.current && page !== expected.current) stop();
  }, [page, stop]); // Manual navigation cancels the queue.

  async function start(nextVoice = voice, nextSpeed = speed) {
    // Discard pre-generated audio but keep the highlighted sentence in place.
    session.current?.close();
    session.current = null;
    const from = cursor.current?.page === page ? cursor.current.from : 0;
    expected.current = page;
    setState("loading");
    let current: Narration;
    try {
      current = new Narration(basePath, nextVoice, nextSpeed);
    } catch { stop("error"); return; }
    session.current = current;
    try {
      const spoken = await current.read(store, page, async line => {
        if (session.current !== current) return;
        cursor.current = line;
        if (expected.current !== line.page) {
          expected.current = line.page;
          if (mode === "book") scene.current?.goTo(line.page);
          onPage(line.page);
        }
        while (mode === "book" && scene.current?.turning && session.current === current) {
          await new Promise(requestAnimationFrame);
        }
        if (session.current !== current) return;
        const rects = rectsForRange(store.cachedWords(line.page), line.from, line.to);
        store.setSpeech({ page: line.page, rects });
        onLine(line);
        setState(s => s === "paused" ? s : "playing");
      }, from);
      if (session.current === current) stop(spoken ? "idle" : "empty");
    } catch {
      if (session.current === current) stop("error");
    }
  }

  function change(nextVoice: number, nextSpeed: number) {
    setVoice(nextVoice);
    setSpeed(nextSpeed);
    if (state === "playing" || state === "loading") void start(nextVoice, nextSpeed);
  }

  async function toggle() {
    const current = session.current;
    if (!current) return start();
    if (state === "paused" && (current.voice !== voice || current.speed !== speed)) return start();
    try {
      if (state === "paused") await current.resume();
      else await current.pause();
      if (session.current === current) setState(state === "paused" ? "playing" : "paused");
    } catch { if (session.current === current) stop("error"); }
  }

  const action = state === "playing" ? tr("Пауза") : state === "paused" ? tr("Продолжить чтение") : tr("Читать вслух");
  return <section aria-label="Tiny Voca English" onKeyDown={e => { if (e.code === "Space") e.stopPropagation(); }}
    className={`glass absolute left-1/2 z-30 w-max max-w-[96vw] -translate-x-1/2 rounded-3xl px-2 py-1 text-sm text-white ${mode === "book" ? "top-16" : mode === "sheet" ? "bottom-20" : "bottom-5"}`}>
    <div className="flex items-center gap-1">
      <button className="icon-btn" disabled={state === "loading"} aria-label={action} title={action} onClick={toggle}>
        {state === "loading" ? <LoaderCircle className="animate-spin" size={18}/> : state === "playing" ? <Pause size={18}/> : <Play size={18}/>}
      </button>
      <select className="max-w-[34vw] cursor-pointer bg-transparent text-xs"
        aria-label={tr("Голос")} value={voice} onChange={e => change(Number(e.target.value), speed)}>
        {voices.map((name, i) => <option className="bg-stone-900" key={name} value={i}>EN · {name}</option>)}
      </select>
      <select className="cursor-pointer bg-transparent text-xs"
        aria-label={tr("Скорость")} value={speed} onChange={e => change(voice, Number(e.target.value))}>
        {[.75, 1, 1.15, 1.25, 1.5].map(n => <option className="bg-stone-900" key={n} value={n}>{n}×</option>)}
      </select>
      {busy && <button className="icon-btn" aria-label={tr("Остановить")} onClick={() => stop()}><Square size={15}/></button>}
      <button className="icon-btn" aria-label={tr("Закрыть")} onClick={close}><X size={18}/></button>
    </div>
    {!busy && <p role="status" className="max-w-72 px-2 pb-1 text-center text-xs text-white/80">
      {state === "error" ? tr("Не удалось запустить озвучку. Проверьте подключение и повторите.") :
        state === "empty" ? tr("Нет английского текста для чтения.") : tr("Tiny Voca English · первая загрузка 40 МБ")}
    </p>}
  </section>;
}
