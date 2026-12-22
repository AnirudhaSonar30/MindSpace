// node tools/budget.mjs [CSS width height DPR coarse(0/1)]
// Construct the real scene without a canvas. Count unique GPU storage, not
// compressed downloads, CPU copies, compositor surfaces or driver alignment.
import { build } from 'esbuild'
import { readFileSync as read } from 'node:fs'
import { createRequire } from 'node:module'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
const require = createRequire(import.meta.url)
const source = (p) => read(p, 'utf8')
function size(b) {
  if (b.toString('ascii', 8, 12) !== 'WEBP') throw Error('Expected WebP')
  switch (b.toString('ascii', 12, 16)) {
    case 'VP8X':
      return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    case 'VP8L':
      return [1 + (b.readUInt32LE(21) & 16383), 1 + ((b.readUInt32LE(21) >> 14) & 16383)]
    case 'VP8 ':
      return [b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383]
    default:
      throw Error('Unknown WebP')
  }
}
const local = 'https://local.invalid/'
const nativeFetch = globalThis.fetch
globalThis.Image = class {
  height = 1
  set src(url) {
    if (url) queueMicrotask(() => this.onload())
  }
}
globalThis.ImageBitmap = class {}
globalThis.self = globalThis
globalThis.ProgressEvent = class extends Event {}
globalThis.fetch = async (req) => {
  const url = String(req.url ?? req)
  if (url.startsWith('blob:')) return nativeFetch(url)
  if (!url.startsWith(local)) throw Error(url)
  return new Response(read('public/' + url.slice(local.length)))
}
globalThis.createImageBitmap = async (blob) => {
  const [width, height] = size(Buffer.from(await blob.arrayBuffer()))
  return { width, height }
}
const labels = new WeakMap(),
  materials = new WeakMap()
