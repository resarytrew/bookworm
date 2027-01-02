import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { DeskSession } from "@/lib/client/deskSession";
import { bound, type Volume } from "@/lib/client/deskState";
import type { PageStore } from "@/lib/client/pageStore";
import { localSettings } from "@/lib/client/settings";
import { giltCover, jacket } from "@/lib/client/binding";
import { shelfCover } from "@/lib/client/coverArt";
import { frontCover, makeCanvas } from "@/lib/client/textures";
import type { DeskWorld } from "./DeskWorld";
import { contactShadow } from "./bookMaterials";
import { BookFan } from "./BookFan";
import { FAN_SIZE } from "./fanLayout";

const W = 420, H = 584;
const restColor=new THREE.Color("#403632");

// Retain a small image of the inked paper, never a second live reader.
export function rememberSpread(session: DeskSession, id: string, page: number, store: PageStore) {
  const image = makeCanvas(W*2,H);
  const ctx = image.getContext("2d")!;
  for (let i=0;i<2;i++) {
    const n = page - page%2 + i;
    const source = store.printedLeaf(n);
    if (!source) {
      if (session.previews.get(id)?.page !== page) session.previews.delete(id);
      return;
    }
    ctx.drawImage(source,i*W,0,W,H);
  }
  session.remember(id,{page,image});
}

function volumeMesh(session: DeskSession, v: Volume, morning:boolean, invalidate?:()=>void) {
  const info = session.books.get(v.id);
  const group = new THREE.Group();
  const closed = morning || v.closed || !info;
  const w = closed ? 1.08 : 2.12;
  const canvas = makeCanvas(closed ? W : W*2,H);
  const ctx = canvas.getContext("2d")!;
  const color = info?.color ?? "#554942";
  ctx.fillStyle = closed ? color : "#ead9b7";
  ctx.fillRect(0,0,canvas.width,H);
  ctx.strokeStyle = "#d2b574";
  ctx.lineWidth = 2;
  ctx.strokeRect(20,19,W-40,H-38);
  ctx.fillStyle = closed ? "#fff1bd" : "#433424";
  ctx.textAlign = "center";
  ctx.font = "bold 23px Georgia";
  ctx.fillText(info?.title ?? "—",W/2,180,W-56);
  ctx.font = "16px Georgia";
  ctx.fillText(info?.author ?? v.id.slice(-8),W/2,214,W-56);
  ctx.fillText(String(v.page),W/2,370);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  function print(image: HTMLCanvasElement) {
    ctx.drawImage(image,0,0,canvas.width,H);
    if (!closed) {
      const gutter = ctx.createLinearGradient(W-42,0,W+42,0);
      gutter.addColorStop(0,"#40230c00");
      gutter.addColorStop(.5,"#34180795");
      gutter.addColorStop(1,"#40230c00");
      ctx.fillStyle = gutter;
      ctx.fillRect(W-42,0,84,H);
    }
    map.needsUpdate = true;
    invalidate?.();
  }
  let disposed=false;
  if(morning && info) {
    print(giltCover(info.title,info.author,color)??frontCover(info.title,info.author,color));
    void shelfCover(info).then(art=>{
      if(art && !disposed) print(jacket(art,color));
    }).catch(()=>{ /* The title binding is already on the book. */ });
  }
  const preview = session.previews.get(v.id);
  if (!closed && preview?.page === v.page) print(preview.image);
  const board = new THREE.Mesh(new RoundedBoxGeometry(w,1.53,.04,2,.012),new THREE.MeshStandardMaterial({color}));
  board.position.z = -.065;
  board.castShadow = true;
  const edges = new THREE.Mesh(new THREE.BoxGeometry(w-.065,1.44,.06),
    new THREE.MeshStandardMaterial({color:"#d8c6a5"}));
  edges.position.z = -.016;
  const surface = new THREE.PlaneGeometry(closed ? w : 2,closed ? 1.53 : 1.44,32,1);
  const points = surface.attributes.position;
  if (!closed) for (let i=0;i<points.count;i++) {
    const x = Math.abs(points.getX(i));
    points.setZ(i,.038*Math.sin(Math.sqrt(x)*Math.PI));
  }
  surface.computeVertexNormals();
  const face = new THREE.Mesh(surface,new THREE.MeshStandardMaterial({map,roughness:.86,emissiveMap:map,emissive:"#696358"}));
  face.position.z = .015;
  const shadow = contactShadow(w+.12,1.64);
  shadow.position.z = -.09;
  shadow.material.opacity = .52;
  group.add(board,edges,face,shadow);
  if(morning) {
    const cover=board.clone();
    cover.position.z=.051;
    cover.receiveShadow=true;
    const spine=new THREE.Mesh(new RoundedBoxGeometry(.063,1.526,.145,3,.024),board.material);
    spine.position.set(-w/2+.017,0,-.006);
    spine.castShadow=spine.receiveShadow=true;
    group.add(cover,spine);
    edges.scale.z=1.34;
    edges.position.z=-.006;
    face.position.z=.072;
    face.receiveShadow=edges.castShadow=true;
    face.material.emissive.copy(restColor);
    face.scale.set(.99,.99,1);
  }
  return {group, print, closed, morning, page:v.page, queued:false, face, shadow,
    stop:()=>{disposed=true;}};

}

