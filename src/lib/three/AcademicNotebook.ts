import * as THREE from "three";
import type { DeskSession } from "@/lib/client/deskSession";
import { bound, NOTE_PAGES, type InkLine, type Notebook } from "@/lib/client/deskState";
import { translate as tr } from "@/lib/client/i18n";
import { playFlip, playSettle } from "@/lib/client/sound";
import { diary } from "@/lib/client/deskState";
import type { DeskWorld } from "./DeskWorld";
import type { Tool } from "./BookScene";
import { notebookModel } from "./notebookModel";
import { newRevision } from "@/lib/client/conflicts";
import { GAP, H, margin, PX, PY, STEP, TOP, W, WIDTH } from "./notebookPaper";
import { clipHeight, QUOTE_WIDTH, NOTE_ROWS, noteFont, DEFAULT_INK, type NotebookFont, type Citation, type CitationPart, type ClipBox,
  paginateCitation, placedQuotes, quoteBox, writingRows, crossesBox, replaceCitation } from "@/lib/client/deskState";
import { formatParts, nextLabel, quoteLines, type QuoteLayout } from "./citationPaint";
import type { NoteRun } from "@/lib/client/deskState";
import { notebookEditor } from "./notebookEditor";
import { pageRows, positionRows } from "./notebookText";

type Drag = {id:number;start:THREE.Vector3;time:number;right:boolean;kind:"move"|"flip"|"write";
  click?:{x:number;y:number};
  ink?:InkLine[];line?:InkLine};
type Turn = {from:number;to:number;t:number;v:number;target:number;held:boolean;grip:number};
const unit=(n:number)=>THREE.MathUtils.clamp(n,0,1);

export class AcademicNotebook {
  private model?: ReturnType<typeof notebookModel>;
  private current?: Notebook;
  private drag?: Drag;
  private flip?: Turn;
  private pan?:{id:number;start:THREE.Vector3;right:boolean;click:boolean};
  private editor?: {el:HTMLTextAreaElement;n:number;follow:boolean;mirror:ReturnType<typeof notebookEditor>};
  private hidden?:string;
  private measured?:{clip:Citation;width:number;layout:QuoteLayout};
  private preview?:{key:string;since:number;drawn:boolean};
  private metrics=document.createElement("canvas").getContext("2d")!;
  private textHit?:{pad:Notebook;n:number;rows:ReturnType<typeof pageRows>};
  get reducedMotion() {return this.reduced;}
  private reduced=false;
  get visible() { return !!this.model?.group.visible; }
  get busy() { return !!this.drag || !!this.pan; }
  finishTyping() { this.editor?.el.blur(); }
  get animating() { return !!this.flip && !this.flip.held; }
  private get canvas() { return this.world.renderer.domElement; }

  constructor(private desk:DeskSession,private world:DeskWorld,private invalidate?:()=>void) {
    desk.notebookView=this;
    this.canvas.parentElement!.addEventListener("wheel",this.wheel,{capture:true,passive:false});
  }
  dispose() {
    this.editor?.mirror.canvas.remove();
    if (this.editor) this.desk.setSelection();
    this.canvas.parentElement?.removeEventListener("wheel",this.wheel,true);
    this.editor?.el.remove();
    if (this.desk.notebookView===this) this.desk.notebookView=undefined;
    this.model?.dispose();
  }

  private wheel=(e:WheelEvent)=>{
    if (!this.visible || this.desk.blocked || (!this.desk.detail && !this.hit(e))) return;
    e.preventDefault();
    e.stopPropagation();
    if (this.busy || this.flip) return;
    if (!this.desk.detail) {
      if (e.deltaY<0) this.desk.focusNotebook();
      return;
    }
    this.zoom(Math.exp(-e.deltaY*(e.ctrlKey?.01:e.deltaMode===1?.05:.002)),e);
  };
  private frame(zoom:number,x:number,y:number) {
    const boundX=(1-1/zoom)*1.18, boundY=(1-1/zoom)*.87;
    this.desk.setDetail({zoom,x:THREE.MathUtils.clamp(x,-boundX,boundX),y:THREE.MathUtils.clamp(y,-boundY,boundY)});
  }
  zoom=(factor:number,e?:MouseEvent)=>{
    const d=this.desk.detail;
    if (!d || this.busy) return;
    const zoom=THREE.MathUtils.clamp(d.zoom*factor,1,4);
    const k=1-d.zoom/zoom;
    const p=e && this.visible ? this.point(e):undefined;
    this.frame(zoom,d.x+(p?(p.x-d.x-.051)*k:0),d.y+(p?(p.y-d.y+.024)*k:0));
  };

