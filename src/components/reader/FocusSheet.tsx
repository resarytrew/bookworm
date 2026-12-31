"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useLanguage } from "@/lib/client/i18n";
import { inkAt, inkDistance, strokeData } from "@/lib/client/inkBounds";
import { selectionData, wordAt } from "@/lib/client/pdf";
import { beginStroke, toolTouch } from "@/lib/client/sound";
import type { PageStore } from "@/lib/client/pageStore";
import type { BookEvents, Tool } from "@/lib/three/BookScene";
import type { Annotation } from "@/lib/types";
import type { NoteDraft } from "./Popovers";

export interface SheetTools {
  spoken?: import("@/lib/client/narration").Spoken | null;
  tool: Tool;
  color: string;
  width: number;
  haptics: boolean;
  marks: Annotation[];
  onNote: (note: NoteDraft) => void;
  onCreate: BookEvents["onCreate"];
  onErase: BookEvents["onErase"];
}

type Point = [number, number];
type Gesture = {
  id: number;
  x: number;
  y: number;
  points: Point[];
  anchor: number | null;
  end: number | null;
  feedback?: ReturnType<typeof beginStroke>;
  erased: Set<string>;
};

export default function FocusSheet({ store, page, zoom, tools, onTap, onTurn }: {
  store: PageStore;
  page: number;
  zoom: number;
  tools: SheetTools;
  onTap: () => void;
  onTurn: (dir: number) => void;
}) {
  const { tr } = useLanguage();
  const { tool, color, width, marks, haptics, onCreate, onErase, onNote } = tools;
  const sheet = useRef<HTMLDivElement>(null);
  const paint = useRef<() => HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    void store.getWords(page);
    store.referencePage(page).then(render => {
      if (stopped) return;
      paint.current = render;
      const canvas = render();
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      sheet.current!.replaceChildren(canvas);
    }).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; paint.current = null; };
  }, [store, page]);

  useEffect(() => { paint.current?.(); }, [marks, tools.spoken]);
  useEffect(() => () => {
    gesture.current?.feedback?.stop();
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    store.setDraft(null);
    paint.current?.();
  }, [store, tool]);

  function pointer(e: PointerEvent<HTMLDivElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));
    const touch = e.pointerType === "touch";
    const pad = touch ? 5 : 1.6;
    const words = store.cachedWords(page);
    const pick = () => wordAt(words, x, y, pad / bounds.width, pad / bounds.height);
    const down = e.type === "pointerdown";
    const up = e.type === "pointerup";
    if (down) {
      if (!paint.current || e.button !== 0 || !e.isPrimary || gesture.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const anchor = tool === "highlight" || tool === "underline" ? pick() : null;
      const drawing = tool !== "hand" && tool !== "note";
      if (drawing && haptics && touch) navigator.vibrate?.(8);
      gesture.current = {
        id: e.pointerId, x: e.clientX, y: e.clientY, points: [[x, y]], anchor, end: anchor,
        feedback: drawing ? beginStroke(tool) : undefined, erased: new Set(),
      };
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (up || e.type === "pointercancel") {
      gesture.current = null;
      g.feedback?.stop();
      store.setDraft(null);
      paint.current?.();
      if (!up) return;
    }
    if (tool === "hand" || tool === "note") {
      if (!up) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (tool === "hand" && zoom <= 1 && Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) {
        onTurn(dx < 0 ? 1 : -1);
        return;
      }
      if (Math.hypot(dx, dy) > 7) return;
      const existing = marks.find(a => a.page === page && a.type === "note" &&
        inkDistance(a, x, y, store.aspect) <= (touch ? 6 : 1) / bounds.width);
      if (!existing && tool === "hand") return onTap();
      if (!existing) {
        toolTouch("note");
        if (haptics && touch) navigator.vibrate?.(8);
      }
      onNote({ page, px: x, py: y, x: e.clientX, y: e.clientY, existing });
      return;
    }
    if (!up) g.feedback?.move(Math.hypot(e.movementX, e.movementY), e.pressure || .5);
    if (tool === "eraser") {
      const mark = inkAt(marks, page, x, y, store.aspect, (touch ? 6 : 2.5) / bounds.width);
      if (mark && !g.erased.has(mark.id)) {
        g.erased.add(mark.id);
        onErase(mark.id);
      }
      return;
    }

    if (g.anchor !== null) {
      const end = pick() ?? g.end;
      if (!down && !up && end === g.end) return;
      g.end = end;
    } else {
      const last = g.points.at(-1)!;
      if (g.points.length < 6000 && Math.hypot(x - last[0], (y - last[1]) * store.aspect) > .00065)
        g.points.push([+x.toFixed(5), +y.toFixed(5)]);
      if (tool === "highlight" && g.points.length < 2) return;
      if (tool === "underline" && Math.abs(x - g.points[0][0]) < .001) return;
    }
    const data = g.anchor !== null && g.end !== null
      ? selectionData(words, g.anchor, g.end) : strokeData(tool, g.points, width);
    if (up) onCreate({ page, type: tool, color, data });
    else {
      store.setDraft({ id: "draft", createdAt: "", page, type: tool, color, data });
      if (!frame.current) frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        paint.current?.();
      });
    }
  }

  return <div ref={sheet} className="mx-auto shadow-2xl" aria-label={tr("Страница {0}", page)}
    style={{ width: zoom * 100 + "%", aspectRatio: store.W + " / " + store.H,
      touchAction: tool === "hand" || tool === "note" ? (zoom <= 1 ? "pan-y pinch-zoom" : "auto") : "none",
      cursor: tool === "hand" ? "default" : "crosshair" }}
    onPointerDown={pointer} onPointerMove={pointer} onPointerUp={pointer} onPointerCancel={pointer}>
    {failed && <p role="alert" className="text-center">{tr("Не удалось открыть страницу")}</p>}
  </div>;
}
