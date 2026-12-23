import * as THREE from 'three'
import face from './planet.frag?raw'
import cloud from './veil.frag?raw'
import { orbit, stones, veilAt } from './orbit'
import { compile, feed, picture, type Pause } from './gentle'

// Earth, drawn on one screen-sized rectangle from real maps of its colour,
// land, sea floor and weather. See tools/earth.mjs for the sources.
export function planet(modest: boolean) {
  const base = import.meta.env.BASE_URL + 'earth/'
  const names = ['colour', 'shape', 'clouds', 'near'], slots = ['colourMap', 'shapeMap', 'cloudMap', 'nearMap']
  let disposed = false, real = false
  const vertexShader = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
  const lens = { value: new THREE.Vector2() }, view = { value: new THREE.Matrix3() }, sun = { value: new THREE.Vector3() }
  const shared = { vertexShader, depthTest: false, depthWrite: false }
  // One small noise picture whose second channel is the slice 1 step deeper.
  const N = 256, seeds = new Uint8Array(N * N * 4)
  for (let i = 0, s = 7; i < N * N; i++) { s = (s * 1664525 + 1013904223) >>> 0; seeds[i * 4] = s >>> 24 }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) seeds[(y * N + x) * 4 + 1] = seeds[(((y - 17 + N) % N) * N + ((x - 37 + N) % N)) * 4]
  const grain = new THREE.DataTexture(seeds, N, N, THREE.RGBAFormat)
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping
  grain.magFilter = grain.minFilter = THREE.LinearFilter
  grain.needsUpdate = true
  const body = new THREE.ShaderMaterial({
    ...shared, defines: { STEPS: modest ? 9 : 15 },
    uniforms: {
      colourMap: { value: null }, nearMap: { value: null }, shapeMap: { value: null }, cloudMap: { value: null }, nearby: { value: 0 }, grain: { value: grain },
      eye: { value: new THREE.Vector3() }, sun, view, lens, time: { value: 0 },
      level: { value: 0 }, life: { value: 0 }, cover: { value: 1 }, youth: { value: 0 }, filling: { value: 0 }, starry: { value: 1 },
      heat: { value: 1 }, dust: { value: 1 }, mapped: { value: 0 }, age: { value: 0 }, hits: { value: stones },
    },
    fragmentShader: face,
  })
  const mist = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), quick = mist.clone()
  const march = new THREE.ShaderMaterial({
    ...shared, blending: THREE.NoBlending, fragmentShader: cloud,
    uniforms: { grain: { value: grain }, view: { value: new THREE.Matrix3() }, lens, sun: { value: new THREE.Vector3(0.45, 0.62, -0.64).normalize() }, at: { value: new THREE.Vector3() }, thick: { value: 0 }, glow: { value: 1 } },
  })
  const lay = new THREE.ShaderMaterial({
    ...shared, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { image: { value: mist.texture } }, // The march is grainy on purpose; a small tent filter melts the grain away.
    fragmentShader: 'uniform sampler2D image;varying vec2 st;void main(){vec2 p=1./vec2(textureSize(image,0));vec4 c=vec4(0.);for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 o=vec2(x,y);float w=(3.-abs(o.x))*(3.-abs(o.y))/81.;c+=w*texture2D(image,st+o*p);}gl_FragColor=c;}',
  })
  const enlarge = new THREE.ShaderMaterial({ ...shared, blending: THREE.NoBlending, uniforms: { image: { value: quick.texture } }, fragmentShader: 'uniform sampler2D image;varying vec2 st;void main(){gl_FragColor=texture2D(image,st);}' })
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), body)
  quad.frustumCulled = false
  scene.add(quad)
  async function fetchMap(i: number, size: string, renderer: THREE.WebGLRenderer, pause: Pause) {
    const grey = { format: THREE.RedFormat as THREE.AnyPixelFormat }
    const map = await picture(base + names[i] + size + (modest ? '-phone.webp' : '.webp'), i === 1 ? { ...grey, generateMipmaps: false, minFilter: THREE.LinearFilter } : i === 2 ? grey : {})
    if (!disposed) await feed(renderer, map, pause)
    if (disposed) return map.dispose()
    const slot = body.uniforms[slots[i]], previous = slot.value as THREE.Texture | null
    slot.value = map
    previous?.dispose()
    if (i === 3) body.uniforms.nearby.value = 1
  }
  return {
    precompile(renderer: THREE.WebGLRenderer) {
      renderer.initTexture(grain)
      return Promise.all([body, enlarge, march, lay].map(material => compile(renderer, new THREE.Mesh(quad.geometry, material), camera)))
    },
    // Upload the planet before the first frame, then reveal it on the film clock.
    async load(renderer: THREE.WebGLRenderer, pause: Pause) { await Promise.all([0, 1, 2].map((i) => fetchMap(i, '-small', renderer, pause))); real = true },
    get real() { return real },
    // Then the close view of Europe, for the fall.
    async refine(renderer: THREE.WebGLRenderer, pause: Pause) { await fetchMap(3, '', renderer, pause).catch(() => {}) },
    draw(renderer: THREE.WebGLRenderer, t: number, idle: number, held: number, aspect: number, fov: number, width: number, height: number) {
      // Nothing can be seen from inside the cloud.
      if (veilAt(t) > 0.985) return
      const tan = Math.tan((fov * Math.PI) / 360), now = orbit(t, held, Math.max(0, 1 - aspect))
      lens.value.set(tan * aspect, tan)
      view.value.copy(now.view)
      sun.value.copy(now.sun)
      const u = body.uniforms
      u.eye.value.copy(now.eye)
      u.time.value = idle + t * 3
      u.age.value = t
      if (real) u.mapped.value = t > 3.9 ? 1 : Math.min(1, t * 1.2)
      for (const k of ['level', 'life', 'cover', 'youth', 'filling', 'heat', 'dust', 'starry'] as const) u[k].value = now[k]
      quad.material = body
      // During the fall everything moves, so it can be drawn with fewer points.
      // Phones draw the whole planet this way: lighter on memory and heat.
      if (t > 8 || modest) {
        const target = renderer.getRenderTarget(), w = Math.ceil(width * 0.68), h = Math.ceil(height * 0.68)
        if (quick.width !== w || quick.height !== h) quick.setSize(w, h)
        renderer.setRenderTarget(quick)
        renderer.render(scene, camera)
        renderer.setRenderTarget(target)
        quad.material = enlarge
      }
      renderer.render(scene, camera)
    },
    // Lays cloud over whatever has just been drawn. Falls at the camera's own pace.
    veil(renderer: THREE.WebGLRenderer, t: number, thick: number, aspect: number, fov: number, pitch: number, width: number, height: number) {
      if (thick < 0.004) return
      const target = renderer.getRenderTarget(), tan = Math.tan((fov * Math.PI) / 360), w = Math.ceil(width / 4), h = Math.ceil(height / 4)
      if (mist.width !== w || mist.height !== h) mist.setSize(w, h)
      lens.value.set(tan * aspect, tan)
      const c = Math.cos(pitch), s = Math.sin(pitch), u = march.uniforms
      u.view.value.set(1, 0, 0, 0, c, s, 0, s, -c)
      u.thick.value = thick
      u.at.value.set(3.1, 40 - t * 7.5, -t * 5.5)
      quad.material = march
      renderer.setRenderTarget(mist)
      renderer.render(scene, camera)
      quad.material = lay
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    },
    dispose() {
      disposed = true
      for (const name of slots) (body.uniforms[name].value as THREE.Texture | null)?.dispose()
      for (const x of [grain, mist, quick, body, march, lay, enlarge, quad.geometry]) x.dispose()
    },
  }
}
