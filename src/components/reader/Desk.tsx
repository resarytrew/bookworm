"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ChevronLeft, MoveHorizontal, Plus, Settings, Trash2, X } from "lucide-react";
import type { Citation, DeskCollection, DeskState, NoteCitation, NotebookStyle } from "@/lib/client/deskState";
import { newRevision } from "@/lib/client/conflicts";
import { formatRange, selectionStyle, styleAt } from "@/lib/client/noteFormats";
import { basePath, listBooks, navigate } from "@/lib/client/api";
import { useLanguage } from "@/lib/client/i18n";
import { useSettings } from "@/lib/client/useSettings";
import { DeskSkinPicker } from "./SettingsPanel";
import { decodeDesks, mapDesks, newDesk, stack, volumes, placedQuotes, TEXT_WIDTH, notebookFonts, styledFont, DEFAULT_INK } from "@/lib/client/deskState";
import { DeskSession } from "@/lib/client/deskSession";
import { deskStore } from "@/lib/client/deskStore";
import { loadNotebookFont } from "@/lib/client/fonts";
import { credential } from "@/lib/client/privacy";
import Reader from "./Reader";

import DeskTools, { NotebookAnnotations, NotebookTools, SelectionTools } from "./DeskTools";
import DeskMenu, { type DeskAction, type DeskNavigation } from "./DeskMenu";
import ToolTray, { TOOL_KEYS, ToolPalette, useToolTray } from "./ToolTray";

const Library = dynamic(() => import("../Library"));

