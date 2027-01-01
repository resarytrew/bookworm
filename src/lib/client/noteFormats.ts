import type { NotePosition, NoteRun, NotebookStyle } from "./deskState";

export function styleAt(runs:NoteRun[],index:number):NotebookStyle {
  const run=runs.find(r=>r.start<=index && index<r.end);
  return run ? {font:run.font,textColor:run.textColor,size:run.size,
    bold:run.bold,italic:run.italic,underline:run.underline} : {};
}

// A mixed selection gets the mark on the first click. Only a fully marked
// range loses it, even when other styles split the selection into many runs.
export function selectionStyle(runs:NoteRun[],start:number,end:number) {
  if (start===end) return styleAt(runs,Math.max(0,start-1));
  const style=styleAt(runs,start);
  let at=start;
  for (const run of runs) {
    if (run.end<=at) continue;
    if (run.start>at) break;
    style.bold &&= run.bold;
    style.italic &&= run.italic;
    style.underline &&= run.underline;
    at=run.end;
    if (at>=end) return style;
  }
  style.bold=style.italic=style.underline=false;
  return style;
}

export function sliceFormats(runs:NoteRun[],start:number,end:number,offset=0) {
  return runs.filter(r=>r.end>start && r.start<end).map(r=>({...r,
    start:offset+Math.max(r.start,start)-start,end:offset+Math.min(r.end,end)-start}));
}

// Rebuild a sorted, sparse set of spans. Never store empty or adjacent
// equivalent spans, even after many edits to a single word.
function append(out:NoteRun[],start:number,end:number,{font,textColor,size,bold,italic,underline}:NotebookStyle) {
  if (size===100) size=undefined;
  if (start>=end || (!font && !textColor && !size && !bold && !italic && !underline)) return;
  const prev=out.at(-1);
  if (prev?.end===start && prev.font===font && prev.textColor===textColor && prev.size===size &&
      !!prev.bold===!!bold && !!prev.italic===!!italic && !!prev.underline===!!underline) prev.end=end;
  else out.push({start,end,...font && {font},...textColor && {textColor},...size && {size},
    ...bold && {bold},...italic && {italic},...underline && {underline}});
}

export function formatRange(runs:NoteRun[],start:number,end:number,style:NotebookStyle) {
  const out:NoteRun[]=[];
  let cursor=start;
  for (const run of runs) {
    if (run.start<start) append(out,run.start,Math.min(run.end,start),run);
    if (run.end<=start) continue;
    append(out,cursor,Math.min(run.start,end),style);
    if (run.start<end) append(out,Math.max(start,run.start),Math.min(end,run.end),{...run,...style});
    cursor=Math.min(end,run.end);
    if (run.end>end) append(out,Math.max(run.start,end),run.end,run);
  }
  append(out,cursor,end,style);
  return out;
}

// Use the pre-edit selection to disambiguate repeated words/letters.
// Autocorrect, IME and clipboard replacements can change a wider range.
function editRange(old:string,text:string,from:number,to:number) {
  let start=0,tail=0;
  const length=Math.min(old.length,text.length);
  while (start<Math.min(length,from) && old[start]===text[start]) start++;
  while (tail<Math.min(length-start,old.length-to) && old.at(-1-tail)===text.at(-1-tail)) tail++;
  return {start,end:old.length-tail,added:text.length-tail};
}

// A click in a gap creates a virtual insertion point. Only the first
// keystroke separates the new paragraph from its neighbour.
export type PaperCaret=NotePosition & {separator?:"before"|"after"};
export function placeText(positions:NotePosition[],old:string,value:string,from:number,to:number,spot?:PaperCaret) {
  const {start,end,added}=editRange(old,value,from,to);
  const placing=spot && start===end && start===spot.start && added>start ? spot : undefined;
  const prefix=placing?.separator==="before"?"\n":"";
  const suffix=placing?.separator==="after"?"\n":"";
  const text=prefix || suffix ? value.slice(0,start)+prefix+value.slice(start,added)+suffix+value.slice(added) : value;
  const shift=text.length-old.length;
  const next:NotePosition[]=[];
  for (const p of positions) {
    if (p.start===start && ((placing && !prefix && !suffix) ||
        (end>start && added===start && old[end-1]==="\n"))) continue;
    if (p.start<start || (p.start===start && !suffix)) next.push(p);
    else if (p.start>=end) {
      const at=p.start+shift;
      if (at===0 || text[at-1]==="\n") next.push({...p,start:at});
    }
  }
  if (placing) {
    next.push({start:start+prefix.length,row:placing.row,x:placing.x});
    next.sort((a,b)=>a.start-b.start);
  }
  return {text,positions:text?next:[],advance:prefix.length};
}

export function editFormats(runs:NoteRun[],old:string,text:string,from:number,to:number,typing?:NotebookStyle) {
  const {start,end,added}=editRange(old,text,from,to);
  const out:NoteRun[]=[];
  for (const run of runs) {
    if (run.start>=start) break;
    append(out,run.start,Math.min(start,run.end),run);
  }
  const inherit=styleAt(runs,start===end && start>0?start-1:start);
  append(out,start,added,typing??inherit);
  const shift=added-end;
  for (const run of runs) {
    if (run.end>end) append(out,Math.max(end,run.start)+shift,run.end+shift,run);
  }
  return out;
}
