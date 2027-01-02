"use client";

import * as THREE from "three";
import { BookcaseScene } from "./BookcaseScene";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { contactShadow, coverMaterial, headbands } from "./bookMaterials";
import { backCover, giltCover, jacket, librarySpine } from "@/lib/client/binding";
import type { BookMeta } from "@/lib/types";
import { cloth, frontCover, hashString, makeCanvas, marbledPaper, pageEdges } from "@/lib/client/textures";

type Binding = Pick<BookMeta, "id" | "title" | "author" | "color" | "pageCount" | "coverJpeg">;
const sample: Binding = { id: "", title: "Bookworm", author: "", color: "#213e29", pageCount: 356 };

interface ShelfBook {
  hinge: THREE.Group;
  face: number;
  peek: number;
  from: { x: number; face: number };
  art: THREE.MeshStandardMaterial;
  back: THREE.MeshStandardMaterial;
  color: string;
  original?: HTMLCanvasElement;
  shade: ReturnType<typeof contactShadow>;
  id: string;
  key: string;
  group: THREE.Group;
  shadow: ReturnType<typeof contactShadow>;
  w: number;
  h: number;
  th: number;
  x: number;
}

const tex = (c: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

export class ShelfScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  private books: ShelfBook[] = [];
  private bookcase?: BookcaseScene;
  private index = 0;
  private editions: Binding[] = [];
  private center = 0;
  private hover = -1;
  private pointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private disposed = false;
  private raf = 0;
  private last = performance.now();
  private motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private gaze = new THREE.Vector2();
  private inspecting = false;
  private focus = 0;
  private rotation = new THREE.Vector2();
  private targetRotation = new THREE.Vector2();
  private pull = 0;
  private travel = 1;
  private exposure = 1;
  private readonly key = new THREE.DirectionalLight();
  private readonly rim = new THREE.DirectionalLight();
  private readonly floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, .92),
    new THREE.ShadowMaterial({ transparent: true, depthWrite: false }),
  );
  private readonly endpaper = new THREE.MeshStandardMaterial({
    map: tex(marbledPaper(336, 480, 24)), roughness: .78
  });
  private observer: ResizeObserver;
  private readonly edges = [true, false].map(vertical => new THREE.MeshStandardMaterial({
    map: tex(pageEdges("#d9c59a", vertical)), roughness: .9,
  }));
  private drag: { x: number; y: number; dx: number; moved: boolean; start: THREE.Vector2; hit: number } | null = null;
  private opening = 0;
  private opened = false;
  private lamp = new THREE.SpotLight("#ffe1ac", 3.8, 0, 0.89, 0.91, 0);
  private ambient = new THREE.AmbientLight("#cfd6ff", 1.15);
  private lampOn = true;
  private wheelAt = 0;

  constructor(
    private host: HTMLElement,
    private onSelect: (id: string) => void,
    private onOpen: (id: string, canvas: HTMLCanvasElement, lit: boolean) => void,
    private onSample: () => void,
    private onOpening: (id: string) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio, 1.25), 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = this.renderer.domElement;
    el.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y";
    host.appendChild(el);

    this.key.position.set(3, 1.7, 2);
    this.rim.position.set(-1.6, 2.7, -1);
    this.lamp.position.set(-2.5, 1.9, 2.05);
    this.lamp.target.position.set(0, 0.6, 0);
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(1024, 1024);
    this.lamp.shadow.camera.near = .5;
    this.lamp.shadow.camera.far = 9;
    this.lamp.shadow.normalBias = .011;
    this.lamp.shadow.bias = -.0003;
    this.lamp.shadow.radius = 3;
    // Only the shadow is rendered over the photographed shelf.
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.z = .24;
    this.floor.receiveShadow = true;
    this.floor.material.onBeforeCompile = shader => {
      // Feather the projected shadow before the wood meets the rear panel.
      const varying = "varying float shelfDepth;\n";
      shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n shelfDepth = uv.y;");
      shader.fragmentShader = varying + shader.fragmentShader.replace("#include <tonemapping_fragment>",
        "gl_FragColor.a *= 1.0 - smoothstep(.32, 1.0, shelfDepth);\n #include <tonemapping_fragment>");
    };
    this.scene.add(this.ambient, this.key, this.rim, this.lamp, this.lamp.target, this.floor);

    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointerleave", this.leave);
    el.addEventListener("pointercancel", this.leave);
    el.addEventListener("webglcontextrestored", this.restore);
    this.motion.addEventListener("change", this.wake);
    el.addEventListener("wheel", this.wheel, { passive: true });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
  }

  private build(b: Binding): ShelfBook {
    const seed = hashString(b.title);
    const h = 1.35 + (seed % 11) * 0.019;
    const w = h * 0.7;
    const th = THREE.MathUtils.clamp(0.123 + b.pageCount * 0.00048, 0.13, 0.315);
    const group = new THREE.Group();

    const clothCanvas = makeCanvas(256, 362);
    cloth(clothCanvas.getContext("2d")!, 256, 362, b.color, seed);
    const mat = (map: THREE.Texture, roughness = 0.82) => new THREE.MeshStandardMaterial({ map, roughness });
    const plain = mat(tex(clothCanvas));
    const art = coverMaterial(tex(giltCover(b.title, b.author, b.color) ?? frontCover(b.title, b.author, b.color)));
    const spine = coverMaterial(tex(librarySpine(b.title, b.author, b.color, Math.round((th / h) * 1088), 1088)));
    spine.roughness = .84;
    spine.bumpScale = .68;
    art.bumpScale = .54;
    art.roughness = .79;
    const [sides, tops] = this.edges;

    const box = (sx: number, sy: number, sz: number, m: THREE.Material | THREE.Material[], x = 0, z = 0) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(sx, sy, sz, 2, sx < 0.03 ? 0.012 : 0.005), m);
      mesh.position.set(x, 0, z);
      mesh.userData.id = b.id;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const hinge = new THREE.Group();
    hinge.position.set(-w / 2 + .018, 0, th / 2 - .011);
    group.add(hinge);
    const board = box(w, h, .022, [plain, plain, plain, plain, art, this.endpaper]);
    hinge.add(board);
    board.position.x = -hinge.position.x;
    const back = plain.clone();
    box(w, h, 0.022, [plain, plain, plain, plain, plain, back], 0, -th / 2 + 0.011);
    box(w - 0.04, h - 0.045, th - 0.044, [sides, plain, tops, tops, this.endpaper, plain], -0.008);
    // Bow the spine across the book block and raise the binding cords underneath the cloth.
    box(0.026, h, th, plain, -w / 2 + 0.012);
    const skin = new THREE.PlaneGeometry(th, h, 16, 128);
    const pos = skin.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = 2 * pos.getX(i) / th, v = pos.getY(i) / h + .5;
      const cord = Math.exp(-Math.pow((Math.abs(v - .5) - .423) * 100, 2));
      pos.setZ(i, (1 - x * x) * (th * .17 + cord * .009));
    }
    skin.computeVertexNormals();
    const binding = new THREE.Mesh(skin, spine);
    binding.rotation.y = -Math.PI / 2;
    binding.position.x = -w / 2 - .002;
    binding.userData.id = b.id;
    binding.castShadow = binding.receiveShadow = true;
    group.add(binding);

    const shadow = contactShadow(w * 1.03, 0.59);
    shadow.material.opacity = 0.72;
    shadow.rotation.x = -Math.PI / 2;
    const shade = contactShadow(w, h);
    const soft = shade.material.map!.image as HTMLCanvasElement;
    const ctx = soft.getContext("2d")!;
    ctx.clearRect(0, 0, 512, 512);
    ctx.filter = "blur(43px)";
    ctx.fillStyle = "#000";
    ctx.fillRect(98, 95, 316, 322);
    shade.material.opacity = .64;
    this.scene.add(group, shadow, shade);
    return { art, back, color: b.color, shade, id: b.id, key: `${b.id}|${b.title}|${b.author}|${b.color}|${!!b.coverJpeg}`, group, shadow, w, h, th, hinge, x: NaN, face: 0, peek: 0, from: { x: NaN, face: 0 } };
  }

  private destroy(b: ShelfBook) {
    this.scene.remove(b.group, b.shadow, b.shade);
    b.shade.geometry.dispose();
    b.shade.material.map?.dispose();
    b.shade.material.dispose();
    b.shadow.geometry.dispose();
    b.shadow.material.map?.dispose();
    b.shadow.material.dispose();
    const disposed = new Set<THREE.Material>([...this.edges, this.endpaper]);
    b.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat().filter(Boolean)) {
        if (disposed.has(mat)) continue;
        disposed.add(mat);
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
  }

  setCover(id: string, image: HTMLCanvasElement) {
    const book = this.books.find(b => b.id === id);
    if (this.disposed || !book || book.original === image) return;
    book.original = image;
    book.art.map?.dispose();
    book.art.map = book.art.bumpMap = tex(jacket(image, book.color));
    book.art.bumpScale = 0.035;
    this.wake();
  }

  setBooks(list: BookMeta[], selected: string | null, empty: boolean) {
    if (this.opening) return;
    const previous = this.books[this.index];
    const old = new Map(this.books.map((b) => [b.key, b]));
    this.editions = empty ? [sample] : list;
    this.center = Math.max(0, this.editions.findIndex(b => b.id === selected));
    // Bound texture memory even for large libraries. The offscreen shelf is virtual.
    const from = Math.max(0, this.center - 14);
    this.books = this.editions.slice(from, this.center + 15).map((meta) => {
      const key = `${meta.id}|${meta.title}|${meta.author}|${meta.color}|${!!meta.coverJpeg}`;
      const found = old.get(key);
      if (found) {
        old.delete(key);
        return found;
      }
      return this.build(meta);
    });
    old.forEach((b) => this.destroy(b));
    if (!this.books.length) this.renderer.clear();
    this.index = this.center - from;
    if (previous?.id !== this.books[this.index]?.id || this.books.some(b => !Number.isFinite(b.x))) {
      for (const b of this.books) b.from = { x: b.x, face: b.face };
      this.travel = previous && this.books.includes(previous) ? 0 : 1;
    }
    if (this.inspecting) this.prepareBinding();
    this.clearHover();
    this.wake();
  }

  setLamp(on: boolean) {
    this.lampOn = on;
    this.bookcase?.setLamp(on);
    this.wake();
  }

  showBookcase(host: HTMLElement, books: BookMeta[]) {
    this.leave();
    this.bookcase = new BookcaseScene(this.renderer, host, new Map(books.map(b => [b.id, b])));
    this.bookcase.setLamp(this.lampOn);
    return () => {
      this.bookcase?.dispose();
      this.bookcase = undefined;
      this.wake();
    };
  }

  private prepareBinding() {
    // Only allocate the detailed reverse once a reader inspects this volume.
    const b = this.books[this.index];
    if (!b || b.back.bumpMap) return;
    b.back.map = b.back.bumpMap = tex(backCover(b.color));
    b.back.bumpScale = .18;
    b.back.needsUpdate = true;
    const bands = headbands(b.h - .045);
    bands.rotation.y = -Math.PI / 2;
    bands.scale.x = (b.th - .046) / .192;
    bands.position.x = -b.w / 2 + .04;
    bands.children.forEach(mesh => { mesh.userData.id = b.id; });
    b.group.add(bands);
  }

  setInspecting(enabled: boolean) {
    if (this.inspecting === enabled) return;
    this.inspecting = enabled;
    this.leave();
    const el = this.renderer.domElement;
    el.style.touchAction = enabled ? "none" : "pan-y";
    if (enabled) {
      this.prepareBinding();
      this.rotation.set(.18, 0);
      this.targetRotation.set(.48, .13);
    } else {
      // Take the shortest path home even after several complete revolutions.
      this.rotation.x = Math.atan2(Math.sin(this.rotation.x), Math.cos(this.rotation.x));
      this.targetRotation.set(.18, 0);
    }
  }

  rotate(dx: number, dy = 0) {
    if (!this.inspecting) return;
    this.targetRotation.x += dx;
    this.targetRotation.y = THREE.MathUtils.clamp(this.targetRotation.y + dy, -1.3, 1.3);
    this.wake();
  }

  resetRotation() {
    this.rotation.x = Math.atan2(Math.sin(this.rotation.x), Math.cos(this.rotation.x));
    this.targetRotation.set(0, 0);
    this.wake();
  }

  openSelected(expectedId?: string) {
    const b = this.books[this.index];
    // The shelf controls can be ready one frame before their WebGL bindings.
    if (!b || (expectedId !== undefined && expectedId !== b.id)) return false;
    if (this.inspecting) return false;
    if (!b.id) this.onSample();
    else if (!this.opening) {
      this.opening = .001;
      this.onOpening(b.id);
      this.wake();
    }
    return true;
  }

  private step(d: number) {
    if (!this.books.length || this.opening) return;
    const next = THREE.MathUtils.clamp(this.center + d, 0, this.editions.length - 1);
    if (next !== this.center) this.onSelect(this.editions[next].id);
  }

  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const [hit] = this.raycaster.intersectObjects(
      this.books.filter(b => b.group.visible).map(b => b.group),
      true,
    );
    return hit ? this.books.findIndex((b) => b.id === hit.object.userData.id) : -1;
  }

  private down = (e: PointerEvent) => {
    if (this.opening || !e.isPrimary || e.button !== 0) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, y: e.clientY, dx: 0, moved: false, start: this.targetRotation.clone(), hit: this.pick(e) };
    if (this.inspecting) this.renderer.domElement.style.cursor = "grabbing";
  };

  private move = (e: PointerEvent) => {
    if (this.opening || !e.isPrimary) return;
    const d = this.drag;
    if (d) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 6) d.moved = true;
      if (this.inspecting) {
        const unit = Math.PI / Math.max(160, Math.min(this.host.clientWidth * .76, this.host.clientHeight * .52));
        this.targetRotation.copy(d.start);
        this.rotate(dx * unit, dy * unit);
        return;
      }
      if (d.moved) {
        d.dx = dx;
        this.clearHover();
        this.renderer.domElement.style.cursor = "grabbing";
        this.wake();
        return;
      }
    }
    if (this.inspecting || e.pointerType === "touch") return;
    const hit = this.pick(e);
    if (hit !== this.hover) {
      this.hover = hit;
      const book = hit >= 0 && hit !== this.index ? this.editions[this.center + hit - this.index] : null;
      this.renderer.domElement.title = book ? [book.title, book.author].filter(Boolean).join(" · ") : "";
    }
    this.wake();
    this.renderer.domElement.style.cursor = this.hover >= 0 ? "pointer" : "default";
  };

  private up = (e: PointerEvent) => {
    if (this.opening || !e.isPrimary) return;
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    this.renderer.domElement.style.cursor = this.inspecting ? "grab" : "default";
    this.wake();
    if (this.inspecting) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.moved || Math.hypot(dx, dy) > 6) {
      if (Math.abs(dx) > Math.max(32, Math.abs(dy))) this.step(-Math.sign(dx));
      return;
    }
    const i = this.pick(e);
    if (i < 0 || i !== d.hit) return;
    if (i === this.index) this.openSelected();
    else this.onSelect(this.books[i].id);
  };

  private clearHover() {
    this.renderer.domElement.title = "";
    this.hover = -1;
  }

  private leave = () => {
    this.clearHover();
    this.pointer.set(0, 0);
    this.renderer.domElement.style.cursor = this.inspecting ? "grab" : "default";
    this.wake();
    this.drag = null;
  };

  private wheel = (e: WheelEvent) => {
    if (this.inspecting || e.ctrlKey || e.metaKey) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 8 || performance.now() - this.wheelAt < 220) return;
    this.wheelAt = performance.now();
    this.step(Math.sign(d));
  };

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    // Preserve the shelf projection but allow moving boards to extend past the old stage.
    this.camera.setViewOffset(w, h * .615, 0, -h * .20, w, h);
    this.bookcase?.wake();
    this.wake();
  }

  // Keep an idle shelf still, including on battery-powered tablets.
  private restore = () => {
    if (this.bookcase) this.bookcase.wake();
    else this.wake();
  };

  private wake = () => {
    if (!this.disposed && !this.raf) this.raf = requestAnimationFrame(this.loop);
  };

  private loop = (now: number) => {
    this.raf = 0;
    const sel = this.books[this.index];
    if (this.bookcase || !sel || this.host.classList.contains("invisible")) return;
    const { lerp, smoothstep } = THREE.MathUtils;
    const reduced = this.motion.matches;
    const dt = reduced ? 1 : Math.max(0, Math.min((now - this.last) / 1000, .085));
    this.last = now;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 12);
    this.travel = Math.min(1, this.travel + dt / .76);
    if (this.opening && this.travel >= .88) this.opening = Math.min(1, this.opening + dt / .85);
    const o = smoothstep(this.opening, .02, 1);
    if (reduced || this.inspecting) this.gaze.set(0, 0);
    else this.gaze.lerp(this.pointer, k);
    const light = Number(this.lampOn);
    this.exposure = lerp(this.exposure, light, k);
    if (Math.abs(this.exposure - light) < .002) this.exposure = light;
    const focusTarget = Number(this.inspecting);
    this.focus = THREE.MathUtils.clamp(this.focus + (this.inspecting ? 1 : -1) * dt / .48, 0, 1);
    const focus = smoothstep(this.focus, 0, 1);
    this.rotation.lerp(this.targetRotation, reduced ? 1 : 1 - Math.exp(-dt * (this.drag ? 28 : 12)));
    const pullTarget = reduced ? 0 : Math.tanh((this.drag?.dx ?? 0) / 95);
    this.pull = lerp(this.pull, pullTarget, k);
    let moving = this.travel < 1 || !!this.opening || this.exposure !== light ||
      this.focus !== focusTarget || Math.abs(this.pull - pullTarget) > .001 ||
      this.rotation.distanceToSquared(this.targetRotation) > .000001 ||
      (!reduced && !this.inspecting && this.gaze.distanceToSquared(this.pointer) > .000001);

    // The lamp, warm bounce off the walnut and cool window fill change together.
    const warm = this.exposure;
    this.floor.material.opacity = .46 * warm * (1 - focus) * (1 - o);
    this.floor.visible = this.floor.material.opacity > .001;
    this.lamp.intensity = 4.1 * warm;
    this.ambient.intensity = lerp(.91, 1.25, warm) + focus * .45;
    this.key.color.setRGB(lerp(.48, 1, warm), lerp(.68, .85, warm), lerp(1, .61, warm));
    this.key.intensity = lerp(1.75, .88, warm);
    this.rim.color.setRGB(lerp(.38, 1, warm), .54, lerp(1, .15, warm));
    this.rim.intensity = lerp(1.5, 2.6, warm);

    let left = -1.51 * .35 - .105, right = -left;
    const edge = this.camera.aspect * .75;
    const place = (i: number, slot: number) => {
      const b = this.books[i];
      const active = i === this.index;
      // Retime the two volumes independently, starting where an interrupted swipe left them.
      const t = active ? smoothstep(this.travel, .24, 1) : smoothstep(this.travel, 0, .69);
      b.face = lerp(b.from.face, Number(active), t);
      const slide = smoothstep(this.travel, .08, .86);
      b.x = Number.isFinite(b.from.x) ? lerp(b.from.x, slot, slide) : slot;
      const show = active || (focus < 1 && (b.face > 0 || Math.abs(b.x) + b.th / 2 < Math.max(1.45, edge)));
      b.group.visible = b.shadow.visible = b.shade.visible = show;
      if (!show) { b.peek = 0; return; }
      const target = Number(i === this.hover && !this.opening && !reduced && this.travel === 1 && !this.inspecting);
      b.peek = lerp(b.peek, target, k);
      if (Math.abs(target - b.peek) > .001) moving = true;
      const face = b.face;
      const open = active ? o : 0;
      const lift = Math.sin(Math.PI * face);
      const height = lerp(b.h, 1.51, face);
      const scale = height / b.h;
      const inspect = active ? focus : 0;
      const turn = (.21 + this.gaze.x * .25 + b.peek * .09 + this.pull * .42) * (1 - open);
      const yaw = lerp(Math.PI / 2, lerp(turn, this.rotation.x, inspect), smoothstep(face, .12, .91));
      const z = lerp(.20 - b.w / 2, .38, face) + lift * .62 + b.peek * lerp(.22, .12, face);
      const y = height / 2 + .002 + lift * .063 + b.peek * lerp(.018, .045, face);
      const x = b.x + this.pull * .18 + (active ? 0 : Math.sign(i - this.index) * (edge + 1) * focus);
      b.group.scale.set(scale, scale, 1);
      b.group.position.set(x, lerp(y + open * .064, .92, inspect), lerp(z + open * .84, .84, inspect));
      const pitch = -face * (.018 + this.gaze.y * .10) * (1 - open) - open * .12;
      b.group.rotation.set(lerp(pitch, this.rotation.y, inspect),
        yaw, lift * Math.sign(b.x) * .033);
      // Lift the closed book. The reader opens the cover once the desk is ready.
      b.hinge.rotation.y = active ? -b.peek * .085 * (1 - open) : 0;

      // Keep the contact patch on the wood while the book lifts away from it.
      b.shadow.position.set(x + .021, 0, z - .035 - lift * .32);
      b.shadow.rotation.set(-Math.PI / 2, 0, yaw);
      b.shadow.scale.set(scale * 1.025, (b.th + .044) / .59, 1);
      b.shadow.material.opacity = .98 * (1 - open) * (1 - focus) * (1 - lift * .76 - .28 * b.peek);
      b.shade.position.set(x + lerp(-.12, .24, warm), height * .45, -.70);
      b.shade.scale.set(lerp((b.th + .2) / b.w, 1.85, face), 1.37, 1);
      b.shade.material.opacity = lerp(.45, .77, face) * (1 - open) * (1 - focus);
    };
    place(this.index, 0);
    for (let i = this.index + 1; i < this.books.length; i++) {
      const b = this.books[i];
      place(i, right + b.th / 2);
      right += b.th + .006;
    }
    for (let i = this.index - 1; i >= 0; i--) {
      const b = this.books[i];
      place(i, left - b.th / 2);
      left -= b.th + .006;
    }

    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    // Align the book feet with the photographed shelf at 76.8% of the viewport.
    const d = Math.max(1.82, 1.49 / this.camera.aspect) / (2 * tan);
    const center = d * tan * .846;
    // Allow for the longer projected diagonal as the spine turns towards the viewer.
    const clearance = 1.46 + .26 * Math.sin(this.rotation.x) ** 2;
    const inspectD = Math.max(clearance, 1.4 / this.camera.aspect) / (2 * tan) + .16;
    this.camera.position.set(this.gaze.x * .16 * (1 - o), lerp(center + .35 - o * .24, .92, focus),
      lerp(d + .42 - o * .19, inspectD + .84, focus));
    this.camera.lookAt(0, lerp(center, .92 - inspectD * tan * .055, focus), lerp(.42, .84, focus));
    this.renderer.render(this.scene, this.camera);
    if (this.opening === 1) {
      if (!this.opened) this.onOpen(sel.id, this.renderer.domElement, this.lampOn);
      this.opened = true;
    } else if (moving) this.wake();
  };

  dispose() {
    this.disposed = true;
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.restore);
    this.bookcase?.dispose();
    cancelAnimationFrame(this.raf);
    this.motion.removeEventListener("change", this.wake);
    this.observer.disconnect();
    this.lamp.shadow.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.endpaper.map?.dispose();
    this.endpaper.dispose();
    this.books.forEach((b) => this.destroy(b));
    for (const edge of this.edges) {
      edge.map?.dispose();
      edge.dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
