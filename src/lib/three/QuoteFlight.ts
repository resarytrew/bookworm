import * as THREE from "three";
import { makeCanvas } from "@/lib/client/textures";
import type { Citation, NoteCitation, NotebookStyle } from "@/lib/client/deskState";
import { contactShadow, printedPaper } from "./bookMaterials";
import { paperWash } from "./watercolour";
import { paintCitation } from "./citationPaint";

export type Landing = {
  center:THREE.Vector3; width:number; height:number;
  paperWidth?:number; paperHeight?:number; blocked?:boolean; part?:NoteCitation; style?:NotebookStyle;
};

const smooth=(t:number)=>THREE.MathUtils.smoothstep(t,0,1);

// Loose paper flexes over the desk. On the notebook only the ink travels.
export class QuoteFlight {
  private readonly image=makeCanvas(1024,1536);
  private readonly map=new THREE.CanvasTexture(this.image);
  private readonly face=new THREE.Mesh(new THREE.PlaneGeometry(1,1,22,8),
    printedPaper(this.map,{transparent:true,depthWrite:false}));
  private readonly shadow=contactShadow(1,1);
  private readonly guide=new THREE.Mesh(new THREE.PlaneGeometry(1,1),
    new THREE.MeshBasicMaterial({transparent:true,depthWrite:false}));
  private readonly group=new THREE.Group();
  private dest:Landing;
  private pos:THREE.Vector3;
  private size:THREE.Vector2;
  private lastWidth=-1;
  private lastHeight=-1;
  private sweep={value:1};
  private last=performance.now();
  private start=this.last;
  private release?:number;
  private velocity=new THREE.Vector2();
  private nextVelocity=new THREE.Vector2();
  private sample=this.start;
  private lift=0;
  private previous:THREE.Vector3;
  private dismiss=false;
  moving=true;

  constructor(scene:THREE.Scene,private clip:Citation,readonly origin:Landing,private reduced:boolean,morning:boolean) {
    paperWash(this.face.material,morning);
    // Develop the translucent marker from left to right, keeping the letters
    // readable throughout and avoiding canvas uploads on every frame.
    const compilePaper=this.face.material.onBeforeCompile;
    this.face.material.onBeforeCompile=(shader,renderer)=>{
      compilePaper(shader,renderer);
      shader.uniforms.uSweep=this.sweep;
      shader.fragmentShader="uniform float uSweep;\n"+shader.fragmentShader.replace("#include <alphatest_fragment>",`
        float ink = smoothstep(.62, .95, diffuseColor.a);
        float trail = smoothstep(-.14, .0, uSweep*1.14 - vMapUv.x - .14);
        diffuseColor.a *= mix(.52 + .48 * trail, 1., ink);
        #include <alphatest_fragment>
      `);
    };
    this.dest=origin;
    this.pos=origin.center.clone();
    this.previous=this.pos.clone();
    this.size=new THREE.Vector2(origin.width,origin.height);
    this.group.add(this.guide,this.shadow,this.face);
    this.guide.renderOrder=12;
    this.shadow.renderOrder=13;
    this.face.renderOrder=14;
    scene.add(this.group);
    this.guide.visible=false;
  }

  aim(target:Landing) {
    const now=performance.now();
    const dt=Math.max(8,now-this.sample);
    this.nextVelocity.set(target.center.x-this.previous.x,target.center.y-this.previous.y)
      .multiplyScalar(1000/dt).clampLength(0,5);
    this.previous.copy(target.center);
    this.sample=now;
    const changed=this.dest.part?.next!==target.part?.next || this.dest.part?.from!==target.part?.from;
    this.dest=target;
    const w=target.paperWidth??0;
    const height=target.paperHeight??450;
    if (changed || w!==this.lastWidth || height!==this.lastHeight) {
      this.lastWidth=w;
      this.lastHeight=height;
      const ctx=this.image.getContext("2d")!;
      const width=w||800;
      ctx.setTransform(this.image.width/width,0,0,this.image.height/height,0,0);
      ctx.clearRect(0,0,width,height);
      paintCitation(ctx,target.part??this.clip,0,0,width,height,!w,target.style);
      this.map.needsUpdate=true;
    }
    this.guide.visible=!!w && !!target.blocked;
    this.guide.material.color.set("#b23e29");
    this.guide.position.copy(target.center);
    this.guide.position.y-=target.height/2;
    this.guide.scale.set(target.width,.005,1);
  }

