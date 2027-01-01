import type { Camera } from "./readingTrail";
import type { Annotation } from "../types";

export const overviewOrigin = (): Camera => ({ zoom: .78, x: 0, y: 0 });
export type Point = { x: number; y: number };
export const NOTE_PAGES = 96;
export const notebookFonts={
  caveat:{name:"Caveat",font:"500 36px 'Caveat', cursive",sample:25,hand:true},
  marck:{name:"Marck Script",font:"31px 'Marck Script', cursive",sample:22,hand:true},
  badscript:{name:"Bad Script",font:"26px 'Bad Script', cursive",sample:18,hand:true},
  georgia:{name:"Georgia",font:'31px Georgia, "Times New Roman", serif',sample:18,hand:false},
  literata:{name:"Literata",font:"27px 'Literata', Georgia, serif",sample:17,hand:false},
  ptsans:{name:"PT Sans",font:"31px 'PT Sans', Arial, sans-serif",sample:19,hand:false},
} as const;
export type NotebookFont=keyof typeof notebookFonts;
export const MIN_NOTE_SIZE=75, MAX_NOTE_SIZE=200;
export const noteMarks=["bold","italic","underline"] as const;
export type NoteMark=typeof noteMarks[number];
export type NotebookStyle={font?:NotebookFont;textColor?:string;size?:number} & Partial<Record<NoteMark,boolean>>;
export const DEFAULT_INK="#193454";
export const noteFont=(font:NotebookFont="georgia")=>notebookFonts[font].font;
export const quoteFont=(font:NotebookFont="georgia")=>font==="georgia"?'30px Georgia, "Times New Roman", serif':noteFont(font);
// Caveat already specifies a weight. Replace it rather than creating an invalid font shorthand.
export function styledFont(font:string,style?:NotebookStyle) {
  return (style?.italic?"italic ":"")+(style?.bold?"700 "+font.replace(/^\d+\s+/,""):font);
}
export type InkLine = { color: string; width: number; points: number[] };
export type Citation = {
  id:string; bookId:string|null; sourceHash?:string; title:string; author:string; page:number; quote:string;
  color:string; rects:[number,number,number,number][];
};
export type DeskCard = Point & Citation & {morning?:Point};
// Position in the printable area of a page, independent of camera and device pixels.
export type ClipBox = Point & {width:number;rows?:number};
// A single citation can span leaves. Only the head keeps the full quotation
// and source rectangles. Continuations refer to its page by the shared id.
export type NoteCitation = Citation & {box?:ClipBox; lines?:string[]; lineHeights?:number[]; from?:number; next?:number; formats?:NoteRun[]};
export type CitationPart = {n:number;clip:NoteCitation & {box:ClipBox;lines:string[]}};
// UTF-16 offsets, as in textarea.selectionStart/selectionEnd. Gaps inherit
// the notebook defaults. Font, ink and relative size are independent.
export type NoteRun = NotebookStyle & {start:number;end:number};
// A paragraph placed on blank paper retains its first-line indent and
// preferred row without filling the text with spaces and empty lines.
export type NotePosition = {start:number;row:number;x:number};
export type NoteLeaf = { text: string; ink: InkLine[]; citations?:NoteCitation[]; formats?:NoteRun[]; positions?:NotePosition[] };
export const NOTE_ROWS=30, LEGACY_QUOTE_ROWS=5;
export const LINE_HEIGHT=36, TEXT_WIDTH=720, QUOTE_WIDTH=500;
export const TEXT_HEIGHT=NOTE_ROWS*LINE_HEIGHT;
export const clipHeight=(box:Pick<ClipBox,"rows">)=>LINE_HEIGHT*(box.rows??LEGACY_QUOTE_ROWS)-5;

export function placedQuotes(leaf?:NoteLeaf) {
  const clips=leaf?.citations??[];
  return clips.map((clip,i)=>({...clip,box:clip.box??{
    x:0,y:TEXT_HEIGHT-(clips.length-i)*LEGACY_QUOTE_ROWS*LINE_HEIGHT,width:TEXT_WIDTH
  }}));
}
export function quoteBox(center:Point,width=QUOTE_WIDTH,rows=LEGACY_QUOTE_ROWS):ClipBox {
  const row=Math.round(center.y/LINE_HEIGHT-rows/2);
  return {
    x:Math.round(Math.min(TEXT_WIDTH-width,Math.max(0,center.x-width/2))),
    y:Math.min(NOTE_ROWS-rows,Math.max(0,row))*LINE_HEIGHT,
    width,rows
  };
}
export function overlaps(a:ClipBox,b:ClipBox) {
  return a.y<b.y+clipHeight(b)+4 && b.y<a.y+clipHeight(a)+4 &&
    a.x<b.x+b.width+4 && b.x<a.x+a.width+4;
}
// Clip a pen segment against the rectangle, including its stroke radius.
// Fast strokes sometimes cross an entire clipping between two pointer events.
export function crossesBox(box:ClipBox,r:number,x:number,y:number,u=x,v=y) {
  let lo=0,hi=1;
  function axis(start:number,end:number,min:number,max:number) {
    if (start===end) return start>=min && start<=max;
    const a=(min-start)/(end-start), b=(max-start)/(end-start);
    lo=Math.max(lo,Math.min(a,b));
    hi=Math.min(hi,Math.max(a,b));
    return lo<=hi;
  }
  return axis(x,u,box.x-r,box.x+box.width+r) && axis(y,v,box.y-r,box.y+clipHeight(box)+r);
}
export function writingRows(leaf?:NoteLeaf) {
  const clips=placedQuotes(leaf);
  return Array.from({length:NOTE_ROWS},(_,i)=>i).filter(i=>!clips.some(({box})=>
    box.y<(i+1)*LINE_HEIGHT-2 && box.y+clipHeight(box)>i*LINE_HEIGHT+2));
}
export type NotebookMark = Pick<Annotation,"id"|"page"|"color"|"createdAt"> & (
  | {type:"note";data:Point & {text:string}}
  | {type:"bookmark";data:Record<string,never>}
);
export type Notebook = Point & NotebookStyle & {
  spread:number; visible:boolean; pages:Record<number,NoteLeaf>; marks?:NotebookMark[];
};

