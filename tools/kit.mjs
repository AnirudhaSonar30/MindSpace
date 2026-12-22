// From scratchpad/gt: node /path/to/tools/kit.mjs [piece|pack]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import v8 from 'node:v8'
const req = createRequire(path.resolve('package.json'))
const sharp = req('sharp'),
  T = req('three'),
  { MeshBVH } = req('three-mesh-bvh')
const { MeshoptSimplifier: S, MeshoptEncoder: E } = req('meshoptimizer')
const { Document, NodeIO } = req('@gltf-transform/core'),
  { ALL_EXTENSIONS, EXTTextureWebP } = req('@gltf-transform/extensions'),
  { meshopt, unpartition } = req('@gltf-transform/functions')
await Promise.all([S.ready, E.ready])
sharp.concurrency(2)
const names = {
  bommie: ['ef94bf', 7.5],
  pinnacle: ['e17048', 4.2],
  elkhorn: ['ce0fdf', 2.4],
  floor: ['562962', 14],
  barrel: ['14302a', 3],
  garden: ['4df335', 5],
  ledge: ['8c4b25', 6],
  pillar: ['9bffdf', 2.6],
  mound: ['779161', 5.5],
}
const dir = '../kit/',
  out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/reef')
fs.mkdirSync(dir, { recursive: true })
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': E })
const clamp = (x) => Math.min(1, Math.max(0, x))
function geometry(P, J, U) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(P, 3))
  g.setIndex(new T.BufferAttribute(J, 1))
  if (U) g.setAttribute('uv', new T.BufferAttribute(U, 2))
  g.computeVertexNormals()
  g.computeBoundingBox()
  return g
}
async function make(name) {
  const [prefix, size] = names[name],
    w = ['bommie', 'pinnacle', 'elkhorn', 'ledge', 'floor'].includes(name) ? 2048 : 1024
  const base = '../obj/glb/',
    root = (await io.read(base + fs.readdirSync(base).find((f) => f.startsWith(prefix)))).getRoot()
  const images = [],
    parts = []
  let count = 0,
    total = 0
  for (const node of root.listNodes())
    for (const p of node.getMesh()?.listPrimitives() || []) {
      const tex = p.getMaterial().getBaseColorTexture()
      if (!images.includes(tex)) images.push(tex)
      const pos = p.getAttribute('POSITION'),
        uv = p.getAttribute('TEXCOORD_0'),
        idx = p.getIndices().getArray()
      parts.push({
        pos,
        uv,
        idx,
        mat: images.indexOf(tex),
        matrix: new T.Matrix4().fromArray(node.getWorldMatrix()),
      })
      count += pos.getCount()
      total += idx.length
    }
  const P = new Float32Array(count * 3),
    U = new Float32Array(count * 2),
    J = new Uint32Array(total),
    M = new Uint8Array(count)
  let off = 0,
    k = 0
  for (const { pos, uv, idx, mat, matrix } of parts) {
    const v = new T.Vector3(),
      a = []
    for (let i = 0; i < pos.getCount(); i++) {
      v.fromArray(pos.getElement(i, a))
        .applyMatrix4(matrix)
        .toArray(P, (off + i) * 3)
      uv.getElement(i, a)
      U[2 * (off + i)] = a[0]
      U[2 * (off + i) + 1] = a[1]
      M[off + i] = mat
    }
    for (const i of idx) J[k++] = off + i
    off += pos.getCount()
  }
  const full = geometry(P, J, U),
    box = full.boundingBox,
    d = box.getSize(new T.Vector3()),
    c = box.getCenter(new T.Vector3())
  console.log(name, total / 3, d.toArray())
  const y = new Float32Array(count)
  for (let i = 0; i < count; i++) y[i] = P[i * 3 + 1]
  y.sort()
  const ground = y[Math.floor(count * 0.065)]
  const scale = size / (name === 'pinnacle' ? box.max.y - ground : Math.max(d.x, d.z, d.y))
  for (let i = 0; i < count; i++) {
    const x = ((P[i * 3] - c.x) / d.x) * 2,
      z = ((P[i * 3 + 2] - c.z) / d.z) * 2
    const rim = clamp((Math.hypot(x, z) - 0.79) * 3)
    P[3 * i] = x * d.x * 0.5 * scale
    P[3 * i + 2] = z * d.z * 0.5 * scale
    P[3 * i + 1] = (P[3 * i + 1] - ground) * scale - size * 0.055 * rim * rim
  }
  const map = S.generatePositionRemap(P, 3)
  let I = J.map((i) => map[i])
  I = S.simplifyPrune(I, P, 3, 0.016)
  const target = name === 'bommie' ? 60000 : 34000
  I = S.simplify(I, P, 3, target * 3, 1, ['Prune', 'Permissive'])[0]
  const [remap, n] = S.compactMesh(I),
    V = new Float32Array(n * 3)
  for (let i = 0; i < count; i++)
    if (remap[i] < n) V.set(P.subarray(i * 3, i * 3 + 3), remap[i] * 3)
  const { Api } = await import(path.resolve('node_modules/xatlasjs/dist/node/api.mjs'))
  const X = Api(req('xatlasjs/dist/node/xatlas.js'))
  const atlas = await new Promise((resolve) => {
    const x = new X(
      () => resolve(x),
      () => path.resolve('node_modules/xatlasjs/dist/node/xatlas.wasm'),
    )
  })
  atlas.createAtlas()
  atlas.addMesh(new Uint16Array(I), V)
  const mesh = atlas.generateAtlas({ maxIterations: 1 }, { resolution: w, padding: 6 }).meshes[0]
  atlas.destroyAtlas()
  console.log('atlas', mesh.vertexCount, mesh.index.length / 3, mesh.vertex.coords.slice(0, 6))
  if (mesh.vertexCount > 65535) throw Error('index overflow')
  const A = mesh.vertex.vertices,
    B = mesh.vertex.coords,
    C = new Uint32Array(mesh.index)
  const levels = [
    C,
    ...[8000, 1600].map((t) => S.simplify(C, A, 3, t * 3, 1, ['Permissive', 'Prune'])[0]),
  ]
  const maps = []
  for (const tex of images)
    maps.push(
      await sharp(tex.getImage())
        .removeAlpha()
        .toColourspace('srgb')
        .raw()
        .toBuffer({ resolveWithObject: true }),
    )
  const g = geometry(A, C, B),
    tree = new MeshBVH(full)
  const result = bake(w, g, tree, maps, M, size)
  fs.writeFileSync(dir + name + '.bin', v8.serialize({ A, B, levels, w, ...result }))
  console.log(
    'done',
    name,
    levels.map((l) => l.length / 3),
  )
}
const main=path.resolve(process.argv[1])===fileURLToPath(import.meta.url)
if(main && workerData) await make(workerData)
else if(main && process.argv[2] !== 'pack')
  for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(names)) {
    await new Promise((ok, fail) =>
      new Worker(new URL(import.meta.url), { workerData: name })
        .on('error', fail)
        .on('exit', (n) => (n ? fail(Error(String(n))) : ok())),
    )
  }