function EmptyDesk({ message, session, navigation }: { message: string; session?: DeskSession; navigation?: DeskNavigation }) {
  const { tr } = useLanguage();
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const [settings, update] = useSettings();
  const {tool,toolOptions,colors,pickTool,pickColor}=useToolTray();
  const active=useRef({tool,color:colors[tool]});
  const visible=session?.initial.notebook?.visible;
  useEffect(()=>{
    active.current={tool,color:colors[tool]};
    if (!visible) return;
    const key=(e:KeyboardEvent)=>{
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("textarea,input,dialog")) return;
      const next=TOOL_KEYS[e.code];
      if (next) pickTool(next);
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[tool,colors,pickTool,visible]);
  useEffect(() => {
    let disposed = false;
    let release: (() => void) | undefined;
    void import("@/lib/three/DeskWorld").then(({ emptyDesk }) => {
      if (!disposed && host.current) release = emptyDesk(host.current, settings, session,()=>active.current);
    }).catch(() => { /* The shelf link remains usable without WebGL. */ });
    return () => { disposed = true; release?.(); };
  }, [session, settings]);
  const tray=<>
    {toolOptions && <ToolPalette tool={tool} color={colors[tool]} onPick={pickColor}/>}
    <div className="glass rounded-full px-3"><ToolTray tool={tool} colors={colors} onPick={pickTool}/></div>
  </>;
  return <main data-skin={settings.deskSkin} className="fixed inset-0 grid place-items-center bg-[#332318]">
    <div ref={host} className="absolute inset-0" />
    {session && !session.detail && <details className="absolute top-3 right-3 z-10">
      <summary className="glass icon-btn ml-auto !flex list-none" aria-label={tr("Оформление стола")} title={tr("Оформление стола")}>
        <Settings size={19}/>
      </summary>
      <div className="glass mt-2 w-[min(315px,90vw)] rounded-2xl p-2 pb-0.5">
        <DeskSkinPicker s={settings} update={update} />
      </div>
    </details>}
    {session?.detail && <NotebookTools desk={session}>{tray}</NotebookTools>}
    {visible && !session?.detail && <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
      {tray}
    </div>}
    {session?.detail ? null : session && (visible || !!session.initial.cards?.length) ? <>
      {navigation && <div className="glass absolute top-3 left-1/2 max-w-[40vw] -translate-x-1/2 rounded-full p-1 text-sm">
        <DeskMenu navigation={navigation}/>
      </div>}
      <div className="glass absolute top-3 left-3 flex rounded-full p-0.5">
        <button className="icon-btn" aria-label={tr("В библиотеку")} onClick={()=>navigate(router,"/")}><ChevronLeft size={22}/></button>
        <DeskTools desk={session} morning={settings.deskSkin==="morning"}/>
      </div>
    </> : <section className="glass relative min-w-0 max-w-md rounded-2xl px-8 py-7 text-center">
      {navigation ? <div className="text-2xl"><DeskMenu navigation={navigation}/></div> :
        <h1 className="font-['PT_Serif'] text-2xl text-[#f3d99a]">{tr("Мой стол")}</h1>}
      <p className="my-5">{tr(message)}</p>
      {session && <button className="btn-gold mb-3 inline-flex items-center gap-2" onClick={session.pick}>
        <Plus size={18}/>{tr("Взять книгу с полки")}</button>}
      <div><button className="btn-ghost inline-flex items-center gap-2" onClick={() => navigate(router, "/")}>
        <ChevronLeft size={16} />{tr("В библиотеку")}
      </button></div>
      {session && <div className="mt-2 flex justify-center"><DeskTools desk={session} morning={settings.deskSkin==="morning"} empty /></div>}
    </section>}
  </main>;
}

function QuotedText({desk,n,clip}:{desk:DeskSession;n:number;clip:NoteCitation}) {
  const {tr}=useLanguage();
  const [range,setRange]=useState<{start:number;end:number}>();
  const [runs,setRuns]=useState(clip.formats??[]);
  const [full,setFull]=useState(false);
  const pad=desk.initial.notebook!;
  const style=selectionStyle(runs,range?.start??0,range?.end??0);
  function readSelection(element:HTMLElement) {
    const selection=window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) { setRange(undefined);return; }
    const r=selection.getRangeAt(0);
    if (!element.contains(r.commonAncestorContainer)) return;
    const prefix=r.cloneRange();
    prefix.selectNodeContents(element);
    prefix.setEnd(r.startContainer,r.startOffset);
    const start=prefix.toString().length;
    setRange({start,end:start+r.toString().length});
  }
  function apply(change:NotebookStyle) {
    if (!range) return false;
    const next=formatRange(runs,range.start,range.end,change);
    const ok=!!desk.notebookView?.resizeCitation(clip.id,n,clip.box?.width===TEXT_WIDTH,true,next);
    setFull(!ok);
    if (ok) setRuns(next);
    return ok;
  }
  const edges=[...new Set([0,clip.quote.length,...runs.flatMap(r=>[r.start,r.end]),
    ...range?[range.start,range.end]:[]])].sort((a,b)=>a-b);
  return <>
    <blockquote className="max-h-[44vh] overflow-auto border-l-4 pl-4 whitespace-pre-wrap wrap-anywhere select-text"
      style={{borderColor:clip.color}} onMouseUp={e=>readSelection(e.currentTarget)} onKeyUp={e=>{if(e.shiftKey)readSelection(e.currentTarget);}}>
      {edges.slice(0,-1).map((pos,i)=>{
        const local=styleAt(runs,pos);
        const face=notebookFonts[local.font??pad.font??"georgia"];
        const selected=range && pos>=range.start && pos<range.end;
        return <span key={pos} style={{font:styledFont(face.font,local).replace(/\d+px/,face.sample*(local.size??100)/100+"px/1.5"),
          textDecoration:local.underline?"underline":undefined,textUnderlineOffset:"0.14em",
          color:local.textColor??pad.textColor??DEFAULT_INK,backgroundColor:selected?"#467abb38":undefined}}>
          {clip.quote.slice(pos,edges[i+1])}</span>;
      })}
    </blockquote>
    <div className="mt-2 flex min-h-10 items-center gap-3 text-sm text-[#745b3e]">
      {range?<div className="flex rounded-full bg-[#322a23] px-1">
        <SelectionTools desk={desk} selection={{...style,selected:true,apply,hold:()=>{},resume:()=>{},
          font:style.font??pad.font,textColor:style.textColor??pad.textColor}}/>
      </div>:tr("Выделите слова, чтобы изменить оформление.")}
      {full && <span role="alert">{tr("Недостаточно места в блокноте")}</span>}
    </div>
  </>;
}