  tick(dt:number,active:boolean,reduced:boolean):void {
    this.reduced=reduced;
    const pad=this.desk.initial.notebook;
    if (!active || !pad?.visible) {
      for (const rail of this.desk.notebookRails) if (rail) rail.hidden=true;
      if (this.model?.group.visible) {
        this.editor?.el.blur();
        this.model.group.visible=false;
        this.drag=this.flip=this.current=undefined;
        this.world.renderer.shadowMap.needsUpdate=true;
      }
      return;
    }
    if (!this.model) {
      this.model=notebookModel(this.world.desk.morning);
      this.world.scene.add(this.model.group);
      // Expand old fixed previews in place. If the notebook is full, leave
      // the original and its complete source untouched.
      for (const [n,leaf] of Object.entries(pad.pages)) {
        for (const c of placedQuotes(leaf)) {
          if (!c.lines) this.resizeCitation(c.id,+n,c.box.width===WIDTH,false);
        }
      }
      if (this.desk.initial.notebook!==pad) return this.tick(dt,active,reduced);
    }
    const model=this.model;
    model.group.visible=true;
    const morning=this.world.desk.morning;
    const compact=morning && !this.desk.detail;
    model.group.scale.set(compact?diary.size:1,compact?diary.size:1,1);
    const center=compact ? this.desk.plan.pad : pad;
    if (!this.drag) model.group.position.set(center.x,center.y,0);
    model.group.updateMatrixWorld();
    if (model.setMorning(morning)) model.show(pad,this.editor?.n,this.flip?.to,this.hidden);
    if (this.current!==pad) {

      if (!this.editor && !this.flip) model.show(pad,undefined,pad.spread,this.hidden);
      this.world.renderer.shadowMap.needsUpdate=true;
      this.current=pad;
    }
    const visible=!!this.desk.detail;
    if (model.pen.visible!==visible) this.world.renderer.shadowMap.needsUpdate=true;
    model.pen.visible=visible;
    const f=this.flip;
    if (f) {
      if (!f.held) {
        for (let remaining=Math.min(.08,dt);remaining>0;) {
          const h=Math.min(1/120,remaining);
          f.v+=((f.target-f.t)*190-23*f.v)*h;
          f.t=unit(f.t+h*f.v);
          remaining-=h;
        }
        if (reduced || Math.abs(f.target-f.t)<.001) {
          this.flip=undefined;
          if (f.target===(f.to>f.from?1:0)) this.desk.turnNotebook(f.to);
          model.show(this.desk.initial.notebook!);
          if (!reduced) playSettle(.55);
        }
      }
      if (this.flip) model.curve(f.t,f.grip,f.v);
      this.world.renderer.shadowMap.needsUpdate=true;
    }
    if (this.desk.notebookRails.length) this.positionTabs();
    if (this.editor) {
      this.world.view.updateMatrixWorld();
      this.placeEditor();
    }
  }

  private positionTabs() {
    const {clientWidth:w,clientHeight:h}=this.canvas;
    const camera=this.world.view;
    camera.updateMatrixWorld();
    this.desk.notebookRails.forEach((rail,i)=>{
      if (!rail) return;
      const side=i?1:-1;
      const edge=(y:number)=>{
        const p=new THREE.Vector3(side*(GAP+W),y,this.model!.pages[i].mesh.position.z)
          .applyMatrix4(this.model!.group.matrixWorld).project(camera);
        return {x:(p.x+1)*w/2,y:(1-p.y)*h/2};
      };
      const a=edge(.6),b=edge(-.6);
      const top=Math.max(60,a.y),bottom=Math.min(h-74,b.y);
      const close=!!this.desk.detail;
      rail.hidden=bottom-top<30 || (!close && (a.x<0 || a.x>w));
      if (rail.hidden) return;
      const slope=(b.x-a.x)/(b.y-a.y);
      const margin=rail.offsetWidth+2;
      const x=(y:number)=>THREE.MathUtils.clamp(a.x+(y-a.y)*slope-side*2,margin,w-margin);
      const skew=(x(bottom)-x(top))/(bottom-top);
      rail.style.maxHeight=Math.round(bottom-top)+"px";
      rail.style.transform=`matrix(1,0,${skew.toFixed(4)},1,${Math.round(x(top))},${Math.round(top)})`;
    });
  }

