import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cloth, makeCanvas, rng } from "@/lib/client/textures";
import { contactShadow } from "./bookMaterials";
import { paintSurface } from "./watercolour";

import { propNames, type PropName } from "@/lib/client/deskState";

const tau = Math.PI * 2;
const V = THREE.Vector3;
const paint = (color:string, roughness=.58, metalness=0) =>
  new THREE.MeshStandardMaterial({color,roughness,metalness,side:THREE.DoubleSide});

function part(parent:THREE.Group, shape:THREE.BufferGeometry, mat:THREE.Material, x=0,y=0,z=0) {
  const mesh=new THREE.Mesh(shape,mat);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

function turned(group:THREE.Group, profile:number[][], mat:THREE.Material) {
  const geo=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),64);
  return part(group,geo.rotateX(Math.PI/2),mat);
}

function tube(group:THREE.Group, mat:THREE.Material, r:number, points:number[][]) {
  const curve=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new V(x,y,z)));
  return part(group,new THREE.TubeGeometry(curve,Math.max(5,points.length*4),r,8),mat);
}

function oval(group:THREE.Group,mat:THREE.Material,x:number,y:number,z:number,a:number,b:number,c:number) {
  return part(group,new THREE.SphereGeometry(1,20,12).scale(a,b,c),mat,x,y,z);
}

function ring(group:THREE.Group,mat:THREE.Material,r:number,wire:number,z:number) {
  return part(group,new THREE.TorusGeometry(r,wire,6,64),mat,0,0,z);
}

