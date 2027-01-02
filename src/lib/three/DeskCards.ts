import * as THREE from "three";
import { makeCanvas } from "@/lib/client/textures";
import { translate as tr } from "@/lib/client/i18n";
import type { DeskSession } from "@/lib/client/deskSession";
import { TEXT_WIDTH, type Citation, type DeskCard } from "@/lib/client/deskState";
import type { DeskWorld } from "./DeskWorld";
import type { AcademicNotebook } from "./AcademicNotebook";
import { contactShadow, printedPaper } from "./bookMaterials";
import { paperWash } from "./watercolour";
import { paintCitation } from "./citationPaint";

import { QuoteFlight, type Landing } from "./QuoteFlight";

const W=.87,H=.49,Z=.166;
function makeCard(clip:Citation) {
  const image=makeCanvas(800,450);
  paintCitation(image.getContext("2d")!,clip,0,0,800,450,true);
  const map=new THREE.CanvasTexture(image);
  const paper=printedPaper(map,{alphaTest:.5});
  const face=new THREE.Mesh(new THREE.PlaneGeometry(W,H),paper);
  face.castShadow=face.receiveShadow=true;
  const shadow=contactShadow(W,H);
  shadow.position.set(.008,-.012,-.006);
  const group=new THREE.Group();
  group.add(shadow,face);
  return {group,face,dispose(){
    group.removeFromParent();
    map.dispose();paper.dispose();face.geometry.dispose();
    shadow.geometry.dispose();shadow.material.map?.dispose();shadow.material.dispose();
  }};
}
type Model=ReturnType<typeof makeCard>;
type Pickup=NonNullable<ReturnType<AcademicNotebook["citationHit"]>>;
type Drop=NonNullable<ReturnType<AcademicNotebook["previewCitation"]>>;
type Drag={id:number;clip:Citation;from?:DeskCard;pickup?:Pickup;startX:number;startY:number;wide:boolean;last?:PointerEvent;
  offset:THREE.Vector2;link:boolean;flight?:QuoteFlight;target?:Drop|THREE.Vector3};

export class DeskCards {
  private models=new Map<string,Model>();
  private previous?:DeskCard[];
  private seats?:DeskSession["plan"]["cards"];
  private morning=false;
  private ray=new THREE.Raycaster();
  private label=document.createElement("div");
  private drag?:Drag;
  private landing?:{flight:QuoteFlight;id:string;detail:boolean};
  private visible=false;
  get busy(){return !!this.drag;}
  get animating(){return !!this.landing || !!this.drag?.flight?.moving || this.pad.previewPending;}
  private get canvas(){return this.world.renderer.domElement;}