function CitationReader({desk}:{desk:DeskSession}) {
  const {tr}=useLanguage();
  const [selection,setSelection]=useState<{clip:Citation;leaf?:number}>();
  const [noRoom,setNoRoom]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>desk.onInspect((clip,leaf)=>setSelection({clip,leaf})),[desk]);
  useEffect(()=>{ if (selection) dialog.current?.showModal(); },[selection]);
  if (!selection) return null;
  const {clip,leaf}=selection;
  const note=leaf && placedQuotes(desk.initial.notebook?.pages[leaf]).find(c=>c.id===clip.id);
  const wide=!!note && note.box.width===TEXT_WIDTH;
  const card=desk.initial.cards?.some(c=>c.id===clip.id);
  const close=()=>dialog.current?.close();
  const book=clip.bookId?desk.books.get(clip.bookId):undefined;
  return <dialog ref={dialog} onClose={e=>{if(e.target===e.currentTarget){setSelection(undefined);setNoRoom(false);}}} aria-label={tr("Цитата")}
    className="m-auto w-[min(530px,90vw)] rounded-2xl border border-[#a78251] bg-[#f9f1df] p-6 text-[#3a2d21] shadow-2xl backdrop:bg-black/40">
    <div className="mb-4 flex items-center justify-between gap-2 text-sm">
      <span>{leaf ? tr("Блокнот")+" · "+tr("Стр. {0}",leaf) : tr(card?"Карточка":"Выделение")}</span>
      <button className="cursor-pointer rounded-full p-2 hover:bg-black/5" aria-label={tr("Закрыть")} onClick={close}><X size={18}/></button>
    </div>
    {leaf && note?<QuotedText desk={desk} n={leaf} clip={note}/>:
      <blockquote className="max-h-[48vh] overflow-auto border-l-4 pl-4 font-['PT_Serif'] text-lg leading-relaxed whitespace-pre-wrap wrap-anywhere select-text"
        style={{borderColor:clip.color}}>{clip.quote}</blockquote>}
    {leaf && note && <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <button className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#84684766] px-3 py-1.5 hover:bg-[#84684715]"
        onClick={()=>{
          if (desk.notebookView?.resizeCitation(clip.id,leaf,!wide)) close();
          else setNoRoom(true);
        }}><MoveHorizontal size={16}/>{tr(wide?"Компактно":"На всю ширину")}</button>
      {noRoom && <span role="alert" className="text-[#863816]">{tr("Недостаточно места в блокноте")}</span>}
    </div>}
    <div className="mt-5 flex items-end justify-between gap-4 border-t border-[#846847]/30 pt-4">
      <div className="min-w-0">
        <div className="text-sm text-[#755c44]">{clip.author}</div>
        <button className="flex cursor-pointer items-center gap-2 text-left font-semibold text-[#116163] underline underline-offset-4 disabled:opacity-60"
          disabled={!book || clip.page>book.pageCount} onClick={()=>{close();desk.openSource(clip);}}>
          <span className="wrap-anywhere">{clip.title} · {tr("Стр. {0}",clip.page)}</span><ArrowUpRight className="shrink-0" size={17}/>
        </button>
        {(!book || clip.page>book.pageCount) && <form className="mt-2 grid gap-2 text-sm" onSubmit={e=>{
          e.preventDefault();
          const fields=new FormData(e.currentTarget);
          const source=desk.books.get(String(fields.get("source")));
          const page=Number(fields.get("page"));
          if (source && page>=1 && page<=source.pageCount) {desk.bindSource(clip,source,page);close();}
        }}>
          <select className="max-w-full rounded border p-1" name="source" required aria-label={tr("Выбрать источник")} defaultValue=""
            onChange={e=>{
              const field=e.currentTarget.form!.elements.namedItem("page") as HTMLInputElement;
              field.max=String(desk.books.get(e.target.value)?.pageCount??1);
            }}>
            <option value="" disabled>{tr("Выбрать источник")}</option>
            {[...desk.books.values()].map(b=><option key={b.id} value={b.id}>{b.title} · {b.format?.toUpperCase()} · {b.id.slice(-6)}</option>)}
          </select>
          <label>{tr("Страница")} <input name="page" type="number" min={1} required defaultValue={clip.page} className="w-20 rounded border px-2"/></label>
          <button className="cursor-pointer underline">{tr("Привязать цитату")}</button>
        </form>}
      </div>
      {(card || leaf) && <button className="cursor-pointer rounded-full p-2 hover:bg-red-900/10" aria-label={tr("Удалить цитату")}
        title={tr("Удалить цитату")} onClick={()=>{close();desk.removeCitation(clip.id,leaf);}}><Trash2 size={18}/></button>}
    </div>
    {!card && !leaf && <p className="mt-4 text-sm">{tr("Перетащите выделение на стол или в блокнот")}</p>}
  </dialog>;
}