// A tall line must fit in a continuous band of paper. Never split a heading
// across a reserved quotation, even if the total free height is sufficient.
type LineSize=number | {height:number;minY?:number};
const lineHeight=(line:LineSize)=>typeof line==="number"?line:line.height;
export function writingOffsets(heights:LineSize[],slots:number[]) {
  const offsets=fittingOffsets(heights,slots);
  return offsets.length===heights.length?offsets:null;
}

// When opening an existing page with different font metrics, keep the
// lines that fit visible. New edits still have to fit in full.
export function fittingOffsets(heights:LineSize[],slots:number[]) {
  let i=0,y=0;
  const offsets:number[]=[];
  for (const line of heights) {
    const height=lineHeight(line);
    if (typeof line!=="number") y=Math.max(y,line.minY??0);
    while (true) {
      while (i<slots.length && (slots[i]+1)*LINE_HEIGHT<=y) i++;
      if (i===slots.length) return offsets;
      y=Math.max(y,slots[i]*LINE_HEIGHT);
      const last=Math.ceil((y+height)/LINE_HEIGHT)-1;
      const j=i+last-slots[i];
      if (slots[j]===last) break;
      while (i+1<slots.length && slots[i+1]===slots[i]+1) i++;
      i++;
    }
    offsets.push(y);
    y+=height;
  }
  return offsets;
}

// Each part reserves a source line. Plan all leaves before mutating anything,
// so a full notebook cannot swallow the tail of a quotation or a desk card.
export function paginateCitation(pad:Notebook,c:Citation,start:number,anchor:ClipBox,lines:string[],
  textHeights:(leaf:NoteLeaf)=>LineSize[],inkAt:(n:number,box:ClipBox,ink:InkLine[])=>boolean,
  heights?:number[]) {
  const parts:CitationPart[]=[];
  let index=0,blocked=false;
  const {id,bookId,title,author,color,page}=c;
  for (let n=start;n<=NOTE_PAGES && index<lines.length;n++) {
    const leaf=pad.pages[n],others=placedQuotes(leaf).filter(item=>item.id!==id);
    const slots=writingRows({text:"",ink:[],citations:others});
    const notes=leaf?.text?textHeights(leaf):[];
    const spare=slots.length-Math.ceil(notes.reduce<number>((sum,h)=>sum+lineHeight(h),0)/LINE_HEIGHT);
    const sizes=[1];
    for (let i=index,total=0;i<lines.length && sizes.length<=NOTE_ROWS;i++) {
      total+=heights?.[i]??LINE_HEIGHT;
      sizes.push(Math.ceil(total/LINE_HEIGHT)+1);
    }
    const wanted=sizes.findLastIndex(size=>size<=spare);
    const first=n===start;
    const x=first?anchor.x:Math.round((TEXT_WIDTH-anchor.width)/2);
    let best:ClipBox|undefined,count=0;
    // Start exactly on the chosen row. Later pages use the first available
    // run that fits, or the longest clear run if another leaf is necessary.
    for (let row=first?Math.round(anchor.y/LINE_HEIGHT):0;row<NOTE_ROWS-1 && wanted>0;row++) {
      let lo=0,hi=Math.min(wanted,NOTE_ROWS-row-1);
      const box={x,y:row*LINE_HEIGHT,width:anchor.width,rows:0};
      while (lo<hi) {
        const mid=Math.ceil((lo+hi)/2);
        box.rows=sizes[mid];
        if (row+box.rows>NOTE_ROWS || others.some(item=>overlaps(item.box,box)) ||
            (leaf?.ink.length && inkAt(n,box,leaf.ink)) ||
            (notes.length && !writingOffsets(notes,slots.filter(s=>s<row || s>=row+box.rows))))
          hi=mid-1;
        else lo=mid;
      }
      if (lo>count) {best={...box};count=lo;}
      if (first || lo===wanted) break;
    }
    if (!best) {
      if (first) { blocked=wanted>0; break; }
      continue;
    }
    // Keep the last two lines together when this leaves at least two here.
    if (lines.length-index===count+1 && count>=3 && n<NOTE_PAGES && !pad.pages[n+1]) count--;
    best.rows=sizes[count];
    const chunk=lines.slice(index,index+count);
    const lineHeights=heights?.slice(index,index+count);
    const prior=parts.at(-1);
    if (prior) prior.clip.next=n;
    parts.push({n,clip:{id,bookId,title,author,color,page,box:best,lines:chunk,
      ...(c.sourceHash ? {sourceHash:c.sourceHash} : {}),
      ...(lineHeights?.some(h=>h!==LINE_HEIGHT)?{lineHeights}:{}),
      quote:first?c.quote:chunk.join(" "),rects:first?c.rects:[],from:first?undefined:start}});
    index+=chunk.length;
  }
  return {parts,blocked,full:!blocked && index<lines.length};
}