  turn=(to:number,held=false,grip=0)=>{
    const pad=this.desk.initial.notebook;
    if (pad?.visible && !this.visible) this.tick(0,true,this.reduced);
    if (!this.visible || !pad || this.flip || this.desk.blocked || to===pad.spread || to<0 || to>=NOTE_PAGES/2) return;
    this.editor?.el.blur();
    const forward=to>pad.spread;
    if (this.reduced || Math.abs(to-pad.spread)>1) {
      this.desk.turnNotebook(to);
      return;
    }
    this.flip={from:pad.spread,to,t:forward?0:1,v:0,target:forward?1:0,held,grip};
    this.model!.show(pad,undefined,to);
    this.invalidate?.();
    if (!held) playFlip(.65);
  };

  edit=(right:boolean,start?:PointerEvent)=>{
    const pad=this.desk.initial.notebook;
    if (pad?.visible && !this.visible) this.tick(0,true,this.reduced);
    if (!this.visible || !pad || this.flip || this.desk.blocked) return;
    this.editor?.el.blur();
    const n=pad.spread*2+(right?2:1);
    this.desk.notebookPage=n;
    const slots=writingRows(pad.pages[n]),rows=slots.length;
    if (!rows) return;
    const el=document.createElement("textarea");
    el.value=pad.pages[n]?.text??"";
    el.maxLength=2500;
    el.setAttribute("aria-label",tr("Запись в блокноте"));
    el.style.cssText=`position:absolute;left:0;top:0;z-index:2;transform-origin:top left;resize:none;border:0;outline:0;
      background:transparent;padding:0;margin:0;color:${pad.textColor??DEFAULT_INK};font:${noteFont(pad.font)};line-height:${STEP}px;
      width:${WIDTH}px;height:${STEP*rows}px;overflow:hidden;user-select:text;white-space:pre-wrap;overflow-wrap:anywhere`;
    this.model!.show(pad,n);
    this.invalidate?.();
    this.canvas.parentElement!.append(el);
    el.addEventListener("pointerdown",e=>{
      if (e.button || !this.noteAt(this.point(e))) return;
      e.stopImmediatePropagation();
      this.down(e);
    },true);
    // The second press lands on the freshly created editor, not the canvas.
    if (start) el.onpointerdown=e=>{
      el.onpointerdown=null;
      if (e.button || e.timeStamp-start.timeStamp>450 ||
          Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>6) return;
      e.preventDefault();
      el.blur();
      if (!this.desk.detail) this.desk.focusNotebook();
      else this.zoom(this.desk.detail.zoom>1?0:2,e);
    };
    const mirror=notebookEditor(el,slots,e=>this.localPoint(this.point(e),right),this.desk,n,()=>{
      if (this.editor) this.editor.follow=true;
      this.invalidate?.();
    });
    const editor={el,n,follow:true,mirror};
    this.editor=editor;
    el.onkeyup=e=>{
      if (/^(Arrow|Home|End|Page)/.test(e.key)) {
        editor.follow=true;
        this.invalidate?.();
      }
    };
    el.onkeydown=e=>{
      e.stopPropagation();
      if (e.key==="Escape" || ((e.ctrlKey || e.metaKey) && e.key==="Enter")) {
        e.preventDefault();
        el.blur();
      }
    };
    el.onblur=()=>{
      if (mirror.held) return;
      this.desk.setSelection();
      mirror.canvas.remove();
      this.editor=undefined;
      el.remove();
      const p=this.desk.initial.notebook;
      if (p) this.model?.show(p);
      this.invalidate?.();
    };
    el.focus({preventScroll:true});
    if (start) mirror.begin(start);
    else el.setSelectionRange(el.value.length,el.value.length);
    mirror.render();
    this.placeEditor();
  };

