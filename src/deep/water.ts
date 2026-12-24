import * as THREE from 'three'
import { airGLSL } from '../surface/air'
import { swellGLSL, type waves } from '../surface/waves'
import { track } from '../ocean/orbit'
import { SEA, TILE, deepLight } from './light'
import { compile } from '../ocean/gentle'
import { likeDepth } from './plan'
import type { Daylight } from '../surface/atmosphere'

// The body of water itself: its colour at every depth, the light that the real
// waves focus into it, the moving ceiling above, and the line where the sea
// meets the glass. The same waves are used on both sides of the surface.
type Shade = [number, number, number]
const levels = [0.3, 0.42, 0.555, 0.65, 0.834, 1]
const palette: Record<'wide' | 'high' | 'low' | 'beam' | 'clarity', Shade[]> = {
  wide: [[0.020, 0.25, 0.45], [0.015, 0.215, 0.43], [0.0075, 0.142, 0.355], [0.0050, 0.098, 0.295], [0.0030, 0.044, 0.165], [0.0024, 0.016, 0.072]],
  high: [[0.15, 0.76, 0.96], [0.115, 0.68, 0.91], [0.055, 0.46, 0.76], [0.031, 0.305, 0.60], [0.010, 0.115, 0.31], [0.0045, 0.037, 0.130]],
  low: [[0.012, 0.16, 0.29], [0.010, 0.14, 0.27], [0.0055, 0.082, 0.19], [0.0040, 0.054, 0.145], [0.002, 0.020, 0.072], [0.0015, 0.0075, 0.032]],
  beam: [[8.0, 8.2, 6.4], [7.8, 8.1, 6.4], [6.8, 7.6, 6.2], [5.0, 6.5, 5.7], [0.95, 2.05, 2.7], [0.10, 0.34, 0.72]],
  clarity: [[0.155, 0.054, 0.042], [0.155, 0.054, 0.042], [0.165, 0.058, 0.044], [0.175, 0.062, 0.046], [0.20, 0.078, 0.052], [0.26, 0.15, 0.115]],
}
// How far in front of the eye the imagined window stands.
const PANE = 0.9
const fullScreen = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
export const lineGLSL = swellGLSL + /* glsl */ `
uniform vec3 eye;uniform mat3 look;uniform vec2 lens,drift;uniform sampler2D move0,move1;uniform vec3 bands;
// Height of the sea at a place, allowing for crests that lean forward.
float seaAt(vec2 p,float foot){
  float a=log2(max(1.,foot*256./bands.x)),b=log2(max(1.,foot*256./bands.y));
  vec3 m=textureLod(move0,p/bands.x,a).xyz+textureLod(move1,p/bands.y,b).xyz;
  vec2 r=p-m.xz;
  m=textureLod(move0,r/bands.x,a).xyz+textureLod(move1,r/bands.y,b).xyz;
  return groundswell(p-m.xz,foot).x+m.y;
}
// Metres above (+) or below (-) the water, at the window.
float overLine(vec2 uv){
  vec3 p=eye+look*vec3((uv*2.-1.)*lens,-1.)*${PANE.toFixed(2)};
  return p.y-${SEA.toFixed(2)}-seaAt(p.xz+drift,.01);
}`

