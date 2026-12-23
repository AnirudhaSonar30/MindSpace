import { compile } from '../ocean/gentle'
import * as THREE from 'three'
import { skyMapGLSL, throughGLSL, type atmosphere, type Daylight } from './atmosphere'
import type { Weather } from '../sky/clock'
import type { Pause } from '../ocean/gentle'

// Living clouds. They are solid weather: light is followed through a drifting
// volume of vapour, so their shapes, shadows and colours answer to the real sun.
// That is far too much work for one frame. A picture of the whole sky is painted
// a tile at a time instead, over a couple of seconds, while the two pictures
// before it glide on with the wind and melt into each other.
const R = 6360, HEIGHT = 2.5
// Height of the cirrus. It flies faster than the low cloud by the same ratio, as
// the wind up there does, so one picture can carry both.
const HIGH = 8.6
const REACH = 30

// Where a direction is kept in the picture: finer ahead and near the horizon.
export const cloudPlaceGLSL = /* glsl */ `
vec2 cloudPlace(vec3 d){
  float a=atan(d.x,-d.z)/3.14159265,e=clamp((asin(clamp(d.y,-1.,1.))+.0087)/1.5795,0.,1.),b=abs(a);
  return vec2(.5+.5*sign(a)*b*1.8/(1.+.8*b),e*1.6/(1.+.6*e));
}`
const unplace = /* glsl */ `
vec3 placeOf(vec2 st){
  float a=st.x*2.-1.,b=abs(a),az=sign(a)*b/(1.8-.8*b)*3.14159265,e=st.y/(1.6-.6*st.y)*1.5795-.0087;
  return vec3(sin(az)*cos(e),sin(e),-cos(az)*cos(e));
}`
export const cloudGLSL = cloudPlaceGLSL + /* glsl */ `
uniform sampler2D cloudsBefore,cloudsNow,cloudShade;uniform vec4 cloudDrift;uniform float cloudMix;
vec3 carried(vec2 q,vec2 drift){q-=drift;return normalize(vec3(q.x,${HEIGHT.toFixed(2)}-dot(q,q)/${(2 * R).toFixed(1)},q.y));}
#ifdef CLOUD_SHARP
uniform vec2 cloudWind;
float cloudHash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float cloudNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cloudHash(i),cloudHash(i+vec2(1,0)),f.x),mix(cloudHash(i+vec2(0,1)),cloudHash(i+1.),f.x),f.y);}
// The picture is painted coarser than the screen, so near the eye its edges are
// worn into finer heads at the screen's own resolution.
vec4 crisp(sampler2D map,vec2 at){
  vec2 px=1./vec2(textureSize(map,0));
  vec4 c=textureLod(map,at,0.);
  if(c.a<.002)return c;
  vec4 s=textureLod(map,at+vec2(px.x,0.),0.)+textureLod(map,at-vec2(px.x,0.),0.)+textureLod(map,at+vec2(0.,px.y),0.)+textureLod(map,at-vec2(0.,px.y),0.);
  // The march leaves a fine hatching of grain; its neighbours smooth it away.
  return c*.4+s*.15;
}
#endif
vec4 cloudsAt(vec3 d,float lod){
  float y=max(d.y,-.008),t=${R.toFixed(1)}*(sqrt(y*y+${((2 * HEIGHT) / R + (HEIGHT / R) ** 2).toFixed(9)})-y);
  vec2 q=d.xz*t,a=cloudPlace(carried(q,cloudDrift.xy)),b=cloudPlace(carried(q,cloudDrift.zw));
#ifdef CLOUD_SHARP
  if(lod<.5){
    vec4 k=mix(crisp(cloudsBefore,a),crisp(cloudsNow,b),cloudMix);
    if(k.a>.002&&k.a<.995){
      vec2 w=(q-cloudWind)*3.2;
      float n=cloudNoise(w)*.45+cloudNoise(w*2.3+7.1)*.3+cloudNoise(w*5.1+3.7)*.25;
      float e=clamp((k.a-n*.44)/(1.-n*.44),0.,1.);
      e=mix(e,e*e*(3.-2.*e),.6);
      k*=e/k.a;
    }
    return k;
  }
#endif
  return mix(textureLod(cloudsBefore,a,lod),textureLod(cloudsNow,b,lod),cloudMix);
}
float cloudOpen(vec2 p){
  vec2 u=p/${(REACH * 1000).toFixed(1)}+.5,e=abs(u-.5);
  vec2 s=textureLod(cloudShade,clamp(u,.004,.996),0.).rg;
  return mix(s.r,s.g,smoothstep(.40,.5,max(e.x,e.y)));
}`