type Model = ReturnType<typeof volumeMesh>;
function release(m: Model) {
  m.stop();
  m.group.removeFromParent();
  m.group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    object.material.map?.dispose();
    object.material.dispose();
  });
}

export class DeskObjects {
  fan?:BookFan;
  private models = new Map<string,Model>();
  private plane = new THREE.Plane(new THREE.Vector3(0,0,1),0);
  private drag?: { pile:boolean; item: Volume; origin:THREE.Vector3; from: THREE.Vector3; moved: boolean; pointer: number };
  private disposed = false;
  private queue = Promise.resolve();
  private frustum = new THREE.Frustum();
  private projection = new THREE.Matrix4();
  private lastCheck = -Infinity;
  private spare?: { id: string; model: Model };
  constructor(readonly session: DeskSession, private world: DeskWorld,
    private active: THREE.Group, public height: number) {}

  toggleFan() {
    this.world.invalidate?.();
    if (this.fan) return this.fan.close();
    const others=this.session.initial.others;
    if (!others.length) return;
    this.fan=new BookFan(this.world,others.length,page=>{
      const start=page*FAN_SIZE;
      const entries=others.slice(Math.max(0,others.length-start-FAN_SIZE),others.length-start);
      for(const [id,model] of this.models){
        if(entries.some(v=>v.id===id)) continue;
        release(model);
        this.models.delete(id);
      }
      return entries.map(v=>{
        let model=this.models.get(v.id);
        if(!model){
          model=volumeMesh(this.session,v,true,this.world.invalidate);
          this.world.scene.add(model.group);
          this.models.set(v.id,model);
        }
        if (!model.queued) {
          model.queued = true;
          this.load(v, model);
        }
        return {id:v.id,group:model.group,face:model.face,shadow:model.shadow,
          seat:this.session.plan.books.get(v.id)!,hover:0};
      });
    },id=>this.session.select(id,undefined,true));
  }

  tickFan(dt:number,reduced:boolean) {
    if(!this.fan) return;
    if(this.session.blocked || this.fan.tick(dt,reduced)) this.layout();
  }

  private position(id:string, x:number, y:number) {
    const group = this.models.get(id)?.group ?? this.active;
    group.position.x = x;
    group.position.y = y;
    group.updateMatrixWorld(true);
    this.world.renderer.shadowMap.needsUpdate = true;
    this.world.invalidate?.();
  }

