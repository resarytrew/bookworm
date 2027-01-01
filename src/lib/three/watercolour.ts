import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { rng } from "@/lib/client/textures";

// One tile per desk. Separate channels describe wet pigment, the darker
// edges of drying washes, coarse paper tooth and fine fibres.
function pigmentTile() {
  const size=512, random=rng(713);
  const values=Float32Array.from({length:size*size},()=>random()-.5);
  function noise(x:number,y:number,n:number) {
    const i=Math.floor(x), j=Math.floor(y), mask=n-1;
    const a=(j&mask)*size,b=((j+1)&mask)*size,l=i&mask,r=(i+1)&mask;
    let u=x-i,v=y-j;
    u=u*u*(3-2*u);
    v=v*v*(3-2*v);
    return (values[a+l]*(1-u)+values[a+r]*u)*(1-v)+(values[b+l]*(1-u)+values[b+r]*u)*v;
  }
  const data=new Uint8ClampedArray(size*size*4);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++){
    const u=i/size,v=j/size,k=j*size+i;
    const grain=noise(128*u,128*v,128);
    const cloud=noise(16*u,16*v,16)+.55*noise(32*u,32*v,32);
    const fleck=noise(64*u,64*v,64)+grain*.55+.27*noise(i*.5,j*.5,256);
    const wash=noise(8*u+.89*cloud,8*v+.63*fleck,8)+.49*cloud+.24*fleck;
    data[k*4]=128+wash*171;
    data[k*4+1]=255*Math.max(0,1-18*Math.abs(wash-.035));
    data[k*4+2]=128+fleck*132+grain*47;
    data[k*4+3]=128+values[k]*191+noise(i*.25,j*.5,128)*98;
  }
  const tile=new THREE.DataTexture(new Uint8Array(data.buffer),size,size);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.magFilter=THREE.LinearFilter;
  tile.minFilter=THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps=true;
  tile.needsUpdate=true;
  return tile;
}

type Shader=Parameters<THREE.Material["onBeforeCompile"]>[0];

export function paperWash(material:THREE.MeshStandardMaterial,active:boolean) {
  const defines=material.defines??={};
  if(!!defines.WATERCOLOUR_PAPER===active) return;
  if(active) defines.WATERCOLOUR_PAPER=1;
  else delete defines.WATERCOLOUR_PAPER;
  material.needsUpdate=true;
}

// The page UVs follow its bending mesh. A narrow pooled edge, a warm
// margin and less direct light on the writing area keep the type legible.
export const paperEdges=`
  #if defined(WATERCOLOUR_PAPER) && defined(USE_MAP)
    vec2 gapUV=min(vMapUv,1.-vMapUv);
    vec2 edgeUV=gapUV/max(fwidth(vMapUv),vec2(.00001));
    float dist=min(edgeUV.x,edgeUV.y);
    float rim=1.-smoothstep(.04,1.15,dist);
    float margin=1.-smoothstep(.0,.062,min(gapUV.x,1.4*gapUV.y));
    float paperLight=dot(diffuseColor.rgb,vec3(.26,.63,.11));
    vec3 indirect=diffuseColor.rgb*vec3(.992,.956,.957);
    float sunlit=smoothstep(.42,1.13,outgoingLight.r);
    float openShade=1.-smoothstep(.52,.97,outgoingLight.r);
    outgoingLight=mix(outgoingLight,indirect, (.18+.34*sunlit)*smoothstep(.18,.61,paperLight));
    outgoingLight*=vec3(.982,.985,1.039)+vec3(.0,.0,.034)*openShade;
    outgoingLight*=1.-.15*(1.-smoothstep(.16,.74,paperLight));
    outgoingLight*=1.-margin*vec3(.025,.085,.131)-rim*vec3(.42,.50,.61);
  #endif
`;

// Work in model space, before tone conversion. Pigment follows each moving
// object, while specular highlights still respond to the lamp and camera.
export function paintSurface(shader:Shader,tile:THREE.Texture,wood=false) {
  shader.uniforms.pigments={value:tile};
  shader.vertexShader="varying vec3 paintPoint;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\npaintPoint=position;");
  shader.fragmentShader="uniform sampler2D pigments;\nvarying vec3 paintPoint;\n"+shader.fragmentShader.replace(
    "#include <opaque_fragment>",`
      vec2 p = paintPoint.xy + paintPoint.z * vec2(.58, .82);
      vec4 wash = texture2D(pigments, p * ${wood?"0.61":"1.31"});
      vec4 tooth = texture2D(pigments, vec2(p.y,-p.x)*.82 + .22);
      float stain = (wash.r-.5)*.46 + (wash.b-.5)*.42 + (tooth.a-.5)*.27 - wash.g*.14;
      stain *= mix(.48,1.,smoothstep(.22,.56,roughness));
      float energy = dot(totalDiffuse,vec3(.25,.65,.10));
      float lit = smoothstep(.06,.52,energy + .16*(tooth.r-.5));
      vec3 hue = mix(vec3(.88,.92,1.04),vec3(1.13,1.04,.91),lit);
      vec3 pigment = totalDiffuse * (hue*(1.0+stain) + vec3(.03,.07,.17)*(tooth.r-.5));
      // Break a continuous reflection into bright, irregular patches.
      float glint = smoothstep(.14,.54,max(totalSpecular.r,totalSpecular.g)+stain*.29);
      vec3 shine = totalSpecular * (.64 + glint*.42) + glint*vec3(.26,.23,.19);
      vec3 painted = pigment + shine + totalEmissiveRadiance;
      ${wood?`
      // Glints of low sun on the boards, brightest inside the gaps in the canopy.
      float sunPatch = smoothstep(.32,.58,energy + .09*(wash.r-.5));
      painted += vec3(.53,.41,.23)*sunPatch;`:""}
      #ifdef WASH_FOLIAGE
        // Sun passing through a thin blade brings out yellow-green veins.
        float greenLight = smoothstep(.10,.32,energy+.09*stain);
        painted += diffuseColor.rgb * vec3(.43,.34,.11) * greenLight;
        painted *= mix(vec3(.85,.93,.85),vec3(1.),greenLight);
      #endif
      #ifdef WASH_ENAMEL
        // Angular glints, softened by interruptions in the enamel.
        float glintEdge = smoothstep(.27,.46,totalSpecular.r+.07*(wash.r-.5));
        painted *= vec3(1.02,.97,.60);
        painted += vec3(.27,.28,.30)*glintEdge;
      #endif
      float edge = 1.0-smoothstep(.025,.32,abs(dot(nonPerturbedNormal,normalize(vViewPosition))));
      painted *= mix(vec3(1.),vec3(.50,.34,.29),edge);
      outgoingLight = mix(outgoingLight,painted,${wood?".53":".93"});
      #include <opaque_fragment>
    `);
}

