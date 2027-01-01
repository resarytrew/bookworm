import type { Annotation } from "../types";

export const BOOKMARK_COLORS = ["#b3262f", "#1f6b5a", "#2d4a8a", "#a86a12", "#6d2f7a"];

// The notebook starts with page 1 on the left, books with page 1 on the right.
export function drawPageMark(ctx:CanvasRenderingContext2D, a:Annotation, W:number, H:number, left:boolean, note:number) {
  const d = a.data;
  if (a.type === "note") {
    const s = W * 0.042;
    const x = Math.min(W - s - 4, Math.max(4, (d.x ?? 0.5) * W - s / 2));
    const y = Math.min(H - s - 4, Math.max(4, (d.y ?? 0.5) * H - s / 2));
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = a.color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s, y + s * 0.7);
    ctx.lineTo(x + s * 0.7, y + s);
    ctx.lineTo(x, y + s);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.font = `bold ${s * 0.56}px 'PT Serif', serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(note), x + s / 2, y + s / 2);
  }
  if (a.type === "bookmark") {
    const x = left ? W * 0.07 : W * 0.88;
    ctx.fillStyle = a.color;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + W * 0.045, 0);
    ctx.lineTo(x + W * 0.045, H * 0.075);
    ctx.lineTo(x + W * 0.0225, H * 0.06);
    ctx.lineTo(x, H * 0.075);
    ctx.fill();
  }
}