  layout() {
    this.fan?.dispose();
    this.fan=undefined;
    const { book, others } = this.session.initial;
    if (!book) return;
    const morning=this.world.desk.morning;
    const plan=morning ? this.session.plan : undefined;
    const visible=morning ? others.slice(-5) : others;
    // Reuse the former reading copy's binding when it goes back onto the pile.
    const spare = this.spare;
    this.spare = undefined;
    if (spare) {
      if (morning && spare.id === book.id) this.spare = spare;
      else if (morning && visible.some(v => v.id === spare.id)) {
        spare.model.queued = false;
        this.models.set(spare.id, spare.model);
        this.world.scene.add(spare.model.group);
      } else release(spare.model);
    }
    for (const [id,m] of this.models) {
      const v = visible.find(v => v.id===id);
      if (!v || m.morning!==morning || m.closed !== (morning || v.closed || !this.session.books.has(id)) || (!morning && m.page !== v.page)) {
        if (morning && m.morning && id === book.id) {
          m.group.removeFromParent();
          this.spare = {id,model:m};
        } else release(m);
        this.models.delete(id);
      }
    }
    const active=plan?.books.get(book.id)??book;
    this.position(book.id,active.x,active.y);
    visible.forEach((v,i) => {
      let model = this.models.get(v.id);
      if (!model) {
        model = volumeMesh(this.session,v,morning,this.world.invalidate);
        this.world.scene.add(model.group);
        this.models.set(v.id,model);
        this.lastCheck = -Infinity;
      }
      const pose=plan?.books.get(v.id);
      if(pose) {
        model.group.visible=true;
        model.group.rotation.set(0,0,pose.angle);
        model.group.scale.setScalar(pose.scale);
        model.group.position.z=-.039+.09*pose.scale+(pose.height??0);
        model.shadow.visible=i===0;
        model.shadow.material.opacity=.52;
        model.face.material.emissive.copy(restColor);
      } else {
        const step=Math.min(.15,.24/others.length);
        model.group.scale.set(1,1,step/.15);
        model.group.position.z=-.105-step*(others.length-1-i);
      }
      this.position(v.id,pose?.x??v.x,pose?.y??v.y);
    });
  }

  visiblePages(time:number, final:boolean) {
    if (!this.models.size || (!final && time-this.lastCheck < .2)) return;
    this.lastCheck = time;
    if (this.world.desk.morning) {
      const {book,others} = this.session.initial;
      const top = others.at(-1);
      const model = top && this.models.get(top.id);
      if (top && model && !model.queued) {
        model.queued = true;
        this.load(top,model);
      }
      if (book && !this.spare) this.spare = {id:book.id,model:volumeMesh(this.session,book,true,this.world.invalidate)};
      return;
    }
    const { camera } = this.world;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for (const v of this.session.initial.others) {
      const m = this.models.get(v.id);
      if (!m || m.queued || !this.frustum.intersectsObject(m.face)) continue;
      m.queued = true;
      this.load(v,m);
    }
  }

  // Render previews sequentially. Only the next book on the pile may stay decoded.
  private load(v: Volume, model: Model) {
    const meta = this.session.books.get(v.id);
    if (!meta || (this.session.previews.get(v.id)?.page===v.page && !this.session.canPrepare(v.id))) return;
    const live = () => !this.disposed && this.models.get(v.id)===model;
    this.queue = this.queue.then(async () => {
      if (!live()) return;
      const [{ downloadBook, localSnapshot },{ openBook },{ PageStore }] = await Promise.all([
        import("@/lib/client/api"),import("@/lib/client/books"),import("@/lib/client/pageStore")]);
      if (!live()) return;
      const input = await downloadBook(meta,()=>{});
      const { annotations } = await localSnapshot(v.id);
      if (!live()) return;
      const warm = this.session.canPrepare(v.id) && meta.sha256 && !!crypto.subtle;
      if (warm) {
        const { bookHash } = await import("@/lib/client/bookSource");
        if (await bookHash(input) !== meta.sha256 || !live()) return;
      }
      const doc = await openBook(input);
      const store = new PageStore(doc,meta,localSettings().paper);
      let retained = false;
      try {
        const image = makeCanvas(W*2,H);
        const ctx = image.getContext("2d")!;
        store.W = W;
        store.H = H;
        store.setAnnotations(annotations);
        for (let i=0;i<2;i++) {
          if (!live()) return;
          const n = v.page-v.page%2+i;
          ctx.drawImage(await store.deskLeaf(n),i*W,0,W,H);
        }
        if (!live()) return;
        this.session.remember(v.id,{page:v.page,image});
        if (!model.closed) model.print(image);
        if (warm && meta.sha256 && this.session.canPrepare(v.id)) {
          const { rememberCover } = await import("@/lib/client/coverArt");
          await store.init(v.id,meta.sha256);
          const [art] = await Promise.all([rememberCover(v.id,doc,meta.coverJpeg),store.getWords(v.page)]);
          if (!live() || !this.session.canPrepare(v.id)) return;
          store.setSpreadPreview(v.page,image);
          this.session.scene?.prepareBinding(meta,store,v.page,art);
          retained = this.session.cachePrepared(v.id,meta.sha256,store);
        }
      } finally { if (!retained) store.dispose(); }
    }).catch(()=>{ /* Keep the labelled binding if the local file is unavailable. */ });
  }

