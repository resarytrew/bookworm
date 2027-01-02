"use client";

import * as THREE from "three";
import { BookModel, grid, NX, NY, EDGE_LAYERS, LEAVES_PER_TILE } from "./BookModel";
import { DeskWorld } from "./DeskWorld";
import { DeskObjects, rememberSpread } from "./DeskObjects";
import type { DeskSession } from "@/lib/client/deskSession";
import { bound, morningHome, overviewOrigin } from "@/lib/client/deskState";
import { AcademicNotebook } from "./AcademicNotebook";
import { DeskCards } from "./DeskCards";
import { markQuote } from "@/lib/client/markLabels";
import type { Camera } from "@/lib/client/readingTrail";
import { paperMaterial } from "./bookMaterials";
import { paperWash } from "./watercolour";
import { dragTurn, gutterX, hinge, pageBow, pageHeight, pageSpan, pageStacks, setPageCurl, turnBatches } from "./pageShape";
import { highlighter } from "./bookDetails";
import type { Annotation } from "@/lib/types";
import type { PageStore } from "@/lib/client/pageStore";
import { selectionData, rectsForRange, Word, wordAt } from "@/lib/client/pdf";
import { lightEffects, LIGHTS, PAPERS, ROOMS, Settings } from "@/lib/client/settings";
import { pageEdges } from "@/lib/client/textures";
import { inkAt, inkDistance, strokeData } from "@/lib/client/inkBounds";
import { beginStroke, playFlip, playSettle, playThud, toolTouch } from "@/lib/client/sound";

export type Tool = "hand" | "highlight" | "underline" | "pen" | "pencil" | "eraser" | "note";

const TURN_EDGE = 0.30; // Fraction of each page available for a single-click turn.

export interface BookEvents {
  onDeskCamera?: (camera: Camera) => void;
  onRead?: () => void;
  onDesk?: () => void;
  onSpread: (spread: number, page: number, single: boolean) => void;
  onNoteOpen: (a: Annotation, x: number, y: number) => void;
  onNotePlace: (page: number, px: number, py: number, x: number, y: number) => void;
  onCreate: (a: Pick<Annotation, "page" | "type" | "color" | "data">) => void;
  onErase: (id: string) => void;
  onTapCenter: () => void;
  onJump: (page: number) => void;
}

interface Hit {
  page: number;
  x: number;
  y: number;
}

interface Sheet {
  front: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  back: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  frontPage: number;
  backPage: number;
  leaves: number;
  dir: 1 | -1;
  t: number;
  grip: number;
  cornerLift: number;
  twist: number;
  lastMove: number;
  rustled: boolean;
  mode: "auto" | "drag" | "spring";
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  vel: number;
}

