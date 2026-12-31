import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { giltCover, jacket } from "@/lib/client/binding";
import { frontCover, makeCanvas } from "@/lib/client/textures";
import { coverMaterial } from "./bookMaterials";
import type { BookMeta } from "@/lib/types";

type Volume = {
  group: THREE.Group;
  art: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  lift: number;
};

function texture(canvas: HTMLCanvasElement) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// The room plane and the DOM hit targets share a projection at z=0.
// Camera movement changes the perspective of the book blocks independently.
export class BookcaseScene {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera();
  private volumes = new Map<string, Volume>();
  private box = new RoundedBoxGeometry(1, 1, 1, 2, .024);
  private plane = new THREE.PlaneGeometry();
  private room = new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial());
  private paper = new THREE.MeshStandardMaterial({ color: "#d3b98e" });
  private shade = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  private light = new THREE.DirectionalLight();
  private ambient = new THREE.HemisphereLight("#ffe6ca", "#c6946b", 1.6);
  private changes: MutationObserver;
  private observer: ResizeObserver;
  private motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private frame = 0;
  private disposed = false;
  private lit = true;
  private last = 0;
  private scale = 1;
  private shift = 0;
  private flight = { start: 0, scale: 1, shift: 0, toScale: 1, toShift: 0 };

  constructor(private renderer: THREE.WebGLRenderer, private host: HTMLElement, private books: Map<string, BookMeta>) {
    const url = (process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/study.webp";
    const image = new THREE.TextureLoader().load(url, this.wake);
    image.colorSpace = THREE.SRGBColorSpace;
    this.room.material.map = image;
    const shadow = makeCanvas(256, 256);
    const ctx = shadow.getContext("2d")!;
    ctx.filter = "blur(14px)";
    ctx.fillStyle = "#0c0401df";
    ctx.fillRect(30, 30, 196, 196);
    this.shade.map = texture(shadow);
    this.light.position.set(-.5, .68, 1);
    this.scene.add(this.room, this.light, this.ambient);
    this.observer = new ResizeObserver(this.wake);
    this.observer.observe(host);
    this.changes = new MutationObserver(this.wake);
    this.changes.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-current", "data-focus"] });
    this.wake();
  }

  setLamp(on: boolean) {
    this.lit = on;
    this.wake();
  }

  private build(book: BookMeta) {
    const cover = giltCover(book.title, book.author, book.color) ?? frontCover(book.title, book.author, book.color);
    const art = coverMaterial(texture(cover));
    const cloth = new THREE.MeshStandardMaterial({ color: book.color });
    const group = new THREE.Group();
    const board = new THREE.Mesh(this.box, cloth);
    board.scale.set(1, 1, .18);
    const pages = new THREE.Mesh(this.box, this.paper);
    pages.scale.set(.97, .966, .135);
    pages.position.x = .021;
    const face = new THREE.Mesh(this.plane, art);
    face.position.z = .092;
    const shadow = new THREE.Mesh(this.plane, this.shade);
    shadow.scale.set(1.38, 1.27, 1);
    shadow.position.set(.045, -.02, -.1);
    group.add(shadow, board, pages, face);
    this.scene.add(group);
    const volume = { group, art, cloth, lift: 0 };
    this.volumes.set(book.id, volume);
    if (book.coverJpeg?.startsWith("data:image/")) {
      const img = new Image();
      img.src = book.coverJpeg;
      void img.decode().then(() => {
        if (this.disposed || this.volumes.get(book.id) !== volume) return;
        const canvas = makeCanvas(img.width, img.height);
        canvas.getContext("2d")!.drawImage(img, 0, 0);
        art.map?.dispose();
        art.map = art.bumpMap = texture(jacket(canvas, book.color));
        this.wake();
      }).catch(() => { /* Keep the gilt binding if the thumbnail is damaged. */ });
    }
    return volume;
  }

  private release(v: Volume) {
    this.scene.remove(v.group);
    v.art.map?.dispose();
    v.art.dispose();
    v.cloth.dispose();
  }

  wake = () => {
    if (!this.disposed && !this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number) => {
    this.frame = 0;
    const frame = this.host.firstElementChild as HTMLElement;
    const area = this.host.getBoundingClientRect();
    const { width, height } = this.renderer.domElement.getBoundingClientRect();
    if (!area.height || !frame || !width) return;
    const w = frame.offsetWidth, h = frame.offsetHeight;
    const focus = Number(this.host.dataset.focus);
    const bay = frame.children[focus] as HTMLElement | undefined;
    const books = bay?.querySelector<HTMLElement>(".case-volumes");
    const zoom = books ? Math.min(2.38, .84 * area.width / books.offsetWidth) : 1;
    const offset = bay ? (.5 - (bay.offsetTop + bay.offsetHeight * .5) / h) * zoom - .11 : 0;
    // An interrupted approach starts from the current eye position.
    if (this.flight.toScale !== zoom || this.flight.toShift !== offset) {
      this.flight = { start: now, scale: this.scale, shift: this.shift, toScale: zoom, toShift: offset };
    }
    const flight = this.flight;
    const t = this.motion.matches ? 1 : THREE.MathUtils.smootherstep(now - flight.start, 0, 580);
    this.scale = THREE.MathUtils.lerp(flight.scale, zoom, t);
    this.shift = THREE.MathUtils.lerp(flight.shift, offset, t);
    const speed = this.motion.matches ? 1 : 1 - Math.exp(-Math.min(45, now - this.last) * .016);
    this.last = now;
    let moving = t < 1;

    const distance = Math.max(950, width, height);
    const y = height / 2 - area.top - area.height / 2 - this.shift * h;
    frame.style.setProperty("--plaque-scale", String(1 / this.scale));
    frame.style.transform = 'translateY(' + this.shift * h + 'px) scale(' + this.scale + ')';
    this.camera.position.set(0, -y / this.scale, distance / this.scale);
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * distance)));
    this.camera.aspect = width / height;
    this.camera.near = distance * .1;
    this.camera.far = distance * 1.25;
    this.camera.updateProjectionMatrix();
    this.room.scale.set(w, h, 1);
    this.room.material.color.set(this.lit ? "#ffffff" : "#759ad8");
    this.light.color.set(this.lit ? "#ffe5b6" : "#adc6ff");
    this.light.intensity = this.lit ? 2.5 : 1.35;
    this.ambient.color.set(this.lit ? "#fff2df" : "#9cb7f3");
    this.ambient.groundColor.set(this.lit ? "#dfb595" : "#5a6b91");

    const live = new Set<string>();
    for (const el of frame.querySelectorAll<HTMLElement>("[data-volume]")) {
      const book = this.books.get(el.dataset.volume!);
      if (!book) continue;
      live.add(book.id);
      const v = this.volumes.get(book.id) ?? this.build(book);
      const r = el.getBoundingClientRect();
      const bh = r.height / this.scale;
      const bw = r.width / this.scale;
      const x = (r.left + r.width / 2 - width / 2) / this.scale;
      const bottom = (area.top + area.height / 2 + this.shift * h - r.bottom) / this.scale;
      const target = Number(el.dataset.current === "true");

      v.lift = Math.abs(v.lift - target) < .001 ? target : THREE.MathUtils.lerp(v.lift, target, speed);
      if (v.lift !== target) moving = true;
      v.group.scale.set(bw, bh, bh);
      v.group.position.set(x, bottom + bh * (.52 + .04 * v.lift), bh * (.114 + .16 * v.lift));
      v.group.rotation.y = -.14 + .125 * v.lift;
      v.group.rotation.x = -.025;
      v.art.emissive.setRGB(.016 * v.lift, .009 * v.lift, .004 * v.lift);
    }
    for (const [id, v] of this.volumes) {
      if (live.has(id)) continue;
      this.release(v);
      this.volumes.delete(id);
    }
    this.renderer.render(this.scene, this.camera);
    if (moving) this.wake();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.changes.disconnect();
    this.volumes.forEach(v => this.release(v));
    this.room.material.map?.dispose();
    this.shade.map?.dispose();
    this.plane.dispose();
    this.box.dispose();
    for (const m of [this.room.material, this.shade, this.paper]) m.dispose();
  }
}
