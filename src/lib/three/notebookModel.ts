import * as THREE from "three";
import { makeCanvas } from "@/lib/client/textures";
import { NOTE_PAGES, type Notebook } from "@/lib/client/deskState";
import { contactShadow } from "./bookMaterials";
import { bend, GAP, H, paperStock, R, ringY, ROWS, sheet, W } from "./notebookPaper";
import { paperWash } from "./watercolour";

const levels=(spread:number)=>.101+.022*spread/(NOTE_PAGES/2-1);

// Radiance of a long window, a gold reflector and the dark body of the room.
// Both the varnished pen and the wire see the same highlights at grazing angles.
function studio() {
  const sky=makeCanvas(512,256), ctx=sky.getContext("2d")!;
  ctx.fillStyle="#120e0d";
  ctx.fillRect(0,0,512,256);
  ctx.fillStyle="#fff9e6";
  ctx.fillRect(22,32,32,162);
  ctx.fillRect(220,48,16,125);
  ctx.fillRect(310,60,48,120);
  ctx.fillStyle="#edb470";
  ctx.fillRect(254,6,145,16);
  ctx.fillRect(460,82,16,100);
  const env=new THREE.CanvasTexture(sky);
  env.mapping=THREE.EquirectangularReflectionMapping;
  env.colorSpace=THREE.SRGBColorSpace;
  return env;
}

function binding(group:THREE.Group,brass:THREE.Material) {
  const profile:THREE.Vector3[]=[];
  for (let i=0;i<48;i++) {
    const a=i*Math.PI/24, s=Math.sin(a);
    profile.push(new THREE.Vector3(R*Math.cos(a),.007*s,.054*s));
  }
  const wire=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(profile,true),64,.0037,12,true);
  const rings=new THREE.InstancedMesh(wire,brass,ROWS*2);
  const m=new THREE.Matrix4();
  for (let i=0;i<ROWS;i++) for (let j=0;j<2;j++)
    rings.setMatrixAt(2*i+j,m.makeTranslation(0,ringY(i)+(j-.5)*.014,.113));
  rings.castShadow=true;
  group.add(rings);
  return rings;
}

function fountainPen(env:THREE.Texture,brass:THREE.Material) {
  const pen=new THREE.Group();
  const lacquer=new THREE.MeshPhysicalMaterial({color:"#0a0605",roughness:.135,metalness:.68,
    clearcoat:.53,clearcoatRoughness:.08,envMap:env,envMapIntensity:.64});
  const outline=[
    [0,-.441],[.014,-.437],[.022,-.428],[.025,-.405],[.03,-.293],
    [.034,.06],[.039,.075],[.038,.36],[.034,.412],[.03,.425],[.021,.437],[0,.443]
  ].map(([x,y])=>new THREE.Vector2(x,y));
  const body=new THREE.Mesh(new THREE.LatheGeometry(outline,48),lacquer);
  body.castShadow=true;
  pen.add(body);
  for (const [y,r,d] of [[-.295,.031,.009],[.073,.04,.014],[.091,.04,.005],[.413,.034,.008]]) {
    const band=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d,48),brass);
    band.position.y=y;
    pen.add(band);
  }
  const path=new THREE.CatmullRomCurve3([
    new THREE.Vector3(.026,.407,.008),new THREE.Vector3(.047,.397,.018),
    new THREE.Vector3(.049,.325,.018),new THREE.Vector3(.048,.172,.018),new THREE.Vector3(.041,.163,.016)]);
  const clip=new THREE.Mesh(new THREE.TubeGeometry(path,36,.004,10),brass);
  clip.castShadow=true;
  const shadow=contactShadow(.092,.89,true);
  shadow.position.set(.015,-.01,-.038);
  pen.add(clip,shadow);
  pen.position.set(1.217,.032,.067);
  pen.rotation.z=.116;
  pen.scale.y=1.025;
  return pen;
}

// Thin layers have a large corner radius in plan and a separate tiny edge bevel.
function layer(w:number,h:number,depth:number,r:number,bevel:number,side=0) {
  const s=new THREE.Shape(),x=w/2,y=h/2;
  const l=side===1?.003:r, b=side===-1?.003:r;
  s.moveTo(-x+l,-y); s.lineTo(x-b,-y); s.absarc(x-b,-y+b,b,-Math.PI/2,0,false);
  s.lineTo(x,y-b); s.absarc(x-b,y-b,b,0,Math.PI/2,false);
  s.lineTo(-x+l,y); s.absarc(-x+l,y-l,l,Math.PI/2,Math.PI,false);
  s.lineTo(-x,-y+l); s.absarc(-x+l,-y+l,l,Math.PI,Math.PI*1.5,false);
  const g=new THREE.ExtrudeGeometry(s,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:8});
  g.translate(0,0,-depth/2);
  return g;
}