const clamp = THREE.MathUtils.clamp;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export class BookScene {
  private model: BookModel;
  private readonly world: DeskWorld;
  private opening = -1;
  private curlChanged = false; // A page curl change needs new stack geometry
  private spread: number;
  private shownLeft: number;
  private shownRight: number;
  private thL = 0;
  private thR = 0;
  private sheets: Sheet[] = [];
  private preview: Sheet | null = null;
  private liftTarget = 0;
  private gripTarget = 0;
  private liftVelocity = 0;
  private tabRails = new Map<-1 | 1, HTMLElement>();
  private annotations: Annotation[] = [];
  private raycaster = new THREE.Raycaster();
  private lastFrame?: number;
  private suspended = false;
  private disposed = false;
  private contextLost = false;
  private raf = 0;
  private time = 0;
  private open = 0;
  private openTarget = 1;
  private onClosed: (() => void) | null = null;
  private thudded = false;
  private zoom = 1;
  private zoomTarget = 1;
  private zoomPivot?: { point: THREE.Vector3; ndc: THREE.Vector2 };
  private pan = new THREE.Vector2();
  private panTarget = new THREE.Vector2();
  private active = new THREE.Group();
  private objects?: DeskObjects;
  private bookId?: string;
  private spare?: { id: string; model: BookModel };
  private switching = false;
  private previewMaps: THREE.Texture[] = [];
  private notebook?: AcademicNotebook;
  private cards?: DeskCards;
  private unsubscribe?: () => void;
  private overview: Camera | null = null;
  private single = false;
  private focusRight: boolean;
  private focusX = 0;
  private pointer = new THREE.Vector3(0, 0, 0.08);
  private marker = highlighter();
  private toolPointer?: { x: number; y: number; touch: boolean };
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: null | {
    kind: "maybe" | "turn" | "select" | "draw" | "pan" | "pinch" | "erase";
    sx: number;
    sy: number;
    lx: number;
    ly: number;
    moved?: boolean;
    touch?: boolean;
    erased?: Set<string>;
    hit: Hit | null;
    sheet?: Sheet;
    drag?: { origin: number; start: number; reach: number };
    anchor?: number;
    end?: number;
    words?: Word[];
    points?: [number, number][];
    pinch?: number;
    zoom?: number;
  } = null;
  private feedback?: ReturnType<typeof beginStroke>;
  private targetLine = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  private linePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  private lastTap?: { time: number; page: number; x: number; y: number };

  dismissFan() {
    if (this.objects?.fan) this.objects.layout();
  }

  resetFocus() {
    if (this.zoomTarget <= 1.01) return false;
    this.zoomBy(0);
    return true;
  }

  private smartZoom(h: Hit) {
    this.invalidate();
    const region = this.store.zoomRegion(h.page, h.x, h.y);
    const w = this.host.clientWidth, height = this.host.clientHeight;
    const available = Math.max(height * .5, height - this.insets.top - this.insets.bottom);
    const fit = Math.max((this.model.PH + .17) * height / available, (this.single ? 1.1 : 2.36) * height / w);
    const byWidth = fit * w / height / (region.width + .07);
    const byHeight = region.height ? fit * available / height / ((region.height + .06) * this.model.PH) : 3.5;
    this.zoomTarget = clamp(Math.min(byWidth, byHeight), 1.2, 4);
    const center = this.pagePoint(h.page, region.x, region.y);
    this.panTarget.set(center.x - this.focusX, center.y);
  }
  private insets = { top: 64, bottom: 150 };
  private insetNow = { top: 64, bottom: 150 };
  private tool: Tool = "hand";
  private color = "#f7d648";
  private width = 0.004;
  private observer: ResizeObserver;

  constructor(
    private host: HTMLElement,
    private store: PageStore,
    private settings: Settings,
    private events: BookEvents,
    info: { title: string; author: string; color: string },
    startPage: number,
    artwork?: HTMLCanvasElement | null,
  ) {
    const surface = document.createElement("div");
    surface.className = "absolute inset-0";
    host.append(surface);
    this.host = surface;
    this.model = new BookModel(store.aspect, settings, info, artwork);
    this.world = new DeskWorld(surface, store.aspect, this.model.contact);
    const el = this.world.renderer.domElement;
    this.world.bind(undefined, this.invalidate);
    store.onVisibleChange = this.invalidate;
    el.addEventListener("webglcontextlost", this.contextChanged);
    el.addEventListener("webglcontextrestored", this.contextChanged);
    document.addEventListener("visibilitychange", this.visibilityChanged);
    this.targetLine.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none";
    this.targetLine.setAttribute("aria-hidden", "true");
    this.linePath.setAttribute("fill", "none");
    this.linePath.setAttribute("stroke-linecap", "round");
    this.targetLine.appendChild(this.linePath);
    surface.append(this.targetLine);
    this.world.scene.add(this.marker.group);
    store.maxAnisotropy = this.world.renderer.capabilities.getMaxAnisotropy();

    this.spread = this.spreadOf(startPage);
    this.shownLeft = this.spread * 2;
    this.shownRight = this.spread * 2 + 1;
    this.focusRight = startPage % 2 === 1;

    this.active.add(this.model.book);
    this.world.scene.add(this.active);

    this.applySettings(settings);
    this.showPages();

    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointerleave", () => {
      if (lightEffects(this.settings).follow || this.marker.group.visible) this.invalidate();
      this.pointer.set(0, 0, 0.08);
      this.toolPointer = undefined;
      this.leaveCorner();
    });
    el.addEventListener("pointercancel", this.up);
    el.addEventListener("wheel", this.wheel, { passive: false });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(surface);
    this.resize(true);
  }

  /* ---------- публичный API ---------- */

  private reportSpread(page = this.currentPage) {
    this.events.onSpread(this.spread, page, this.single);
  }

  get maxSpread() {
    return Math.floor(this.store.count / 2);
  }

  spreadOf(page: number) {
    return clamp(Math.floor(page / 2), 0, Math.floor(this.store.count / 2));
  }

  /** Номер страницы, который считается «текущим». */
  get turning() { return this.sheets.length > 0; }

  get currentPage() {
    const l = this.spread * 2;
    const r = l + 1;
    const page = this.single ? (this.focusRight ? r : l) : l || r;
    return clamp(page, 1, this.store.count);
  }

  applySettings(s: Settings) {
    this.invalidate();
    this.world.renderer.shadowMap.needsUpdate = true;
    if (s.reducedMotion && !this.settings.reducedMotion) this.finishAll();
    if (this.preview && this.settings.paper !== s.paper) this.cancelPreview();
    this.settings = s;
    this.model.dressBinding(s.deskSkin==="morning");
    if (setPageCurl(s.pageCurl)) this.curlChanged = true;
    this.store.setPaper(s);
    const paper = PAPERS[s.paper];
    const background = (s.scanEnabled && s.scanBackground) || paper.paper;
    this.model.print.paper.set(background).convertLinearToSRGB();
    this.model.print.adjustments.set(s.textSharpness, s.textContrast);
    if (this.model.edgeTex.userData.paper !== s.paper) {
      this.model.edgeTex.image = pageEdges(paper.dark ? "#4a453d" : paper.paper, false, LEAVES_PER_TILE);
      this.model.edgeTex.userData.paper = s.paper;
      this.model.edgeTex.needsUpdate = true;
    }
    this.stylePage(this.model.leftPage.material);
    this.stylePage(this.model.rightPage.material);
    for (const sh of this.sheets) {
      this.stylePage(sh.front.material);
      this.stylePage(sh.back.material);
    }
    if (this.preview) {
      this.stylePage(this.preview.front.material);
      this.stylePage(this.preview.back.material);
    }
    const l = LIGHTS[s.light];
    this.world.ambient.color.set(l.ambient);
    this.world.lamp.color.set(l.key);
    if (s.warmth) this.world.lamp.color.lerp(new THREE.Color(s.warmth > 0 ? "#ff8a2a" : "#8fbcff"), Math.abs(s.warmth) * 0.6);
    const { follow } = lightEffects(s);
    this.world.lamp.angle = follow ? 0.59 : l.spot;
    this.world.lamp.penumbra = follow ? 1 : 0.83;
    const changed = this.world.desk.morning !== (s.deskSkin === "morning");
    this.world.configure(s);
    if (changed && this.objects) {
      this.objects.layout();
      // A morning overview is centred on the reading place. Classic books
      // still live at their original, full-size positions.
      if(!this.world.desk.morning && this.objects.session.initial.others.length)
        this.objects.session.showAll();
      if(this.overview) this.frameDesk(this.entryView(this.objects.session),true);
    }
    this.world.scene.background = new THREE.Color(ROOMS[s.room].bg);
  }

  setTool(tool: Tool, color: string, width: number) {
    this.invalidate();
    if (tool !== "hand") this.cancelPreview();
    if (this.tool !== tool) this.cancelInk();
    this.tool = tool;
    this.color = color;
    this.width = width;
    this.marker.tint(color);
    this.world.renderer.domElement.style.cursor = tool === "hand" ? "default" : "crosshair";
  }

  setReading(active: boolean) {
    this.suspended = active;
    if (active) {
      this.toolPointer = undefined;
      this.cancelInk();
      this.finishAll();
      this.gesture = null;
      this.pointers.clear();
      this.stop();
    } else this.invalidate();
  }

  setAnnotations(list: Annotation[]) {
    this.annotations = list;
    this.store.setAnnotations(list);
  }

  setTabRails(left: HTMLElement | null, right: HTMLElement | null) {
    this.tabRails.clear();
    if (left) this.tabRails.set(-1, left);
    if (right) this.tabRails.set(1, right);
    this.positionTabs();
  }

  /** Место, занятое панелями интерфейса: книга вписывается между ними. */
  setInsets(top: number, bottom: number) {
    if (this.insets.top === top && this.insets.bottom === bottom) return;
    this.insets = { top, bottom };
    this.invalidate();
  }

  private focusZoom(x: number, y: number) {
    const ndc = this.ray(x, y).clone();
    const [hit] = this.raycaster.intersectObjects([this.model.leftPage, this.model.rightPage], false);
    this.zoomPivot = hit ? { point: hit.point, ndc } : undefined;
  }

  get closing() { return this.openTarget === 0; }

  viewport() {
    return this.zoomTarget > 1 ? { zoom: this.zoomTarget, x: this.panTarget.x, y: this.panTarget.y } : undefined;
  }

  mount(parent: HTMLElement) {
    parent.append(this.host);
  }

  prepareBinding(info: { id: string; title: string; author: string; color: string },
    store: PageStore, page: number, art?: HTMLCanvasElement | null) {
    if (this.spare || this.switching) return;
    const model = new BookModel(store.aspect, this.settings, info, art);
    model.dressBinding(this.world.desk.morning);
    this.spare = { id:info.id, model };
    store.maxAnisotropy = this.world.renderer.capabilities.getMaxAnisotropy();
    const left = page - page%2;
    store.texture(left);
    store.texture(left+1);
  }

  // Only the physical volume, its document and the reader callbacks change.
  // The WebGL context, camera, notebook, cards and lighting stay on the desk.
  replaceBook(id: string, store: PageStore, settings: Settings, events: BookEvents,
    info: { title: string; author: string; color: string }, page: number, artwork?: HTMLCanvasElement | null) {
    const desk = this.objects!.session;
    const cached = this.spare;
    const next = cached?.id === id && cached.model.PH === store.aspect ? cached.model
      : new BookModel(store.aspect, settings, info, artwork);
    if (cached && cached.model !== next) cached.model.dispose();
    this.model.detach();
    this.spare = { id: this.bookId!, model: this.model };
    this.model = next;
    this.bookId = id;
    for (const texture of this.previewMaps) texture.dispose();
    this.previewMaps = [];
    this.active.add(next.book);
    this.world.setVolume(store.aspect, next.contact);
    this.objects!.height = store.aspect;
    this.events = events;
    this.store.onVisibleChange = undefined;
    this.store = store;
    store.onVisibleChange = this.invalidate;
    store.maxAnisotropy = this.world.renderer.capabilities.getMaxAnisotropy();
    const preview = desk.previews.get(id);
    if (preview?.page === page) store.setSpreadPreview(page,preview.image);
    this.annotations = [];
    this.spread = this.spreadOf(page);
    this.shownLeft = this.spread * 2;
    this.shownRight = this.shownLeft + 1;
    this.focusRight = page % 2 === 1;
    this.focusX = 0;
    this.opening = -1;
    this.thudded = true;
    this.open = this.openTarget = desk.initial.book?.closed ? 0 : 1;
    this.lastTap = undefined;
    this.applySettings(settings);
    this.setTool("hand", "#f7d648", .004);
    this.objects!.layout();
    this.frameDesk(this.entryView(desk),true);
    this.showPages();
    this.reportSpread(page);
    this.switching = false;
    this.invalidate();
  }

  private switchSpread(desk: DeskSession, lastPage?: number) {
    if (this.switching) return;
    this.switching = true;
    this.stop();
    this.finishAll();
    this.cancelInk();
    this.gesture = null;
    this.pointers.clear();
    this.tabRails.clear();
    this.marker.group.visible = false;
    if (lastPage) rememberSpread(desk,this.bookId!,lastPage,this.store);
    const target = desk.initial.book;
    if (!target) return;
    const preview = desk.previews.get(target.id);
    if (!preview || preview.page !== target.page || !this.overview || this.open < .99) return;
    // Paint the saved spread in this frame, before opening the full document.
    this.objects!.layout();
    this.frameDesk(desk.initial.camera,true);
    this.updateCamera(0);
    for (const [side,leaf] of [this.model.leftPage,this.model.rightPage].entries()) {
      const texture = new THREE.CanvasTexture(preview.image);
      texture.colorSpace = THREE.NoColorSpace;
      texture.repeat.x = .5;
      texture.offset.x = side * .5;
      this.previewMaps.push(texture);
      leaf.material.map = texture;
    }
    if (!this.suspended && !this.contextLost && !document.hidden) this.world.render(true);
  }

  attachDesk(desk: DeskSession, id: string) {
    this.bookId = id;
    this.world.bind(desk, this.invalidate);
    this.notebook = new AcademicNotebook(desk,this.world,this.invalidate);
    const objects = this.objects = new DeskObjects(desk,this.world,this.active,this.model.PH);
    const deskView = () => this.overview && !desk.detail
      ? { x: this.pan.x, y: this.pan.y, zoom: this.zoom } : undefined;
    desk.deskView = deskView;
    desk.toggleFan = () => {
      if (this.overview && !desk.detail && !desk.blocked && this.world.desk.morning && !objects.dragging)
        objects.toggleFan();
    };
    this.cards=new DeskCards(desk,this.world,this.notebook,
      e=>!!this.hit(e.clientX,e.clientY) || !!objects.hit(this.raycaster),
      ()=>{
        if (this.overview) return;
        this.events.onDesk?.();
        this.frameDesk(desk.initial.camera,true);
        this.updateCamera(1);
        this.world.camera.updateMatrixWorld();
        this.notebook?.tick(0,true,!!this.settings.reducedMotion);
      },this.invalidate);
    let last = desk.initial;
    const update = () => {
      this.invalidate();
      const state = desk.initial;
      if (this.onClosed) return;
      if (state.book?.id !== this.bookId) {
        this.switchSpread(desk,last.book?.page);
        last = state;
        return;
      }
      if (this.switching || !state.book) { last = state; return; }
      if (state.others !== last.others || state.book.x !== last.book?.x || state.book.y !== last.book?.y ||
          state.morning!==last.morning || state.notebook?.visible!==last.notebook?.visible ||
          state.cards!==last.cards || state.book.morning!==last.book?.morning)
        objects.layout();
      if (this.overview && state.camera !== last.camera) this.frameDesk(state.camera);
      if (state.book.closed !== last.book?.closed) {
        this.finishAll();
        this.openTarget = state.book.closed ? 0 : 1;
      }
      last = state;
    };
    objects.layout();
    this.frameDesk(this.entryView(desk),true);
    if (last.book?.closed) this.open = this.openTarget = 0;
    else if (desk.switchingBooks || desk.previews.has(id)) this.open = 1;
    const unsubscribe = desk.subscribe(update);
    this.unsubscribe = () => {
      unsubscribe();
      if (desk.deskView === deskView) {
        desk.deskView = undefined;
        desk.toggleFan = undefined;
      }
      if (!this.switching && last.book && !last.book.closed) rememberSpread(desk,last.book.id,last.book.page,this.store);
    };
  }

  private entryView(desk:DeskSession) {
    const d=desk.initial;
    if(!this.world.desk.morning) return d.camera;
    if (desk.switchingBooks) return d.camera;
    if(d.others.length || d.cards?.length) return morningHome(d,desk.plan);
    return d.morning?.origin && d.camera.zoom>=desk.morningArea().all.zoom ? d.camera : morningHome(d);
  }

  private constrainView(camera:Camera){
    return this.world.desk.morning && this.objects ? this.objects.session.morningArea().constrain(camera) : camera;
  }

  // Keep the physical book (including any sheet in flight) mounted while framing it.
  frameDesk(camera: Camera | null, instant = false) {
    this.invalidate();
    if(camera && this.world.desk.morning && this.objects){
      camera=this.constrainView(!this.overview ? this.entryView(this.objects.session) : camera);
    }
    const origin = this.active.position;
    if (!!this.overview !== !!camera) {
      const sign = camera ? 1 : -1;
      this.pan.x += sign*origin.x;
      this.pan.y += sign*origin.y;
    }
    this.world.renderer.shadowMap.needsUpdate = true;
    this.objects?.show(!!camera);
    this.overview = camera;
    this.zoomPivot = undefined;
    this.zoomTarget = camera?.zoom ?? 1;
    this.panTarget.set(camera?.x ?? 0, camera?.y ?? 0);
    if (instant) {
      this.zoom = this.zoomTarget;
      this.pan.copy(this.panTarget);
    }
  }

  private saveDeskCamera() {
    if (!this.overview) return;
    this.overview = this.constrainView({ zoom: this.zoomTarget, x: this.panTarget.x, y: this.panTarget.y });
    this.panTarget.set(this.overview.x,this.overview.y);
    this.events.onDeskCamera?.(this.overview);
  }

  restoreViewport(camera: { zoom: number; x: number; y: number }) {
    this.invalidate();
    this.zoomPivot = undefined;
    this.zoom = this.zoomTarget = camera.zoom;
    this.panTarget.set(clamp(camera.x, -1, 1), clamp(camera.y, -this.model.PH / 2, this.model.PH / 2));
    this.pan.copy(this.panTarget);
  }

  zoomBy(f: number) {
    this.invalidate();
    if (this.marking() || (this.overview && (this.gesture || this.turning))) return;
    this.leaveCorner();
    this.zoomPivot = undefined;
    if (this.overview) {
      if (f === 0 && this.objects) return this.objects.session.showAll();
      if (f === 0) this.frameDesk(overviewOrigin());
      else this.zoomTarget = clamp(this.zoomTarget * f, this.minDeskZoom(), 1);
      this.saveDeskCamera();
      return;
    }
    this.zoomTarget = f === 0 ? 1 : clamp(this.zoomTarget * f, 1, 4);
    if (this.zoomTarget === 1) this.panTarget.set(0, 0);
  }

  close(done: () => void) {
    this.finishAll();
    this.frameDesk(null);
    this.zoomBy(0);
    this.openTarget = 0;
    if (!this.open) return done();
    this.onClosed = done;
  }

  next() {
    this.turn(1);
  }

  prev() {
    this.turn(-1);
  }

  goTo(page: number, instant = false) {
    this.invalidate();
    this.cancelInk();
    page = clamp(Math.round(page), 1, this.store.count);
    const target = this.spreadOf(page);
    this.focusRight = page % 2 === 1;
    this.cancelPreview();
    if (instant || this.settings.reducedMotion) {
      this.finishAll();
      if (target !== this.spread) {
        if (!instant) playFlip(1);
        this.spread = target;
        this.shownLeft = target * 2;
        this.shownRight = this.shownLeft + 1;
        this.showPages();
      }
      this.reportSpread(page);
      return;
    }
    if (target === this.spread) return;
    this.finishAll();
    if (target === this.spread) return;
    const dir = target > this.spread ? 1 : -1;
    const batches = turnBatches(this.spread, target);
    this.spread = target;
    // «веер» из нескольких листов при дальнем переходе
    for (const [i, { frontPage, backPage, leaves }] of batches.entries()) {
      const sheet = this.createSheet(dir, frontPage, backPage);
      sheet.leaves = leaves;
      sheet.elapsed = -i * 0.09;
      if (batches.length > 1) sheet.duration *= 0.8;
    }
    if (dir > 0) this.shownRight = target * 2 + 1;
    else this.shownLeft = target * 2;
    this.showPages();
    this.reportSpread();
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.store.onVisibleChange = undefined;
    document.removeEventListener("visibilitychange", this.visibilityChanged);
    const el = this.world.renderer.domElement;
    el.removeEventListener("webglcontextlost", this.contextChanged);
    el.removeEventListener("webglcontextrestored", this.contextChanged);
    this.cancelInk();
    this.unsubscribe?.();
    this.objects?.dispose();
    this.cards?.dispose();
    this.notebook?.dispose();
    this.targetLine.remove();
    this.observer.disconnect();
    for (const texture of this.previewMaps) texture.dispose();
    this.spare?.model.dispose();
    this.model.dispose();
    this.world.dispose();
    this.host.remove();
  }

  /* ---------- перелистывание ---------- */

  private turn(dir: 1 | -1) {
    this.cancelInk();
    if (this.open < 0.95) return;
    if (this.single && (this.currentPage + dir < 1 || this.currentPage + dir > this.store.count)) return;
    if (this.settings.reducedMotion) {
      const target = this.spread + dir;
      if (this.single) this.goTo(this.currentPage + dir);
      else if (target >= 0 && target <= this.maxSpread) this.goTo(Math.max(1, target * 2));
      return;
    }
    if (this.single) {
      if (dir > 0 && !this.focusRight) {
        this.cancelPreview();
        this.focusRight = true;
        this.invalidate();
        this.reportSpread();
        return;
      }
      if (dir < 0 && this.focusRight && this.spread > 0) {
        this.cancelPreview();
        this.focusRight = false;
        this.invalidate();
        this.reportSpread();
        return;
      }
    }
    const sheet = this.beginTurn(dir);
    if (sheet && this.single) this.focusRight = dir < 0;
    if (sheet) this.reportSpread();
  }

  private beginTurn(dir: 1 | -1): Sheet | null {
    if ((dir > 0 && this.spread >= this.maxSpread) || (dir < 0 && this.spread <= 0)) return null;
    if (this.preview && this.preview.dir !== dir) this.cancelPreview();
    if (this.sheets.some((s) => s.dir !== dir) || this.sheets.length > 7) this.finishAll();
    const s = this.spread;
    const sheet = this.preview ?? this.createSheet(dir, s * 2 + dir, s * 2 + dir + 1);
    if (this.preview) {
      this.preview = null;
      this.sheets.push(sheet);
    }
    this.spread += dir;
    if (dir > 0) this.shownRight = this.spread * 2 + 1;
    else this.shownLeft = this.spread * 2;
    this.showPages();
    return sheet;
  }

  private createSheet(dir: 1 | -1, frontPage: number, backPage: number, preview = false): Sheet {
    const geo = grid(NX, NY);
    const backGeo = geo.clone();
    backGeo.setAttribute("position", geo.getAttribute("position"));
    geo.computeVertexNormals();
    backGeo.setAttribute("normal", geo.getAttribute("normal"));
    const uv = backGeo.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const mat = (page: number, side: THREE.Side) => {
      const verso = this.store.texture(side === THREE.FrontSide ? backPage : frontPage);
      const material = paperMaterial(this.model.fibres, this.model.print, side, verso);
      material.map = this.store.texture(page);
      return material;
    };
    const front = new THREE.Mesh(geo, mat(frontPage, THREE.FrontSide));
    const back = new THREE.Mesh(backGeo, mat(backPage, THREE.BackSide));
    front.castShadow = true;
    front.frustumCulled = back.frustumCulled = false;
    const t = dir > 0 ? 0 : 1;
    const sheet: Sheet = {
      front,
      back,
      frontPage,
      backPage,
      leaves: 1,
      dir,
      t,
      cornerLift: 0,
      grip: -0.72 - Math.random() * 0.22,
      twist: 0,
      lastMove: 0,
      rustled: false,
      mode: "auto",
      from: t,
      to: 1 - t,
      elapsed: 0,
      duration: (0.93 + Math.random() * 0.065) / this.settings.flipSpeed,
      vel: 0,
    };
    this.stylePage(front.material);
    this.stylePage(back.material);
    this.shapeSheet(sheet);
    this.model.book.add(front, back);
    if (!preview) this.sheets.push(sheet);
    return sheet;
  }

  private shapeSheet(sh: Sheet) {
    const geo = sh.front.geometry;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const order = Math.max(0, this.sheets.indexOf(sh));
    const lift = 0.0013 + (this.sheets.length - order) * 0.0009;
    const progress = sh.dir === 1 ? sh.t : 1 - sh.t;
    const wave = Math.sin(Math.PI * progress);
    const th = THREE.MathUtils.lerp(this.thR, this.thL, sh.t);
    const seam = gutterX(this.thL, this.thR, this.opening);
    const speed = clamp(sh.dir * sh.vel, -1.5, 1.5);
    // Диагональ загиба проходит поперёк угла. Длина бумаги вдоль дуги сохраняется.
    const peel = sh.cornerLift * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.22));
    const curvature = 13.4 * peel;
    const across = 0.6 * sh.grip;
    const along = Math.sqrt(1 - across * across);
    const fold = sh.dir > 0 ? this.model.rightFold : this.model.leftFold;
    fold.y = sh.grip > 0 ? 1 : 0;
    fold.z = this.model.PH * Math.abs(sh.grip);
    fold.w = peel * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.11));
    const freeSpan = Math.min(0.26, this.model.PH * 0.29);
    for (let j = 0; j <= NY; j++) {
      const v = j / NY - 0.5;
      const lead = v * sh.grip;
      const phase = progress + wave * lead * 0.16;
      const bend = Math.sin(Math.PI * phase);
      const roll = (0.95 - 0.1 * speed) * Math.sqrt(bend);
      const angle = Math.PI * phase;
      const twist = wave * (sh.twist + 0.045 * sh.grip);
      let x = 0;
      let z = 0;
      for (let i = 0; i <= NX; i++) {
        const s = i / NX;
        if (i > 0) {
          // Интегрируем касательную по длине листа. При захвате сначала
          // сворачивается угол, после перевала распрямляется свободный край.
          const u = (i - 0.5) / NX;
          const corner = Math.max(0, 2.6 * (u - 0.68 + lead * 0.32));
          const lag = 0.16 * speed * bend * u ** 3;
          const curl = roll * (2 * u - 1) + 0.6 * corner * corner * bend * (1 - phase) - lag;
          const theta = clamp(angle + curl, 0, Math.PI);
          x += Math.cos(theta) / NX;
          z += Math.sin(theta) / NX;
        }
        let y = v * this.model.PH + s * s * twist + pageBow(s, this.opening, th);
        // При разной толщине блоков опираемся на тот, над которым находится точка.
        const support = sh.dir * x >= 0 ? this.thR : this.thL;
        const base = pageHeight(Math.abs(x), support, v, this.opening);
        const rise = Math.min(1, z * 12);
        let height = Math.max(base, THREE.MathUtils.lerp(base, pageHeight(s, th, v, this.opening), rise) + z) + lift;
        const arc = freeSpan - along * (1 - s) - this.model.PH * (0.5 * Math.abs(across) - v * across);
        let inset = 0;
        if (arc > 0 && curvature > 0.001) {
          const angle = arc * curvature;
          inset = arc - Math.sin(angle) / curvature;
          height += (1 - Math.cos(angle)) / curvature;
          y -= across * inset;
        }
        const span = Math.sign(x) * pageSpan(Math.abs(x), support, this.opening);
        pos.setXYZ(j * (NX + 1) + i, seam + sh.dir * (span - along * inset), y, height);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    sh.back.geometry.boundingSphere = geo.boundingSphere;
  }

  private leaveCorner = () => {
    this.targetLine.style.display = "none";
    if (this.liftTarget) this.invalidate();
    this.liftTarget = 0;
  };

  private cancelPreview() {
    if (!this.preview) return;
    this.removeSheet(this.preview);
    this.preview = null;
    this.liftTarget = this.liftVelocity = 0;
    this.showPages();
    this.world.renderer.shadowMap.needsUpdate = true;
  }

  private previewCorner(hit: Hit | null) {
    this.leaveCorner();
    if (this.settings.reducedMotion) return;
    if (!hit || this.tool !== "hand" || this.sheets.length || this.open !== 1 || this.zoomTarget > 1.05) return;
    const dir = hit.page === this.shownRight ? 1 : -1;
    if (this.spread + dir < 0 || this.spread + dir > this.maxSpread) return;
    if (this.single && this.focusRight !== (dir === 1)) return;
    const distance = 1 - this.edgeness(hit);
    if (distance >= TURN_EDGE) return;
    if (this.preview && this.preview.dir !== dir) this.cancelPreview();
    if (!this.preview) {
      const front = this.spread * 2 + dir;
      this.preview = this.createSheet(dir, front, front + 1, true);
      this.liftVelocity = 0;
      this.showPages();
    }
    const corner = 1 - THREE.MathUtils.smoothstep(Math.min(hit.y, 1 - hit.y) * this.model.PH, 0, 0.33);
    this.invalidate();
    this.gripTarget = (1 - 2 * hit.y) ** 3;
    if (this.preview.cornerLift === 0) this.preview.grip = this.gripTarget;
    this.liftTarget = (0.13 + 0.59 * corner) * (1 - THREE.MathUtils.smoothstep(distance, 0.01, TURN_EDGE));
  }

  private updatePreview(dt: number) {
    const sh = this.preview;
    if (!sh) return false;
    const error = this.liftTarget - sh.cornerLift;
    const drift = this.gripTarget - sh.grip;
    if (Math.abs(error) < 0.001 && Math.abs(this.liftVelocity) < 0.01 && Math.abs(drift) < 0.001) {
      if (this.liftTarget === 0) this.cancelPreview();
      return false;
    }
    sh.grip += drift * (1 - Math.exp(-dt * 24));
    const steps = Math.max(1, Math.ceil(dt * 120));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.liftVelocity += (360 * (this.liftTarget - sh.cornerLift) - 31 * this.liftVelocity) * step;
      sh.cornerLift = clamp(sh.cornerLift + this.liftVelocity * step, 0, 1);
    }
    this.world.renderer.shadowMap.needsUpdate = true;
    return true;
  }

  private removeSheet(sh: Sheet) {
    (sh.dir > 0 ? this.model.rightFold : this.model.leftFold).w = 0;
    this.model.book.remove(sh.front, sh.back);
    sh.front.geometry.dispose();
    sh.back.geometry.dispose();
    sh.front.material.dispose();
    sh.back.material.dispose();
    this.sheets = this.sheets.filter((s) => s !== sh);
  }

  private land(sh: Sheet) {
    const completed = sh.to === (sh.dir > 0 ? 1 : 0);
    if (sh.to === 1) this.shownLeft = sh.backPage;
    else this.shownRight = sh.frontPage;
    this.removeSheet(sh);
    if (!completed) {
      this.spread -= sh.dir;
      this.reportSpread();
    }
    if (!this.sheets.length) {
      this.shownLeft = this.spread * 2;
      this.shownRight = this.spread * 2 + 1;
    }
    this.showPages();
  }

  private finishAll() {
    this.cancelPreview();
    for (const sh of [...this.sheets]) this.land(sh);
  }

  private updateSheets(dt: number) {
    for (const sh of [...this.sheets]) {
      const before = sh.t;
      if (sh.mode === "auto") {
        sh.elapsed += dt;
        const p = clamp(sh.elapsed / sh.duration, 0, 1);
        sh.t = THREE.MathUtils.lerp(sh.from, sh.to, p * p * (3 - 2 * p));
      } else if (sh.mode === "spring") {
        // Короткие подшаги сохраняют плавное приземление при низкой частоте кадров.
        const steps = Math.max(1, Math.ceil(dt * 100));
        const step = dt / steps * this.settings.flipSpeed;
        for (let i = 0; i < steps; i++) {
          sh.vel += ((sh.to - sh.t) * 92 - sh.vel * 16) * step;
          sh.t = clamp(sh.t + sh.vel * step, 0, 1);
        }
        sh.twist *= Math.exp(-9 * dt);
        if (sh.to === sh.from) sh.cornerLift *= Math.exp(-10 * dt);
      }
      if (sh.mode === "auto") sh.vel = (sh.t - before) / Math.max(dt, 0.001);
      if (sh.mode === "drag") {
        sh.vel *= Math.exp(-dt * 10);
        if (Math.abs(sh.vel) < .001) sh.vel = 0;
      }
      if (!sh.rustled && Math.abs(sh.t - sh.from) > 0.035) {
        sh.rustled = true;
        playFlip(1 / Math.sqrt(this.sheets.length));
      }
      if (sh.mode !== "drag" && Math.abs(sh.t - sh.to) < 0.002) {
        sh.t = sh.to;
        if (sh.rustled) playSettle(1 / Math.sqrt(this.sheets.length));
        this.land(sh);
      }
    }
  }

  /* ---------- геометрия стопок ---------- */

  private rebuildStacks(left: number, right: number) {
    const PH = this.model.PH;
    const open = this.opening;
    const seam = gutterX(this.thL, this.thR, open);
    for (const side of [-1, 1]) {
      const th = side < 0 ? this.thL : this.thR;
      const leaves = side < 0 ? left : right;
      const page = side < 0 ? this.model.leftPage : this.model.rightPage;
      const pos = page.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let j = 0; j <= NY; j++) {
        const v = j / NY - 0.5;
        for (let i = 0; i <= NX; i++) {
          const s = side < 0 ? (NX - i) / NX : i / NX;
          pos.setXYZ(j * (NX + 1) + i, seam + side * pageSpan(s, th, open),
            v * PH + pageBow(s, open, th), pageHeight(s, th, v, open));
        }
      }
      pos.needsUpdate = true;
      page.geometry.computeVertexNormals();
      page.geometry.computeBoundingSphere();

      const offset = side < 0 ? 0 : 3;
      const edgeLines = this.world.desk.morning ? Math.max(Math.ceil(leaves*.46), Math.round(th * 535)) : leaves;
      for (let edge = 0; edge < 3; edge++) {
        const wall = this.model.walls[offset + edge];
        wall.visible = edgeLines > 0;
        if (!wall.visible) continue;
        const p = wall.geometry.getAttribute("position") as THREE.BufferAttribute;
        const uv = wall.geometry.getAttribute("uv") as THREE.BufferAttribute;
        const tint = wall.geometry.getAttribute("color") as THREE.BufferAttribute;
        const segments = edge === 2 ? NY : NX;
        for (let layer = 0; layer <= EDGE_LAYERS; layer++) {
          const depth = layer / EDGE_LAYERS;
          // Листы собраны в тетради, с небольшим уступом между ними.
          const ridge = 0.0012 * Math.sin(layer * 4.3 + side) + 0.0007 * Math.sin(layer * 1.2);
          const step = edgeLines >= EDGE_LAYERS && layer % 6 === 0 ? -0.0018 : 0;
          const light = (0.55 + depth * 0.6) * (step ? 0.72 : 1.08);
          const fan = open * (1 - depth);
          const ripple = Math.sin(Math.PI * depth) * th * Math.min(1, (edgeLines - 1) / EDGE_LAYERS);
          for (let i = 0; i <= segments; i++) {
            const along = i / segments;
            const s = edge === 2 ? 1 : along;
            const v = edge === 2 ? along - 0.5 : edge - 0.5;
            const idx = layer * (segments + 1) + i;
            const outside = 1 - Math.exp(-9 * s);
            const z = pageHeight(s, th, v, open) * depth
              + ripple * 0.009 * Math.sin(9 * v + 7 * s + layer * 0.8);
            const tone = light * (0.48 + 0.52 * outside);
            if (this.world.desk.morning) tint.setXYZ(idx, tone*1.49, tone*1.03, tone*.71);
            else tint.setXYZ(idx, tone, tone, tone);
            // Нижние листы расходятся веером к краю крышки, верхний совпадает со страницей.
            const top = seam + side * pageSpan(s, th, open);
            const spread = side*s*fan*(this.world.desk.morning ? Math.min(.084,.033+th*.46) : th*.72);
            const rough = ripple * 7 * (ridge + step);
            const extra=this.world.desk.morning ? .029 : 0;
            const y = v * (PH + outside * (fan * (th * .28+extra) + rough)) + pageBow(s, open, th) * depth;
            p.setXYZ(idx, top + spread + side * s * rough, y, z);
            uv.setXY(idx, along, depth * edgeLines / LEAVES_PER_TILE);
          }
        }
        p.needsUpdate = uv.needsUpdate = tint.needsUpdate = true;
        wall.geometry.computeVertexNormals();
        wall.geometry.computeBoundingSphere();
      }
    }
    this.world.renderer.shadowMap.needsUpdate = true;
  }

  /** Тёмная бумага слегка светится, чтобы текст читался при любом освещении. */
  private stylePage(m: THREE.MeshStandardMaterial) {
    const { r, g, b } = this.model.print.paper;
    paperWash(m, this.settings.deskSkin === "morning" && r*.299 + g*.587 + b*.114 >= .5);
  }

  private showPages() {
    this.invalidate();
    const set = (m: THREE.MeshStandardMaterial, n: number) => {
      const t = this.store.texture(n);
      if (m.map !== t) {
        const fresh = !m.map;
        m.map = t;
        if (fresh) m.needsUpdate = true;
      }
    };
    const left = this.shownLeft - (this.preview?.dir === -1 ? 2 : 0);
    const right = this.shownRight + (this.preview?.dir === 1 ? 2 : 0);
    const visible = [left, right];
    if (this.preview) visible.push(this.preview.frontPage, this.preview.backPage);
    for (const s of this.sheets) visible.push(s.frontPage, s.backPage);
    this.store.want(visible);
    set(this.model.leftPage.material, left);
    set(this.model.rightPage.material, right);
  }

  // Project both ends of the paper edge so the buttons follow the book's tilt.
  private positionTabs() {
    if (!this.tabRails.size) return;
    const width = this.host.clientWidth, height = this.host.clientHeight;
    for (const [side, rail] of this.tabRails) {
      rail.hidden = this.open < .98 || !!this.objects?.fan;
      if (rail.hidden) continue;
      const page = side < 0 ? this.shownLeft : this.shownRight;
      const edge = side < 0 ? 0 : 1;
      const a = this.project(page, edge, .04), b = this.project(page, edge, .96);
      const top = Math.max(this.insetNow.top, a.y);
      const bottom = Math.min(height - this.insetNow.bottom, b.y);
      const slope = (b.x - a.x) / Math.max(1, b.y - a.y);
      const margin = rail.offsetWidth + 2;
      const x = (y: number) => clamp(a.x + slope * (y - a.y) - side * 4, margin, width - margin);
      const h = Math.max(36, Math.round(bottom - top));
      const skew = (x(bottom) - x(top)) / h;
      rail.style.maxHeight = h + "px";
      rail.style.transform = `matrix(1,0,${skew.toFixed(4)},1,${Math.round(x(top))},${Math.round(top)})`;
    }
  }

  /* ---------- кадр ---------- */

  private resize(initial = false) {
    this.invalidate();
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.cancelInk();
    this.zoomPivot = undefined;
    const size = this.world.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) this.world.renderer.setSize(w, h, false);
    this.world.camera.aspect = w / h;
    this.world.camera.updateProjectionMatrix();
    const single = w / h < 0.9;
    if (initial || this.single !== single) {
      this.cancelPreview();
      this.single = single;
      // A hidden scene must not change reading progress on rotation or fullscreen.
      if (initial || this.visible) this.reportSpread();
    }
  }

  private get visible() {
    return !this.disposed && !this.suspended && !this.switching && !this.contextLost && !document.hidden;
  }

  private stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastFrame = undefined;
  }

  private visibilityChanged = () => {
    if (this.visible) this.invalidate();
    else this.stop();
  };

  private contextChanged = (event: Event) => {
    this.contextLost = event.type === "webglcontextlost";
    this.visibilityChanged();
  };

  private invalidate = () => {
    if (this.visible && !this.raf) this.raf = requestAnimationFrame(this.loop);
  };

  private loop = (now: number) => {
    this.raf = 0;
    if (!this.visible) return;
    // An idle interval is not part of the next animation.
    const dt = this.lastFrame === undefined ? 0 : Math.min((now - this.lastFrame) / 1000, .05);
    this.time += dt;

    // открытие обложки
    if (this.open !== this.openTarget) {
      const d = this.openTarget - this.open;
      const duration=this.openTarget ? 1.5 : .8;
      this.open += this.settings.reducedMotion ? d : Math.sign(d)*Math.min(Math.abs(d),dt/duration);
      if (!this.thudded && this.openTarget === 1 && this.open > 0.85) {
        playThud();
        this.thudded = true;
      }
      if (this.open === 0 && this.onClosed) {
        const done = this.onClosed;
        this.onClosed = null;
        setTimeout(done, 80);
      }
    }
    const o = this.openTarget ? THREE.MathUtils.smoothstep(this.open, 0, 1) : ease(this.open);
    this.model.book.position.x = -0.5 * (1 - o);
    this.model.contact.scale.x = 0.5 + o * 0.5;
    this.model.contact.position.x = this.active.position.x + (1 - o) * 0.02;
    this.model.contact.position.y = this.active.position.y;
    this.model.book.rotation.z = (1 - o) * -0.08 + (this.world.desk.morning && this.overview ? .028*o : 0);

    if (this.sheets.length || o !== this.opening) this.world.renderer.shadowMap.needsUpdate = true;
    const previewChanged = this.updatePreview(dt);
    this.updateSheets(dt);
    const stacks = pageStacks(this.store.count, this.spread, this.sheets, this.preview?.dir);
    const {left,right}=stacks;
    // The bound edition has a built-up backing beneath thin sections.
    // The backing stays beneath the endpapers while the last leaf turns.
    const backing = this.world.desk.morning ? Math.max(0, .075 - .00046*this.store.count) : 0;
    const thL = stacks.thL + backing;
    const thR = stacks.thR + backing;
    if (o !== this.opening || thL !== this.thL || thR !== this.thR || this.curlChanged) {
      this.curlChanged = false;
      this.opening = o;
      this.thL = thL;
      this.thR = thR;
      // Поворачиваем крышку вокруг общего сгиба. При закрытии листы выпрямляются.
      const { x, front, back } = hinge(this.thL, this.thR, o);
      const angle = Math.PI * (1 - o);
      this.model.leftGroup.position.set(x, 0, back);
      this.model.leftInner.position.set(-x, 0, -front);
      this.model.leftGroup.rotation.y = angle;
      const dx = x * (1 - Math.cos(angle)) - (front + 0.018) * Math.sin(angle);
      const dz = back + 0.018 + x * Math.sin(angle) - (front + 0.018) * Math.cos(angle);
      this.model.spine.position.set(dx / 2 - 0.01, 0, dz / 2 - 0.018);
      this.model.spine.rotation.y = Math.atan2(dx, dz);
      this.model.spine.scale.z = Math.hypot(dx, dz) + 0.032;
      this.model.ribbon.position.x = x;
      this.rebuildStacks(left, right);
    }

    if (this.preview && previewChanged) this.shapeSheet(this.preview);
    for (const sheet of this.sheets) this.shapeSheet(sheet);
    if (!this.marking()) this.updateCamera(dt);
    const session=this.objects?.session;
    const detail=this.overview ? session?.detail : undefined;
    if (!detail) this.updateLight(dt);
    this.world.frameNotebook(detail,session?.initial.notebook?.x,session?.initial.notebook?.y);
    if (this.active.visible===!!detail) {
      this.active.visible=this.model.contact.visible=!detail;
      this.objects?.show(!!this.overview && !detail);
    }
    this.store.flush();
    if (detail) this.marker.group.visible=false;
    else this.updateMarker(dt);
    this.notebook?.tick(dt,!!this.overview,!!this.settings.reducedMotion);
    this.cards?.tick(!!this.overview && !detail);
    if(this.overview && !detail) this.objects?.tickFan(dt,!!this.settings.reducedMotion);
    if (this.open !== this.openTarget || previewChanged || this.notebook?.animating ||
        this.sheets.some(sh => sh.mode !== "drag" || sh.vel !== 0)) this.invalidate();
    if (!this.visible) return;
    this.world.render(!!this.overview, !this.raf);
    if (this.overview && !detail) this.objects?.visiblePages(this.time, !this.raf);
    this.lastFrame = this.raf ? now : undefined;
    if (!detail) this.positionTabs();
  };

  private updateCamera(dt: number) {
    const k = this.settings.reducedMotion ? 1 : Math.min(1, dt * 7);
    const single = this.single;
    const approach = (current: number, target: number, blend = k, epsilon = .00001) => {
      const next = current + (target - current) * blend;
      if (Math.abs(target - next) < epsilon) return target;
      this.invalidate();
      return next;
    };
    this.zoom = approach(this.zoom, this.zoomTarget);
    this.pan.x = approach(this.pan.x, this.panTarget.x);
    this.pan.y = approach(this.pan.y, this.panTarget.y);
    const fx = single && !this.overview ? (this.focusRight ? 0.49 : -0.49) + gutterX(this.thL, this.thR, this.opening) : 0;
    this.focusX = approach(this.focusX, fx, this.settings.reducedMotion ? 1 : Math.min(1, dt * 4.5));
    const tan = Math.tan(THREE.MathUtils.degToRad(this.world.camera.fov / 2));
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.insetNow.top = approach(this.insetNow.top, this.insets.top, k, .01);
    this.insetNow.bottom = approach(this.insetNow.bottom, this.insets.bottom, k, .01);
    const usable = Math.max(0.5, (h - this.insetNow.top - this.insetNow.bottom) / h);
    // смещаем кадр, чтобы центр книги оказался в свободной области
    // Keep depth precision between the endpaper and its lining at desk scale.
    this.world.camera.near = this.overview ? Math.max(.05, 1 / this.zoom - .95) : .05;
    const composed = this.overview && this.world.desk.morning;
    this.world.camera.setViewOffset(w,h,0,composed ? 0 : (this.insetNow.bottom-this.insetNow.top)/2,w,h);
    const fitH = (this.model.PH + 0.17) / 2 / tan / usable;
    const fitW = (single && !this.overview ? 1.1 : 2.36) / 2 / (tan * this.world.camera.aspect);
    const morning = this.world.desk.morning;
    // Fit the physical spread and diary together, independently of toolbar
    // height, page count and the aspect ratio of the source document.
    const span=Math.max(3.98*h/w,1.99,this.objects ? 0 : this.model.PH*1.38);
    const d = composed ? span*.78/(2*tan*this.zoom)
      : Math.max(fitH, fitW) / this.zoom * (1 + (1 - this.opening) * 0.12);
    // Указатель управляет лампой. Только ползунок наклона поворачивает книгу.
    const tilt = THREE.MathUtils.degToRad(clamp(this.settings.tilt, 0, 38));
    // Tilt the shared lens, not just one book above a horizontal tabletop.
    const lens = morning ? Math.min(.78,tilt * (this.overview ? 1.84 : 1)) : 0;
    this.model.book.rotation.x = morning ? 0 : -tilt;
    this.model.contact.scale.y = Math.cos(this.model.book.rotation.x);
    this.model.book.updateMatrixWorld();
    const origin = this.active.position;
    const tx = this.focusX + this.pan.x + (this.overview ? 0 : origin.x);
    const ty = this.pan.y - 0.017 / this.zoom + (this.overview ? 0 : origin.y);
    this.world.camera.rotation.x=lens;
    this.world.camera.position.set(tx, ty-d*Math.sin(lens), d*Math.cos(lens)+.05);
    this.world.desk.overview(this.overview ? this.zoom : 1,tx,ty);
    // При масштабировании удерживаем точку на самой бумаге под курсором
    // или между пальцами.
    const pivot = this.zoomPivot;
    if (pivot && this.zoomTarget > 1) {
      this.world.camera.updateMatrixWorld();
      this.raycaster.setFromCamera(pivot.ndc, this.world.camera);
      const ray = this.raycaster.ray;
      const p = ray.at((pivot.point.z - ray.origin.z) / ray.direction.z, new THREE.Vector3());
      this.panTarget.set(
        clamp(this.pan.x + pivot.point.x - p.x, -1, 1),
        clamp(this.pan.y + pivot.point.y - p.y, -this.model.PH / 2, this.model.PH / 2),
      );
      this.world.camera.position.x += this.panTarget.x - this.pan.x;
      this.world.camera.position.y += this.panTarget.y - this.pan.y;
      this.pan.copy(this.panTarget);
      if (Math.abs(this.zoom - this.zoomTarget) < 0.0001 && this.gesture?.kind !== "pinch")
        this.zoomPivot = undefined;
    }
    const roomAtSide = !(this.overview && (this.objects?.session.initial.others.length || this.notebook?.visible)) && !single && this.settings.room !== "dark" && this.world.camera.aspect > 1.22;
    this.world.candle.group.visible = !morning && roomAtSide && this.settings.light === "candle";
    this.world.pen.visible = !morning && roomAtSide && !this.world.candle.group.visible;
    this.world.pen.position.x = origin.x + (this.settings.light === "fire" ? -1.39 : 1.39);
    this.world.pen.position.y = origin.y;
  }

  private updateLight(dt: number) {
    const l = LIGHTS[this.settings.light];
    const { follow, flicker } = lightEffects(this.settings);
    // Firelight changes the light on the paper even when the candle mesh is hidden.
    if (flicker) this.invalidate();
    const t = flicker ? this.time : 0;
    const flick = flicker
      ? 1 + flicker * (Math.sin(t * 11) * 0.035 + Math.sin(t * 23.7) * 0.025 + Math.sin(t * 5.3) * 0.04)
      : 1;
    const target = new THREE.Vector3(l.pos[0], l.pos[1], l.pos[2]);
    const origin = this.overview && this.notebook?.visible && !follow ? this.pan : this.active.position;
    const aim = follow ? this.pointer.clone() : new THREE.Vector3();
    target.x += origin.x;
    target.y += origin.y;
    aim.x += origin.x;
    aim.y += origin.y;
    if (follow) target.set(aim.x - 0.24, aim.y + 0.32, 1.58);
    if (flicker) target.x += Math.sin(t * 9) * 0.012 * flicker;
    const axis = this.world.lamp.target.position;
    const daylight = this.world.desk.morning && !follow && (this.settings.light==="lamp" || this.settings.light==="day");
    if (!daylight && (this.world.lamp.position.distanceToSquared(target) > 0.000001 || axis.distanceToSquared(aim) > 0.000001)) {
      const blend = this.settings.reducedMotion || !this.time ? 1 : 1 - Math.exp(-dt * (follow ? 11 : 5));
      this.world.lamp.position.lerp(target, blend);
      axis.lerp(aim, blend);
      if (blend < 1) this.invalidate();
      this.world.renderer.shadowMap.needsUpdate = true;
    }
    if (this.world.candle.group.visible) this.world.candle.flicker(t, flick);
    this.world.lamp.intensity = l.keyI * this.settings.brightness * flick * (follow ? 0.8 : 1);
    const fill = this.overview ? 1 + Math.max(0,.65-this.zoom) * .95 : 1;
    this.world.ambient.intensity = fill * l.ambientI * (0.4 + this.settings.brightness * 0.6) * (follow ? 1.25 : 1);
  }

  /* ---------- ввод ---------- */

  private updateMarker(dt: number) {
    const marker = this.marker.group;
    const point = this.toolPointer;
    let visible = false;
    if (this.tool === "highlight" && point && !point.touch && this.open === 1 &&
        !this.sheets.length && this.gesture?.kind !== "pinch") {
      this.world.camera.updateMatrixWorld();
      const hit = this.hit(point.x, point.y);
      if (this.inBook(hit)) {
        visible = true;
        const surface = this.pagePoint(hit.page, hit.x, hit.y);
        const pressed = this.marking();
        const scale = 1 / Math.sqrt(this.zoom);
        const lean = (pressed ? 0.17 : 0.03) - (surface.x - this.active.position.x) * 0.07;
        const blend = !marker.visible || this.settings.reducedMotion ? 1 : 1 - Math.exp(-dt * 16);
        const dx = (pressed ? 0.48 : 0.38) - marker.rotation.x;
        const dz = -lean - marker.rotation.z;
        // Поднимаем вдоль луча, чтобы остриё не сдвигалось относительно текста.
        surface.addScaledVector(this.raycaster.ray.direction, -(pressed ? 0.004 : 0.02) * scale);
        if (Math.abs(dx) + Math.abs(dz) > 0.001 || marker.position.distanceToSquared(surface) > 1e-8 ||
            Math.abs(marker.scale.x - scale) > 0.0001) {
          if (blend < 1) this.invalidate();
          marker.rotation.z += dz * blend;
          marker.rotation.x += dx * blend;
          marker.scale.setScalar(scale);
          marker.position.copy(surface);
          this.world.renderer.shadowMap.needsUpdate = true;
        }
      }
    }
    if (visible !== marker.visible) {
      marker.visible = visible;
      this.world.renderer.shadowMap.needsUpdate = true;
    }
    if (this.tool === "highlight") this.world.renderer.domElement.style.cursor = visible ? "none" : "crosshair";
  }

  private ray(clientX: number, clientY: number) {
    const r = this.world.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.world.camera);
    return v;
  }

  private hit(clientX: number, clientY: number): Hit | null {
    this.ray(clientX, clientY);
    const [i] = this.raycaster.intersectObjects([this.model.leftPage, this.model.rightPage], false);
    if (!i?.uv) {
      // Разрешаем ухватиться за видимый обрез чуть ниже верхнего листа.
      if (this.tool !== "hand" || this.open < 0.99) return null;
      const point = this.bookPlanePoint(0.04);
      if (!point) return null;
      const x = Math.abs(point.x);
      if (x < 1 - TURN_EDGE || x > 1.08 || Math.abs(point.y) > this.model.PH / 2 + 0.08) return null;
      return {
        page: point.x < 0 ? this.shownLeft : this.shownRight,
        x: clamp(point.x < 0 ? 1 - x : x, 0, 1),
        y: clamp(0.5 - point.y / this.model.PH, 0, 1),
      };
    }
    const page = i.object === this.model.leftPage ? this.shownLeft : this.shownRight;
    return { page, x: i.uv.x, y: 1 - i.uv.y };
  }

  private bookPlanePoint(z: number) {
    const ray = this.raycaster.ray.clone().applyMatrix4(this.model.book.matrixWorld.clone().invert());
    return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
  }

  private planeX(clientX: number, clientY: number) {
    this.ray(clientX, clientY);
    return this.bookPlanePoint(0.08)?.x ?? 0;
  }

  private inBook(h: Hit | null): h is Hit {
    return !!h && h.page >= 1 && h.page <= this.store.count;
  }

  private marking() {
    const k = this.gesture?.kind;
    return k === "draw" || k === "select" || k === "erase";
  }

  private stopFeedback() {
    this.feedback?.stop();
    this.feedback = undefined;
  }

  private cancelInk() {
    this.stopFeedback();
    this.targetLine.style.display = "none";
    if (this.marking()) {
      this.gesture = null;
      this.store.setDraft(null);
    }
  }

  // Обратное преобразование: из координат PDF на те же треугольники,
  // по которым raycaster нашёл точку контакта с изогнутой бумагой.
  private pagePoint(page: number, x: number, y: number) {
    const surface = page === this.shownLeft ? this.model.leftPage : this.model.rightPage;
    const pos = surface.geometry.getAttribute("position");
    const u = clamp(x, 0, 1) * NX, v = (1 - clamp(y, 0, 1)) * NY;
    const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NY - 1, Math.floor(v));
    const dx = u - i, dy = v - j;
    const a = j * (NX + 1) + i;
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, k);
    return at(a).multiplyScalar(1 - Math.max(dx, dy))
      .addScaledVector(at(a + NX + 2), Math.min(dx, dy))
      .addScaledVector(at(a + (dx > dy ? 1 : NX + 1)), Math.abs(dx - dy))
      .applyMatrix4(surface.matrixWorld);
  }

  private project(page: number, x: number, y: number) {
    const p = this.pagePoint(page, x, y).project(this.world.camera);
    return new THREE.Vector2((1 + p.x) * this.host.clientWidth / 2, (1 - p.y) * this.host.clientHeight / 2);
  }

  private tolerance(h: Hit, pixels: number) {
    const { page, x, y } = h;
    const p = this.project(page, x, y);
    const px = this.project(page, x + (x > 0.5 ? -0.01 : 0.01), y);
    const py = this.project(page, x, y + (y > 0.5 ? -0.01 : 0.01));
    return [pixels * 0.01 / Math.max(0.1, p.distanceTo(px)), pixels * 0.01 / Math.max(0.1, p.distanceTo(py))] as const;
  }

  private pickWord(words: Word[], h: Hit, touch: boolean) {
    return wordAt(words, h.x, h.y, ...this.tolerance(h, touch ? 5 : 1.6));
  }

  private hint(x: number, y: number) {
    const h = this.hit(x, y);
    const words = this.inBook(h) ? this.store.cachedWords(h.page) : [];
    const index = h && !this.sheets.length ? this.pickWord(words, h, false) : null;
    this.world.renderer.domElement.style.cursor = index === null ? "crosshair" : "text";
    if (!h || index === null) {
      this.targetLine.style.display = "none";
      return;
    }
    const w = words[index];
    const path = [];
    for (let k = 0; k <= 8; k++) {
      const p = this.project(h.page, w.x + w.w * k / 8, w.y + w.h);
      path.push((k ? "L" : "M") + p.x + " " + p.y);
    }
    this.linePath.setAttribute("d", path.join(" "));
    this.linePath.setAttribute("stroke", this.color);
    this.linePath.setAttribute("stroke-width", this.tool === "highlight" ? "2.5" : "1.5");
    this.targetLine.style.display = "block";
  }

  private noteAt(h: Hit) {
    return this.annotations.find(a => a.page === h.page && a.type === "note" && inkDistance(a, h.x, h.y, this.model.PH) === 0);
  }

  private erase(h: Hit) {
    const tolerance = this.tolerance(h, this.gesture?.touch ? 6 : 2.5)[0];
    const found = inkAt(this.annotations, h.page, h.x, h.y, this.model.PH, tolerance);
    if (found && !this.gesture?.erased?.has(found.id)) {
      this.gesture?.erased?.add(found.id);
      this.events.onErase(found.id);
    }
  }

  private startSelect(h: Hit) {
    const g = this.gesture;
    if (!g) return false;
    const words = this.store.cachedWords(h.page);
    const anchor = this.pickWord(words, h, !!g.touch);
    if (anchor === null) return false;
    g.kind = "select";
    g.words = words;
    g.anchor = anchor;
    this.updateSelect(h);
    return true;
  }

  private updateSelect(h: Hit) {
    const g = this.gesture;
    if (!g?.words || g.anchor === undefined || !g.hit || h.page !== g.hit.page) return;
    const end = this.pickWord(g.words, h, !!g.touch);
    if (end === null || end === g.end) return;
    const rects = rectsForRange(g.words, g.anchor, end);
    g.end = end;
    this.store.setDraft({
      id: "draft",
      page: h.page,
      type: this.tool === "underline" ? "underline" : "highlight",
      color: this.color,
      data: { rects },
      createdAt: "",
    });
  }

  private draftStroke(page: number, points: [number, number][]) {
    return {
      page,
      type: this.tool as "pen" | "pencil" | "highlight" | "underline",
      color: this.color,
      data: strokeData(this.tool, points, this.width),
    };
  }

  private down = (e: PointerEvent) => {
    this.invalidate();
    if(this.objects?.fan) return this.objects.fan.pointer(e);
    if (this.overview && (this.pointers.size || this.objects?.dragging || this.objects?.session.blocked)) return;
    if (this.world.morning?.busy) return;
    if (this.tool==="hand" && !this.pointers.size && !this.cards?.busy && !this.notebook?.busy &&
        this.world.morning?.down(e)) {
      this.cancelPreview();
      return;
    }
    if (this.overview && (this.tool!=="note" || this.cards?.busy) && this.cards?.down(e)) return;
    if (this.overview && this.notebook?.down(e,this.tool,this.color,this.width)) return;
    if (this.objects?.session.detail) return;
    if (this.cards && !this.turning && !e.button && !e.shiftKey && !this.gesture &&
        (this.tool==="highlight" || this.tool==="hand") && this.open>.95 && this.openTarget) {
      const h=this.hit(e.clientX,e.clientY);
      const book=this.objects?.session.initial.book;
      const meta=book && this.objects?.session.books.get(book.id);
      if (this.inBook(h) && meta) {
        const mark=this.annotations.findLast(a=>!a.deletedAt && a.type==="highlight" && a.page===h.page &&
          inkDistance(a,h.x,h.y,this.model.PH)<.004);
        const quote=mark && markQuote(mark,this.store.cachedWords(h.page));
        if (mark && quote && this.cards.down(e,{id:crypto.randomUUID(),bookId:meta.id,sourceHash:meta.sha256??undefined,title:meta.title,
          author:meta.author??"",quote,page:h.page,rects:mark.data.rects??[],
          color:/^#[0-9a-f]{6}$/i.test(mark.color)?mark.color:"#f7d648"})) {
          this.toolPointer=undefined;
          this.targetLine.style.display="none";
          this.cancelPreview();
          return;
        }
      }
    }
    if (this.overview && !this.turning && this.objects && !this.objects.session.blocked) {
      if (e.button === 1) {
        e.preventDefault();
        this.world.renderer.domElement.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        this.gesture = {kind:"pan", sx:e.clientX, sy:e.clientY, lx:e.clientX, ly:e.clientY, hit:null};
        return;
      }
      this.ray(e.clientX,e.clientY);
      if (!e.button && (this.tool === "hand" || this.objects.session.initial.book?.closed)
          && this.objects.start(e,this.raycaster)) {
        this.cancelPreview();
        return;
      }
    }
    if ((this.open < 0.95 && !this.objects?.session.initial.book?.closed) || e.button > 0 || (this.tool !== "hand" && this.sheets.length)) return;
    this.targetLine.style.display = "none";
    this.toolPointer = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
    this.zoomPivot = undefined;
    this.world.renderer.domElement.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size > 2) return;
    if (this.pointers.size === 2) {
      this.stopFeedback();
      this.cancelPreview();
      this.releaseSheet();
      this.store.setDraft(null);
      const [a, b] = [...this.pointers.values()];
      this.focusZoom((a.x + b.x) / 2, (a.y + b.y) / 2);
      this.gesture = {
        kind: "pinch",
        sx: 0,
        sy: 0,
        lx: 0,
        ly: 0,
        hit: null,
        pinch: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        zoom: this.zoomTarget,
      };
      return;
    }
    const hit = this.openTarget ? this.hit(e.clientX, e.clientY) : null;
    this.previewCorner(hit);
    this.gesture = { kind: "maybe", sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, hit };

    this.gesture.touch = e.pointerType === "touch";

    // поймать летящую страницу
    const flying = this.sheets.length
      ? this.raycaster.intersectObjects(this.sheets.flatMap((s) => [s.front, s.back]), false)[0]
      : undefined;
    const caught = flying && this.sheets.find((s) => s.front === flying.object || s.back === flying.object);
    if (caught && caught.leaves === 1 && this.sheets.length === 1) {
      caught.mode = "drag";
      caught.vel = 0;
      this.gesture.kind = "turn";
      this.gesture.sheet = caught;
      this.gesture.drag = { origin: this.planeX(e.clientX, e.clientY), start: caught.t, reach: 0.95 };
      return;
    }

    if (!this.inBook(hit)) return;
    if (this.tool !== "hand" && this.tool !== "note") {
      this.feedback = beginStroke(this.tool);
      if (this.settings.haptics && this.gesture.touch) navigator.vibrate?.(8);
    }
    if (this.tool === "pen" || this.tool === "pencil") {
      this.gesture.kind = "draw";
      this.gesture.points = [[hit.x, hit.y]];
    } else if (this.tool === "eraser") {
      this.gesture.kind = "erase";
      this.gesture.erased = new Set();
      if (!this.gesture.touch) this.erase(hit);
    } else if (this.tool === "highlight" || this.tool === "underline") {
      if (!this.startSelect(hit)) {
        this.gesture.kind = "draw";
        this.gesture.points = [[hit.x, hit.y]];
      }
    }
  };

  private move = (e: PointerEvent) => {
    if (this.gesture || this.tool === "highlight" || lightEffects(this.settings).follow || this.notebook?.busy)
      this.invalidate();
    if(this.objects?.fan) return this.objects.fan.pointer(e);
    if (this.world.morning?.busy || (this.tool==="hand" && !this.pointers.size && !this.cards?.busy &&
        !this.notebook?.busy && !this.objects?.dragging && this.world.morning?.group.visible)) {
      if (this.world.morning?.move(e)) { this.cancelPreview();return; }
    }
    if (this.cards && !this.pointers.size && !this.notebook?.busy && !this.objects?.dragging &&
        (this.cards.busy || (this.overview && this.tool!=="note")) && this.cards.move(e)) {
      this.toolPointer=undefined;
      this.targetLine.style.display="none";
      return;
    }
    this.toolPointer = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
    this.ray(e.clientX, e.clientY);
    if (this.objects?.move(e,this.raycaster)) return;
    if (e.pointerType !== "touch") {
      const ray = this.raycaster.ray;
      ray.at((0.08 - ray.origin.z) / ray.direction.z, this.pointer);
      const wide = this.overview && this.notebook?.visible;
      this.pointer.x = clamp(this.pointer.x - this.active.position.x, wide ? -20 : -1, wide ? 20 : 1);
      this.pointer.y = clamp(this.pointer.y - this.active.position.y, wide ? -20 : -this.model.PH / 2, wide ? 20 : this.model.PH / 2);
    }
    if (this.overview && !this.pointers.size && this.notebook?.move(e,this.tool)) {
      this.toolPointer = undefined;
      return;
    }
    if (this.objects?.session.detail) return;
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesture;
    if (!g) {
      if (this.tool === "hand" && e.pointerType === "mouse") this.hover(e.clientX, e.clientY);
      else if ((this.tool === "highlight" || this.tool === "underline") && e.pointerType !== "touch")
        this.hint(e.clientX, e.clientY);
      return;
    }
    if (g.kind === "pinch") {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      if (this.zoomPivot) this.zoomPivot.ndc.copy(this.ray((a.x + b.x) / 2, (a.y + b.y) / 2));
      this.zoomTarget = clamp((g.zoom! * Math.hypot(a.x - b.x, a.y - b.y)) / g.pinch!, 1, 4);
      if (this.zoomTarget === 1) this.panTarget.set(0, 0);
      return;
    }
    const travel = Math.hypot(e.clientX - g.lx, e.clientY - g.ly);
    if (travel > 0) this.feedback?.move(travel, e.pressure || 0.5);
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;

    if (g.kind === "maybe" && this.tool !== "hand") {
      if (Math.hypot(dx, dy) > 7) g.moved = true;
      return;
    }
    if (g.kind === "maybe" && Math.hypot(dx, dy) > 7) {
      g.moved = true;
      const h = g.hit;
      // Keep the gesture tied to the original surface, even after crossing its edge.
      if (!h) {
        if (!this.overview && this.zoomTarget <= 1.05) return;
        g.kind = "pan";
      } else if (Math.abs(dx) > Math.abs(dy) * 0.6) {
        const dir = dx < 0 ? 1 : -1;
        if (this.settings.reducedMotion) {
          if (Math.abs(dx) < 32) return;
          this.turn(dir);
          this.gesture = null;
          return;
        }
        if (this.single && ((dir > 0 && !this.focusRight) || (dir < 0 && this.focusRight && this.spread > 0))) {
          this.turn(dir);
          this.gesture = null;
          return;
        }
        if (this.sheets.length) this.finishAll();
        const sheet = this.beginTurn(dir);
        if (sheet) {
          sheet.mode = "drag";
          if (!sheet.cornerLift) sheet.grip = 1 - h.y * 2;
          g.kind = "turn";
          g.sheet = sheet;
          const origin = this.planeX(g.sx, g.sy);
          g.drag = { origin, start: sheet.t, reach: this.edgeness(h) * 0.95 };
        }
      }
    }

    if (g.kind === "turn" && g.sheet && g.drag) {
      const sheet = g.sheet;
      const distance = (g.drag.origin - this.planeX(e.clientX, e.clientY)) * this.zoom;
      const t = dragTurn(g.drag.start, distance, g.drag.reach);
      const now = performance.now();
      const dt = clamp((now - sheet.lastMove) / 1000, 0.008, 0.08);
      const prev = sheet.t;
      // Компенсируем опережение угла, за который держат лист.
      const lead = sheet.dir * sheet.grip ** 2 * 0.067 * (Math.sin(t * Math.PI) - Math.sin(g.drag.start * Math.PI));
      sheet.t = clamp(t - lead, 0, 1);
      sheet.vel = THREE.MathUtils.lerp(sheet.vel, clamp((sheet.t - prev) / dt, -3, 3), 0.5);
      sheet.twist = clamp(-dy / this.host.clientHeight, -0.13, 0.13);
      sheet.lastMove = now;
    } else if (g.kind === "pan") {
      const scale = this.overview
        ? 2 * this.world.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.world.camera.fov / 2)) / this.host.clientHeight
        : (2.3 / this.host.clientWidth) * (this.single ? 0.5 : 1) / this.zoom;
      let x = this.panTarget.x - (e.clientX - g.lx) * scale;
      let y = this.panTarget.y + (e.clientY - g.ly) * scale;
      if (this.overview && this.world.desk.morning) {
        const plane=new THREE.Plane(new THREE.Vector3(0,0,1),.04);
        const at=(u:number,v:number)=>{
          this.ray(u,v);
          return this.raycaster.ray.intersectPlane(plane,new THREE.Vector3());
        };
        const before=at(g.lx,g.ly), after=at(e.clientX,e.clientY);
        if (before && after) {
          x=this.panTarget.x+before.x-after.x;
          y=this.panTarget.y+before.y-after.y;
        }
      }
      const view=this.overview ? this.constrainView({x:bound(x),y:bound(y),zoom:this.zoomTarget}) : null;
      this.panTarget.x = view ? view.x : clamp(x,-1,1);
      this.panTarget.y = view ? view.y : clamp(y,-this.model.PH/2,this.model.PH/2);
    } else {
      const h = this.hit(e.clientX, e.clientY);
      if (h && g.hit && h.page === g.hit.page) {
        if (g.kind === "select") {
          g.lx = e.clientX;
          g.ly = e.clientY;
          this.updateSelect(h);
          return;
        }
        if (g.kind === "draw" && g.points) {
          const last = g.points[g.points.length - 1];
          if (Math.hypot(h.x - last[0], (h.y - last[1]) * this.model.PH) > 0.00065 && g.points.length < 6000) {
            g.points.push([+h.x.toFixed(5), +h.y.toFixed(5)]);
            this.store.setDraft({ id: "draft", createdAt: "", ...this.draftStroke(h.page, g.points) });
          }
        }
        if (g.kind === "erase") this.erase(h);
      }
    }
    g.lx = e.clientX;
    g.ly = e.clientY;
  };

  /** 0 — у корешка, 1 — у внешнего края. */
  private edgeness(h: Hit) {
    return h.page === this.shownLeft ? 1 - h.x : h.x;
  }

  private hover(x: number, y: number) {
    const h = this.hit(x, y);
    const object=this.overview && this.objects?.hit(this.raycaster);
    if (object) {
      this.cancelPreview();
      this.world.renderer.domElement.style.cursor = this.world.desk.morning &&
        object.id!==this.objects?.session.initial.book?.id ? "pointer" : "grab";
      return;
    }
    this.previewCorner(h);
    let cursor = "default";
    if (h && this.noteAt(h)) cursor = "pointer";
    else if (h) cursor = "grab";
    else if (this.overview || this.zoomTarget > 1.05) cursor = "move";
    this.world.renderer.domElement.style.cursor = cursor;
  }

  private releaseSheet() {
    const sh = this.gesture?.sheet;
    if (!sh || !this.sheets.includes(sh)) return;
    if (performance.now() - sh.lastMove > 160) sh.vel = 0;
    const forward = sh.t + sh.vel * 0.115 > 0.5;
    sh.to = forward ? 1 : 0;
    sh.mode = "spring";
    sh.vel = clamp(sh.vel, -4, 4);
    if (this.single) this.focusRight = !forward;
    if (sh.to !== sh.from) this.reportSpread();
  }

  private up = (e: PointerEvent) => {
    this.invalidate();
    if(this.objects?.fan) return this.objects.fan.pointer(e);
    if (this.world.morning?.up(e)) return;
    if (this.cards?.up(e)) return;
    if (this.notebook?.up(e)) return;
    if (this.objects?.end(e)) return;
    if (e.pointerType === "touch" || e.type === "pointercancel") this.toolPointer = undefined;
    if (!this.pointers.has(e.pointerId)) return;
    if ((this.marking() || this.gesture?.kind === "turn") && e.type === "pointerup" && this.gesture &&
        (this.gesture.lx !== e.clientX || this.gesture.ly !== e.clientY)) this.move(e);
    this.stopFeedback();
    this.pointers.delete(e.pointerId);
    this.leaveCorner();
    const g = this.gesture;
    if (!g) return;
    this.gesture = g.kind === "pinch" && this.pointers.size ? g : null;
    if (g.kind === "pan" && this.overview) {
      if (e.type === "pointercancel") this.frameDesk(this.overview);
      else this.saveDeskCamera();
    }
    if (g.kind === "turn") {
      this.gesture = g;
      this.releaseSheet();
      this.gesture = null;
    } else if (g.kind === "select") {
      this.store.setDraft(null);
      if (e.type !== "pointerup" || !g.hit || !g.words || g.anchor === undefined || g.end === undefined) return;
      if (this.tool !== "highlight" && this.tool !== "underline") return;
      this.events.onCreate({
        page: g.hit.page,
        type: this.tool,
        color: this.color,
        data: selectionData(g.words, g.anchor, g.end),
      });
    } else if (g.kind === "draw" && g.points && g.hit) {
      this.store.setDraft(null);
      if (e.type !== "pointerup") return;
      if (this.tool === "underline" && Math.abs(g.points.at(-1)![0] - g.points[0][0]) < 0.001) return;
      if (g.points.length > 1 || this.tool === "pen" || this.tool === "pencil")
        this.events.onCreate(this.draftStroke(g.hit.page, g.points));
    } else if (g.kind === "erase" && g.touch && g.hit && !g.erased?.size && e.type === "pointerup") {
      this.erase(g.hit);
    } else if (g.kind === "maybe" && !g.moved && e.type === "pointerup") this.click(e, g.hit);
  };

  private click(e: PointerEvent, h: Hit | null) {
    if (h) {
      const note = this.noteAt(h);
      if (note) {
        this.events.onNoteOpen(note, e.clientX, e.clientY);
        return;
      }
      if (this.tool === "note" && this.inBook(h)) {
        toolTouch("note");
        if (this.settings.haptics && e.pointerType === "touch") navigator.vibrate?.(8);
        this.events.onNotePlace(h.page, h.x, h.y, e.clientX, e.clientY);
        return;
      }
      const link = this.tool === "hand" && this.store.internalLink(h.page, h.x, h.y);
      if (link) {
        const spread = this.spread;
        void link.then(target => {
          if (target && this.spread === spread) this.events.onJump(target);
        });
        return;
      }
      if (this.tool === "hand" && this.edgeness(h) >= 1 - TURN_EDGE) {
        this.turn(h.page === this.shownLeft ? -1 : 1);
        return;
      }
    }
    if (this.tool !== "hand") return;
    if (this.overview) {
      if (h) this.events.onRead?.();
      return;
    }
    const now = performance.now();
    const last = this.lastTap;
    this.lastTap = h ? { time: now, page: h.page, x: e.clientX, y: e.clientY } : undefined;
    if (last && this.inBook(h) && last.page === h.page && now - last.time < 320 &&
        Math.hypot(last.x - e.clientX, last.y - e.clientY) < 32) {
      this.lastTap = undefined;
      this.events.onTapCenter(); // Undo the first tap’s toolbar toggle.
      if (!this.resetFocus()) this.smartZoom(h);
      return;
    }
    this.events.onTapCenter();
  }

  private minDeskZoom() {
    return this.world.desk.morning && this.objects ? this.objects.session.morningArea().all.zoom : .06;
  }

  private wheel = (e: WheelEvent) => {
    this.invalidate();
    if(this.objects?.fan) return this.objects.fan.wheel(e);
    if (this.cards?.busy || this.world.morning?.busy) { e.preventDefault();return; }
    if (this.objects?.session.detail || this.notebook?.busy || this.notebook?.hit(e)) { e.preventDefault(); return; }
    e.preventDefault();
    if (this.marking() || (this.open < 0.95 && !this.objects?.session.initial.book?.closed)) return;
    if (this.overview) {
      if (this.gesture || this.turning || this.objects?.dragging || this.objects?.session.blocked || this.tool !== "hand" ||
        this.hit(e.clientX,e.clientY) || this.objects?.hit(this.raycaster)) return;
      const p = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
      const ratio = Math.exp(-e.deltaY * .0015);
      const next = clamp(this.zoomTarget*ratio,this.minDeskZoom(),1);
      if (p && Math.abs(e.deltaX)<1) {
        const factor = 1-this.zoomTarget/next;
        const centerX=this.panTarget.x;
        this.panTarget.set(bound(this.panTarget.x+(p.x-centerX)*factor),
          bound(this.panTarget.y+(p.y-this.panTarget.y)*factor));
      } else if (e.deltaX) {
        this.panTarget.x = bound(this.panTarget.x+e.deltaX*.002/this.zoom);
        this.panTarget.y = bound(this.panTarget.y-e.deltaY*.002/this.zoom);
        this.saveDeskCamera();
        return;
      }
      this.zoomBy(ratio);
      return;
    }
    this.leaveCorner();
    this.zoomPivot = undefined;
    if (this.zoomTarget > 1.05 && !e.ctrlKey && !e.metaKey) {
      const k = 0.0012 / this.zoom;
      this.panTarget.x = clamp(this.panTarget.x + e.deltaX * k, -1, 1);
      this.panTarget.y = clamp(this.panTarget.y - e.deltaY * k, -this.model.PH / 2, this.model.PH / 2);
      return;
    }
    this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.0015)));
    if (this.zoomTarget > 1) this.focusZoom(e.clientX, e.clientY);
  };
}