export function replaceCitation(pad:Notebook,id:string,parts:CitationPart[]) {
  const pages={...pad.pages};
  for (const [key,leaf] of Object.entries(pages)) {
    if (leaf.citations?.some(item=>item.id===id))
      pages[+key]={...leaf,citations:placedQuotes(leaf).filter(item=>item.id!==id)};
  }
  for (const {n,clip} of parts) {
    const leaf=pages[n]??{text:"",ink:[]};
    pages[n]={...leaf,citations:[...placedQuotes(leaf),clip]};
  }
  return {...pad,pages};
}
export type Volume = Point & { id: string; page: number; locked?: boolean; closed?: boolean; fresh?: boolean; morning?:BookPose };
export const propNames = ["lamp","plant","cup","ochre","teal","red","daisy","hat","cloth","pen"] as const;
export type PropName = typeof propNames[number];
export type PropPose = Point & { angle: number };
export type MorningLayout = {
  poses?: Partial<Record<PropName,PropPose>>;
  lit?: boolean;
  origin?: Point;
  pad?: Point;
  pile?: Point;
};
export type DeskState = {
  version: 2;
  id: string;
  camera: Camera;
  // Bottom to top. The topmost volume owns the live reader.
  others: Volume[];
  book: Volume | null;
  notebook?: Notebook;
  cards?: DeskCard[];
  morning?: MorningLayout;
};

export function newDesk(id = "main"): DeskState {
  return { version: 2, id, camera: overviewOrigin(), book: null, others: [] };
}

export const volumes = (d: DeskState) => d.book ? [...d.others, d.book] : d.others;
const bounded = (n: number, limit: number) => Number.isFinite(n) && Math.abs(n) <= limit;
export const bound = (n: number) => Math.max(-10, Math.min(10, n));

export const diary={size:.65,dx:-.47};
export function morningOrigin(d:DeskState): Point {
  // The active volume changes when a reference is consulted. The desk doesn't.
  const {x,y}=d.morning?.origin ?? (d.others.length ? null : d.book) ?? {x:0,y:0};
  return {x,y};
}

export const morningProps: Record<PropName,PropPose> = {
  lamp:{x:-1.282,y:.37,angle:.075}, plant:{x:-.60,y:1.045,angle:-.14},
  cup:{x:1.163,y:.945,angle:.04}, ochre:{x:2.095,y:1.125,angle:-.19},
  teal:{x:2.137,y:1.13,angle:-.208}, red:{x:2.16,y:1.15,angle:-.214},
  daisy:{x:2.015,y:-.59,angle:-.02}, hat:{x:2.65,y:-1.25,angle:-.16},
  cloth:{x:-1.026,y:-1.23,angle:-.51}, pen:{x:1.182,y:-.145,angle:.12}
};
export type BookPose=PropPose & {scale:number;height?:number};
type Footprint=Point & {w:number;h:number};

