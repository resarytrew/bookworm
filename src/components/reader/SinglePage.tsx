"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Minus, Plus, Shrink } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import type { PageStore } from "@/lib/client/pageStore";
import type { Tool } from "@/lib/three/BookScene";
import type { Annotation } from "@/lib/types";
import BookTabs from "./BookTabs";
import FocusSheet, { type SheetTools } from "./FocusSheet";
import { TOOL_KEYS } from "./ToolTray";
import { FullscreenButton, PanelsButton } from "./ViewControls";

interface Position {
  zoom: number;
  page: number;
  top: number;
  left: number;
  width?: number;
  /** "Fit the screen": the whole page is visible and the zoom follows the window size. */
  fit?: boolean;
}

// Zoom is the page width as a share of the viewport width.
const MIN_ZOOM = .3, MAX_ZOOM = 4;

function preferences(key: string): Position {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (Number.isFinite(value.zoom) && value.zoom >= .1 && value.zoom <= MAX_ZOOM &&
        Number.isFinite(value.top) && Number.isFinite(value.left)) return value;
  } catch { /* Storage is optional. */ }
  return { zoom: 1, top: 0, left: 0, page: 0 };
}

export default function SinglePage({ historyButton, store, bookKey, page, onPage, onClose, tools, toolbar,
  onTool, onStep, editor, onCancelNote, children }: {
  store: PageStore;
  bookKey: string;
  page: number;
  onPage: (n: number) => void;
  onClose: () => void;
  tools: SheetTools;
  historyButton: ReactNode;
  toolbar: ReactNode;
  onTool: (tool: Tool) => void;
  onStep: (redo: boolean) => void;
  editor: ReactNode;
  onCancelNote: () => void;
  children: ReactNode;
}) {
  const { tr } = useLanguage();
  const key = "bookworm.sheet." + bookKey;
  const [initial] = useState(() => preferences(key));
  const [chosen, setZoom] = useState(initial.zoom);
  const [fit, setFit] = useState(initial.fit === true);
  const [fitZoom, setFitZoom] = useState(initial.zoom);
  const zoom = fit ? fitZoom : chosen;
  const [visible, setVisible] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const position = useRef(initial);
  const target = useRef<Annotation | null>(null);
  const adjust = (factor: number) => {
    setFit(false);
    setZoom(factor ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor)) : 1);
  };
  const turn = (direction: number) => onPage(Math.min(store.count, Math.max(1, page + direction)));
  const toggle = () => setVisible(v => !v);
  const dismiss = () => editor ? onCancelNote() : onClose();

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (!editor) viewport.current!.focus({ preventScroll: true });
  }, [editor, visible]);

  // Zoom at which the whole page fits the viewport. Fit mode follows it when the window or the controls change.
  useLayoutEffect(() => {
    const el = viewport.current!;
    const measure = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      const z = Math.floor(el.clientHeight * store.W / (el.clientWidth * store.H) * 98) / 100;
      setFitZoom(Math.max(.1, Math.min(MAX_ZOOM, z)));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => resize.disconnect();
  }, [store, visible]);

  // Reserve the page dimensions while rendering. Repainting ink never resets the viewport.
  useLayoutEffect(() => {
    const el = viewport.current!;
    const save = () => {
      position.current = { zoom, page, top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, fit };
      try { localStorage.setItem(key, JSON.stringify(position.current)); } catch { /* Session only */ }
    };
    const restore = () => {
      const saved = position.current;
      const ratio = (el.clientWidth / (saved.width || el.clientWidth)) * zoom / saved.zoom;
      if (saved.page !== page) el.scrollTo(0, 0);
      else {
        const left = saved.left * ratio + el.clientWidth * (zoom / saved.zoom - 1) / 2;
        el.scrollTo(left, saved.top * ratio);
      }
      save();
    };
    restore();
    const resize = new ResizeObserver(restore);
    resize.observe(el);
    el.addEventListener("scroll", save);
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", save);
    };
  }, [zoom, page, key, fit]);

  function reveal(mark: Annotation) {
    const el = viewport.current!;
    const { x = .5, y = .5 } = mark.data;
    el.scrollTo(mark.type === "note" ? x * el.scrollWidth - el.clientWidth / 2 : 0,
      mark.type === "note" ? y * el.scrollHeight - el.clientHeight / 2 : 0);
  }

  useLayoutEffect(() => {
    if (target.current?.page === page) reveal(target.current);
    target.current = null;
  }, [page]);

  useLayoutEffect(() => {
    const line = tools.spoken;
    const el = viewport.current;
    if (!el || !line || line.page !== page) return;
    const word = store.cachedWords(page)[line.from];
    const sheet = el.firstElementChild;
    if (!word || !sheet) return;
    const top = word.y * sheet.clientHeight;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 130) {
      el.scrollTop = top - el.clientHeight * .3;
    }
  }, [tools.spoken, page, store]);

  return <dialog ref={dialog} aria-label={tr("Одна страница")} onCancel={e => { e.preventDefault(); dismiss(); }}
    onKeyDown={e => {
      const shortcut = TOOL_KEYS[e.code];
      if (e.defaultPrevented || editor || e.altKey || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.code !== "KeyZ") return;
        onStep(e.shiftKey);
      } else if (e.key === "ArrowLeft") turn(-1);
      else if (e.key === "ArrowRight") turn(1);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") viewport.current!.scrollBy(0, e.key === "ArrowUp" ? -90 : 90);
      else if (e.key === "+" || e.key === "=") adjust(1.25);
      else if (e.key === "-") adjust(.8);
      else if (e.key === "0") adjust(0);
      else if (e.code === "KeyW" && !e.repeat) setFit(f => !f);
      else if (e.code === "KeyI" && !e.repeat) toggle();
      else if (e.code === "KeyD" && !e.repeat) onClose();
      else if (shortcut && !e.repeat) { setVisible(true); onTool(shortcut); }
      else return;
      e.preventDefault();
    }}
    className="m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#211d19] text-[#f4ecdc] backdrop:bg-black">
    <div inert={!!editor} className={`flex h-full flex-col ${visible ? "max-[959px]:pb-16" : ""}`}>
      {visible && <header className="flex h-12 shrink-0 items-center justify-between px-2 text-sm tabular-nums min-[960px]:h-14 max-sm:px-0 max-sm:[&_.icon-btn]:w-[8vw] max-sm:text-xs">
        <button className="icon-btn gap-2 sm:w-auto sm:px-3" aria-label={tr("Вернуться к развороту (Esc)")}
          title={tr("Вернуться к развороту (Esc)")} onClick={onClose}>
          <BookOpen size={18}/><span className="hidden sm:inline">{tr("Вернуться к книге")}</span>
        </button>
        <div className="flex items-center">
          <button className="icon-btn" disabled={page === 1} aria-label={tr("Назад")} onClick={() => turn(-1)}><ChevronLeft size={18}/></button>
          <span aria-live="polite" className="whitespace-nowrap">{page} / {store.count}</span>
          <button className="icon-btn" disabled={page === store.count} aria-label={tr("Вперёд")} onClick={() => turn(1)}><ChevronRight size={18}/></button>
          <span className="mx-2 hidden h-4 border-l border-white/20 sm:block" />
          <button className="icon-btn" disabled={zoom <= MIN_ZOOM} aria-label={tr("Уменьшить")} onClick={() => adjust(.8)}><Minus size={17}/></button>
          <button className="min-w-10 cursor-pointer text-[#ebd4a1]" aria-label={tr("Сбросить масштаб")} onClick={() => adjust(0)}>{Math.round(zoom * 100)}%</button>
          <button className="icon-btn" disabled={zoom >= MAX_ZOOM} aria-label={tr("Приблизить")} onClick={() => adjust(1.25)}><Plus size={17}/></button>
          <button className="icon-btn" data-on={fit} aria-pressed={fit} aria-label={tr("Вписать страницу")}
            title={tr("Вписать страницу (W)")} onClick={() => setFit(f => !f)}><Shrink size={17}/></button>
        </div>
        <div className="flex flex-col items-center max-[959px]:absolute max-[959px]:bottom-1 max-[959px]:left-1/2 max-[959px]:z-10 max-[959px]:-translate-x-1/2">
          {toolbar}
        </div>
        <div className="flex">
          {historyButton}
          <PanelsButton visible onToggle={toggle} />
          <FullscreenButton />
        </div>
      </header>}
      <div className="relative min-h-0 flex-1">
        <div ref={viewport} tabIndex={0} className="thin-scroll h-full overflow-auto overscroll-contain outline-none [overflow-anchor:none]">
          <FocusSheet key={page} store={store} page={page} zoom={zoom} tools={tools} onTap={toggle} onTurn={turn}/>
        </div>
        {initial.page === page && initial.top > 0 && <div aria-hidden="true" className="resume-line pointer-events-none absolute inset-x-0 top-[30%]" />}
        {visible && <BookTabs annotations={tools.marks} page={page} onJump={mark => {
          if (page === mark.page) reveal(mark);
          else {
            target.current = mark;
            onPage(mark.page);
          }
        }} />}
      </div>
      {!visible && <PanelsButton visible={false} onToggle={toggle} />}
    </div>
    {editor}
    {children}
  </dialog>;
}
