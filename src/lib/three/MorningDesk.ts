import * as THREE from "three";
import { bound, morningProps, propNames, type MorningLayout, type PropName, type PropPose } from "@/lib/client/deskState";
import type { DeskSession } from "@/lib/client/deskSession";
import { LIGHTS, type Settings } from "@/lib/client/settings";
import { makeCanvas } from "@/lib/client/textures";
import { morningModels } from "./morningModels";
import { Watercolour } from "./watercolour";

// All distances are in book-page widths. The top of the wood is at z=-.04.
const spines:PropName[]=["ochre","teal","red"];

// Project filtered daylight through the same light matrix as the shadow map.
function daylight() {
  const canvas=makeCanvas(1024,1024), ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  ctx.fillStyle="#807c78";
  ctx.fillRect(0,0,1024,1024);
  const texture=new THREE.CanvasTexture(canvas);
  const image=new Image();
  const load=(refresh:()=>void)=>{
    image.onload=()=>{
      // The Cycles pass contains only the transmission of the trees and window.
      // Compress its range so that neither paper nor pale petals clip to white.
      ctx.save();
      ctx.fillStyle="#514d48";
      ctx.fillRect(0,0,1024,1024);
      ctx.globalAlpha=.61;
      ctx.filter="blur(.72px)";
      ctx.translate(512,512);
      ctx.rotate(-.28);
      ctx.drawImage(image,-398,-398,796,796);
      ctx.restore();
      // Feather the square projection out before its border is visible at wide zoom.
      const falloff=ctx.createRadialGradient(512,512,305,512,512,397);
      falloff.addColorStop(0,"#514d4800");
      falloff.addColorStop(1,"#514d48");
      ctx.fillStyle=falloff;
      ctx.fillRect(0,0,1024,1024);
      // Give the middle of the working area a broad patch of open shade.
      for(const [x,y,w,h] of [[-73,0,168,86],[153,6,121,65]]){
        ctx.save();
        ctx.translate(512+x,512+y);ctx.scale(w,h);
        const shade=ctx.createRadialGradient(0,0,.29,0,0,1);
        shade.addColorStop(0,"#7b7a79ff");shade.addColorStop(.69,"#7b7a79ed");shade.addColorStop(1,"#7b7a7900");
        ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);ctx.restore();
      }
      texture.needsUpdate=true;
      refresh();
    };
    image.src=(process.env.NEXT_PUBLIC_BOOKWORM_PATH || "")+"/morning-light.jpg";
  };
  return {texture,load,dispose(){image.onload=null;texture.dispose();}};
}

type Drag={id:number;name:PropName;start:THREE.Vector3;height:number;pose:PropPose;moved:boolean};