  finish(cancel:boolean,vanish=false) {
    if (cancel) this.aim(this.origin);
    this.dismiss=vanish;
    this.release=performance.now();
    this.nextVelocity.set(0,0);
  }

  // Exponential damping is frame-rate independent. The normal component
  // compensates for perspective so lifting never shifts the grab point.
  update(camera:THREE.PerspectiveCamera) {
    const now=performance.now(),dt=Math.min(.08,(now-this.last)/1000);
    this.last=now;
    const closing=this.release!==undefined;
    const t=closing?Math.min(1,(now-this.release!)/218):0;
    const touch=smooth(t/.83);
    const amount=this.reduced?1:1-Math.exp(-dt*(closing?32:52));
    const shape=this.reduced?1:1-Math.exp(-dt*27);
    const target=this.dest;
    this.pos.lerp(target.center,amount);
    this.size.x+=(target.width-this.size.x)*shape;
    this.size.y+=(target.height-this.size.y)*shape;
    if (now-this.sample>35) this.nextVelocity.set(0,0);
    this.velocity.lerp(this.nextVelocity,1-Math.exp(-dt*19));
    const rise=this.reduced?0:smooth((now-this.start)/130);
    const air=rise*(1-touch);
    const flex=target.paperWidth?0:air;
    const dx=this.velocity.x*flex,dy=this.velocity.y*flex;
    const targetLift = target.paperWidth ? .014 : .118;
    this.lift+=(targetLift-this.lift)*shape;
    this.moving=!this.reduced && (rise<1 || this.pos.distanceToSquared(target.center)>1e-10 ||
      Math.abs(target.width-this.size.x)+Math.abs(target.height-this.size.y)>1e-5 ||
      Math.abs(targetLift-this.lift)>1e-5 ||
      (flex>0 && (this.velocity.lengthSq()>1e-6 || this.nextVelocity.lengthSq()>0)));
    const z=air*this.lift;
    const distance=Math.max(.25,camera.position.z-this.pos.z);
    this.face.position.copy(this.pos).lerp(camera.position,z/distance);
    this.face.rotation.set(-.044*flex+.022*dy,.032*dx,-.019*dx);
    const s=(1-z/distance)*(1+.034*flex);
    this.face.scale.set(this.size.x*s,this.size.y*s,1);
    const geometry=this.face.geometry, p=geometry.getAttribute("position");
    for (let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i);
      p.setZ(i,(.052*flex*x*x+.015*flex*y*y+.013*dx*x*y)*this.size.x);
    }
    p.needsUpdate=true;
    geometry.computeVertexNormals();
    const opacity=this.dismiss?1-touch:1;
    this.sweep.value=target.paperWidth && !this.reduced?t:1;
    this.face.material.opacity=(target.blocked?.56:1)*opacity;
    this.face.material.color.set(target.blocked?"#ffb4a2":"#ffffff");
    this.guide.material.opacity=(target.blocked?.75:.6)*(1-touch);
    const spread=1+.085*air;
    this.shadow.position.copy(this.pos);
    this.shadow.position.x+=.004+z*.15;
    this.shadow.position.y-=.004+z*.29;
    this.shadow.position.z-=.001;
    this.shadow.scale.set(this.size.x*spread,this.size.y*spread,1);
    this.shadow.visible=!target.paperWidth;
    this.shadow.material.opacity=(.68-.34*air)*opacity;
    return closing && (this.reduced || t>=1);
  }
  dispose() {
    this.group.removeFromParent();
    for (const mesh of [this.face,this.shadow,this.guide]) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
  }
}
