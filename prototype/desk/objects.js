import * as T from "three";
import {pageHeight,pageBow} from "../../src/lib/three/pageShape";
import {makeCanvas,frontCover} from "../../src/lib/client/textures";
import {contactShadow} from "../../src/lib/three/bookMaterials";
import {fountainPen} from "../../src/lib/three/desk";
import {highlighter} from "../../src/lib/three/bookDetails";
import walnut from "../../public/walnut.png";

const tones=["#752f29","#234a3d","#26425c"];
const mat = (color,map=null)=>new T.MeshStandardMaterial({color,map,roughness:.86});
function mesh(parent,g,m,z=0,x=0,y=0){
  const o=new T.Mesh(g,m);
  o.position.set(x,y,z);parent.add(o);return o;
}
function box(group,w,h,d,c,z,x=0,y=0){
  return mesh(group,new T.BoxGeometry(w,h,d),mat(c),z,x,y);
}
function texture(canvas){
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function paper(g,w,h,c,z){
  return mesh(g,new T.PlaneGeometry(w,h),mat(0xffffff,texture(c)),z);
}
function shadow(g,w,h){
  const s=contactShadow(w,h);s.position.set(.055,-.075,-.006);
  s.raycast=()=>{};g.add(s);
}
export function surface(scene,img){
  const wood=texture(img);
  wood.wrapS=wood.wrapT=T.MirroredRepeatWrapping;wood.repeat.set(12,12);
  const board=mesh(scene,new T.PlaneGeometry(160,160),mat(0xaf9380,wood),-.04);
  board.material.bumpMap=wood;board.material.bumpScale=.19;
  const fill=new T.HemisphereLight(0xfff8ed,0xe6ccb4,1.56);
  const light=new T.DirectionalLight(0xfff5e4,1.68);
  light.position.set(-3,5,9);
  scene.add(fill,light);
}
export async function assets(){
  const img=new Image();img.src=walnut;
  await Promise.all([img.decode(),document.fonts.load('42px "PT Serif"',"Книга"),document.fonts.load("42px Notes","Мысль")]);
  return img;
}
export function shelfBoard(g){
  box(g,14,11,.14,"#361e14",-.12);
  {
    const y=-1.94;
    box(g,13,.36,.86,"#69381c",.34,0,y);
    box(g,13,.07,.9,"#b38047",.35,0,y+.135);
    box(g,13,.03,.9,"#a87948",.35,0,y-.09);
  }
}
export function tools(g){
  const pen=fountainPen();pen.scale.setScalar(2.25);
  pen.rotation.z=-1.68;pen.position.set(4.6,-2.36,.124);g.add(pen);
  const marker=highlighter();marker.tint("#ebad19");marker.group.visible=true;
  marker.group.scale.setScalar(2.65);marker.group.rotation.z=1.42;
  marker.group.position.set(1.05,2.74,.13);g.add(marker.group);return marker.group;
}
export function closed(g,book,i){
  shadow(g,2.22,3.18);
  box(g,2.18,3.12,.06,tones[i],.03);
  box(g,2.09,3.04,.23,"#e3cda6",.171);
  box(g,.115,3.12,.32,tones[i],.166,-1.04);
  box(g,2.18,3.12,.05,tones[i],.31);
  paper(g,2.18,3.12,frontCover(book.title,"",tones[i],520,744),.336);
}
function words(ctx,body,y,boxes){
  let x=112;
  for(const text of body.split(" ")){
    const w=ctx.measureText(text).width;
    if(x+w>692){x=112;y+=56}
    boxes.push({x,y,w,text});x+=w+10;
  }
  return y+76;
}
function paintPage(canvas,side,spread,book){
  const [n,title,first,second,end]=book.pages[spread];
  const c=canvas.getContext("2d"), lines=[];
  c.fillStyle="#fff1d6";c.fillRect(0,0,800,1120);
  const fold=c.createLinearGradient(side?0:800,0,side?800:0,0);
  fold.addColorStop(0,"#53300e66");fold.addColorStop(.1,"#6b3b1112");fold.addColorStop(.25,"#fff0");fold.addColorStop(.97,"#fff0");fold.addColorStop(1,"#69390610");
  c.fillStyle=fold;c.fillRect(0,0,800,1120);
  c.textAlign="center";c.fillStyle="#765536";c.font='italic 29px "PT Serif"';
  c.fillText(side?book.title:"Глава "+["I","II","III"][spread],400,124);
  c.fillStyle="#362116";c.font='52px "PT Serif"';
  if(!side)c.fillText(title,400,217,594);
  c.font='31px "PT Serif"';c.fillText(String(n+side),400,1045);
  c.textAlign="left";c.font='37px "PT Serif"';
  let baseline=side?224:324;
  for(const t of side?[end,["Я вернусь к этому месту, когда соберу ещё несколько примеров.","Оставлю здесь закладку, чтобы продолжить завтра.","Здесь можно закончить первую часть записей."][spread]]:[first,second]){
    baseline=words(c,t,baseline,lines);
  }
  return lines;
}
export function ink(o,marks){
  const {words,clean,side}=o.userData;
  const tex=o.material.map,c=tex.image.getContext("2d");
  c.drawImage(clean,0,0);c.font='37px "PT Serif"';
  words.forEach(({x,y,w,text},index)=>{
    const m=marks.find(m=>m.side===side&&index>=m.start&&index<=m.end);
    if(m){c.fillStyle=m.preview?"#bedabc":"#f8d477";c.fillRect(x-5,y-35,w+10,45)}
    c.fillStyle="#2f2014";c.fillText(text,x,y);
  });tex.needsUpdate=true;
}
export function opened(g,data,b){
  shadow(g,6.2,4.48);
  box(g,6.18,4.48,.075,tones[b.i],.037);
  box(g,.142,.45,.026,"#912c26",.05,.12,-2.436);
  for(const side of [0,1]){
    const sign=side?1:-1;
    const thick=.063+((side?2-b.p:b.p)*.009);
    for(let l=0;l<5;l++)box(g,2.93,4.251+l*.003,.041,l%2?"#c9ae84":"#e4d1ad",.087+l*.037,sign*1.524);
    const geo=new T.PlaneGeometry(3.015,4.275,52,12);
    const p=geo.attributes.position;
    for(let k=0;k<p.count;k++){
      const x=p.getX(k)+sign*1.5075, s=Math.abs(x)/3.015, v=p.getY(k)/4.275;
      p.setXYZ(k,x,(1.425*v+pageBow(s,1,thick))*3,.08+3*pageHeight(s,thick,v,1));
    }
    geo.computeVertexNormals();
    const clean=makeCanvas(800,1120),canvas=makeCanvas(800,1120);
    const o=mesh(g,geo,mat(0xffffff,texture(canvas)));
    o.userData={words:paintPage(clean,side,b.p,data),side,clean};
    ink(o,b.marks.filter(m=>m.p===b.p));
  }
}
function paragraph(c,text,y,limit,width=640){
  let line="";
  for(const word of text.trim().split(/\s+/)){
    if(c.measureText(line+word).width>width){
      if(--limit===0){c.fillText(line.trimEnd()+"…",70,y,width);return y+57}
      c.fillText(line,70,y,width);y+=57;line="";
    }
    line+=word+" ";
  }
  if(line.trim())c.fillText(line,70,y,width);
  return y+57;
}
export function slip(g,card){
  shadow(g,2.63,1.66);
  const canvas=makeCanvas(780,485),c=canvas.getContext("2d");
  c.fillStyle="#ffe9a6";c.fillRect(0,0,780,485);
  c.fillStyle="#82501e";c.font='31px "PT Serif"';c.fillText(card.src||"Мысль",70,70,650);
  c.fillRect(70,100,640,2);
  c.fillStyle="#3b2819";c.font='41px "PT Serif"';
  let y=card.quote?paragraph(c,"«"+card.quote+"»",175,3):180;
  c.fillStyle="#27405c";c.font="54px Notes, Georgia";
  paragraph(c,card.note||"Добавить мысль…",y+25,card.quote?2:4);
  box(g,2.62,1.63,.021,"#d4b968",.011);
  paper(g,2.62,1.63,canvas,.024);
}
export function notebook(g,pad){
  shadow(g,2.96,4.03);
  box(g,2.96,4.03,.09,"#234537",.046);
  box(g,2.83,3.91,.104,"#d6c9a8",.142);
  const canvas=makeCanvas(800,1100),c=canvas.getContext("2d");
  c.fillStyle="#fff9e7";c.fillRect(0,0,800,1100);
  c.fillStyle="#ab554b77";c.fillRect(111,0,2,1100);
  for(let y=134;y<1070;y+=57){c.fillStyle="#83a7be90";c.fillRect(0,y,800,2)}
  c.fillStyle="#493c26";c.font='39px "PT Serif"';c.fillText("Блокнот",141,91);
  c.font='28px "PT Serif"';c.fillText("Записей  "+pad.entries.length,550,91);
  c.save();c.translate(68,0);
  c.fillStyle="#203e63";c.font="52px Notes, Georgia";
  let y=237;
  for(const line of pad.text.split("\n").slice(0,4)){
    if(y>410)break;
    y=paragraph(c,line,y,2,570);
  }
  const last=pad.entries.at(-1);
  if(last){
    c.font='31px "PT Serif"';c.fillStyle="#785021";c.fillText(last.src||"Моя мысль",70,523,570);
    c.font='35px "PT Serif"';c.fillStyle="#352714";
    paragraph(c,last.quote?"«"+last.quote+"»":last.note,630,5,575);
  }else{
    c.font="44px Notes, Georgia";c.fillStyle="#4a5c62";paragraph(c,"Перетащите сюда выделенную фразу",692,3,566);
  }
  c.restore();
  paper(g,2.83,3.91,canvas,.196);
  for(let n=0;n<15;n++){
    const ring=mesh(g,new T.TorusGeometry(.099,.017,8,20),mat("#ba955a"),.15,-1.38,-1.74+n*.248);
    ring.rotation.x=Math.PI/2;
  }
}
export function release(root){
  root.traverse(o=>{
    o.geometry?.dispose();
    if(o.material){o.material.map?.dispose();o.material.dispose()}
  });
  root.clear();
}