  private placeEditor() {
    const {el,n,mirror}=this.editor!;
    const mesh=this.model!.pages[1-n%2].mesh;
    const corner=mesh.position.clone();
    corner.x-=W/2;
    corner.y+=H/2;
    // Project the live editor through the same tilted lens as the paper.
    corner.x+=margin(n%2===0)*W/PX;
    corner.y-=TOP*H/PY;
    const c=this.world.view,w=this.canvas.clientWidth/2,h=this.canvas.clientHeight/2;
    const local=new THREE.Matrix4().makeScale(W/PX,-H/PY,1).setPosition(corner);
    const m=new THREE.Matrix4().set(w,0,0,w,0,-h,0,h,0,0,1,0,0,0,0,1)
      .multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(this.model!.group.matrixWorld).multiply(local).elements;
    m[2]=m[6]=m[14]=m[11]=0;
    m[10]=1;
    el.style.transform="matrix3d("+m.join(",")+")";
    mirror.canvas.style.transform=el.style.transform;
    const d=this.desk.detail;
    if (this.editor!.follow && d && d.zoom>1) {
      this.editor!.follow=false;
      const caret=mirror.caret(),x=caret.x,y=caret.y+caret.height/2;
      const depth=m[3]*x+m[7]*y+m[15];
      const sx=(m[0]*x+m[4]*y+m[12])/depth,sy=(m[1]*x+m[5]*y+m[13])/depth;
      const scale=(m[0]/depth)*PX/W;
      const dx=sx-THREE.MathUtils.clamp(sx,65,w*2-65);
      const dy=sy-THREE.MathUtils.clamp(sy,112,h*2-125);
      if (dx || dy) this.frame(d.zoom,d.x+dx/scale,d.y-dy/scale);
    }
  }

