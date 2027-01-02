import * as THREE from "three";
import { candleHolder, deskMaterial, fountainPen } from "./desk";
import { LIGHTS, type Settings } from "@/lib/client/settings";
import type { DeskSession } from "@/lib/client/deskSession";
import { bound } from "@/lib/client/deskState";
import { AcademicNotebook } from "./AcademicNotebook";
import { DeskCards } from "./DeskCards";
import { MorningDesk } from "./MorningDesk";
import type { Tool } from "./BookScene";

export class DeskWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(21, 1, 0.05, 300);
  private readonly closeCamera = new THREE.PerspectiveCamera(21,1,.4,30);
  private surfaceHeight = 0;
  private close=false;
  get view() { return this.close ? this.closeCamera : this.camera; }
  readonly ambient = new THREE.AmbientLight();
  readonly lamp = new THREE.SpotLight();
  readonly desk = deskMaterial(()=>this.morning?.paint.tile);
  morning?: MorningDesk;
  private session?:DeskSession;
  invalidate?:()=>void;
  bind(session?:DeskSession,invalidate?:()=>void) {
    this.session=session;
    this.invalidate=invalidate;
    this.morning?.bind(session,invalidate);
  }
  configure(settings:Settings,loaded?:()=>void) {
    if(this.desk.morning && settings.deskSkin!=="morning") this.morning?.paint.release();
    this.desk.update(settings,loaded ?? this.invalidate);
    if (this.desk.morning && !this.morning) {
      this.morning=new MorningDesk(this.renderer,this.camera,()=>this.warming);
      this.morning.bind(this.session,this.invalidate);
      this.scene.add(this.morning.group);
    }
    this.morning?.configure(settings);
    this.lamp.shadow.intensity=.68;
    this.lamp.shadow.radius=this.close?3:8;
    this.surface.parent!.position.z=this.desk.morning?0:this.close?.066:this.surfaceHeight;
    this.renderer.shadowMap.needsUpdate=true;
  }
  readonly pen = fountainPen();
  readonly candle = candleHolder();
  private readonly surface = new THREE.Mesh(new THREE.PlaneGeometry(144,144),this.desk.material);
  private readonly mirror = new THREE.PerspectiveCamera();
  private readonly reflection = new THREE.WebGLRenderTarget(1,1,{
    generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter
  });
  private readonly lastView = new THREE.Matrix4();
  private retryPrograms = false;
  private warming?: Promise<void>;
  private warmed=false;
  private retried = false;
  private dirty = true;
  private lastFrame = 0;

  constructor(host: HTMLElement, PH: number, contact?: THREE.Mesh) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    // Some software WebGL drivers occasionally fail an entire batch of
    // links with empty logs. Never reuse that batch for the rest of the session.
    this.renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      const logs=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)]
        .filter(s=>s?.trim()).join("\n");
      if (!logs && !this.retried && !gl.isContextLost()) {
        if (!this.retryPrograms) console.warn("WebGL link returned no diagnostics; rebuilding desk materials once.");
        this.retryPrograms=true;
      } else console.error("Bookworm WebGL shader link failed",logs || gl.getError());
    };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const el = this.renderer.domElement;
    el.addEventListener("webglcontextrestored",this.restoreLighting);
    el.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
    host.append(el);
    const desk = this.surface;
    desk.position.z = -0.04;
    desk.receiveShadow = true;
    // Неподвижная плоскость стола за нижней кромкой при максимальном наклоне книги.
    const table = new THREE.Group();
    table.add(desk, this.pen, this.candle.group);
    this.setVolume(PH, contact);
    this.scene.add(table);

    this.lamp.castShadow = true;
    this.lamp.decay = 0;
    this.lamp.penumbra = 0.83;
    this.lamp.shadow.mapSize.set(1536, 1536);
    this.lamp.shadow.bias = -0.0004;
    this.lamp.shadow.normalBias = 0.003;
    this.lamp.shadow.radius = 8;
    this.lamp.shadow.intensity = 0.68;
    this.lamp.shadow.camera.near = 0.3;
    this.lamp.shadow.camera.far = 12;
    this.scene.add(this.ambient, this.lamp, this.lamp.target);
  }

  setVolume(height: number, contact?: THREE.Mesh) {
    const table = this.surface.parent!;
    this.surfaceHeight = -(height / 2 + 0.14) * Math.sin(THREE.MathUtils.degToRad(38));
    table.position.z = this.desk.morning ? 0 : this.close ? .066 : this.surfaceHeight;
    if (contact) table.add(contact);
    this.renderer.shadowMap.needsUpdate = true;
  }

  frameNotebook(detail:DeskSession["detail"],x=0,y=0) {
    if (!!detail!==this.close) {
      this.close=!!detail;
      this.renderer.shadowMap.needsUpdate=true;
      this.surface.parent!.position.z=this.desk.morning?0:this.close?.066:this.surfaceHeight;
      this.desk.notebook(this.close);
      this.lamp.shadow.radius=this.close?3:8;
    }
    if (!detail) return;
    const c=this.closeCamera;
    const {clientWidth:w,clientHeight:h}=this.renderer.domElement;
    c.aspect=w/Math.max(1,h);
    const span=Math.max(1.7,2.5/c.aspect,1.49*h/Math.max(1,h-132));
    const distance=span/(2*Math.tan(c.fov*Math.PI/360));
    const tilt=.15;
    c.zoom=detail.zoom;
    c.rotation.x=tilt;
    c.position.set(x+detail.x+.051,y+detail.y-.024-distance*Math.sin(tilt),.112+distance*Math.cos(tilt));
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.lamp.position.set(x-1.48,y+1.12,2.7);
    this.lamp.target.position.set(x,y,0);
    this.desk.overview(1,x-1.15,y+.66);
    this.candle.group.visible=this.pen.visible=false;
  }

  draw(camera:THREE.PerspectiveCamera) {
    if (this.desk.morning && this.morning) this.morning.paint.render(this.renderer,this.scene,camera);
    else this.renderer.render(this.scene,camera);
  }

  render(overview:boolean, final = true) {
    const {scene,view:camera,renderer,mirror,reflection,surface,desk}=this;
    if(this.retryPrograms){
      this.retryPrograms=false;
      this.retried=true;
      const materials=new Set<THREE.Material>();
      scene.traverse(o=>{
        if(o instanceof THREE.Mesh) for(const mat of [o.material].flat()) materials.add(mat);
      });
      for(const mat of materials) {
        mat.dispose();
        mat.needsUpdate=true;
      }
      renderer.shadowMap.needsUpdate=true;
      this.dirty=true;
    }
    camera.updateMatrixWorld();
    this.morning?.frame(this.close,this.lamp,this.ambient);
    if (desk.morning && this.morning) {
      // Avoid a synchronous link of the whole set of daylight shaders on
      // the switching frame. The previous scene stays on the canvas.
      if (!this.warmed && !this.close) {
        this.warming ??= this.morning.paint.compile(renderer,scene,camera).then(
          ()=>this.finishWarmup(), ()=>this.finishWarmup()
        );
        return;
      }
      this.draw(camera);
      if(this.retryPrograms) this.invalidate?.();
      return;
    }
    this.dirty ||= renderer.shadowMap.needsUpdate || !overview ||
      !camera.matrixWorld.equals(this.lastView) || !camera.projectionMatrix.equals(mirror.projectionMatrix);
    const now=performance.now();
    if (overview && (final || (this.dirty && (now-this.lastFrame>33 || !this.lastFrame)))) {
      this.lastFrame=now;
      this.dirty=false;
      this.lastView.copy(camera.matrixWorld);
      const size=renderer.getDrawingBufferSize(desk.viewport);
      const scale=Math.min(.5,768/Math.max(size.x,size.y));
      reflection.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
      mirror.copy(camera);
      mirror.position.z=2*(surface.position.z+surface.parent!.position.z)-camera.position.z;
      mirror.rotation.set(-camera.rotation.x,Math.PI,0);
      const shadow=renderer.shadowMap.needsUpdate;
      // The last reflection must see the settled shadows, even after context loss.
      renderer.shadowMap.needsUpdate=final && shadow;
      surface.visible=false;
      renderer.setRenderTarget(reflection);
      try { renderer.render(scene,mirror); }
      finally {
        renderer.setRenderTarget(null);
        surface.visible=true;
        if (!final) renderer.shadowMap.needsUpdate=shadow;
      }
    }
    desk.reflection(overview?reflection.texture:null);
    renderer.render(scene,camera);
    if (this.retryPrograms) this.invalidate?.();
  }

  private finishWarmup() {
    this.warmed=true;
    this.warming=undefined;
    this.invalidate?.();
  }

  private restoreLighting=()=>{
    // The renderer recreates its programs and textures, but our shadow map
    // and mirror are drawn on demand and their old GPU storage was lost.
    this.renderer.shadowMap.needsUpdate=true;
    this.lamp.shadow.needsUpdate=true;
    this.dirty=true;
    this.lastFrame=0;
    this.retried=false;
    this.invalidate?.();
  };

  dispose() {
    this.renderer.domElement.removeEventListener("webglcontextrestored",this.restoreLighting);
    this.invalidate=undefined;
    this.morning?.dispose();
    this.reflection.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat().filter(Boolean)) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        (mat as THREE.MeshStandardMaterial).normalMap?.dispose();
        mat.dispose();
      }
    });
    this.lamp.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