function raster(uv, J, w, visit) {
  for (let j = 0; j < J.length; j += 3) {
    const a = J[j] * 2,
      b = J[j + 1] * 2,
      c = J[j + 2] * 2
    const x = uv[a] * w,
      y = uv[a + 1] * w,
      u = uv[b] * w - x,
      v = uv[b + 1] * w - y,
      r = uv[c] * w - x,
      s = uv[c + 1] * w - y,
      D = u * s - v * r
    if (Math.abs(D) < 1e-7) continue
    const right = Math.min(w, x + Math.max(0, u, r)),
      bottom = Math.min(w, y + Math.max(0, v, s))
    for (let py = Math.max(0, Math.floor(y + Math.min(0, v, s))); py < bottom; py++)
      for (let px = Math.max(0, Math.floor(x + Math.min(0, u, r))); px < right; px++) {
        const m = ((px + 0.5 - x) * s - (py + 0.5 - y) * r) / D,
          n = ((py + 0.5 - y) * u - (px + 0.5 - x) * v) / D
        if (m >= 0 && n >= 0 && m + n <= 1) visit(py * w + px, a / 2, b / 2, c / 2, 1 - m - n, m, n)
      }
  }
}
function bake(w, g, tree, maps, M, size) {
  const C = Buffer.alloc(w * w * 3),
    N = Buffer.alloc(w * w * 4),
    queue = new Int32Array(w * w)
  const { position: P, normal: F, uv } = g.attributes
  const p = new T.Vector3(),
    n = new T.Vector3(),
    ray = new T.Ray()
  let tail = 0
  function interpolate(out, A, a, b, c, l, m, r) {
    for (let k = 0; k < 3; k++)
      out.setComponent(k, A[3 * a + k] * l + A[3 * b + k] * m + A[3 * c + k] * r)
  }
  raster(uv.array, g.index.array, w, (i, a, b, c, l, m, r) => {
    interpolate(p, P.array, a, b, c, l, m, r)
    interpolate(n, F.array, a, b, c, l, m, r)
    n.normalize()
    ray.origin.copy(p).addScaledVector(n, size * 0.003)
    ray.direction.copy(n).negate()
    let hit = tree.raycastFirst(ray, T.DoubleSide, 0, size * 0.012)
    if (!hit) {
      ray.origin.copy(p).addScaledVector(n, -size * 0.003)
      ray.direction.copy(n)
      hit = tree.raycastFirst(ray, T.DoubleSide, 0, size * 0.012)
    }
    if (!hit?.uv) return
    const {
      data,
      info: { width, height },
    } = maps[M[hit.face.a]]
    const j =
      3 *
      (Math.floor(clamp(hit.uv.x) * (width - 1)) +
        width * Math.floor(clamp(hit.uv.y) * (height - 1)))
    if (hit.normal) {
      if (n.dot(hit.normal) < 0) hit.normal.negate()
      n.copy(hit.normal).normalize()
    }
    if (!N[i * 4 + 3]) queue[tail++] = i
    for (let k = 0; k < 3; k++) {
      C[3 * i + k] = data[j + k]
      N[4 * i + k] = Math.round(127.5 * (1 + n.getComponent(k)))
    }
    ray.origin.copy(hit.point).addScaledVector(n, 0.0008 * size)
    ray.direction.set(0.21, 1, -0.17).normalize()
    const open = !tree.raycastFirst(ray, T.DoubleSide, 0, size * 0.25)
    N[i * 4 + 3] = open ? 255 : 96
  })
  console.log('coverage', tail / w / w)
  if (!tail) throw Error('no samples')
  for (let h = 0; h < tail; h++) {
    const i = queue[h]
    for (const j of [i - 1, i + 1, i - w, i + w])
      if (j >= 0 && j < w * w && !N[4 * j + 3]) {
        C.copyWithin(3 * j, 3 * i, 3 * i + 3)
        N.copyWithin(4 * j, 4 * i, 4 * i + 4)
        queue[tail++] = j
      }
  }
  return { C, N }
}

