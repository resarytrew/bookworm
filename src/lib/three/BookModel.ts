import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { contactShadow, coverMaterial, fibreMap, headbands, paperMaterial, silkRibbon } from "./bookMaterials";
import { boardLining } from "./bookDetails";
import { PAPERS, type Settings } from "@/lib/client/settings";
import { giltCover, jacket } from "@/lib/client/binding";
import { cloth, frontCover, makeCanvas, pageEdges } from "@/lib/client/textures";

export const NX = 72;
export const NY = 44;
export const EDGE_LAYERS = 32;
export const LEAVES_PER_TILE = 64;

export function grid(nx: number, ny: number) {
  const g = new THREE.BufferGeometry();
  const count = (nx + 1) * (ny + 1);
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      uv[k * 2] = i / nx;
      uv[k * 2 + 1] = j / ny;
      if (i < nx && j < ny) index.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1);
    }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function canvasTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// A bound volume owns its meshes. The desk owns the camera and WebGL context.
export class BookModel {
  readonly book = new THREE.Group();
  readonly leftGroup = new THREE.Group();
  readonly leftInner = new THREE.Group();
  readonly spine: THREE.Mesh;
  readonly ribbon: THREE.Mesh;
  readonly leftPage: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly rightPage: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly walls: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  readonly leftFold = new THREE.Vector4(0, 0, 0, 0);
  readonly rightFold = new THREE.Vector4(1, 0, 0, 0);
  // The spread and any turning sheets share these live shader uniforms.
  readonly print = { paper: new THREE.Color(), adjustments: new THREE.Vector2() };
  readonly fibres: THREE.CanvasTexture;
  readonly contact: THREE.Mesh;
  readonly edgeTex: THREE.CanvasTexture;
  readonly dressBinding:(morning:boolean)=>void;

  constructor(readonly PH: number, settings: Settings,
    info: { title: string; author: string; color: string }, artwork?: HTMLCanvasElement | null) {
    const paper = PAPERS[settings.paper];
    this.edgeTex = canvasTexture(pageEdges(paper.dark ? "#4a453d" : paper.paper, false, LEAVES_PER_TILE));
    this.edgeTex.userData.paper = settings.paper;
    this.edgeTex.wrapS = this.edgeTex.wrapT = THREE.RepeatWrapping;

    this.fibres = fibreMap(PH);
    this.leftPage = new THREE.Mesh(grid(NX, NY), paperMaterial(this.fibres, this.print, THREE.FrontSide, undefined, this.leftFold));
    this.rightPage = new THREE.Mesh(grid(NX, NY), paperMaterial(this.fibres, this.print, THREE.FrontSide, undefined, this.rightFold));
    this.leftPage.receiveShadow = this.rightPage.receiveShadow = true;

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        grid(i % 3 === 2 ? NY : NX, EDGE_LAYERS),
        new THREE.MeshStandardMaterial({
          map: this.edgeTex, roughness: 0.95, side: THREE.DoubleSide,
          emissiveMap: this.edgeTex, emissive: "#524d43", vertexColors: true,
        }),
      );
      const count = m.geometry.getAttribute("position").count;
      m.geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
      m.receiveShadow = true;
      this.walls.push(m);
    }

    // переплёт
    const clothCanvas = makeCanvas(512, 720);
    cloth(clothCanvas.getContext("2d")!, 512, 720, info.color, 5);
    const clothMap = canvasTexture(clothCanvas);
    const clothMat = new THREE.MeshStandardMaterial({ map: clothMap, bumpMap: clothMap, bumpScale: 0.48, roughness: 0.8 });
    const face = artwork ? jacket(artwork, info.color) : giltCover(info.title, info.author, info.color) ?? frontCover(info.title, info.author, info.color);
    const artMat = coverMaterial(canvasTexture(face));
    const M = 0.064;
    const boardGeo = new RoundedBoxGeometry(1 + M, PH + M * 1.55, 0.034, 3, 0.008);
    const rightBoard = new THREE.Mesh(boardGeo, clothMat);
    rightBoard.position.set((1 + M) / 2, 0, -0.018);
    const leftBoard = new THREE.Mesh(boardGeo, [clothMat, clothMat, clothMat, clothMat, clothMat, artMat]);
    leftBoard.position.set(-(1 + M) / 2, 0, -0.018);
    for (const b of [rightBoard, leftBoard]) b.castShadow = b.receiveShadow = true;
    const lining = boardLining(1 + M - 0.016, PH + M, info.color);
    lining.position.z = -0.0005;
    const leftLining = lining.clone();
    this.dressBinding=morning=>{
      if(lining.visible===!morning) return;
      lining.visible=leftLining.visible=!morning;
      cloth(clothCanvas.getContext("2d")!,512,720,morning?"#465538":info.color,5);
      clothMap.needsUpdate=true;
    };
    lining.position.x = rightBoard.position.x;
    leftLining.position.x = leftBoard.position.x;
    this.spine = new THREE.Mesh(new RoundedBoxGeometry(0.035, PH + M * 1.55, 1, 3, 0.012), clothMat);
    this.spine.castShadow = this.spine.receiveShadow = true;

    this.ribbon = silkRibbon(PH);
    this.contact = contactShadow(2 * (1 + M), PH + M * 1.55);
    this.book.add(headbands(PH));

    this.leftInner.add(leftBoard, leftLining, this.leftPage, this.walls[0], this.walls[1], this.walls[2]);
    this.leftGroup.add(this.leftInner);
    this.book.add(this.leftGroup, rightBoard, lining, this.rightPage, this.walls[3], this.walls[4], this.walls[5], this.spine, this.ribbon);
  }

  // Page textures belong to the document, not to the binding.
  detach() {
    this.book.removeFromParent();
    this.contact.removeFromParent();
    for (const page of [this.leftPage, this.rightPage]) {
      page.material.map = null;
    }
  }

  dispose() {
    this.detach();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    for (const root of [this.book, this.contact]) root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      for (const material of [object.material].flat()) materials.add(material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
    for (const texture of textures) texture.dispose();
  }
}