function texture(canvas:HTMLCanvasElement) {
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// Batch repeated leaves, petals and stitches within an object. Each object
// retains its own transform and raycastable geometry.
function batch(group:THREE.Group) {
  const sets=new Map<THREE.Material,THREE.Mesh[]>();
  for (const mesh of group.children) if (mesh instanceof THREE.Mesh && !mesh.material.transparent) {
    const set=sets.get(mesh.material) ?? [];
    set.push(mesh);
    sets.set(mesh.material,set);
  }
  for (const [mat,meshes] of sets) {
    if (meshes.length<2) continue;
    const shapes=meshes.map(m=>{
      m.updateMatrix();
      m.removeFromParent();
      return m.geometry.applyMatrix4(m.matrix);
    });
    const joined=mergeGeometries(shapes);
    part(group,joined,mat);
    shapes.forEach(g=>g.dispose());
  }
}

function shadow(group:THREE.Group,w:number,h=w,round=true) {
  const s=contactShadow(w,h,round);
  s.position.set(.014,-.014,.002);
  s.material.opacity=.62;
  s.raycast=()=>{};
  group.add(s);
}

function lamp() {
  const g=new THREE.Group();
  const yellow=paint("#ef9f07",.13,.21),brass=paint("#df9d46",.28,.42),iron=paint("#504031",.28,.52);
  turned(g,[[0,0],[.264,0],[.269,.024],[.26,.044],[.21,.069],[.08,.087],[0,.087]],yellow);
  ring(g,brass,.263,.005,.019);
  const pivot=[-.048,.29,.39], end=[.31,.37,.68];
  for(const offset of [-.026,.026]) {
    tube(g,yellow,.014,[[offset,.045,.078],[pivot[0]+offset,pivot[1],pivot[2]]]);
    tube(g,yellow,.012,[[pivot[0]+offset,pivot[1],pivot[2]],[end[0]+offset,end[1],end[2]]]);
  }
  for(const [x,y,z] of [[0,.045,.091],pivot,end]) {
    oval(g,iron,x,y,z,.055,.047,.043);
    oval(g,brass,x,y,z+.023,.028,.028,.028);
  }
  const head=new THREE.Group();
  const cream=paint("#fff0c0",.45);
  const bulb=paint("#fff4ca",.23);
  const shade=[[.071,0],[.087,.018],[.087,.093],[.123,.107],[.166,.135],[.209,.185],[.25,.273],[.252,.289]];
  turned(head,shade,yellow);
  turned(head,shade.slice(2).map(([r,h])=>[r-.009,h]),cream);
  ring(head,brass,.249,.007,.288);
  turned(head,[[0,-.016],[.056,-.016],[.068,0],[0,0]],iron);
  oval(head,bulb,0,0,.222,.082,.082,.102);
  head.position.fromArray(end);
  head.quaternion.setFromUnitVectors(new V(0,0,1),new V(.64,-.64,-.19).normalize());
  head.scale.setScalar(1.19);
  g.add(head);
  const light=new THREE.PointLight("#ffd180",0,2.35,1.7);
  light.position.set(0,0,.35);
  head.add(light);
  shadow(g,.58);
  return {group:g,light,illuminate(on:boolean,brightness:number) {
    bulb.emissive.set(on?"#fff4cc":"#fff1bd");
    cream.emissive.set(on?"#ffb845":"#e6ab60");
    light.intensity=on ? .72*brightness : 0;
  }};
}

function sprig(ctx:CanvasRenderingContext2D,x:number,y:number,size:number,color:string) {
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  ctx.strokeStyle=ctx.fillStyle=color;
  ctx.lineWidth=1.8;
  ctx.beginPath();ctx.moveTo(0,33);ctx.quadraticCurveTo(-1,16,1,0);ctx.stroke();
  for(let i=0;i<9;i++) {
    ctx.rotate(tau/9);
    ctx.beginPath();ctx.ellipse(0,-9,2.5,6,0,0,tau);ctx.fill();
  }
  ctx.beginPath();ctx.arc(0,0,2.6,0,tau);ctx.fill();
  for(const k of [-1,1]) {
    ctx.beginPath();ctx.ellipse(6*k,21+3*k,3,8,k*.9,0,tau);ctx.fill();
  }
  ctx.restore();
}

function cup() {
  const g=new THREE.Group();
  const green=paint("#ffffff",.22),ivory=paint("#fff3d8",.19),tea=paint("#8e4f11",.1);
  const c=makeCanvas(1024,256),ctx=c.getContext("2d")!;
  ctx.fillStyle="#778147";ctx.fillRect(0,0,1024,256);
  for(let i=0;i<16;i++) sprig(ctx,32+64*i,124+Math.sin(i*2)*14,1.8,"#fff5d7");
  green.map=texture(c);
  turned(g,[[.127,0],[.14,.014],[.165,.066],[.192,.18],[.202,.315],[.2,.34]],green);
  turned(g,[[.2,.34],[.194,.347],[.183,.34],[.177,.24],[0,.04]],ivory);
  ring(g,ivory,.195,.006,.344);
  tube(g,paint("#889451",.21),.026,[[.182,0,.264],[.276,0,.272],[.314,0,.21],[.289,0,.129],[.164,0,.076]]);
  turned(g,[[0,.283],[.168,.283],[.183,.288]],tea);
  // Translucent wisps taper away from the surface of the tea.
  for(let k=0;k<3;k++){
    const geo=new THREE.PlaneGeometry(1,1,8,28),v=geo.attributes.position;
    const colors=[];
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),t=v.getY(i)+.5;
      const drift=.044*Math.sin(t*8+k*1.4)+.062*t;
      v.setXYZ(i,x*(.024+t*.075)+drift,.021*k+t*.136,.295+t*.382);
      colors.push(1,.96,.89,Math.cos(Math.PI*x)**2*Math.sin(t*Math.PI)*.34);
    }
    geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
    const steam=part(g,geo,new THREE.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,side:THREE.DoubleSide}));
    steam.castShadow=false;steam.raycast=()=>{};
  }
  const foam=paint("#efcf8b",.3);
  for(let i=0;i<14;i++) oval(g,foam,Math.cos(i*.115)*.164,Math.sin(i*.115)*.164,.286,.004+i%3*.002,.006,.003);
  for(const [x,y] of [[-.071,.055],[.06,-.059]]) {
    for(let i=0;i<9;i++){
      const a=i*tau/9;
      oval(g,ivory,x+.023*Math.cos(a),y+.023*Math.sin(a),.286,.014,.006,.003).rotation.z=a;
    }
    oval(g,foam,x,y,.289,.011,.011,.007);
  }
  shadow(g,.36);
  return g;
}

