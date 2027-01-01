import type { NoteLeaf, NotePosition } from "@/lib/client/deskState";
import { DEFAULT_INK, TEXT_WIDTH, TEXT_HEIGHT, LINE_HEIGHT, noteFont, quoteFont, styledFont, fittingOffsets, type NoteRun, type NotebookStyle } from "@/lib/client/deskState";

type Piece={start:number;text:string;x:number;width:number;font:string;ink:string;underline:number};
type Row={start:number;end:number;pieces:Piece[];x:number;width:number;height:number;y:number;minY:number};
export function positionRows(rows:Row[],slots:number[]) {
  const offsets=fittingOffsets(rows,slots);
  rows.forEach((row,i)=>{row.y=offsets[i]??TEXT_HEIGHT;});
  return offsets.length===rows.length;
}
export const baseline=(height:number)=>Math.round(height*28/LINE_HEIGHT);
const graphemes=new Intl.Segmenter(undefined,{granularity:"grapheme"});

// One layout for the live editor, the 3D paper, selection hit-testing and
// the space calculation used when dropping an excerpt onto a written page.
export function pageRows(ctx:CanvasRenderingContext2D,leaf:Pick<NoteLeaf,"text"|"formats"|"positions">,base:NotebookStyle) {
  return noteRows(ctx,leaf.text,base,leaf.formats,TEXT_WIDTH,false,leaf.positions);
}
export function noteRows(ctx:CanvasRenderingContext2D,text:string,base:NotebookStyle,runs:NoteRun[]=[],limit=TEXT_WIDTH,quote=false,positions:NotePosition[]=[]) {
  const result:Row[]=[];
  let ri=0,start=0,indent=0,minY=0;
  function measure(end:number) {
    const pieces:Piece[]=[];
    let x=indent,pos=start,height=LINE_HEIGHT;
    for (let i=ri;pos<end;) {
      const run=runs[i];
      if (run && run.end<=pos) {i++;continue;}
      const active=run && run.start<=pos;
      const to=Math.min(end,active?run.end:run?.start??end);
      const normal=styledFont((quote?quoteFont:noteFont)((active?run.font:undefined)??base.font),active?run:undefined);
      const scale=(active && run.size?run.size:100)/100;
      const font=scale===1?normal:normal.replace(/(\d+)px/,(_,px)=>Number(px)*scale+"px");
      height=Math.max(height,Math.ceil(LINE_HEIGHT*scale));
      const ink=(active?run.textColor:undefined)??base.textColor??DEFAULT_INK;
      const s=text.slice(pos,to);
      ctx.font=font;
      const width=ctx.measureText(s).width;
      pieces.push({start:pos,text:s,x,width,font,ink,underline:active && run.underline?scale:0});
      x+=width;
      pos=to;
      if (x>limit) break;
    }
    return {start,end,x:indent,width:x,pieces,height,y:0,minY};
  }
  for (const paragraph of text.split("\n")) {
    const position=positions.find(p=>p.start===start);
    indent=position?.x??0;
    minY=(position?.row??0)*LINE_HEIGHT;
    const stop=start+paragraph.length;
    const ends=Array.from(graphemes.segment(paragraph),g=>start+g.index+g.segment.length);
    let first=0;
    do {
      while (runs[ri]?.end<=start) ri++;
      let row=measure(stop);
      if (row.width>limit) {
        let lo=first,hi=ends.length-1;
        while (lo<hi) {
          const mid=Math.ceil((lo+hi)/2);
          if (measure(ends[mid]).width<=limit) lo=mid;
          else hi=mid-1;
        }
        if (ends[lo]<stop && text[ends[lo]]===" ") {
          // The word fits exactly. Consume its trailing break space without
          // moving the whole word to the next line.
          row=measure(ends[lo]);
          first=lo+2;
          row.end=ends[first-1];
        } else {
          let cut=lo;
          while (cut>=first && !/\s/.test(text[ends[cut]-1])) cut--;
          first=(cut>first?cut:lo)+1;
          row=measure(ends[first-1]);
        }
      }
      result.push(row);
      indent=minY=0;
      start=row.end;
    } while (start<stop);
    start=stop+1;
  }
  return result;
}

export function drawRow(ctx:CanvasRenderingContext2D,row:Row,x:number,y:number) {
  const line=y+baseline(row.height);
  for (const piece of row.pieces) {
    ctx.font=piece.font;
    ctx.fillStyle=piece.ink;
    ctx.fillText(piece.text,x+piece.x,line);
    if (piece.underline) ctx.fillRect(x+piece.x,line+5*piece.underline,piece.width,1.6*piece.underline);
  }
}

export function rowX(ctx:CanvasRenderingContext2D,row:Row,index:number) {
  if (index<=row.start) return row.x;
  const p=row.pieces.find(item=>index<item.start+item.text.length);
  if (!p) return row.width;
  ctx.font=p.font;
  return p.x+ctx.measureText(p.text.slice(0,index-p.start)).width;
}

export function rowIndex(ctx:CanvasRenderingContext2D,row:Row,x:number) {
  const p=row.pieces.find(item=>item.x+item.width>x);
  if (!p) return row.end;
  let left=p.x;
  ctx.font=p.font;
  for (const {index,segment} of graphemes.segment(p.text)) {
    const right=p.x+ctx.measureText(p.text.slice(0,index+segment.length)).width;
    if (x<(left+right)/2) return p.start+index;
    left=right;
  }
  return p.start+p.text.length;
}
