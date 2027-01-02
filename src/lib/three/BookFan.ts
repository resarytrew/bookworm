import * as THREE from "three";
import type { BookPose } from "@/lib/client/deskState";
import { makeCanvas } from "@/lib/client/textures";
import type { DeskWorld } from "./DeskWorld";
import { FAN_SIZE, fanLayout } from "./fanLayout";

type Binding={
  id:string;
  group:THREE.Group;
  face:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
  shadow:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
  seat:BookPose;
  hover:number;
};

const smooth=(t:number)=>THREE.MathUtils.smoothstep(t,0,1);
const lerp=THREE.MathUtils.lerp;

function pageTurner(side:number) {
  const c=makeCanvas(128,128),ctx=c.getContext("2d")!;
  ctx.fillStyle="#452b1b";
  ctx.fillRect(0,0,128,128);
  ctx.strokeStyle="#f5d699";
  ctx.lineWidth=3;
  ctx.beginPath();
  ctx.arc(64,64,56,0,Math.PI*2);
  ctx.stroke();
  ctx.lineWidth=8;
  ctx.lineJoin=ctx.lineCap="round";
  ctx.beginPath();
  ctx.moveTo(64-9*side,41);
  ctx.lineTo(64+13*side,64);
  ctx.lineTo(64-9*side,87);
  ctx.stroke();
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({map}));
}

// Borrow the desk's bindings for the duration of the gesture. Neither the
// saved layout nor the camera changes while the reader browses the covers.
export class BookFan {
  private bindings:Binding[]=[];
  private arrows:ReturnType<typeof pageTurner>[]=[];
  private page=0;
  private next?:number;
  private progress=0;
  private closing=false;
  private hot?:string;
  private pressed?:{id:number;x:number;y:number;target?:string|number};
  private ray=new THREE.Raycaster();
  private canvas:HTMLCanvasElement;
  private lastWheel=-Infinity;
  private pages:number;
  constructor(private world:DeskWorld,count:number,
    private borrow:(page:number)=>Binding[],private choose:(id:string)=>void) {
    this.canvas=world.renderer.domElement;
    this.pages=Math.ceil(count/FAN_SIZE);
    this.bindings=borrow(0);
    if(this.pages>1) {
      this.arrows=[pageTurner(-1),pageTurner(1)];
      this.arrows.forEach(a=>{a.visible=false;world.scene.add(a);});
    }
    window.addEventListener("keydown",this.key,true);
    this.canvas.addEventListener("pointerleave",this.leave);
  }