function plant() {
  const g=new THREE.Group(), clay=paint("#d1794c"),lip=paint("#e59866");
  turned(g,[[.165,0],[.18,.01],[.236,.276],[.22,.29],[.194,.22]],clay);
  turned(g,[[.224,.239],[.247,.247],[.247,.298],[.24,.306],[.214,.301],[.212,.235]],lip);
  oval(g,paint("#4d2f1e"),0,0,.264,.22,.22,.028);
  const leaves=["#516d29","#799535","#a8b83d","#406539","#93ad45"].map(c=>paint(c,.44));
  const stem=paint("#648040"),vein=paint("#c4c963");
  const random=rng(312);
  for(let i=0;i<29;i++) {
    const vine=i>=22;
    const a=vine?-1.22+i*.049:i*2.4,r=vine?.39+(i-22)*.089:.13+random()*.29;
    const h=vine?.42+.09*Math.sin(i*1.9):.69-r*.83+random()*.12;
    const p=[Math.cos(a)*r,Math.sin(a)*r,h];
    if(p[0]<-.12 && p[1]<0) p[1]*=.32;
    if(vine) p[1]+=.16*Math.cos(i*2.4);
    tube(g,stem,.005,[[0,0,.263],[p[0]*.42,p[1]*.42,h+.025],p]);
    const leaf=new THREE.PlaneGeometry(1,1,10,14);
    const pos=leaf.attributes.position,scale=vine?.126+random()*.06:.16+random()*.115;
    for(let j=0;j<pos.count;j++){
      const u=pos.getX(j)*2,t=pos.getY(j)+.5;
      const width=.41*Math.pow(Math.sin(Math.PI*t),.72)*(1.48-t);
      const x=t*scale,y=u*width*scale;
      const z=scale*(.22*Math.sin(t*Math.PI)-.46*t*t-.32*Math.abs(y)/scale);
      pos.setXYZ(j,x,y,z);
    }
    leaf.computeVertexNormals();
    const mesh=part(g,leaf,leaves[i%5],p[0],p[1],h);
    mesh.rotation.z=a;
    const path=Array.from({length:6},(_,k)=>{
      const t=k*.18;
      return [p[0]+Math.cos(a)*t*scale,p[1]+Math.sin(a)*t*scale,h+.002+scale*(.22*Math.sin(t*Math.PI)-.46*t*t)];
    });
    tube(g,vein,.0016,path);
  }
  shadow(g,.43);
  return g;
}

function volume(color:string) {
  const g=new THREE.Group();
  const cover=paint(color,.77),gold=paint("#ffd37a",.37,.2);
  const c=makeCanvas(768,512),ctx=c.getContext("2d")!;
  cloth(ctx,768,512,color,84);
  ctx.strokeStyle="#f4cf80";ctx.lineWidth=3;ctx.strokeRect(30,30,708,452);
  ctx.strokeRect(38,38,692,436);
  sprig(ctx,384,212,5,"#f4cf80");
  const top=paint("#ffffff",.68);
  top.map=texture(c);
  part(g,new RoundedBoxGeometry(.86,.592,.102,2,.008),paint("#f2dab1"),0,0,.066);
  for(const z of [.01,.122]) part(g,new RoundedBoxGeometry(.91,.63,.019,2,.009),z>.1?top:cover,0,0,z);
  part(g,new RoundedBoxGeometry(.913,.105,.13,3,.046),cover,0,-.283,.066);
  for(const x of [-.397,-.38,.38,.397]) part(g,new RoundedBoxGeometry(.009,.107,.131,3,.04),gold,x,-.283,.067);
  const engraving=makeCanvas(768,128),ink=engraving.getContext("2d")!;
  cloth(ink,768,128,color,86);
  ink.save();ink.translate(384,62);ink.rotate(-1.45);
  sprig(ink,0,-43,2.55,"#fad287");ink.restore();
  const spine=paint("#ffffff",.74);
  spine.map=texture(engraving);
  part(g,new THREE.PlaneGeometry(.725,.08),spine,0,-.336,.067).rotation.x=Math.PI/2;
  shadow(g,.92,.66,false);
  return g;
}

function daisy() {
  const g=new THREE.Group(),white=paint("#fff8e6"),stem=paint("#769139");
  tube(g,stem,.008,[[-.32,-.35,.009],[-.1,-.08,.012],[0,0,.04]]);
  oval(g,stem,-.103,-.117,.021,.076,.014,.008).rotation.z=.34;
  for(let i=0;i<23;i++){
    const a=tau*i/23,r=.083+.006*Math.sin(i*7);
    const petal=oval(g,white,r*Math.cos(a),r*Math.sin(a),.036+i%3*.008,.079,.02,.009);
    petal.rotation.z=a;
  }
  oval(g,paint("#f4aa0b"),0,0,.059,.052,.052,.037);
  shadow(g,.24);
  return g;
}

