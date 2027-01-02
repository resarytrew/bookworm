import type { BookMeta } from "../types";
import type { BookScene } from "../three/BookScene";
import type { PageStore } from "./pageStore";
import type { Camera } from "./readingTrail";
import type { MorningLayout } from "./deskState";
import { localSettings } from "./settings";
import { newRevision } from "./conflicts";
import { BOOKMARK_COLORS } from "./pageMarks";
import type { NotebookMark } from "./deskState";
import { exchangeMorningBooks, morningBounds, morningHome, morningOrigin, morningPlan, diary, mapCitations } from "./deskState";
import { type Citation, type CitationPart, type NotebookFont, type NotebookStyle, type NoteRun, replaceCitation } from "./deskState";
import { arrange, bound, fitDesk, stack, takeBook, volumes, surfaces, vacant, type DeskState, type Point, type Volume, type Notebook, type NoteLeaf } from "./deskState";

export type SpreadImage = { page: number; image: HTMLCanvasElement };
export type NoteSelection=NotebookStyle & {
  selected:boolean; hold:()=>void; resume:()=>void; apply:(style:NotebookStyle)=>boolean;
};
const aspect = () => window.innerWidth / Math.max(1, window.innerHeight - 180);

export class DeskSession {
  // Live editing state stays out of the persisted desk and its undo stack.
  private selection?:NoteSelection;
  private selectionListeners=new Set<()=>void>();
  getSelection=()=>this.selection;
  subscribeSelection=(fn:()=>void)=>{
    this.selectionListeners.add(fn);
    return ()=>{this.selectionListeners.delete(fn);};
  };
  setSelection(next?:NoteSelection) {
    const prev=this.selection;
    if (prev?.apply===next?.apply && prev?.selected===next?.selected &&
        prev?.font===next?.font && prev?.textColor===next?.textColor && prev?.size===next?.size &&
        prev?.bold===next?.bold && prev?.italic===next?.italic && prev?.underline===next?.underline) return;
    this.selection=next;
    for (const fn of this.selectionListeners) fn();
  }
  private listeners = new Set<() => void>();
  private history: DeskState[] = [];
  private pending?: DeskState;
  private state: DeskState;
  private activeScene?: BookScene;
  get scene() { return this.activeScene; }
  setScene(scene: BookScene) { this.activeScene = scene; }
  // At most one extra document survives a switch. Never retain an active OCR job.
  private recent = new Map<string,{ hash: string; pages: PageStore }>();
  canPrepare(id: string) {
    return !!this.activeScene && !this.switchingBooks && !this.recent.size && this.state.others.at(-1)?.id === id;
  }
  cachePrepared(id: string, hash: string, pages: PageStore) {
    if (!this.canPrepare(id)) return false;
    this.recent.set(id, {hash, pages});
    return true;
  }
  keepBook(id: string, hash: string, pages: PageStore) {
    if (!this.activeScene || !this.switchingBooks || !hash || this.books.get(id)?.sha256 !== hash ||
        pages.scans.snapshot().status !== "idle") return false;
    this.recent.get(id)?.pages.dispose();
    this.recent.delete(id);
    pages.keepSpread();
    this.recent.set(id, {hash, pages});
    return true;
  }
  resumeBook(id: string, hash?: string | null) {
    const cached = this.recent.get(id);
    if (!cached || cached.hash !== hash) return;
    this.recent.delete(id);
    return cached.pages;
  }
  disposeScene() {
    this.activeScene?.dispose();
    this.activeScene = undefined;
    for (const { pages } of this.recent.values()) pages.dispose();
    this.recent.clear();
  }
  deskView?: () => Camera | undefined;
  toggleFan?: () => void;
  get switchingBooks() { return !!this.pending?.book && this.pending.book.id !== this.state.book?.id; }
  readonly previews = new Map<string,SpreadImage>();
  remember(id:string, spread:SpreadImage) {
    this.previews.delete(id);
    if (this.previews.size >= 12) this.previews.delete(this.previews.keys().next().value!);
    this.previews.set(id,spread);
  }
  readonly books = new Map<string,BookMeta>();
  blocked = false;
  setBlocked(value: boolean) {
    this.blocked = value;
    if (value) this.scene?.dismissFan();
  }

