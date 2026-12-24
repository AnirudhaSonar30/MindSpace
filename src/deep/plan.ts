import * as THREE from 'three'
import { track } from '../ocean/orbit.ts'

// The long dive, in the reef's own space: metres, y up, the surface at y = 2.9,
// forward is -z. From the coral channel the way leads past a great coral head,
// across a lagoon of sand and seagrass, through an arch in the reef wall, over
// the edge of the drop-off and down along the wall into open blue, where a far
// ridge shows the same skyline as the mountains above.
const { smoothstep, lerp } = THREE.MathUtils

function wander(x: number, z: number) {
  return Math.sin(x * 1.7 + z * 2.3) * Math.cos(z * 1.9 - x * 0.8) + 0.5 * Math.sin(x * 4.3 - z * 3.1) * Math.cos(z * 4.7 + x * 2.2)
}
// The coral channel where the dive begins: two limestone shelves and a sandy floor.
export function channel(x: number, z: number) {
  const side = Math.abs(x + 0.29 * Math.sin(z * 1.6))
  const ledge = smoothstep(side, 1.15, 5.9)
  return (
    -2.17 - 5.38 * smoothstep(-z, 3.5, 7.2) +
    ledge * (2.57 + 0.83 * Math.sin(z * 1.37 + x) + 0.5 * Math.sin(0.54 * z - 0.9 * x)) +
    0.12 * Math.sin(x * 1.2 + z) * Math.cos(z * 0.85) +
    smoothstep(side, 1.1, 2) * 0.13 * wander(x, z)
  )
}
function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function smooth(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b)
}
function fbm(x: number, z: number, octaves = 4) {
  let sum = 0, size = 0.5, f = 1
  for (let i = 0; i < octaves; i++) { sum += size * smooth(x * f, z * f); f *= 2.03; size *= 0.5 }
  return sum / (1 - 0.5 ** octaves)
}
// Where the edge of the drop-off runs, as a distance along -z.
export const edgeAt = (x: number) => 58 + 1.6 * Math.sin(x * 0.21) + 1.2 * (fbm(x * 0.15, 1) - 0.5)
export const LAGOON = -7.5
// The swim-through: an arch of rock standing in the passage, and the level of its sand.
export const ARCH = { x: 0, z: -47, floor: -7.45 }
function open(x: number, z: number) {
  const n1 = fbm(x * 0.08 + 3, z * 0.08), n2 = fbm(x * 0.45, z * 0.45 + 7)
  let y = LAGOON + 0.9 * (n1 - 0.5) + 0.18 * (n2 - 0.5)
  // Patch reefs close the lagoon in on both sides.
  const side = Math.abs(x + 2.5 * Math.sin(z * 0.07))
  y += (3.6 + 2.2 * fbm(x * 0.11, z * 0.11 + 4)) * smoothstep(side, 13, 24) * (1 - smoothstep(-z, 50, 56))
  // The reef wall across the way, in spurs and grooves, cut by one passage.
  const crest = smoothstep(-z, 40.5, 44.5) * (1 - smoothstep(-z, 50.5, 53.5))
  const spurs = 0.75 + 0.25 * Math.sin(x * 0.85 + 1.3 * fbm(x * 0.3, z * 0.3))
  // Under the arch the passage is cut wider, and its floor is laid a little over
  // the arch's own sand, so that one sand runs through, shaded by the arch.
  const under = 1 - smoothstep(Math.abs(z - ARCH.z), 4.2, 5.6)
  const wide = 2.0 + 2.6 * under
  const passage = smoothstep(Math.abs(x - 0.3 * Math.sin(z * 0.4)), wide, wide + 1.4)
  y += crest * (8.2 + 0.9 * (n2 - 0.5)) * spurs * passage
  const level = 1 - smoothstep(Math.abs(z - ARCH.z), 5.2, 7.5)
  y = lerp(y, ARCH.floor + 0.04, level * (1 - smoothstep(Math.abs(x - ARCH.x), 4.5, 7.5)))
  // The outer terrace leans gently to the edge, rough and grooved across its lip.
  const edge = edgeAt(x), lip = smoothstep(-z, edge - 5, edge - 1.5) * (1 - smoothstep(-z, edge + 1, edge + 3))
  y += lip * (0.35 * Math.sin(x * 1.25 + 1.8 * Math.sin(z * 0.45)) + 0.5 * (fbm(x * 0.9, z * 0.9 + 11) - 0.5))
  y -= 1.6 * smoothstep(-z, 52, edge)
  // Then the wall falls away, in buttresses and gullies that stand further out
  // the deeper they go, with a ledge every ten metres or so.
  const rib = 0.9 * Math.sin(x * 0.78 + 2.2 * fbm(x * 0.2, 3)) + 0.6 * (fbm(x * 0.55, 5) - 0.5)
  const start = edge + 0.4 * rib, end = edge + 5.5 + 1.6 * rib
  const fall = smoothstep(-z, start, end), turn = 2.4 * fbm(x * 0.12, 9)
  const stepped = fall - (0.7 * (Math.sin(Math.PI * 8 * fall + turn) - Math.sin(turn))) / (Math.PI * 8)
  y -= stepped * (40 + 4 * (n1 - 0.5)) + Math.max(0, -z - end) * 0.55
  return y
}
export function ground(x: number, z: number) {
  const k = smoothstep(-z, 6, 11)
  return k <= 0 ? channel(x, z) : k >= 1 ? open(x, z) : lerp(channel(x, z), open(x, z), k)
}

