import { ensureFonts } from "./fonts";
import type { OutlineItem, Word } from "./pdf";
import { translate as tr } from "./i18n";

export type Picture = () => Promise<ImageBitmap>;
export type Block = { text: string; heading?: boolean } | { image: Picture } | { break: true };
type Line = { text: string; y: number; heading: boolean; first: boolean };
type Page = { lines: Line[]; image?: Picture };

// A fixed print area keeps page numbers independent of the viewport and zoom.
const W = 840, H = 1188, margin = 72, width = W - 2 * margin;
const font = (heading: boolean) => (heading ? "700 34px" : "400 26px") + ' "PT Serif", serif';

export async function paginate(blocks: Block[]) {
  await ensureFonts();
  const measure = document.createElement("canvas").getContext("2d")!;
  const pages: Page[] = [];
  const outline: OutlineItem[] = [];
  let y = H;
  const start = () => {
    pages.push({ lines: [] });
    y = margin;
  };
  for (const block of blocks) {
    if ("break" in block) { y = H; continue; }
    if ("image" in block) {
      pages.push({ image: block.image, lines: [] });
      y = H;
      continue;
    }
    const heading = !!block.heading;
    const height = heading ? 49 : 37;
    measure.font = font(heading);
    if (heading && y + height + 37 > H - margin) y = H;
    let line = "", length = 0, first = true;
    const flush = () => {
      if (!line) return;
      if (y + height > H - margin) start();
      if (heading && first) outline.push({ title: block.text.slice(0, 200), level: 0, page: pages.length });
      pages[pages.length - 1].lines.push({ text: line, y, heading, first });
      first = false;
      y += height;
      line = "";
      length = 0;
    };
    const gap = measure.measureText(" ").width;
    for (const token of block.text.match(/\S+/gu) ?? []) {
      const size = token.length > 200 ? Infinity : measure.measureText(token).width;
      if (line && length + gap + size > width) flush();
      if (size > width) {
        for (const char of token) {
          const advance = measure.measureText(char).width;
          if (length + advance > width) flush();
          line += char;
          length += advance;
        }
      } else {
        length += size + (line ? gap : 0);
        line += (line ? " " : "") + token;
      }
    }
    flush();
    y += heading ? 16 : 9;
  }
  if (!pages.length) throw new Error(tr("В книге нет доступных страниц."));

  function layout(n: number, ctx?: CanvasRenderingContext2D) {
    const words: Word[] = [];
    pages[n - 1].lines.forEach(({ text, y, heading, first }, line) => {
      const size = heading ? 34 : 26;
      measure.font = font(heading);
      if (ctx) ctx.font = measure.font;
      const gap = measure.measureText(" ").width;
      let x = margin;
      for (const t of text.split(" ")) {
        const w = measure.measureText(t).width;
        if (ctx) ctx.fillText(t, x, y + size);
        else words.push({ t, line, heading, first, x: x / W, y: (y + size * 0.2) / H, w: w / W, h: size / H });
        x += w + gap;
      }
    });
    return words;
  }

  return {
    hasImages: pages.some(page => page.image),
    numPages: pages.length,
    aspect: H / W,
    outline,
    words: (n: number) => layout(n),
    async render(n: number, w: number, h: number) {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      const image = pages[n - 1].image;
      if (image) {
        const bitmap = await image();
        try {
          const scale = Math.min(w / bitmap.width, h / bitmap.height);
          const dw = bitmap.width * scale, dh = bitmap.height * scale;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(bitmap, (w - dw) / 2, (h - dh) / 2, dw, dh);
        } finally { bitmap.close(); }
      } else {
        ctx.scale(w / W, h / H);
        ctx.fillStyle = "#171717";
        layout(n, ctx);
      }
      return canvas;
    },
  };
}