const random = /* glsl */ `
precision highp float;precision highp int;varying vec2 st;
uvec3 stir(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 roll(ivec3 p,int n,uint s){p=((p%n)+n)%n;return vec3(stir(uvec3(p)+s*uvec3(7u,57u,113u)))/4294967295.;}
float cells(vec3 p,int n,uint s){
  p*=float(n);ivec3 i=ivec3(floor(p));vec3 u=fract(p);float m=2.;
  for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec3 o=ivec3(x,y,z);vec3 d=vec3(o)+roll(i+o,n,s)-u;m=min(m,dot(d,d));}
  return 1.-min(1.,sqrt(m));
}
float slopes(vec3 p,int n,uint s){
  p*=float(n);ivec3 i=ivec3(floor(p));vec3 u=fract(p),w=u*u*u*(u*(u*6.-15.)+10.);float sum=0.;
  for(int z=0;z<2;z++)for(int y=0;y<2;y++)for(int x=0;x<2;x++){
    vec3 o=vec3(x,y,z),g=roll(i+ivec3(x,y,z),n,s)*2.-1.,k=mix(1.-w,w,o);sum+=k.x*k.y*k.z*dot(g,u-o);
  }
  return sum;
}
float billow(vec3 p,int n,uint s){return cells(p,n,s)*.625+cells(p,n*2,s+1u)*.25+cells(p,n*4,s+2u)*.125;}`
// Rounded heaps of cloud.
const puffShader = random + /* glsl */ `
uniform float layer;
void main(){
  vec3 p=vec3(st,layer);
  float soft=0.,a=1.;int n=4;for(int i=0;i<6;i++){soft+=slopes(p,n,uint(i)+3u)*a;a*=.5;n*=2;}
  soft=clamp(.5+.62*soft,0.,1.);
  float heap=billow(p,4,21u),low=billow(p,8,31u);
  float body=clamp(heap+soft*(1.-heap),0.,1.);
  body=clamp((body-(1.-low)*.42)/(1.-(1.-low)*.42),0.,1.);
  gl_FragColor=vec4(body,0.,0.,1.);
}`
const wispShader = random + /* glsl */ `
uniform float layer;
void main(){vec3 p=vec3(st,layer);gl_FragColor=vec4(billow(p,4,51u),0.,0.,1.);}`
// The weather from above. R: where clouds gather. G: how tall they grow.
// B: where high cloud lies. A: fields of small high puffs.
const mapShader = random + /* glsl */ `
float broad(vec2 p,int n,uint s){float v=0.,a=.5;for(int i=0;i<5;i++){v+=slopes(vec3(p,.37),n,s+uint(i))*a;a*=.52;n*=2;}return clamp(.5+1.05*v,0.,1.);}
void main(){gl_FragColor=vec4(broad(st,5,71u),broad(st,7,81u),broad(st,3,91u),broad(st,4,101u));}`

