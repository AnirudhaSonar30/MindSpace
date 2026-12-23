import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { deepLight } from '../deep/light'
import { ARCH, ground, placings, route, edgeAt } from '../deep/plan'
import type { water } from '../deep/water'
import { phoneMaps } from '../ocean/gentle'
import { decoder } from '../ocean/unpack'

// Scans of living reefs set along the long dive. Each piece comes near, mid and
// far. Its first map is its colour in daylight; the second is the direction of
// its surface in the piece's own space, with how open each place is to the
// bright water above in the alpha.
const vertex = /* glsl */ `
varying vec2 tex;varying vec3 site;varying mat3 turn;
void main(){
  mat4 place=modelMatrix;
#ifdef USE_INSTANCING
  place=modelMatrix*instanceMatrix;
#endif
  tex=uv;vec4 w=place*vec4(position,1.);site=w.xyz;turn=mat3(place);gl_Position=projectionMatrix*viewMatrix*w;
}`
const lit = deepLight.replace(/SHADE_TAPS/g, '4')
// Places closed in from the water above are mostly closed in from the sun too.
const fragment = /* glsl */ `
uniform sampler2D pigment,relief;varying vec2 tex;varying vec3 site;varying mat3 turn;
${lit}
void main(){
  vec4 r=texture2D(relief,tex);
  vec3 n=normalize(turn*(r.rgb*2.-1.));
  gl_FragColor=immerse(texture2D(pigment,tex).rgb,n,site,vec3(0.),0.,shadeAt(site,n)*smoothstep(.1,.5,r.a),mix(.3,1.,r.a));
}`
// The far ridge is lit only by the water around it, and the water hides it more
// slowly than it would by rights, so that its outline can be made out.
const far = /* glsl */ `
uniform sampler2D pigment,relief;varying vec2 tex;varying vec3 site;varying mat3 turn;
${lit}
void main(){
  vec4 r=texture2D(relief,tex);
  vec3 n=normalize(turn*(r.rgb*2.-1.));
  vec3 view=site-cameraPosition;float way=length(view);view/=way;
  vec3 sky=mix(low*.85+wide*.18,high*.80+wide*.45,n.y*.5+.5);
  vec3 c=texture2D(pigment,tex).rgb*sky*mix(.22,1.,r.a);
  vec3 keep=exp(-clarity*way*.62);
  gl_FragColor=vec4(c*keep+openWater(view)*(1.-keep),1.-exp(-way*.16));
}`
const FILES = ['kit-a.glb', 'kit-b.glb', 'kit-c.glb']
const coarse = matchMedia('(pointer:coarse)').matches
// Where the reef grows thick: the lagoon's rims, the reef wall and the outer
// terrace. Each place has its own company of pieces. Gentle ground takes the
// pieces; steep ground takes the scanned wall now and then.
type Ground = { name: string; share: [string, number][]; per: number; bury?: number; inside(x: number, z: number): boolean }
const grounds: Ground[] = [
  { name: 'rims', per: 9, share: [['floor', 0.2], ['mound', 0.25], ['garden', 0.2], ['ledge', 0.15], ['barrel', 0.1], ['pillar', 0.05], ['pinnacle', 0.05]],
    inside: (x, z) => -z > 12 && -z < 42 && Math.abs(Math.abs(x + 2.5 * Math.sin(z * 0.07)) - 19.5) < 7 },
  { name: 'wall', per: 5, share: [['elkhorn', 0.35], ['mound', 0.2], ['garden', 0.15], ['ledge', 0.15], ['barrel', 0.1], ['pillar', 0.05]],
    inside: (x, z) => -z > 39.5 && -z < 54 && x > -32 && x < 40 && !(Math.abs(x - ARCH.x) < 7.8 && Math.abs(z - ARCH.z) < 5) },
  { name: 'terrace', per: 8, share: [['barrel', 0.25], ['garden', 0.25], ['ledge', 0.2], ['mound', 0.2], ['elkhorn', 0.1]],
    inside: (x, z) => -z > 51 && -z < edgeAt(x) - 2.5 && x > -30 && x < 40 },
  // The lip of the drop-off, where the reef grows thickest.
  { name: 'edge', per: 4, bury: 0.7, share: [['elkhorn', 0.3], ['garden', 0.25], ['mound', 0.2], ['ledge', 0.15], ['barrel', 0.1]],
    inside: (x, z) => -z > edgeAt(x) - 2.5 && -z < edgeAt(x) + 0.8 && x > -30 && x < 40 },
]
// Half the greatest breadth of each piece, in metres.
const SIZE: Record<string, number> = { pinnacle: 3.6, elkhorn: 1.2, floor: 7, barrel: 1.5, garden: 2.5, ledge: 3, pillar: 1.3, mound: 2.75, bommie: 3.75, wall: 5.74 }
export function kit(time: { value: number }, night: { value: number }, deep: ReturnType<typeof water>) {
  const group = new THREE.Group(), trash: { dispose(): void }[] = []
  const looks = new Map<string, THREE.ShaderMaterial>()
  const base = import.meta.env.BASE_URL + 'reef/'
  function look(from: THREE.MeshStandardMaterial) {
    const known = looks.get(from.name)
    if (known) return known
    const made = new THREE.ShaderMaterial({
      uniforms: { ...deep.uniforms, time, night, pigment: { value: from.map }, relief: { value: from.normalMap } },
      vertexShader: vertex,
      fragmentShader: from.name === 'ridge' ? far : fragment,
    })
    // Only where the window looks into water; already in light, not screen colour.
    made.stencilWrite = true
    made.stencilRef = 1
    made.stencilFunc = THREE.EqualStencilFunc
    made.userData.linear = true
    looks.set(from.name, made)
    trash.push(made)
    if (from.map) trash.push(from.map)
    if (from.normalMap) trash.push(from.normalMap)
    return made
  }
  let disposed = false
  async function load(yieldWork: () => Promise<void>, pause: () => Promise<void>) {
    const files = []
    for (const file of FILES) {
      await yieldWork()
      if (disposed) return
      try {
        const loader = new GLTFLoader().setMeshoptDecoder(decoder)
        // All eight kit-a maps are 2048 square. Ask the decoder for their
        // first mip directly so the full set needn't coexist during loading.
        const first = file === 'kit-a.glb'
        if (first && (coarse || Math.min(innerWidth, innerHeight) < 560)) loader.register(parser => {
          const images = parser.textureLoader
          if (images instanceof THREE.ImageBitmapLoader) images.setOptions({
            resizeWidth: 1024, resizeHeight: 1024, resizeQuality: 'high', premultiplyAlpha: 'none',
          })
          return { name: 'smallReef' }
        })
        const kit = await loader.loadAsync(base + file)
        await phoneMaps(kit.scene, first ? 1024 : 512)
        files.push(kit)
      } catch (error) { console.warn('Reef section unavailable', file, error) }
    }
    if (disposed) return
    const pieces = new Map<string, THREE.Mesh[]>()
    for (const { scene } of files)
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.material = look(mesh.material as THREE.MeshStandardMaterial)
        trash.push(mesh.geometry)
        mesh.updateMatrix()
        const [name, level] = mesh.name.split('-')
        const list = pieces.get(name) ?? []
        list[level === 'mid' ? 1 : level === 'far' ? 2 : 0] = mesh
        pieces.set(name, list)
      })
    for (const p of placings) {
      const levels = pieces.get(p.name)
      if (!levels) continue
      const lod = new THREE.LOD()
      levels.forEach((mesh, i) => lod.addLevel(mesh.clone(), [0, 16, 42][i] * p.scale))
      lod.position.set(p.x, (p.y ?? ground(p.x, p.z)) - p.sink, p.z)
      lod.rotation.y = p.turn
      lod.scale.set(p.scale, p.scale * (p.tall ?? 1), p.scale)
      group.add(lod)
    }
    await scatter(pieces, pause)
  }
  // Many more pieces, turned and sized at random, kept out of the camera's way.
  // The way never leaves its line, so each is drawn in the detail it will be
  // seen at from there: near, middle or far.
  async function scatter(pieces: Map<string, THREE.Mesh[]>, pause: () => Promise<void>) {
    let seed = 7919
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const way: THREE.Vector3[] = [], look = new THREE.Vector3()
    for (let i = 0; i <= 300; i++) way.push(route(0.58 + (i / 300) * 0.42, new THREE.Vector3(), look).clone())
    // Hundreds of placement probes share this path. Avoid a new 301-entry
    // array and hundreds of square roots at every probe.
    function nearest(p: THREE.Vector3) {
      let best = Infinity
      for (const w of way) best = Math.min(best, w.distanceToSquared(p))
      return Math.sqrt(best)
    }
    const lists = new Map<string, THREE.Matrix4[]>()
    const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), side = new THREE.Vector3(), across = new THREE.Vector3()
    const at = new THREE.Vector3(), foot = new THREE.Vector3(), probe = new THREE.Vector3()
    const q = new THREE.Quaternion(), spin = new THREE.Quaternion(), size = new THREE.Vector3(), m = new THREE.Matrix4()
    const euler = new THREE.Euler(0, 0, 0, 'YXZ')
    function keep(name: string, level: number, matrix: THREE.Matrix4) {
      const key = name + ':' + level, list = lists.get(key) ?? []
      list.push(matrix.clone())
      lists.set(key, list)
    }
    // The ground's lean over the whole foot of a piece.
    function lean(x: number, z: number, reach: number) {
      return normal.set(ground(x - reach, z) - ground(x + reach, z), 2 * reach, ground(x, z - reach) - ground(x, z + reach)).normalize()
    }
    // A scanned wall set into steep ground, lying along it with its front a
    // little proud of the place `face`, which looks out along `outward`.
    function wall(face: THREE.Vector3, outward: THREE.Vector3, scale: number) {
      if (!pieces.get('wall')) return
      const F = face.clone(), O = outward.clone().normalize()
      euler.set(-Math.asin(THREE.MathUtils.clamp(O.y, -1, 1)) + (rand() - 0.5) * 0.12, Math.atan2(O.x, O.z) + (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.15)
      q.setFromEuler(euler)
      const lift = new THREE.Vector3(0, 1, 0).applyQuaternion(q), breadth = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
      const front = F.clone().addScaledVector(O, 1.2)
      // Kept clear of the way over its whole front.
      for (const i of [-1, 0, 1])
        for (const j of [-1, 0, 1])
          if (nearest(probe.copy(front).addScaledVector(breadth, i * 5 * scale).addScaledVector(lift, j * 3.5 * scale)) < 2.6) return
      foot.copy(F).sub(probe.set(0, 4, 1.23).multiplyScalar(scale).applyQuaternion(q))
      const passing = nearest(front)
      keep('wall', passing < 10 && !coarse ? 0 : passing < 26 ? 1 : 2, m.compose(foot, q, size.setScalar(scale)))
    }
    for (const g of grounds) {
      const cell = Math.sqrt(g.per * (coarse ? 2 : 1))
      for (let x = -34; x < 42; x += cell) {
        await pause()
        if (disposed) return
        for (let z = -10; z > -66; z -= cell) {
          const px = x + (rand() - 0.5) * cell, pz = z + (rand() - 0.5) * cell
          if (!g.inside(px, pz)) continue
          let pick = rand(), name = g.share[0][0]
          for (const [n, w] of g.share) { pick -= w; if (pick <= 0) { name = n; break } }
          const scale = 0.6 + rand() * 0.7, radius = SIZE[name] * scale
          lean(px, pz, Math.max(0.4, radius * 0.6))
          at.set(px, ground(px, pz), pz)
          if (normal.y < 0.6) {
            if (rand() < 0.14) wall(at, normal, 0.5 + rand() * 0.35)
            continue
          }
          if (normal.y < 0.79) continue
          const levels = pieces.get(name)
          if (!levels) continue
          // Laid along the ground, then sunk until no part of its rim stands clear.
          side.set(1, 0, 0).cross(normal).normalize()
          across.crossVectors(normal, side)
          let gap = 0
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2
            foot.copy(at).addScaledVector(side, Math.cos(a) * radius * 0.85).addScaledVector(across, Math.sin(a) * radius * 0.85)
            gap = Math.max(gap, foot.y - ground(foot.x, foot.z))
          }
          const sink = gap + radius * 0.12
          if (sink > radius * (g.bury ?? 0.45)) continue
          probe.copy(at).addScaledVector(normal, radius * 0.4)
          const passing = nearest(probe)
          if (passing < 2.4 + radius * 0.8) continue
          q.setFromUnitVectors(up, normal).multiply(spin.setFromAxisAngle(up, rand() * 6.283))
          at.addScaledVector(normal, -sink)
          keep(name, passing < 8 && !coarse ? 0 : passing < 18 ? 1 : 2, m.compose(at, q, size.setScalar(scale)))
        }
      }
    }
    for (const [key, list] of lists) {
      await pause()
      if (disposed) return
      const [name, level] = key.split(':'), mesh = pieces.get(name)?.[Number(level)]
      if (!mesh) continue
      const many = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length)
      list.forEach((placed, i) => many.setMatrixAt(i, placed.multiply(mesh.matrix)))
      many.computeBoundingSphere()
      group.add(many)
    }
  }
  return { group, load, dispose() { disposed = true; for (const t of trash) t.dispose() } }
}