const targetNames = {
  'surface/grade': ['HDR', 'glow 1', 'glow 2', 'glow 3', 'glow 4', 'glow 5'],
  'surface/waves': ['FFT A', 'FFT B', 'band 1', 'band 2', 'band 3'],
  'surface/clouds': ['puffs', 'wisps', 'weather', 'shade', 'film A', 'film B', 'film C'],
  'surface/atmosphere': ['transmission', 'multiple scatter', 'view'],
  'ocean/lens': ['frame', 'light'],
  'deep/water': ['nets', 'haze'],
  'deep/shadow': ['sun', 'top', 'heights'],
  'surface/surface': ['reflection'],
  'ocean/gentle': ['stage'],
}
class Model extends GLTFLoader {
  async loadAsync(url) {
    const result = await super.loadAsync(url)
    result.scene.traverse((o) => {
      if (o.geometry) {
        labels.set(o.geometry, url.slice(local.length) + ' ' + o.name)
        for (const t of [o.material.map, o.material.normalMap])
          if (t && !materials.has(t)) materials.set(t, url.slice(local.length) + ' ' + o.name)
      }
    })
    return result
  }
}
const modules = {
  three: T,
  'GLTFLoader.js': { GLTFLoader: Model },
  'meshopt_decoder.module.js': { MeshoptDecoder },
  'SkeletonUtils.js': { clone },
}
const { outputFiles } = await build({
  stdin: {
    contents: `
    export {surface} from './src/surface/surface'
    export {sailboat} from './src/surface/sailboat'
    export {paperVessel} from './src/paper/boat'
    export {water} from './src/deep/water'
    export {world} from './src/ocean/world'
    export {wakeField} from './src/ocean/wake'
    export {lens} from './src/ocean/lens'
  `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: ['three'],
  define: { 'import.meta.env.BASE_URL': JSON.stringify(local) },
  plugins: [
    {
      name: 'inventory',
      setup(b) {
        b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
          const file = path.split('/src/').pop().replace('.ts', '')
          const contents = source(path).replace(
            /new (THREE|T)\.(WebGL3DRenderTarget|WebGLRenderTarget|DataTexture|Mesh|Points|LineSegments|InstancedMesh)\(/g,
            (_, lib, type) => `new (watch('${file}',${lib}.${type}))(`,
          )
          return { contents, loader: 'ts' }
        })
        b.onLoad({ filter: /\.(frag|vert)$/ }, ({ path }) => ({
          contents: source(path),
          loader: 'text',
        }))
      },
    },
  ],
})
const scene = new Function(
  'module',
  'require',
  'watch',
  outputFiles[0].text + ';return module.exports',
)
// The renderer is created on an unsized canvas. The stars choose their
// image before the first call to size(), even on a large desktop.
const initialWidth = 300
function pixels(w, h, mips) {
  let n = w * h
  while (mips && (w > 1 || h > 1)) {
    w = Math.max(1, w >> 1)
    h = Math.max(1, h >> 1)
    n += w * h
  }
  return n
}
async function budget(innerWidth, innerHeight, devicePixelRatio, coarse) {
  const modest = !!coarse || Math.min(innerWidth, innerHeight) < 560
  // Match ocean.size() before the adaptive quality controller steps down.
  const cap = modest ? 1300000 : 3400000
  const scale =
    (modest ? 0.85 : 1) *
    Math.min(devicePixelRatio, modest ? 1.75 : 2, Math.sqrt(cap / (innerWidth * innerHeight)))
  const w = Math.floor(innerWidth * scale),
    h = Math.floor(innerHeight * scale)
  const objects = [],
    rows = [],
    indices = {}
  const add = (name, amount, details = '') => rows.push({ name, amount, details })
  function watch(file, base) {
    return class extends base {
      constructor(...args) {
        super(...args)
        objects.push([file, this])
      }
    }
  }
  globalThis.matchMedia = () => ({ matches: !!coarse })
  globalThis.innerWidth = innerWidth
  globalThis.innerHeight = innerHeight
  const app = scene({}, (id) => modules[id.split('/').pop()] ?? require(id), watch)
  const renderer = {
    capabilities: { maxTextureSize: 16384 },
    getDrawingBufferSize: (v) => v.set(initialWidth, 150),
    properties: { get: () => ({}) },
    getRenderTarget: () => null,
    setRenderTarget() {},
    initTexture() {},
    render() {},
    async compileAsync(root) {
      root.traverse((o) => {
        const name = labels.get(o.geometry)
        if (name?.startsWith('life/')) objects.push([name, o])
      })
    },
  }
  const time = { value: 12 },
    depth = { value: 0 },
    pause = async () => {}
  const above = app.surface(renderer, time, modest, pause)
  above.size(w, h)
  app.sailboat(above.world)
  app.paperVessel(above.world)
  const wake = app.wakeField()
  wake.resize(w / h)
  const deep = app.water(
    time,
    depth,
    above.weather.uniforms,
    above.weather.light,
    above.field,
    modest,
  )
  const marine = app.world(
    time,
    Array.from({ length: 5 }, () => new T.Vector3()),
    above.world.light.night,
    deep,
  )
  app.lens(wake, depth, above.world.light.night, deep.line).begin(renderer, new T.Vector2(w, h), 0)
  await Promise.all([above.ready, above.weather.stars, marine.prepare(renderer, pause)])
  await above.solid()
  deep.beams(renderer, w, h)
  const ratio = modest ? 0.4 : 0.5
  objects.push([
    'ocean/peek',
    new T.WebGLRenderTarget(Math.ceil(w * ratio), Math.ceil(h * ratio), {
      type: T.HalfFloatType,
      stencilBuffer: true,
    }),
  ])
  add('Canvas', w * h * 8, w + 'x' + h + ' RGBA8 + depth')
  const buffers = new Set(),
    textures = new Set(),
    groups = new Map(),
    bones = new Set()
  function texture(name, t) {
    if (!t?.isTexture || textures.has(t) || t.isRenderTargetTexture || t.isDepthTexture || !t.image)
      return
    textures.add(t)
    if (materials.has(t)) name = materials.get(t) + ' ' + name.split(' ').pop()
    const { width: x, height: y } = t.image
    const b = t.format === T.RedFormat ? 1 : t.type === T.FloatType ? 16 : 4
    add(
      name,
      pixels(x, y, t.generateMipmaps) * b,
      x +
        'x' +
        y +
        ' ' +
        (b === 1 ? 'R8' : b === 16 ? 'RGBA32F' : 'RGBA8') +
        (t.generateMipmaps ? ' mip' : ''),
    )
  }
  function mesh(file, m) {
    if (!m.geometry) return
    file = labels.get(m.geometry) ?? file
    let bytes = 0
    for (let a of [
      m.geometry.index,
      ...Object.values(m.geometry.attributes),
      m.instanceMatrix,
      m.instanceColor,
    ]) {
      a = a?.data ?? a
      if (!a || buffers.has(a)) continue
      buffers.add(a)
      bytes += a.array.byteLength
    }
    groups.set(file, (groups.get(file) ?? 0) + bytes)
    if (m.skeleton && !bones.has(m.skeleton)) {
      bones.add(m.skeleton)
      const side = Math.max(4, Math.ceil(Math.sqrt(m.skeleton.bones.length * 4) / 4) * 4)
      add(file + ' bones', side * side * 16, side + 'x' + side + ' RGBA32F')
    }
    for (const [key, u] of Object.entries(m.material?.uniforms ?? {}))
      texture(file + ' ' + key, u.value)
  }
  for (const [file, o] of objects) {
    if (o.isRenderTarget) {
      const x = o.width,
        y = o.height,
        z = o.depth,
        t = o.texture,
        b = t.format === T.RedFormat ? 1 : t.type === T.HalfFloatType ? 8 : 4
      const mip =
        t.generateMipmaps || (file === 'surface/clouds' && t.type === T.HalfFloatType && x !== y)
      const d = o.depthBuffer ? 4 : 0,
        count = o.textures.length
      const bytes = pixels(x, y, mip) * b * z * count + x * y * (d + o.samples * (d + b * count))
      const index = indices[file] ?? 0
      indices[file] = index + 1
      add(
        file + ' ' + (targetNames[file]?.[index] ?? ''),
        bytes,
        [
          x + 'x' + y + (z > 1 ? 'x' + z : ''),
          count > 1 ? count + '×' : '',
          b === 8 ? 'RGBA16F' : b === 1 ? 'R8' : 'RGBA8',
          mip ? 'mip' : '',
          d ? (o.stencilBuffer ? 'D24S8' : 'D24') : '',
          o.samples ? o.samples + 'x MSAA' : '',
        ]
          .filter(Boolean)
          .join(' '),
      )
    } else if (o.isTexture) {
      const names = {
        'surface/waves': 'spectrum',
        'ocean/wake': 'slopes',
        'sky/stars': 'mirror',
        'deep/water': 'placeholder',
      }
      texture(file + ' ' + (names[file] ?? ''), o)
    } else mesh(file, o)
  }

  for (const [file, n] of groups) if (n) add(file + ' buffers', n)
  rows.sort((a, b) => b.amount - a.amount)
  const total = rows.reduce((n, v) => n + v.amount, 0)
  console.log('CSS', innerWidth, innerHeight, 'modest', modest, 'drawing buffer', w, h)
  console.log('Resource'.padEnd(50), '     Bytes Format')
  for (const r of rows) console.log(r.name.padEnd(50), String(r.amount).padStart(10), r.details)
  console.log('After warm-up and during dive', total, (total / 2 ** 20).toFixed(2), 'MiB')
  for (const prefix of [
    'reef/corals',
    'life/fish',
    'life/turtle',
    'life/whale',
    'life/manta',
    'surface/clouds',
    'surface/waves',
  ]) {
    const entries = rows.filter((r) => r.name.startsWith(prefix))
    if (!entries.length || !entries.some((r) => r.details))
      throw Error('Missing assets for ' + prefix)
    console.log(
      prefix,
      entries.reduce((n, r) => n + r.amount, 0),
    )
  }
}
const args = process.argv.slice(2).map(Number)
if (
  args.length &&
  (args.length !== 4 ||
    !args.slice(0, 3).every((n) => Number.isFinite(n) && n > 0) ||
    ![0, 1].includes(args[3]))
)
  throw Error('Expected width height DPR coarse(0/1)')
if (args.length) await budget(...args)
else {
  await budget(1920, 1080, 1, 0)
  await budget(390, 844, 3, 1)
}

// The new reef kits are staged on disk. Show their incremental cost separately.
for (const name of ['kit-a', 'kit-b']) {
  const file = read('public/reef/' + name + '.glb')
  const length = file.readUInt32LE(12),
    g = JSON.parse(file.subarray(20, 20 + length))
  const views = new Set()
  let total = 0
  for (const mesh of g.meshes)
    for (const p of mesh.primitives) {
      for (const a of [p.indices, ...Object.values(p.attributes)])
        if (a !== undefined) views.add(g.accessors[a].bufferView)
    }
  for (const i of views) total += g.bufferViews[i].byteLength
  console.log(name, 'decoded vertex/index bytes', total)
  g.images.forEach(({ bufferView }, i) => {
    const view = g.bufferViews[bufferView]
    const [w, h] = size(file.subarray(28 + length + (view.byteOffset ?? 0)))
    const bytes = pixels(w, h, true) * 4
    console.log(name, 'image', i, w, h, 'RGBA8 mip', bytes)
    total += bytes
  })
  console.log(name, 'additional bytes', total, (total / 2 ** 20).toFixed(2), 'MiB')
}