function hat() {
  const g=new THREE.Group(), straw=paint("#edba75"), braid=paint("#ffdb8e");
  turned(g,[[0,.006],[.6,.006],[.62,.02],[.61,.03],[.338,.046],[.295,.26],[.24,.304],[0,.306]],straw);
  for(let i=0;i<19;i++) ring(g,braid,.34+i*.015,.006,.046-i*.00084);
  for(let i=0;i<15;i++) ring(g,braid,.018+i*.015,.006,.305);
  turned(g,[[.342,.045],[.321,.147]],paint("#577b99"));
  shadow(g,1.25);
  return g;
}

function linen() {
  const g=new THREE.Group(),c=makeCanvas(768,512),ctx=c.getContext("2d")!;
  cloth(ctx,768,512,"#faedd8",71);
  for(let i=0;i<8;i++) for(let j=0;j<5;j++) sprig(ctx,36+100*i+32*(j%2),32+j*104,1.3,"#80905c");
  const mat=paint("#fffdf4",.93);
  mat.map=texture(c);
  const geo=new THREE.PlaneGeometry(1.22,.86,54,30);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i);
    pos.setZ(i,.014+.008*Math.sin(30*x+12*y)+.005*Math.cos(56*x-18*y));
  }
  geo.computeVertexNormals();
  part(g,geo,mat);
  shadow(g,1.22,.86,false);
  return g;
}

function openPen(){
  const pen=new THREE.Group();
  const enamel=paint("#202923",.18,.22),gold=paint("#ffbf45",.21,.72);
  const body=turned(pen,[[0,-.307],[.019,-.304],[.026,-.296],[.029,-.258],[.028,.083],[.03,.1],[.023,.117],[.019,.215],[.021,.227],[0,.228]],enamel);
  body.rotation.x=-Math.PI/2;
  for (const [y,r] of [[-.287,.026],[-.203,.028],[.098,.03],[.107,.027],[.223,.021]]) {
    const band=ring(pen,gold,r,.003,0);
    band.rotation.x=Math.PI/2; band.position.y=y;
  }
  const nib=new THREE.Shape();
  nib.moveTo(-.017,.226); nib.lineTo(-.021,.257);nib.lineTo(0,.318);
  nib.lineTo(.021,.257);nib.lineTo(.017,.226);nib.closePath();
  part(pen,new THREE.ExtrudeGeometry(nib,{depth:.004,bevelThickness:.001,bevelSize:.001,bevelSegments:2}),gold);
  tube(pen,enamel,.0013,[[0,.257,.006],[0,.316,.006]]);
  oval(pen,enamel,0,.261,.006,.004,.004,.002);
  tube(pen,gold,.003,[[-.021,-.281,.016],[-.031,-.267,.018],[-.032,-.143,.015],[-.028,-.13,.014]]);
  shadow(pen,.068,.62);
  pen.children.at(-1)!.position.z=-.031;
  return pen;
}

