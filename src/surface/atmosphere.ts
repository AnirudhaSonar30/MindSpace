import { compile } from '../ocean/gentle.ts'
import * as THREE from 'three'

// The air itself. Sunlight and moonlight are scattered through a model of the
// real atmosphere (after Bruneton, Neyret and Hillaire), so the blue of noon,
// the gold of evening and the rose band opposite the sunset are all the same
// physics at different hours. Three small pictures hold the result: how much
// light survives a path, how much returns after many bounces, and the whole sky.
const { smoothstep } = THREE.MathUtils

// Strength of the sun in the colours of this world, at the eye's daytime opening.
const POWER = 11.8
// Height of the sun in degrees, then its light at the sea, the light of the whole
// clear sky, and the colour of the far air. Made by tools/daylight.mjs.
const table = [
  [-18, 0, 0, 0, 2.03e-10, 2.02e-10, 7.7e-10, 7.91e-10, 2.81e-10, 1.06e-10],
  [-14, 0, 0, 0, 6.01e-9, 4.99e-9, 1.23e-8, 1.48e-7, 7.83e-8, 1.73e-8],
  [-11, 0, 0, 0, 1.38e-7, 1.47e-7, 3.2e-7, 0.00000311, 0.00000165, 4.43e-7],
  [-9, 0, 0, 0, 0.00000136, 0.00000171, 0.00000454, 0.0000174, 0.00000943, 0.00000373],
  [-7.5, 0, 0, 0, 0.00000667, 0.00000738, 0.0000157, 0.0000591, 0.0000296, 0.0000108],
  [-6, 0, 0, 0, 0.0000454, 0.000053, 0.000132, 0.000202, 0.000102, 0.0000609],
  [-5, 0, 0, 0, 0.000135, 0.000142, 0.000311, 0.000422, 0.000206, 0.000111],
  [-4, 0, 0, 0, 0.000413, 0.000412, 0.000826, 0.000875, 0.000443, 0.000248],
  [-3, 0, 0, 0, 0.00111, 0.00109, 0.00202, 0.00175, 0.000923, 0.000562],
  [-2.5, 0, 0, 0, 0.00167, 0.00162, 0.00282, 0.00242, 0.00125, 0.000732],
  [-2, 0, 0, 0, 0.00238, 0.00232, 0.00378, 0.00337, 0.00168, 0.000914],
  [-1.6, 0, 0, 0, 0.00309, 0.00301, 0.00467, 0.00449, 0.00213, 0.00109],
  [-1.4, 0, 0, 0, 0.00348, 0.00342, 0.00521, 0.00525, 0.00243, 0.0012],
  [-1.3, 0.00211, 0.000072, 1.97e-8, 0.00369, 0.00366, 0.00554, 0.0057, 0.00261, 0.00129],
  [-1.2, 0.00605, 0.000239, 9.42e-8, 0.00391, 0.00391, 0.00589, 0.00621, 0.0028, 0.00137],
  [-0.9, 0.0375, 0.0023, 0.00000275, 0.00461, 0.00472, 0.007, 0.00804, 0.00349, 0.00166],
  [-0.6, 0.0729, 0.00644, 0.0000194, 0.00536, 0.0056, 0.00817, 0.0103, 0.00437, 0.00197],
  [-0.3, 0.106, 0.0126, 0.0000805, 0.00612, 0.00656, 0.0094, 0.0129, 0.00547, 0.0023],
  [0, 0.139, 0.0211, 0.00025, 0.00686, 0.00757, 0.0107, 0.0154, 0.00677, 0.00264],
  [0.6, 0.201, 0.0445, 0.00135, 0.00823, 0.00972, 0.0135, 0.02, 0.00982, 0.00344],
  [1.3, 0.267, 0.08, 0.00517, 0.0097, 0.0123, 0.017, 0.0248, 0.014, 0.00464],
  [2.2, 0.342, 0.133, 0.0164, 0.0114, 0.0157, 0.0222, 0.0303, 0.0199, 0.00711],
  [3.5, 0.431, 0.213, 0.0464, 0.0134, 0.0203, 0.0301, 0.0368, 0.0285, 0.012],
  [5, 0.513, 0.3, 0.0956, 0.0154, 0.0248, 0.039, 0.0424, 0.0372, 0.0188],
  [7.5, 0.613, 0.418, 0.189, 0.0178, 0.0308, 0.0523, 0.0483, 0.0484, 0.0308],
  [11, 0.703, 0.537, 0.308, 0.0201, 0.0366, 0.0668, 0.0514, 0.0579, 0.0448],
  [16, 0.778, 0.644, 0.437, 0.0222, 0.042, 0.0813, 0.0515, 0.0642, 0.0585],
  [23, 0.836, 0.73, 0.555, 0.0241, 0.0467, 0.0945, 0.0495, 0.0674, 0.0695],
  [32, 0.875, 0.792, 0.647, 0.0257, 0.0505, 0.105, 0.0473, 0.0683, 0.0767],
  [45, 0.905, 0.839, 0.721, 0.0272, 0.0541, 0.116, 0.0445, 0.0672, 0.0806],
]
function at(height: number, column: number, out: THREE.Color) {
  let i = 1
  while (i < table.length - 1 && table[i][0] < height) i++
  const a = table[i - 1], b = table[i], u = THREE.MathUtils.clamp((height - a[0]) / (b[0] - a[0]), 0, 1)
  // Twilight fades by powers of ten, so it is blended that way.
  const mix = (k: number) => a[k] > 0 && b[k] > 0 ? Math.exp(Math.log(a[k]) * (1 - u) + Math.log(b[k]) * u) : b[k] * u
  return out.setRGB(mix(column), mix(column + 1), mix(column + 2))
}
// How far the eye opens as the light goes. Evening is allowed to be darker than
// day, and night darker than evening, but nothing is ever lost in black.
const opening: [number, number][] = [[-9, 1500], [-7.5, 560], [-6, 160], [-4, 31], [-2, 8], [0, 3.5], [2, 2.3], [5, 1.64], [10, 1.24], [20, 1.04], [30, 1]]
export function eyeOpening(height: number) {
  let i = 1
  while (i < opening.length - 1 && opening[i][0] < height) i++
  const [a, p] = opening[i - 1], [b, q] = opening[i], u = THREE.MathUtils.clamp((height - a) / (b - a), 0, 1)
  return Math.exp(Math.log(p) * (1 - u) + Math.log(q) * u)
}