  constructor(initial: DeskState, books: BookMeta[], private write: (state: DeskState) => void,
    readonly pick: () => void, private failed: () => void) {
    this.state = initial;
    this.catalog(books);
  }
  catalog(books: BookMeta[]) {
    const prior = new Set(this.books.keys());
    this.books.clear();
    for (const book of books) if (!book.archivedAt) this.books.set(book.id,book);
    // The picker uses the real library. A file may have been deleted there.
    const ids = new Set(books.map(book => book.id));
    const current = volumes(this.state);
    const remaining = current.filter(v => !prior.has(v.id) || ids.has(v.id));
    let relinked = false;
    const byHash = new Map(books.filter(b=>b.sha256 && !b.archivedAt).map(b=>[b.sha256,b]));
    const next = mapCitations(this.state,c=>{
      if (c.bookId && this.books.has(c.bookId)) return c;
      const source = c.sourceHash && byHash.get(c.sourceHash);
      if (!source || source.pageCount<c.page) return c;
      relinked = true;
      return {...c,bookId:source.id};
    });
    if (remaining.length !== current.length || relinked) {
      this.history = [];
      // The initial catalog is loaded before the session's writer is attached.
      if (!prior.size) this.state=stack(next,remaining);
      else this.commit(stack(next,remaining));
    }
  }
  bindSource(clip:Citation, book:BookMeta, page:number) {
    if (!Number.isSafeInteger(page) || page<1 || page>book.pageCount) return;
    this.commit(mapCitations(this.state,c=>c.id!==clip.id?c:{...c,bookId:book.id,sourceHash:book.sha256??undefined,
      page,title:book.title,author:book.author??"",rects:[]}),true);
  }
  get initial() { return this.state; }
  snapshot = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  private commit(next: DeskState, undo = false) {
    if (undo) this.history = [...this.history.slice(-19),this.state];
    this.state = next;
    if (!this.pending) this.write(next);
    for (const fn of this.listeners) fn();
  }
  ready(id: string, page: number) {
    if (this.state.book?.id !== id) return;
    for (const [key, {pages}] of this.recent) {
      if (this.recent.size <= 1 && key !== id) continue;
      pages.dispose();
      this.recent.delete(key);
    }
    if (this.pending) this.history = [];
    this.pending = undefined;
    this.save({ book: { id, page } });
  }
  reject() {
    if (this.cancel()) this.failed();
  }
  cancel() {
    const previous = this.pending;
    if (!previous) return false;
    this.source=undefined;
    this.pending = undefined;
    this.commit(previous);
    return true;
  }
  save(changes: { camera?: Camera; book?: {id:string; page:number} }) {
    const { book } = this.state;
    if (changes.book && changes.book.id !== book?.id) return;
    this.commit({ ...this.state, camera: changes.camera ?? this.state.camera,
      book: book && changes.book ? { ...book, page: changes.book.page } : book });
  }
  select(id: string, page?: number, keepView = false) {
    const meta = this.books.get(id);
    if (!meta || this.blocked || this.pending) return false;
    const d = this.state;
    const found = volumes(d).find(v => v.id === id);
    const at = page ?? found?.page ?? meta.lastPage;
    const target=Math.min(meta.pageCount, Math.max(1,at));
    const swap=this.morningActive && exchangeMorningBooks(d,id,target);
    const next = swap || takeBook(d,id,target,aspect());
    if (found && !page) next.camera = keepView ? d.camera : fitDesk([found],aspect());
    if(this.morningActive) {
      if(!swap && !found && next.book) next.book.morning=d.book?.morning;
      if(d.book && !d.morning?.origin && !d.morning?.poses) next.morning=this.composition;
      next.camera=(swap ? this.deskView?.() : undefined) ?? morningHome(next);
    }
    // Switch immediately, but keep the last working desk until the new reader is ready.
    if (d.book?.id !== id) this.pending = d;
    this.commit(next);
    return true;
  }
  inspect?: (clip:Citation,leaf?:number)=>void;
  onInspect(fn:NonNullable<DeskSession["inspect"]>) {
    this.inspect=fn;
    return ()=>{ if (this.inspect===fn) this.inspect=undefined; };
  }
  source?:Citation;
  consumeSource(clip:Citation) {
    if (this.source!==clip || this.state.book?.id!==clip.bookId) return false;
    this.source=undefined;
    return true;
  }
  openSource=(clip:Citation)=>{
    const book=clip.bookId && this.books.get(clip.bookId);
    if (!book || clip.page>book.pageCount || this.pending || this.blocked) {
      this.failed();
      return false;
    }
    this.leaveNotebook();
    this.source=clip;
    this.select(book.id,clip.page);
    if(!this.morningActive) this.save({camera:fitDesk([this.state.book!],aspect())});
    return true;
  };
  placeCard(clip:Citation,point:Point) {
    const pos={x:bound(point.x),y:bound(point.y)};
    const prev=this.state.cards?.find(c=>c.id===clip.id);
    const card=this.morningActive ? {...(prev??{...clip,...pos}),morning:pos} : {...clip,...pos};
    const cards=[...(this.state.cards??[]).filter(c=>c.id!==clip.id),card];
    const next={...this.state,cards};
    if(this.morningActive && !prev) next.camera=morningHome(next);
    this.commit(next,true);
  }
  addCitation(parts:CitationPart[],undo=true) {
    const d=this.state,pad=d.notebook;
    if (!pad || !parts.length) return;
    const id=parts[0].clip.id;
    const notebook=replaceCitation(pad,id,parts);
    this.commit({...d,notebook,cards:d.cards?.filter(c=>c.id!==id)},undo);
  }
  removeCitation(id:string,n?:number) {
    const d=this.state,pad=d.notebook;
    if (!n) this.commit({...d,cards:d.cards?.filter(c=>c.id!==id)},true);
    else if (pad?.pages[n]) this.commit({...d,notebook:replaceCitation(pad,id,[])},true);
  }
  notebookView?: { turn: (to:number) => void; edit: (right:boolean) => void; zoom:(factor:number)=>void;
    finishTyping:()=>void; readonly animating:boolean;
    resizeCitation:(id:string,n:number,wide:boolean,undo?:boolean,formats?:NoteRun[])=>boolean; setFont:(font:NotebookFont)=>boolean };
  applyNotebookFont(notebook:Notebook) {
    this.commit({...this.state,notebook},true);
  }
  setNotebookColor(textColor:string) {
    const notebook=this.state.notebook;
    if (notebook && notebook.textColor!==textColor && /^#[0-9a-f]{6}$/i.test(textColor))
      this.commit({...this.state,notebook:{...notebook,textColor}},true);
  }
  // The close-up uses local paper coordinates. Never overwrite the desk camera.
  detail?: Point & {zoom:number};
  notebookRails: (HTMLElement|null)[]=[];
  setNotebookRails(rails:(HTMLElement|null)[]) {
    this.notebookRails=rails;
  }
  notebookPage=1;
  jumpToNotebookMark(mark:NotebookMark,anchor:DOMRect) {
    const view=this.notebookView;
    if (!view || this.blocked || view.animating) return;
    view.finishTyping();
    view.zoom(0);
    this.notebookPage=mark.page;
    this.turnNotebook(Math.floor((mark.page-1)/2));
    if (mark.type==="note") this.showNotebookNote({mark,x:anchor.x+anchor.width/2,y:anchor.y});
  }
  notebookNote?: {x:number;y:number;mark:Extract<NotebookMark,{type:"note"}>};
  showNotebookNote(draft?:DeskSession["notebookNote"]) {
    this.notebookNote=draft;
    this.refreshView();
  }
  saveNotebookMark(mark:NotebookMark,remove=false) {
    const pad=this.state.notebook;
    if (!pad) return;
    const marks=[...pad.marks??[]];
    const index=marks.findIndex(item=>item.id===mark.id);
    if (remove) {
      if (index<0) return;
      marks.splice(index,1);
    } else if (index<0) marks.push(mark);
    else marks[index]=mark;
    this.notebookPage=mark.page;
    this.notebookNote=undefined;
    this.commit({...this.state,notebook:{...pad,marks}});
  }
  toggleNotebookBookmark(page?:number) {
    const pad=this.state.notebook;
    if (!pad || this.blocked || this.notebookNote || this.notebookView?.animating) return;
    this.notebookView?.finishTyping();
    const first=pad.spread*2+1;
    page??=this.notebookPage===first+1?first+1:first;
    if (page!==first && page!==first+1) return;
    const bookmarks=pad.marks?.filter(m=>m.type==="bookmark")??[];
    const existing=bookmarks.find(m=>m.page===page);
    if (existing) this.saveNotebookMark(existing,true);
    else this.saveNotebookMark({id:newRevision(),createdAt:new Date().toISOString(),page,type:"bookmark",
      color:BOOKMARK_COLORS[bookmarks.length%BOOKMARK_COLORS.length],data:{}});
  }
  setDetail(view?:typeof this.detail) {
    if (this.detail===view) return;
    this.detail=view;
    this.refreshView();
  }
  private refreshView() {
    this.state={...this.state};
    for (const fn of this.listeners) fn();
  }
  leaveNotebook=()=>this.setDetail();
  toggleNotebook = () => {
    this.leaveNotebook();
    const d = this.state;
    const pad: Notebook = d.notebook ?? { ...vacant(surfaces(d),d.book ?? {x:0,y:0}), spread:0, visible:false, font:"caveat", pages:{} };
    const notebook = {...pad,visible:!pad.visible};
    const nearby: Point[] = d.book ? [d.book] : [...d.cards??[]];
    if (notebook.visible) nearby.push(notebook);
    const next={...d,notebook};
    this.commit({...next,camera:this.morningActive ? morningHome(next) : fitDesk(nearby,aspect())});
  };
  focusNotebook = () => {
    if (this.state.notebook?.visible && !this.detail) this.setDetail({x:0,y:0,zoom:1});
  };
  showPair = () => {
    const d = this.state;
    if (!d.book || !d.notebook?.visible) return;
    if (this.morningActive) {
      const position=this.position(d.book);
      const next={...d,morning:{...this.composition,pad:{x:bound(position.x+(position.x>8?-1.9:1.9)),y:position.y}}};
      return this.commit({...next,camera:fitDesk([position,next.morning.pad],aspect())},true);
    }
    const position = vacant([...volumes(d),...(d.cards??[])],d.book);
    const notebook = {...d.notebook,x:position.x,y:position.y};
    this.commit({...d,notebook,camera:fitDesk([d.book,notebook],aspect())},true);
  };
  moveNotebook(x:number,y:number) {
    const d = this.state;
    if (!d.notebook || this.blocked) return;
    const pad={x:bound(x),y:bound(y)};
    if (this.morningActive) {
      // Moving the diary next to the spread must not reseat the book.
      const book=d.book && !d.book.morning ? {...d.book,morning:this.plan.books.get(d.book.id)} : d.book;
      this.commit({...d,book,morning:{...this.composition,pad}},true);
    } else this.commit({...d,notebook:{...d.notebook,...pad}},true);
  }
  turnNotebook(spread:number) {
    const d = this.state;
    if (d.notebook) this.commit({...d,notebook:{...d.notebook,spread}});
  }
  writePage(n:number,changes:Partial<NoteLeaf>,additional?:Record<number,NoteLeaf|undefined>) {
    const d = this.state, pad = d.notebook;
    if (!pad) return;
    const leaf = {...(pad.pages[n] ?? {text:"",ink:[]}), ...changes};
    const pages={...pad.pages,[n]:leaf};
    for (const [key,page] of Object.entries(additional??{})) {
      if (page) pages[+key]=page;
      else delete pages[+key];
    }
    this.commit({...d,notebook:{...pad,pages}});
  }
  isMorning?: () => boolean;
  // The reader is unmounted while the library picker is open.
  get morningActive(){return this.isMorning?.() ?? localSettings().deskSkin==="morning";}
  private layout?: {state:DeskState;plan:ReturnType<typeof morningPlan>};
  get plan(){
    const d=this.state,old=this.layout?.state;
    if(!this.layout || old?.others!==d.others || old.book!==d.book || old.cards!==d.cards ||
       old.morning!==d.morning || old.notebook!==d.notebook) this.layout={state:d,plan:morningPlan(d)};
    return this.layout.plan;
  }
  morningArea() {return morningBounds(this.state,Object.values(this.plan.props),this.plan);}
  position(v:Volume) {return this.morningActive ? this.plan.books.get(v.id)??v : v;}
  // Keep the old free-form layout available until the user moves an object
  // or explicitly opts into the former coordinates. The first move is undoable.
  get composition():MorningLayout {
    const m=this.state.morning;
    return m?.origin ? m : {origin:morningOrigin(this.state),lit:m?.lit};
  }
  restoreOldMorning=()=>{
    const d=this.state;
    const pad=d.notebook && {x:bound(d.notebook.x+diary.dx),y:d.notebook.y};
    const next={...d,morning:{...d.morning,origin:{x:0,y:0},pad}};
    this.commit({...next,camera:morningHome(next)},true);
  };
  resetMorning=()=>{
    const d=this.state;
    const next=stack({...d,morning:undefined},volumes(d).map(v=>v.locked?v:{...v,morning:undefined}));
    this.commit({...next,camera:morningHome(next)},true);
  };
  setMorning = (morning?: MorningLayout) => {
    if (!this.blocked) this.commit({...this.state,morning},true);
  };
  showAll = () => this.save({ camera: this.morningActive ? this.morningArea().all : fitDesk(surfaces(this.state),aspect()) });
  arrange = () => {
    if(!this.morningActive) return this.commit(arrange(this.state,aspect()),true);
    const d=this.state;
    const next=stack({...d,morning:{...this.composition,pad:undefined,pile:undefined}},
      volumes(d).map(v=>v.locked?v:{...v,morning:undefined}));
    if(next.cards?.length){
      const plan=morningPlan(next,true);
      next.cards=next.cards.map(c=>({...c,morning:plan.cards.get(c.id)}));
    }
    this.commit({...next,camera:morningHome(next)},true);
  };
  get canUndo() { return this.history.length > 0; }
  undo = () => {
    const previous = this.history.pop();
    if (!previous) return;
    const current = volumes(this.state);
    const items = volumes(previous).map(v => {
      const now = current.find(item => item.id === v.id);
      return now ? { ...v, page: now.page } : v;
    });
    const pad = this.state.notebook;
    let notebook=pad;
    if (pad && previous.notebook) {
      const pages={...pad.pages};
      for (const [n,leaf] of Object.entries(pages)) {
        const citations=previous.notebook.pages[+n]?.citations;
        if (leaf.citations!==citations) pages[+n]={...leaf,citations};
      }
      const {font,textColor,x,y}=previous.notebook;
      notebook={...pad,font,textColor,x,y,pages};
    }
    this.commit(stack({...previous,notebook},items));
  };
  change(id: string, patch: Partial<Pick<Volume,"locked"|"closed"|"fresh"|"x"|"y">>) {
    const d = this.state;
    const items = volumes(d).map(v => {
      if(v.id!==id) return v;
      if(this.morningActive && (patch.locked || patch.x!==undefined || patch.y!==undefined)){
        const pose=this.plan.books.get(id)!;
        const {x=pose.x,y=pose.y,...rest}=patch;
        return {...v,...rest,morning:{...pose,x,y}};
      }
      return { ...v, ...patch };
    });
    const next=stack(d,items);
    if(this.morningActive && (patch.x!==undefined || patch.y!==undefined)) next.morning=this.composition;
    this.commit(next,true);
  }
  move(id: string, point: Point) {
    if (this.blocked || volumes(this.state).find(v => v.id === id)?.locked) return;
    this.change(id,{x:bound(point.x), y:bound(point.y),fresh:false});
  }
  remove(id: string) {
    const items = volumes(this.state).filter(v => v.id !== id);
    const next = stack(this.state,items);
    if(this.morningActive) {
      if(!next.morning?.poses) next.morning=this.composition;
      next.camera=morningHome(next);
    }
    else if (this.state.book?.id === id) next.camera = fitDesk(surfaces(next),aspect());
    this.commit(next,true);
  }
}