// A view of the saved desk, in page widths. The classic skin keeps its own
// full-size coordinates. Selection only swaps the contents of reading places.
export function morningPlan(d:DeskState, gatherCards=false) {
  const origin=morningOrigin(d), count=d.others.length;
  const at=(x:number,y:number)=>({x:bound(origin.x+x),y:bound(origin.y+y)});
  const books=new Map<string,BookPose>(),cards=new Map<string,Point>();
  const occupied:Footprint[]=[];
  const reserve=(p:Point,w:number,h:number)=>occupied.push({x:p.x,y:p.y,w,h});
  const free=(p:Point,w:number,h:number)=>occupied.every(q=>
    Math.abs(p.x-q.x)>=w+q.w+.035 || Math.abs(p.y-q.y)>=h+q.h+.035);
  const place=(v:Volume,p:Point,scale:number,angle:number)=>{
    books.set(v.id,{x:p.x,y:p.y,scale,angle});
    reserve(p,scale*1.115,scale*.815);
  };
  if(d.book?.morning) place(d.book,d.book.morning,1,.028);
  let pad=d.morning?.pad ?? at(d.book?1.855:0,.063);
  if(d.notebook?.visible && d.morning?.pad) reserve(pad,.733,.56);
  if(d.book && !books.has(d.book.id)){
    const seat=[origin,at(-2.32,0),at(0,-1.84),at(2.32,0)].find(p=>free(p,1.115,.815))
      ??vacant(occupied,origin);
    place(d.book,seat,1,.028);
  }
  if(d.notebook?.visible && !d.morning?.pad){
    // The straight inner edges of the diary and the main spread can sit closer
    // together than two angled reference volumes.
    pad=[pad,at(.63,-1.49),at(1.92,-1.49),at(0,1.72)].find(p=>free(p,.70,.56))
      ??vacant(occupied,origin);
    reserve(pad,.733,.56);
  }
  const props={...morningProps};
  // One permanent footprint, regardless of how many volumes are underneath.
  const pile=d.morning?.pile??at(2.16,1.205);
  const step=.095;
  reserve(pile,.5,.55);
  d.others.forEach((v,i)=>{
    const depth=Math.min(count-1-i,4);
    books.set(v.id,{x:pile.x-.026*depth,y:pile.y+.004*depth,scale:.59,
      angle:[-.185,.026,-.24,-.08,.057][depth],height:step*Math.max(0,Math.min(count,5)-1-depth)});
  });
  if(d.cards?.length){
    props.daisy={x:2.39,y:-.747,angle:-.18};
    props.hat={x:2.94,y:-1.42,angle:-.16};
  }
  const right=d.notebook?.pages[d.notebook.spread*2+2];
  const onPaper=d.notebook?.visible && !right?.text && !right?.ink?.length && !right?.citations?.length &&
    !d.notebook.marks?.some(mark=>mark.page===d.notebook!.spread*2+2);
  if(d.notebook?.visible && !onPaper) props.pen={x:2.74,y:-.02,angle:.26};
  for(const name of propNames) {
    if(name==="red" || name==="teal" || name==="ochre"){
      props[name]={...pile,angle:0};
      continue;
    }
    const p=props[name],saved=d.morning?.origin && d.morning.poses?.[name];
    props[name]=saved || (name==="pen" && onPaper ?
      {x:bound(pad.x+.263),y:bound(pad.y-.19),angle:.49} :
      {...at(p.x,p.y),angle:p.angle});
    const half= name==="hat" ? .76 : name==="cloth" ? .57 : name==="pen" ? .12 :
      name==="daisy" ? .16 : name==="lamp" ? .29 : name==="plant" || name==="cup" ? .21 : .55;
    reserve(props[name],half,name==="pen"?.31:Math.min(.45,half));
  }
  // A manual drop takes precedence over automatic spacing, even at the
  // edge of another object. Reserve these spots before seating classic cards.
  if(!gatherCards) for(const card of d.cards??[]) {
    if(card.morning) reserve(card.morning,.44,.25);
  }
  let slotCard=0;
  for(const card of d.cards??[]) {
    if(!gatherCards && card.morning) {
      cards.set(card.id,card.morning);
      continue;
    }
    let p:Point|undefined=!gatherCards && free(card,.44,.25)?{x:card.x,y:card.y}:undefined;
    while(!p && slotCard<72){
      const row=Math.ceil(slotCard/5),col=slotCard ? (slotCard-1)%5 : 0;
      slotCard++;
      const q=at(1.63-col*.956,-.842-row*.59);
      if(free(q,.44,.25)) p=q;
    }
    p??=vacant(occupied,origin);
    cards.set(card.id,p);
    reserve(p,.44,.25);
  }
  return {origin,pad,books,cards,props,pile};
}
export const morningPad=(d:DeskState)=>morningPlan(d).pad;
export function morningHome(d:DeskState,plan=morningPlan(d)):Camera {
  const {x,y}=plan.origin;
  let l=x-1.49,r=x+2.73,b=y-1.15,t=y+1.88;
  function include(p:Point,w:number,h:number) {
    l=Math.min(l,p.x-w);r=Math.max(r,p.x+w);b=Math.min(b,p.y-h);t=Math.max(t,p.y+h);
  }
  if(d.book) include(plan.books.get(d.book.id)!,1.18,.88);
  include(plan.pile,.50,.65);
  for(const p of plan.cards.values()) include(p,.5,.46);
  if(d.notebook?.visible) include(plan.pad,.79,.63);
  return {x:bound((l+r)/2),y:bound((b+t)/2),zoom:Math.max(.06,Math.min(.78,2.81/(r-l),(plan.cards.size?1.6:1.83)/(t-b)))};
}

