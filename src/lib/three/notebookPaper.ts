import * as THREE from "three";
import { makeCanvas } from "@/lib/client/textures";
import { LINE_HEIGHT, TEXT_WIDTH, TEXT_HEIGHT, clipHeight, placedQuotes, writingRows, type NotebookStyle, type NoteLeaf } from "@/lib/client/deskState";
import { drawRow, pageRows, positionRows } from "./notebookText";
import { paintCitation } from "./citationPaint";
import { grid } from "./BookModel";
import { printedPaper } from "./bookMaterials";
import { drawPageMark } from "@/lib/client/pageMarks";
import type { Notebook } from "@/lib/client/deskState";

export const W=.974, H=1.402, GAP=.008, R=.05, ROWS=25;
const NX=48, NY=16;
export const PX=864, PY=1224, STEP=LINE_HEIGHT, TOP=103, WIDTH=TEXT_WIDTH;
export const margin = (right:boolean) => right ? 102 : 42;
export const ringY = (i:number) => .662-i*1.337/(ROWS-1);

function stock(right:boolean, morning:boolean) {
  const c=makeCanvas(PX,PY), ctx=c.getContext("2d")!;
  // Keep the unruled perimeter and the straight, punched inner edge.
  ctx.beginPath();
  ctx.roundRect(0,0,PX,PY,right?[4,36,36,4]:[36,4,4,36]);
  ctx.clip();
  const fiber=ctx.createImageData(PX,PY);
  let last=0;
  for (let i=0;i<fiber.data.length;i+=4) {
    last=last*.32+(Math.random()-.5)*11;
    fiber.data[i]=(morning ? 250 : 234)+last;
    fiber.data[i+1]=236+last;
    fiber.data[i+2]=(morning ? 213 : 243)+last;
    fiber.data[i+3]=255;
  }
  const grain=makeCanvas(PX,PY);
  grain.getContext("2d")!.putImageData(fiber,0,0);
  ctx.drawImage(grain,0,0);
  const l=right?70:29,r=right?PX-29:PX-70;
  if (morning) {
    ctx.fillStyle="rgba(108,79,52,.36)";
    for (let y=TOP+STEP;y<PY-24;y+=STEP) ctx.fillRect(l,y,r-l,1.75);
  } else {
    ctx.fillStyle="rgba(51,121,182,.36)";
    for (let x=l+13;x<r;x+=28.5) ctx.fillRect(x,TOP,1.05,PY-TOP-26);
    for (let y=TOP+7;y<PY-24;y+=28) ctx.fillRect(l,y,r-l,1.05);
    ctx.fillStyle="#236aae";
    ctx.fillRect(l,TOP-1,r-l,1.9);
  }
  const edge=ctx.createLinearGradient(right?0:PX,0,right?92:PX-92,0);
  edge.addColorStop(0,"#251d2299");
  edge.addColorStop(.08,"#54434d55");
  edge.addColorStop(.37,"#51495518");
  edge.addColorStop(1,"#51495500");
  ctx.fillStyle=edge;
  ctx.fillRect(0,0,PX,PY);
  ctx.strokeStyle="#ffffffaa";
  ctx.lineWidth=2.4;
  ctx.stroke();
  if (morning) return c;
  const x=(R-GAP)*PX/W;
  for (let i=0;i<ROWS;i++) {
    const y=(.5-ringY(i)/H)*PY;
    const cx=right?x:PX-x;
    const shade=ctx.createRadialGradient(cx,y,9,cx,y,21);
    shade.addColorStop(0,"#39292c88");
    shade.addColorStop(1,"#39292c00");
    ctx.fillStyle=shade;
    ctx.fillRect(cx-27,y-27,54,54);
    ctx.beginPath();
    ctx.roundRect(cx-13,y-12,26,24,2);
    ctx.strokeStyle="#ffffffbb";
    ctx.lineWidth=2.2;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.clearRect(cx-13,y-12,26,24);
    ctx.restore();
  }
  return c;
}

export function paperStock(morning:boolean) { return [stock(false,morning),stock(true,morning)]; }

