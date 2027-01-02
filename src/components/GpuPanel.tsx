"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/client/i18n";

type Count = { frames: number; calls: number };
type Sample = Count & { ms: number; viewport: string };
const empty = { frames: 0, calls: 0 };

export function GpuPanel() {
  const { tr } = useLanguage();
  const [small, collapse] = useState(false);
  const [live, show] = useState({ fps: 0, calls: 0 });
  const [sample, result] = useState<Sample | "running" | "interrupted" | "unavailable" | null>(null);
  const [copied, setCopied] = useState(false);
  const [side, move] = useState(false);
  const count = useRef({ ...empty });
  const measurement = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!window.WebGL2RenderingContext) return;
    // Only count submissions from Three.js canvases, including shadow and mirror
    // passes. A document timeline timestamp is shared by all passes in a frame.
    const proto = WebGL2RenderingContext.prototype;
    let stamp: CSSNumberish | null = null;
    let timer: number | undefined;
    let start = 0;
    let previous = { ...empty };
    let last = 0;
    function publish() {
      const now = performance.now();
      const { frames, calls } = count.current;
      if (now - last >= 500) {
        show({ fps: 0, calls: 0 });
        timer = undefined;
        return;
      }
      const rate = 1000 / (now - start);
      show({ fps: Math.round((frames - previous.frames) * rate), calls: Math.round((calls - previous.calls) * rate) });
      previous = { frames, calls };
      start = now;
      timer = window.setTimeout(publish, 500);
    }
    const methods = ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const;
    const restore = methods.map(key => {
      const draw = proto[key];
      proto[key] = function(this: WebGL2RenderingContext, ...args: number[]) {
        const canvas = this.canvas;
        if (canvas instanceof HTMLCanvasElement && canvas.isConnected && canvas.hasAttribute("data-engine")) {
          const time = document.timeline.currentTime;
          if (time !== stamp || timer === undefined) {
            stamp = time;
            last = performance.now();
            if (timer === undefined) {
              start = last;
              previous = { ...count.current };
              timer = window.setTimeout(publish, 500);
            }
            count.current.frames++;
          }
          count.current.calls++;
        }
        Reflect.apply(draw, this, args);
      };
      return () => { Reflect.set(proto, key, draw); };
    });
    function interrupt() {
      if (measurement.current === undefined) return;
      clearTimeout(measurement.current);
      measurement.current = undefined;
      result("interrupted");
    }
    document.addEventListener("visibilitychange", interrupt);
    window.addEventListener("blur", interrupt);
    return () => {
      restore.forEach(fn => fn());
      clearTimeout(timer);
      clearTimeout(measurement.current);
      document.removeEventListener("visibilitychange", interrupt);
      window.removeEventListener("blur", interrupt);
    };
  }, []);

  function measure() {
    setCopied(false);
    const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-engine]");
    const gl = canvas?.getContext("webgl2");
    if (!canvas || !gl || gl.isContextLost()) return result("unavailable");
    result("running");
    const before = { ...count.current };
    const start = performance.now();
    const viewport = window.innerWidth + "×" + window.innerHeight + " @" + window.devicePixelRatio;
    measurement.current = window.setTimeout(() => {
      measurement.current = undefined;
      if (document.hidden || !document.hasFocus()) return result("interrupted");
      if (!canvas.isConnected || gl.isContextLost()) return result("unavailable");
      result({ frames: count.current.frames - before.frames, calls: count.current.calls - before.calls,
        ms: Math.round(performance.now() - start), viewport });
    }, 10000);
  }

  const active = live.calls > 0;
  const status = active ? "Rendering" : "Idle";
  const build = process.env.NEXT_PUBLIC_BOOKWORM_COMMIT || "local";
  const done = sample && typeof sample === "object" ? sample : null;
  const summary = done && [done.ms + " ms", done.frames + " frames", done.calls + " WebGL calls"].join(" · ");
  const report = done ? ["Bookworm Mac GPU test " + build, summary, done.viewport, navigator.userAgent].join("\n") : "";
  const style = "cursor-pointer rounded-md bg-white/10 px-2 py-1 hover:bg-white/20 disabled:opacity-60";
  return (
    <aside aria-label="WebGL diagnostics" data-gpu-test="" style={{[side ? "right" : "left"]: 12}}
      className="fixed top-[76px] z-[9999] max-w-[calc(100vw-24px)] rounded-xl border border-white/20 bg-[#151918] p-2 text-xs text-white shadow-lg tabular-nums">
      <div className="flex items-center gap-2">
        <button className="cursor-pointer px-1 py-0.5" aria-expanded={!small} onClick={()=>collapse(!small)}>
          <strong>MAC TEST</strong> <span className={active ? "text-amber-300" : "text-emerald-300"}>● {status}</span> {small ? "+" : "−"}
        </button>
        {!small && <button className={style} aria-label={tr("Сменить сторону")} onClick={()=>move(!side)}>↔</button>}
      </div>
      {!small && <div className="mt-2 grid gap-2 px-1 pb-1">
        <div className="flex justify-between gap-4 font-mono"><span>{live.fps} FPS</span><span>{live.calls} draws/s</span></div>
        <button className={style} disabled={sample==="running"} onClick={measure}>
          {sample==="running" ? tr("Замер идёт…") : tr("Замерить 10 с")}
        </button>
        {sample==="unavailable" && <p>WebGL unavailable</p>}
        {sample==="interrupted" && <p>{tr("Замер прерван. Оставьте вкладку активной.")}</p>}
        {done && <>
          <output className="font-mono">{done.frames} frames · {done.calls} draws</output>
          <button className={style} onClick={async()=>{
            try { await navigator.clipboard.writeText(report); setCopied(true); }
            catch { window.prompt(tr("Скопируйте результат"), report); }
          }}>{copied ? "✓" : tr("Копировать результат")}</button>
        </>}
        <span className="text-[10px] text-white/60">WebGL · {build}</span>
      </div>}
    </aside>
  );
}