export function morningModels(tile:THREE.Texture) {
  const fixture=lamp();
  const pen=openPen();
  pen.position.set(0,0,0);
  pen.children.filter(o=>o instanceof THREE.Mesh && o.material.transparent).forEach(o=>o.raycast=()=>{});
  const models:Record<PropName,THREE.Group>={
    lamp:fixture.group,plant:plant(),cup:cup(),ochre:volume("#ca892f"),teal:volume("#305a5f"),
    red:volume("#953d32"),daisy:daisy(),hat:hat(),cloth:linen(),pen
  };
  models.plant.scale.setScalar(.87);
  models.hat.scale.setScalar(1.21);
  models.daisy.scale.setScalar(.72);
  models.cup.scale.setScalar(.89);
  for (const book of [models.ochre,models.teal,models.red]) book.scale.set(1.21,1.1,1);
  for(const [name,model] of Object.entries(models)) {
    model.name=name;
    if (model!==pen) batch(model);
  }
  const sky=makeCanvas(512,256),ctx=sky.getContext("2d")!;
  ctx.fillStyle="#251d18";ctx.fillRect(0,0,512,256);
  for(const x of [15,65,115,297,329,361]){
    ctx.fillStyle=x<200?"#fffbee":"#ffdca6";
    ctx.fillRect(x,26,x<200?43:26,97);
    ctx.fillRect(x,128,x<200?43:26,36);
  }
  const env=texture(sky);
  env.mapping=THREE.EquirectangularReflectionMapping;
  let glass:THREE.MeshStandardMaterial|undefined;
  let lining:THREE.MeshStandardMaterial|undefined;
  let probe:THREE.DataTexture|undefined;
  let disposed=false;
  const controller=new AbortController();
  const bitmaps=new Set<ImageBitmap>();
  async function upgrade(pendingPrograms:()=>Promise<void>|undefined) {
    const base=(process.env.NEXT_PUBLIC_BOOKWORM_PATH || "")+"/morning";
    const response=await fetch(base+".glb",{signal:controller.signal});
    if(!response.ok) throw new Error("morning.glb: "+response.status);
    const [{scene},reflection]=await Promise.all([
      new GLTFLoader().parseAsync(await response.arrayBuffer(),""),
      new HDRLoader().loadAsync(base+".hdr").catch(()=>undefined)
    ]);
    // The renderer may still be polling shader programs of the preview.
    // Keep those materials alive until its compilation pass is complete.
    await pendingPrograms();
    const parts=propNames.map(name=>scene.children.find(o=>o.name===name));
    if(disposed || parts.some(o=>!o)){
      releaseMeshes(scene,true);
      reflection?.dispose();
      if(!disposed) throw new Error("Incomplete morning model");
      return;
    }

    // Keep the original parent objects alive. Raycasting, active pointer
    // capture and saved transforms all refer to these parents.
    probe=reflection;
    if(probe) probe.mapping=THREE.EquirectangularReflectionMapping;
    fixture.group.add(fixture.light);
    fixture.light.position.set(.542,.022,.495);
    propNames.forEach((name,i)=>{
      const model=models[name], part=parts[i]!;
      for(const child of [...model.children]){
        if(child===fixture.light) continue;
        if(child instanceof THREE.Mesh && child.material.transparent){
          child.scale.multiply(model.scale);
          child.position.multiply(model.scale);
          continue;
        }
        child.removeFromParent();
        releaseMeshes(child);
      }
      model.scale.setScalar(1);
      part.traverse(node=>{
        if(!(node instanceof THREE.Mesh))return;
        node.castShadow=node.receiveShadow=true;
        const mat=node.material as THREE.MeshStandardMaterial;
        if(mat.name==="Opal glass") glass=mat;
        if(mat.name==="Shade lining") lining=mat;
        // Limit glare on the horizontal liquid directly under the window.
        if(mat.name==="Camomile tea") mat.roughness=.26;
        if(mat.name.startsWith("Ivy ")) mat.defines={...mat.defines,WASH_FOLIAGE:1};
        if(mat.name==="Sunflower enamel") mat.defines={...mat.defines,WASH_ENAMEL:1};
        mat.onBeforeCompile=shader=>paintSurface(shader,tile);
        if(mat.roughness<.4 || mat.metalness>.3) {
          mat.envMap=probe??env;
          mat.envMapRotation.x=Math.PI/2;
          mat.envMapIntensity=mat.metalness>.4 ? .86 : mat.name==="Camomile tea" ? .14 : .44;
        }
        for(const tex of [mat.map,mat.normalMap]){
          if(!tex) continue;
          const source=tex.image;
          if(typeof ImageBitmap!=="undefined" && source instanceof ImageBitmap) bitmaps.add(source);
          tex.anisotropy=4;
        }
        if(mat.map && !mat.normalMap && mat.roughness>.5){
          mat.bumpMap=mat.map;
          mat.bumpScale=.054;
        }
      });
      model.add(part);
      model.updateMatrixWorld(true);
    });
  }
  function illuminate(on:boolean,brightness:number){
    fixture.illuminate(on,brightness);
    glass?.emissive.set(on?"#fff4cc":"#ffdf90");
    lining?.emissive.set(on?"#ffbd60":"#b07537");
  }
  function dispose(){
    disposed=true;
    controller.abort();
    bitmaps.forEach(bitmap=>bitmap.close());
    env.dispose();
    probe?.dispose();
  }
  return {models,upgrade,illuminate,dispose};
}

function releaseMeshes(root:THREE.Object3D,close=false){
  root.traverse(node=>{
    if(!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    for(const mat of [node.material].flat()){
      for(const tex of [mat.map,mat.normalMap]){
        if(close) tex?.image?.close?.();
        tex?.dispose();
      }
      mat.dispose();
    }
  });
}