function Surface({ desk, navigation }: { desk: DeskSession; navigation: DeskNavigation }) {
  const { book } = useSyncExternalStore(desk.subscribe,desk.snapshot,desk.snapshot);
  const occupied = !!book && desk.books.has(book.id);
  // Reader controls are keyed by book. The canvas, lights and desk objects live with the desk.
  useEffect(() => () => desk.disposeScene(), [desk, occupied]);
  return <>
    {occupied ? <Reader key={book.id} id={book.id} desk={desk} navigation={navigation}/> :
      <EmptyDesk session={desk} navigation={navigation}
        message={book ? "Книги со стола нет на полке." : "Выберите книгу на полке и нажмите «На стол»."} />}
    {desk.initial.notebook?.visible && <NotebookAnnotations desk={desk}/>}
  </>;
}

async function prepareDesk(initial: DeskState, books: Awaited<ReturnType<typeof listBooks>>) {
  const fonts = new Set([initial.notebook?.font ?? (initial.notebook ? "georgia" : "caveat")]);
  for (const leaf of Object.values(initial.notebook?.pages ?? {})) {
    for (const run of leaf.formats ?? []) if (run.font) fonts.add(run.font);
    for (const clip of leaf.citations ?? []) {
      for (const run of clip.formats ?? []) if (run.font) fonts.add(run.font);
    }
  }
  await Promise.allSettled([...fonts].map(loadNotebookFont));
  const available = new Set(books.filter(b => !b.archivedAt).map(b => b.id));
  if (initial.book && !available.has(initial.book.id)) {
    const next = initial.others.findLast(v => available.has(v.id));
    if (next) return stack(initial,[...volumes(initial).filter(v => v !== next),next]);
  }
  return initial;
}

type DeskView = { session: DeskSession; navigation: DeskNavigation; choose: (id?: string) => Promise<void> };

function changeDesks(data: DeskCollection, action: DeskAction, target?: DeskState): DeskCollection {
  if ("rename" in action) {
    const desks = data.desks.map(d => d.state.id === data.activeId ? { ...d, name: action.rename } : d);
    return { ...data, desks };
  }
  if (!target) throw Error("Missing desk");
  const desks = "create" in action ? [...data.desks, { state: target, name: action.create }] : data.desks;
  return { ...data, activeId: target.id, desks };
}

