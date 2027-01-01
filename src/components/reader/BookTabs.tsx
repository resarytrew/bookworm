"use client";

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLanguage } from "@/lib/client/i18n";
import type { BookScene } from "@/lib/three/BookScene";
import type { Annotation } from "@/lib/types";
import type { DeskSession } from "@/lib/client/deskSession";
import "./bookTabs.css";

type Props<T extends Annotation> = {
  annotations: T[];
  notebook?:DeskSession;
  page: number;
  scene?: RefObject<BookScene | null>;
  spread?: number;
  onJump: (mark:T, anchor:DOMRect) => void;
};

export default function BookTabs<T extends Annotation>({ annotations, page, scene, spread, notebook, onJump }: Props<T>) {
  const { tr } = useLanguage();
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const [selected, select] = useState<string>();
  const [preview, show] = useState<{ text: string; color: string; x: number; y: number }>();
  const tabs = useMemo(() => annotations
    .filter(a => a.type === "note" || a.type === "bookmark")
    .sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)), [annotations]);

  // In portrait only one outer edge is on screen. Keep both directions reachable.
  const before = spread === undefined
    ? (scene && page % 2 === 0 ? tabs : [])
    : tabs.filter(a => a.page <= spread * 2 + (notebook ? 1 : 0));
  const after = tabs.slice(before.length);
  const current = tabs.find(a => a.page === page && a.id === selected) ?? tabs.find(a => a.page === page);

  useLayoutEffect(() => {
    if (notebook) {
      notebook.setNotebookRails([left.current,right.current]);
      return ()=>notebook.setNotebookRails([]);
    }
    const book = scene?.current;
    if (!book) return;
    book.setTabRails(left.current, right.current);
    return () => book.setTabRails(null, null);
  }, [scene, notebook, before.length, after.length]);

  useLayoutEffect(() => {
    // A jump can move the chosen tab to the opposite stack of pages.
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, before.length]);

  function peek(button: HTMLButtonElement, text: string, color: string) {
    const box = button.getBoundingClientRect();
    const x = box.left < window.innerWidth / 2 ? box.right + 8 : box.left - 8;
    show({ text, color, x, y: Math.max(8, Math.min(box.top, window.innerHeight - 112)) });
  }

  function rail(marks: T[], side: "left" | "right") {
    if (!marks.length) return null;
    return <div ref={side === "left" ? left : right} className="book-tabs"
      data-edge={scene || notebook ? side : "sheet"} hidden={!!scene || !!notebook} onScroll={() => show(undefined)}>
      {marks.map(mark => {
        const note = mark.type === "note";
        const label = note ? tr("Заметка на стр.") + " " + mark.page : tr("Закладка на стр. {0}", mark.page);
        const text = (mark.data.text || mark.data.label || "").trim().slice(0, 180);
        const title = text ? label + " · " + text : label;
        return <button key={mark.id} aria-label={title} ref={mark === current ? active : undefined}
          data-kind={mark.type} aria-current={mark === current ? "page" : undefined}
          onPointerEnter={e => { if (e.pointerType !== "touch") peek(e.currentTarget, title, mark.color); }}
          onPointerLeave={() => show(undefined)}
          onFocus={e => { if (e.currentTarget.matches(":focus-visible")) peek(e.currentTarget, title, mark.color); }}
          onBlur={() => show(undefined)}
          onKeyDown={e => { if (e.code === "Space") e.stopPropagation(); }}
          onClick={e => { show(undefined); select(mark.id); onJump(mark,e.currentTarget.getBoundingClientRect()); }}>
          <span style={{ backgroundColor: mark.color }}>{mark.page}</span>
        </button>;
      })}
    </div>;
  }

  return <>
    {rail(before, "left")}
    {rail(after, "right")}
    {preview && <div aria-hidden="true" className="glass book-tab-preview"
      style={{ top: preview.y, left: preview.x, borderLeftColor: preview.color,
        translate: preview.x > window.innerWidth / 2 ? "-100% 0" : undefined }}>
      {preview.text}
    </div>}
  </>;
}