// Use the less saturated bright samples for white balance. Separate
// low-frequency exposure from local colour before encoding sRGB.
// Work on the cached scan, before WebP compression. Keep the same cuts on
// all three levels, and start the skirt inside the cut to hide boundary edges.
function apron(name, A, levels) {
  const box = geometry(A, levels[0]).boundingBox,
    d = box.getSize(new T.Vector3())
  const radius = (i) => Math.hypot((2 * A[3 * i]) / d.x, (2 * A[3 * i + 2]) / d.z)
  const lift = { bommie: 0.22, pinnacle: 0.24, elkhorn: 0, floor: 0.39, barrel: 0.14 }[name] ?? 0.05
  const bounds = new T.Box3(),
    v = new T.Vector3()
  for (let i = 0; i < A.length / 3; i++) {
    const r = radius(i)
    const y = A[i * 3 + 1] - lift
    const start =
      name === 'bommie' ? 0.645 : name === 'pinnacle' ? 0.68 : name === 'barrel' ? 0.68 : 0.81
    const distance = Math.max(0, r - start) * Math.min(d.x, d.z) * 0.5
    // Only thin the low apron. Preserve overhangs on the elevated colony.
    const drop = Math.min(name === 'barrel' ? 0.21 : 0.56, distance * distance * 2.6)
    A[3 * i + 1] =
      y - (name === 'elkhorn' || name === 'floor' ? 0 : drop * (1 - clamp((y - 0.22) / 0.94)))
  }
  const keep = (i) =>
    name === 'elkhorn' ||
    name === 'floor' ||
    (A[3 * i + 1] > -0.25 && !(name === 'bommie' && radius(i) > 1.03))
  for (const J of levels) {
    let k = 0
    for (let i = 0; i < J.length; i += 3)
      if (keep(J[i]) && keep(J[i + 1]) && keep(J[i + 2])) {
        J[k++] = J[i]
        J[k++] = J[i + 1]
        J[k++] = J[i + 2]
      }
    levels[levels.indexOf(J)] = J.slice(0, k)
  }
  // Reconnect coincident UV seams before classifying islands left by a cut.
  const parent = S.generatePositionRemap(A, 3)
  function component(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const J = levels[0]
  for (let i = 0; i < J.length; i += 3) {
    const root = component(J[i])
    parent[component(J[i + 1])] = root
    parent[component(J[i + 2])] = root
  }
  const counts = new Map()
  for (const i of J) {
    const id = component(i)
    counts.set(id, (counts.get(id) || 0) + 1)
  }
  const largest = Math.max(...counts.values())
  for (let level = 0; level < 3; level++) {
    const src = levels[level]
    let k = 0
    for (let i = 0; i < src.length; i += 3) {
      if ((counts.get(component(src[i])) || 0) < largest * 0.024) continue
      src[k++] = src[i]
      src[k++] = src[i + 1]
      src[k++] = src[i + 2]
    }
    levels[level] = src.slice(0, k)
  }
  // Use the footprint of the irregular floor instead of a circular mask.
  if (name === 'floor') {
    const W = 512,
      mask = new Uint8Array(W * W),
      xz = new Float32Array((A.length / 3) * 2)
    for (let i = 0; i < A.length / 3; i++) {
      xz[i * 2] = 0.5 + A[i * 3] / 16
      xz[i * 2 + 1] = 0.5 + A[i * 3 + 2] / 16
    }
    raster(xz, J, W, (i) => {
      mask[i] = 1
    })
    const outside = new Uint8Array(W * W),
      queue = new Int32Array(W * W)
    let end = 1
    outside[0] = 1
    for (let a = 0; a < end; a++) {
      const i = queue[a]
      for (const j of [i + 1, i - 1, i + W, i - W])
        if (j >= 0 && j < W * W && !outside[j] && !mask[j]) {
          queue[end++] = j
          outside[j] = 1
        }
    }
    for (let i = 0; i < A.length / 3; i++) {
      const cell = Math.floor(xz[2 * i] * W) + W * Math.floor(xz[2 * i + 1] * W)
      let min = 121
      for (let y = -11; y <= 11; y++)
        for (let x = -11; x <= 11; x++)
          if (outside[cell + x + y * W]) min = Math.min(min, x * x + y * y)
      const t = 1 - Math.sqrt(min) / 11
      const h = A[3 * i + 1]
      A[3 * i + 1] -= t * t * (3 - 2 * t) * Math.max(0, h + 0.15)
    }
  }
  for (const i of levels[0]) bounds.expandByPoint(v.fromArray(A, i * 3))
  const c = bounds.getCenter(new T.Vector3()),
    span = bounds.getSize(v)
  const scale =
    names[name][1] / (name === 'pinnacle' ? bounds.max.y : Math.max(span.x, span.z, span.y))
  for (let i = 0; i < A.length; i += 3) {
    A[i] = (A[i] - c.x) * scale
    A[i + 1] *= scale
    A[i + 2] = (A[i + 2] - c.z) * scale
  }
}
async function grade(name, A, B, J, C, N, w) {
  // Black padding in the barrel photograph is outside the photographed area.
  if (name === 'barrel') {
    for (let i = 0; i < C.length; i += 3)
      if (C[i] + C[i + 1] + C[i + 2] < 28) {
        C[i] = 67
        C[i + 1] = 69
        C[i + 2] = 65
      }
  }
  const raw = { width: w, height: w, channels: 3 }
  const top = geometry(A, J).boundingBox.max.y
  const samples = []
  raster(B, J, w, (i, a, b, c, l, m, r) => {
    if (N[4 * i + 1] < 196 || l * A[a * 3 + 1] + m * A[b * 3 + 1] + r * A[c * 3 + 1] > top * 0.32)
      return
    const R = C[3 * i],
      G = C[3 * i + 1],
      D = C[3 * i + 2],
      L = (R + G + D) / 3
    if (L > 18 && Math.max(R, G, D) - Math.min(R, G, D) < 0.85 * L) samples.push(i * 3)
  })
  const hist = new Uint32Array(256)
  for (const i of samples) hist[Math.floor((C[i] + C[i + 1] + C[i + 2]) / 3)]++
  let limit = 255,
    total = 0
  while (limit > 0 && total < samples.length * 0.18) total += hist[limit--]
  const white = [0, 0, 0]
  let weight = 0
  for (const i of samples) {
    if ((C[i] + C[i + 1] + C[i + 2]) / 3 < limit + 1) continue
    for (let j = 0; j < 3; j++) white[j] += C[i + j]
    weight++
  }
  if (!weight) throw Error('no reference ' + name)
  const ref = white.map((v) => v / weight)
  const gain = ref.map((v, j) => [190, 180, 160][j] / v)
  console.log(
    name,
    'ref',
    ref.map(Math.round),
    'gain',
    gain.map((x) => x.toFixed(2)),
  )
  const avg = (ref[0] + ref[1] + ref[2]) / 3
  const blur = await sharp(C, { raw })
    .blur(w / 38)
    .raw()
    .toBuffer()
  const tone = new Uint8Array(w * w)
  for (let i = 0; i < C.length; i += 3) {
    const base = (blur[i] + blur[i + 1] + blur[i + 2]) / 3
    const exposure =
      Math.min(1.28, (avg / Math.max(0.36 * avg, base)) ** 0.26) * (name === 'elkhorn' ? 0.78 : 1)
    const R = C[i],
      G = C[i + 1],
      D = C[i + 2]
    const orange = name === 'bommie' ? clamp((R - D - 15) / 65) : 0
    const cast = clamp(Math.max((D - R * 1.08) / 55, (G - R * 1.15) / 70))
    const blue = name === 'elkhorn' ? clamp((D - Math.max(R, G) * 1.08) / 24) : 0
    const grey = (R * gain[0] + G * gain[1] + D * gain[2]) / 3
    for (let j = 0; j < 3; j++) {
      const neutral = grey * [1.06, 1, 0.91][j]
      const corrected = C[i + j] * gain[j]
      const mix = Math.max(blue, cast * 0.87)
      const val =
        exposure * ((1 - orange) * ((1 - mix) * corrected + mix * neutral) + orange * C[i + j])
      C[i + j] = Math.max(4, val < 180 ? val : 180 + 39 * Math.tanh((val - 180) / 39))
    }
    tone[i / 3] = N[(i / 3) * 4 + 3]
  }
  const sky = await sharp(tone, { raw: { ...raw, channels: 1 } })
    .resize(w / 8)
    .greyscale()
    .raw()
    .toBuffer()
  for (let i = 0; i < w * w; i++)
    N[4 * i + 3] =
      Math.round(sky[(Math.floor(i / (8 * w)) * w) / 8 + Math.floor((i % w) / 8)] / 32) * 30
}
async function view(name, A, B, J, C, N, w, rotation = 0.58) {
  const W = 900,
    depth = new Float32Array(W * W).fill(-Infinity),
    img = Buffer.alloc(W * W * 3)
  for (let i = 0; i < W * W; i++) img.set([21, 48, 66], 3 * i)
  const uv = new Float32Array(B.length),
    z = new Float32Array(B.length / 2)
  const g = geometry(A, J, B),
    c = g.boundingBox.getCenter(new T.Vector3())
  const p = new T.Vector3()
  let extent = 0
  for (let i = 0; i < z.length; i++) {
    p.fromArray(A, i * 3)
      .sub(c)
      .applyEuler(new T.Euler(0.48, rotation, 0))
    uv[2 * i] = p.x
    uv[2 * i + 1] = -p.y
    z[i] = p.z
    extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y))
  }
  for (let i = 0; i < uv.length; i++) uv[i] = 0.5 + (uv[i] * 0.46) / extent
  raster(uv, J, W, (i, a, b, c, l, m, r) => {
    const distance = l * z[a] + m * z[b] + r * z[c]
    if (distance < depth[i]) return
    depth[i] = distance
    const coord = (k) =>
      Math.min(w - 1, Math.floor(w * (l * B[a * 2 + k] + m * B[b * 2 + k] + r * B[c * 2 + k])))
    const j = coord(0) + w * coord(1)
    p.fromArray(N, 4 * j)
      .addScalar(-127.5)
      .normalize()
    const sun = Math.max(0, -p.x * 0.44 + p.y * 0.78 + p.z * 0.44)
    const light = Math.sqrt(0.24 + (0.27 * N[4 * j + 3]) / 255 + sun * 0.92)
    for (let k = 0; k < 3; k++) img[i * 3 + k] = Math.min(255, C[j * 3 + k] * light)
  })
  const side = await sharp(img, { raw: { width: W, height: W, channels: 3 } })
    .png()
    .toBuffer()
  if (rotation !== 0.58) return side
  const other = await view(name, A, B, J, C, N, w, 0.58 + Math.PI)
  const id = {
    floor: 0,
    pinnacle: 1,
    bommie: 2,
    ledge: 3,
    barrel: 4,
    elkhorn: 7,
    pillar: 8,
    garden: 9,
    mound: 19,
  }[name]
  const source = await sharp('../obj/reefs.jpg')
    .extract({ left: (id % 3) * 800, top: Math.floor(id / 3) * 339, width: 797, height: 330 })
    .resize(900)
    .png()
    .toBuffer()
  await sharp({ create: { width: 1800, height: 1274, channels: 3, background: '#153042' } })
    .composite([
      { input: side, left: 0, top: 374 },
      { input: other, left: 900, top: 374 },
      { input: source, left: 450, top: 0 },
    ])
    .png()
    .toFile(dir + name + '-check.png')
}
async function pack(keys, tag, q) {
  const doc = new Document(),
    buf = doc.createBuffer(),
    scene = doc.createScene()
  doc.createExtension(EXTTextureWebP).setRequired(true)
  for (const name of keys) {
    if (!fs.existsSync(dir + name + '.bin')) throw Error('Missing cache for ' + name)
    let { A, B, levels, C, N, w } = v8.deserialize(fs.readFileSync(dir + name + '.bin'))
    apron(name, A, levels)
    // Rebuild lower levels from the trimmed surface, avoiding holes where
    // a coarse triangle previously straddled an excised island.
    for (const [level, goal] of [
      [1, 8000],
      [2, 1600],
    ]) {
      levels[level] = S.simplifyWithAttributes(
        levels[0],
        A,
        3,
        B,
        2,
        [0.025, 0.025],
        null,
        goal * 3,
        1,
        ['Permissive', 'Prune'],
      )[0]
    }
    const used = new Map()
    for (const J of levels)
      for (let i = 0; i < J.length; i++) {
        if (!used.has(J[i])) used.set(J[i], used.size)
        J[i] = used.get(J[i])
      }
    const compact = (src, stride) => {
      const dst = new Float32Array(used.size * stride)
      for (const [old, id] of used)
        dst.set(src.subarray(old * stride, (old + 1) * stride), id * stride)
      return dst
    }
    A = compact(A, 3)
    B = compact(B, 2)
    await grade(name, A, B, levels[0], C, N, w)
    ;({A,B}=protect(name,A,B,levels,C,N,w))
    const mat = doc
      .createMaterial(name)
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
      .setDoubleSided(true)
    const texture = async (data, channels, quality) => {
      const image = await sharp(data, { raw: { width: w, height: w, channels } })
        .webp({ quality, effort: 4 })
        .toBuffer()
      return doc.createTexture().setImage(image).setMimeType('image/webp')
    }
    const col = await texture(C, 3, q),
      normal = await texture(N, 4, q + 4)
    mat.setBaseColorTexture(col).setNormalTexture(normal)
    const put = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buf)
    const pos = put('VEC3', A),
      uv = put('VEC2', B)
    for (const [i, J] of levels.entries()) {
      const id = name + ['', '-mid', '-far'][i]
      const prim = doc
        .createPrimitive()
        .setMaterial(mat)
        .setAttribute('POSITION', pos)
        .setAttribute('TEXCOORD_0', uv)
        .setIndices(put('SCALAR', A.length/3>65535?J:new Uint16Array(J)))
      scene.addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)))
    }
    console.log(
      name,
      geometry(A, levels[0], B)
        .boundingBox.getSize(new T.Vector3())
        .toArray()
        .map((n) => n.toFixed(2)),
      levels.map((j) => j.length / 3),
      col.getImage().length,
      normal.getImage().length,
    )
    await view(
      name,
      A,
      B,
      levels[0],
      await sharp(col.getImage()).raw().toBuffer(),
      await sharp(normal.getImage()).ensureAlpha().raw().toBuffer(),
      w,
    )
  }
  if (!scene.listChildren().length) return
  await doc.transform(unpartition(), meshopt({ encoder: E, level: 'medium' }))
  const file = (tag.length === 1 ? out + '/kit-' : dir) + tag + '.glb'
  await io.write(file, doc)
  console.log(file, fs.statSync(file).size)
}
if (main && !workerData && (!process.argv[2] || process.argv[2] === 'pack')) {
  const q = Number(process.argv[3] || 10)
  if (process.argv[4] === 'sizes') {
    for (const name of Object.keys(names)) await pack([name], name, q)
  } else await pack(Object.keys(names).slice(0, 4), 'a', q)
  if (process.argv[4] !== 'sizes') await pack(Object.keys(names).slice(4), 'b', q)
}

