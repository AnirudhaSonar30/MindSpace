import {protect} from './kit.mjs'
// From scratchpad/gt: node /path/to/tools/arch.mjs wall, then arch, then pack. Requires kit.mjs scan caches.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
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
async function wall() {
  const name = 'wall',
    prefix = 'a209e75'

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
  const ids = S.generatePositionRemap(P, 3)
  function find(i) {
    while (ids[i] !== i) {
      ids[i] = ids[ids[i]]
      i = ids[i]
    }
    return i
  }
  for (let i = 0; i < J.length; i += 3) {
    let r = find(J[i])
    ids[find(J[i + 1])] = r
    ids[find(J[i + 2])] = r
  }
  let groups = new Map()
  for (let i = 0; i < count; i++) {
    let r = find(i)
    if (!groups.has(r)) groups.set(r, { n: 0, b: new T.Box3(), normal: new T.Vector3() })
    let g = groups.get(r)
    g.n++
    g.b.expandByPoint(new T.Vector3().fromArray(P, i * 3))
  }
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3()
  for (let i = 0; i < J.length; i += 3) {
    v.fromArray(P, J[i] * 3)
    groups.get(find(J[i])).normal.add(
      a
        .fromArray(P, J[i + 1] * 3)
        .sub(v)
        .cross(b.fromArray(P, J[i + 2] * 3).sub(v)),
    )
  }
  const ranked = [...groups.values()].sort((a, b) => b.n - a.n)
  const rot = new T.Quaternion().setFromUnitVectors(ranked[0].normal, new T.Vector3(0, 0, 1))
  const axis = new T.Vector3(0.75, -0.66, 0).normalize(),
    selected = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    v.fromArray(P, i * 3)
      .applyQuaternion(rot)
      .applyAxisAngle(axis, 0.8)
    const x = -(v.x + 2.67),
      y = -(v.y + 0.9)
    selected[i] = +(
      groups.get(find(i)) === ranked[0] &&
      Math.abs(x) < 2.84 &&
      Math.abs(y) < 3.83 &&
      Math.hypot(x / 3.2, y / 4.35) < 1
    )
    v.set(x, y, v.z).applyAxisAngle(new T.Vector3(0, 1, 0), 1)
    selected[i] *= +(v.x > -4.7 && v.x < 3.6 && v.z > -0.95 && v.y > -3.46)
    v.toArray(P, i * 3)
  }
  let length = 0
  const bounds = new T.Box3()
  for (let j = 0; j < J.length; j += 3)
    if (selected[J[j]] && selected[J[j + 1]] && selected[J[j + 2]]) {
      for (let k = 0; k < 3; k++) {
        const i = J[j + k]
        bounds.expandByPoint(v.fromArray(P, i * 3))
        J[length++] = i
      }
    }
  const c = bounds.getCenter(v.clone()),
    d = bounds.getSize(v.clone())
  for (let i = 0; i < count; i++) {
    v.fromArray(P, i * 3)
      .sub(c)
      .multiplyScalar(8 / d.y)
    let t = clamp(
      (Math.max(
        Math.abs(v.x) / ((4 * d.x) / d.y),
        Math.abs(v.y) / 4,
        Math.hypot(v.x / 5.7, v.y / 5.6),
      ) -
        0.81) /
        0.19,
    )
    v.z = 0.64 * v.z - 0.82 * t * t * (3 - 2 * t)
    v.y += 4
    v.toArray(P, i * 3)
  }
  const full = geometry(P, J.slice(0, length), U)
  return unwrap(name, full, images, M)
}
async function unwrap(name, full, images, M) {
  const w = 2048,
    size = name === 'wall' ? 8 : 14,
    P = full.attributes.position.array,
    J = full.index.array,
    count = P.length / 3
  const map = S.generatePositionRemap(P, 3)
  let I = J.map((i) => map[i])
  I = S.simplifyPrune(I, P, 3, 0.016)
  const target = name === 'arch' ? 60000 : 34000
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
  const result = name === 'arch' ? await stone(g, tree, w) : bake(w, g, tree, maps, M, size)
  fs.writeFileSync(dir + name + '.bin', v8.serialize({ A, B, levels, w, ...result }))
  console.log(
    'done',
    name,
    levels.map((l) => l.length / 3),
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

if (process.argv[2] === 'wall') await wall()
function noise(x, y, z) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z)
  x -= X
  y -= Y
  z -= Z
  x *= x * (3 - 2 * x)
  y *= y * (3 - 2 * y)
  z *= z * (3 - 2 * z)
  let f = 0
  for (let j = 0; j < 8; j++) {
    const a = j & 1,
      b = (j >> 1) & 1,
      c = j >> 2
    let h = Math.imul(X + a, 73856093) ^ Math.imul(Y + b, 19349663) ^ Math.imul(Z + c, 83492791)
    h = Math.imul(h ^ (h >>> 15), 0x45d9f3b)
    f += ((h ^ (h >>> 16)) / 2147483648) * (a ? x : 1 - x) * (b ? y : 1 - y) * (c ? z : 1 - z)
  }
  return f
}
async function arch() {
  const { MarchingCubes } = await import(req.resolve('three/examples/jsm/objects/MarchingCubes.js'))
  const D = 184,
    mc = new MarchingCubes(D, new T.MeshBasicMaterial(), false, false, 750000)
  mc.isolation = 0
  // Colonies settle in clumps, with shorter plates around a parent.
  let state = 1967
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const bins = Array.from({ length: 16 * 12 * 2 }, () => [])
  for (let j = 0; j < 76; j++) {
    const side = j % 2,
      X = random() * 12 - 6,
      Y = 0.6 + random() * 6.9
    for (let n = 0; n < 9; n++) {
      const x = X + random() * 1.5 - 0.75,
        y = Y + random() * 1.28 - 0.64
      const r = n ? 0.12 + random() * 0.37 : 0.57 + random() * 0.45
      const lump = { x, y, r, z: 3.34 + random() * 0.45, flat: 1.1 + random() * 1.7 }
      for (let a = Math.floor(x - r + 8); a <= x + r + 8; a++)
        for (let b = Math.floor(y - r + 2); b <= y + r + 2; b++)
          if (a >= 0 && a < 16 && b >= 0 && b < 12) bins[side * 192 + b * 16 + a].push(lump)
    }
  }
  let k = 0
  for (let iz = 0; iz < D; iz++)
    for (let iy = 0; iy < D; iy++)
      for (let ix = 0; ix < D; ix++) {
        const x = (16 * ix) / D - 8,
          y = (16 * iy) / D - 4,
          z = (16 * iz) / D - 8
        if (Math.abs(z) > 5.5 || y > 10.3 || y < -1.6) {
          mc.field[k++] = -4
          continue
        }
        const tide = noise(x * 0.52, y * 0.61, z * 0.52)
        const texture =
          0.19 * noise(x * 2, y * 3, z * 2) +
          0.078 * noise(6 * x, 7 * y, 6 * z) +
          0.03 * noise(x * 11, y * 11, z * 11)
        const shoulders = 0.7 * Math.sin(x * 0.84 + z * 0.25)
        const outer =
          Math.min(
            6.55 - Math.abs(x) - 0.057 * y,
            3.43 - Math.abs(z),
            7.79 - y + shoulders,
            y + 0.43,
          ) +
          0.56 * tide +
          texture
        const u = x - 0.46 * Math.sin(0.74 * z)
        const inner = Math.hypot(u / 2.32, Math.max(0, y - 1.43) / 2.4)
        let rock = Math.min(outer, (inner - 1) * 2.18 + 0.25 * tide + texture)
        for (const [cx, cz, r] of vents) {
          rock = Math.min(
            rock,
            Math.hypot(x - cx - 0.055 * (y - 4), z - cz) - r + 0.13 * tide + 0.45 * texture,
          )
        }
        if (Math.abs(z) > 2.25 && y > 0 && y < 8.6 && inner > 1.02) {
          for (const c of bins[(z > 0 ? 192 : 0) + Math.floor(y + 2) * 16 + Math.floor(x + 8)]) {
            const cap = c.r - Math.hypot(x - c.x, (y - c.y) * c.flat, (Math.abs(z) - c.z) * 1.4)
            rock = Math.max(rock, Math.min(cap + 0.41 * texture, (inner - 1.02) * 2))
          }
        }
        // A thin sand bed joins both jambs and meets the lagoon at local y=0.
        rock = Math.max(
          rock,
          Math.min(3.25 - Math.abs(x), 4 - Math.abs(z), 0.028 * tide - y, y + 0.42),
        )
        mc.field[k++] = Math.min(rock, y + 0.53)
      }
  mc.update()
  const P = mc.positionArray.slice(0, mc.count * 3)
  for (let i = 0; i < P.length; i++) P[i] = 8 * P[i] + (i % 3 === 1 ? 4 : 0)
  console.log('mc', mc.count / 3)
  await unwrap(
    'arch',
    geometry(
      P,
      Uint32Array.from({ length: mc.count }, (_, i) => i),
    ),
    [],
    null,
  )
}
const vents = [
  [-0.95, -1.7, 0.62],
  [0.48, 0.22, 0.48],
  [1.31, 1.8, 0.68],
]
if (process.argv[2] === 'arch') await arch()
function patch(name) {
  const { A, B, levels, C, w } = v8.deserialize(fs.readFileSync(dir + name + '.bin'))
  const uv = new Float32Array(B.length),
    g = geometry(A, levels[0]),
    c = g.boundingBox.getCenter(new T.Vector3())
  for (let i = 0; i < A.length / 3; i++) {
    uv[i * 2] = 0.5 + (A[i * 3] - c.x) / 2.4
    uv[i * 2 + 1] = 0.5 + (A[i * 3 + 2] - c.z) / 2.4
  }
  const tex = Buffer.alloc(1024 * 1024 * 3, 115),
    depth = new Float32Array(1024 * 1024).fill(-100)
  raster(uv, levels[0], 1024, (i, a, b, c, l, m, r) => {
    const h = A[3 * a + 1] * l + A[3 * b + 1] * m + A[3 * c + 1] * r
    if (h < depth[i]) return
    depth[i] = h
    const at = (k) => Math.floor((w - 1) * (l * B[2 * a + k] + m * B[2 * b + k] + r * B[2 * c + k]))
    const j = 3 * (at(0) + w * at(1))
    const gains = {
      floor: [1.03, 0.94, 0.89],
      ledge: [1.13, 0.97, 0.81],
      pinnacle: [1.14, 1.04, 0.95],
    }[name]
    for (let k = 0; k < 3; k++) tex[3 * i + k] = Math.min(222, C[j + k] * gains[k])
  })
  return tex
}
async function stone(g, tree, w) {
  const maps = ['floor', 'ledge', 'pinnacle'].map(patch)
  const C = Buffer.alloc(w * w * 3),
    N = Buffer.alloc(w * w * 4),
    queue = new Int32Array(w * w)
  let tail = 0
  const p = new T.Vector3(),
    n = p.clone(),
    ray = new T.Ray(),
    temp = p.clone()
  raster(g.attributes.uv.array, g.index.array, w, (i, a, b, c, l, m, r) => {
    function interp(v, attr) {
      v.fromBufferAttribute(attr, a)
        .multiplyScalar(l)
        .addScaledVector(temp.fromBufferAttribute(attr, b), m)
        .addScaledVector(temp.fromBufferAttribute(attr, c), r)
    }
    interp(p, g.attributes.position)
    interp(n, g.attributes.normal)
    n.normalize()
    ray.origin.copy(p).addScaledVector(n, 0.055)
    ray.direction.copy(n).negate()
    const hit = tree.raycastFirst(ray, T.DoubleSide, 0, 0.13)
    if (hit?.normal) {
      if (hit.normal.dot(n) < 0) hit.normal.negate()
      n.copy(hit.normal).normalize()
      p.copy(hit.point)
    }
    const { x, y, z } = p
    const living = clamp(
      (Math.abs(z) - 2.4) * 0.68 + Math.max(0, y - 6) * 0.45 + 0.31 * noise(x, y, z),
    )
    const idx = (x, y) => 3 * ((Math.floor(x * 425) & 1023) + 1024 * (Math.floor(y * 425) & 1023))
    const X = idx(z, y),
      Y = idx(x, z),
      Z = idx(x, y)
    const pigment = clamp(0.5 + 0.6 * noise(x * 0.85, y * 0.85, z * 0.85))
    for (let k = 0; k < 3; k++) {
      let color = 0
      for (let j = 0; j < 3; j++) {
        const t = maps[j],
          weight = j === 0 ? 1 - living : j === 1 ? living * pigment : living * (1 - pigment)
        color += (n.x * n.x * t[X + k] + n.y * n.y * t[Y + k] + n.z * n.z * t[Z + k]) * weight
      }
      const sand =
        clamp((0.16 - Math.abs(y)) / 0.09) * clamp((n.y - 0.56) * 3) * clamp(3.6 - Math.abs(x))
      C[i * 3 + k] = Math.min(
        255,
        color * (0.61 + 0.45 * living) * (1 - sand) +
          sand * ([187, 178, 154][k] + 12 * noise(x * 7, z * 7, 0)),
      )
    }
    ray.origin.copy(p).addScaledVector(n, 0.016)
    ray.direction.set(0.035, 1, -0.045).normalize()
    const blocked = tree.raycastFirst(ray, T.DoubleSide, 0, 12)
    n.x += 0.09 * noise(x * 27, y * 27, z * 27)
    n.z += 0.09 * noise(y * 27, z * 27, x * 27)
    n.normalize()
    if (!N[4 * i + 3]) queue[tail++] = i
    for (let k = 0; k < 3; k++) N[4 * i + k] = Math.round(127.5 * (1 + n.getComponent(k)))
    N[4 * i + 3] = blocked ? 55 : 255
  })
  for (let h = 0; h < tail; h++) {
    const i = queue[h]
    for (const j of [i - 1, i + 1, i - w, i + w])
      if (j >= 0 && j < w * w && !N[j * 4 + 3]) {
        C.copyWithin(j * 3, i * 3, i * 3 + 3)
        N.copyWithin(j * 4, i * 4, i * 4 + 4)
        queue[tail++] = j
      }
  }
  return { C, N }
}
async function ridge() {
  const {
    data,
    info: { width, height },
  } = await sharp(out + '/../range/colour.webp')
    .extractChannel(3)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const columns = 300,
    sky = []
  for (let i = 0; i <= columns; i++) {
    let high = 0
    for (
      let x = Math.max(0, Math.floor(((i - 0.5) * width) / columns));
      x < Math.min(width, Math.ceil(((i + 0.5) * width) / columns));
      x++
    )
      for (let y = 0; y < height - high; y++)
        if (data[y * width + x] > 128) {
          high = height - y
          break
        }
    sky.push(high)
  }
  const max = Math.max(...sky)
  fs.writeFileSync(
    out + '/skyline.json',
    JSON.stringify(
      sky.map((h, i) => ({ bearing: +(i * 0.4 - 60).toFixed(1), height: +(h / max).toFixed(6) })),
    ),
  )
  const P = [],
    UV = [],
    I = []
  for (let i = 0; i <= columns; i++)
    for (let j = 0; j <= 10; j++) {
      const x = i * 0.4 - 60,
        t = j / 10,
        y = 45 * (0.035 + (0.965 * sky[i]) / max) * t
      P.push(x, y, (1 - t) * 8 + 3 * noise(x * 0.09, y * 0.054, 1) + noise(x * 0.37, y * 0.22, 0))
      UV.push(i / columns, t)
      const k = i * 11 + j
      if (i * j) I.push(k - 12, k - 1, k, k - 12, k, k - 11)
    }
  const w = 512,
    C = Buffer.alloc(w * w * 3),
    N = Buffer.alloc(w * w * 4)
  for (let i = 0; i < w * w; i++) {
    const x = i % w,
      y = i >> 9,
      h = noise(x * 0.079, y * 0.018, 1) + 0.4 * noise(x * 0.41, y * 0.16, 0)
    C.set([59 + h * 15, 77 + h * 16, 88 + h * 18], i * 3)
    N.set([128 + h * 36, 168, 245, 225], i * 4)
  }
  fs.writeFileSync(
    dir + 'ridge.bin',
    v8.serialize({
      A: new Float32Array(P),
      B: new Float32Array(UV),
      levels: [new Uint32Array(I)],
      w,
      C,
      N,
    }),
  )
}
async function passage(A, B, J, C, N, w) {
  const tree = new MeshBVH(geometry(A, J, B)),
    ray = new T.Ray(),
    v = new T.Vector3()
  const W = 900,
    H = 600
  // Verify the sight lines in the simplified mesh, not just in the field.
  for (const [x, z] of vents) {
    ray.origin.set(x, 1.5, z)
    ray.direction.set(0, 1, 0)
    console.log('vent', x, z, tree.raycastFirst(ray, T.DoubleSide)?.distance ?? 'open')
  }
  let minWidth = Infinity,
    minHeight = Infinity
  for (let z = -3.6; z <= 3.6; z += 0.1) {
    ray.origin.set(0.46 * Math.sin(0.74 * z), 1.55, z)
    const reach = (x, y) => {
      ray.direction.set(x, y, 0)
      return tree.raycastFirst(ray, T.DoubleSide)?.distance ?? Infinity
    }
    minWidth = Math.min(minWidth, reach(1, 0) + reach(-1, 0))
    minHeight = Math.min(minHeight, reach(0, 1) + reach(0, -1))
  }
  console.log('minimum width and height sampled', minWidth, minHeight)
  for (const z of [7, 0]) {
    const img = Buffer.alloc(W * H * 3)
    ray.origin.set(0, 1.64, z)
    for (let i = 0; i < W * H; i++) {
      ray.direction
        .set(((i % W) - W / 2) / 475, (H / 2 - Math.floor(i / W)) / 475 + (z ? 0.06 : 0.21), -1)
        .normalize()
      const h = tree.raycastFirst(ray, T.DoubleSide)
      if (!h) {
        img.set([62, 167, 191], i * 3)
        continue
      }
      const k = Math.floor(h.uv.x * (w - 1)) + w * Math.floor(h.uv.y * (w - 1))
      v.fromArray(N, 4 * k)
        .addScalar(-127.5)
        .normalize()
      const light = Math.sqrt(
        0.12 + (N[k * 4 + 3] / 255) * (0.38 + Math.max(0, 0.86 * v.y + 0.4 * v.z - 0.32 * v.x)),
      )
      for (let j = 0; j < 3; j++) img[i * 3 + j] = Math.min(255, C[k * 3 + j] * light)
    }
    await sharp(img, { raw: { width: W, height: H, channels: 3 } })
      .png()
      .toFile(dir + (z ? 'arch-mouth' : 'arch-inside') + '.png')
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
    if (N[4 * i + 2] < 165 || l * A[a * 3 + 1] + m * A[b * 3 + 1] + r * A[c * 3 + 1] > top * 0.32)
      return
    const R = C[3 * i],
      G = C[3 * i + 1],
      D = C[3 * i + 2],
      L = (R + G + D) / 3
    if (L > 18 && Math.max(R, G, D) - Math.min(R, G, D) < 1.35 * L) samples.push(i * 3)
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
    const orange = name === 'wall' ? clamp((R - D - 15) / 65) : 0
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
async function view(name, A, B, J, C, N, w, rotation = 0.16) {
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
      .applyEuler(new T.Euler(0.12, rotation, 0))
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
  if (rotation !== 0.16) return side
  const other = await view(name, A, B, J, C, N, w, 0.16 + Math.PI)

  await sharp({ create: { width: 1800, height: 900, channels: 3, background: '#153042' } })
    .composite([
      { input: side, left: 0, top: 0 },
      { input: other, left: 900, top: 0 },
    ])
    .png()
    .toFile(dir + name + '-check.png')
  if (name === 'arch') await passage(A, B, J, C, N, w)
}
async function pack(keys, tag, q) {
  const doc = new Document(),
    buf = doc.createBuffer(),
    scene = doc.createScene()
  doc.createExtension(EXTTextureWebP).setRequired(true)
  for (const name of keys) {
    if (!fs.existsSync(dir + name + '.bin')) throw Error('Missing cache for ' + name)
    let { A, B, levels, C, N, w } = v8.deserialize(fs.readFileSync(dir + name + '.bin'))

    if (name === 'arch') {
      // Reject colonies which did not attach to the host after meshing.
      const parent = S.generatePositionRemap(A, 3),
        J = levels[0]
      function root(i) {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]]
          i = parent[i]
        }
        return i
      }
      for (let i = 0; i < J.length; i += 3) {
        const r = root(J[i])
        parent[root(J[i + 1])] = r
        parent[root(J[i + 2])] = r
      }
      const sizes = new Map()
      for (const i of J) sizes.set(root(i), (sizes.get(root(i)) || 0) + 1)
      const main = [...sizes].sort((a, b) => b[1] - a[1])[0][0]
      levels[0] = J.filter((i) => root(i) === main)
    }
    // Rebuild lower levels from the trimmed surface, avoiding holes where
    // a coarse triangle previously straddled an excised island.
    if (name !== 'ridge')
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
    if (name === 'wall') await grade(name, A, B, levels[0], C, N, w)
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

if (process.argv[2] === 'pack') {
  await ridge()
  await pack(['wall', 'arch', 'ridge'], 'c', 28)
}