export function emptyDesk(host: HTMLElement, settings: Settings,session:DeskSession|undefined,
  selected:()=>{tool:Tool;color:string}) {
  const world = new DeskWorld(host, 1.4);
  const { camera, renderer, desk, lamp, ambient, candle } = world;
  const pad=session && new AcademicNotebook(session,world,invalidate);
  const cards=session && pad && new DeskCards(session,world,pad,undefined,undefined,invalidate);
  const light = LIGHTS[settings.light];
  lamp.position.fromArray(light.pos);
  lamp.color.set(light.key);
  lamp.angle = light.spot;
  ambient.color.set(light.ambient);
  ambient.intensity=light.ambientI;
  lamp.intensity=light.keyI*settings.brightness;
  candle.group.visible = false;
  world.pen.visible=false;
  let disposed = false;
  let raf=0, last=0;
  const el=renderer.domElement;
  world.bind(session,invalidate);
  const anchor=(e:MouseEvent)=>{
    const r=el.getBoundingClientRect();
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),.04),new THREE.Vector3())!;
  };
  let pan:{id:number;start:THREE.Vector3}|undefined;
  el.onwheel=e=>{
    if (!desk.morning || !session || session.detail || session.blocked || pad?.busy || cards?.busy || world.morning?.busy || pan) return;
    e.preventDefault();
    const area=session.morningArea();
    const p=anchor(e),old=area.constrain(session.initial.camera);
    const zoom=THREE.MathUtils.clamp(old.zoom*Math.exp(-e.deltaY*.0015),area.all.zoom,1);
    const ratio=1-old.zoom/zoom;
    session.save({camera:area.constrain({zoom,x:old.x+(p.x-old.x)*ratio,y:old.y+(p.y-old.y)*ratio})});
  };
  el.onpointerdown=e=>{
    const {tool,color}=selected();
    if (pan || world.morning?.busy) return;
    if (tool==="hand" && !pad?.busy && !cards?.busy && world.morning?.down(e)) return;
    if (((tool!=="note" || cards?.busy) && cards?.down(e)) || pad?.down(e,tool,color)) return;
    if (desk.morning && session && !session.detail && !session.blocked && (e.button===1 || (!e.button && tool==="hand"))) {
      el.setPointerCapture(e.pointerId);
      pan={id:e.pointerId,start:anchor(e)};
    }
  };
  el.onpointermove=e=>{
    if (pan && session) {
      if (pan.id===e.pointerId) {
        const delta=anchor(e).sub(pan.start);
        const zoom=session.initial.camera.zoom;
        const y=camera.position.y+Math.tan(camera.rotation.x)*camera.position.z;
        session.save({camera:session.morningArea().constrain({zoom,x:bound(camera.position.x-delta.x),y:bound(y-delta.y)})});
      }
      return;
    }
    if (!pad?.busy && !cards?.busy && (world.morning?.busy || selected().tool==="hand") && world.morning?.move(e)) return;
    if(!pad?.busy && (selected().tool!=="note" || cards?.busy) && cards?.move(e)) return;
    if(!pad?.move(e,selected().tool)) el.style.cursor="";
    if (pad?.busy) invalidate();
  };
  el.onpointerup=el.onpointercancel=(e:PointerEvent)=>{
    if (pan?.id===e.pointerId) pan=undefined;
    if (world.morning?.up(e) || cards?.up(e) || pad?.up(e)) invalidate();
  };
  world.configure(settings, () => { if (!disposed) paint(); });
  function invalidate() {
    if (!disposed && !raf) raf=requestAnimationFrame(frame);
  }
  function frame(time:number) {
    raf=0;
    const state=session?.initial;
    const focus=state && (desk.morning || state.notebook?.visible || state.cards?.length) ? state.camera : {x:0,y:0,zoom:.78};
    const {x,y,zoom}=desk.morning && session ? session.morningArea().constrain(focus) : focus;
    const tilt=desk.morning?Math.min(.78,THREE.MathUtils.degToRad(settings.tilt)*1.84):0;
    const distance=desk.morning ? Math.max(1.99,3.98/camera.aspect)*.78/(2*Math.tan(camera.fov*Math.PI/360)*zoom)
      : Math.max(5.1,6.4/camera.aspect)/zoom;
    camera.rotation.x=tilt;
    camera.position.set(x,y-distance*Math.sin(tilt),distance*Math.cos(tilt));
    camera.updateMatrixWorld();
    lamp.position.fromArray(light.pos);
    lamp.position.x+=x;
    lamp.position.y+=y;
    lamp.target.position.set(x,y,0);
    desk.overview(zoom,x,y);
    world.frameNotebook(session?.detail,state?.notebook?.x,state?.notebook?.y);
    pad?.tick(last ? Math.min(.04,(time-last)/1000) : 0,true,!!settings.reducedMotion);
    cards?.tick(!session?.detail);
    if (pad?.animating) invalidate();
    world.render(!!pad?.visible || !!state?.cards?.length, !raf);
    last=raf ? time : 0;
  }
  function paint() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate=true;
    invalidate();
  }
  const unsubscribe=session?.subscribe(invalidate);
  const observer = new ResizeObserver(paint);
  observer.observe(host);
  paint();
  return () => {
    observer.disconnect();
    unsubscribe?.();
    cancelAnimationFrame(raf);
    disposed = true;
    cards?.dispose();
    pad?.dispose();
    world.dispose();
  };
}
