import * as THREE from 'three'

// Gets large things ready without ever holding up the picture on screen. Files
// are decoded on another thread (models in ./unpack.ts), then handed to the
// graphics card in strips, a few milliseconds in each frame.
export type Pause = () => Promise<void>
// Yield to the loader or the live scene once the frame has spent its budget.
export function patience(showing: () => boolean, budget = 5): Pause {
  let start = performance.now()
  return async () => {
    if (!showing() || performance.now() - start < budget) return
    await new Promise(requestAnimationFrame)
    start = performance.now()
  }
}

const agent = navigator.userAgent, version = (name: string) => Number(agent.match(new RegExp(name + '/(\\d+)'))?.[1] ?? 999)
const threaded = typeof createImageBitmap === 'function' && version('Firefox') > 97 && !(/^((?!chrome|android).)*safari/i.test(agent) && version('Version') < 17)
type Setup = Partial<Pick<THREE.Texture, 'format' | 'wrapS' | 'wrapT' | 'minFilter' | 'generateMipmaps' | 'anisotropy'>>
export async function picture(url: string, setup: Setup = {}, map = new THREE.Texture()) {
  Object.assign(map, { colorSpace: THREE.NoColorSpace, anisotropy: 4 }, setup)
  if (threaded) {
    const answer = await fetch(url)
    if (!answer.ok) throw Error('missing ' + url)
    map.image = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    map.flipY = false
  } else {
    map.image = await new THREE.ImageLoader().loadAsync(url)
    await (map.image as HTMLImageElement).decode?.().catch(() => {})
  }
  map.needsUpdate = true
  return map
}

// Room for the whole picture is made at once, then it is filled from one edge.
export async function feed(renderer: THREE.WebGLRenderer, map: THREE.Texture, pause: Pause) {
  const image = map.image as ImageBitmap | undefined, known = renderer.properties.get(map) as { __webglTexture?: WebGLTexture; __version?: number }
  if (!image || known.__version === map.version) return
  if (!threaded || !(image instanceof ImageBitmap) || image.width * image.height < 6e5) {
    await pause()
    return renderer.initTexture(map)
  }
  const gl = renderer.getContext() as WebGL2RenderingContext, kind = map.format === THREE.RedFormat ? gl.RED : gl.RGBA
  map.source.dataReady = false
  renderer.initTexture(map)
  map.source.dataReady = true
  const rows = Math.ceil(5e5 / image.width)
  for (let y = 0; y < image.height; y += rows) {
    await pause()
    renderer.state.activeTexture(gl.TEXTURE0)
    renderer.state.bindTexture(gl.TEXTURE_2D, known.__webglTexture!)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, image.width, Math.min(rows, image.height - y), kind, gl.UNSIGNED_BYTE, image)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
    if (y + rows >= image.height && map.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D)
    renderer.state.unbindTexture()
  }
}

const meshes = (root: THREE.Object3D) => {
  const list: THREE.Mesh[] = []
  root.traverse((o) => { if ((o as THREE.Mesh).geometry) list.push(o as THREE.Mesh) })
  return list
}
const materials = (root: THREE.Object3D) => new Set(meshes(root).flatMap((m) => m.material))
// Builds shaders for drawing into a picture, as everything here is. Compiling for
// the bare screen would make a second set that is never used.
const stage = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: true })
export function compile(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera) {
  const before = renderer.getRenderTarget()
  renderer.setRenderTarget(stage)
  try { return renderer.compileAsync(root, camera) }
  finally { renderer.setRenderTarget(before) }
}
// Uploads every picture and shape of a scene, then draws each thing once, unseen.
// Shaders are asked for one at a time: a hurried question makes everything wait.
export async function rehearse(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, pause: Pause, cancelled = () => false) {
  const maps = new Set<THREE.Texture>(), known = new Set<object>()
  for (const m of materials(root)) for (const value of [...Object.values(m), ...Object.values((m as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u.value)])
    if (value instanceof THREE.Texture && !value.isRenderTargetTexture && !(value instanceof THREE.DepthTexture)) maps.add(value)
  for (const map of maps) {
    if (cancelled()) return
    await feed(renderer, map, pause)
  }
  for (const m of materials(root)) {
    const { currentProgram: program } = renderer.properties.get(m) as { currentProgram?: { getUniforms(): void } }
    if (!program || known.has(program)) continue
    known.add(program)
    await pause()
    if (cancelled()) return
    program.getUniforms()
  }
  for (const mesh of meshes(root)) {
    const { currentProgram: program } = renderer.properties.get([mesh.material].flat()[0]) as { currentProgram?: object }
    if (program && known.delete(program)) await new Promise(requestAnimationFrame)
    else await pause()
    if (cancelled()) return
    const before = renderer.getRenderTarget(), seen = mesh.visible
    mesh.visible = true
    renderer.setRenderTarget(stage)
    try { renderer.render(mesh, camera) }
    finally { renderer.setRenderTarget(before); mesh.visible = seen }
  }
}

// Drop the finest mip before uploading scans. Several LODs share one image.
// Keep normals and their separate openness channel unpremultiplied.
export async function phoneMaps(root: THREE.Object3D, limit: number) {
  if (typeof createImageBitmap !== 'function' ||
      !(matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 560)) return
  const sources = new Set<THREE.Source>()
  for (const material of materials(root)) {
    const m = material as THREE.MeshStandardMaterial
    if (m.map) sources.add(m.map.source)
    if (m.normalMap) sources.add(m.normalMap.source)
  }
  for (const source of sources) {
    const image = source.data as ImageBitmap
    if (!image || Math.max(image.width, image.height) <= limit) continue
    try {
      const small = await createImageBitmap(image, {
        resizeWidth: image.width >> 1, resizeHeight: image.height >> 1,
        resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
      })
      source.data = small
      image.close?.()
    } catch { /* Older WebKit can still upload the original. */ }
  }
}
