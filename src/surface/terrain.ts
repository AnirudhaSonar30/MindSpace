import * as T from 'three'
import { airGLSL } from './air'

type Meta = {
  centre: [number, number]
  side: number
  levels: number
  tiles: Record<string, [number, number]>
}
const cells = 128,
  stride = cells + 1,
  count = stride ** 2
const base = import.meta.env.BASE_URL + 'terrain/odle/'

// Clockwise perimeter in x,z. Each skirt vertex duplicates one edge sample.
const rim: number[] = []
for (let i = 0; i < cells; i++) rim.push(i)
for (let i = 0; i < cells; i++) rim.push(i * stride + cells)
for (let i = 0; i < cells; i++) rim.push(count - 1 - i)
for (let i = 0; i < cells; i++) rim.push((cells - i) * stride)
function topology() {
  const faces = []
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * stride + i,
        b = a + stride
      faces.push(a, b, a + 1, b, b + 1, a + 1)
    }
  rim.forEach((a, i) => {
    const j = (i + 1) % rim.length
    faces.push(a, rim[j], count + i, rim[j], count + j, count + i)
  })
  return new T.Uint16BufferAttribute(faces, 1)
}

const vertexShader = `
varying vec3 site, up;
varying vec2 photoUV, clipX;
void main(){
  site = position;
  up = normal;
  photoUV = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(site, 1.);
  clipX = gl_Position.xw;
}`
const fragmentShader =
  airGLSL +
  `
uniform sampler2D ortho, limestone;
uniform vec4 refined;
// The side projections share elevation as their vertical coordinate so
// strata run continuously round a spur. Tint comes from the local ortho.
float strata(vec3 p, vec3 w){
  return dot(w,vec3(texture2D(limestone,p.zy).r,
                    texture2D(limestone,p.xz).r,
                    texture2D(limestone,p.xy).r))-.502;
}
uniform float reveal;
uniform vec3 peakColour;
uniform float moonGlow;
varying vec3 site, up;
varying vec2 photoUV, clipX;
void main(){
  // Complement the panorama in a narrow feathered band, including in the mirror.
  if(reveal<1. && .5+.5*clipX.x/clipX.y+.06*hash12(gl_FragCoord.xy)>=1.06*reveal)discard;
  int quadrant = (photoUV.x>=.5 ? 1 : 0)+(photoUV.y>=.5 ? 2 : 0);
  if(refined[quadrant]>.5) discard;
  vec3 n = normalize(up), ray = site - cameraPosition;
  float distanceToEye = length(ray);
  ray /= max(distanceToEye, .001);
  // The ortho is already linearised by the sRGB texture. Recover some
  // light in photographed shade with a wider footprint, retaining texture.
  vec3 a = texture2D(ortho,photoUV).rgb;
  vec3 mean = texture2D(ortho,photoUV,3.).rgb;
  vec3 weights = vec3(.25,.62,.13);
  float value = dot(a,weights);
  float shade = 1.-smoothstep(.035,.32,value);
  a = mix(a,max(a,mean),.43*shade);
  // Reduce blue sky cast in shade without bleaching the green slopes.
  a = mix(a,vec3(dot(a,weights)),.36*shade*smoothstep(0.,.08,a.b-a.r));
  float cliff = 1.-smoothstep(.49,.79,n.y);
  vec3 w = pow(abs(n),vec3(5.));
  w /= dot(w,vec3(1.));
  vec3 beds = site;
  beds.y += dot(site.xz,vec2(.052,-.032)) + 5.*vnoise(site.xz*.012);
  float grain = strata(beds/vec3(242.,134.,242.),w);
  float detail = strata((beds+vec3(42.,17.,32.))/vec3(61.,39.,61.),w);
  // Bright faces and shaded gullies retain some photographed variation
  // without dragging the grass at the crest down a vertical wall.
  float stone = .19 + .23*sqrt(max(.0,dot(mean,weights)));
  stone *= clamp(1.+.84*grain+.47*detail,.48,1.56);
  vec3 local = clamp(mean/(.035+dot(mean,weights)),vec3(.83),vec3(1.12));
  a = mix(a,stone*mix(vec3(1.,.975,.94),local,.24),cliff);
  value = dot(a,weights);
  vec3 rock = a*vec3(.95,.88,.78);
  rock = mix(rock,dot(rock,weights)*vec3(.86,1.,1.16),night*.72);

  // Same lighting as panorama.lit. Estimate sky exposure from slope:
  // the panoramic visibility atlas cannot be projected onto back faces.
  float open = .5+.5*n.y;
  float shine = mix(.5,1.,sunshine(site.xz));
  vec3 beam = mix(sunColour,peakColour,clamp(site.y/1300.,0.,1.)*step(night,.5));
  vec3 sky = mix(groundLight,skyLight,.5+.5*n.y)*vec3(.82,.92,1.18)*open*.62;
  sky += night*open*(vec3(.085,.135,.215)+vec3(.30,.40,.55)*moonGlow*(.35+.65*max(0.,n.y*.6+.4)));
  sky *= mix(vec3(1.),vec3(1.32,1.04,.79),cliff*(1.-night));
  vec3 bounce = beam*.050*open*shine;
  // Wrap direct light and temper it on already sunlit pale faces.
  float direct = max(0.,(dot(n,sunDirection)+.28)/1.28)*shine*mix(.72,.36,smoothstep(.14,.65,value));
  vec3 colour = rock*(beam*direct+sky+bounce)/PI;
  colour *= mix(1.,clamp(.91+.3*direct,.91,1.15),cliff*(1.-night));
  float clearAir = (1.-rain)*(1.-night)*(1.-smoothstep(5000.,11000.,distanceToEye));
  colour = throughAir(colour,ray,distanceToEye*mix(.3,.5,smoothstep(-.02,.15,sunDirection.y))*(1.-.4*clearAir));
  colour = mix(colour,haze(ray),smoothstep(4200.,12000.,distanceToEye)*.12*(1.-night));
  gl_FragColor = vec4(colour,1.);
}`