  private point(e:MouseEvent) {
    const rect=this.canvas.getBoundingClientRect(),cam=this.world.view;
    const p=new THREE.Vector3(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height,0).unproject(cam);
    const group=this.model!.group;
    const at=(z:number)=>group.worldToLocal(cam.position.clone().lerp(p,(cam.position.z-z)/(cam.position.z-p.z)));
    return at(this.model!.pages[+(at(.112).x>0)].mesh.position.z);
  }
  hit(e:MouseEvent) {
    if (!this.visible) return false;
    const p=this.point(e);
    return Math.abs(p.y)<.748 && Math.abs(p.x)<1.05;
  }
  private paperPoint(p:THREE.Vector3) {
    return {x:unit((p.x-(p.x>0?GAP:-GAP-W))/W),y:unit(.5-p.y/H)};
  }
  private noteAt(p:THREE.Vector3) {
    const pad=this.desk.initial.notebook;
    if (!pad?.marks?.length) return;
    const page=pad.spread*2+(p.x>0?2:1);
    const {x,y}=this.paperPoint(p);
    return pad.marks.findLast(mark=>mark.type==="note" && mark.page===page &&
      Math.abs(mark.data.x-x)<.032 && Math.abs(mark.data.y-y)*H/W<.032);
  }
  private localPoint(p:THREE.Vector3,right:boolean) {
    return {x:(p.x-(right?GAP:-GAP-W))*PX/W-margin(right),y:(.5-p.y/H)*PY-TOP};
  }
  hideCitation(id?:string) {
    if (this.hidden===id) return;
    this.hidden=id;
    const pad=this.desk.initial.notebook;
    if (pad && !this.flip && this.visible && (!id || [1,2].some(i=>
      pad.pages[pad.spread*2+i]?.citations?.some(c=>c.id===id)))) this.model!.show(pad,undefined,pad.spread,id);
    this.invalidate?.();
  }
  // Wait for the pointer to settle on a row before reflowing a full sheet.
  // The temporary gap is purely visual and is never saved in the notebook.
  get previewPending() { return !!this.preview && !this.preview.drawn; }
  previewText(c:Citation,target?:{parts:CitationPart[]}) {
    const pad=this.desk.initial.notebook;
    if (!this.model || !pad || this.flip || !this.visible) {
      this.preview=undefined;
      return;
    }
    const part=target?.parts[0];
    const key=part && [part.n,part.clip.box.y,part.clip.box.width,part.clip.box.rows].join("/");
    if (this.preview && this.preview.key!==key) {
      if (this.preview.drawn) this.model.show(pad,undefined,pad.spread,this.hidden);
      this.preview=undefined;
    }
    if (!target || !key || !part || (target.parts.length===1 && !pad.pages[part.n]?.text)) return;
    const gap=this.preview??={key,since:performance.now(),drawn:false};
    if (gap.drawn || performance.now()-gap.since<65) return;
    const temp=replaceCitation(pad,c.id,target.parts);
    for (const {n} of target.parts) {
      if (Math.floor((n-1)/2)===pad.spread) this.model.draw(temp,n,n===part.n?c.id:undefined);
    }
    gap.drawn=true;
  }
  followCitation(id:string,n:number) {
    const pad=this.desk.initial.notebook;
    const box=placedQuotes(pad?.pages[n]).find(c=>c.id===id)?.box;
    if (!pad || !box) return;
    const spread=Math.floor((n-1)/2);
    const right=n%2===0;
    if (spread!==pad.spread) this.turn(spread);
    else if (!this.desk.detail) this.desk.focusNotebook();
    const zoom=this.desk.detail?.zoom;
    if (zoom) {
      const scale=spread===pad.spread?Math.max(zoom,1.6):zoom;
      const x=(right?GAP:-GAP-W)+(margin(right)+box.x+box.width/2)*W/PX;
      const y=(.5-(TOP+box.y+Math.min(clipHeight(box)/2,PY*.44/scale))/PY)*H;
      this.frame(scale,x-.051,y+.024);
    }
    this.invalidate?.();
  }
  private placement(n:number,box:ClipBox) {
    const right=n%2===0;
    const center=this.model!.pages[+right].mesh.position.clone();
    center.x+=((box.x+margin(right)+box.width/2)/PX-.5)*W;
    const paperHeight=clipHeight(box);
    center.y+=(.5-(TOP+box.y+paperHeight/2)/PY)*H;
    center.z+=.006;
    const group=this.model!.group;
    group.localToWorld(center);
    return {n,box,center,width:box.width*W/PX*group.scale.x,height:paperHeight*H/PY*group.scale.y,paperHeight,style:this.desk.initial.notebook};
  }
  private layout(c:Citation,n:number,box:ClipBox,layout:QuoteLayout,pad=this.desk.initial.notebook!) {
    const plan=paginateCitation(pad,c,n,box,layout.lines,
      leaf=>pageRows(this.metrics,leaf,pad),(page,area,ink)=>ink.some(line=>{
        const pts=line.points,m=margin(page%2===0),r=line.width*PX/2;
        for (let i=0;i<pts.length;i+=2) {
          const j=Math.max(0,i-2);
          if (crossesBox(area,r,pts[j]*PX-m,pts[j+1]*PY-TOP,pts[i]*PX-m,pts[i+1]*PY-TOP)) return true;
        }
        return false;
      }),layout.heights);
    formatParts(c,plan.parts);
    return plan;
  }
  setFont=(font:NotebookFont)=>{
    const pad=this.desk.initial.notebook;
    if (!pad || this.flip || this.busy || this.hidden) return false;
    if (font===(pad.font??"georgia")) return true;
    this.finishTyping();
    // Reserve each starting position first. Rebuild continuations against a
    // private copy, then commit once, only if every page still fits.
    let next:Notebook={...pad,font,pages:{}};
    for (const [key,leaf] of Object.entries(pad.pages)) {
      const starts=placedQuotes(leaf).filter(c=>!c.from)
        .map(c=>({...c,box:{...c.box,rows:2}}));
      next.pages[+key]={...leaf,citations:starts};
      if (leaf.text && !positionRows(pageRows(this.metrics,leaf,next),writingRows(next.pages[+key]))) return false;
    }
    for (const [key,leaf] of Object.entries(pad.pages)) {
      for (const c of placedQuotes(leaf)) {
        if (c.from) continue;
        const rows=quoteLines(this.metrics,c,c.box.width,false,font);
        const plan=this.layout(c,+key,c.box,rows,next);
        if (plan.blocked || plan.full) return false;
        next=replaceCitation(next,c.id,plan.parts);
      }
    }
    this.measured=undefined;
    this.desk.applyNotebookFont(next);
    this.invalidate?.();
    return true;
  };
  resizeCitation=(id:string,n:number,wide:boolean,undo=true,formats?:NoteRun[])=>{
    const pad=this.desk.initial.notebook;
    const clip=placedQuotes(pad?.pages[n]).find(c=>c.id===id && !c.from);
    if (!clip || this.flip) return false;
    if (formats) clip.formats=formats;
    const width=wide?WIDTH:QUOTE_WIDTH;
    const x=Math.max(0,Math.min(WIDTH-width,clip.box.x+(clip.box.width-width)/2));
    const rows=quoteLines(this.metrics,clip,width,false,pad?.font);
    const plan=this.layout(clip,n,{...clip.box,x,width},rows);
    if (plan.blocked || plan.full) return false;
    this.desk.addCitation(plan.parts,undo);
    this.invalidate?.();
    return true;
  };
  previewCitation(c:Citation,e:MouseEvent,wide:boolean,offset?:{x:number;y:number}) {
    const pad=this.desk.initial.notebook;
    if (!this.visible || !this.model || !pad || this.flip) return;
    const p=this.point(e);
    if (Math.abs(p.x)<.06 || Math.abs(p.x)>GAP+W || Math.abs(p.y)>H/2) return;
    const right=p.x>0,n=pad.spread*2+(right?2:1),local=this.localPoint(p,right);
    const width=wide?WIDTH:QUOTE_WIDTH;
    if (this.measured?.clip!==c || this.measured.width!==width)
      this.measured={clip:c,width,layout:quoteLines(this.metrics,c,width,false,pad.font)};
    const rows=this.measured.layout;
    const height=rows.heights?.reduce((sum,h)=>sum+h,0)??rows.lines.length*STEP;
    // Keep the grab near the start of a long extract, so it can spill over
    // instead of shifting upwards when the pointer reaches the bottom.
    const grip=offset?Math.min(offset.y,height+.5*STEP):Math.min(2.5*STEP,(height+STEP)/2);
    const minRows=1+Math.ceil((rows.heights?.[0]??STEP)/STEP);
    const anchor=quoteBox({x:local.x+(offset?.x??0)*width,y:local.y-grip+STEP*minRows/2},width,minRows);
    const plan=this.layout(c,n,anchor,rows);
    const part=plan.parts[0]?.clip;
    const box=part?.box??{...anchor,rows:Math.min(Math.ceil(height/STEP)+1,NOTE_ROWS-anchor.y/STEP)};
    return {...this.placement(n,box),...plan,part};
  }
  citationHit(e:PointerEvent) {
    if (!this.visible || this.flip || this.busy || !this.desk.initial.notebook?.visible) return;
    const p=this.point(e);
    if (this.noteAt(p)) return;
    const pad=this.desk.initial.notebook;
    const right=p.x>0,n=pad.spread*2+(right?2:1);
    const {x,y}=this.localPoint(p,right);
    const part=placedQuotes(pad.pages[n]).find(({box})=>crossesBox(box,0,x,y));
    if (!part) return;
    const clip=part.from?pad.pages[part.from].citations?.find(c=>c.id===part.id):part;
    if (!clip) return;
    const {box}=part;
    const source=y-box.y>=clipHeight(box)+5-STEP;
    const next=source && part.next && box.x+box.width-x<nextLabel(this.metrics,part.next).width+18?part.next:undefined;
    return {clip,part,source,next,...this.placement(n,box),
      offset:{x:.5-(x-box.x)/box.width,y:y-box.y}};
  }
  private hitText(p:THREE.Vector3) {
    const pad=this.desk.initial.notebook;
    if (!pad) return false;
    const right=p.x>0,n=pad.spread*2+(right?2:1),leaf=pad.pages[n];
    if (!leaf?.text) return false;
    const {x,y}=this.localPoint(p,right);
    if (x< -8 || x>WIDTH+8) return false;
    if (this.textHit?.pad!==pad || this.textHit.n!==n) {
      const rows=pageRows(this.metrics,leaf,pad);
      positionRows(rows,writingRows(leaf));
      this.textHit={pad,n,rows};
    }
    const row=this.textHit.rows.find(row=>row.y<=y && row.y+row.height>y);
    return !!row && row.end>row.start && x>=row.x-8 && x<row.width+8;
  }
  private kind(p:THREE.Vector3,tool:Tool) {
    if (Math.abs(p.x)<.082 || Math.abs(p.y)>H/2 || Math.abs(p.x)>GAP+W) return "move";
    if (tool==="hand" && (Math.abs(p.x)>.845 || (this.desk.detail?.zoom??1)>1) && this.hitText(p)) return "select";
    if (tool==="hand" && Math.abs(p.x)>.845) {
      // The outer margin turns the sheet. The ruled area is still writable.
      const {x,y}=this.localPoint(p,p.x>0);
      if (x<0 || x>WIDTH || y<0 || y>=NOTE_ROWS*STEP) return "flip";
    }
    if (tool==="hand" && this.world.desk.morning && !this.desk.detail && !this.hitText(p)) return "paper";
    return "write";
  }
  down(e:PointerEvent,tool:Tool="hand",color="#193454",width=.004) {
    if (this.busy) return true;
    if (this.desk.detail && this.visible && e.button===1) {
      e.preventDefault();
      this.editor?.el.blur();
      this.pan={id:e.pointerId,start:this.point(e),right:false,click:false};
      this.canvas.setPointerCapture(e.pointerId);
      return true;
    }
    if (e.button!==0 || !this.hit(e)) return false;
    e.preventDefault();
    this.editor?.el.blur();
    if (this.flip || this.desk.blocked) return true;
    const p=this.point(e), right=p.x>0, pad=this.desk.initial.notebook!;
    const page=pad.spread*2+(right?2:1);
    this.desk.notebookPage=page;
    if (tool==="hand" || tool==="note" || tool==="eraser") {
      const mark=this.noteAt(p);
      if (mark?.type==="note") {
        if (tool==="eraser") this.desk.saveNotebookMark(mark,true);
        else this.desk.showNotebookNote({mark,x:e.clientX,y:e.clientY});
        return true;
      }
      if (tool==="note" && Math.abs(p.x)>.07 && Math.abs(p.x)<=GAP+W && Math.abs(p.y)<=H/2) {
        this.desk.showNotebookNote({x:e.clientX,y:e.clientY,mark:{page,id:newRevision(),type:"note",
          color,createdAt:new Date().toISOString(),data:{...this.paperPoint(p),text:""}}});
        return true;
      }
    }
    const kind=this.kind(p,tool);
    if (kind==="select") { this.edit(right,e);return true; }
    if (this.desk.detail && (kind==="move" || (kind==="write" && tool==="hand" && this.desk.detail.zoom>1))) {
      this.pan={id:e.pointerId,start:p,right,click:kind==="write"};
      this.canvas.setPointerCapture(e.pointerId);
      return true;
    }
    if (kind==="write" && tool==="hand") { this.edit(right,e);return true; }
    if (kind==="flip") {
      this.turn(pad.spread+(right?1:-1),true,p.y*2/H);
      if (!this.flip) return true;
    }
    // On the small diary, a click still edits the page. Dragging blank
    // paper moves it without making the user aim for the narrow binding.
    const d:Drag={id:e.pointerId,start:p,time:e.timeStamp,right,kind:kind==="paper"?"move":kind,
      click:kind==="paper"?{x:e.clientX,y:e.clientY}:undefined};
    this.drag=d;
    this.canvas.setPointerCapture(e.pointerId);
    if (kind==="write") {
      const n=pad.spread*2+(right?2:1);
      d.ink=[...(pad.pages[n]?.ink??[])];
      if (tool!=="eraser") {
        d.line={color,width:tool==="highlight"?.035:Math.min(.024,width),points:[]};
        d.ink.push(d.line);
      }
      this.trace(d,p);
    }
    return true;
  }
  private trace(d:Drag,p:THREE.Vector3) {
    const pad=this.desk.initial.notebook!,n=pad.spread*2+(d.right?2:1);
    const u=unit((p.x-(d.right?GAP:-GAP-W))/W),v=unit(.5-p.y/H);
    const prev=d.line?.points,m=margin(d.right);
    const x=prev?.at(-2)??u,y=prev?.at(-1)??v;
    if (placedQuotes(pad.pages[n]).some(({box})=>crossesBox(box,(d.line?.width??0)*PX/2,
        x*PX-m,y*PY-TOP,u*PX-m,v*PY-TOP))) return;
    if (d.line) d.line.points.push(u,v);
    else d.ink=d.ink!.filter(line=>!line.points.some((x,i,a)=>i%2===0 && Math.hypot(x-u,a[i+1]-v)<.035));
    this.model!.draw({...pad,pages:{...pad.pages,[n]:{...pad.pages[n],text:pad.pages[n]?.text??"",ink:d.ink!}}},n);
  }
  move(e:PointerEvent,tool:Tool="hand") {
    if (this.pan) {
      const d=this.desk.detail;
      if (this.pan.id===e.pointerId && d) {
        const delta=this.pan.start.clone().sub(this.point(e));
        if (!this.pan.click || delta.length()>.004) {
          this.pan.click=false;
          this.canvas.style.cursor="grabbing";
          this.frame(d.zoom,d.x+delta.x,d.y+delta.y);
        }
      }
      return true;
    }
    const d=this.drag;
    if (!d) {
      if (!this.hit(e)) return false;
      const p=this.point(e),kind=this.kind(p,tool);
      if ((tool==="hand" || tool==="note") && this.noteAt(p)) {
        this.canvas.style.cursor="pointer";
        return true;
      }
      this.canvas.style.cursor=kind==="select"?"text":kind==="flip"?"pointer":kind==="move" || kind==="paper" || (tool==="hand" && (this.desk.detail?.zoom??1)>1)?"grab":tool==="hand"?"text":"crosshair";
      return true;
    }
    if (d.id!==e.pointerId) return true;
    const p=this.point(e);
    if (d.kind==="move") {
      if (d.click && Math.hypot(e.clientX-d.click.x,e.clientY-d.click.y)<6) return true;
      d.click=undefined;
      const pos=this.model!.group.position;
      const delta=p.sub(d.start).multiply(this.model!.group.scale).applyQuaternion(this.model!.group.quaternion);
      pos.set(bound(pos.x+delta.x),bound(pos.y+delta.y),0);
      this.canvas.style.cursor="grabbing";
      this.world.renderer.shadowMap.needsUpdate=true;
    } else if (d.kind==="write") this.trace(d,p);
    else if (this.flip) {
      const f=this.flip;
      const t=Math.acos(THREE.MathUtils.clamp(p.x/Math.abs(d.start.x),-1,1))/Math.PI;
      f.v=.6*f.v+.4*(t-f.t)*1000/Math.max(8,e.timeStamp-d.time);
      f.t=t;
      d.time=e.timeStamp;
    }
    return true;
  }
  up(e:PointerEvent) {
    if (this.pan?.id===e.pointerId) {
      const pan=this.pan;
      this.pan=undefined;
      if (pan.click && e.type==="pointerup" && this.desk.detail) this.edit(pan.right,e);
      return true;
    }
    const d=this.drag;
    if (!d || e.pointerId!==d.id) return false;
    if (d.kind==="move" && e.type==="pointerup") this.move(e);
    this.drag=undefined;
    const cancel=e.type==="pointercancel";
    const pad=this.desk.initial.notebook!;
    if (d.kind==="move") {
      const pos=this.model!.group.position;
      const original=this.world.desk.morning ? this.desk.plan.pad : pad;
      if (cancel) pos.set(original.x,original.y,0);
      else if (d.click) this.edit(d.right,e);
      else if (pos.x!==original.x || pos.y!==original.y) this.desk.moveNotebook(pos.x,pos.y);
    } else if (d.kind==="write") {
      if (!cancel && (!d.line || d.line.points.length)) this.desk.writePage(pad.spread*2+(d.right?2:1),{ink:d.ink!});
      else this.model!.show(pad);
    } else if (this.flip) {
      const f=this.flip;
      f.held=false;
      if (e.timeStamp-d.time>85) f.v=0;
      if (cancel) f.target=d.right?0:1;
      else if (this.point(e).distanceTo(d.start)>.018) f.target=f.t+.075*f.v>.5?1:0;
      playFlip(.65);
    }
    return true;
  }
}
