import { noteFont, styledFont, type NotebookFont } from "./deskState";

export async function loadNotebookFont(font:NotebookFont) {
  if (font==="georgia") return;
  // Load variants before measuring a line on canvas, including restored notes.
  const variants=[{},{bold:true},{italic:true},{bold:true,italic:true}];
  await Promise.all(variants.map(style=>document.fonts.load(styledFont(noteFont(font),style),
    "Я люблю читать. Été, Straße, mañana, caffè, Œuvre, 123")));
}

/** Canvas-текстуры рисуются сразу, поэтому шрифты нужно загрузить заранее. */
export function ensureFonts() {
  const sample = "Абвгд Abcde 123";
  const faces = [
    "400 20px 'Old Standard TT'",
    "700 20px 'Old Standard TT'",
    "italic 400 20px 'Old Standard TT'",
    "400 20px 'PT Serif'",
    "700 20px 'PT Serif'",
  ];
  return Promise.race([
    Promise.all(faces.map((f) => document.fonts.load(f, sample))).catch(() => []),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
}