const airStuff = /* glsl */ `
precision highp float;
const float PI=3.14159265,RG=6360.,RT=6460.;
const vec3 RAY=vec3(5.802e-3,13.558e-3,33.1e-3),OZONE=vec3(1.9e-3,1.881e-3,.085e-3);
const float MIE=4.995e-3,MIA=.55e-3;
varying vec2 st;
void stuff(float h,out vec3 ray,out float mie,out vec3 all){
  float a=exp(-h/8.),b=exp(-h/1.2);
  ray=RAY*a;mie=MIE*b;all=ray+(MIE+MIA)*b+OZONE*max(0.,1.-abs(h-25.)/15.);
}
float leaving(float r,float mu){return -r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT));}`
export const throughGLSL = /* glsl */ `
uniform sampler2D passMap;
// What is left of light that arrives from a direction at some height above the sea (km).
vec3 survives(float h,float mu){
  float r=6360.+h,H=1132.2544,rho=sqrt(max(0.,r*r-6360.*6360.));
  float d=-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+6460.*6460.)),a=6460.-r,b=rho+H;
  float dip=mu+rho/r,seen=smoothstep(-.0047,.0047,dip);
  return textureLod(passMap,vec2(clamp((d-a)/(b-a),0.,1.)*(255./256.)+.5/256.,rho/H*(63./64.)+.5/64.),0.).rgb*seen;
}`
const multiGLSL = /* glsl */ `
uniform sampler2D multiMap;
vec3 bounced(float h,float mu){return textureLod(multiMap,vec2(mu*.5+.5,sqrt(max(h,0.)/100.)),0.).rgb;}`