export class MorningDesk {
  readonly group = new THREE.Group();
  // Grazing light reflected from the oak onto the dark fronts of the props.
  private readonly bounce=new THREE.DirectionalLight("#ffd196",0);
  readonly paint=new Watercolour();
  private readonly props=morningModels(this.paint.tile);
  private readonly lightMap=daylight();
  private readonly ray=new THREE.Raycaster();
  private readonly plane=new THREE.Plane(new THREE.Vector3(0,0,1));
  private drag?:Drag;
  private personal:MorningLayout={};
  private session?:DeskSession;
  private settings?:Settings;
  private previous?:MorningLayout;
  private lastPad?:DeskSession["initial"]["notebook"];
  private lastCards?:DeskSession["initial"]["cards"];
  private lastBook?:DeskSession["initial"]["book"];
  private lastOthers?:DeskSession["initial"]["others"];
  private invalidate?:()=>void;
  private readonly canvas:HTMLCanvasElement;
  get busy() { return !!this.drag; }
  private get layout() { return this.session ? this.session.initial.morning : this.personal; }

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera,
    pendingPrograms:()=>Promise<void>|undefined) {
    this.canvas=renderer.domElement;
    this.lightMap.load(()=>this.refresh());
    this.group.add(...Object.values(this.props.models));
    this.bounce.position.set(-1.8,-3,.32);
    this.group.add(this.bounce,this.bounce.target);
    this.props.upgrade(pendingPrograms).then(()=>this.refresh()).catch(error=>{
      if(error.name!=="AbortError") console.warn("Bookworm: using lightweight desk models",error);
    });
    this.canvas.addEventListener("lostpointercapture",this.cancel);
    window.addEventListener("blur",this.cancel);
    window.addEventListener("keydown",this.key,true);
  }

  bind(session?:DeskSession,invalidate?:()=>void) {
    this.session=session;
    this.invalidate=invalidate;
    if (session) session.isMorning=this.enabled;
    if(this.group.visible) this.arrange();
  }

  private enabled=()=>this.settings?.deskSkin==="morning";
  private pose(name:PropName) {
    return this.session?.plan.props[name] ?? this.personal.poses?.[name] ?? morningProps[name];
  }

  // A pen can rest on paper. The cloth lies under the books, and volumes
  // settle into a stack when their footprints overlap.
  private base(name:PropName,x:number,y:number) {
    let z=-.039;
    const state=this.session?.initial;
    if (name==="cloth") return z-.004;
    const cloth=this.pose("cloth");
    if (Math.abs(cloth.x-x)<.57 && Math.abs(cloth.y-y)<.4) z+=.025;
    for (const other of spines) {
      if(this.session) break;
      if (name===other) break;
      const p=this.pose(other);
      if (Math.abs(p.x-x)<.77 && Math.abs(p.y-y)<.52) z+=.135;
    }
    const pad=state?.notebook?.visible && this.session?.plan.pad;
    if (pad && Math.abs(x-pad.x)<.715 && Math.abs(y-pad.y)<.542) z=Math.max(z,.128);
    if (this.session) {
      for(const p of this.session.plan.books.values())
        if(Math.abs(x-p.x)<(p.height===undefined?1.06:.42) && Math.abs(y-p.y)<.76*p.scale)
          z=Math.max(z,p.height===undefined?.114:p.height+.065);
      for(const c of this.session.plan.cards.values())
        if(Math.abs(c.x-x)<.44 && Math.abs(c.y-y)<.25) { z+=.012;break; }
    }
    return z+(name==="pen" ? .033 : 0);
  }

  private refresh() {
    this.renderer.shadowMap.needsUpdate=true;
    this.invalidate?.();
  }

  private arrange() {
    for(const name of propNames) {
      if (name===this.drag?.name) continue;
      const p=this.pose(name),mesh=this.props.models[name];
      mesh.visible=!this.session || !spines.includes(name);
      if(!mesh.visible) continue;
      mesh.position.set(p.x,p.y,this.base(name,p.x,p.y));
      mesh.rotation.z=p.angle;
    }
    this.group.updateMatrixWorld(true);
    this.refresh();
  }

  configure(settings:Settings) {
    this.settings=settings;
    this.group.visible=settings.deskSkin==="morning";
    if (!this.group.visible) this.cancel();
    else this.arrange();
  }

  frame(close:boolean, lamp:THREE.SpotLight,ambient:THREE.AmbientLight) {
    const s=this.settings!;
    const sun=!s.followLamp && (s.light==="lamp" || s.light==="day");
    this.group.visible=s.deskSkin==="morning" && !close;
    if (!this.group.visible) {
      if (lamp.map) { lamp.map=null; this.refresh(); }
      // The close camera has no window mask. Use the ordinary desk light
      // instead of shining the full, unfiltered sun straight onto the diary.
      if (close && s.deskSkin==="morning" && sun) {
        const light=LIGHTS[s.light];
        lamp.angle=light.spot;
        lamp.penumbra=.83;
        lamp.intensity=light.keyI*s.brightness;
        ambient.intensity=light.ambientI*(.4+s.brightness*.6);
      }
      return;
    }
    const state=this.session?.initial;
    if (this.previous!==this.layout || this.lastPad!==state?.notebook || this.lastCards!==state?.cards ||
        this.lastBook!==state?.book || this.lastOthers!==state?.others) {
      this.previous=this.layout;
      this.lastPad=state?.notebook;
      this.lastCards=state?.cards;
      this.lastBook=state?.book;
      this.lastOthers=state?.others;
      this.arrange();
    }
    this.props.illuminate(!!this.layout?.lit,s.brightness);
    this.bounce.intensity=sun ? .67*s.brightness : 0;
    lamp.map=sun ? this.lightMap.texture : null;
    if (sun) {
      const {x,y}=this.session?.plan.origin ?? {x:0,y:0};
      const center=x+.65;
      lamp.position.set(center-.94,y+4.72,5.16);
      lamp.target.position.set(center,y,0);
      lamp.angle=.51;
      lamp.penumbra=.46;
      lamp.shadow.radius=2.6;
      lamp.shadow.intensity=.47;
      lamp.intensity=7.76*s.brightness;
      ambient.intensity=1.57*(.4+s.brightness*.6);
    }
  }

  private hit(e:PointerEvent) {
    if (!this.group.visible || this.session?.blocked) return;
    const rect=this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(
      (e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height),this.camera);
    const hit=this.ray.intersectObjects(this.group.children.filter(o=>o.visible),true)[0];
    if (!hit) return;
    let obj=hit.object;
    while(obj.parent && obj.parent!==this.group) obj=obj.parent;
    const name=obj.name as PropName;
    // Follow real occlusion, including the curved edges of a turning page.
    const surfaces:THREE.Mesh[]=[];
    for (const root of this.group.parent!.children) if (root!==this.group) {
      root.traverseVisible(obj=>{
        if (obj instanceof THREE.Mesh && !obj.material.transparent) surfaces.push(obj);
      });
    }
    const front=this.ray.intersectObjects(surfaces,false)[0];
    if (front && front.distance<hit.distance) return;
    return {name,point:hit.point};
  }
  down(e:PointerEvent) {
    if (this.drag) return true;
    if (e.button!==0) return false;
    const hit=this.hit(e);
    if (!hit) return false;
    const {name,point}=hit;
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    this.drag={name,id:e.pointerId,start:point,height:point.z,pose:this.pose(name),moved:false};
    this.canvas.style.cursor="grabbing";
    return true;
  }
  move(e:PointerEvent) {
    const d=this.drag;
    if (!d) {
      const hit=this.hit(e);
      if (!hit) return false;
      this.canvas.style.cursor=hit.name==="lamp"?"pointer":"grab";
      return true;
    }
    if (e.pointerId!==d.id) return true;
    const r=this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),this.camera);
    this.plane.constant=-d.height;
    const p=this.ray.ray.intersectPlane(this.plane,new THREE.Vector3());
    if (!p) return true;
    const delta=p.sub(d.start);
    if (!d.moved && delta.length()<.018) return true;
    d.moved=true;
    const x=bound(d.pose.x+delta.x),y=bound(d.pose.y+delta.y);
    this.props.models[d.name].position.set(x,y,this.base(d.name,x,y)+.086);
    this.refresh();
    return true;
  }
  up(e:PointerEvent) {
    const d=this.drag;
    if (!d || d.id!==e.pointerId) return false;
    if (e.type!=="pointerup" || this.session?.blocked) { this.cancel();return true; }
    this.move(e);
    const before=this.session?.composition ?? this.personal;
    const {x,y}=this.props.models[d.name].position;
    const angle=(d.pose.angle+(d.moved?0:Math.PI/6))% (Math.PI*2);
    const next=!d.moved && d.name==="lamp" ? {...before,lit:!before.lit} :
      {...before,poses:{...before.poses,[d.name]:{x,y,angle}}};
    this.drag=undefined;
    this.canvas.style.cursor="grab";
    if (this.session) this.session.setMorning(next);
    else this.personal=next;
    this.arrange();
    return true;
  }
  private key=(e:KeyboardEvent)=>{
    if (e.key==="Escape" && this.drag) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancel();
    }
  };
  private cancel=()=>{
    if (!this.drag) return;
    const id=this.drag.id;
    this.drag=undefined;
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    this.canvas.style.cursor="";
    this.arrange();
  };
  dispose() {
    if (this.session?.isMorning===this.enabled) this.session.isMorning=undefined;
    this.canvas.removeEventListener("lostpointercapture",this.cancel);
    window.removeEventListener("blur",this.cancel);
    window.removeEventListener("keydown",this.key,true);
    this.props.dispose();
    this.paint.dispose();
    this.lightMap.dispose();
  }
}
