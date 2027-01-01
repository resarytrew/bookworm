import { makeCanvas } from "@/lib/client/textures";
import { translate as tr } from "@/lib/client/i18n";
import { editFormats, formatRange, placeText, selectionStyle, sliceFormats, styleAt, type PaperCaret } from "@/lib/client/noteFormats";
import type { DeskSession } from "@/lib/client/deskSession";
import { NOTE_ROWS, NOTE_PAGES, DEFAULT_INK, fittingOffsets, writingRows, type NotebookStyle, type NoteRun, type NoteLeaf, type NotePosition } from "@/lib/client/deskState";
import { STEP, WIDTH } from "./notebookPaper";
import { drawRow, pageRows, positionRows, rowIndex, rowX } from "./notebookText";

type Snapshot={text:string;formats:NoteRun[];positions:NotePosition[];spot?:PaperCaret;start:number;end:number;additional?:Record<number,NoteLeaf|undefined>};

// The textarea handles input, clipboard and IME. Project glyphs and selection
// onto the very same rows that the notebook texture will use after blur.
export function notebookEditor(el:HTMLTextAreaElement,slots:number[],point:(e:PointerEvent)=>{x:number;y:number},
  desk:DeskSession,n:number,follow:()=>void) {
  const base=desk.initial.notebook!;
  const height=NOTE_ROWS*STEP;
  const canvas=makeCanvas(WIDTH*2,height*2);
  canvas.style.cssText="position:absolute;left:0;top:0;z-index:2;pointer-events:none;transform-origin:top left;width:"+WIDTH+"px;height:"+height+"px";
  el.after(canvas);
  const ctx=canvas.getContext("2d")!;
  ctx.scale(2,2);
  el.style.opacity="0";
  el.style.height=height+"px";
  el.style.clipPath='path("'+slots.map(i=>"M0 "+i*STEP+"h"+WIDTH+"v"+STEP+"H0Z").join(" ")+'")';
  let text=el.value,formats=base.pages[n]?.formats??[];
  let positions=base.pages[n]?.positions??[],spot:PaperCaret|undefined;
  let rows=pageRows(ctx,{text,formats,positions},base);
  positionRows(rows,slots);
  let typing:{at:number;style:NotebookStyle}|undefined;
  const undo:Snapshot[]=[],redo:Snapshot[]=[];
  const snapshot=()=>({text,formats,positions,spot,start:el.selectionStart,end:el.selectionEnd});
  let before:Snapshot|undefined,held:Snapshot|undefined;
  function selection() {
    return held??snapshot();
  }
  function current() {
    const {start,end}=selection();
    if (typing && (typing.at!==start || start!==end)) typing=undefined;
    return typing?.style??selectionStyle(formats,start,end);
  }
  function caret() {
    const {start,end}=selection();
    const at=el.selectionDirection==="backward"?start:end;
    const i=rows.findLastIndex(row=>row.start<=at);
    if (spot && start===spot.start && start===end) return {i,x:spot.x,y:spot.row*STEP,height:STEP};
    return {i,x:rowX(ctx,rows[i],at),y:rows[i].y,height:rows[i].height};
  }
  function render() {
    if (!el.isConnected) return;
    ctx.clearRect(0,0,WIDTH,height);
    const {start,end}=selection();
    if (spot && (start!==end || start!==spot.start)) spot=undefined;
    for (const row of rows) {
      const y=row.y;
      if (end>row.start && start<row.end) {
        const x=rowX(ctx,row,start);
        ctx.fillStyle="#467abb55";
        ctx.fillRect(x,y,rowX(ctx,row,end)-x,row.height);
      }
      drawRow(ctx,row,0,y);
    }
    const style=current();
    if (start===end) {
      const {x,y,height}=caret();
      ctx.fillStyle=style.textColor??base.textColor??DEFAULT_INK;
      ctx.fillRect(Math.min(x,WIDTH-2),y+2,2,height-4);
    }
    desk.setSelection({...style,selected:start!==end,font:style.font??base.font??"georgia",
      size:style.size??100,textColor:style.textColor??base.textColor??DEFAULT_INK,apply,hold,resume});
  }
  function hold() { held=snapshot(); }
  function resume() {
    if (!el.isConnected || !held) return;
    const {start,end}=held;
    held=undefined;
    el.focus({preventScroll:true});
    el.setSelectionRange(start,end,el.selectionDirection);
    render();
  }
  function commit(next:Snapshot,prev?:Snapshot) {
    if (next.text.length>2500) return false;
    const layout=pageRows(ctx,next,base);
    if (!positionRows(layout,slots)) return false;
    if (prev) {
      undo.push(prev);
      if (undo.length>100) undo.shift();
      redo.length=0;
    }
    rows=layout;
    text=next.text;
    formats=next.formats;
    positions=next.positions;
    spot=next.spot;
    if (el.value!==text) el.value=text;
    if (next.start!==el.selectionStart || next.end!==el.selectionEnd) el.setSelectionRange(next.start,next.end);
    el.setCustomValidity("");
    desk.writePage(n,{text,formats:formats.length?formats:undefined,positions:positions.length?positions:undefined},next.additional);
    render();
    follow();
    return true;
  }
  function apply(style:NotebookStyle) {
    if (!el.isConnected) return false;
    const prev=selection();
    if (prev.start===prev.end) {
      typing={at:prev.start,style:{...current(),...style}};
      render();
      return true;
    }
    const ok=commit({...prev,formats:formatRange(formats,prev.start,prev.end,style)},prev);
    if (!ok && !held) {
      el.setCustomValidity(tr("Страница заполнена"));
      el.reportValidity();
    }
    return ok;
  }
  el.onbeforeinput=e=>{
    before=undefined;
    if (spot?.separator && e.inputType.startsWith("delete")) {
      // A backspace on blank paper must never erase a different entry.
      e.preventDefault();
      return;
    }
    before=snapshot();
  };
  // Plan every page before changing any of them. Leave occupied leaves intact.
  el.onpaste=e=>{
    const value=e.clipboardData?.getData("text/plain").replace(/\r\n?/g,"\n");
    if (!value) return;
    const prev:Snapshot=snapshot();
    const {text:all,positions:placed,advance}=placeText(positions,text,text.slice(0,prev.start)+value+text.slice(prev.end),prev.start,prev.end,spot);
    const runs=editFormats(formats,text,all,prev.start,prev.end,typing?.style);
    const pages=desk.initial.notebook!.pages;
    const extra:NonNullable<Snapshot["additional"]>={};
    const original:NonNullable<Snapshot["additional"]>={};
    let first:Snapshot|undefined,offset=0,last=n;
    if (all.length<=2500 && positionRows(pageRows(ctx,{text:all,formats:runs,positions:placed},base),slots)) return;
    e.preventDefault();
    for(let i=n;i<=NOTE_PAGES && offset<all.length;i++) {
      const leaf=pages[i];
      if(i!==n && (leaf?.text || leaf?.ink.length || leaf?.citations?.length)) continue;
      // Bound layout work per leaf and avoid cutting a surrogate pair at the storage limit.
      let end=Math.min(offset+2500,all.length);
      if(end<all.length && /[\uD800-\uDBFF]/.test(all[end-1])) end--;
      const available=i===n?slots:writingRows();
      const anchors=placed.filter(p=>p.start>=offset && p.start<end).map(p=>({...p,start:p.start-offset}));
      const layout=pageRows(ctx,{text:all.slice(offset,end),formats:sliceFormats(runs,offset,end),positions:anchors},base);
      const count=fittingOffsets(layout,available).length;
      if (!count) break;
      if (count<layout.length) {
        // Keep a line break on the page where it was entered, including its blank row.
        const boundary=layout[count].start;
        end=offset+(layout[count-1].end===boundary?boundary:layout[count-1].start);
        if (end===offset) end=offset+layout[count-1].end;
      }
      if (end<=offset) break;
      const part=all.slice(offset,end), styles=sliceFormats(runs,offset,end);
      const partPositions=anchors.filter(p=>p.start<part.length);
      if (!positionRows(pageRows(ctx,{text:part,formats:styles,positions:partPositions},base),available)) break;
      if (i===n) {
        const cursor=Math.min(part.length,prev.start+value.length+advance);
        first={text:part,formats:styles,positions:partPositions,start:cursor,end:cursor,additional:extra};
      } else {
        original[i]=pages[i];
        extra[i]={text:part,ink:[],formats:styles.length?styles:undefined,positions:partPositions.length?partPositions:undefined};
      }
      last=i;
      offset=end;
    }
    if (!first || offset!==all.length) {
      el.setCustomValidity(tr("Недостаточно места в блокноте"));
      el.reportValidity();
      return;
    }
    if (window.confirm(tr("Продолжить вставку на свободных страницах до стр. {0}?",last))) {
      prev.additional=original;
      commit(first,prev);
    }
  };
  el.oninput=()=>{
    const prev=before??{...snapshot(),start:0,end:text.length};
    before=undefined;
    const start=Math.min(prev.start,el.selectionStart);
    const inserted=el.value.slice(start,el.selectionStart);
    // A new paragraph after a heading starts at body size, keeping the ink and face.
    const active=typing?.style??styleAt(formats,Math.max(0,start-1));
    if (inserted==="\n" && (active.size??100)>100)
      typing={at:el.selectionStart,style:{...active,size:100}};
    const placed=placeText(positions,text,el.value,start,prev.end,prev.spot);
    const next=editFormats(formats,text,placed.text,start,prev.end,typing?.style);
    const cursor=el.selectionStart+placed.advance;
    if (typing) typing.at=cursor;
    if (!commit({text:placed.text,positions:placed.positions,formats:next,start:cursor,end:el.selectionEnd+placed.advance},prev)) {
      el.value=text;
      el.setSelectionRange(prev.start,prev.end);
      el.setCustomValidity(tr("Страница заполнена"));
      el.reportValidity();
      render();
    }
  };
  function indexAt({x,y}:{x:number;y:number},allowBlank=false) {
    const line=rows.find(r=>r.y+r.height>y);
    if (allowBlank && (!line || line.y>y || line.start===line.end)) {
      const target=Math.max(0,Math.min(NOTE_ROWS-1,Math.floor(y/STEP)));
      const row=slots.find(s=>s>=target)??slots[slots.length-1];
      const indent=Math.round(Math.max(0,Math.min(WIDTH-STEP,x)));
      const last=rows[rows.length-1];
      if (line && line.y<=y) {
        spot={start:line.start,row,x:indent};
      } else if (line && row*STEP+STEP<=line.y && (line.start===0 || text[line.start-1]==="\n")) {
        spot={start:line.start,row,x:indent,separator:"after"};
      } else if (!line && (!text || row*STEP>=last.y+last.height)) {
        spot={start:text.length,row,x:indent,separator:last.start===last.end?undefined:"before"};
      }
      if (spot) return spot.start;
    }
    if (!line) return text.length;
    return y>=line.y?rowIndex(ctx,line,x):line.start;
  }
  let anchor=0;
  function begin(e:PointerEvent) {
    if (!el.isConnected) return;
    if (e.buttons&1) el.setPointerCapture(e.pointerId);
    spot=undefined;
    const pos=indexAt(point(e),!e.shiftKey);
    anchor=e.shiftKey?(el.selectionDirection==="backward"?el.selectionEnd:el.selectionStart):pos;
    selectTo(pos);
  }
  function selectTo(to:number) {
    el.setSelectionRange(Math.min(anchor,to),Math.max(anchor,to),to>=anchor?"forward":"backward");
    render();
  }
  el.addEventListener("pointerdown",e=>{
    if (e.defaultPrevented || e.button!==0) return;
    e.preventDefault();
    begin(e);
  });
  el.onpointermove=e=>{
    if (el.hasPointerCapture(e.pointerId)) {
      const to=indexAt(point(e));
      if (to!==anchor) spot=undefined;
      selectTo(to);
    }
  };
  el.addEventListener("keydown",e=>{
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && (e.code==="KeyZ" || e.code==="KeyY")) {
      e.preventDefault();
      const backwards=e.code==="KeyZ" && !e.shiftKey;
      const prev:Snapshot=snapshot(),item=(backwards?undo:redo).pop();
      if (item) {
        if (item.additional) {
          prev.additional={};
          for (const key of Object.keys(item.additional)) prev.additional[+key]=desk.initial.notebook!.pages[+key];
        }
        typing=undefined;
        commit(item);
        (backwards?redo:undo).push(prev);
      }
    } else if (!(e.ctrlKey || e.metaKey || e.altKey) && ["ArrowUp","ArrowDown","Home","End"].includes(e.code)) {
      e.preventDefault();
      const {i,x}=caret();
      if (spot && !e.shiftKey) {
        if (e.code==="Home" || e.code==="End") {
          if (e.code==="Home") spot={...spot,x:0};
          render();
        } else {
          const row=slots[slots.indexOf(spot.row)+(e.code==="ArrowUp"?-1:1)];
          if (row===undefined) return;
          spot=undefined;
          anchor=indexAt({x,y:(row+.5)*STEP},true);
          selectTo(anchor);
        }
        follow();
        return;
      }
      spot=undefined;
      const to=e.code==="Home"?rows[i].start:e.code==="End"?rows[i].end:
        e.code==="ArrowUp"?i===0?0:rowIndex(ctx,rows[i-1],x):
          i===rows.length-1?text.length:rowIndex(ctx,rows[i+1],x);
      anchor=!e.shiftKey?to:el.selectionDirection==="backward"?el.selectionEnd:el.selectionStart;
      selectTo(to);
      follow();
    }
  });
  el.addEventListener("selectionchange",render);
  return {canvas,begin,caret,render,get held(){return !!held;}};
}