const passShader = airStuff + /* glsl */ `
void main(){
  float H=sqrt(RT*RT-RG*RG),rho=H*clamp((st.y*64.-.5)/63.,0.,1.),r=sqrt(rho*rho+RG*RG);
  float a=RT-r,b=rho+H,d=a+(b-a)*clamp((st.x*256.-.5)/255.,0.,1.);
  float mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
  vec3 sum=vec3(0.),ray,all;float mie;
  for(int i=0;i<80;i++){
    float p=float(i)/80.,q=float(i+1)/80.,t=d*.5*(p*p+q*q);
    stuff(max(0.,sqrt(r*r+t*t+2.*r*t*mu)-RG),ray,mie,all);sum+=all*d*(q*q-p*p);
  }
  gl_FragColor=vec4(exp(-sum),1.);
}`
const multiShader = airStuff + throughGLSL + /* glsl */ `
void main(){
  float h=st.y*st.y*100.,ms=clamp(st.x*2.-1.,-1.,1.),r=RG+h;vec3 light=vec3(0.),share=vec3(0.);
  for(int a=0;a<8;a++)for(int b=0;b<8;b++){
    float ct=1.-2.*(float(a)+.5)/8.,sn=sqrt(1.-ct*ct),ph=(float(b)+.5)/8.*2.*PI,c=ct*ms+sn*cos(ph)*sqrt(1.-ms*ms);
    float g=r*r*(ct*ct-1.)+RG*RG;bool hit=ct<0.&&g>=0.;
    float L=hit?-r*ct-sqrt(g):leaving(r,ct);vec3 T=vec3(1.),ray,all;float mie;
    for(int n=0;n<20;n++){
      float t=(float(n)+.5)/20.*L,rr=sqrt(r*r+t*t+2.*r*t*ct),y=max(0.,rr-RG);
      stuff(y,ray,mie,all);
      vec3 e=exp(-all*L/20.),w=(1.-e)/all*T;
      light+=(ray+mie)*survives(y,clamp((r*ms+t*c)/rr,-1.,1.))*.0795775*w;share+=(ray+mie)*w;T*=e;
    }
    if(hit){float mu=(r*ms+L*c)/RG;light+=T*survives(0.,mu)*max(0.,mu)*.06/PI;}
  }
  light/=64.;share/=64.;
  gl_FragColor=vec4(light/(1.-share),1.);
}`
// The sky all round the visitor, sun and moon together. Across: compass
// direction. Up: height above the horizon, finer near the sea.
const viewShader = airStuff + throughGLSL + multiGLSL + /* glsl */ `
uniform vec3 sun,moon,moonPower,nightGlow,overcast;uniform float sunPower,grey,mist;
float forward(float c,float g){return .1193662*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));}
void main(){
  float az=(st.x-.5)*2.*PI,v=clamp((st.y*160.-.5)/159.,0.,1.),e=v*v*.5*PI;
  vec3 d=vec3(sin(az)*cos(e),sin(e),-cos(az)*cos(e)),T=vec3(1.),sum=vec3(0.),ray,all;
  float r=RG+.06,L=leaving(r,d.y),mie,cs=dot(d,sun),cm=dot(d,moon);
  for(int i=0;i<44;i++){
    float p=float(i)/44.,q=float(i+1)/44.,t=L*.5*(p*p+q*q),rr=sqrt(r*r+t*t+2.*r*t*d.y),h=max(0.,rr-RG);
    stuff(h,ray,mie,all);
    vec3 x=exp(-all*L*(q*q-p*p)),w=(1.-x)/all*T,got=vec3(0.);
    float ms=(r*sun.y+t*cs)/rr;
    if(sunPower>0.)got+=sunPower*(survives(h,ms)*(ray*.0596831*(1.+cs*cs)+mie*forward(cs,.78))+bounced(h,ms)*(ray+mie));
    if(moonPower.g>0.){float mm=(r*moon.y+t*cm)/rr;got+=moonPower*(survives(h,mm)*(ray*.0596831*(1.+cm*cm)+mie*forward(cm,.80))+bounced(h,mm)*(ray+mie));}
    sum+=w*got;T*=x;
  }
  // The air's own faint glow after dark, strongest low down where we look through more of it.
  sum+=nightGlow*(.55+1.5*exp(-e*4.2))*(1.-.45*exp(-e*26.));
  // Under cloud the far air turns the colour of the cloud.
  sum=mix(sum,overcast*(.94+.16*e),grey*exp(-e*2.4));
  sum=mix(sum,mix(vec3(dot(sum,vec3(.3,.5,.2))),sum,.62)*1.06,mist*.75*exp(-e*9.));
  gl_FragColor=vec4(sum,1.);
}`
export const skyMapGLSL = /* glsl */ `
uniform sampler2D skyMap;
vec3 clearSky(vec3 d){return textureLod(skyMap,vec2(atan(d.x,-d.z)/6.2831853+.5,sqrt(asin(clamp(d.y,0.,1.))/1.5707963)*(159./160.)+.5/160.),0.).rgb;}`

export function atmosphere(renderer: THREE.WebGLRenderer) {
  const film = (w: number, h: number, wrapS: THREE.Wrapping = THREE.ClampToEdgeWrapping) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, wrapS })
  const pass = film(256, 64), multi = film(32, 32), view = film(384, 160, THREE.RepeatWrapping)
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  const vertexShader = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
  const passMap = { value: pass.texture }, multiMap = { value: multi.texture }, skyMap = { value: view.texture }
  const make = (fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending })
  const uniforms = {
    passMap, multiMap, sun: { value: new THREE.Vector3(0, 1, 0) }, moon: { value: new THREE.Vector3(0, 1, 0) }, sunPower: { value: POWER }, moonPower: { value: new THREE.Color() },
    nightGlow: { value: new THREE.Color() }, overcast: { value: new THREE.Color() }, grey: { value: 0 }, mist: { value: 0 },
  }
  const first = make(passShader), second = make(multiShader, { passMap }), whole = make(viewShader, uniforms)
  function draw(material: THREE.Material, target: THREE.WebGLRenderTarget) {
    const before = renderer.getRenderTarget()
    quad.material = material
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(before)
  }
  let begun = false
  return {
    precompile(renderer: THREE.WebGLRenderer) {
      return Promise.all([first, second, whole].map(material => compile(renderer, new THREE.Mesh(quad.geometry, material), camera)))
    },
    passMap, skyMap, uniforms, materials: [first, second, whole],
    draw() {
      if (!begun) { draw(first, pass); draw(second, multi); begun = true }
      draw(whole, view)
    },
    dispose() { for (const x of [pass, multi, view, first, second, whole, quad.geometry]) x.dispose() },
  }
}

