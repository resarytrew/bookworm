"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Book, BookOpen, Download, GalleryHorizontalEnd, Grid2X2, Layers, LocateFixed, Lock, LockOpen, Minus, PanelsTopLeft, Plus, Scan, Undo2, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { Bookmark, NotebookPen, ChevronLeft, ChevronRight, PenLine, ZoomIn, Check, ChevronDown, Bold, Italic, Underline } from "lucide-react";
import BookTabs from "./BookTabs";
import { NoteEditor } from "./Popovers";
import { NOTE_PAGES, notebookFonts, DEFAULT_INK, MIN_NOTE_SIZE, MAX_NOTE_SIZE, type NotebookFont } from "@/lib/client/deskState";
import { loadNotebookFont } from "@/lib/client/fonts";
import type { DeskSession, NoteSelection } from "@/lib/client/deskSession";
import { volumes } from "@/lib/client/deskState";
import { FullscreenButton, PanelsButton } from "./ViewControls";

const inks=[
  ["Тёмно-синий",DEFAULT_INK],["Чёрный","#15161a"],["Кобальт","#163db3"],["Бирюзовый","#006265"],
  ["Тёмно-зелёный","#23532d"],["Сепия","#744224"],["Бордовый","#92243d"],["Фиолетовый","#592f88"],
] as const;

type FormatProps={desk:DeskSession;selection?:NoteSelection};

function FormatScope({selection}:{selection?:NoteSelection}) {
  const {tr}=useLanguage();
  return <div className="mb-2 text-xs text-[#745b3e]">
    {tr(!selection?"Весь блокнот":selection.selected?"Выделенный текст":"Следующий текст")}
  </div>;
}

function NotebookInk({desk,selection}:FormatProps) {
  const {tr}=useLanguage();
  const menu=useRef<HTMLDialogElement>(null);
  const pad=desk.initial.notebook!;
  const current=selection?.textColor??pad.textColor??DEFAULT_INK;
  const [value,setValue]=useState(current);
  const [hover,setHover]=useState<string>();
  const color=/^#[\da-f]{6}$/i.test(value)?value.toLowerCase():undefined;
  const face=notebookFonts[selection?.font??pad.font??"georgia"];
  const apply=(ink:string)=>{
    if (selection) selection.apply({textColor:ink});
    else if (ink!==current) desk.setNotebookColor(ink);
    menu.current?.close();
  };
  return <>
    <button type="button" className="icon-btn" aria-haspopup="dialog" aria-label={tr("Цвет текста")} title={tr("Цвет текста")}
      onMouseDown={e=>e.preventDefault()}
      onClick={()=>{selection?.hold();setValue(current);setHover(undefined);menu.current?.showModal();}}>
      <span className="size-[19px] rounded-full border-2 border-[#f5e3c0] shadow-inner" style={{backgroundColor:current}}/>
    </button>
    <dialog ref={menu} aria-label={tr("Цвет текста")} onClose={()=>selection?.resume()} onClick={e=>{if(e.target===e.currentTarget)menu.current?.close();}}
      className="fixed inset-x-0 top-16 bottom-auto mx-auto w-[364px] rounded-2xl border border-[#b79c71] bg-[#faf4e7] text-[#342b24] shadow-2xl backdrop:bg-transparent">
      <form className="p-4" onSubmit={e=>{e.preventDefault();if(color)apply(color);}}>
        <div className="mb-2 flex items-center justify-between font-['PT_Serif'] text-lg">
          {tr("Цвет текста")}
          <button type="button" className="cursor-pointer rounded-full p-2 hover:bg-black/5" aria-label={tr("Закрыть")} onClick={()=>menu.current?.close()}><X size={16}/></button>
        </div>
        <FormatScope selection={selection}/>
        <div className="grid h-16 place-items-center rounded-lg border border-[#647b951f] bg-[#eef0f5]"
          style={{font:face.font,color:hover??color??current,backgroundSize:"16px 16px",
            backgroundImage:"linear-gradient(#5583b02b 1px,transparent 1px),linear-gradient(90deg,#5583b02b 1px,transparent 1px)"}}>
          {tr("На полях")}
        </div>
        <div className="my-4 flex justify-between px-1">
          {inks.map(([name,ink])=><button type="button" key={ink} title={tr(name)} aria-label={tr(name)} aria-pressed={current===ink}
            className="grid size-8 cursor-pointer place-items-center rounded-full text-white outline-offset-2 hover:outline-1 hover:outline-[#957348] aria-pressed:outline-2 aria-pressed:outline-[#957348]"
            style={{backgroundColor:ink}} onMouseEnter={()=>setHover(ink)} onMouseLeave={()=>setHover(undefined)}
            onFocus={()=>setHover(ink)} onBlur={()=>setHover(undefined)} onClick={()=>apply(ink)}>
            {current===ink && <Check size={17}/>}
          </button>)}
        </div>
        <div className="flex items-center gap-2 border-t border-[#84684733] pt-3">
          <input type="color" aria-label={tr("Другой цвет")} title={tr("Другой цвет")} value={color??current}
            className="h-9 w-10 cursor-pointer" onChange={e=>setValue(e.target.value)}/>
          <input aria-label={tr("Код цвета")} value={value} maxLength={7} aria-invalid={!color} spellCheck={false}
            onChange={e=>setValue(e.target.value)} className="w-24 rounded-lg border border-[#84684755] bg-white/60 px-2 py-1.5 font-mono text-sm aria-invalid:border-red-700"/>
          <button type="submit" className="ml-auto cursor-pointer rounded-full bg-[#235149] px-4 py-2 text-sm text-white disabled:opacity-40" disabled={!color}>
            {tr("Применить")}
          </button>
        </div>
      </form>
    </dialog>
  </>;
}