// The camera's way. Keys are [depth, x, y, z] and where it looks, [depth, x, y, z].
// It begins just under the surface, where the eye of the surface lets go, and
// gathers pace gently: slow past the first corals, quicker once the reef opens.
export const WAY_FROM = 0.47
const way = [
  [0.47, -0.15, 2.27, 1.39],
  [0.5, -0.1, 1.85, 1.15],
  [0.53, 0.0, 1.45, 0.85],
  [0.555, 0.0, 1.15, 0.45],
  [0.58, 0.0, 0.84, -0.2],
  [0.62, 0.3, 0.2, -3.0],
  [0.655, 0.6, -1.6, -7.5],
  [0.69, -1.2, -3.4, -12.0],
  [0.72, -0.8, -4.4, -17.5],
  [0.76, 0.2, -5.4, -26.0],
  [0.8, 0.4, -5.7, -36.0],
  [0.82, 0.0, -5.8, -42.0],
  [0.845, 0.0, -5.9, -49.0],
  [0.86, 0.2, -5.3, -54.0],
  [0.875, 1.4, -5.8, -59.2],
  [0.89, 4.0, -8.8, -63.2],
  [0.91, 7.4, -13.6, -65.4],
  [0.94, 14.0, -20.5, -66.5],
  [0.97, 21.0, -26.0, -67.0],
  [1.0, 26.0, -28.5, -68.5],
]
const sight = [
  [0.47, -1.7, 2.4, -8.5],
  [0.5, -1.14, 0.8, -8.74],
  [0.53, -0.51, -0.8, -8.88],
  [0.555, 0.0, -2.11, -9.01],
  [0.58, 0.0, -2.54, -7.45],
  [0.62, 0.6, -3.2, -9.0],
  [0.655, 1.6, -4.2, -14.0],
  [0.69, 1.5, -5.2, -16.5],
  [0.72, 1.0, -6.4, -26.0],
  [0.76, 0.3, -6.6, -36.0],
  [0.8, 0.0, -5.6, -52.0],
  [0.845, 0.0, -6.4, -62.0],
  [0.86, 4.0, -9.5, -68.0],
  [0.875, 12.0, -12.0, -62.5],
  [0.89, 11.0, -21.0, -64.5],
  [0.91, 16.0, -24.0, -66.0],
  [0.94, 24.0, -27.0, -70.0],
  [0.97, 32.0, -28.0, -96.0],
  [1.0, 36.0, -24.0, -110.0],
]
const column = (keys: number[][], i: number) => keys.map((k) => [k[0], k[i]] as [number, number])
const wayKeys = [1, 2, 3].map((i) => column(way, i)), sightKeys = [1, 2, 3].map((i) => column(sight, i))
const ahead = new THREE.Vector3()
export function route(depth: number, at: THREE.Vector3, look: THREE.Vector3) {
  at.set(track(depth, wayKeys[0]), track(depth, wayKeys[1]), track(depth, wayKeys[2]))
  look.set(track(depth, sightKeys[0]), track(depth, sightKeys[1]), track(depth, sightKeys[2]))
  return at
}
// Turn and tilt that face from `at` towards `look`, for a camera in 'YXZ' order.
export function facing(at: THREE.Vector3, look: THREE.Vector3) {
  ahead.subVectors(look, at).normalize()
  return { yaw: Math.atan2(-ahead.x, -ahead.z), pitch: Math.asin(THREE.MathUtils.clamp(ahead.y, -1, 1)) }
}
// How deep the eye is, in metres below the surface, and the old depth that
// looked like it: the water's colours were first tuned on a short dive.
export const SEA_LEVEL = 2.9
export const likeDepth = (metres: number) => track(metres, [[1.1, 0.5], [4, 0.555], [7, 0.65], [12, 0.72], [20, 0.8], [32, 0.86]])

