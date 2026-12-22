import * as T from 'three'
import { deepLight } from '../deep/light'
import type { Light, CameraTime } from '../life/skin'

// u across the surface, v from crown to margin or root to tip.
// Draw the trailing tissues first, then the inner and outer bells.
function anatomy(kind: number) {
  const data: number[] = [],
    indices: number[] = []
  function grid(part: number, id: number, w: number, h: number) {
    const start = data.length / 4
    for (let y = 0; y <= h; y++)
      for (let x = 0; x <= w; x++) {
        data.push(x / w, y / h, part, id)
        if (x * y) {
          const i = start + y * (w + 1) + x
          indices.push(i - w - 2, i - w - 1, i, i - w - 2, i, i - 1)
        }
      }
  }
  if (kind === 0) {
    for (let i = 0; i < 24; i++) grid(2, i, 1, 104)
    for (let i = 0; i < 4; i++) grid(3, i, 10, 400)
    for (let i = 0; i < 4; i++) grid(4, i, 20, 10)
  } else if (kind === 1) {
    for (let i = 0; i < 4; i++) grid(3, i, 5, 14)
  }
  const w = [160, 56, 48][kind],
    h = [23, 12, 18][kind]
  grid(1, 0, w, h)
  grid(0, 0, w, h)
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('tissue', new T.Float32BufferAttribute(data, 4))
  g.setAttribute('position', new T.BufferAttribute(new Float32Array((data.length / 4) * 3), 3))
  return g
}
const vertex = `
attribute vec4 tissue;
uniform float time,period,seed,diameter;
varying vec4 cell;
varying vec3 site;
const float tau=6.2831853;
float squeeze(float t){
 float q=fract(t/period+seed);
 return smoothstep(0.,.30,q)*(1.-smoothstep(.30,1.,q));
}
vec3 trail(float t){
 float a=t*.31+seed*17.;
 float q=fract(t/period+seed);
 float kick=smoothstep(0.,.3,q)-q;
 return vec3(.105*sin(a)+.042*sin(a*1.71),.094*cos(a*.73)+diameter*.21*kick,.082*cos(a));
}
void main(){
 cell=tissue;
 float u=cell.x,v=cell.y,k=cell.z,i=cell.w;
 float a=tau*u;
 float beat=squeeze(time-.12*v);
 vec3 p;
 if(k<1.5){
  float inner=k;
  #if KIND==2
   float b=3.04*v;
   float r=.30*sin(b)*(1.+.08*cos(b)-.055*inner+.035*cos(a*8.));
   p=vec3(r*cos(a),.5*cos(b)-inner*.016,r*sin(a));
  #else
   float b=v*(1.58+.34*beat);
   float r=.5*sin(b)*(1.-.19*beat)-inner*(.044-.035*v)*sin(b);
   float hem=pow(v,9.)*(.016*cos(a*32.)+.009*cos(a*8.));
   p=vec3(r*cos(a),(.24+.06*beat)*cos(b)-inner*(.092-.088*v)+hem,r*sin(a));
   #if KIND==1
    p.y=(.13*cos(b)-inner*(.064-.06*v));
   #endif
  #endif
  p*=diameter;
  p+=trail(time);
 }else if(k>3.5){
  float dir=i*tau*.25+.55;
  float r=.076*sin(v*3.14159);
  p=trail(time)+diameter*vec3(.14*cos(dir)+r*cos(a),.082+.072*cos(v*3.14159),.14*sin(dir)+r*sin(a));
 }else{
  bool arm=k>2.5;
  a=tau*i/(arm?4.:float(KIND==0?24:48));
  float len=arm?1.58+.23*i:3.36+.31*sin(i*7.);
  #if KIND==1
   len=diameter*(arm?.29:.083);
  #endif
  float x=2.*u-1.;
  float l=v*len;
  if(arm){
   l+=diameter*.038*pow(v,12.)*sin(6.*x+3.*i);
   a+=l*3.8+.38*sin(l*4.1+time*.43+i);
  }
  float past=time-3.6*l;
  float pulse=squeeze(past-.12);
  float b=1.58+.34*pulse;
  float r=diameter*(arm?.095:.5*sin(b)*(1.-.19*pulse));
  float y=diameter*(arm?.048:(.24+.06*pulse)*cos(b));
  #if KIND==1
   y*=.55;
  #endif
  vec3 radial=vec3(cos(a),0.,sin(a));
  vec3 across=vec3(-sin(a),0.,cos(a));
  p=trail(past)+radial*r+vec3(-.24*l,y-l,.08*l);
  if(arm){
   p+=radial*min(l,.28)*(.19+.07*sin(past+i));
   float twist=a+.72*sin(5.2*l+past*.3+i);
   float width=diameter*mix(.089,.011,v);
   float fold=l*32.+1.21*sin(l*5.8+i)+i*4.+x*1.8+past*.24;
   float pleat=l*161.+3.8*sin(l*6.7+i)+x*4.7+i;
   cell.w=l;
   p+=vec3(cos(twist),0.,sin(twist))*width*x;
   p+=vec3(-sin(twist),0.,cos(twist))*width*x*x*(.61*sin(fold)+.16*sin(pleat));
   p.y+=width*x*x*(.28*cos(fold)+.08*cos(pleat));
  }else{
   float curl=l*(9.+i*.14)+.64*pulse+past*.38;
   p+=min(l,.21)*(.13+.042*pulse)*(radial*sin(curl)+across*cos(curl));
   p.x+=(u-.5)*mix(.0023,.00052,v);
  }
 }
 site=(modelMatrix*vec4(p,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`