function NotebookType({desk,selection}:FormatProps) {
  const {tr}=useLanguage();
  const menu=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const current=selection?.font??desk.initial.notebook?.font??"georgia";
  async function choose(id:NotebookFont) {
    setBusy(true);
    setError("");
    try {
      await loadNotebookFont(id);
      if (!menu.current?.open) return;
      if (selection?selection.apply({font:id}):desk.notebookView?.setFont(id)) menu.current.close();
      else setError("Записи не помещаются. Выберите другой шрифт.");
    } catch { setError("Не удалось загрузить шрифт"); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="icon-btn" title={tr("Шрифт блокнота")} aria-label={tr("Шрифт блокнота")}
      aria-haspopup="dialog" onMouseDown={e=>e.preventDefault()}
      onClick={()=>{selection?.hold();setError("");menu.current?.showModal();}}>
      <span className="font-['PT_Serif'] text-lg">Aa</span>
    </button>
    <dialog ref={menu} aria-label={tr("Шрифт блокнота")} onClose={()=>selection?.resume()}
      onClick={e=>{if (e.target===e.currentTarget) menu.current?.close();}}
      className="fixed inset-x-0 top-16 bottom-auto mx-auto max-h-[calc(100dvh-84px)] w-[360px] rounded-2xl border border-[#b79c71] bg-[#faf4e7] text-[#342b24] shadow-2xl backdrop:bg-transparent">
      <div className="p-3">
        <div className="flex items-center justify-between pl-2 font-['PT_Serif'] text-lg">
          {tr("Шрифт блокнота")}
          <button className="cursor-pointer rounded-full p-2 hover:bg-black/5" aria-label={tr("Закрыть")} onClick={()=>menu.current?.close()}><X size={16}/></button>
        </div>
        <div className="pl-2"><FormatScope selection={selection}/></div>
        {[true,false].map(hand=><fieldset key={String(hand)} className="mt-3" disabled={busy}>
          <legend className="mb-1 pl-2 text-xs font-semibold tracking-wide text-[#745b3e]">{tr(hand?"Рукописные":"Печатные")}</legend>
          {(Object.keys(notebookFonts) as NotebookFont[]).filter(id=>notebookFonts[id].hand===hand).map(id=>{
            const face=notebookFonts[id];
            return <button key={id} type="button" aria-label={face.name} aria-pressed={id===current} onClick={()=>choose(id)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#7d572311] aria-pressed:bg-[#e7dcbd]">
              <span className="w-24 shrink-0 text-[13px] text-[#594530]">{face.name}</span>
              <span className="min-w-0 flex-1" style={{font:face.font.replace(/\d+px/,face.sample+"px/1.35"),color:selection?.textColor??desk.initial.notebook?.textColor??DEFAULT_INK}}>{tr("На полях")}</span>
              {id===current && <Check className="text-[#45614a]" size={17}/>}
            </button>;
          })}
        </fieldset>)}
        {error && <p role="alert" className="px-2 pt-3 text-sm text-[#863816]">{tr(error)}</p>}
      </div>
    </dialog>
  </>;
}

const sizes=[["Заголовок",175],["Подзаголовок",135],["Основной текст",100],["Мелкий текст",85]] as const;

function NotebookSize({selection}:{selection:NoteSelection}) {
  const {tr}=useLanguage();
  const menu=useRef<HTMLDialogElement>(null);
  const current=selection.size??100;
  const [value,setValue]=useState(String(current));
  const [full,setFull]=useState(false);
  const size=Number(value);
  const valid=Number.isInteger(size) && size>=MIN_NOTE_SIZE && size<=MAX_NOTE_SIZE;
  const face=notebookFonts[selection.font??"georgia"];
  const choose=(next:number)=>{
    if (selection.apply({size:next})) menu.current?.close();
    else setFull(true);
  };
  const step=(by:number)=>{
    setValue(String(Math.min(MAX_NOTE_SIZE,Math.max(MIN_NOTE_SIZE,(valid?size:current)+by))));
    setFull(false);
  };
  return <>
    <button type="button" title={tr("Размер шрифта")} aria-label={tr("Размер шрифта")} aria-haspopup="dialog"
      className="flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/10 px-2 text-[13px] text-[#f8e6bf] tabular-nums hover:bg-white/20"
      onMouseDown={e=>e.preventDefault()} onClick={()=>{
        selection.hold();setFull(false);setValue(String(current));menu.current?.showModal();
      }}>
      {current}%<ChevronDown size={13}/>
    </button>
    <dialog ref={menu} aria-label={tr("Размер шрифта")} onClose={()=>selection.resume()}
      onClick={e=>{if (e.target===e.currentTarget) menu.current?.close();}}
      className="fixed inset-x-0 top-16 bottom-auto mx-auto max-h-[calc(100dvh-84px)] w-[352px] rounded-2xl border border-[#b79c71] bg-[#faf4e7] text-[#342b24] shadow-2xl backdrop:bg-transparent">
      <form className="p-4" onSubmit={e=>{e.preventDefault();if(valid)choose(size);}}>
        <div className="flex items-center justify-between font-['PT_Serif'] text-lg">
          {tr("Размер шрифта")}
          <button type="button" className="cursor-pointer rounded-full p-2 hover:bg-black/5" aria-label={tr("Закрыть")} onClick={()=>menu.current?.close()}><X size={16}/></button>
        </div>
        <FormatScope selection={selection}/>
        {sizes.map(([label,percent])=>
          <button key={percent} type="button" aria-label={tr(label)} aria-pressed={current===percent}
            onClick={()=>choose(percent)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-[#7d572311] aria-pressed:bg-[#e7dcbd]">
            <span className="min-w-0 flex-1 text-[#17365a]" style={{font:face.font.replace(/\d+px/,Math.min(36,face.sample*percent/100)+"px/1.25")}}>{tr(label)}</span>
            {current===percent && <Check size={15} className="text-[#45614a]"/>}
            <span className="text-xs text-[#745b3e] tabular-nums">{percent}%</span>
          </button>)}
        <div className="mt-3 flex items-center gap-1 border-t border-[#84684733] pt-3">
          <button type="button" aria-label={tr("Уменьшить шрифт")} className="cursor-pointer rounded-full p-2 hover:bg-black/5 disabled:opacity-40"
            disabled={size===MIN_NOTE_SIZE} onClick={()=>step(-5)}><Minus size={16}/></button>
          <label className="flex items-center rounded-lg border border-[#84684755] bg-white/60 px-2 py-1.5 text-sm tabular-nums">
            <input className="w-14" type="number" min={MIN_NOTE_SIZE} max={MAX_NOTE_SIZE} value={value}
              aria-label={tr("Размер шрифта")} onChange={e=>{setValue(e.target.value);setFull(false);}}/>%
          </label>
          <button type="button" aria-label={tr("Увеличить шрифт")} className="cursor-pointer rounded-full p-2 hover:bg-black/5 disabled:opacity-40"
            disabled={size===MAX_NOTE_SIZE} onClick={()=>step(5)}><Plus size={16}/></button>
          <button type="submit" disabled={!valid} className="ml-auto cursor-pointer rounded-full bg-[#235149] px-4 py-2 text-sm text-white disabled:opacity-40">{tr("Применить")}</button>
        </div>
        {!valid && <p className="mt-2 text-center text-sm text-[#863816]">{MIN_NOTE_SIZE}–{MAX_NOTE_SIZE}%</p>}
        {full && <p role="alert" className="mt-2 text-sm text-[#863816]">{tr("Текст не помещается. Уменьшите размер.")}</p>}
      </form>
    </dialog>
  </>;
}

const marks=[
  {key:"bold",label:"Жирный",letter:"B",Icon:Bold},
  {key:"italic",label:"Курсив",letter:"I",Icon:Italic},
  {key:"underline",label:"Подчёркнутый",letter:"U",Icon:Underline},
] as const;

function NotebookMarks({selection}:{selection:NoteSelection}) {
  const {tr}=useLanguage();
  const group=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const shortcut=(e:KeyboardEvent)=>{
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.isComposing || e.defaultPrevented) return;
      const item=marks.find(m=>e.code==="Key"+m.letter);
      if (!item || !(e.target instanceof HTMLElement)) return;
      // Only handle keys in the page editor or its current quotation dialog.
      const dialog=group.current?.closest("dialog");
      if (dialog ? e.target.closest("dialog")!==dialog : !(e.target instanceof HTMLTextAreaElement)) return;
      e.preventDefault();
      if (!e.repeat) selection.apply({[item.key]:!selection[item.key]});
    };
    window.addEventListener("keydown",shortcut,true);
    return ()=>window.removeEventListener("keydown",shortcut,true);
  },[selection]);
  return <div ref={group} className="mx-1 flex items-center gap-0.5 border-l border-white/20 pl-1">
    {marks.map(({key,label,letter,Icon})=>
      <button key={key} type="button" aria-label={tr(label)} aria-pressed={!!selection[key]}
        aria-keyshortcuts={"Control+"+letter+" Meta+"+letter} title={tr(label)+" (Ctrl+"+letter+")"}
        className="grid size-8 cursor-pointer place-items-center rounded-full text-[#f8e6bf] hover:bg-white/15 aria-pressed:bg-[#ebcc8d] aria-pressed:text-[#34271e]"
        onMouseDown={e=>e.preventDefault()} onClick={()=>selection.apply({[key]:!selection[key]})}>
        <Icon size={16} strokeWidth={key==="bold"?3:2}/>
      </button>)}
  </div>;
}

export function SelectionTools({desk,selection}:FormatProps) {
  return <>
    <NotebookType desk={desk} selection={selection}/>
    {selection && <NotebookSize selection={selection}/>}
    <NotebookInk desk={desk} selection={selection}/>
    {selection && <NotebookMarks selection={selection}/>}
  </>;
}

function FormatTools({desk,overview=false}:{desk:DeskSession;overview?:boolean}) {
  const selection=useSyncExternalStore(desk.subscribeSelection,desk.getSelection,desk.getSelection);
  if (overview && !selection) return null;
  return <div className={"flex items-center rounded-full "+(selection?.selected?"bg-[#e6be762e]":"")}>
    <SelectionTools desk={desk} selection={selection}/>
  </div>;
}

export function NotebookAnnotations({desk}:{desk:DeskSession}) {
  const pad=desk.initial.notebook!;
  const draft=desk.notebookNote;
  const first=pad.spread*2+1;
  const page=desk.notebookPage===first+1?first+1:first;
  return <>
    {!!pad.marks?.length && <div data-notebook-tabs={desk.detail?"focus":"desk"} className="pointer-events-none fixed inset-0 z-10 [&_.book-tabs]:pointer-events-auto">
      <BookTabs notebook={desk} annotations={pad.marks} page={page} spread={pad.spread}
        onJump={(mark,anchor)=>desk.jumpToNotebookMark(mark,anchor)}/>
    </div>}
    {draft && <NoteEditor x={draft.x} y={draft.y} page={draft.mark.page} text={draft.mark.data.text}
      color={draft.mark.color} onClose={()=>desk.showNotebookNote()}
      onSave={(text,color)=>desk.saveNotebookMark({...draft.mark,color,data:{...draft.mark.data,text}})}
      onDelete={draft.mark.data.text ? ()=>desk.saveNotebookMark(draft.mark,true) : undefined}/>}
  </>;
}

function NotebookExport({desk}:{desk:DeskSession}) {
  const {tr}=useLanguage();
  function download() {
    const lines=["# "+tr("Блокнот"),""];
    const pad=desk.initial.notebook!;
    for (let page=1;page<=NOTE_PAGES;page++) {
      const leaf=pad.pages[page];
      const marks=pad.marks?.filter(m=>m.page===page)??[];
      if(!leaf?.text && !leaf?.citations?.some(clip=>!clip.from) && !marks.length) continue;
      lines.push("## "+tr("Стр. {0}",page),"");
      if (marks.some(m=>m.type==="bookmark")) lines.push("**"+tr("Закладка")+"**","");
      if (leaf?.text) lines.push(leaf.text,"");
      for (const clip of leaf?.citations??[]) {
        if (clip.from) continue;
        lines.push(...clip.quote.split("\n").map(line=>"> "+line),">",
          "> — "+[clip.author,clip.title,tr("Стр. {0}",clip.page)].filter(Boolean).join(" · "),"");
      }
      const notes=marks.filter(m=>m.type==="note");
      if (notes.length) lines.push("### "+tr("Заметки"),"",...notes.flatMap(m=>[m.data.text,""]));
    }
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/markdown;charset=utf-8"}));
    a.download=tr("Блокнот")+".md";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  const label=tr("Выгрузить текст блокнота") + " · Markdown";
  return <button type="button" className="icon-btn shrink-0" onClick={download} aria-label={label} title={label}><Download size={17}/></button>;
}

function NotebookBookmarks({desk}:{desk:DeskSession}) {
  const {tr}=useLanguage();
  const pad=desk.initial.notebook!;
  const first=pad.spread*2+1;
  return [first,first+1].map(page=>{
    const mark=pad.marks?.find(m=>m.type==="bookmark" && m.page===page);
    const label=tr("Закладка")+" · "+tr("Стр. {0}",page);
    return <button key={page} className="icon-btn gap-1 !w-auto px-1.5 text-sm tabular-nums" title={label} aria-label={label}
      aria-pressed={!!mark} onClick={()=>desk.toggleNotebookBookmark(page)}>
      <Bookmark size={16} fill={mark?.color??"none"}/>{page}
    </button>;
  });
}

export function NotebookTools({desk,children}:{desk:DeskSession;children:React.ReactNode}) {
  const {tr}=useLanguage();
  const pad=desk.initial.notebook!;
  const zoom=desk.detail!.zoom;
  const [panels,setPanels]=useState(true);
  const first=pad.spread*2+1;
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
        (e.target as HTMLElement).closest("textarea,input,dialog,[contenteditable]")) return;
      const view=desk.notebookView;
      switch(e.code) {
        case "KeyI": if (!e.repeat) setPanels(value=>!value); break;
        case "Escape": desk.leaveNotebook(); break;
        case "KeyB": if (!e.repeat) desk.toggleNotebookBookmark(); break;
        case "ArrowLeft": case "PageUp": view?.turn(pad.spread-1); break;
        case "ArrowRight": case "PageDown": view?.turn(pad.spread+1); break;
        case "Equal": case "NumpadAdd": view?.zoom(1.25); break;
        case "Minus": case "NumpadSubtract": view?.zoom(.8); break;
        case "Digit0": case "Numpad0": view?.zoom(0); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[desk,pad.spread]);
  const action=(label:string,icon:React.ReactNode,fn:()=>void,off=false)=>
    <button className="icon-btn disabled:opacity-35" title={tr(label)} aria-label={tr(label)} onClick={fn} disabled={off}>{icon}</button>;
  if (!panels) return <PanelsButton visible={false} onToggle={()=>setPanels(true)}/>;
  return <div data-notebook-focus className="pointer-events-none absolute inset-0 z-20 text-[#f9e5bf] [&>*]:pointer-events-auto">
    <div className="glass absolute left-3 top-2 flex items-center rounded-full p-0.5 text-sm">
      <button onClick={desk.leaveNotebook} className="flex cursor-pointer items-center gap-1 rounded-full px-3 py-2 hover:bg-white/10">
        <ChevronLeft size={17}/>{tr("К столу")}</button>
      <NotebookExport desk={desk}/>
      {action("Убрать блокнот",<X size={16}/>,desk.toggleNotebook)}
    </div>
    <div className="glass absolute top-2 left-1/2 flex -translate-x-1/2 items-center rounded-full p-0.5 text-sm max-[850px]:top-14">
      {action("Назад в блокноте",<ChevronLeft size={17}/>,()=>desk.notebookView?.turn(pad.spread-1),first===1)}
      <NotebookBookmarks desk={desk}/>
      <span className="pr-1 tabular-nums opacity-75">/ {NOTE_PAGES}</span>
      {action("Вперёд в блокноте",<ChevronRight size={17}/>,()=>desk.notebookView?.turn(pad.spread+1),first+1===NOTE_PAGES)}
      {action("Запись в блокноте",<PenLine size={17}/>,()=>desk.notebookView?.edit(true))}
      <FormatTools desk={desk}/>
    </div>
    <div className="glass absolute top-2 right-3 flex items-center rounded-full p-0.5 text-sm">
      {action("Уменьшить",<Minus size={17}/>,()=>desk.notebookView?.zoom(.8),zoom<=1)}
      <button className="w-14 cursor-pointer tabular-nums" title={tr("Сбросить масштаб")} aria-label={tr("Сбросить масштаб")}
        onClick={()=>desk.notebookView?.zoom(0)}>{Math.round(zoom*100)}%</button>
      {action("Приблизить",<Plus size={17}/>,()=>desk.notebookView?.zoom(1.25),zoom>=4)}
      <PanelsButton visible onToggle={()=>setPanels(false)}/>
      <FullscreenButton/>
    </div>
    <div className="absolute left-1/2 bottom-1 flex -translate-x-1/2 flex-col items-center gap-1">
      {children}
    </div>
  </div>;
}

export default function DeskTools({ desk, disabled, empty, morning }: { desk: DeskSession; disabled?: boolean; empty?: boolean; morning:boolean }) {
  const { tr } = useLanguage();
  const d = useSyncExternalStore(desk.subscribe,desk.snapshot,desk.snapshot);
  const [panel,setPanel] = useState<HTMLDialogElement|null>(null);
  const [query,setQuery] = useState("");
  const items = volumes(d).reverse();
  const clips=[
    ...(d.cards??[]).map(clip=>({clip,leaf:0})),
    ...Object.entries(d.notebook?.pages??{}).flatMap(([page,leaf])=>
      (leaf.citations??[]).filter(clip=>!clip.from).map(clip=>({clip,leaf:+page})))
  ];
  const pad=d.notebook;
  const needle=query.trim().toLocaleLowerCase();
  const marks=(pad?.marks??[]).map(mark=>({
    mark, label:mark.type==="note"?tr("Заметка на стр.")+" "+mark.page:tr("Закладка на стр. {0}",mark.page),
  })).filter(({mark,label})=>(label+" "+(mark.data.text??"")).toLocaleLowerCase().includes(needle));
  const records=Object.entries(pad?.pages??{}).filter(([,leaf])=>
    needle && leaf.text.toLocaleLowerCase().includes(needle));
  const books=items.map((v,i)=>{
    const meta=desk.books.get(v.id);
    const title=meta?.title??tr("Книги со стола нет на полке.");
    const line=[meta?.author,meta?.format?.toUpperCase(),tr("Стр. {0}",v.page),v.id.slice(-6)].filter(Boolean).join(" · ");
    return {v,i,meta,title,line};
  }).filter(({title,line})=>(title+" "+line).toLocaleLowerCase().includes(needle));
  const quotes=clips.map(item=>({...item,source:item.clip.title+" · "+tr("Стр. {0}",item.clip.page)}))
    .filter(({clip,source})=>(clip.quote+" "+clip.author+" "+source).toLocaleLowerCase().includes(needle));
  const first=(pad?.spread??0)*2+1;
  const close = () => panel?.close();
  const show = () => { setQuery(""); panel?.showModal(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if(desk.switchingBooks) return;
      if (disabled || e.defaultPrevented || e.ctrlKey || e.metaKey || !e.altKey ||
        (e.target as HTMLElement).closest("textarea,input,dialog,[contenteditable]")) return;
      const v = d.book;
      if (e.code === "KeyB") { setQuery(""); panel?.showModal(); }
      else if (e.code === "KeyA") desk.pick();
      else if (e.code === "KeyZ") desk.undo();
      else if (e.code === "Digit0") desk.showAll();
      else if (v && /^Arrow(Left|Right|Up|Down)$/.test(e.code)) {
        const step = e.shiftKey ? .5 : .1;
        const p=desk.position(v);
        desk.move(v.id,{x:p.x + (e.code === "ArrowLeft" ? -step : e.code === "ArrowRight" ? step : 0),
          y:p.y + (e.code === "ArrowDown" ? -step : e.code === "ArrowUp" ? step : 0)});
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown",key,true);
    return () => window.removeEventListener("keydown",key,true);
  },[desk,d.book,disabled,panel]);
  const action = (label: string, icon: React.ReactNode, fn: () => void, off = false) =>
    <button type="button" title={tr(label)} aria-label={tr(label)} disabled={off}
      className="icon-btn shrink-0 disabled:opacity-40" onClick={fn}>{icon}</button>;
  return <>
    {!empty && action("Взять книгу с полки",<Plus size={21} className="text-[#efd39a]"/>,desk.pick,disabled)}
    <button type="button" className="icon-btn shrink-0 aria-pressed:bg-[#d9b777]/20" aria-pressed={!!pad?.visible}
      aria-label={tr("Блокнот")} title={tr("Блокнот")} disabled={disabled} onClick={desk.toggleNotebook}>
      <NotebookPen size={19} className="text-[#efd39a]"/>
    </button>
    {pad?.visible && !disabled && <div className="glass absolute left-0 top-[calc(100%+8px)] flex items-center rounded-full p-0.5">
      {action("Назад в блокноте",<ChevronLeft size={17}/>,()=>desk.notebookView?.turn(pad.spread-1),first===1)}
      <NotebookBookmarks desk={desk}/>
      {action("Вперёд в блокноте",<ChevronRight size={17}/>,()=>desk.notebookView?.turn(pad.spread+1),first+1===NOTE_PAGES)}
      {action("Приблизить блокнот",<ZoomIn size={17}/>,desk.focusNotebook)}
      {d.book && action("Книга и блокнот рядом",<PanelsTopLeft size={17}/>,desk.showPair)}
      <NotebookExport desk={desk}/>
      {action("Запись в блокноте",<PenLine size={17}/>,()=>{desk.focusNotebook();desk.notebookView?.edit(true);})}
      <FormatTools desk={desk} overview/>
      {action("Убрать блокнот",<X size={16}/>,desk.toggleNotebook)}
    </div>}
    {morning && d.others.length > 1 && action("Разложить книги веером", <GalleryHorizontalEnd size={18}/>, () => desk.toggleFan?.(), disabled)}
    <button type="button" disabled={disabled} className="flex cursor-pointer items-center gap-1 rounded-full px-2 text-sm text-[#f5dca7] hover:bg-white/10 disabled:opacity-40"
      onClick={show} title={tr("На столе")} aria-label={tr("На столе")}><Layers size={18}/>{items.length+clips.length}</button>
    <dialog ref={setPanel} className="fixed top-16 left-3 m-0 max-h-[calc(100dvh-90px)] w-[400px] overflow-auto rounded-2xl border border-[#d9b777]/30 bg-[#241d19] p-4 text-[#fff6e4] shadow-2xl backdrop:bg-black/20"
      aria-label={tr("На столе")} onClick={e => {
        if (e.target === panel && !panel?.matches(":hover")) close();
      }}>
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-['PT_Serif'] text-lg">{tr("На столе")} · {items.length+clips.length}</h2>
        {action("Весь стол",<Scan size={17}/>,()=>{desk.showAll();close();})}
        {action("Разложить",<Grid2X2 size={17}/>,()=>{desk.arrange();close();},items.length+(pad?.visible?1:0)+(d.cards?.length??0)<2)}
        {action("Отменить перестановку",<Undo2 size={18}/>,desk.undo,!desk.canUndo)}
        {action("Закрыть",<X size={18}/>,close)}
      </div>
      {morning && <div className="mt-3 rounded-xl bg-white/5 p-3 text-sm">
        <p className="text-[#f0dec3]">{tr("Перетащите предмет рукой. Щелчок поворачивает предмет или переключает лампу.")}</p>
        <button type="button" className="mt-2 block cursor-pointer text-[#f3d99a] underline"
          onClick={()=>{desk.resetMorning();close();}}>{tr("Вернуть предметы на места")}</button>
        {d.morning?.poses && !d.morning.origin && <button type="button" className="mt-2 block cursor-pointer text-[#f3d99a] underline"
          onClick={()=>{desk.restoreOldMorning();close();}}>{tr("Прежняя расстановка")}</button>}
      </div>}
      <input className="my-3 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm"
        placeholder={tr("Поиск")} aria-label={tr("Поиск")} value={query} onChange={e=>setQuery(e.target.value)} />
      {!records.length && !books.length && !quotes.length && !marks.length && <p role="status">{tr("Совпадений нет")}</p>}
      {records.map(([page,leaf])=>{
        const start=Math.max(0,leaf.text.toLocaleLowerCase().indexOf(needle)-24);
        return <button key={page} type="button" className="mb-2 block w-full cursor-pointer rounded-lg p-2 text-left hover:bg-white/10"
          onClick={()=>{
            close();
            if (!pad?.visible) desk.toggleNotebook();
            desk.turnNotebook(Math.floor((+page-1)/2));
            desk.focusNotebook();
          }}>
          <span className="block text-xs text-[#ecd49c]">{tr("Блокнот")} · {tr("Стр. {0}",page)}</span>
          <span className="line-clamp-2 text-sm">{start>0?"…":""}{leaf.text.slice(start,start+120)}</span>
        </button>;
      })}
      {books.map(({v,i,meta,title,line}) => {
        return <div key={v.id} className={`mb-1 flex items-center rounded-xl p-1 ${!i ? "bg-[#c9a367]/15" : "hover:bg-white/5"}`}>
          <button className="min-w-0 flex-1 cursor-pointer border-l-4 px-2 py-1 text-left" style={{borderColor:meta?.color}}
            title={title+" · "+line} disabled={!meta} onClick={()=>{desk.select(v.id);close();}}>
            {v.fresh && <span className="text-xs text-amber-200">{tr("Новые")}</span>}
            <span className="block truncate font-['PT_Serif']">{title}</span>
            <span className="block truncate text-xs text-[#d5bfa3]">{line}</span>
          </button>
          {morning && i>0 ? action("Открыть книгу",<BookOpen size={16}/>,()=>{close();desk.select(v.id);},!meta) : action(v.closed ? "Открыть книгу" : "Закрыть книгу",v.closed ? <BookOpen size={16}/> : <Book size={16}/>,
            ()=>desk.change(v.id,{closed:!v.closed}),!meta)}
          {(!morning || !i) && action(v.locked ? "Открепить" : "Закрепить",v.locked ? <Lock size={16}/> : <LockOpen size={16}/>,
            ()=>desk.change(v.id,{locked:!v.locked}))}
          {(!morning || !i) && action("Вернуть в кадр",<LocateFixed size={16}/>,()=>{desk.move(v.id,d.camera); close();},v.locked)}
          {action("Убрать со стола",<Minus size={18}/>,()=>desk.remove(v.id))}
        </div>;
      })}
      {quotes.map(({clip,leaf,source})=>{
        return <button key={clip.id} onClick={()=>{close();desk.inspect?.(clip,leaf||undefined);}}
          className="mt-2 block w-full cursor-pointer rounded-r-lg border-l-4 px-3 py-2 text-left hover:bg-white/10" style={{borderColor:clip.color}}>
          <span className="block truncate text-xs text-[#ecd49c]">{leaf?tr("Блокнот")+" "+leaf:tr("Карточка")} · {source}</span>
          <span className="line-clamp-2 font-['PT_Serif'] text-sm">{clip.quote}</span>
        </button>;
      })}
      {marks.map(({mark,label})=>
        <button key={mark.id} className="mt-2 block w-full cursor-pointer rounded-r-lg border-l-4 px-3 py-2 text-left hover:bg-white/10"
          style={{borderColor:mark.color}} onClick={e=>{
            const anchor=e.currentTarget.getBoundingClientRect();
            close();
            if (!pad?.visible) desk.toggleNotebook();
            desk.focusNotebook();
            desk.jumpToNotebookMark(mark,anchor);
          }}>
          <span className="block text-xs text-[#ecd49c]">{tr("Блокнот")} · {label}</span>
          {mark.type==="note" && <span className="line-clamp-2 text-sm">{mark.data.text}</span>}
        </button>)}
      <p className="mt-3 text-xs leading-5 text-[#cfbda7]">{tr("Тяните книгу за верхнюю кромку. Alt + стрелки — сдвиг, Alt + Z — отмена.")}</p>
    </dialog>
  </>;
}
