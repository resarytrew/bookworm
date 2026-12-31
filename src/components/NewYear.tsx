"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Snowflake, X } from "lucide-react";
import { basePath } from "@/lib/client/api";
import { useLanguage } from "@/lib/client/i18n";
import styles from "./NewYear.module.css";

const preference = "bookworm.shelf.newYear";

export function useNewYear() {
  const [mode, setMode] = useState("auto");
  const [season, setSeason] = useState(false);
  useEffect(() => {
    let timer: number;
    const update = () => {
      const now = new Date();
      const month = now.getMonth(), day = now.getDate();
      setSeason((month === 11 && day >= 20) || (month === 0 && day <= 14));
      timer = window.setTimeout(update, +new Date(now.getFullYear(), month, day + 1) - +now);
    };
    timer = window.setTimeout(() => {
      try { setMode(localStorage.getItem(preference) || "auto"); } catch { /* Keep calendar mode */ }
      update();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  return {
    enabled: mode === "on" || (mode === "auto" && season),
    mode,
    change(value: string) {
      setMode(value);
      try { localStorage.setItem(preference, value); } catch { /* Session only */ }
    },
  };
}

export function NewYearSetting({ mode, change }: ReturnType<typeof useNewYear>) {
  const { tr } = useLanguage();
  return <label className="mt-4 flex flex-wrap items-center gap-2 text-sm text-[#ebd4a1]">
    <Snowflake size={17} /> {tr("Новогодние украшения")}
    <select className="ml-auto cursor-pointer rounded-lg bg-[#241307] p-2" value={mode} onChange={e => change(e.target.value)}>
      <option value="auto">{tr("С 20 декабря по 14 января")}</option>
      <option value="on">{tr("Всегда")}</option>
      <option value="off">{tr("Никогда")}</option>
    </select>
  </label>;
}

const wishes = [
  "Пусть в новом году у вас всегда будет время ещё на одну главу.",
  "Пусть случайная книга на полке станет любимой.",
  "Желаем тёплых вечеров и историй, которыми захочется делиться.",
  "Пусть в этом году сбудется то, о чём вы пока читали только в книгах.",
];

// Positions of the lights in the fir branch artwork, in percent.
const lights = [[8,23], [13,33], [19,44], [23,47], [27,67], [30,49], [34,81],
  [41,79], [45,72], [52,69], [59,65], [61,70], [70,66], [75,47], [78,51], [86,37], [94,22]];

export function NewYear({ compact, paused }: { compact: boolean; paused: boolean }) {
  const { tr } = useLanguage();
  const [snow, setSnow] = useState(1);
  const [color, setColor] = useState(0);
  const [wish, setWish] = useState(0);
  const card = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const burst = useRef<(x: number, y: number) => void>(null);
  useEffect(() => {
    if (paused || !canvas.current) return;
    return winterSky(canvas.current, snow, burst);
  }, [snow, paused]);

  const snowLabel = tr(["Включить снег", "Усилить снегопад", "Выключить снег"][snow]);
  const starLabel = tr("Запустить салют");
  const garlandLabel = tr("Сменить цвет гирлянды");
  const giftLabel = tr("Открыть подарок");
  const art = (name: string) => ({ backgroundImage: 'url("' + basePath + '/' + name + '.webp")' });

  return <div className={styles.scene} data-compact={compact} data-color={color}>
    <canvas ref={canvas} aria-hidden="true" />
    {["left", "right"].map(side => <div key={side} className={styles.branch} data-side={side}>
      <button className={styles.fir} style={art("fir")} title={garlandLabel} aria-label={garlandLabel}
        onClick={() => setColor(c => (c + 1) % 3)}>
        {lights.map(([x, y], i) => <span key={x} style={{
          left: x + "%", top: y + "%", animationDelay: -i * 1.3 + "s",
        }} />)}
      </button>
      {["bauble", "star"].map(kind => {
        const star = kind === "star";
        const label = star ? starLabel : snowLabel;
        return <button key={kind} className={styles.toy} data-kind={kind} aria-label={label} title={label}
          onClick={event => {
            if (!star) return setSnow(n => (n + 1) % 3);
            const box = event.currentTarget.getBoundingClientRect();
            burst.current?.(box.left + box.width / 2, box.bottom);
          }}>
          <span className={styles.pendant}><span style={art(kind)} /></span>
        </button>;
      })}
    </div>)}
    <button className={styles.gift} title={giftLabel} aria-label={giftLabel} onClick={() => {
      setWish(Math.floor(Math.random() * wishes.length));
      card.current?.showModal();
    }}><span style={art("gift")} /></button>
    <dialog className={styles.card} ref={card} aria-labelledby="wish-title" onKeyDown={e => e.stopPropagation()}
      onClick={e => { if (e.target === e.currentTarget) card.current?.close(); }}>
      <div>
        <button className={styles.close} aria-label={tr("Закрыть")} onClick={() => card.current?.close()}><X size={21} /></button>
        <span style={art("star")} />
        <h2 id="wish-title">{tr("С Новым годом!")}</h2>
        <p aria-live="polite">{tr(wishes[wish])}</p>
        <button className={styles.next} onClick={() => setWish(i => (i + 1) % wishes.length)}>{tr("Ещё пожелание")}</button>
      </div>
    </dialog>
  </div>;
}

// One non-interactive canvas keeps the books draggable through the snow.
function winterSky(canvas: HTMLCanvasElement, snow: number, burst: RefObject<((x: number, y: number) => void) | null>) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, last = 0, wind = 0;
  const flakes = Array.from({ length: snow * 150 }, () => ({
    x: Math.random(), y: Math.random(), size: .7 + Math.random() ** 2 * 2, phase: Math.random() * 6.28,
  }));
  const sparks: { x: number; y: number; dx: number; dy: number; life: number; color: string }[] = [];
  const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
  const draw = (time: number) => {
    frame = 0;
    const { width, height } = canvas;
    if (!width || !height) return;
    const dt = Math.min(50, time - last) / 1000;
    last = time;
    ctx.clearRect(0, 0, width, height);
    wind *= Math.exp(-dt * 3);
    ctx.fillStyle = "#fff4d9";
    const count = Math.min(flakes.length, Math.max(48, width * height / 9600) * snow);
    for (let i = 0; i < count; i++) {
      const flake = flakes[i];
      const { size, phase } = flake;
      if (!motion.matches) {
        flake.x = (1 + flake.x + (wind + Math.sin(time / 1300 + phase) * 13) * dt / width) % 1;
        flake.y = (flake.y + dt * (14 + size * 13) / height) % 1;
      }
      ctx.globalAlpha = (.25 + size * .2) * Math.min(1, Math.abs(flake.x - .5) * 4 + .12);
      ctx.beginPath();
      ctx.arc(flake.x * width, flake.y * height, size, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) { sparks.splice(i, 1); continue; }
      if (!motion.matches) {
        s.x += s.dx * dt;
        s.y += s.dy * dt;
        s.dy += 140 * dt;
      }
      ctx.globalAlpha = Math.min(1, s.life * 2);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.dx * .045, s.y - s.dy * .045);
      ctx.stroke();
    }
    if ((snow && !motion.matches) || sparks.length) schedule();
  };
  burst.current = (x, y) => {
    sparks.length = 0;
    for (let i = 0; i < 80; i++) {
      const speed = 60 + Math.random() * 185;
      const dx = Math.cos(i), dy = Math.sin(i);
      const radius = motion.matches ? 30 + Math.random() * 85 : 4;
      sparks.push({ x: x + dx * radius, y: y + dy * radius, dx: dx * speed,
        dy: dy * speed, life: .65 + Math.random() * .7, color: ["#fff5b1", "#ffb141", "#ff6262", "#79f7cf"][i % 4] });
    }
    schedule();
  };
  const resize = () => {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
    schedule();
  };
  const drift = (event: PointerEvent) => { wind = Math.max(-120, Math.min(120, event.movementX * 5)); };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("pointermove", drift);
  motion.addEventListener("change", schedule);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener("pointermove", drift);
    motion.removeEventListener("change", schedule);
    burst.current = null;
  };
}