// The vapour itself, shared by the painting and the shadows. Kilometres.
const vapour = /* glsl */ `
uniform highp sampler3D puffs,wisps;uniform sampler2D weatherMap;
uniform vec2 drift;uniform float turnover,cumulus,high,grey;uniform vec2 slab;
float lift(float v,float a,float b){return clamp((v-a)/(b-a),0.,1.);}
vec4 weatherAt(vec2 q){return textureLod(weatherMap,q/58.,0.);}
// Thickness of cloud before its edges are worn away.
float heap(vec3 p,float h,vec4 w){
  // Fair weather gathers into islands with open sky between. Grey weather closes.
  float gather=lift(w.r,.30,.72),want=clamp(cumulus*(1.48+.5*gather)+(gather-.5)*.22*(1.-grey),0.,1.);
  want=mix(want,.80+.20*gather,smoothstep(.30,.95,grey));
  float top=mix(mix(.30,1.,lift(w.g,.34,.68))*(.42+.75*want),.40+.34*w.g,grey);
  // A flat foot where the air condenses, and above it rounded heads that narrow
  // as they climb, so only the strongest cells tower.
  float rel=h/max(top,.05),shape=lift(h,0.,.045)*(1.-smoothstep(.82,1.,rel));
  float n=textureLod(puffs,(p+vec3(0.,turnover,0.))/vec3(2.3,2.2,2.3),0.).r;
  return lift(n*shape-.42*rel*rel,1.-want,1.)*want;
}
float cloud(vec3 p,float h,vec4 w,float fine){
  float d=heap(p,h,w);
  if(d<=0.||fine<=0.)return d;
  vec3 q=p+vec3(0.,turnover*1.7,0.);
  float wear=textureLod(wisps,q/1.05,0.).r*.66+textureLod(wisps,q/.37+.4,0.).r*.34;
  // Torn downwards at the foot, rounded like cauliflower above.
  wear=mix(1.-wear,wear,clamp(h*7.,0.,1.));
  wear=1.-wear;
  d=lift(d,wear*.66*fine*(1.-.45*grey),1.);
  return d*(.35+.65*smoothstep(0.,.30,d));
}`
const lit = throughGLSL + skyMapGLSL + unplace + vapour + /* glsl */ `
uniform vec3 key,keyTint,skyAbove,seaBelow;uniform float keyPower,tick,rough,seek;
varying vec2 st;
const float PI=3.14159265;
float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float lobe(float c,float g){return (1.-g*g)/(12.5663706*pow(1.+g*g-2.*g*c,1.5));}
float meet(float y,float H){return ${R.toFixed(1)}*(sqrt(y*y+2.*H/${R.toFixed(1)}+H*H/${(R * R).toFixed(1)})-y);}
// Light thins on the way in, but what is scattered keeps arriving from all sides.
float inside(float c,float tau){
  float sum=0.,a=1.,b=1.,g=1.;
  for(int i=0;i<4;i++){sum+=b*(.70*lobe(c,.78*g)+.30*lobe(c,-.28*g))*exp(-tau*a);a*=.34;b*=.47;g*=.55;}
  return sum;
}
float hash2(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float soft2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+1.),f.x),f.y);}
float strands(vec2 p){
  // Ice falling through wind that changes with height is drawn out into hair.
  float v=0.,a=.5;vec2 q=p;
  for(int i=0;i<6;i++){v+=a*soft2(q);q=mat2(.98,.17,-.17,.98)*q*vec2(1.75,2.25)+3.7;a*=.56;}
  return v;
}
void main(){
  vec3 d=placeOf(st);float y=max(d.y,-.008),cs=dot(d,key),j=grain(gl_FragCoord.xy+tick*5.588);
  vec3 sum=vec3(0.);float T=1.,far=0.,weight=0.;
  // ---- Low cloud ----
  float t=meet(y,slab.x),end=min(meet(y,slab.x+slab.y),95.);
  float big=max(.085,(end-t)/96.)*rough;
  if(t<end&&cumulus+grey>.015){
    t+=big*j;bool within=false;int empty=0;float fine=1.;
    for(int i=0;i<300;i++){
      if(t>=end||T<.012)break;
      vec3 p=d*t;p.y=sqrt((${R.toFixed(1)}+p.y)*(${R.toFixed(1)}+p.y)+dot(p.xz,p.xz))-${R.toFixed(1)};
      float h=(p.y-slab.x)/slab.y;p.xz-=drift;vec4 w=weatherAt(p.xz);
      if(!within){
        if(heap(p,h,w)>0.){t-=big*seek;within=true;empty=0;t+=big*.25*seek*j;continue;}
        t+=big*seek*max(1.,t*.016);continue;
      }
      // Deep inside, where little more can be seen, the steps grow longer.
      float ds=big*.26*max(1.,t*.02)*(1.+2.6*(1.-T));
      fine=1.-smoothstep(24.,60.,t);
      float q=cloud(p,h,w,fine);
      if(q<=0.){if(++empty>6)within=false;t+=ds;continue;}
      empty=0;
      // How much cloud stands between here and the light.
      float tau=0.,was=0.;
      for(int k=0;k<6;k++){
        float s=.030*pow(2.05,float(k)+.5*j)+.012*float(k);vec3 o=p+key*s;float ho=(o.y-slab.x)/slab.y;
        if(ho>1.||ho<0.)break;
        tau+=cloud(o,ho,k<3?w:weatherAt(o.xz),k<2?fine:0.)*(s-was);was=s;
      }
      float thick=mix(30.,13.,grey),sigma=q*thick,light=inside(cs,tau*thick);
      // Thin edges seen against the light are bright, seen from the sun's side a little dark.
      light*=1.-.45*exp(-sigma*.16)*smoothstep(.2,-.6,cs);
      vec3 sunny=keyTint*survives(max(.05,p.y),dot(normalize(vec3(d.x*t,${R.toFixed(1)}+d.y*t,d.z*t)),key))*keyPower;
      // Skylight comes down from above, so hollows and flat undersides stay blue and dim.
      float over=heap(p+vec3(0.,.16,0.),h+.16/slab.y,w)*.22+heap(p+vec3(0.,.48,0.),h+.48/slab.y,w)*.46;
      float up=clamp(h*1.35,0.,1.),roof=exp(-over*thick*mix(.20,.09,grey));
      vec3 all=sunny*light*1.6+(skyAbove*mix(.20,1.,roof)*mix(.62,1.,up)+seaBelow*(1.-up)*.55)*.3183*.86;
      float keep=exp(-sigma*ds);
      sum+=all*T*(1.-keep);far+=t*T*(1.-keep);weight+=T*(1.-keep);T*=keep;
      t+=ds;
    }
  }
  if(weight>0.){float a=1.-exp(-far/weight/46.);sum=mix(sum,clearSky(d)*weight,a);}
  // ---- High cloud: ice, and small puffs in rows ----
  if(high>.01&&y>.004){
    float far2=meet(y,${HIGH.toFixed(1)});vec2 q=d.xz*far2-drift*${(HIGH / HEIGHT).toFixed(4)};
    vec4 w=textureLod(weatherMap,q/190.+.31,0.);
    vec2 a=mat2(.83,.56,-.56,.83)*q;
    vec2 bent=vec2(soft2(a*.055),soft2(a*.055+9.))-.5;
    float hair=strands((a+bent*15.)*vec2(.055,.34)+vec2(turnover*.5,0.)),sheet=strands((a+bent*6.)*vec2(.030,.070)+21.);
    float where=lift(w.b+.22*(sheet-.5),.66-.42*high,.94-.36*high);
    float ice=where*(lift(hair,.40,.86)*.95+.30*lift(sheet,.40,.8)*high);
    // Rows of little clouds, only when the high sky is full.
    vec2 c=a*1.15+bent*9.;c+=1.1*(vec2(soft2(c*.8),soft2(c*.8+31.))-.5);
    float row=.5+.5*sin(c.y*2.1+3.*soft2(c*.35)),cell=soft2(c*1.45)*.50+soft2(c*3.1)*.27+soft2(c*6.7)*.15+soft2(c*14.)*.08;
    float fleece=lift(w.a,.48,.74)*lift(high,.45,.85)*smoothstep(.50,.86,cell+.20*row)*smoothstep(.02,.10,y);
    float tau=ice*.62+fleece*1.5,f=(1.-exp(-tau/max(.22,y)*.42))*smoothstep(.004,.05,y);
    if(f>.001){
      vec3 sunny=keyTint*survives(${HIGH.toFixed(1)},dot(normalize(vec3(d.x*far2,${R.toFixed(1)}+d.y*far2,d.z*far2)),key))*keyPower;
      vec3 all=sunny*(.62*lobe(cs,.72)+.38*lobe(cs,-.15)+.075)*(1.15-.35*fleece)+skyAbove*.3183*.62;
      float a2=1.-exp(-far2/150.);all=mix(all,clearSky(d),a2);
      f*=T;sum+=all*f;T*=1.-f/max(T,1e-4);
    }
  }
  gl_FragColor=vec4(min(sum,vec3(40.)),1.-T);
}`
// What the clouds leave of the sunlight on the ground below them.
const shadeShader = vapour + /* glsl */ `
uniform vec3 key;varying vec2 st;
void main(){
  vec2 q=(st-.5)*${REACH.toFixed(1)};vec3 l=vec3(key.x,max(key.y,.16),key.z);float tau=0.;
  for(int i=0;i<9;i++){
    float h=(float(i)+.5)/9.,y=slab.x+slab.y*h;vec3 p=vec3(q.x+l.x/l.y*y,y,q.y+l.z/l.y*y);p.xz-=drift;
    tau+=heap(p,h,weatherAt(p.xz))*slab.y/9./l.y;
  }
  float open=exp(-tau*5.);
  gl_FragColor=vec4(open,exp(-1.1*cumulus*(1.-grey)-1.2*grey),0.,1.);
}`