function leather() {
  const c=makeCanvas(512,512),ctx=c.getContext("2d")!;
  ctx.fillStyle="#14213b";
  ctx.fillRect(0,0,512,512);
  for(let j=0;j<128;j++) for(let i=0;i<160;i++) {
    const x=i*3.2+Math.random()*1.9+1,y=j*4+Math.random()*2,r=1.8+Math.random()*1.7;
    ctx.fillStyle="#080d1e";
    ctx.beginPath();ctx.ellipse(x,y,r*.68,r,.6,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=i%3===0?"#566685":"#394969";
    ctx.beginPath();ctx.ellipse(x-.5,y-.8,r*.63,r*.88,.6,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#192744";
    ctx.beginPath();ctx.ellipse(x,y,r*.6,r*.74,.6,0,Math.PI*2);ctx.fill();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.set(1.65,1.65);
  return new THREE.MeshStandardMaterial({map,bumpMap:map,bumpScale:3.1,roughness:.7});
}

export function notebookModel(morning:boolean) {
  const group=new THREE.Group();
  const env=studio();
  const brass=new THREE.MeshStandardMaterial({color:"#b98543",metalness:.98,roughness:.115,envMap:env,envMapIntensity:1.22});
  brass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",
      "outgoingLight *= .36 + smoothstep(.32,.9,outgoingLight.r);\n#include <opaque_fragment>");
  };
  const rings=binding(group,brass);
  const pen=fountainPen(env,brass);
  const shadow=contactShadow(2.094,1.48);
  shadow.position.set(.013,-.015,.027);
  group.add(shadow,pen);
  const fabric=leather();
  const core=new THREE.MeshStandardMaterial({color:"#080604",roughness:1});
  let stock=paperStock(morning);
  const pages=[sheet(),sheet()];
  const front=sheet(true),back=sheet(true,true);
  back.mesh.geometry.dispose();
  back.mesh.geometry=front.mesh.geometry;
  group.add(front.mesh,back.mesh);
  function part<T extends THREE.Material>(g:THREE.BufferGeometry,x:number,y:number,z:number,mat:T) {
    const o=new THREE.Mesh(g,mat);
    o.castShadow=o.receiveShadow=true;
    o.position.set(x,y,z);
    group.add(o);
    return o;
  }
  const edges=["#837772","#afaaa8","#cac4c4","#e4e1df"];
  const deckle=["#a9774b","#c89769","#d5b089","#ebcca6"];
  const layers=edges.map(color=>new THREE.MeshStandardMaterial({color,roughness:.98}));
  function style() {
    for(const side of [...pages,front,back]) paperWash(side.mesh.material,morning);
    layers.forEach((m,i)=>m.color.set(morning?deckle[i]:edges[i]));
    rings.visible=!morning;
    if (morning) fabric.color.setRGB(4.2,2.9,.68);
    else fabric.color.setScalar(1);
  }
  style();
  const stacks=pages.map(({mesh},i)=>{
    const side=i?1:-1;
    part(layer(1.025,1.462,.024,.043,.009,side),.527*side,0,.048,fabric);
    mesh.position.x=side*(GAP+W/2);
    const leaves=layers.map((mat,j)=>part(layer(W+.009-.002*j,H+.009-.002*j,.01,.043,.001,side),
      mesh.position.x,-.007+.0016*j,.08,mat));
    const holes=part(new THREE.BoxGeometry(.038,H-.01,.004),side*R,-.002,.08,core);
    group.add(mesh);
    return {leaves,holes};
  });
  function show(pad:Notebook,edit?:number,to=pad.spread,hidden?:string) {
    const lo=Math.min(pad.spread,to), hi=Math.max(pad.spread,to);
    const flying=lo!==hi;
    front.mesh.visible=back.mesh.visible=flying;
    if (flying) {
      front.paint(stock,lo*2+2,pad.pages[lo*2+2],false,undefined,pad);
      back.paint(stock,hi*2+1,pad.pages[hi*2+1],false,undefined,pad);
    }
    pages.forEach(({mesh,paint},i)=>{
      const z=levels(i?NOTE_PAGES/2-1-hi:lo);
      const {leaves,holes}=stacks[i];
      const thickness=(z-.072)/leaves.length;
      leaves.forEach((leaf,j)=>{
        leaf.scale.z=thickness/.012;
        leaf.position.z=.067+thickness*(j+.5);
      });
      holes.visible=!morning;
      holes.position.z=z-.002;
      mesh.position.z=z;
      const n=i?hi*2+2:lo*2+1;
      paint(stock,n,pad.pages[n],edit===n,hidden,pad);
    });
  }
  return {group,pages,show,pen,dispose(){rings.dispose();env.dispose();},
    setMorning(active:boolean) {
      if (active===morning) return false;
      morning=active;
      stock=paperStock(morning);
      style();
      return true;
    },
    curve(t:number,grip:number,v:number) {
      bend(front.mesh.geometry,t,grip,v,pages[0].mesh.position.z,pages[1].mesh.position.z);
    },
    draw(pad:Notebook,n:number,hidden?:string,leaf=pad.pages[n]) {
      pages[1-n%2].paint(stock,n,leaf,false,hidden,pad);
    }
  };
}