export function water(time: { value: number }, depth: { value: number }, air: Record<string, THREE.IUniform>, light: Daylight, field: ReturnType<typeof waves>, modest: boolean) {
  const v3 = () => ({ value: new THREE.Vector3() })
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  blank.needsUpdate = true
  const size = modest ? 384 : 640
  const nets = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter,
  })
  nets.texture.anisotropy = 4
  const shift = { value: new THREE.Vector2() }
  // Everything that stands in the water shares these.
  const uniforms = {
    time, depth, deepness: { value: 0 }, night: air.night, sunIn: v3(), beam: v3(), wide: v3(), high: v3(), low: v3(), clarity: v3(), lamp: v3(), aimed: v3(), shift, nets: { value: nets.texture as THREE.Texture },
    shades: { value: blank as THREE.Texture }, roofs: { value: blank as THREE.Texture }, shadeFrom: { value: new THREE.Matrix4() }, roofFrom: { value: new THREE.Vector4(0, 0, 1, 1) }, shaded: { value: 0 },
  }
  const line = { ...field.uniforms, eye: v3(), look: { value: new THREE.Matrix3() }, lens: { value: new THREE.Vector2(1, 1) }, drift: shift, split: { value: 0 } }
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)

  // Light nets. A sheet of light falls through the waves and lands, bent, on
  // three floors at different depths. Where it bunches up, the floor is bright.
  const grid = modest ? 130 : 230
  const sheet = new THREE.PlaneGeometry(1.5, 1.5, grid, grid)
  sheet.translate(0.5, 0.5, 0)
  const focus = new THREE.ShaderMaterial({
    uniforms: { slope1: field.uniforms.slope1, slope2: field.uniforms.slope2, reach: { value: 0 }, floor_: { value: new THREE.Vector3() } },
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `uniform sampler2D slope1,slope2;uniform float reach;varying vec2 from;
    void main(){from=position.xy;vec2 s=textureLod(slope1,from,1.2).xy+textureLod(slope2,from*5.,2.2).xy*.55;gl_Position=vec4((from+s*reach)*2.-1.,0.,1.);}`,
    fragmentShader: `uniform vec3 floor_;varying vec2 from;
    void main(){vec2 a=dFdx(from),b=dFdy(from);gl_FragColor=vec4(floor_*min(abs(a.x*b.y-a.y*b.x)*${size}.*${size}.,14.),1.);}`,
  })
  const pool = new THREE.Mesh(sheet, focus), bright = new THREE.Scene()
  pool.frustumCulled = false
  bright.add(pool)

  // What is behind everything: open water, and the underside of the surface.
  const behind = new THREE.ShaderMaterial({
    uniforms: { ...air, ...uniforms, ...line, time, night: air.night, slope0: field.uniforms.slope0, sunAir: v3(), grain: { value: 0.001 } },
    vertexShader: fullScreen, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    fragmentShader: airGLSL + lineGLSL + deepLight.replace(/uniform float time,depth,night;/, 'uniform float depth;').replace('SHADE_TAPS', '1').replace('SHADE_TAPS', '1').replace('SHADE_TAPS', '1') + `
    uniform sampler2D slope0,slope1,slope2;uniform vec3 sunAir;uniform float split,grain;varying vec2 st;
    void main(){
      if(split>.5&&overLine(st)>0.)discard;
      vec3 d=normalize(look*vec3((st*2.-1.)*lens,-1.)),c=openWater(d);
      if(d.y>.002&&eye.y<SEA+.6){
        float t=clamp((SEA-eye.y)/d.y,.3,80.);
        for(int i=0;i<3;i++)t=clamp(mix(t,(SEA+seaAt(eye.xz+d.xz*t+shift,t*grain*3.)-eye.y)/d.y,.8),.3,80.);
        vec2 q=eye.xz+d.xz*t+shift;
        float foot=t*grain/max(d.y,.04);
        vec2 s=groundswell(q,foot).yz*1.15
          +textureLod(slope0,q/bands.x,log2(max(1.,foot*256./bands.x))).xy*1.35
          +textureLod(slope1,q/bands.y,log2(max(1.,foot*256./bands.y))).xy*1.30
          +textureLod(slope2,q/bands.z,log2(max(1.,foot*256./bands.z))+.5).xy*.8;
        vec3 n=normalize(vec3(-s.x,1.,-s.y));
        float ci=dot(d,n);if(ci<.03){n=normalize(n+d*(.03-ci));ci=.03;}
        // Beyond about 49 degrees water turns into a mirror. Ripples too small to
        // draw soften that edge.
        float k=1.-1.7769*(1.-ci*ci),soft=.035+.22*smoothstep(0.,.5,foot);
        float ct=sqrt(max(k,.0004)),clear=smoothstep(-soft,soft,k);
        vec3 out_=normalize(1.333*d+(ct-1.333*ci)*n);out_.y=max(out_.y,.03);
        float rs=(1.333*ci-ct)/(1.333*ci+ct),rp=(ci-1.333*ct)/(ci+1.333*ct),f=mix(1.,.5*(rs*rs+rp*rp),clear);
        vec3 r=reflect(d,n);r.y=-abs(r.y);
        vec3 sky=skyColour(normalize(out_),2.5)*1.25;
        float near=max(0.,dot(normalize(out_),sunAir));
        sky+=beam*(.9*pow(near,60.)+9.*pow(near,1400.));
        // The mirror shows the pale floor and the blue it stands in.
        vec3 mirror=openWater(r)*1.12+high*.10*smoothstep(-.2,.7,n.x*sunIn.x+n.z*sunIn.z);
        vec3 keep=exp(-clarity*t*.8);
        c=mix(sky,mirror,f)*keep+c*(1.-keep);
      }
      gl_FragColor=vec4(min(c,vec3(20.)),1.);
    }`,
  })

  // Sunbeams: light gathered by each crest, seen from the side.
  const hazeA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  const march = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, ...line, time }, vertexShader: fullScreen, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: { STEPS: modest ? 12 : 20 },
    fragmentShader: `uniform vec3 sunIn,eye,bands;uniform vec2 shift,lens;uniform mat3 look;uniform sampler2D move0,move1;uniform float time,depth;varying vec2 st;
    float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec3 d=normalize(look*vec3((st*2.-1.)*lens,-1.));
      float far=22.;if(d.y>.01)far=min(far,max(.1,(${SEA.toFixed(2)}-eye.y)/d.y));
      float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),ds=far/float(STEPS),sum=0.;
      for(int i=0;i<STEPS;i++){
        float s=(float(i)+j)*ds;vec3 p=eye+d*s;float w=${SEA.toFixed(2)}-p.y;
        if(w<0.)continue;
        vec2 q=p.xz+sunIn.xz*(w/sunIn.y)+shift;
        // Light spreads a little on its way down, so beams soften with depth. One
        // that passes over the eye is far too wide to see, or the whole view flashes.
        float close=exp(-s*.24),blur=min(2.5,w*.22)+4.*close;
        float crest=textureLod(move0,q/bands.x,1.2+blur).y*15.+textureLod(move1,q/bands.y,1.8+blur).y*58.;
        sum+=max(0.,exp(min(crest*1.15+2.6*(noise(q*.11+time*.017)-.5),2.3))-1.)*exp(-s*.085-w*.085)*(1.-.85*close)*smoothstep(0.,2.2,w)*ds*1.12;
      }
      gl_FragColor=vec4(vec3(sum),1.);
    }`,
  })
  const lay = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, ...line, image: { value: hazeA.texture }, strength: { value: 1 } }, vertexShader: fullScreen, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.DstAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc,
    fragmentShader: `uniform sampler2D image;uniform vec3 beam,high,sunIn,lamp,aimed;uniform mat3 look;uniform vec2 lens;uniform float strength;varying vec2 st;
    void main(){
      vec2 p=1./vec2(textureSize(image,0));float c=0.;
      for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 o=vec2(x,y);c+=(3.-abs(o.x))*(3.-abs(o.y))/81.*texture2D(image,st+o*p).r;}
      vec3 d=normalize(look*vec3((st*2.-1.)*lens,-1.));
      float s=max(0.,dot(d,sunIn)),near=max(0.,dot(d,aimed));
      vec3 tint=high*.55+beam*vec3(.006,.030,.034);
      gl_FragColor=vec4(tint*c*strength*(.034+.085*s*s+.15*pow(s,8.))
        +lamp*vec3(.00028,.0010,.0017)*pow(near,9.),1.);
    }`,
  })

  const sunDay = new THREE.Vector3(0.50, 0.80, -0.33).normalize(), sunNight = new THREE.Vector3(0.27, 0.70, -0.66).normalize()
  const tables = Object.entries(palette).map(([name, rows]) => ({ name: name as keyof typeof palette, keys: [0, 1, 2].map((i) => rows.map((r, j) => [levels[j], r[i]] as [number, number])) }))
  const dark: Record<keyof typeof palette, Shade> = { wide: [0.10, 0.085, 0.13], high: [0.10, 0.105, 0.16], low: [0.10, 0.08, 0.12], beam: [0.020, 0.034, 0.055], clarity: [1, 1, 1] }
  const all = new THREE.Vector3(), white = new THREE.Vector3(1, 1, 1), full = (v: THREE.Vector3) => v.x * 0.2 + v.y * 0.6 + v.z * 0.2
  function update(renderer: THREE.WebGLRenderer, wet: boolean) {
    const n = air.night.value as number, storm = 1 - 0.78 * (air.tempest.value as number), shade = air.shadeHere.value as number
    // Far down, night and day differ less: the dark there is already most of the way.
    // Under water the colours follow how deep the eye really is.
    // Past the wall the eye drifts off into open water, and the light keeps going
    // after the rock has gone: the last stretch of the way ends in the blue dark.
    // Only past the wall; above it the colours follow the real depth alone.
    const deep = uniforms.deepness.value = depth.value <= 0.5 ? depth.value : Math.max(likeDepth(SEA - line.eye.value.y), 0.86 * THREE.MathUtils.smoothstep(depth.value, 0.86, 0.92) + 0.14 * THREE.MathUtils.smoothstep(depth.value, 0.9, 1))
    const gone = n * (1 - 0.16 * THREE.MathUtils.smoothstep(deep, 0.68, 0.86))
    // All the light that falls on the sea now, against a clear late morning. The
    // eye adapts, so evening is dimmer below but never lost.
    const { key, sky, keyFrom } = light, steep = Math.max(0.06, keyFrom.y) * shade
    all.set(key.r, key.g, key.b).multiplyScalar(steep)
    const sunny = full(all)
    all.x += sky.r; all.y += sky.g; all.z += sky.b
    const total = full(all), day = Math.min(1.08, (total / 7) ** 0.42) * (0.35 + 0.65 * storm), direct = Math.min(1.08, (sunny / 5.6) ** 0.5) * storm * storm
    all.multiplyScalar(1 / Math.max(total, 1e-4)).lerp(white, 0.68)
    for (const { name, keys } of tables) {
      const out = uniforms[name].value, dim = name === 'clarity' ? 1 : name === 'beam' ? direct : day
      out.set(...(keys.map((k, i) => track(deep, k) * (dim * (name === 'clarity' ? 1 : all.getComponent(i)) * (1 - gone) + dark[name][i] * gone)) as Shade))
    }
    // Water straightens low light, so below the surface the sun only leans. It
    // swings slowly across as the day goes by.
    const way = air.sunWay.value as number, swing = (way - 0.36) * 0.95, lean = 0.60 + 0.28 * Math.min(1, keyFrom.y * 1.4)
    const x = 0.50, z = -0.33, c = Math.cos(swing), d = Math.sin(swing)
    sunDay.set(x * c - z * d, lean, x * d + z * c).normalize()
    uniforms.sunIn.value.copy(sunDay).lerp(sunNight, THREE.MathUtils.smoothstep(n, 0.25, 0.75)).normalize()
    const s = uniforms.sunIn.value, l = Math.hypot(s.x, s.z) * 1.333
    behind.uniforms.sunAir.value.set(s.x * 1.333, Math.sqrt(Math.max(0.02, 1 - l * l)), s.z * 1.333)
    if (!wet) return
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(nets)
    renderer.setClearColor(0, 1)
    renderer.clear()
    ;[1.4, 3.4, 7].forEach((below, i) => {
      focus.uniforms.reach.value = (0.25 * below * 1.25) / TILE
      focus.uniforms.floor_.value.set(Number(i === 0), Number(i === 1), Number(i === 2))
      renderer.render(bright, camera)
    })
    renderer.setRenderTarget(target)
  }
  // Sets the point of view. Positions are the reef's own.
  function view(from: THREE.PerspectiveCamera, height: number, split: boolean) {
    from.updateMatrixWorld()
    const half = Math.tan((from.fov * Math.PI) / 360)
    line.eye.value.setFromMatrixPosition(from.matrixWorld)
    line.look.value.setFromMatrix4(from.matrixWorld)
    line.lens.value.set(half * from.aspect, half)
    line.split.value = split ? 1 : 0
    behind.uniforms.grain.value = (2 * half) / height
  }
  function draw(renderer: THREE.WebGLRenderer, material: THREE.Material) {
    quad.material = material
    renderer.render(scene, camera)
  }
  return {
    uniforms, line,
    update, view,
    background: (renderer: THREE.WebGLRenderer) => draw(renderer, behind),
    beams(renderer: THREE.WebGLRenderer, width: number, height: number, strength = 1) {
      const target = renderer.getRenderTarget(), w = Math.ceil(width / 3), h = Math.ceil(height / 3)
      if (hazeA.width !== w || hazeA.height !== h) hazeA.setSize(w, h)
      renderer.setRenderTarget(hazeA)
      draw(renderer, march)
      renderer.setRenderTarget(target)
      lay.uniforms.strength.value = strength
      draw(renderer, lay)
    },
    prepare: (renderer: THREE.WebGLRenderer) => Promise.all([focus, behind, march, lay].map((m) => compile(renderer, new THREE.Mesh(quad.geometry, m), camera))),
    dispose() { for (const x of [nets, hazeA, blank, sheet, focus, behind, march, lay, quad.geometry]) x.dispose() },
  }
}
