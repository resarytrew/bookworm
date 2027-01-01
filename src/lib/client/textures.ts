/** Процедурные текстуры: ткань обложки, дерево, сукно, кожа, обрез страниц. */

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hashString = (s: string) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;

export const COVER_COLORS = ["#6e2226", "#5f5a50", "#1f3b33", "#1e2c4a", "#4a2a3d", "#6b4a22", "#2d2d30", "#7a3b1d"];

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number, alpha: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * alpha})` : `rgba(0,0,0,${r() * alpha * 1.6})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

export function cloth(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, seed: number) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const r = rng(seed);
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${0.03 + r() * 0.05})`;
    ctx.fillRect(0, y, w, 1.4);
  }
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${0.02 + r() * 0.05})`;
    ctx.fillRect(x, 0, 1.4, h);
  }
  speckle(ctx, w, h, (w * h) / 90, seed + 1, 0.09);
  // потёртости по краям
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.{2}$/, "")}…`;
  }
  return lines;
}

const GOLD = "#d8bc7a";

export function ornament(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, ink = GOLD) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = s * 0.022;
  ctx.beginPath();
  ctx.arc(0, 0, s, Math.PI * 0.68, Math.PI * 2.32);
  ctx.stroke();
  for (let i = -5; i <= 5; i++) {
    ctx.save();
    ctx.translate(0, s * 0.18);
    ctx.rotate(i * 0.24);
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.58 + Math.abs(i) * s * 0.02, s * 0.045, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const d of [-1, 1]) {
    ctx.beginPath();
    for (let t = 0; t < 7; t += 0.2) {
      const rad = s * 0.2 * (1 - t / 8);
      const px = d * (s * 0.22 + Math.cos(t) * rad);
      const py = s * 0.36 + Math.sin(t) * rad;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function frontCover(title: string, author: string, color: string, w = 768, h = 1088) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d")!;
  cloth(ctx, w, h, color, hashString(title));
  const hinge = ctx.createLinearGradient(0, 0, w * 0.075, 0);
  hinge.addColorStop(0, "rgba(10,5,2,0.42)");
  hinge.addColorStop(0.28, "rgba(255,239,201,0.13)");
  hinge.addColorStop(0.54, "rgba(12,5,1,0.58)");
  hinge.addColorStop(0.75, "rgba(255,250,223,0.12)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, w * 0.075, h);
  ctx.strokeStyle = GOLD;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.07, h * 0.05, w * 0.86, h * 0.9);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(w * 0.11, h * 0.08, w * 0.78, h * 0.84);
  ctx.fillStyle = GOLD;
  for (let x = w * 0.09; x < w * 0.92; x += 16) {
    for (const y of [h * 0.065, h * 0.935]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 7);
      ctx.fill();
    }
  }
  ctx.textAlign = "center";
  let size = w * 0.082;
  let lines: string[] = [];
  do {
    ctx.font = `600 ${size}px 'Old Standard TT', 'PT Serif', serif`;
    lines = wrapText(ctx, title.toUpperCase(), w * 0.68, 6);
    size -= 3;
  } while (size > w * 0.05 && (lines.length > 4 || lines.some((l) => ctx.measureText(l).width > w * 0.7)));
  lines.forEach((l, i) => ctx.fillText(l, w / 2, h * 0.18 + i * size * 1.45, w * 0.72));
  ornament(ctx, w / 2, h * 0.66, w * 0.17);
  if (author) {
    ctx.font = `italic ${w * 0.04}px 'Old Standard TT', serif`;
    ctx.fillText(author, w / 2, h * 0.87, w * 0.7);
  }
  ctx.globalAlpha = 1;
  speckle(ctx, w, h, 2500, 9, 0.12);
  return c;
}

// Периодический шум для волокон, пор и широких полос древесины.
function noiseField(seed: number) {
  const random = rng(seed);
  const values = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);
  return (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const dx = x - ix;
    const dy = y - iy;
    const u = dx * dx * (3 - 2 * dx);
    const v = dy * dy * (3 - 2 * dy);
    const a = (iy & 255) * 256;
    const b = ((iy + 1) & 255) * 256;
    const left = ix & 255;
    const right = (ix + 1) & 255;
    return (values[a + left] * (1 - u) + values[a + right] * u) * (1 - v)
      + (values[b + left] * (1 - u) + values[b + right] * u) * v;
  };
}

/** Мраморный форзац. Гребень деформирует слои краски на водной поверхности. */
export function marbledPaper(width: number, height: number, seed: number) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const c = makeCanvas(width * scale, height * scale);
  const ctx = c.getContext("2d")!;
  const pixels = ctx.createImageData(c.width, c.height);
  const noise = noiseField(seed);
  const random = rng(seed);
  const colors = [
    [29, 45, 44], [45, 78, 71], [129, 126, 91], [214, 177, 111],
    [75, 48, 36], [121, 64, 45], [171, 114, 69], [42, 56, 50],
  ];
  for (let row = 0; row < c.height; row++) {
    for (let col = 0; col < c.width; col++) {
      const x = col / c.width;
      const y = row / c.width;
      const u = x + 0.053 * noise(x * 6, y * 6);
      const comb = Math.sin(72 * u + 1.8 * Math.sin(17 * y));
      const v = y + 0.13 * noise(u * 6, y * 5) + 0.046 * comb + 0.055 * Math.sin(23 * u);
      const pigment = 0.42 * Math.sin(36 * v + 15 * u) + noise(u * 11, v * 12) + 0.04 * noise(x * 104, y * 95);
      const band = (pigment + 2) * 16;
      const color = colors[Math.floor(band) % colors.length];
      const light = 0.7 + 0.14 * (band % 1) + (random() - 0.5) * 0.16;
      const k = (row * c.width + col) * 4;
      pixels.data[k] = color[0] * light;
      pixels.data[k + 1] = color[1] * light;
      pixels.data[k + 2] = color[2] * light;
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return c;
}

export function paperFibres() {
  const size = 768;
  const c = makeCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const random = rng(19);
  const noise = noiseField(43);
  const pixels = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (x + y * size) * 4;
      const tone = 130 + 24 * noise(x / 26, y / 23) + 42 * noise(x / 5, y / 4)
        + 60 * noise(x / 1.7, y / 2.4) + (random() - 0.5) * 86;
      pixels.data[k] = pixels.data[k + 1] = pixels.data[k + 2] = tone;
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  ctx.lineCap = "round";
  for (let i = 0; i < 17000; i++) {
    const x = random() * size;
    const y = random() * size;
    const angle = random() * Math.PI;
    const length = 2 + random() ** 3 * 14;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    ctx.strokeStyle = random() > 0.5 ? "rgba(255,255,255,.48)" : "rgba(0,0,0,.4)";
    ctx.lineWidth = 0.35 + random();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dx / 2 + random() * 2 - 1, y + dy / 2, x + dx, y + dy);
    ctx.stroke();
  }
  return c;
}

/** Срез тетрадей с неодинаковой толщиной листов. */
export function pageEdges(paper: string, vertical = false, leavesPerTile?: number) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d")!;
  const r = rng(11);
  if (vertical) {
    ctx.translate(512, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0, leaf = 0; y < 512; leaf++) {
    const height = leavesPerTile ? 512 / leavesPerTile : 4 + r() * 4;
    ctx.fillStyle = `rgba(102,61,18,${r() * 0.22})`;
    ctx.fillRect(0, y, 512, height);
    ctx.fillStyle = `rgba(56,33,16,${leaf % 6 === 0 ? 0.65 : 0.22 + r() * 0.28})`;
    ctx.fillRect(0, y, 512, 1.1 + r() * 1.8);
    ctx.fillStyle = "rgba(255,250,235,.7)";
    ctx.fillRect(0, y + height - 1.5, 512, 1.5);
    y += height;
  }
  speckle(ctx, 512, 512, 12000, 31, 0.12);
  return c;
}

function oakGrain(ctx: CanvasRenderingContext2D, size: number, morning=false) {
  const pixels = ctx.createImageData(size, size);
  const noise = noiseField(7);
  const random = rng(317);
  for (let y = 0; y < size; y++) {
    const plank = Math.floor(y * 4 / size);
    const seam = y % (size / 4);
    for (let x = 0; x < size; x++) {
      const u = x + 630 * plank;
      const wavy = y + 38 * noise(u / 480, y / 130) + 6 * noise(u / 170, y / 65);
      const fibre = wavy + 1.4 * noise(u / 58, wavy / 15);
      const ring = Math.sin(fibre * 0.48 + 2.6 * noise(u / 260, fibre / 29));
      const pores = noise(u / 11, fibre * 0.94);
      let tone = 1 + 0.34 * noise(u / 430, wavy / 70) + 0.16 * noise(u / 150, fibre / 5)
        + 0.23 * noise(u / 75, fibre / 1.8) + 0.23 * pores + (random() - 0.5) * 0.125
        - 0.16 * Math.max(0, ring) ** 6 - (pores < -0.36 ? 0.23 : 0);
      if (morning) tone = .25 + tone*.75;
      if (seam < 2) tone *= morning ? .72 : .35;
      if (seam === 2) tone *= 1.22;
      const k = (y * size + x) * 4;
      pixels.data[k] = (morning?188:107) * tone;
      pixels.data[k + 1] = (morning?132:61) * tone ** 1.2;
      pixels.data[k + 2] = (morning?88:32) * tone ** 1.35;
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

export function deskTexture(room: string) {
  const S = room === "oak" || room === "morning" ? 1536 : 1024;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d")!;
  if (room === "dark") {
    ctx.fillStyle = "#19171c";
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, S, S, 70000, 5, 0.03);
  } else if (room === "oak" || room === "morning") {
    oakGrain(ctx, S, room==="morning");
  } else {
    const r = rng(hashString(room));
    const base = room === "felt" ? "#16452f" : "#4a1a17";
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, S, S, 90000, 5, room === "felt" ? 0.14 : 0.1);
    if (room === "leather") {
      for (let i = 0; i < 2600; i++) {
        ctx.strokeStyle = `rgba(0,0,0,${r() * 0.25})`;
        ctx.beginPath();
        ctx.arc(r() * S, r() * S, 3 + r() * 9, r() * 6, r() * 6 + 2);
        ctx.stroke();
      }
    }
  }
  return c;
}