  hit(ray: THREE.Raycaster) {
    const { book, others } = this.session.initial;
    const p = ray.ray.intersectPlane(this.plane,new THREE.Vector3());
    if (!book || !p) return;
    const origin=this.active.position;
    const dx = Math.abs(p.x-origin.x), dy = Math.abs(p.y-origin.y);
    if (book.closed && dx<.58 && dy<this.height/2+.08) return book;
    if (!book.closed && dx<1.09 && dy<this.height/2+.07) {
      if (p.y-origin.y>this.height/2-.095 && dx<.71) return book;
      return;
    }
    for (let i=others.length-1;i>=0;i--) {
      const m = this.models.get(others[i].id);
      if (m && ray.intersectObjects(m.group.children.slice(0,3),false).length) return others[i];
    }
  }

  start(e: PointerEvent, ray: THREE.Raycaster) {
    const item = this.hit(ray);
    if (!item || this.session.blocked) return false;
    const pile=this.world.desk.morning && item.id!==this.session.initial.book?.id;
    const origin=pile ? new THREE.Vector3(this.session.plan.pile.x,this.session.plan.pile.y,0)
      : (this.models.get(item.id)?.group??this.active).position.clone();
    this.drag = {item,origin,pile,from:ray.ray.intersectPlane(this.plane,new THREE.Vector3())!,moved:false,pointer:e.pointerId};
    this.world.renderer.domElement.setPointerCapture(e.pointerId);
    return true;
  }
  move(e: PointerEvent, ray: THREE.Raycaster) {
    const drag = this.drag;
    if (!drag || drag.pointer!==e.pointerId) return false;
    const p = ray.ray.intersectPlane(this.plane,new THREE.Vector3());
    if (!p) return true;
    const delta = p.sub(drag.from);
    if (delta.length()>.025) drag.moved = true;
    const v = drag.item;
    if(drag.pile && drag.moved) {
      for(const id of this.models.keys()){
        const p=this.session.plan.books.get(id)!;
        this.position(id,bound(p.x+delta.x),bound(p.y+delta.y));
      }
    } else if (drag.moved && !v.locked) this.position(v.id,bound(drag.origin.x+delta.x),bound(drag.origin.y+delta.y));
    return true;
  }
  end(e:PointerEvent) {
    const drag = this.drag;
    if (!drag || drag.pointer!==e.pointerId) return false;
    this.drag = undefined;
    const v = drag.item;
    if(drag.pile) {
      if(e.type==="pointercancel") this.layout();
      else if(drag.moved) {
        const top=this.session.initial.others.at(-1)!;
        const {x,y}=this.models.get(top.id)!.group.position;
        this.session.setMorning({...this.session.composition,pile:{x,y}});
      } else this.session.select(v.id, undefined, true);
    } else if (e.type==="pointercancel") this.position(v.id,drag.origin.x,drag.origin.y);
    else if (drag.moved) this.session.move(v.id,(this.models.get(v.id)?.group ?? this.active).position);
    else if (v.closed || v.id!==this.session.initial.book?.id) this.session.select(v.id,undefined,true);
    return true;
  }
  get dragging() { return !!this.drag; }
  show(on:boolean) {
    if(!on && this.fan) this.layout();
    for (const m of this.models.values()) m.group.visible = on;
  }
  dispose() {
    this.fan?.dispose();
    if (this.spare) release(this.spare.model);
    this.disposed = true;
    for (const m of this.models.values()) release(m);
    this.models.clear();
  }
}