const fragment =
  deepLight.replace(/SHADE_TAPS/g, '1') +
  `
varying vec4 cell;
varying vec3 site;
uniform float strength;
float line(float x,float w){
 return 1.-smoothstep(w,w+max(.0001,fwidth(x)),abs(x));
}
void main(){
 vec3 n=normalize(cross(dFdx(site),dFdy(site)));
 vec3 view=normalize(site-cameraPosition);
 float rim=pow(1.-min(1.,abs(dot(n,view))),2.);
 float u=cell.x,v=cell.y,a=u*6.2831853;
 vec3 dye=vec3(.63,.79,.82);
 float opacity=.095+.36*rim;
 vec3 scatter=vec3(0.);
 #if KIND==0
  if(cell.z<1.5){
   float band=pow(.5+.5*cos(16.*a+.19*sin(23.*v)),5.);
   dye=mix(vec3(.94,.43,.089),vec3(.47,.088,.018),band*v);
   dye*=.86+.26*noise(vec2(u*600.,v*180.));
   opacity=(opacity+.16+.18*band+.086*(1.-v))*(1.-.74*smoothstep(.91,.995,v));
   dye*=.94+.12*hash(floor(vec2(u*1400.,v*510.)));
  }else if(cell.z<2.5){
   dye=vec3(.39,.044,.024);opacity=.68;
  }else{
   if(cell.z>3.5){
    dye=vec3(.51,.19,.048);opacity=.31;
   }else{
    float edge=abs(2.*u-1.);
    float lace=noise(vec2(u*9.,cell.w*144.));
    float spine=line(u-.5,.018);
    float folds=smoothstep(.48,.98,edge)+rim+.35*spine;
    opacity=.18+.42*clamp(folds*(.68+.65*lace),0.,1.);
    dye=vec3(.42,.351,.242)*(.74+.26*lace);
    n=normalize(n+.46*edge*(lace-.5)*vec3(.62,.79,-.33));
   }
  }
 #elif KIND==1
  vec2 q=abs(vec2(cos(a),sin(a))*sin(v*1.58))-.235;
  float ring=line(length(q)-.183,.037)*smoothstep(-.22,-.115,q.x+q.y);
  float spoke=abs(fract(16.*u+.5)-.5);
  float canal=line(spoke-.23*smoothstep(.4,.88,v),.009);
  float fringe=smoothstep(.93,1.,v);
  opacity=cell.z>1.5?.21:.052+.21*rim+.56*ring+.12*canal*v+.13*fringe;
  dye=vec3(.16,.24,.31)+ring*vec3(.23,.19,.12);
 #else
  float row=line(fract(8.*u+.5)-.5,.059);
  float phase=fract(v*2.2-time*.72+u*.09);
  float pulse=smoothstep(.0,.12,phase)*(1.-smoothstep(.18,.62,phase));
  float comb=row*line(fract(v*33.)-.5,.13)*pulse;
  vec3 prism=.52+.48*cos(6.2831853*(phase+vec3(.92,.72,.47)));
  opacity=.04+.29*rim*rim+.64*comb;
  dye=vec3(.025,.047,.065)+prism*comb*.37;
  scatter=comb*prism*(high+beam*.29+vec3(.43));
 #endif
 if(cell.z==1.)opacity*=.64;
 vec3 glow=scatter+openWater(view)*.22+high*.17*rim+
 vec3(.008,.046,.081)*rim*(.25*depth+.5*night);
 vec4 wet=immerse(dye,n,site,glow,.82,shadeAt(site,n),opening(site));
 // Soft shoulder, preserving hue even at the centre of the lamp.
 float peak=max(wet.r,max(wet.g,wet.b));
 float excess=max(0.,peak-.84);
 wet.rgb*=(min(.84,peak)+.74*excess/(.74+excess))/max(.00001,peak);
 float alpha=clamp(opacity*strength,0.,.94);
 gl_FragColor=vec4(wet.rgb*alpha,alpha);
}`
export function jellies(time: CameraTime, light?: Light) {
  const group = new T.Group()
  const shapes = [0, 1, 2].map(anatomy)
  // Local metres. The world supplies the -5.1 m group offset.
  const places = [
    [0, 0.19, -3.9, -2.66, 0.45, 3.78],
    [1, -0.68, -3.88, -3.13, 0.32, 3.3],
    [1, 0.94, -4.36, -3.48, 0.29, 2.9],
    [1, -1.29, -4.58, -3.88, 0.34, 3.57],
    [1, 0.7, -3.43, -4.35, 0.25, 2.54],
    [1, -0.52, -4.75, -2.94, 0.17, 2.12],
    [1, -0.26, -3.63, -3.67, 0.13, 1.91],
    [2, -0.44, -4.34, -2.09, 0.124, 1.84],
    [2, 0.54, -4.12, -2.29, 0.146, 2.12],
    [2, 0.28, -4.54, -2.02, 0.095, 1.58],
  ]
  const animals = places.map(([kind, x, y, z, diameter, period], i) => {
    const material = new T.ShaderMaterial({
      defines: { KIND: kind },
      uniforms: {
        ...light,
        time,
        period: { value: period },
        diameter: { value: diameter },
        seed: { value: i * 0.381 },
        strength: { value: 0 },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: T.DoubleSide,
    })
    material.userData.linear = true
    material.forceSinglePass = true
    const mesh = new T.Mesh(shapes[kind], material)
    mesh.frustumCulled = false
    mesh.position.set(x, y, z)
    mesh.rotation.z = kind === 0 ? -0.27 : 0.44 * Math.sin(i * 7)
    group.add(mesh)
    return mesh
  })
  return {
    group,
    update(depth: number, aspect: number, arrival: number) {
      const fade = T.MathUtils.smoothstep(depth, 0.834, 0.968) * arrival
      group.visible = fade > 0 && !!light
      if (!group.visible) return
      const narrow = 1 - T.MathUtils.smoothstep(aspect, 0.45, 1.45)
      for (let i = 0; i < animals.length; i++) {
        const mesh = animals[i],
          place = places[i]
        if (place[0] === 1) mesh.rotation.x = 0.96 * Math.sin(i * 2.34 + time.value * 0.17)
        mesh.position.x = place[1] * (1 - 0.62 * narrow)
        mesh.position.z = place[3] - 4 * (1 - fade) - 0.49 * narrow
        mesh.material.uniforms.strength.value = fade
      }
    },
    dispose() {
      shapes.forEach((g) => g.dispose())
      animals.forEach((m) => m.material.dispose())
    },
  }
}