// The line follows depth discontinuities, not colour changes. Letters,
// annotations and ruled lines never enter the contour detector.
const inkFragment=`
  uniform sampler2D colour, depths, tooth;
  uniform vec2 stepUV, clipPlanes;
  uniform float pixelHeight;
  varying vec2 coord;
  float distanceAt(vec2 p) {
    float d=texture2D(depths,p).x;
    return clipPlanes.x*clipPlanes.y / mix(clipPlanes.y,clipPlanes.x,d);
  }
  void main(){
    vec3 c=texture2D(colour,coord).rgb;
    float z=distanceAt(coord);
    vec4 paper=texture2D(tooth,gl_FragCoord.xy/512.);
    vec2 tap=stepUV*(.94+.27*(paper.b-.5));
    vec4 delta=vec4(distanceAt(coord+tap.xy*vec2(1.,0.)),
                    distanceAt(coord-tap.xy*vec2(1.,0.)),
                    distanceAt(coord+tap.xy*vec2(0.,1.)),
                    distanceAt(coord-tap.xy*vec2(0.,1.)))-z;
    vec2 ridge=(delta.xz+delta.yw)/max(z*pixelHeight,.00001);
    float line=smoothstep(.85,4.,max(ridge.x,ridge.y));
    float bleed=smoothstep(1.4,6.,-min(ridge.x,ridge.y));
    float luma=dot(c,vec3(.24,.64,.12));
    float grain=(paper.a-.5)*.123+(paper.b-.5)*.074;
    // Light reflected by the unpainted stock shows through the shadows.
    c+=vec3(.013,.007,.005)*pow(max(0.,1.-luma),3.);
    c*=1.+grain*(1.-.34*luma);
    float density=(.57*line+.23*bleed)*(.82+.32*paper.a);
    c=mix(c,min(c,vec3(.085,.039,.019)),density);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`;

export class Watercolour {
  readonly tile=pigmentTile();
  private readonly buffer=new THREE.WebGLRenderTarget(1,1,{
    colorSpace:THREE.SRGBColorSpace,depthTexture:new THREE.DepthTexture(1,1),
    minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,samples:4
  });
  private readonly uniforms={
    colour:{value:this.buffer.texture},depths:{value:this.buffer.depthTexture},
    tooth:{value:this.tile},stepUV:{value:new THREE.Vector2()},
    clipPlanes:{value:new THREE.Vector2()},pixelHeight:{value:0}
  };
  private readonly ink=new THREE.ShaderMaterial({
    uniforms:this.uniforms,depthTest:false,depthWrite:false,
    vertexShader:"varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:inkFragment
  });
  private readonly quad=new FullScreenQuad(this.ink);
  private readonly size=new THREE.Vector2();

  private fit(renderer:THREE.WebGLRenderer) {
    const {x:w,y:h}=renderer.getDrawingBufferSize(this.size);
    const target=this.buffer;
    // At high device resolutions the extra MSAA colour/depth attachments
    // can exceed the memory of an integrated GPU. Keep native text resolution.
    const samples=w*h>3_200_000 ? 0 : 4;
    if(target.samples!==samples) {
      target.dispose();
      target.samples=samples;
    }
    target.setSize(Math.max(w,1),Math.max(h,1));
    return target;
  }
  release() {
    this.buffer.dispose();
  }
  compile(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.PerspectiveCamera) {
    // Programs for an offscreen target have a different colour space.
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(this.fit(renderer));
    try {return renderer.compileAsync(scene,camera);}
    finally {renderer.setRenderTarget(previous);}
  }
  render(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.PerspectiveCamera) {
    const target=this.fit(renderer);
    const {width:w,height:h}=target;
    const pixel=2/(h*camera.projectionMatrix.elements[5]);
    this.uniforms.clipPlanes.value.set(camera.near,camera.far);
    this.uniforms.pixelHeight.value=pixel;
    const width=Math.max(1,renderer.getPixelRatio()*.8);
    this.uniforms.stepUV.value.set(width/w,width/h);
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {renderer.render(scene,camera);}
    finally {renderer.setRenderTarget(previous);}
    this.quad.render(renderer);
  }
  dispose(){
    this.release();
    this.ink.dispose();
    this.quad.dispose();
    this.tile.dispose();
  }
}