  private leave=()=>{this.highlight(undefined);};
  private highlight(id?:string) {
    if (this.hot===id) return;
    this.hot=id;
    this.world.invalidate?.();
  }
  private key=(e:KeyboardEvent)=>{
    if(this.closing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") ||
        (e.target instanceof Element && e.target.closest("textarea,input,[contenteditable]"))) return;
    if(e.key==="Escape") this.close();
    else if(e.key==="PageDown" || e.key==="PageUp") this.turn(e.key==="PageDown"?1:-1);
    else if(e.key==="ArrowLeft" || e.key==="ArrowRight"){
      const i=this.bindings.findIndex(v=>v.id===this.hot);
      const n=this.bindings.length,dir=e.key==="ArrowLeft"?-1:1;
      this.highlight(this.bindings[i<0 ? (dir===1?0:n-1) : (i+dir+n)%n].id);
    } else if(e.key==="Enter" && this.hot) this.choose(this.hot);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  private turn(dir:number) {
    if(this.pages<2 || this.closing || this.progress<.9) return;
    this.close();
    this.next=(this.page+dir+this.pages)%this.pages;
  }
  wheel(e:WheelEvent) {
    e.preventDefault();
    const delta=e.deltaY||e.deltaX;
    if(delta && e.timeStamp-this.lastWheel>350){
      this.turn(Math.sign(delta));
      this.lastWheel=e.timeStamp;
    }
  }
  close(){
    this.next=undefined;
    this.closing=true;
    this.world.invalidate?.();
    this.hot=undefined;
    this.canvas.style.cursor="default";
  }
  private hit(e:PointerEvent) {
    const rect=this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)*2/rect.width-1,
      1-(e.clientY-rect.top)*2/rect.height),this.world.camera);
    for(const [i,arrow] of this.arrows.entries())
      if(arrow.visible && this.ray.intersectObject(arrow,false).length) return i===0?-1:1;
    const first=this.ray.intersectObjects(this.bindings.map(b=>b.face),false)[0];
    return this.bindings.find(b=>b.face===first?.object)?.id;
  }
  pointer(e:PointerEvent) {
    if(this.closing) return;
    const target=this.hit(e);
    if(e.type==="pointermove"){
      this.highlight(typeof target==="string"?target:undefined);
      this.canvas.style.cursor=target===undefined?"default":"pointer";
    } else if(e.type==="pointerdown" && !e.button) {
      this.pressed={id:e.pointerId,x:e.clientX,y:e.clientY,target};
      this.canvas.setPointerCapture(e.pointerId);
    } else if(this.pressed?.id===e.pointerId) {
      const start=this.pressed;
      this.pressed=undefined;
      if(e.type!=="pointerup" || Math.hypot(start.x-e.clientX,start.y-e.clientY)>10) return;
      if(start.target===undefined) this.close();
      else if(typeof start.target==="number") this.turn(start.target);
      else this.choose(start.target);
    }
  }

  // A viewing ray through the intended position meets the actual horizontal
  // plane of each cover. This also works on a panned or steeply tilted desk.
  private point(x:number,y:number,z:number){
    this.ray.setFromCamera(new THREE.Vector2(x,y),this.world.camera);
    const ray=this.ray.ray;
    return ray.at((z-ray.origin.z)/ray.direction.z,new THREE.Vector3());
  }
  tick(dt:number,reduced:boolean) {
    const old=this.progress;
    this.progress=reduced ? (this.closing?0:1)
      : THREE.MathUtils.clamp(old+dt/(this.closing?-.32:.53),0,1);
    if(this.closing && !this.progress && this.next!==undefined){
      this.page=this.next;
      this.next=undefined;
      this.closing=false;
      this.bindings=this.borrow(this.page);
      if(reduced) this.progress=1;
    }
    const {camera,renderer}=this.world;
    const layout=fanLayout(this.bindings.length,camera.aspect,this.pages>1);
    let moving=old!==this.progress;
    let pending=this.progress!==(this.closing?0:1);
    this.bindings.forEach(({id,group,face,shadow,seat},i)=>{
      const item=this.bindings[i];
      const target=this.hot===id?1:0;
      const hover=reduced || Math.abs(item.hover-target)<.0001?target:THREE.MathUtils.damp(item.hover,target,17,dt);
      moving ||= hover!==item.hover;
      pending ||= hover!==target;
      item.hover=hover;
      const t=smooth((this.progress-.022*i)/.855);
      const p=layout[i];
      // Clear the shade and the plant even when the pile was moved to the
      // opposite corner of the desk. Keep the projected size independent of z.
      const z=.94+i*.068+.22*hover;
      const pos=this.point(p.x,p.y+.115*hover,z);
      const depth=-pos.clone().applyMatrix4(camera.matrixWorldInverse).z;
      const width=2*depth*Math.tan(camera.fov*Math.PI/360)*camera.aspect;
      const scale=lerp(seat.scale,width*p.width*(1+.11*hover)/2/1.08,t);
      group.visible=i>=this.bindings.length-5 || t>.035;
      group.position.set(lerp(seat.x,pos.x,t),lerp(seat.y,pos.y,t),
        lerp(-.039+.09*seat.scale+(seat.height??0),z,t)+.42*4*t*(1-t));
      group.scale.set(scale,scale,scale*lerp(1,.4,t));
      group.rotation.set(.12*t,0,lerp(seat.angle,p.angle*(1-.28*hover),t));
      shadow.visible=t>.3;
      shadow.material.opacity=.36*t;
      shadow.position.z=-.09;
      face.material.emissive.setRGB(.051+.16*t+.09*hover,.037+.15*t+.085*hover,.028+.14*t+.08*hover);
      group.updateMatrixWorld(true);
    });
    this.arrows.forEach((arrow,i)=>{
      arrow.visible=this.progress>.85;
      arrow.position.copy(this.point(i===0?-.90:.90,-.13,1.1));
      arrow.quaternion.copy(camera.quaternion);
      arrow.scale.setScalar(this.point(0,0,1.1).distanceTo(this.point(0,.084,1.1)));
      arrow.updateMatrixWorld(true);
    });
    if(pending) this.world.invalidate?.();
    if(moving) renderer.shadowMap.needsUpdate=true;
    return this.closing && this.progress===0;
  }
  dispose(){
    window.removeEventListener("keydown",this.key,true);
    this.canvas.removeEventListener("pointerleave",this.leave);
    this.canvas.style.cursor="default";
    for(const a of this.arrows){
      a.removeFromParent();
      a.geometry.dispose();
      a.material.map?.dispose();
      a.material.dispose();
    }
  }
}
