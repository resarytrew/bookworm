import { translate as tr } from "@/lib/client/i18n";
import { LINE_HEIGHT, DEFAULT_INK, type CitationPart, type NoteCitation, type NotebookFont, type NotebookStyle, quoteFont } from "@/lib/client/deskState";
import { sliceFormats } from "@/lib/client/noteFormats";
import { baseline, drawRow, noteRows } from "./notebookText";

function fit(ctx:CanvasRenderingContext2D,text:string,max:number,suffix="…") {
  let s=text.slice(0,160);
  if (s===text && ctx.measureText(s).width<=max) return s;
  while (s && ctx.measureText(s+suffix).width>max) s=s.slice(0,-1);
  return s.trimEnd()+suffix;
}

// Preserve paragraph boundaries. A long token (URL, CJK text) can span lines
// without losing characters or splitting a surrogate pair.
export type QuoteLayout={lines:string[];heights?:number[]};
export function quoteLines(ctx:CanvasRenderingContext2D,c:NoteCitation,w:number,card=false,font?:NotebookFont):QuoteLayout {
  if (!card && c.formats?.length) {
    const text="«"+c.quote+"»";
    const runs=sliceFormats(c.formats,0,c.quote.length,1);
    const rows=noteRows(ctx,text,{font},runs,w-16,true).filter(row=>text.slice(row.start,row.end).trim());
    return {lines:rows.map(row=>text.slice(row.start,row.end).trim()),heights:rows.map(row=>row.height)};
  }
  ctx.font=card?'39px Georgia, serif':quoteFont(font);
  const rows:string[]=[];
  const max=w-(card?72:16);
  const paragraphs=("«"+c.quote.trim()+"»").split(/\r?\n+/);
  for (const paragraph of paragraphs) {
    let line="";
    for (let word of paragraph.trim().split(/\s+/)) {
      if (!word) continue;
      const combined=line?line+" "+word:word;
      if (ctx.measureText(combined).width<=max) {
        line=combined;
        continue;
      }
      if (line) rows.push(line);
      if (card && rows.length>=6) return {lines:rows};
      if (ctx.measureText(word).width>max) {
        let run="";
        for (const {segment} of new Intl.Segmenter().segment(word)) {
          if (run && ctx.measureText(run+segment).width>max) {
            rows.push(run);
            run="";
          }
          run+=segment;
        }
        word=run;
      }
      line=word;
    }
    if (line) rows.push(line);
  }
  return {lines:rows};
}

// The head owns the original selection offsets. Rebase them onto the text of
// each continuation after every reflow, even when a word crosses a page.
export function formatParts(source:NoteCitation,parts:CitationPart[]) {
  if (!source.formats?.length || !parts.length) return;
  parts[0].clip.formats=source.formats;
  const text="«"+source.quote+"»";
  let at=0;
  for (const {clip} of parts) {
    let offset=0;
    for (const line of clip.lines) {
      const pos=text.indexOf(line,at);
      if (clip.from) {
        const local=sliceFormats(source.formats,pos-1,pos-1+line.length,offset);
        if (local.length) (clip.formats??=[]).push(...local);
        offset+=line.length+1;
      }
      at=pos+line.length;
    }
  }
}

export function nextLabel(ctx:CanvasRenderingContext2D,n:number) {
  ctx.font="bold 23px Georgia";
  const label=tr("Далее · {0}",n)+" →";
  return {label,width:ctx.measureText(label).width};
}

function highlight(ctx:CanvasRenderingContext2D,color:string,y:number,width:number,height=LINE_HEIGHT) {
  ctx.save();
  ctx.translate(0,y);
  ctx.scale(1,height/LINE_HEIGHT);
  ctx.globalCompositeOperation="multiply";
  ctx.fillStyle=color;
  ctx.globalAlpha=.52;
  ctx.beginPath();
  ctx.moveTo(4,-21);
  ctx.lineTo(width+15,-21);
  ctx.lineTo(width+12,5);
  ctx.lineTo(1,5);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha=.18;
  ctx.fillRect(4,-21,width+9,2);
  ctx.restore();
}

// Only loose cards have paper of their own. Notebook ink sits on the actual grid.
export function paintCitation(ctx:CanvasRenderingContext2D,c:NoteCitation,x:number,y:number,w:number,h:number,card=false,{font,textColor}:NotebookStyle={}) {
  ctx.save();
  ctx.translate(x,y);
  if (card) {
    ctx.beginPath();
    ctx.roundRect(0,0,w,h,12);
    ctx.clip();
    ctx.fillStyle="#fffae7";
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle=c.color;
    ctx.globalAlpha=.17;
    ctx.fillRect(0,0,w,h);
    ctx.globalAlpha=1;
    ctx.fillRect(0,0,w,15);
    ctx.fillStyle="#8d755850";
    ctx.fillRect(36,h-86,w-72,1.5);
  }
  const margin=card?36:8;
  const limit=card?6:Math.round((h+5)/LINE_HEIGHT)-1;
  const all=(!card && c.lines) || quoteLines(ctx,c,w,card,font).lines;
  const rows=all.slice(0,limit);
  if (!card) ctx.font=quoteFont(font);
  if (all.length>limit || (card && !rows.at(-1)?.endsWith("»"))) {
    rows[limit-1]=fit(ctx,rows[limit-1]+"…»",w-margin*2,"…»");
  }
  ctx.fillStyle=card?"#192532":textColor??DEFAULT_INK;
  let cursor=0,top=0;
  const original=c.from?c.quote:"«"+c.quote+"»";
  rows.forEach((part,i)=>{
    const height=c.lineHeights?.[i]??LINE_HEIGHT;
    const y=top;
    top+=height;
    const lineY=card?75+i*47:y+baseline(height);
    if (!card && c.formats?.length) {
      const start=original.indexOf(part,cursor);
      cursor=start+part.length;
      const offset=c.from?start:start-1;
      const runs=sliceFormats(c.formats,offset,offset+part.length);
      const row=noteRows(ctx,part,{font,textColor},runs,Infinity,true)[0];
      highlight(ctx,c.color,lineY,Math.min(w-16,row.width),height);
      drawRow(ctx,row,margin,y);
      return;
    }
    if (!card) highlight(ctx,c.color,lineY,Math.min(w-16,ctx.measureText(part).width));
    ctx.fillText(part,margin,lineY,w-2*margin);
  });
  const footer=card?h-30:h-5;
  ctx.fillStyle="#153b51";
  const pageFont=card?"bold 33px Arial":"bold 23px Georgia";
  ctx.font=pageFont;
  const label=tr("Стр. {0}",c.page)+" ↗";
  const labelWidth=ctx.measureText(label).width;
  const next=!card && c.next?nextLabel(ctx,c.next):undefined;
  if (next) ctx.fillText(next.label,w-margin-next.width,footer);
  ctx.font=card?"33px Georgia":"italic 23px Georgia";
  const title=fit(ctx,c.title,w-2*margin-labelWidth-18-(next?next.width+20:0));
  ctx.fillText(title,margin,footer);
  const labelX=card?w-margin-labelWidth:margin+ctx.measureText(title).width+18;
  ctx.font=pageFont;
  ctx.fillText(label,labelX,footer);
  ctx.restore();
}
