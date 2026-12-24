import { compile, type Pause } from '../ocean/gentle.ts'
import * as THREE from 'three'

// Long swell is a short list of travelling waves. The same numbers run on the
// GPU and in waterHeight(), so floating things sit on the water you can see.
const G = 9.81
const swell = [
  [0.14, 58], [-0.22, 43], [0.36, 34], [-0.05, 27], [0.62, 22.5], [-0.48, 18.5], [0.21, 15.2], [-0.78, 13.1], [0.5, 11.2], [-0.3, 9.6],
].map(([turn, length], i) => {
  const k = (2 * Math.PI) / length
  return { x: Math.sin(turn) * k, z: Math.cos(turn) * k, a: 0.0027 * length * (0.78 + 0.22 * Math.sin(i * 2.4)), w: Math.sqrt(G * k), p: i * 2.399 }
})
export type SlowSwell = 'off' | '4·6' | '4·4·4·4' | '4·7·8'
const rhythms = { '4·6': [0, 6, 0], '4·4·4·4': [4, 4, 4], '4·7·8': [7, 8, 0] }

// Crossfade the longest wave through its ordinary motion when changing pace.
// Blend sine and cosine coefficients so crossing a phase wrap never snaps.
function slowSwell() {
  const main = swell[0]
  let mode: SlowSwell = 'off', elapsed = 0, fade = 0, level = 0
  return {
    get blend() { return THREE.MathUtils.smoothstep(fade, 0, 1) },
    get level() { return level },
    amplitude: main.a, phase: 0,
    update(choice: SlowSwell, dt: number, natural: number, x: number, z: number, strength: number) {
      if (!fade && choice !== mode) { mode = choice; elapsed = 0 }
      fade = THREE.MathUtils.clamp(fade + (mode === choice && mode !== 'off' ? dt : -dt) / 2, 0, 1)
      if (!fade || mode === 'off') { level = 0; return }
      const [hold, fall, rest] = rhythms[mode]
      elapsed = (elapsed + dt) % (4 + hold + fall + rest)
      const arc = THREE.MathUtils.smoothstep(elapsed, 0, 4) + THREE.MathUtils.smoothstep(elapsed, 4 + hold, 4 + hold + fall)
      const angle = -Math.PI * (.5 + arc)
      const mix = this.blend * strength
      level = mix * (.5 + .5 * Math.sin(angle))
      const target = angle - main.x * x - main.z * z
      const a = THREE.MathUtils.lerp(Math.cos(natural), Math.cos(target), mix)
      const b = THREE.MathUtils.lerp(Math.sin(natural), Math.sin(target), mix)
      this.phase = Math.atan2(b, a)
      this.amplitude = main.a * Math.hypot(a, b)
    },
    get active() { return fade > 0 },
  }
}

export const swellGLSL = /* glsl */ `
uniform vec4 swell[10];uniform vec2 swellPhase[10];
// height, slope x, slope z, and the slope variance lost to filtering
vec4 groundswell(vec2 p,float footprint){
  vec4 o=vec4(0.);
  for(int i=0;i<10;i++){
    vec4 w=swell[i];float ph=dot(w.xy,p)+swellPhase[i].x,s=sin(ph),c=cos(ph),k=length(w.xy);
    float keep=exp(-.12*pow(k*footprint,2.));
    o.x+=w.z*keep*(s-.16*cos(2.*ph));
    o.yz+=w.z*keep*w.xy*(c+.32*sin(2.*ph));
    o.w+=.5*pow(w.z*k,2.)*(1.-keep*keep);
  }
  return o;
}`

