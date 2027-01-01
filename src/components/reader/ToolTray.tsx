"use client";

import { useLanguage } from "@/lib/client/i18n";
import { useCallback, useState, type ReactNode } from "react";
import type { Tool } from "@/lib/three/BookScene";
import { INK_COLORS, MARK_COLORS, MARK_COLOR_NAMES } from "./Popovers";

export type InkTool = Exclude<Tool, "hand">;

export const TOOL_COLORS: Record<Tool,string> = {
  hand: "#d9b995", pen: "#1d3a8a", pencil: "#2b2b2b", highlight: "#f7d648",
  underline: "#c0392b", note: "#f7d648", eraser: "#eceae4",
};

const UNDERLINE_COLORS = [TOOL_COLORS.underline, ...MARK_COLORS];

export function useToolTray() {
  const [tool, setTool] = useState<Tool>("hand");
  const [toolOptions, setToolOptions] = useState(false);
  const [colors, setColors] = useState(TOOL_COLORS);
  const pickTool = useCallback((next: Tool) => {
    setToolOptions(open => next === tool
      ? !open && next !== "hand" && next !== "eraser"
      : next === "highlight" || next === "underline");
    setTool(next);
  }, [tool]);
  const pickColor = (color: string) => setColors(v => ({ ...v, [tool]: color }));
  return { tool, toolOptions, colors, pickTool, pickColor, setToolOptions };
}

export function ToolPalette({ tool, color, onPick, children }: {
  tool: Tool;
  color: string;
  onPick: (color: string) => void;
  children?: ReactNode;
}) {
  const { tr } = useLanguage();
  const palette = tool === "underline" ? UNDERLINE_COLORS :
    tool === "pen" || tool === "pencil" ? INK_COLORS : MARK_COLORS;
  return (
    <div className="glass rise flex items-center gap-3 rounded-full px-4 py-2 max-[380px]:gap-1.5 max-[380px]:px-2">
      {palette.map(c => {
        const name = tr(MARK_COLOR_NAMES[MARK_COLORS.indexOf(c)] ?? "Цвет");
        return (
          <button key={c} type="button" title={name} aria-label={name} aria-pressed={color === c}
            className={`h-7 w-7 cursor-pointer rounded-full border-2 ${color === c ? "border-white" : "border-white/20"}`}
            style={{ background: c }} onClick={() => onPick(c)} />
        );
      })}
      {children}
    </div>
  );
}

export const TOOL_KEYS: Record<string, Tool | undefined> = {
  KeyH: "highlight", KeyU: "underline", KeyP: "pen", KeyG: "pencil",
  KeyE: "eraser", KeyN: "note", KeyV: "hand",
};

export const TOOL_LABELS: Record<Tool, string> = {
  hand: "Рука (V)",
  pen: "Перо (P)",
  pencil: "Карандаш (G)",
  highlight: "Маркер (H)",
  underline: "Подчёркивание (U)",
  note: "Заметка (N)",
  eraser: "Ластик (E)",
};

function Art({ tool, color }: { tool: Tool; color: string }) {
  switch (tool) {
    case "hand":
      return (
        <path
          d="M10 44V22c0-4 5-4 5 0v10-18c0-4 5-4 5 0v17-13c0-4 5-4 5 0v16l3-6c2-4 6-2 4 2l-6 16c-3 9-15 7-16-2z"
          fill="#d9b995"
          transform="translate(-2 4)"
        />
      );
    case "pen":
      return (
        <>
          <path d="M18 2c2 10 10 20 8 31H10C8 22 16 12 18 2z" fill="#d6b25e" />
          <path d="M18 6v18" stroke="#4a3510" strokeWidth="1.2" />
          <circle cx="18" cy="25" r="2" fill="#4a3510" />
          <rect x="9" y="33" width="18" height="27" fill="#17171a" />
          <rect x="9" y="33" width="18" height="3" fill={color} />
        </>
      );
    case "pencil":
      return (
        <>
          <path d="M18 2l9 30H9z" fill="#d8b48a" />
          <path d="M18 2l3 10h-6z" fill={color} />
          <path d="M9 32h6v28H9z" fill="#2f5a43" />
          <path d="M15 32h6v28h-6z" fill="#3b7054" />
          <path d="M21 32h6v28h-6z" fill="#27493a" />
        </>
      );
    case "highlight":
    case "underline":
      return (
        <>
          {tool === "highlight" ? (
            <path d="M12 14l12-8v18H12z" fill={color} />
          ) : (
            <path d="M15 10l3-6 3 6v14h-6z" fill={color} />
          )}
          <rect x="11" y="22" width="14" height="9" fill="#3a3a3d" />
          <rect x="8" y="30" width="20" height="30" rx="2" fill="#222226" />
          <rect x="8" y="38" width="20" height="6" fill={color} />
        </>
      );
    case "note":
      return (
        <>
          <path d="M5 16h26v22l-9 9H5z" fill={color} />
          <path d="M31 38l-9 9v-9z" fill="rgba(0,0,0,0.3)" />
          <path d="M10 24h16M10 30h16M10 36h9" stroke="rgba(0,0,0,0.45)" strokeWidth="1.8" />
        </>
      );
    case "eraser":
      return (
        <>
          <path d="M5 26l6-8h20v30l-6 8H5z" fill="#cfccc6" />
          <path d="M5 26h20v30H5z" fill="#eceae4" />
          <path d="M5 40h20v16H5z" fill="#47618c" />
        </>
      );
  }
}

export default function ToolTray({
  tool,
  colors,
  onPick,
}: {
  tool: Tool;
  colors: Record<Tool, string>;
  onPick: (t: Tool) => void;
}) {
  const { tr } = useLanguage();
  return (
    <div className="desk-pens flex h-14 items-end overflow-hidden">
      {(Object.keys(TOOL_LABELS) as Tool[]).map((t) => (
        <button
          key={t}
          onClick={() => onPick(t)}
          title={tr(TOOL_LABELS[t])}
          aria-label={tr(TOOL_LABELS[t])}
          aria-pressed={tool === t}
          className={`h-14 w-8 cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.3,1.6,0.5,1)] sm:w-10 max-[360px]:w-7 ${
            tool === t ? "translate-y-0 drop-shadow-[0_0_8px_rgba(243,217,154,0.45)]" : "translate-y-4 opacity-80 hover:translate-y-2"
          }`}
        >
          <svg viewBox="0 0 36 60" className="h-full w-full">
            <Art tool={t} color={colors[t]} />
          </svg>
        </button>
      ))}
    </div>
  );
}