// Only expand the useful part of the desk when there are objects out there.
// No free flight over metres of unoccupied wood on a single-book desk.
export function morningBounds(d:DeskState, points:Point[],plan=morningPlan(d)) {
  const {origin}=plan;
  let l=origin.x-1.45,r=origin.x+2.76,b=origin.y-1.28,t=origin.y+1.2;
  const include=(p:Point,w=0,h=w)=>{
    l=Math.min(l,p.x-w);r=Math.max(r,p.x+w);b=Math.min(b,p.y-h);t=Math.max(t,p.y+h);
  };
  points.forEach(p=>include(p));
  if(d.book) include(plan.books.get(d.book.id)!,1.12,.83);
  if(d.others.length) include(plan.pile,.49,.62);
  if(d.notebook?.visible) include(plan.pad,.74,.56);
  plan.cards.forEach(c=>include(c,.44,.25));
  const home=morningHome(d,plan);
  const zoom=Math.max(.06,Math.min(.575,2.5/(r-l),1.55/(t-b),home.zoom*.94));
  const all={x:bound((l+r)/2),y:bound((b+t)/2),zoom};
  const constrain=(camera:Camera):Camera=>{
    const z=Math.max(zoom,Math.min(1,camera.zoom));
    const ease=Math.min(1,(z-zoom)/Math.max(.001,home.zoom-zoom));
    const dx=Math.max((r-l)*.5*(1-zoom/z),Math.abs(home.x-all.x)*ease);
    const dy=Math.max((t-b)*.5*(1-zoom/z),Math.abs(home.y-all.y)*ease);
    return {zoom:z,x:bound(Math.max(all.x-dx,Math.min(all.x+dx,camera.x))),
      y:bound(Math.max(all.y-dy,Math.min(all.y+dy,camera.y)))};
  };
  return {all,constrain};
}

