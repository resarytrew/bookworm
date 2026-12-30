export type View = "book" | "text" | "sheet";
export type Anchor = { page: number; block: number; fraction: number };
export type Camera = { zoom: number; x: number; y: number };

export const trailKey = (id: string) => "bookworm.trail.v1." + id;
const limit = 60;
const unit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;

// Only coordinates, page numbers and durations. Never store excerpts or note bodies.
export class ReadingTrail {
  pages: number[] = [];
  cursor = -1;
  recent: number[] = [];
  samples: number[] = [];
  view: View = "book";
  anchor?: Anchor;
  camera?: Camera;

  readonly count: number;

  constructor(count: number, page: number, raw: string | null) {
    this.count = count;
    const valid = (p: number) => Number.isInteger(p) && p >= 1 && p <= count;
    try {
      const saved = JSON.parse(raw ?? "null");
      if (saved?.count === count && Array.isArray(saved.pages) && saved.pages.every(valid)
          && saved.pages.length <= limit && Number.isInteger(saved.cursor) && saved.pages[saved.cursor]) {
        this.pages = saved.pages;
        this.cursor = saved.cursor;
        if (Array.isArray(saved.recent)) this.recent = saved.recent.filter(valid).slice(0, 10);
        if (Array.isArray(saved.samples)) this.samples = saved.samples.filter((n: number) =>
          Number.isFinite(n) && n >= 3 && n <= 300).slice(-30);
        const a = saved.anchor;
        if (valid(a?.page) && Number.isInteger(a.block) && a.block >= -1 && unit(a.fraction))
          this.anchor = { page: a.page, block: a.block, fraction: a.fraction };
        // A newer synced page wins over an older local viewport.
        if (this.current === page) {
          if (saved.view === "text" || saved.view === "sheet") this.view = saved.view;
          const c = saved.camera;
          if (Number.isFinite(c?.zoom) && c.zoom > 1 && c.zoom <= 4 && Number.isFinite(c.x) && Number.isFinite(c.y))
            this.camera = { zoom: c.zoom, x: c.x, y: c.y };
        }
      }
    } catch { /* Ignore invalid browser data. */ }
    this.visit(page);
  }

  get current() { return this.pages[this.cursor]; }

  setAnchor(anchor: Anchor) { this.anchor = anchor; }
  setCamera(camera?: Camera) { this.camera = camera; }

  visit(page: number, view = this.view) {
    this.view = view;
    if (page !== this.current) {
      this.pages = [...this.pages.slice(0, this.cursor + 1), page].slice(-limit);
      this.cursor = this.pages.length - 1;
      this.camera = undefined;
    }
    this.recent = [page, ...this.recent.filter(p => p !== page)].slice(0, 10);
  }

  move(delta: -1 | 1) {
    const page = this.pages[this.cursor + delta];
    if (page) {
      this.cursor += delta;
      this.camera = undefined;
      this.visit(page);
    }
    return page;
  }

  sample(seconds: number, distance: number) {
    if (distance !== 1 && distance !== 2) return;
    const pace = seconds / distance;
    if (pace >= 3 && seconds <= 300) this.samples = [...this.samples, pace].slice(-30);
  }

  minutes(end: number) {
    if (this.samples.length < 3) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const seconds = (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
    return Math.ceil((end - this.current + 1) * seconds / 60);
  }
}