type Tile = {
  id: string
  x: number
  z: number
  size: number
  bounds: T.Box3
  children: Tile[]
  mesh?: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  bitmap?: ImageBitmap
}

export function terrain(
  renderer: T.WebGLRenderer,
  uniforms: Record<string, T.IUniform>,
  modest: boolean,
  reveal = { value: 1 },
) {
  const group = new T.Group(),
    index = topology(),
    limit = modest ? 24 : 48
  const resident = new Set<Tile>(),
    cancel = new AbortController()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = stride
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  async function request(path: string) {
    const response = await fetch(base + path, { signal: cancel.signal })
    if (!response.ok) throw Error(path + ' HTTP ' + response.status)
    return response
  }
  const limestone = new T.Texture()
  limestone.wrapS = limestone.wrapT = T.MirroredRepeatWrapping
  const anisotropy = Math.min(modest ? 2 : 4, renderer.capabilities.getMaxAnisotropy())
  async function tree() {
    if (!limestone.image) {
      const bitmap = await createImageBitmap(await (await request('limestone.webp')).blob())
      if (cancel.signal.aborted) {
        bitmap.close()
        throw Error('Terrain disposed')
      }
      limestone.image = bitmap
      limestone.needsUpdate = true
    }
    const meta: Meta = await (await request('meta.json')).json()
    function node(level: number, i: number, j: number): Tile | undefined {
      const id = level + '/' + i + '_' + j,
        range = meta.tiles[id]
      if (!range) return
      const size = meta.side / 2 ** level
      const x = meta.centre[0] - meta.side / 2 + i * size,
        z = meta.centre[1] - meta.side / 2 + j * size
      const bounds = new T.Box3(
        new T.Vector3(x, range[0], z),
        new T.Vector3(x + size, range[1], z + size),
      )
      const children: Tile[] = []
      if (level + 1 < meta.levels)
        for (let k = 0; k < 4; k++) {
          const child = node(level + 1, 2 * i + (k % 2), 2 * j + (k >> 1))
          if (child) children.push(child)
        }
      return { id, x, z, size, bounds, children }
    }
    const root = node(0, 0, 0)
    if (!root) throw Error('Missing Odle root')
    return root
  }

  async function load(t: Tile) {
    const blob = async (ext: string) => (await request(t.id + ext)).blob()
    const [png, photo] = await Promise.all([blob('.png'), blob('.webp')])
    const bitmap = await createImageBitmap(png, {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const bytes = ctx.getImageData(0, 0, stride, stride).data
    const colour = await createImageBitmap(photo)
    if (cancel.signal.aborted) return colour.close()
    const texture = new T.Texture(colour)
    texture.anisotropy = anisotropy
    texture.flipY = false
    texture.colorSpace = T.SRGBColorSpace
    texture.needsUpdate = true
    const p = new Float32Array((count + rim.length) * 3),
      st = new Float32Array((count + rim.length) * 2)
    for (let i = 0; i < p.length / 3; i++) {
      const k = i < count ? i : rim[i - count]
      const u = (k % stride) / cells,
        v = Math.floor(k / stride) / cells
      st[2 * i] = u
      st[2 * i + 1] = v
      p[3 * i] = t.x + u * t.size
      p[3 * i + 1] = i < count ? (bytes[4 * k] * 256 + bytes[4 * k + 1]) / 8 - 2000 : -160
      p[3 * i + 2] = t.z + v * t.size
    }
    const geometry = new T.BufferGeometry()
    geometry.setIndex(index)
    geometry.setAttribute('position', new T.BufferAttribute(p, 3))
    geometry.setAttribute('uv', new T.BufferAttribute(st, 2))
    // Exclude the vertical skirts from the slope of the perimeter.
    const normals = new Float32Array(p.length),
      step = t.size / cells
    for (let k = 0; k < count; k++) {
      const l = k % stride ? k - 1 : k,
        r = k % stride < cells ? k + 1 : k
      const a = k >= stride ? k - stride : k,
        b = k < count - stride ? k + stride : k
      normals[3 * k] = (p[3 * l + 1] - p[3 * r + 1]) / ((r - l) * step)
      normals[3 * k + 1] = 1
      normals[3 * k + 2] = ((p[3 * a + 1] - p[3 * b + 1]) * stride) / ((b - a) * step)
    }
    rim.forEach((k, i) => normals.copyWithin(3 * (count + i), 3 * k, 3 * k + 3))
    geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
    geometry.normalizeNormals()
    geometry.computeBoundingSphere()
    const material = new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        reveal,
        limestone: { value: limestone },
        refined: { value: new T.Vector4(0, 0, 0, 0) },
        ortho: { value: texture },
      },
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
    })
    t.bitmap = colour
    t.mesh = new T.Mesh(geometry, material)
    t.mesh.name = t.id
    t.mesh.visible = false
    group.add(t.mesh)
    resident.add(t)
  }
  function drop(t: Tile) {
    const mesh = t.mesh!
    group.remove(mesh)
    // Avoid deleting the GPU index buffer still used by other tiles.
    if (resident.size > 1) mesh.geometry.setIndex(null)
    mesh.geometry.dispose()
    mesh.material.uniforms.ortho.value.dispose()
    mesh.material.dispose()
    t.bitmap?.close()
    t.bitmap = t.mesh = undefined
    resident.delete(t)
  }
  let pending: Promise<Tile> | undefined
  async function refine(camera: T.PerspectiveCamera) {
    const root = await (pending ??= tree().catch((error) => {
      pending = undefined
      throw error
    }))
    if (!root.mesh) await load(root)
    if (cancel.signal.aborted) return
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const focal = (renderer.domElement.height * camera.projectionMatrix.elements[5]) / 2
    // Reserve screen detail for close rock before subdividing distant coast.
    const error = (t: Tile) => {
      const d = Math.max(1, t.bounds.distanceToPoint(camera.position))
      const priority = 1 + 2.8 * (1 - T.MathUtils.smoothstep(d, 500, 3200))
      return (focal * t.size * priority) / cells / d
    }
    // Keep the ground under the eye when looking away or pitching up.
    const relevant = (tile: Tile) => {
      const p = camera.position
      return (
        frustum.intersectsBox(tile.bounds) ||
        (p.x >= tile.x - 128 &&
          p.z >= tile.z - 128 &&
          p.x <= tile.x + tile.size + 128 &&
          p.z <= tile.z + tile.size + 128)
      )
    }
    const keep = new Set([root]),
      leaves = new Set([root])
    // Split the largest projected sample first. Charge all parents to the
    // budget so a complete fallback is always available while moving.
    const splits = new Map<Tile, Tile[]>()
    while (leaves.size) {
      let best: Tile | undefined,
        score = modest ? 5 : 2.8
      for (const t of leaves) {
        if (!t.children.length || !relevant(t)) continue
        const e = error(t)
        if (e > score) {
          best = t
          score = e
        }
      }
      if (!best) break
      leaves.delete(best)
      const children = best.children.filter(relevant)
      if (!children.length || keep.size + children.length > limit) continue
      splits.set(best, children)
      for (const child of children) {
        keep.add(child)
        leaves.add(child)
      }
    }
    for (const t of resident) if (!keep.has(t)) drop(t)
    function show(t: Tile, visible: boolean) {
      if (!t.mesh) return
      const children = splits.get(t)
      const ready = !!children?.every((c) => c.mesh)
      // Rock-only levels may refine just one quadrant. Preserve the rest
      // of the parent's geometry and colour until all four are replaced.
      const mask: T.Vector4 = t.mesh.material.uniforms.refined.value
      mask.set(0, 0, 0, 0)
      const partial = t.size <= 1024 && t.children.length < 4
      if (ready && partial)
        for (const child of children!) {
          mask.setComponent(Number(child.x > t.x) + 2 * Number(child.z > t.z), 1)
        }
      t.mesh.visible = visible && (!ready || partial)
      children?.forEach((c) => show(c, visible && ready))
    }
    show(root, true)
    const queue = [...keep].filter((t) => !t.mesh)
    async function worker() {
      while (!cancel.signal.aborted && queue.length) {
        const t = queue.shift()!
        try {
          await load(t)
        } catch (error) {
          if (!cancel.signal.aborted) console.warn(t.id, error)
        }
        show(root, true)
      }
    }
    await Promise.all([worker(), worker(), worker()])
  }
  let busy: Promise<void> | undefined
  return {
    group,
    update(camera: T.PerspectiveCamera) {
      return (busy ??= refine(camera).finally(() => {
        busy = undefined
      }))
    },
    // Bilinear for queries. For clearance also test the exact two triangles
    // in each visible cell, including parent meshes during refinement.
    height(x: number, z: number, clearance = false) {
      let finest = Infinity,
        y = -Infinity,
        drawn = -Infinity
      for (const t of resident) {
        if (x < t.x || x > t.x + t.size || z < t.z || z > t.z + t.size) continue
        const mesh = t.mesh!
        if (t.size > finest && !(clearance && mesh.visible)) continue
        const u = ((x - t.x) * cells) / t.size,
          v = ((z - t.z) * cells) / t.size
        const i = Math.min(cells - 1, Math.floor(u)),
          j = Math.min(cells - 1, Math.floor(v))
        const p = mesh.geometry.getAttribute('position'),
          k = j * stride + i
        const a = p.getY(k),
          b = p.getY(k + 1),
          c = p.getY(k + stride),
          d = p.getY(k + stride + 1)
        const s = u - i,
          r = v - j
        if (t.size < finest) {
          finest = t.size
          y = T.MathUtils.lerp(T.MathUtils.lerp(a, b, s), T.MathUtils.lerp(c, d, s), r)
        }
        if (
          clearance &&
          mesh.visible &&
          !mesh.material.uniforms.refined.value.getComponent(Number(u >= 64) + 2 * Number(v >= 64))
        ) {
          drawn = Math.max(
            drawn,
            s + r <= 1 ? a + s * (b - a) + r * (c - a) : d + (1 - s) * (c - d) + (1 - r) * (b - d),
          )
        }
      }
      return finest === Infinity ? null : Math.max(y, drawn)
    },
    get ready() {
      return resident.size > 0
    },
    dispose() {
      cancel.abort()
      limestone.dispose()
      limestone.image?.close()
      for (const t of resident) drop(t)
    },
  }
}