// Pieces of the reef kit: name, x, z, turn, how far they are sunk, scale.
export type Placing = { name: string; x: number; z: number; turn: number; sink: number; scale: number; y?: number; tall?: number }
export const placings: Placing[] = [
  { name: 'bommie', x: 3.2, z: -15.5, turn: 0.6, sink: 0.45, scale: 1 },
  { name: 'pinnacle', x: -9.5, z: -22.5, turn: 2.1, sink: 0.35, scale: 1 },
  { name: 'pillar', x: 2.8, z: -24.5, turn: 0.4, sink: 0.25, scale: 1 },
  { name: 'garden', x: -6.0, z: -27.5, turn: 1.2, sink: 0.3, scale: 1 },
  { name: 'floor', x: -3.0, z: -31.0, turn: 0.3, sink: 0.35, scale: 1 },
  { name: 'barrel', x: 5.0, z: -33.0, turn: 2.6, sink: 0.4, scale: 1 },
  { name: 'mound', x: -8.5, z: -36.5, turn: 0.9, sink: 0.35, scale: 1 },
  { name: 'floor', x: 4.5, z: -39.0, turn: 2.0, sink: 0.35, scale: 1 },
  { name: 'elkhorn', x: -4.0, z: -46.5, turn: 0.2, sink: 0.3, scale: 1 },
  { name: 'elkhorn', x: 5.5, z: -47.5, turn: 2.4, sink: 0.3, scale: 1.1 },
  { name: 'ledge', x: -6.5, z: -55.5, turn: 1.4, sink: 0.4, scale: 1 },
  { name: 'barrel', x: 3.5, z: -55.0, turn: 1.0, sink: 0.4, scale: 0.9 },
  // The arch, a little lower than it was made, so that its crown stays under the crest's.
  { name: 'arch', x: ARCH.x, z: ARCH.z, y: ARCH.floor, turn: 0, sink: 0, scale: 1, tall: 0.9 },
  // Corals gathered round both mouths of the arch.
  { name: 'garden', x: -5.2, z: -41.6, turn: 0.7, sink: 0.35, scale: 0.8 },
  { name: 'pillar', x: 3.9, z: -41.2, turn: 2.2, sink: 0.25, scale: 1 },
  { name: 'barrel', x: 5.6, z: -42.4, turn: 0.3, sink: 0.4, scale: 0.8 },
  { name: 'elkhorn', x: -3.4, z: -53.0, turn: 1.9, sink: 0.3, scale: 1.2 },
  { name: 'garden', x: 4.6, z: -53.4, turn: 2.9, sink: 0.35, scale: 0.9 },
  // Where the way goes over the edge, corals on both sides of it, at the lip.
  { name: 'elkhorn', x: -4.2, z: -55.6, turn: 0.8, sink: 0.3, scale: 1.5 },
  { name: 'garden', x: -7.5, z: -55.0, turn: 2.3, sink: 0.35, scale: 1 },
  { name: 'pillar', x: -2.6, z: -56.2, turn: 1.1, sink: 0.25, scale: 1 },
  { name: 'mound', x: 5.6, z: -57.4, turn: 0.4, sink: 0.4, scale: 0.9 },
  { name: 'elkhorn', x: 5.0, z: -58.6, turn: 2.7, sink: 0.3, scale: 1.3 },
  { name: 'barrel', x: 7.8, z: -57.9, turn: 1.6, sink: 0.4, scale: 1 },
  // and on the spur the way crosses, where the reef is seen closest.
  { name: 'garden', x: 2.8, z: -57.9, turn: 0.6, sink: 0.35, scale: 0.8 },
  { name: 'barrel', x: 3.4, z: -56.2, turn: 2.2, sink: 0.4, scale: 0.7 },
  // Far out, a ridge with the skyline of the mountains above, rising from the deep.
  { name: 'ridge', x: 44, z: -104, y: -80, turn: -0.75, sink: 0, scale: 1.6 },
  // and a second, further out, fainter for the water between.
  { name: 'ridge', x: 10, z: -160, y: -96, turn: 0.35, sink: 0, scale: 2.4 },
]
// Scroll is shared out so that the water gets most of it: the first part of the
// page goes to the surface and the waterline, the rest to the dive. The pace
// bends smoothly between them (a monotone cubic), so scrolling never lurches.
// The dive ends in the sunlit lagoon, before the drop-off: the deep wall beyond
// stays in the world but is no longer on the way.
export const DIVE_END = 0.765
const SHARE: [number, number][] = [[0, 0], [0.133, 0.36], [0.227, 0.47], [0.32, 0.58], [1, DIVE_END]]
const pace = SHARE.map((_, i) => {
  const rise = (j: number) => (SHARE[j + 1][1] - SHARE[j][1]) / (SHARE[j + 1][0] - SHARE[j][0])
  if (i === 0) return rise(0)
  if (i === SHARE.length - 1) return rise(i - 1)
  const a = rise(i - 1), b = rise(i)
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
})
export function depthAtScroll(share: number) {
  const v = Math.min(1, Math.max(0, share))
  let i = 0
  while (i < SHARE.length - 2 && v > SHARE[i + 1][0]) i++
  const [x0, y0] = SHARE[i], [x1, y1] = SHARE[i + 1], h = x1 - x0, u = (v - x0) / h
  const m0 = pace[i] * h, m1 = pace[i + 1] * h
  return y0 + u * (m0 + u * (3 * (y1 - y0) - 2 * m0 - m1 + u * (2 * (y0 - y1) + m0 + m1)))
}
export function scrollAtDepth(depth: number) {
  let lo = 0, hi = 1
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2
    if (depthAtScroll(mid) < depth) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
export const PAGE_SCREENS = 9

// Animals made for the first, short dive, met on this long one: the stretch of
// the way where each is met now, and the stretch of the old dive it was made for.
export type Meeting = { at: [number, number]; was: [number, number] }
export const meetings = {
  school: { at: [0.5, 0.76], was: [0.56, 0.79] },
  spiral: { at: [0.72, 0.81], was: [0.57, 0.769] },
  ray: { at: [0.73, 0.8], was: [0.616, 0.747] },
  pod: { at: [0.88, 0.99], was: [0.77, 0.92] },
  bloom: { at: [0.92, 1.0], was: [0.834, 0.968] },
  dust: { at: [0.62, 0.95], was: [0.61, 0.91] },
} satisfies Record<string, Meeting>
// The old depth an animal lives in while the eye is at `depth` on the long way.
export const met = (m: Meeting, depth: number) => m.was[0] + ((depth - m.at[0]) / (m.at[1] - m.at[0])) * (m.was[1] - m.was[0])
// Where the eye of the old dive was.
export function oldEye(depth: number, out: THREE.Vector3) {
  const travel = depth - 0.65
  return out.set(0, -travel * 12 + 1.58 * Math.exp(-(((depth - 0.831) / 0.089) ** 2)), travel * -7.7 - 3.55 * smoothstep(depth, 0.65, 1))
}