export default function Desk({ requested: incoming }: { requested: string | null }) {
  // Consume the placement once. Cleaning the URL must not start a second session.
  const [requested] = useState(incoming);
  const { tr } = useLanguage();
  const [view, setView] = useState<DeskView>();
  const [message, setMessage] = useState("");
  const [picking,setPicking] = useState(false);
  const [missing,setMissing] = useState(false);
  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => setMissing(false),4500);
    return () => clearTimeout(timer);
  },[missing]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let closed = false;
    let release: () => void;
    const lifetime = new Promise<void>(done => { release = done; });
    let pending = Promise.resolve();
    let key = "";
    const close = () => {
      closed = true;
      void pending.then(release);
    };
    const changed = (e: StorageEvent) => {
      if (closed) return;
      if (!e.key || e.key === credential) {
        close();
        location.replace(basePath + "/");
      } else if (e.key === key) {
        close();
        location.replace(location.pathname + "?desk=1");
      }
    };
    const resume = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("storage", changed);
    window.addEventListener("pagehide", close);
    window.addEventListener("pageshow", resume);
    async function run() {
      const store = await deskStore();
      if (closed) return;
      async function start() {
        if (closed) return;
        key = store.name;
        const [saved, catalog] = await Promise.all([store.read(), listBooks()]);
        let books = catalog;
        let data = saved ?? decodeDesks(newDesk());
        const initial = await prepareDesk(data.desks.find(d => d.state.id === data.activeId)!.state, books);
        if (closed || !store.current()) return;

        function open(state: DeskState) {
          const desk = new DeskSession(state, books, next => {
            // A disposed scene may still report a final camera or page change.
            if (closed || desk !== session) return;
            data = mapDesks(data, s => s.id === next.id ? next : s);
            const snapshot = data;
            pending = pending.then(async () => {
              if (snapshot !== data) return;
              await store.write(snapshot);
              if (!closed) setFailed(false);
            }).catch(() => { if (!closed) setFailed(true); });
          }, () => setPicking(true), () => setMissing(true));
          return desk;
        }
        let session = open(initial);

        async function choose(id?: string) {
          try {
            const updated = await listBooks();
            if (closed || !store.current()) return;
            // The picker also allows permanent deletion from the library.
            const remaining = new Set(updated.map(b => b.id));
            const removed = new Set(books.filter(b => !remaining.has(b.id)).map(b => b.id));
            if (removed.size) data = mapDesks(data, s => stack(s, volumes(s).filter(v => !removed.has(v.id))));
            books = updated;
            session.catalog(books);
            if (id && !session.select(id)) setMissing(true);
          } catch { setFailed(true); }
          finally { setPicking(false); }
        }

        function publish() {
          const desks = data.desks.map(({ state, name }) => ({ id: state.id, name }));
          setView({ session, choose, navigation: { desks, activeId: data.activeId, change } });
        }

        async function change(action: DeskAction) {
          const target = "open" in action ? data.desks.find(d => d.state.id === action.open)?.state :
            "create" in action ? newDesk(newRevision()) : undefined;
          const prepared = target && await prepareDesk(target, books);
          // Serialize the switch with autosaves. Keep the old session live if storage fails.
          const save = pending.then(async () => {
            while (!closed) {
              const previous = data;
              const next = changeDesks(previous, action, prepared);
              await store.write(next);
              if (closed || !store.current()) return;
              // Include edits that finished while the profile was encrypting the snapshot.
              if (previous !== data) continue;
              data = next;
              if (prepared) session = open(prepared);
              setMissing(false);
              setFailed(false);
              publish();
              return;
            }
          });
          pending = save.catch(() => {});
          await save;
        }

        if (requested) {
          const page = Number(location.hash.match(/^#deskpage=(\d+)$/)?.[1]);
          if (!session.select(requested, Number.isSafeInteger(page) && page > 0 ? page : undefined)) setMissing(true);
          history.replaceState(history.state, "", location.pathname + "?desk=1");
        }
        if (!saved && !session.initial.book) await store.write(data);
        if (!closed) publish();
        await lifetime;
      }
      if (navigator.locks) {
        // Give an unmounting reader time to flush its pending camera update.
        for (let attempt = 0; !closed && attempt < 3; attempt++) {
          let acquired = false;
          await navigator.locks.request(store.name, { ifAvailable: true }, lock => {
            if (!lock || closed) return;
            acquired = true;
            return start();
          });
          if (acquired) return;
          await new Promise(resolve => setTimeout(resolve,120));
        }
        if (!closed) setMessage("Стол открыт в другой вкладке.");
      } else await start();
    }
    void run().catch(() => { if (!closed) setMessage("Не удалось открыть стол."); });
    return () => {
      close();
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("pageshow", resume);
    };
  }, [requested]);

  if (message) return <EmptyDesk message={message} />;
  if (!view) return <main className="fixed inset-0 bg-[#332318]" />;
  const { session, navigation, choose } = view;
  return <>
    {picking ? <Library choose={choose} /> : <div key={navigation.activeId}>
      <Surface desk={session} navigation={navigation}/><CitationReader desk={session}/>
    </div>}
    {(failed || missing) && <p role="alert" className="glass fixed bottom-32 left-1/2 z-50 -translate-x-1/2 rounded-xl p-3 text-red-200">
      {tr(missing ? "Не удалось загрузить файл книги" : "Не удалось сохранить стол.")}
    </p>}
  </>;
}