// Everything in the world is lit by these few colours.
export type Daylight = {
  // 0 by day, 1 when the sun has been gone for a while.
  night: number
  power: number
  // Direct light at the sea from the sun or, after dark, the moon.
  key: THREE.Color
  // The same light for someone standing on a summit, who sees the sun for longer.
  peak: THREE.Color
  keyFrom: THREE.Vector3
  // High clouds still catch the sun for a while after it has left the sea.
  aloft: THREE.Vector3
  moonlit: boolean
  // Light from the open sky, with and without the clouds in it.
  clear: THREE.Color
  sky: THREE.Color
  ground: THREE.Color
  moon: THREE.Color
  glow: THREE.Color
  overcast: THREE.Color
}
export function daylight(): Daylight {
  const c = () => new THREE.Color()
  return { night: 0, power: POWER, key: c(), peak: c(), keyFrom: new THREE.Vector3(0, 1, 0), aloft: new THREE.Vector3(0, 1, 0), moonlit: false, clear: c(), sky: c(), ground: c(), moon: c(), glow: c(), overcast: c() }
}
const bright = (c: THREE.Color) => c.r * 0.25 + c.g * 0.6 + c.b * 0.15
const moonTint = new THREE.Color(0.74, 0.93, 1.2), nightTint = new THREE.Color(0.42, 0.72, 1.18), greyTint = new THREE.Color(0.93, 1.0, 1.09), direct = new THREE.Color(), soft = new THREE.Color()
export function follow(out: Daylight, sky: { sun: THREE.Vector3; moon: THREE.Vector3; moonlight: number; weather: { cumulus: number; high: number; grey: number } }) {
  const height = THREE.MathUtils.radToDeg(Math.asin(sky.sun.y)), { cumulus, high, grey } = sky.weather
  const power = out.power = POWER * eyeOpening(height)
  out.night = 1 - smoothstep(height, -8.5, -2.5)
  at(height, 1, direct).multiplyScalar(power)
  out.moon.copy(moonTint).multiplyScalar(0.36 * sky.moonlight)
  out.glow.copy(nightTint).multiplyScalar(0.0165 * (1 - smoothstep(height, -8.5, -4)))
  at(height, 4, out.clear).multiplyScalar(power)
  const up = Math.max(0, sky.sun.y), upMoon = Math.max(0, sky.moon.y)
  const all = direct.clone().multiplyScalar(up).add(out.clear)
  // Bright cloud sends light down as well. A closed sky lets about a third through.
  const share = (0.16 + 0.16 * cumulus + 0.08 * high) * (1 - grey)
  out.overcast.copy(greyTint).multiplyScalar(bright(all) * 0.30).lerp(all.clone().multiplyScalar(0.30), 0.35)
  out.sky.copy(out.clear).add(direct.clone().multiplyScalar(share * (0.35 + 0.65 * up)))
  out.sky.lerp(out.overcast, grey * 0.92)
  out.sky.add(nightTint.clone().multiplyScalar(0.062 * out.night * (1 - 0.35 * grey))).add(out.moon.clone().multiplyScalar(0.11 * (0.3 + upMoon)))
  out.overcast.multiplyScalar(1 / Math.PI).add(nightTint.clone().multiplyScalar(0.012 * out.night))
  // Very low light passes through dust and haze, which softens its red to rose.
  for (const c of [direct]) { const l = bright(c), k = 0.10 * (1 - smoothstep(height, 1, 9)); c.lerp(soft.setRGB(l, l, l * 1.1), k) }
  // One source at a time throws shadows: the sun until it is well down, then the moon.
  const moonlit = height < -2.2
  out.keyFrom.copy(moonlit ? sky.moon : sky.sun)
  out.key.copy(moonlit ? out.moon : direct)
  out.moonlit = height < -5
  out.aloft.copy(out.moonlit ? sky.moon : sky.sun)
  at(height + 1.1 * (1 - smoothstep(height, 0, 12)), 1, out.peak).multiplyScalar(power * (1 - smoothstep(-height, 1.8, 2.6)))
  { const l = bright(out.peak); out.peak.lerp(soft.setRGB(l, l, l * 1.15), 0.12 * (1 - smoothstep(height, 1, 9))) }
  out.ground.copy(out.sky).multiply(direct.setRGB(0.2, 0.3, 0.36))
  return out
}
