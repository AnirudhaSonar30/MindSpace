import * as T from 'three'
import { compile } from '../ocean/gentle'
import type { Request as LightingRequest } from './terrain-light.worker'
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
attribute vec2 exposureSample;
varying vec3 site, up;
varying vec2 exposureField;
varying vec2 photoUV, clipX;
void main(){
  site = position;
  up = normal;
  exposureField = exposureSample;
  photoUV = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(site, 1.);
  clipX = gl_Position.xw;
}`
const fragmentShader =
  airGLSL +
  `
uniform sampler2D ortho, limestone, slopeMap;
uniform float tileWidth;
float shadowMask(vec3 c){
  float l=dot(c,vec3(.25,.62,.13));
  float cool=(c.b-c.r)/max(.018,l);
  return max((1.-smoothstep(.035,.26,l))*smoothstep(-.06,.30,cool),
             1.-smoothstep(.018,.095,l));
}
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
varying vec2 exposureField;
varying vec2 photoUV, clipX;
void main(){
  // Rock under the sea is covered by the opaque water anyway. Drawn just
  // below the surface it fights the waves for depth and speckles the shore;
  // in the mirror it would hide the reflected sky.
  if(site.y<0.)discard;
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
  vec3 weights = vec3(.25,.62,.13);
  float value = dot(a,weights);
  float cliff = 1.-smoothstep(.43,.76,n.y);
  vec3 w = pow(abs(n),vec3(5.));
  w /= dot(w,vec3(1.));
  vec3 beds = site;
  float warp=vnoise(site.xz*.009+site.y*.003);
  beds.y += dot(site.xz,vec2(.052,-.032))+17.*warp+3.*vnoise(site.xy*.022);
  float grain = strata(beds/vec3(242.,134.,242.),w);
  float detail = strata((beds+vec3(42.,17.,32.))/vec3(61.,39.,61.),w);

  // Feather in metres. Weighted donors keep the fill continuous when
  // two sides of a gully differ in colour or brightness.
  float blur=clamp(log2(2048./tileWidth),0.,3.);
  float mask=mix(shadowMask(a),shadowMask(textureLod(ortho,photoUV,blur).rgb),.44);
  // Shadow rims in the photograph are darker than both sides and cool, but
  // too light for the mask: take them too, or they stay as thin outlines.
  float around=dot(textureLod(ortho,photoUV,blur+2.5).rgb,vec3(.25,.62,.13));
  float own=dot(a,vec3(.25,.62,.13));
  float rim=(1.-smoothstep(.62,.9,own/max(around,.01)))*smoothstep(-.05,.1,(a.b-a.r)/max(.018,own));
  mask=max(mask,rim*.9);
  // Restrict the extra correction to high limestone in daylight.
  float noon = smoothstep(.3,.7,sunDirection.y);
  float limestoneBand=noon*smoothstep(260.,600.,site.y)*(1.-smoothstep(.65,.92,n.y));
  mask=max(mask,limestoneBand*smoothstep(.025,.24,(a.b-a.r)/max(.018,own)));
  float repair=smoothstep(.025,.88,mask);
  if(repair>0.){
    float meadow=smoothstep(.76,.98,n.y)*(1.-smoothstep(100.,560.,site.y));
    vec3 base=mix(vec3(.315,.296,.266),vec3(.155,.176,.085),meadow);
    vec3 sum=.24*base;
    float total=.24;
    for(int i=0;i<8;i++){
      float angle=float(i)*2.39996;
      vec2 uv=photoUV+vec2(cos(angle),sin(angle))*(.035+.043*float(i));
      vec3 c=textureLod(ortho,uv,2.).rgb;
      float slope=textureLod(slopeMap,uv,0.).r;
      float weight=(1.-shadowMask(c))*exp(-36.*pow(abs(slope-n.y),2.));
      float lum=dot(c,weights);
      float warm=smoothstep(-.09,.09,(c.r-c.b)/max(.018,lum));
      weight*=mix(1.,.025+warm*smoothstep(.09,.30,lum),limestoneBand);
      weight*=smoothstep(0.,.04,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
      sum+=weight*c;
      total+=weight;
    }
    float variation=.19*(vnoise(site.xz*.046)-.5)+.27*grain+.21*detail;
    vec3 fill=sum/total*(1.+variation);
    a=mix(a,fill,repair);
  }

  // Keep scree and meadows from the aerial image. The steeper the face,
  // the less area the aerial photograph captured per metre of rock.
  float ochre = smoothstep(.68,.91,vnoise(vec2(beds.y*.031,dot(site.xz,vec2(.011,.016)))))*smoothstep(.22,.74,warp);
  float runoff = smoothstep(.69,.94,vnoise(vec2(dot(site.xz,vec2(.087,.11)),site.y*.006)));
  vec3 mineral=mix(vec3(.99,.97,.94),vec3(1.07,.97,.82),ochre);
  float stone=.155+.24*sqrt(dot(a,weights));
  stone*=clamp(1.+.29*grain+.24*detail-.34*runoff,.46,1.48);
  a=mix(a,stone*mineral,cliff*mix(.52,.94,max(repair,1.-smoothstep(.22,.60,n.y))));
  float scree = smoothstep(.6,.8,n.y)*(1.-smoothstep(.85,.98,n.y))*smoothstep(.19,.43,a.r);
  a=mix(a,vec3(1.,.968,.904)*dot(a,weights),scree*.42);

  // Recover the triangle slope under the interpolated grid normal. Perturb
  // its tangent plane by the screen derivatives of the limestone relief.
  vec3 dx=dFdx(site),dy=dFdy(site);
  vec3 face=cross(dx,dy);
  face*=inversesqrt(max(1.e-12,dot(face,face)));
  n=normalize(mix(n,face*sign(dot(n,face)),.24*cliff));
  vec3 tx=cross(dy,n),ty=cross(n,dx);
  float det=dot(dx,tx);
  float relief=grain*2.6+detail*.93;
  vec3 grad=(tx*dFdx(relief)+ty*dFdy(relief))*sign(det)/max(abs(det),1.e-6);
  n=normalize(n-cliff*grad/max(1.,length(grad)*1.5));
  value=dot(a,weights);
  vec3 rock = a*vec3(.95,.88,.78);
  rock = mix(rock,dot(rock,weights)*vec3(.86,1.,1.16),night*.72);

  // A high sun flattens form, so at noon gullies keep more of their shade.
  float open = mix(.19,1.,exposureField.y*exposureField.y)*(.85+.15*n.y);
  open = pow(open,1.+.9*noon);
  open *= 1.-.32*smoothstep(.23,.65,sunDirection.y)*(1.-exposureField.y);
  float shine = mix(.5,1.,sunshine(site.xz));
  vec3 beam = mix(sunColour,peakColour,clamp(site.y/1300.,0.,1.)*step(night,.5));
  vec3 sky = mix(groundLight,skyLight,.5+.5*n.y)*vec3(.82,.92,1.18)*open*.62;
  sky += night*open*(vec3(.085,.135,.215)+vec3(.30,.40,.55)*moonGlow*(.35+.65*max(0.,n.y*.6+.4)));
  sky *= mix(vec3(1.),vec3(1.32,1.04,.79),cliff*(1.-night));
  vec3 bounce = beam*.050*open*shine;
  // Wrap direct light and temper it on already sunlit pale faces.
  float wrap = mix(.28,.005,noon);
  float direct = max(0.,(dot(n,sunDirection)+wrap)/(1.+wrap))*shine*mix(.72,mix(.36,.52,noon),smoothstep(.14,.65,value));
  direct *= exposureField.x;
  vec3 colour = rock*(beam*direct+sky+bounce)/PI;
  colour *= mix(1.,clamp(.91+.3*direct,.91,1.15),cliff*(1.-night));
  float clearAir = (1.-rain)*(1.-night)*(1.-smoothstep(5000.,11000.,distanceToEye));
  // At dawn and dusk the far air is the same cool scatter the sea uses at
  // height, so low coasts fade into it instead of glowing as flat cut-outs.
  vec3 air=mix(haze(ray),seaScatter()*.32,lowSun()*smoothstep(1200.,5000.,distanceToEye));
  colour = mix(colour,air,1.-exp(-distanceToEye*mix(.3,.5,smoothstep(-.02,.15,sunDirection.y))*(1.-.4*clearAir)*(1.-noon*(.3+.12*smoothstep(900.,2400.,distanceToEye)*(1.-smoothstep(5000.,8000.,distanceToEye))))*fog));
  colour = mix(colour,air,smoothstep(4200.,12000.,distanceToEye)*.12*(1.-night));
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
  litFrom?: T.Vector3
  bitmap?: ImageBitmap
}

export function terrain(
  renderer: T.WebGLRenderer,
  uniforms: Record<string, T.IUniform>,
  modest: boolean,
  reveal = { value: 1 },
  live = false,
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

  let nextUpload = Promise.resolve()
  let prepared = false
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
    // Cached responses can all decode together. Limit live phone geometry
    // construction and GPU uploads to one tile per animation frame.
    if (live && modest) {
      nextUpload = nextUpload.then(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
      await nextUpload
      if (cancel.signal.aborted) return colour.close()
    }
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
    // One byte per grid point for slope-aware photo repair.
    const slopes = new Uint8Array(count)
    for (let k = 0; k < count; k++) slopes[k] = Math.round(255 * normals[3 * k + 1])
    const slopeMap = new T.DataTexture(slopes, stride, stride, T.RedFormat)
    slopeMap.minFilter = slopeMap.magFilter = T.LinearFilter
    slopeMap.needsUpdate = true
    const initial = new Uint8Array((count + rim.length) * 2).fill(220)
    geometry.setAttribute('exposureSample', new T.BufferAttribute(initial, 2, true))
    geometry.computeBoundingSphere()
    const material = new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        reveal,
        slopeMap: { value: slopeMap },
        tileWidth: { value: t.size },
        limestone: { value: limestone },
        refined: { value: new T.Vector4(0, 0, 0, 0) },
        ortho: { value: texture },
      },
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
    })
    if (live && modest) {
      renderer.initTexture(texture)
      renderer.initTexture(slopeMap)
    }
    t.litFrom = undefined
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
    mesh.material.uniforms.slopeMap.value.dispose()
    mesh.material.dispose()
    t.bitmap?.close()
    t.bitmap = t.mesh = undefined
    resident.delete(t)
  }
  // Different sampling steps can put a shared vertex on opposite sides
  // of a shadow. Use the finest available ray result at each shared point.
  function joinLight() {
    const edges = new Map<number, number>()
    const visible = [...resident].filter((t) => t.mesh?.visible && t.litFrom)
    for (const t of visible.sort((a, b) => a.size - b.size)) {
      const geometry = t.mesh!.geometry
      const attr = geometry.getAttribute('exposureSample')
      const values = attr.array
      const step = t.size / cells
      let changed = false
      for (let i = 0; i < rim.length; i++) {
        const k = rim[i]
        const x = t.x + (k % stride) * step
        const z = t.z + Math.floor(k / stride) * step
        const key = z * 32768 + x
        const local = values[k * 2] * 256 + values[k * 2 + 1]
        const shared = edges.get(key)
        if (shared === undefined) edges.set(key, local)
        else if (local !== shared) {
          values[k * 2] = values[(count + i) * 2] = shared >> 8
          values[k * 2 + 1] = values[(count + i) * 2 + 1] = shared & 255
          changed = true
        }
      }
      if (changed) attr.needsUpdate = true
    }
  }
  let worker: Worker | undefined
  let finishLight: (() => void) | undefined
  let sent = new Set<string>()
  let failed = false
  function lightTiles(camera: T.PerspectiveCamera) {
    if (failed || finishLight || cancel.signal.aborted) return
    const sun = (uniforms.sunDirection.value as T.Vector3).clone().normalize()
    const draw = [...resident].filter(
      (t) => t.mesh?.visible && (!t.litFrom || t.litFrom.dot(sun) < Math.cos(Math.PI / 180)),
    )
    if (!draw.length) return
    draw.sort(
      (a, b) =>
        a.bounds.distanceToPoint(camera.position) - b.bounds.distanceToPoint(camera.position),
    )
    try {
      worker ??= new Worker(new URL('./terrain-light.worker.ts', import.meta.url), {
        type: 'module',
      })
    } catch (error) {
      failed = true
      console.warn('Terrain lighting unavailable', error)
      return
    }
    const transfer: ArrayBuffer[] = []
    const fields = [...resident].map(({ id, x, z, size, mesh }) => {
      if (sent.has(id)) return { id, x, z, size }
      const position = mesh!.geometry.getAttribute('position')
      const y = new Float32Array(count)
      for (let i = 0; i < count; i++) y[i] = position.getY(i)
      transfer.push(y.buffer)
      return { id, x, z, size, y }
    })
    sent = new Set(fields.map((f) => f.id))
    const task: LightingRequest = {
      fields,
      draw: draw.map((t) => t.id),
      sun: sun.toArray(),
      modest,
    }
    const done = new Promise<void>((resolve) => {
      finishLight = resolve
    })
    worker.onmessage = ({ data }) => {
      if (!data) {
        joinLight()
        finishLight?.()
        finishLight = undefined
        return
      }
      const tile = draw.find((t) => t.id === data.id)
      if (!tile?.mesh) return
      const attribute = tile.mesh.geometry.getAttribute('exposureSample') as T.BufferAttribute
      const values = attribute.array
      values.set(data.light)
      rim.forEach((k, i) => values.copyWithin(2 * (count + i), 2 * k, 2 * k + 2))
      attribute.needsUpdate = true
      tile.litFrom = sun
    }
    worker.onerror = () => {
      failed = true
      worker?.terminate()
      finishLight?.()
      finishLight = undefined
    }
    worker.postMessage(task, transfer)
    return done
  }
  let pending: Promise<Tile> | undefined
  async function refine(camera: T.PerspectiveCamera) {
    const root = await (pending ??= tree().catch((error) => {
      pending = undefined
      throw error
    }))
    if (!root.mesh) {
      await load(root)
      if (live && root.mesh && !cancel.signal.aborted) {
        renderer.initTexture(limestone)
        await compile(renderer, group, camera)
      }
    }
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
    prepared = true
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
    const lighting = lightTiles(camera)
    if (!live) await lighting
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
      return prepared && resident.size > 0
    },
    dispose() {
      cancel.abort()
      worker?.terminate()
      finishLight?.()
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
  const tiles = terrain(renderer, above.weather.uniforms, modest, reveal, true)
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