// Conservative triangle/texel overlap: intersect the triangle with each
// horizontal pixel strip, then cover the entire projected interval.
function footprint(B,J,j,w,mask,write){
 const a=2*J[j],b=2*J[j+1],c=2*J[j+2]
 const X=[B[a]*w,B[b]*w,B[c]*w],Y=[B[a+1]*w,B[b+1]*w,B[c+1]*w]
 const end=Math.min(w-1,Math.floor(Math.max(...Y)))
 for(let y=Math.max(0,Math.floor(Math.min(...Y)));y<=end;y++){
 let lo=w,hi=-1
 for(let k=0;k<3;k++){
 const m=(k+1)%3
 if(Y[k]>=y&&Y[k]<=y+1){lo=Math.min(lo,X[k]);hi=Math.max(hi,X[k])}
 for(let v=y;v<=y+1;v++)if((Y[k]-v)*(Y[m]-v)<0){
 const x=X[k]+(X[m]-X[k])*(v-Y[k])/(Y[m]-Y[k])
 lo=Math.min(lo,x);hi=Math.max(hi,x)
 }
 }
 const right=Math.min(w-1,Math.floor(hi))
 for(let x=Math.max(0,Math.floor(lo));x<=right;x++){
 if(write)mask[y*w+x]=1
 else if(!mask[y*w+x])return false
 }
 }
 return true
}