export function sheet(flying=false,back=false) {
  const density=flying?1:2;
  const canvas=makeCanvas(PX*density,PY*density);
  const ctx=canvas.getContext("2d")!;
  ctx.scale(density,density);
  const map=new THREE.CanvasTexture(canvas);
  if (back) { map.repeat.x=-1; map.offset.x=1; }
  const material=printedPaper(map,{alphaTest:.45,side:back?THREE.BackSide:THREE.FrontSide});
  const mesh=new THREE.Mesh(flying?grid(NX,NY):new THREE.PlaneGeometry(W,H,64,12),material);
  mesh.receiveShadow=true;
  mesh.castShadow=flying;
  mesh.visible=!flying;
  let shaped=false;
  function paint(stock:HTMLCanvasElement[],n:number,leaf?:NoteLeaf,editing=false,hidden?:string,style:NotebookStyle & Pick<Notebook,"marks">={}) {
    const right=n%2===0;
    ctx.clearRect(0,0,PX,PY);
    ctx.drawImage(stock[+right],0,0);
    if (!editing && leaf?.text) {
      const slots=writingRows(leaf);
      const rows=pageRows(ctx,leaf,style);
      positionRows(rows,slots);
      for (const row of rows) {
        if (row.y>=TEXT_HEIGHT) break;
        drawRow(ctx,row,margin(right),TOP+row.y);
      }
    }
    ctx.lineCap=ctx.lineJoin="round";
    for (const line of leaf?.ink??[]) {
      ctx.lineWidth=line.width*PX;
      ctx.globalAlpha=line.width>=.025?.42:1;
      ctx.strokeStyle=line.color;
      ctx.beginPath();
      const p=line.points;
      ctx.moveTo(p[0]*PX,p[1]*PY);
      for (let i=2;i<p.length;i+=2) ctx.lineTo(p[i]*PX,p[i+1]*PY);
      ctx.lineTo(p[p.length-2]*PX+.01,p[p.length-1]*PY);
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    for (const quote of placedQuotes(leaf)) {
      if (quote.id!==hidden) paintCitation(ctx,quote,margin(right)+quote.box.x,TOP+quote.box.y,quote.box.width,clipHeight(quote.box),false,style);
    }
    let note=0;
    for (const mark of style.marks??[]) {
      if (mark.page!==n) continue;
      if (mark.type==="note") note++;
      ctx.save();
      drawPageMark(ctx,mark,PX,PY,!right,note);
      ctx.restore();
    }
    if (!flying && !shaped) {
      shaped=true;
      const geo=mesh.geometry, pos=geo.getAttribute("position");
      const uv=geo.getAttribute("uv");
      for (let i=0;i<pos.count;i++) {
        const u=right?uv.getX(i):1-uv.getX(i),v=uv.getY(i);
        const lip=Math.exp(-u*13);
        pos.setZ(i,.012*lip-.005*Math.exp(-u*68)-.003*Math.pow(u,16));
        pos.setY(i,(v-.5)*H+.011*lip*Math.pow(v,5));
      }
      pos.needsUpdate=true;
      geo.computeVertexNormals();
    }
    map.needsUpdate=true;
  }
  return {mesh,paint,ctx};
}

// Integrate unit tangents outwards from the perforation. Each horizontal
// strip keeps its arc length even as the gripped corner leads the other.
export function bend(g:THREE.BufferGeometry,t:number,grip:number,speed:number,left:number,right:number) {
  const a=Math.PI*t, lift=Math.sin(a);
  const pos=g.getAttribute("position");
  const rootZ=right+(left-right)*t+R*lift+.011;
  for (let j=0;j<=NY;j++) {
    const v=j/NY, y=(v-.5)*H;
    let x=GAP*Math.cos(a), z=rootZ-(R-GAP)*lift;
    for (let i=0;i<=NX;i++) {
      pos.setXYZ(j*(NX+1)+i,x,y,z);
      const u=(i+.5)/NX;
      const curl=.72*(.55-u)+.35*grip*(v-.5)-.13*THREE.MathUtils.clamp(speed,-3,3);
      const angle=a+lift*curl*THREE.MathUtils.smoothstep(u,.05,.32);
      x+=Math.cos(angle)*W/NX;
      z+=Math.sin(angle)*W/NX;
    }
  }
  pos.needsUpdate=true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}
