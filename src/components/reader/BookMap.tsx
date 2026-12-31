"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Bookmark, ChevronDown, ChevronLeft, ChevronRight, List, LocateFixed, Pin, PinOff, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { mapBlock } from "@/lib/client/bookMap";
import type { PageStore } from "@/lib/client/pageStore";
import type { OutlineItem } from "@/lib/client/pdf";
import type { Annotation } from "@/lib/types";
import "./bookMap.css";

export default function BookMap({ title, store, current, held, outline, annotations, onClose, onJump, onPin }: {
  title: string;
  store: PageStore;
  current: number;
  held: number | null;
  outline: OutlineItem[];
  annotations: Annotation[];
  onClose: () => void;
  onJump: (page: number) => void;
  onPin: (page: number | null) => void;
}) {
  const { tr } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [selected, select] = useState(current);
  const { count, aspect } = store;
  const { first, last, spreads } = mapBlock(selected, count);
  const chapters = useMemo(() => outline.filter(c => c.page >= 1 && c.page <= count)
    .sort((a, b) => a.page - b.page), [outline, count]);
  const chapter = chapters.findLast(c => c.page <= selected);
  const marks = useMemo(() => {
    const result = new Map<number, Set<string>>();
    for (const { page, color } of annotations) {
      if (!result.has(page)) result.set(page, new Set());
      result.get(page)!.add(color);
    }
    return [...result].sort(([a], [b]) => a - b);
  }, [annotations]);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    grid.current?.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  useLayoutEffect(() => {
    grid.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  useEffect(() => {
    let cancelled = false;
    const sheets = Array.from(grid.current!.querySelectorAll("canvas"));
    async function paint() {
      while (!cancelled && sheets.length) {
        const canvas = sheets.shift()!;
        try {
          await store.thumbnail(Number(canvas.dataset.page), canvas);
        } catch {
          canvas.hidden = true;
        }
      }
    }
    // Let rapid slider moves settle before starting another pair of decodes.
    const timer = window.setTimeout(() => {
      void paint();
      void paint();
    }, 65);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [first, last, store, annotations]);

  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = preview.current!;
    const wide = window.matchMedia("(min-width: 861px) and (min-height: 580px)");
    let timer: number;
    function render() {
      clearTimeout(timer);
      if (!wide.matches) return;
      timer = window.setTimeout(async () => {
        try {
          const draw = await store.referencePage(selected);
          if (!canvas.isConnected) return;
          const page = draw();
          canvas.width = page.width;
          canvas.height = page.height;
          canvas.getContext("2d")!.drawImage(page, 0, 0);
        } catch {
          if (canvas.isConnected) canvas.hidden = true;
        }
      }, 140);
    }
    render();
    wide.addEventListener("change", render);
    return () => {
      clearTimeout(timer);
      wide.removeEventListener("change", render);
    };
  }, [selected, store]);

  const pinned = selected === held;
  const pinLabel = pinned ? tr("Открепить стр. {0}", selected) : tr("Закрепить стр. {0}", selected);
  const multipleBlocks = first > 1 || last < count;
  const [draft, setDraft] = useState<string | null>(null);
  const move = (n: number) => select(Math.max(1, Math.min(count, n)));
  function commitPage() {
    if (draft) move(Number(draft));
    setDraft(null);
  }
  const pageLabel = (n: number) => tr("Страница") + " " + n;
  return (
    <dialog ref={dialog} className="book-map" aria-label={tr("Карта книги")}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === dialog.current) onClose(); }}
      onKeyDown={e => {
        if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement ||
          e.altKey || e.ctrlKey || e.metaKey) return;
        switch (e.key) {
          case "Enter":
            if (e.target !== grid.current) return;
            onJump(selected);
            break;
          case "ArrowLeft": move(selected - 1); break;
          case "ArrowRight": move(selected + 1); break;
          case "PageUp": move(first - 1); break;
          case "PageDown": move(last + 1); break;
          case "Home": move(1); break;
          case "End": move(count); break;
          default: return;
        }
        e.preventDefault();
        grid.current?.focus({ preventScroll: true });
      }}>
      <header>
        <div className="map-title">
          <span>{tr("Карта книги")}</span>
          <h2 title={title}>{title}</h2>
        </div>
        {(chapters.length > 0 || marks.length > 0 || held !== null) && <nav>
          {chapters.length > 0 && <label><List size={16} /><select aria-label={tr("Оглавление")} value={chapter?.page ?? ""}
            onChange={e => select(Number(e.target.value))}>
            <option disabled value="">{tr("Оглавление")}</option>
            {chapters.map((c, i) => <option key={i} value={c.page}>{c.page} · {c.title}</option>)}
          </select><ChevronDown size={14} /></label>}
          {(marks.length > 0 || held) && <label><Bookmark size={16} /><select aria-label={tr("Мои места")} value=""
            onChange={e => select(Number(e.target.value))}>
            <option disabled value="">{tr("Мои места")}</option>
            {held && <option value={held}>{tr("Закреплена стр. {0}", held)}</option>}
            {marks.map(([n]) => <option key={n} value={n}>{pageLabel(n)}</option>)}
          </select><ChevronDown size={14} /></label>}
        </nav>}
        <button className="map-location" data-active={selected === current} onClick={() => select(current)}>
          <LocateFixed size={16} />{tr("Читаю · {0}", current)}
        </button>
        <button className="icon-btn" aria-label={tr("Закрыть")} onClick={onClose}><X size={20}/></button>
      </header>
      <div className="map-body">
        <div className="map-browser">
          <div className="map-grid thin-scroll" ref={grid} tabIndex={-1} data-dense={last - first >= 8}>
            {spreads.flat().map(n => (
              <button key={n} style={{ maxWidth: `calc(var(--sheet-height) / ${aspect})` }}
                aria-pressed={n === selected}
                aria-current={n === current ? "page" : undefined} aria-label={pageLabel(n)}
                onClick={() => select(n)} onDoubleClick={() => onJump(n)}>
                <span className="map-sheet" style={{ aspectRatio: 1 / aspect }}>
                  <canvas data-page={n} />
                  <small>{tr("Не удалось открыть страницу")}</small>
                  <i>{[...(marks.find(([p]) => p === n)?.[1] ?? [])].slice(0, 4).map(color =>
                    <b key={color} style={{ backgroundColor: color }}/>)}</i>
                  {held === n && <Pin size={17} />}
                </span>
                <span>{n}</span>
              </button>
            ))}
          </div>
          {multipleBlocks && <div className="map-range">
            <button className="icon-btn" disabled={first === 1} aria-label={tr("Назад")} onClick={() => move(first - 1)}><ChevronLeft size={18}/></button>
            <span>{first}–{last}</span>
            <button className="icon-btn" disabled={last === count} aria-label={tr("Вперёд")} onClick={() => move(last + 1)}><ChevronRight size={18}/></button>
          </div>}
        </div>
        <aside className="map-preview">
          <div style={{ aspectRatio: 1 / aspect, width: `min(100cqw, (100cqh - 36px) / ${aspect})` }}>
            <canvas ref={preview} key={selected} aria-hidden="true" />
            <small>{tr("Не удалось открыть страницу")}</small>
          </div>
          <span>{chapter?.title ?? pageLabel(selected)}</span>
        </aside>
      </div>
      <footer>
        <label className="map-page">
          <input type="text" inputMode="numeric" aria-label={tr("Перейти")}
            value={draft ?? selected} onFocus={e => e.target.select()}
            onChange={e => setDraft(e.target.value.replace(/\D/g, "").slice(0, String(count).length))}
            onBlur={commitPage}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
                grid.current?.focus({ preventScroll: true });
              }
            }} />
          <span aria-live="polite"><span className="sr-only">{selected}</span> / {count}</span>
        </label>
        <input type="range" aria-label={tr("Страница")} min={1} max={count} value={selected}
          style={{ backgroundSize: `${count > 1 ? (selected - 1) * 100 / (count - 1) : 100}% 3px, 100% 3px` }}
          onChange={e => select(Number(e.target.value))} />
        <button className="icon-btn map-pin" data-on={pinned}
          title={pinLabel} aria-label={pinLabel} onClick={() => onPin(pinned ? null : selected)}>
          {pinned ? <PinOff size={18}/> : <Pin size={18}/>}
        </button>
        <button className="binding-button" onClick={() => onJump(selected)}>{tr("Перейти сюда")}<ArrowRight size={16}/></button>
      </footer>
    </dialog>
  );
}