// Squared Euclidean distance transform. For each row, take the lower
// envelope of the parabolas from the vertically closest covered samples.
function extend(mask,C,N,w){
 const sites=new Int32Array(w*w).fill(-1),xs=new Int32Array(w),cuts=new Float64Array(w+1),cost=new Float64Array(w)
 for(let x=0;x<w;x++){
 let last=-1
 for(let i=x;i<w*w;i+=w){if(mask[i])last=i;sites[i]=last}
 last=-1
 for(let i=x+w*(w-1);i>=0;i-=w){
 if(mask[i])last=i
 if(last>=0&&(sites[i]<0||last-i<i-sites[i]))sites[i]=last
 }
 }
 for(let row=0;row<w*w;row+=w){
 let k=-1
 for(let x=0;x<w;x++){
 const s=sites[row+x]
 if(s<0)continue
 cost[x]=x*x+((s-row-x)/w)**2
 let edge=-Infinity
 while(k>=0){
 edge=(cost[x]-cost[xs[k]])/(2*(x-xs[k]))
 if(edge>cuts[k])break
 k--
 }
 xs[++k]=x;cuts[k]=k?edge:-Infinity
 }
 cuts[k+1]=Infinity
 k=0
 for(let x=0;x<w;x++){
 while(cuts[k+1]<x)k++
 const i=row+x,j=sites[row+xs[k]]
 if(!mask[i]){C.copyWithin(i*3,j*3,j*3+3);N.copyWithin(i*4,j*4,j*4+4)}
 }
 }
}
export function protect(name,A,B,levels,C,N,w){
 // Match the encoder's UV grid before inspecting chart boundaries.
 for(let i=0;i<B.length;i++)B[i]=Math.round(B[i]*4095)/4095
 const mask=new Uint8Array(w*w),near=levels[0],adj=new Map()
 const parent=Uint32Array.from({length:A.length/3},(_,i)=>i)
 function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
 for(let j=0;j<near.length;j+=3){
 footprint(B,near,j,w,mask,true)
 for(let k=0;k<3;k++){
 const i=near[j+k]
 parent[root(i)]=root(near[j])
 if(!adj.has(i))adj.set(i,[])
 adj.get(i).push(j)
 }
 }
 extend(mask,C,N,w)
 const positions=[],coords=[]
 for(const J of levels.slice(1)){
 let out=0,fixed=0
 for(let j=0;j<J.length;j+=3){
 const inside=footprint(B,J,j,w,mask,false)
 if(!inside)out++
 if(inside&&root(J[j])===root(J[j+1])&&root(J[j])===root(J[j+2]))continue
 // Reuse a nearby real triangle on a single chart, splitting UVs only
 // where the collapse crossed a seam. Geometry stays exactly in place.
 let best=Infinity,face=-1,shift=0
 for(let k=0;k<3;k++)for(const f of adj.get(J[j+k])||[])for(let s=0;s<3;s++){
 let d=0
 for(let h=0;h<3;h++)for(let t=0;t<3;t++)d+=(A[3*J[j+h]+t]-A[3*near[f+(h+s)%3]+t])**2
 if(d<best){best=d;face=f;shift=s}
 }
 if(face<0)throw Error(name+' missing chart')
 for(let h=0;h<3;h++){
 const i=J[j+h],u=near[face+(h+shift)%3]
 if(i===u)continue
 J[j+h]=(A.length+positions.length)/3
 positions.push(A[3*i],A[3*i+1],A[3*i+2]);coords.push(B[2*u],B[2*u+1])
 }
 fixed++
 }
 console.log(name,J.length/3,'outside',out,'recharted',fixed)
 }
 const join=(a,b)=>{const x=new Float32Array(a.length+b.length);x.set(a);x.set(b,a.length);return x}
 A=join(A,positions);B=join(B,coords)
 for(const J of levels.slice(1))for(let j=0;j<J.length;j+=3)if(!footprint(B,J,j,w,mask,false))throw Error(name+' invalid repair')
 return {A,B}
}