  constructor(private desk:DeskSession,private world:DeskWorld,private pad:AcademicNotebook,
    private overBook?:(e:PointerEvent)=>boolean,private reveal?:()=>void,private invalidate?:()=>void) {
    this.label.style.cssText="display:none;pointer-events:none;position:fixed;z-index:60;padding:7px 13px;border-radius:16px;background:#211a15ed;color:#ffebbe;border:1px solid #efcb904f;font:13px system-ui;box-shadow:0 5px 20px #19090055";
    this.label.setAttribute("role","status");
    this.canvas.parentElement!.append(this.label);
    window.addEventListener("keydown",this.key,true);
    window.addEventListener("blur",this.cancel);
    this.canvas.addEventListener("lostpointercapture",this.cancel);
  }
  private key=(e:KeyboardEvent)=>{
    if (!this.drag) return;
    if (e.code==="Escape") this.cancel();
    else if (e.code==="Space" && !e.repeat && this.drag.last) {
      this.drag.wide=!this.drag.wide;
      this.move(this.drag.last);
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  tick(show:boolean) {
    if (this.landing && (this.landing.detail!==!!this.desk.detail ||
        this.landing.flight.update(this.world.view))) this.finishLanding();
    this.drag?.flight?.update(this.world.view);
    if (this.drag?.flight) {
      const {clip,target}=this.drag;
      this.pad.previewText(clip,target instanceof THREE.Vector3?undefined:target);
    }
    if (this.animating) this.invalidate?.();
    const cards=this.desk.initial.cards;
    const seats=this.world.desk.morning ? this.desk.plan.cards : undefined;
    if (this.previous===cards && this.seats===seats && this.visible===show && this.morning===this.world.desk.morning) return;
    this.seats=seats;
    this.morning=this.world.desk.morning;
    this.previous=cards;
    this.visible=show;
    const ids=new Set(cards?.map(c=>c.id));
    for (const [id,m] of this.models) if (!ids.has(id)) {
      this.models.delete(id);
      m.dispose();
    }
    cards?.forEach((card,i)=>{
      let model=this.models.get(card.id);
      if (!model) {
        model=makeCard(card);
        this.world.scene.add(model.group);
        this.models.set(card.id,model);
      }
      paperWash(model.face.material,this.morning);
      model.group.visible=show && card.id!==this.landing?.id && card.id!==this.drag?.from?.id;
      const p=seats?.get(card.id)??card;
      model.group.rotation.z=this.morning ? (i%2 ? .036 : -.029) : 0;
      model.group.position.set(p.x,p.y,this.morning ? -.032+.005*i/cards.length : Z+.03*i/cards.length);
      model.group.updateMatrixWorld();
    });
    this.world.renderer.shadowMap.needsUpdate=true;
  }
  private cast(e:PointerEvent) {
    const r=this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),this.world.view);
  }
  private hit(e:PointerEvent) {
    if (!this.visible || !this.models.size || this.desk.detail) return;
    this.cast(e);
    const cards=this.desk.initial.cards??[];
    for (let i=cards.length-1;i>=0;i--) {
      const m=this.models.get(cards[i].id);
      if (!m?.group.visible) continue;
      const uv=this.ray.intersectObject(m.face,false)[0]?.uv;
      if (uv) {
        // Morning cards rest below the notebook and book pages.
        if (this.morning && (this.pad.hit(e) || this.overBook?.(e))) return;
        return {card:cards[i],uv};
      }
    }
  }
  down(e:PointerEvent,quote?:Citation) {
    if (this.drag) return true;
    if (e.button!==0 || this.desk.blocked) return false;
    this.finishLanding();
    const hit=quote?undefined:this.hit(e);
    const pickup=quote || hit ? undefined:this.pad.citationHit(e);
    const clip=quote??hit?.card??pickup?.clip;
    if (!clip || (this.desk.detail && !pickup)) return false;
    this.pad.finishTyping();
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    const offset=hit?new THREE.Vector2((.5-hit.uv.x)*W,(.5-hit.uv.y)*H):new THREE.Vector2();
    if(hit) offset.rotateAround(new THREE.Vector2(),this.models.get(hit.card.id)!.group.rotation.z);
    this.drag={id:e.pointerId,clip,from:hit?.card,pickup,startX:e.clientX,startY:e.clientY,
      wide:pickup?.box.width===TEXT_WIDTH,
      offset,
      link:pickup?.source??(!!hit && hit.uv.y<.205)};
    return true;
  }
  private start(d:Drag) {
    if (!this.desk.detail) this.reveal?.();
    const original=this.models.get(d.clip.id);
    const center=original?.group.position.clone()??new THREE.Vector3();
    if (!original && !d.pickup) {
      const r=this.canvas.getBoundingClientRect();
      const ray=new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(2*(d.startX-r.left)/r.width-1,1-2*(d.startY-r.top)/r.height),this.world.view);
      ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-Z),center);
    }
    const origin:Landing=d.pickup?{...d.pickup,paperWidth:d.pickup.box.width}:
      {center,width:original?W:.24,height:original?H:.064};
    if (original) original.group.visible=false;
    if (d.pickup) this.pad.hideCitation(d.clip.id);
    return new QuoteFlight(this.world.scene,d.clip,origin,this.pad.reducedMotion,this.morning);
  }
  private deskPoint(e:PointerEvent,d:Drag) {
    this.cast(e);
    const z=this.morning ? -.032 : Z;
    const p=this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-z),new THREE.Vector3())!;
    if (this.desk.detail) return p;
    p.x+=d.offset.x;p.y+=d.offset.y;
    const camera=this.world.camera;
    const pixel=2*(camera.position.z-z)*Math.tan(camera.fov*Math.PI/360)/this.canvas.clientHeight;
    const center=p.clone().project(camera);
    const px=(1+center.x)*this.canvas.clientWidth/2,py=(1-center.y)*this.canvas.clientHeight/2;
    const mx=W/(2*pixel)+6,my=H/(2*pixel)+6;
    p.x+=pixel*(THREE.MathUtils.clamp(px,mx,this.canvas.clientWidth-mx)-px);
    p.y-=pixel*(THREE.MathUtils.clamp(py,my+58,this.canvas.clientHeight-my-110)-py);
    return p;
  }
  move(e:PointerEvent) {
    const d=this.drag;
    if (!d) {
      const hit=this.hit(e);
      const pickup=hit?undefined:this.pad.citationHit(e);
      if (!hit && !pickup) return false;
      this.canvas.style.cursor=(hit?hit.uv.y<.205:pickup?.source)?"pointer":"grab";
      return true;
    }
    if (d.id!==e.pointerId) return true;
    if (!d.flight) {
      if (Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<6) return true;
      d.flight=this.start(d);
    }
    const inside=document.elementFromPoint(e.clientX,e.clientY)===this.canvas && !this.desk.blocked;
    d.last=e;
    const leaf=inside?this.pad.previewCitation(d.clip,e,d.wide,d.pickup?.offset):undefined;
    const wood=inside && !leaf && !this.desk.detail && !d.pickup && !this.pad.hit(e) && !this.overBook?.(e);
    const p=this.deskPoint(e,d);
    d.target=leaf && !leaf.blocked && !leaf.full?leaf:wood?p:undefined;
    const scale=wood?1:.61;
    const aim=leaf ? {...leaf,paperWidth:leaf.box.width,blocked:!d.target} :
      d.pickup?{...d.pickup,center:p,paperWidth:d.pickup.box.width,blocked:true}:
      {center:p,width:W*scale,height:H*scale,blocked:!wood};
    d.flight.aim(aim);
    const end=leaf?.parts.at(-1)?.n;
    const pages=leaf && end && end!==leaf.n?tr("Стр. {0}",leaf.n+"–"+end)+" · ":"";
    const hint=tr("Пробел")+" · "+tr(d.wide?"Компактно":"На всю ширину");
    const message=leaf?.full?tr("Недостаточно места в блокноте"):leaf?.blocked?tr("Место занято"):
      leaf?pages+hint:wood?tr("Карточка"):"";
    if (this.label.textContent!==message) this.label.textContent=message;
    this.label.style.display=message?"block":"none";
    if (message) {
      const upper=aim.center.clone();
      upper.y+=aim.height/2;
      upper.project(this.world.view);
      const y=(1-upper.y)*this.canvas.clientHeight/2;
      this.label.style.left=Math.max(6,Math.min(window.innerWidth-this.label.offsetWidth-6,e.clientX-this.label.offsetWidth/2))+"px";
      this.label.style.top=Math.max(6,y-54)+"px";
    }
    this.canvas.style.cursor=d.target?"grabbing":"no-drop";
    this.world.renderer.shadowMap.needsUpdate=true;
    this.invalidate?.();
    return true;
  }
  up(e:PointerEvent) {
    const d=this.drag;
    if (!d || e.pointerId!==d.id) return false;
    if (e.type!=="pointerup") {this.cancel();return true;}
    this.move(e);
    const target=d.target;
    this.release(d,!target);
    if (!d.flight) {
      if (d.pickup?.next) this.pad.followCitation(d.clip.id,d.pickup.next);
      else if (d.link) this.desk.openSource(d.clip);
      else this.desk.inspect?.(d.clip,d.pickup?.part.from??d.pickup?.n);
    } else if (target instanceof THREE.Vector3) this.desk.placeCard(d.clip,target);
    else if (target) this.desk.addCitation(target.parts);
    return true;
  }
  private release(d:Drag,cancel:boolean) {
    this.drag=undefined;
    if (this.canvas.hasPointerCapture(d.id)) this.canvas.releasePointerCapture(d.id);
    if (d.flight) {
      this.pad.previewText(d.clip);
      d.flight.finish(cancel,!d.pickup && !d.from && cancel);
      this.landing={id:d.clip.id,flight:d.flight,detail:!!this.desk.detail};
      if (!cancel && d.target && !(d.target instanceof THREE.Vector3)) this.pad.hideCitation(d.clip.id);
      if (this.pad.reducedMotion) this.finishLanding();
    }
    this.label.style.display="none";
    this.canvas.style.cursor="";
    this.world.renderer.shadowMap.needsUpdate=true;
    this.invalidate?.();
  }
  cancel=()=>{if(this.drag) this.release(this.drag,true);};
  private finishLanding() {
    if (!this.landing) return;
    const model=this.models.get(this.landing.id);
    if (model) model.group.visible=this.visible;
    this.landing.flight.dispose();
    this.landing=undefined;
    this.pad.hideCitation();
    this.world.renderer.shadowMap.needsUpdate=true;
    this.invalidate?.();
  }
  dispose(){
    this.cancel();
    this.finishLanding();
    window.removeEventListener("keydown",this.key,true);
    window.removeEventListener("blur",this.cancel);
    this.canvas.removeEventListener("lostpointercapture",this.cancel);
    this.label.remove();
    for (const m of this.models.values()) m.dispose();
  }
}