// Everything shorter than the swell comes from three inverse Fourier transforms
// of a wind-sea spectrum, 256 x 256 samples each, recomputed every frame.
const N = 256
const bands = [
  { size: 41, low: 9.5, high: 1.9, slope: 0.108, chop: 1.1 },
  { size: 8.3, low: 1.9, high: 0.36, slope: 0.088, chop: 0.85 },
  { size: 1.73, low: 0.36, high: 0.03, slope: 0.052, chop: 0.35 },
]
export const bandSizes = bands.map((b) => b.size), bandSlopes = bands.map((b) => b.slope)
function gaussian(seed: number) {
  let s = seed
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296 }
  return () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r())
}
async function spectrum(data: Float32Array, pause: Pause) {
  for (const [b, band] of bands.entries()) {
    const g = gaussian(90210 + b * 77), h = new Float32Array(N * N * 2), dk = (2 * Math.PI) / band.size
    // Skip rows and columns outside the shortest wavelength. Keep the
    // original traversal order so accepted waves draw the same random values.
    const extent = Math.min(N / 2 - 2, Math.ceil(band.size / band.high))
    let variance = 0
    for (let j = 0; j < N; j++) {
      if (j % 16 === 0) await pause()
      for (let i = 0; i < N; i++) {
        const n = i < N / 2 ? i : i - N, m = j < N / 2 ? j : j - N
        if (Math.abs(n) > extent || Math.abs(m) > extent) continue
        const kx = n * dk, kz = m * dk, k = Math.hypot(kx, kz), q = (j * N + i) * 2
        const length = k ? (2 * Math.PI) / k : 1e9
        if (length > band.low || length < band.high) continue
        // Waves mostly run with the wind, towards the shore and slightly across.
        const aim = (kx * 0.31 + kz * 0.95) / k
        const spread = 0.12 + 0.88 * Math.max(0, aim) ** 2 + 0.05 * Math.max(0, -aim)
        const p = Math.sqrt(k ** -4 * spread)
        h[q] = g() * p; h[q + 1] = g() * p
        variance += (h[q] ** 2 + h[q + 1] ** 2) * k * k
      }
    }
    const scale = band.slope / Math.sqrt(2 * variance)
    for (let j = 0; j < N; j++) {
      if (j % 16 === 0) await pause()
      for (let i = 0; i < N; i++) {
        const q = (j * N + i) * 2, r = (((N - j) % N) * N + ((N - i) % N)) * 2
        const offset = (j * N * 3 + b * N + i) * 4
        data[offset] = h[q] * scale
        data[offset + 1] = h[q + 1] * scale
        data[offset + 2] = h[r] * scale
        data[offset + 3] = -h[r + 1] * scale
      }
    }
  }
}
export function waves(time: { value: number }, pause: Pause) {
  const vertexShader = 'void main(){gl_Position=vec4(position.xy,0.,1.);}'
  const work = () => new THREE.WebGLRenderTarget(N * 3, N, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  const ping = [work(), work()]
  const data = new Float32Array(N * 3 * N * 4)
  const initial = new THREE.DataTexture(data, N * 3, N, THREE.RGBAFormat, THREE.FloatType)
  const ready = spectrum(data, pause).then(() => { initial.needsUpdate = true })
  const sizes = { value: new THREE.Vector3(...bandSizes) }
  const evolve = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, depthTest: false, depthWrite: false, uniforms: { initial: { value: initial }, time, sizes },
    fragmentShader: `precision highp float;layout(location=0) out vec4 A;layout(location=1) out vec4 B;
    uniform sampler2D initial;uniform float time;uniform vec3 sizes;
    vec2 mul(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
    vec2 i(vec2 a){return vec2(-a.y,a.x);}
    void main(){
      ivec2 id=ivec2(gl_FragCoord.xy);int band=id.x/${N};vec2 n=vec2(id.x%${N},id.y);
      n-=step(${N / 2}.,n)*${N}.;
      vec2 k=n*6.2831853/sizes[band];float l=length(k);
      vec4 h0=texelFetch(initial,id,0);
      float w=sqrt(9.81*l+.000074*l*l*l)*time;vec2 e=vec2(cos(w),sin(w));
      vec2 h=mul(h0.xy,e)+mul(h0.zw,vec2(e.x,-e.y));
      vec2 u=l>0.?k/l:vec2(0.);
      // Two real fields travel in each complex pair.
      vec2 Dx=-i(h)*u.x,Dz=-i(h)*u.y,Sx=i(h)*k.x,Sz=i(h)*k.y;
      A=vec4(h+i(Dx),Dz+i(Sx));
      B=vec4(Sz+i(h*k.x*u.x),h*k.y*u.y+i(h*k.x*u.y));
    }`,
  })
  const pass = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, depthTest: false, depthWrite: false,
    uniforms: { a: { value: null }, b: { value: null }, span: { value: 2 }, across: { value: true } },
    fragmentShader: `precision highp float;precision highp int;layout(location=0) out vec4 A;layout(location=1) out vec4 B;
    uniform sampler2D a,b;uniform int span;uniform bool across;
    vec4 turn(vec4 v,vec2 t){return vec4(v.x*t.x-v.y*t.y,v.x*t.y+v.y*t.x,v.z*t.x-v.w*t.y,v.z*t.y+v.w*t.x);}
    void main(){
      ivec2 id=ivec2(gl_FragCoord.xy);int tile=(id.x/${N})*${N};
      int x=across?id.x-tile:id.y,half_=span/2;
      int e=(x/span)*half_+x%half_,o=e+${N / 2};
      ivec2 p=across?ivec2(tile+e,id.y):ivec2(id.x,e),q=across?ivec2(tile+o,id.y):ivec2(id.x,o);
      float t=6.2831853*float(x%span)/float(span);vec2 w=vec2(cos(t),sin(t));
      A=texelFetch(a,p,0)+turn(texelFetch(a,q,0),w);
      B=texelFetch(b,p,0)+turn(texelFetch(b,q,0),w);
    }`,
  })
  const finish = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, depthTest: false, depthWrite: false,
    uniforms: { a: { value: null }, b: { value: null }, band: { value: 0 }, chop: { value: 1 } },
    fragmentShader: `precision highp float;layout(location=0) out vec4 move;layout(location=1) out vec4 slope;
    uniform sampler2D a,b;uniform int band;uniform float chop;
    void main(){
      ivec2 id=ivec2(gl_FragCoord.xy)+ivec2(band*${N},0);
      vec4 A=texelFetch(a,id,0),B=texelFetch(b,id,0);
      float jx=1.-chop*B.y,jz=1.-chop*B.z,jxz=chop*B.w;
      move=vec4(-chop*A.y,A.x,-chop*A.z,jx*jz-jxz*jxz);
      slope=vec4(A.w,B.x,A.w*A.w+B.x*B.x,1.);
    }`,
  })
  const fields = bands.map(() => {
    const t = new THREE.WebGLRenderTarget(N, N, { count: 2, type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
    t.textures.forEach((m) => { m.generateMipmaps = true; m.minFilter = THREE.LinearMipmapLinearFilter; m.wrapS = m.wrapT = THREE.RepeatWrapping; m.anisotropy = 4 })
    return t
  })
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), evolve)
  quad.frustumCulled = false
  scene.add(quad)
  const uniforms = {
    swell: { value: swell.map((s) => new THREE.Vector4(s.x, s.z, s.a, 0)) },
    swellPhase: { value: swell.map(() => new THREE.Vector2()) },
    move0: { value: fields[0].textures[0] }, move1: { value: fields[1].textures[0] },
    slope0: { value: fields[0].textures[1] }, slope1: { value: fields[1].textures[1] }, slope2: { value: fields[2].textures[1] },
    bands: sizes, activeBands: { value: bands.length },
  }
  // Raised while the mountains rise; 1 is ordinary weather.
  const storm = { value: 1 }
  const slow = slowSwell()
  const natural = (s: (typeof swell)[number]) => (s.p - s.w * time.value) % (2 * Math.PI)
  const phase = (s: (typeof swell)[number]) => slow.active && s === swell[0] ? slow.phase : natural(s)
  const amplitude = (s: (typeof swell)[number]) => slow.active && s === swell[0] ? slow.amplitude : s.a
  return {
    get rhythmBlend() { return slow.blend },
    rhythm(choice: SlowSwell, dt: number, x: number, z: number, strength: number) {
      slow.update(choice, dt, natural(swell[0]), x, z, strength)
      return slow.level
    },
    precompile(renderer: THREE.WebGLRenderer) {
      return Promise.all([evolve, pass, finish].map(material => compile(renderer, new THREE.Mesh(quad.geometry, material), camera)))
    },
    ready, uniforms, storm,
    height(x: number, z: number, ordinary = false) {
      let y = 0
      for (const s of swell) { const p = s.x * x + s.z * z + (ordinary ? natural(s) : phase(s)); y += (ordinary ? s.a : amplitude(s)) * (Math.sin(p) - 0.16 * Math.cos(2 * p)) }
      return y * storm.value
    },
    slope(x: number, z: number, out: THREE.Vector3) {
      let a = 0, b = 0
      for (const s of swell) { const p = s.x * x + s.z * z + phase(s), c = amplitude(s) * (Math.cos(p) + 0.32 * Math.sin(2 * p)); a += c * s.x; b += c * s.z }
      return out.set(-a * storm.value, 1, -b * storm.value)
    },
    draw(renderer: THREE.WebGLRenderer, count = bands.length) {
      swell.forEach((s, i) => { uniforms.swellPhase.value[i].set(phase(s), 0); uniforms.swell.value[i].z = amplitude(s) * storm.value })
      // Independent FFT bands occupy adjacent N-wide strips. Restrict both
      // ping-pong viewports so inactive strips never run the butterfly passes.
      uniforms.activeBands.value = count
      if (!count) return
      for (const target of ping) target.viewport.z = count * N
      let from = 0
      quad.material = evolve
      renderer.setRenderTarget(ping[0]); renderer.render(scene, camera)
      quad.material = pass
      for (const across of [true, false]) for (let span = 2; span <= N; span *= 2) {
        pass.uniforms.a.value = ping[from].textures[0]; pass.uniforms.b.value = ping[from].textures[1]
        pass.uniforms.span.value = span; pass.uniforms.across.value = across
        from ^= 1
        renderer.setRenderTarget(ping[from]); renderer.render(scene, camera)
      }
      quad.material = finish
      finish.uniforms.a.value = ping[from].textures[0]; finish.uniforms.b.value = ping[from].textures[1]
      for (let i = 0; i < count; i++) {
        finish.uniforms.band.value = i; finish.uniforms.chop.value = bands[i].chop
        renderer.setRenderTarget(fields[i]); renderer.render(scene, camera)
      }
      renderer.setRenderTarget(null)
    },
    dispose() { for (const x of [...ping, ...fields, initial, evolve, pass, finish, quad.geometry]) x.dispose() },
  }
}