// Check the delivered buffers, including meshopt quantisation and WebP.
export async function proof(){
 const decoder=req('meshoptimizer').MeshoptDecoder
 await decoder.ready
 io.registerDependencies({'meshopt.decoder':decoder})
 for(const tag of ['a','b','c']){
 const root=(await io.read(out+'/kit-'+tag+'.glb')).getRoot()
 for(const material of root.listMaterials()){
 const name=material.getName(),w=material.getBaseColorTexture().getSize()[0]
 const mask=new Uint8Array(w*w),counts=[],panels=[]
 const draw=['wall','garden','mound'].includes(name)
 let maps
 for(const suffix of ['','-mid','-far']){
 const node=root.listNodes().find(n=>n.getName()===name+suffix)
 if(!node)continue
 const prim=node.getMesh().listPrimitives()[0],J=prim.getIndices().getArray()
 const attr=prim.getAttribute('TEXCOORD_0'),B=new Float32Array(attr.getCount()*2)
 for(let i=0;i<attr.getCount();i++)B.set(attr.getElement(i,[]),2*i)
 let count=0
 for(let i=0;i<J.length;i+=3)if(!footprint(B,J,i,w,mask,!suffix))count++
 counts.push(count)
 if(!draw)continue
 if(!maps){
 maps=[]
 for(const t of [material.getBaseColorTexture(),material.getNormalTexture()]){
 const chain=[await sharp(t.getImage()).ensureAlpha().raw().toBuffer()]
 for(let size=w;size>w/16;size/=2){
 const prev=chain.at(-1),next=Buffer.alloc(size*size)
 for(let y=0;y<size;y+=2)for(let x=0;x<size;x+=2)for(let k=0;k<4;k++){
 const j=(y*size+x)*4+k
 next[y*size+2*x+k]=Math.round((prev[j]+prev[j+4]+prev[j+size*4]+prev[j+size*4+4])/4)
 }
 chain.push(next)
 }
 maps.push(chain)
 }
 }
 const W=640,uv=new Float32Array(B.length),z=new Float32Array(B.length/2),a=prim.getAttribute('POSITION'),v=new T.Vector3(),mat=new T.Matrix4().fromArray(node.getWorldMatrix())
 let extent=0
 const centre=new T.Box3()
 for(let i=0;i<a.getCount();i++)centre.expandByPoint(v.fromArray(a.getElement(i,[])).applyMatrix4(mat))
 const c=centre.getCenter(new T.Vector3()),angle=new T.Euler(name==='wall'?.08:.55,.19,0)
 for(let i=0;i<a.getCount();i++){
 v.fromArray(a.getElement(i,[])).applyMatrix4(mat).sub(c).applyEuler(angle)
 uv[2*i]=v.x;uv[2*i+1]=-v.y;z[i]=v.z;extent=Math.max(extent,Math.abs(v.x),Math.abs(v.y))
 }
 for(let i=0;i<uv.length;i++)uv[i]=.5+.47*uv[i]/extent
 for(const level of [0,2,4]){
 const size=w>>level,depth=new Float32Array(W*W).fill(-Infinity),img=Buffer.alloc(W*W*3)
 for(let i=0;i<W*W;i++)img.set([20,46,66],3*i)
 raster(uv,J,W,(i,a,b,c,l,m,r)=>{
 const d=l*z[a]+m*z[b]+r*z[c]
 if(d<depth[i])return
 depth[i]=d
 const x=clamp(B[2*a]*l+B[2*b]*m+B[2*c]*r)*size-.5,y=clamp(B[2*a+1]*l+B[2*b+1]*m+B[2*c+1]*r)*size-.5
 const X=Math.floor(x),Y=Math.floor(y),fx=x-X,fy=y-Y
 function sample(t,k){
 const data=maps[t][level]
 function at(i,j){return data[4*(Math.max(0,Math.min(size-1,i))+size*Math.max(0,Math.min(size-1,j)))+k]}
 return (at(X,Y)*(1-fx)+at(X+1,Y)*fx)*(1-fy)+(at(X,Y+1)*(1-fx)+at(X+1,Y+1)*fx)*fy
 }
 v.set(sample(1,0),sample(1,1),sample(1,2)).addScalar(-127.5).normalize()
 const light=Math.sqrt(.19+.25*sample(1,3)/255+Math.max(0,-.47*v.x+.73*v.y+.5*v.z))
 for(let k=0;k<3;k++)img[3*i+k]=Math.min(255,light*sample(0,k))
 })
 panels.push({input:img,raw:{width:W,height:W,channels:3},left:level/2*W,top:(counts.length-1)*W})
 }
 }
 console.log(name,counts)
 if(draw)await sharp({create:{width:1920,height:1920,channels:3,background:'#123'}}).composite(panels).png().toFile(dir+name+'-mips.png')
 }
 }
}