function checkFormats(text:string,formats?:NoteRun[]) {
  if (formats!==undefined) {
    if (!Array.isArray(formats) || formats.length>text.length) throw Error("Invalid text formatting");
    let end=0;
    for (const run of formats) {
      if (!run || !Number.isInteger(run.start) || run.start<end || !Number.isInteger(run.end) ||
          run.end<=run.start || run.end>text.length || (!run.font && !run.textColor && !run.size && !noteMarks.some(k=>run[k])) ||
          noteMarks.some(k=>run[k]!==undefined && typeof run[k]!=="boolean") ||
          (run.size!==undefined && (!Number.isInteger(run.size) || run.size<MIN_NOTE_SIZE || run.size>MAX_NOTE_SIZE)) ||
          (run.font!==undefined && (typeof run.font!=="string" || !Object.hasOwn(notebookFonts,run.font))) ||
          (run.textColor!==undefined && (typeof run.textColor!=="string" || !/^#[\da-f]{6}$/i.test(run.textColor))))
        throw Error("Invalid text formatting");
      end=run.end;
    }
  }
}

export function checkDesk(value: unknown): asserts value is DeskState {
  const d = value as DeskState;
  if (d?.version !== 2 || typeof d.id !== "string" || !/^[\w-]{1,64}$/.test(d.id) || !Array.isArray(d.others) ||
      !(Number.isFinite(d.camera?.zoom) && d.camera.zoom >= .06 && d.camera.zoom <= 1) ||
      !bounded(d.camera.x, 10) || !bounded(d.camera.y, 10) ||
      (!d.book && (d.book !== null || d.others.length))) throw Error("Invalid desk");
  if (d.morning !== undefined) {
    const m = d.morning;
    for(const p of [m?.origin,m?.pad,m?.pile])
      if(p!==undefined && (!p || !bounded(p.x,10) || !bounded(p.y,10))) throw Error("Invalid desk anchor");
    if (!m || typeof m !== "object" || Array.isArray(m) ||
        (m.lit !== undefined && typeof m.lit !== "boolean") ||
        (m.poses !== undefined && (!m.poses || typeof m.poses !== "object" || Array.isArray(m.poses))))
      throw Error("Invalid desk layout");
    for (const [name,p] of Object.entries(m.poses ?? {})) {
      if (!propNames.includes(name as PropName) || !p || !bounded(p.x,10) || !bounded(p.y,10) || !bounded(p.angle,Math.PI*2))
        throw Error("Invalid desk object");
    }
  }
  const ids = new Set<string>();
  const clipIds=new Set<string>();
  function checkCitation(c:Citation,continuation=false) {
    if (!c || typeof c.id!=="string" || !c.id || c.id.length>256 || clipIds.has(c.id)!==continuation ||
        !(c.bookId===null || (typeof c.bookId==="string" && c.bookId && c.bookId.length<=256)) ||
        (c.sourceHash!==undefined && (typeof c.sourceHash!=="string" || !/^[a-f0-9]{64}$/i.test(c.sourceHash))) ||
        typeof c.title!=="string" || typeof c.author!=="string" || typeof c.quote!=="string" || !c.quote.trim() ||
        !Number.isSafeInteger(c.page) || c.page<1 || typeof c.color!=="string" || !/^#[0-9a-f]{6}$/i.test(c.color) ||
        !Array.isArray(c.rects) || c.rects.some(r=>!Array.isArray(r) || r.length!==4 ||
          r.some(v=>!bounded(v,2)) || r[2]<0 || r[3]<0)) throw Error("Invalid citation");
    clipIds.add(c.id);
  }
  if (d.cards!==undefined) {
    if (!Array.isArray(d.cards)) throw Error("Invalid cards");
    for (const card of d.cards) {
      checkCitation(card);
      if (!bounded(card.x,10) || !bounded(card.y,10) ||
          (card.morning!==undefined && (!card.morning || !bounded(card.morning.x,10) || !bounded(card.morning.y,10))))
        throw Error("Invalid card position");
    }
  }
  const pad = d.notebook;
  if (pad !== undefined) {
    const pending=new Map<string,{n:number;head:number;source:NoteCitation}>();
    if (!pad || !bounded(pad.x,10) || !bounded(pad.y,10) || typeof pad.visible !== "boolean" ||
        (pad.font!==undefined && (typeof pad.font!=="string" || !Object.hasOwn(notebookFonts,pad.font))) ||
        (pad.textColor!==undefined && (typeof pad.textColor!=="string" || !/^#[0-9a-f]{6}$/i.test(pad.textColor))) ||
        !Number.isInteger(pad.spread) || pad.spread < 0 || pad.spread >= NOTE_PAGES/2 ||
        !pad.pages || typeof pad.pages !== "object" || Array.isArray(pad.pages)) throw Error("Invalid notebook");
    if (pad.marks!==undefined) {
      if (!Array.isArray(pad.marks)) throw Error("Invalid notebook marks");
      const markIds=new Set<string>(),bookmarks=new Set<number>();
      for (const mark of pad.marks) {
        if (!mark || typeof mark.id!=="string" || !mark.id || mark.id.length>256 || markIds.has(mark.id) ||
            !Number.isInteger(mark.page) || mark.page<1 || mark.page>NOTE_PAGES ||
            typeof mark.color!=="string" || !/^#[0-9a-f]{6}$/i.test(mark.color) ||
            typeof mark.createdAt!=="string" || !Number.isFinite(Date.parse(mark.createdAt)) ||
            !mark.data || typeof mark.data!=="object" || Array.isArray(mark.data)) throw Error("Invalid notebook mark");
        markIds.add(mark.id);
        if (mark.type==="bookmark" && !bookmarks.has(mark.page) && !Object.keys(mark.data).length) {
          bookmarks.add(mark.page);
        } else if (mark.type==="note") {
          const {x,y,text}=mark.data;
          if (!bounded(x,1) || x<0 || !bounded(y,1) || y<0 || typeof text!=="string" ||
              !text.trim() || text.length>5000) throw Error("Invalid notebook note");
        } else throw Error("Invalid notebook mark type or duplicate bookmark");
      }
    }
    for (const [key,leaf] of Object.entries(pad.pages)) {
      if (!/^[1-9]\d?$/.test(key) || Number(key)>NOTE_PAGES || typeof leaf?.text !== "string" ||
          leaf.text.length>2500 || !Array.isArray(leaf.ink)) throw Error("Invalid notebook page");
      checkFormats(leaf.text,leaf.formats);
      if (leaf.positions!==undefined) {
        if (!Array.isArray(leaf.positions) || leaf.positions.length>NOTE_ROWS) throw Error("Invalid notebook positions");
        let last=-1;
        for (const p of leaf.positions) {
          if (!p || !Number.isInteger(p.start) || p.start<=last || p.start>leaf.text.length ||
              (p.start>0 && leaf.text[p.start-1]!=="\n") || !Number.isInteger(p.row) || p.row<0 || p.row>=NOTE_ROWS ||
              !Number.isFinite(p.x) || p.x<0 || p.x>=TEXT_WIDTH) throw Error("Invalid notebook position");
          last=p.start;
        }
      }
      if (leaf.citations!==undefined) {
        if (!Array.isArray(leaf.citations) || leaf.citations.length>NOTE_ROWS/2) throw Error("Invalid citations");
        for (const c of leaf.citations) {
          const follow=pending.get(c?.id);
          checkCitation(c,c.from!==undefined);
          checkFormats(c.quote,c.formats);
          if (c.from!==undefined) {
            if (!follow || follow.n!==+key || follow.head!==c.from || follow.source.page!==c.page ||
                follow.source.bookId!==c.bookId || follow.source.box?.width!==c.box?.width)
              throw Error("Invalid continuation");
            pending.delete(c.id);
          }
          if (c.lines!==undefined || c.from!==undefined || c.next!==undefined || c.lineHeights!==undefined) {
            if (c.lineHeights!==undefined && (!Array.isArray(c.lineHeights) || c.lineHeights.length!==c.lines?.length ||
                c.lineHeights.some(h=>!Number.isInteger(h) || h<LINE_HEIGHT || h>2*LINE_HEIGHT))) throw Error("Invalid quotation height");
            const rows=c.lineHeights?Math.ceil(c.lineHeights.reduce((sum,h)=>sum+h,0)/LINE_HEIGHT):c.lines?.length;
            if (!Array.isArray(c.lines) || !rows || rows+1!==c.box?.rows ||
                c.lines.some(line=>typeof line!=="string" || !line.trim())) throw Error("Invalid quotation lines");
          }
          if (c.next!==undefined) {
            if (!Number.isInteger(c.next) || c.next<=+key || c.next>NOTE_PAGES) throw Error("Invalid next page");
            pending.set(c.id,{n:c.next,head:c.from??+key,source:follow?.source??c});
          }
        }
        const clips=placedQuotes(leaf);
        clips.forEach(({box},i)=>{
          if ((box.rows!==undefined && (!Number.isInteger(box.rows) || box.rows<2 || box.rows>NOTE_ROWS)) ||
              !bounded(box.width,TEXT_WIDTH) || box.width<360 || !bounded(box.x,TEXT_WIDTH-box.width) ||
              !bounded(box.y,TEXT_HEIGHT-clipHeight(box)) || box.x<0 || box.y<0 ||
              clips.slice(0,i).some(other=>overlaps(box,other.box))) throw Error("Invalid citation position");
        });
      }
      for (const line of leaf.ink) {
        if (typeof line?.color !== "string" || !/^#[0-9a-f]{6}$/i.test(line.color) ||
            !(line.width>0 && bounded(line.width,.1)) || !Array.isArray(line.points) ||
            line.points.length<2 || line.points.length%2 || line.points.some(n => !bounded(n,1) || n<0)) throw Error("Invalid notebook stroke");
      }
    }
    if (pending.size) throw Error("Missing continuation");
  }
  for (const v of volumes(d)) {
    if (typeof v?.id !== "string" || !v.id || v.id.length > 256 || ids.has(v.id) ||
        !Number.isSafeInteger(v.page) || v.page < 1 || !bounded(v.x,10) || !bounded(v.y,10) ||
        (v.morning!==undefined && (!v.morning || !bounded(v.morning.x,10) || !bounded(v.morning.y,10) ||
          !bounded(v.morning.angle,Math.PI*2) || !bounded(v.morning.scale,1) || v.morning.scale<=0)) ||
        [v.locked,v.closed,v.fresh].some(flag => flag !== undefined && typeof flag !== "boolean"))
      throw Error("Invalid desk volume");
    ids.add(v.id);
  }
}

export function decodeDesk(value: unknown): DeskState {
  const d = value as { version?: number; book?: Volume | null };
  const state = d?.version === 1 ? { ...d, version: 2, others: [],
    book: d.book && { ...d.book, x: 0, y: 0 } } : value;
  checkDesk(state);
  return state;
}

// Names belong to the collection, outside the layout's undo history.
export type DeskCollection = {
  version: 3;
  activeId: string;
  desks: { name?: string; state: DeskState }[];
};
export const DESK_NAME_LIMIT = 80;
export const hasDeskContent = (data?: DeskCollection | null) =>
  !!data?.desks.some(({ name, state }) => name || state.notebook || state.cards?.length || state.morning);

export function decodeDesks(value: unknown): DeskCollection {
  const data = value as DeskCollection;
  if (data?.version !== 3) {
    const state = decodeDesk(value);
    if (state.id !== "main") throw Error("Invalid legacy desk");
    return { version: 3, activeId: state.id, desks: [{ state }] };
  }
  if (!Array.isArray(data.desks)) throw Error("Invalid desks");
  const ids = new Set<string>();
  for (const { name, state } of data.desks) {
    checkDesk(state);
    if (ids.has(state.id) || (name === undefined ? state.id !== "main" :
        typeof name !== "string" || !name.trim() || name.length > DESK_NAME_LIMIT))
      throw Error("Invalid desk entry");
    ids.add(state.id);
  }
  if (!ids.has("main") || !ids.has(data.activeId)) throw Error("Missing desk");
  return data;
}

export function mapDesks(data: DeskCollection, update: (state: DeskState) => DeskState): DeskCollection {
  return { ...data, desks: data.desks.map(entry => ({ ...entry, state: update(entry.state) })) };
}

// Restore is additive. Even the default desk can contain work newer than the archive.
export function mergeDesks(local: DeskCollection | null, archive: DeskCollection, defaultName: string) {
  if (!local) return archive;
  const desks = [...local.desks];
  const names = new Set(desks.map(d => (d.name ?? defaultName).trim().toLowerCase()));
  const content = (state: DeskState) => JSON.stringify({ ...state, id: "" });
  for (const entry of archive.desks) {
    const sameId = desks.some(d => d.state.id === entry.state.id);
    const label = entry.name ?? defaultName;
    if (sameId && desks.some(d => content(d.state) === content(entry.state))) continue;
    let name = label;
    for (let i = 2; names.has(name.trim().toLowerCase()); i++) {
      const suffix = " (" + i + ")";
      name = label.slice(0, DESK_NAME_LIMIT - suffix.length).trimEnd() + suffix;
    }
    names.add(name.trim().toLowerCase());
    desks.push({ name, state: sameId ? { ...entry.state, id: crypto.randomUUID() } : entry.state });
  }
  return { ...local, desks };
}

export function deskPositions(data?: DeskCollection) {
  const positions = new Map<string, number>();
  for (const { state } of data?.desks ?? []) {
    for (const { id, page } of volumes(state)) positions.set(id, Math.max(page, positions.get(id) ?? 0));
  }
  return positions;
}

export function savesReadingPosition(onDesk: boolean, overview: boolean) {
  return !onDesk || !overview;
}

export function stack(d: DeskState, items: Volume[]): DeskState {
  return { ...d, others: items.slice(0,-1), book: items.at(-1) ?? null };
}

export function remapDesk(desk: DeskState, ids: Map<string, string>): DeskState {
  const items = new Map<string,Volume>();
  for (const v of volumes(desk)) {
    const id = ids.get(v.id);
    if (id) {
      items.delete(id);
      items.set(id, { ...v, id });
    }
  }
  // A missing source must not navigate to a different book with the same local ID.
  return mapCitations(stack(desk,[...items.values()]), c=>({...c,bookId:c.bookId ? ids.get(c.bookId)??null : null}));
}

export function mapCitations(desk:DeskState,relink:<T extends Citation>(c:T)=>T) {
  const next={...desk};
  if (desk.cards) next.cards=desk.cards.map(relink);
  if (desk.notebook) {
    const pages={...desk.notebook.pages};
    for (const [n,leaf] of Object.entries(pages)) {
      if (leaf.citations) pages[+n]={...leaf,citations:leaf.citations.map(relink)};
    }
    next.notebook={...desk.notebook,pages};
  }
  return next;
}

export function fitDesk(items: Point[], aspect: number): Camera {
  if (!items.length) return overviewOrigin();
  const xs = items.map(v => v.x), ys = items.map(v => v.y);
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.max(...ys), b = Math.min(...ys);
  const zoom = Math.max(.06, Math.min(.78, 1.53 / (t-b+1.88), 1.53 * aspect / (r-l+2.44)));
  return { x: (l+r)/2, y: (b+t)/2, zoom };
}

export function surfaces(d: DeskState): Point[] {
  return [...volumes(d),...(d.notebook?.visible?[d.notebook]:[]),...(d.cards??[])];
}

export function vacant(items: Point[], origin: Point): Point & { fresh?: boolean } {
  for (let ring=0; ring<=10; ring++) {
    for (let offset=0; offset<=ring*2; offset++) {
      const row = offset % 2 ? -Math.ceil(offset/2) : offset/2;
      for (let col=ring; col>=-ring; col--) {
        if (Math.max(Math.abs(col), Math.abs(row)) !== ring) continue;
        const x = origin.x + col * 2.36, y = origin.y + row * 1.94;
        if (!bounded(x,10) || !bounded(y,10)) continue;
        if (items.every(v => Math.abs(x-v.x)>=2.25 || Math.abs(y-v.y)>=1.85)) return { x, y };
      }
    }
  }
  return { x: 9, y: -9, fresh: true };
}

export function takeBook(d: DeskState, id: string, page: number, aspect: number): DeskState {
  const previous = volumes(d);
  const existing = previous.find(v => v.id === id);
  const position = existing ?? vacant(surfaces(d), d.book ?? { x: 0, y: 0 });
  const book = { ...position, id, page, closed: false };
  const nearby = d.book && !existing ? [book,d.book] : [book];
  if (d.notebook?.visible) nearby.push({ ...book,x:d.notebook.x,y:d.notebook.y });
  return { ...d, others: previous.filter(v => v.id !== id), book,
    camera: existing && existing === d.book ? d.camera : fitDesk(nearby, aspect) };
}

// Exchange the reading position and exactly one level of the stack.
// The page, pin and classic coordinates travel with each document.
export function exchangeMorningBooks(d:DeskState,id:string,page:number):DeskState|undefined {
  const active=d.book, selected=d.others.find(v=>v.id===id);
  if(!active || !selected) return;
  const book={...selected,page,closed:false,morning:active.morning};
  const others=d.others.map(v=>v===selected ? {...active,morning:undefined} : v);
  return {...d,book,others};
}

export function arrange(d: DeskState, aspect: number) {
  const all = volumes(d);
  const placed: Point[] = all.filter(v => v.locked);
  if (d.notebook?.visible) placed.push(d.notebook);
  const columns = Math.max(1,Math.ceil(Math.sqrt(all.length * aspect / 1.25)));
  const origin = { x: -Math.min(8,(columns-1)*1.18), y: Math.min(8,(Math.ceil(all.length/columns)-1)*.97) };
  let i = 0;
  const items = all.map(v => {
    if (v.locked) return v;
    const p = vacant(placed,{ x: origin.x + (i%columns)*2.36, y: origin.y - Math.floor(i/columns)*1.94 });
    i++;
    const next = { ...v, fresh:false, ...p };
    placed.push(next);
    return next;
  });
  const next = stack(d,items);
  return { ...next, camera: fitDesk(surfaces(next),aspect) };
}