export function clouds(renderer: THREE.WebGLRenderer, sky: ReturnType<typeof atmosphere>, modest: boolean) {
  const W = modest ? 1536 : 3072, H = modest ? 384 : 1024, ACROSS = 16, UP = modest ? 6 : 16, TILES = ACROSS * UP
  const volume = (n: number, format: THREE.PixelFormat) => {
    const target = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, format })
    // r168 replaces the constructor texture with a fresh Data3DTexture.
    Object.assign(target.texture, { format, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })
    return target
  }
  const puffs = volume(modest ? 96 : 128, THREE.RedFormat), wisps = volume(modest ? 48 : 64, THREE.RedFormat)
  const map = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping })
  const shade = new THREE.WebGLRenderTarget(modest ? 160 : 256, modest ? 160 : 256, { type: THREE.HalfFloatType, depthBuffer: false })
  type Film = { target: THREE.WebGLRenderTarget; drift: THREE.Vector2 }
  const film = (): Film => ({
    target: new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false }),
    drift: new THREE.Vector2(),
  })
  let before = film(), now = film(), next = film()
  const drift = new THREE.Vector2(37, 12), vertexShader = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
  const shared = {
    puffs: { value: puffs.texture }, wisps: { value: wisps.texture }, weatherMap: { value: map.texture }, drift: { value: new THREE.Vector2() },
    turnover: { value: 0 }, cumulus: { value: 0.4 }, high: { value: 0.2 }, grey: { value: 0 }, slab: { value: new THREE.Vector2(1.45, 3.1) }, key: { value: new THREE.Vector3(0, 1, 0) },
  }
  const make = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending })
  const layer = { value: 0 }
  // The painting keeps the light and weather of the moment it was begun.
  const still = Object.fromEntries(Object.entries(shared).map(([k, u]) => [k, { value: u.value instanceof THREE.Texture ? u.value : typeof u.value === 'number' ? u.value : u.value.clone() }])) as unknown as typeof shared
  const painting = { ...still, passMap: sky.passMap, skyMap: sky.skyMap, keyTint: { value: new THREE.Color() }, keyPower: { value: 1 }, skyAbove: { value: new THREE.Color() }, seaBelow: { value: new THREE.Color() }, tick: { value: 0 }, rough: { value: 1 }, seek: { value: modest ? 1 : 0.4 } }
  const puff = make(puffShader, { layer }), wisp = make(wispShader, { layer }), chart = make(mapShader, {}), paint = make(lit, painting), dark = make(shadeShader, shared)
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  function draw(material: THREE.Material, target: THREE.WebGLRenderTarget, slice = 0) {
    const last = renderer.getRenderTarget()
    quad.material = material
    renderer.setRenderTarget(target, slice)
    renderer.render(scene, camera)
    renderer.setRenderTarget(last)
  }
  const uniforms = {
    cloudsBefore: { value: before.target.texture }, cloudsNow: { value: now.target.texture }, cloudShade: { value: shade.texture }, cloudDrift: { value: new THREE.Vector4() }, cloudMix: { value: 1 }, cloudWind: { value: drift },
  }
  // How far the change from the last picture to the newest has gone: 0 to 1.
  let tile = TILES, share = 1, ready = false, painted = false, count = 0
  function begin(light: Daylight, haste = 1) {
    for (const k of Object.keys(shared) as (keyof typeof shared)[]) {
      const from = shared[k].value, to = still[k]
      if (typeof from === 'number') to.value = from
      else if (!(from instanceof THREE.Texture)) (to.value as THREE.Vector2).copy(from as THREE.Vector2)
    }
    painting.key.value.copy(light.aloft)
    // By moonlight clouds glow silver-grey against the dark, brighter than the sky behind.
    if (light.moonlit) painting.keyTint.value.copy(light.moon).multiplyScalar(2.6)
    else painting.keyTint.value.setRGB(1, 1, 1)
    painting.keyPower.value = light.moonlit ? 1 : light.power
    painting.skyAbove.value.copy(light.sky).multiplyScalar(light.moonlit ? 1.8 : 1)
    painting.seaBelow.value.copy(light.ground)
    painting.tick.value = count = (count + 1) % 64
    // When the hours fly there is no time, and no need, for the finest detail.
    painting.rough.value = Math.min(1.9, 0.6 + 0.4 * haste)
    next.drift.copy(drift)
    tile = 0
  }
  function piece() {
    const w = W / ACROSS, h = H / UP, { target } = next
    target.scissorTest = true
    target.scissor.set((tile % ACROSS) * w, Math.floor(tile / ACROSS) * h, w, h)
    target.texture.generateMipmaps = painted = ++tile === TILES
    draw(paint, target)
  }
  function turn() {
    const spare = before
    before = now; now = next; next = spare
    uniforms.cloudsBefore.value = before.target.texture
    uniforms.cloudsNow.value = now.target.texture
    share = 0
    painted = false
  }
  function settle() {
    const u = uniforms.cloudDrift.value, a = before.drift, b = now.drift
    u.set(drift.x - a.x, drift.y - a.y, drift.x - b.x, drift.y - b.y)
    uniforms.cloudMix.value = Math.min(1, share)
  }
  function weather(w: Weather, light: Daylight) {
    // Fair nights are mostly clear, so the stars and the moon have the sky.
    shared.cumulus.value = w.cumulus * (1 - 0.7 * light.night * (1 - w.grey)); shared.high.value = w.high; shared.grey.value = w.grey
    shared.slab.value.set(2.3 - 1.3 * w.grey, 2.2)
    shared.key.value.copy(light.keyFrom)
    shared.drift.value.copy(drift)
  }
  return {
    precompile(renderer: THREE.WebGLRenderer) {
      return Promise.all([puff, wisp, chart, paint, dark].map(material => compile(renderer, new THREE.Mesh(quad.geometry, material), camera)))
    },
    uniforms, materials: [puff, wisp, chart, paint, dark],
    // Makes the vapour. Seen once, at the very beginning.
    // `step` is how much is done between frames: little while something moves on screen.
    async prepare(pause: Pause, step = 6) {
      for (const [target, material, n] of [[puffs, puff, puffs.width], [wisps, wisp, wisps.width]] as const)
        for (let z = 0; z < n; z++) {
          layer.value = (z + 0.5) / n
          draw(material, target as unknown as THREE.WebGLRenderTarget, z)
          if (z % step === step - 1) { await pause(); await new Promise(requestAnimationFrame) }
        }
      draw(chart, map)
      ready = true
    },
    // Paints the whole sky now, as it is at this moment.
    async whole(w: Weather, light: Daylight, pause?: Pause, step = 4) {
      weather(w, light)
      begin(light)
      while (tile < TILES) {
        piece()
        // The graphics card works behind the page, so it is given whole frames.
        if (pause && tile % step === 0) { await pause(); await new Promise(requestAnimationFrame) }
      }
      turn()
      share = 1
      settle()
      draw(dark, shade)
    },
    // One frame: the wind blows, a few tiles are painted. `haste` shortens the wait.
    update(w: Weather, light: Daylight, dt: number, haste = 1) {
      if (!ready) return
      const speed = 0.012 + 0.085 * w.wind
      drift.x += dt * speed * 0.86 * haste; drift.y += dt * speed * 0.42 * haste
      shared.turnover.value += dt * 0.0075 * (1 + w.wind) * haste
      weather(w, light)
      draw(dark, shade)
      const want = (dt * TILES * haste) / 2.6
      share += want / TILES
      if (tile >= TILES && share >= 1) { if (painted) turn(); begin(light, haste) }
      // Never more than a few tiles in one frame, whatever the hurry.
      for (let n = Math.min(3, Math.max(1, Math.round(want))); n > 0 && tile < TILES; n--) piece()
      settle()
    },
    get drift() { return drift },
    dispose() { for (const x of [puffs, wisps, map, shade, before.target, now.target, next.target, puff, wisp, chart, paint, dark, quad.geometry]) x.dispose() },
  }
}