// App only. Studio stills use terrain() directly and can choose arbitrary poses.
export function crossing(
  renderer: T.WebGLRenderer,
  above: ReturnType<typeof import('./surface').surface>,
  modest: boolean,
  controls: ReturnType<typeof import('../ocean/look').lookout>,
  reveal: T.IUniform<number>,
) {
  const camera = above.world.camera
  const tiles = terrain(renderer, above.weather.uniforms, modest, reveal)
  above.things.add(tiles.group)
  tiles.group.visible = false
  let safeX = controls.offset.x,
    safeZ = -controls.offset.y
  let floor = 0,
    cooldown = 0,
    waiting = false,
    closed = false,
    committed = false
  function refresh() {
    if (waiting || closed) return
    waiting = true
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    void tiles
      .update(camera)
      .catch((error) => {
        if (!closed) {
          console.warn('Odle terrain unavailable', error)
          cooldown = 5
        }
      })
      .finally(() => {
        waiting = false
      })
  }
  refresh()
  return {
    advance(dt: number) {
      cooldown -= dt
      if (cooldown <= 0 && !waiting) {
        refresh()
        cooldown = modest ? 0.24 : 0.14
      }
      if (!tiles.ready) return
      controls.mountains(true)
      const eye = camera.position
      const dx = -Math.sin(controls.yaw.value) * controls.speed
      const dz = -Math.cos(controls.yaw.value) * controls.speed
      const ground = tiles.height(eye.x, eye.z, true) ?? -80
      if (ground < -45) {
        safeX = controls.offset.x
        safeZ = -controls.offset.y
      }
      // At 60 m/s each sample advances 6 m, less than one L4 cell.
      // Ease down slowly after a crest; enforce the present floor immediately.
      let target = ground + 40
      for (let i = 1; i <= 20; i++) {
        const t = i * 0.1
        const next = tiles.height(eye.x + t * dx, eye.z + t * dz, true)
        if (next !== null)
          target = Math.max(target, (next + 40) * (1 - T.MathUtils.smoothstep(t, 0.85, 2)))
      }
      floor = Math.max(ground + 40, T.MathUtils.damp(floor, target, target > floor ? 4 : 1.25, dt))
      eye.y = Math.max(eye.y, floor)
      // The screen follows x and advances at most 2600 m towards the eye.
      // Once across, looking back should show real terrain until glide ends.
      if (eye.y >= 150 || -eye.z >= 2200 || floor > 2) committed = true
      if (committed) reveal.value = Math.min(1, reveal.value + dt / 1.15)
      tiles.group.visible = reveal.value > 0
    },
    exit() {
      closed = true
      if (tiles.ready) controls.returnToSea(safeX, safeZ)
      controls.mountains(false)
      reveal.value = 0
      above.things.remove(tiles.group)
      tiles.dispose()
    },
  }
}
