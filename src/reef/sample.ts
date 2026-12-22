import * as THREE from 'three'
import { ground, LAGOON, placings } from '../deep/plan.ts'
const { lerp, smoothstep } = THREE.MathUtils
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  const u = smoothstep(x - i, 0, 1), v = smoothstep(z - j, 0, 1)
  function hash(a: number, b: number) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}

// Broad beds break into smaller tufts at their margins. Jitter one root per cell.
function meadow(coarse: boolean, random: () => number) {
  const roots: THREE.Vector3[] = []
  const spacing = coarse ? .37 : .215, slope = Math.tan(14.8 * Math.PI / 180)
  const cols = Math.ceil(30 / spacing), rows = Math.ceil(24 / spacing)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = -15 + (i + .1 + .8 * random()) * 30 / cols
    const z = -17 - (j + .1 + .8 * random()) * 24 / rows
    const bed = .68 * noise(x / 4, z / 4) + .23 * noise(x / 1.35, z / 1.35) + .09 * noise(x * 2, z * 2)
    if (random() > smoothstep(bed, .35, .55)) continue
    if (placings.some(p => (x-p.x)**2 + (z-p.z)**2 < (2.2*p.scale+.4)**2)) continue
    const y = ground(x,z)
    if (Math.abs(y - LAGOON) > .6) continue
    const dx = ground(x+.03,z) - ground(x-.03,z), dz = ground(x,z+.03) - ground(x,z-.03)
    if (Math.hypot(dx,dz) < .06 * slope) roots.push(new THREE.Vector3(x,y,z))
  }
  return roots
}

// Each blade starts upright and curves away from the shared root. Store its
// transverse axis and rise so the normal can follow the moving tip.
function tuft(count: number, random: () => number) {
  const positions: number[] = [], axes: number[] = [], uv: number[] = [], indices: number[] = []
  for (let i=0; i<count; i++) {
    const angle = i * 2.4 + .35 * random(), c = Math.cos(angle), s = Math.sin(angle)
    const height = .39 - .12 * i / (count-1), lean = height * (.12 + .45 * i / (count-1))
    const half = .0095 + .001 * random(), base = positions.length / 3
    for (let j=0; j<=3; j++) {
      const t = j/3, d = lean * t*t
      for (const side of [-1,1]) {
        positions.push(c*d - s*side*half, height*t, s*d + c*side*half)
        axes.push(-s*half, height, c*half, i)
        uv.push(side,t)
      }
      if (j===3) break
      const k = base + 2*j
      indices.push(k,k+2,k+1,k+1,k+2,k+3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('axis',new THREE.Float32BufferAttribute(axes,4))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  return geometry
}


export function sample(coarse: boolean) {
  const elevation = ground
  const across = coarse ? 110 : 200
  const bottom = new THREE.PlaneGeometry(29, 14.5, across, Math.round(across * 0.58))
  bottom.rotateX(-Math.PI / 2)
  bottom.translate(0, 0, -4.75)
  const v = bottom.getAttribute('position')
  for (let i = 0; i < v.count; i++) v.setY(i, elevation(v.getX(i), v.getZ(i)))
  bottom.computeVertexNormals()
  const step = coarse ? 0.5 : 0.3, rows = [-100], columns = Math.round(82 / step)
  while (rows[rows.length - 1] < -12) {
    const z = rows[rows.length - 1]
    rows.push(Math.min(-12, z + step / (1 + 3 * smoothstep(-z, 53, 55.5) * (1 - smoothstep(-z, 67.5, 70)))))
  }
  const open = new THREE.PlaneGeometry(82, 88, columns, rows.length - 1)
  open.rotateX(-Math.PI / 2)
  open.translate(5, 0, -56)
  const o = open.getAttribute('position')
  for (let i = 0; i < o.count; i++) {
    const z = rows[Math.floor(i / (columns + 1))]
    o.setZ(i, z)
    o.setY(i, elevation(o.getX(i), z))
  }
  open.computeVertexNormals()
  let seed = 1747
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const roots = meadow(coarse, random), blades = coarse ? 5 : 6
  const count = Math.min(roots.length, Math.floor((coarse ? 70000 : 260000)/(6*blades)))
  const geometry = tuft(blades,random)
  const variety = new THREE.InstancedBufferAttribute(new Float32Array(count*2),2)
  geometry.setAttribute('variety',variety)
  const matrices = new Float32Array(count*16)
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3()
  for (let i=0; i<count; i++) {
    const j = i + Math.floor(random()*(roots.length-i))
    const root = roots[j]
    roots[j] = roots[i]
    const spread = .86 + .36 * random()
    scale.set(spread,.70 + .38 * random(),spread)
    matrix.makeRotationY(random()*Math.PI*2).scale(scale).setPosition(root)
    matrix.toArray(matrices,i*16)
    variety.setXY(i,(random()-.5)*.52,random())
  }

  const data = (g: THREE.BufferGeometry, key: string) => g.getAttribute(key).array as Float32Array
  return {
    bottom: data(bottom,'position'), bottomNormals: data(bottom,'normal'),
    open: data(open,'position'), openNormals: data(open,'normal'),
    matrices, variety: variety.array as Float32Array,
    positions: data(geometry,'position'), axes: data(geometry,'axis'), uv: data(geometry,'uv'),
    indices: geometry.index!.array as Uint16Array,
  }
}
export type Samples = ReturnType<typeof sample>
