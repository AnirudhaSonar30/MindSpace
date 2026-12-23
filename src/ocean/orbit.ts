import { Matrix3, Vector3, Vector4 } from 'three'

// The first half of the opening, seen from space: a ball of fire in a disc of
// dust, the crust that closes over it, the rain, a world of water, the land that
// comes up out of it, then the fall towards the sea.
type Key = [time: number, value: number]
// A smooth curve through keys. Flat at both ends, never overshooting.
export function track(t: number, keys: Key[]) {
  const n = keys.length - 1
  if (t <= keys[0][0]) return keys[0][1]
  if (t >= keys[n][0]) return keys[n][1]
  let i = 0
  while (t > keys[i + 1][0]) i++
  const rise = (j: number) => (j < 0 || j >= n ? 0 : (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0]))
  const lean = (j: number) => {
    const a = rise(j - 1), b = rise(j)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, u = (t - t0) / h
  const m0 = lean(i) * h, m1 = lean(i + 1) * h
  return a + u * (m0 + u * (3 * (b - a) - 2 * m0 - m1 + u * (2 * (a - b) + m0 + m1)))
}
const rad = Math.PI / 180
const spot = (lon: number, lat: number, out: Vector3) => out.set(Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad), Math.cos(lat * rad) * Math.cos(lon * rad))

// The film is authored on its own clock and played this much faster: about 16 s.
export const PACE = 1.4
// While anything is still loading, the story waits here, above the world ocean.
export const WATERS = 6.9
// One last stone falls, small and far: longitude, latitude, second.
export const stones = [[-62, 14, 1.5]]
  .map(([lon, lat, at]) => { const v = spot(lon, lat, new Vector3()); return new Vector4(v.x, v.y, v.z, at) })

export function orbit(t: number, held: number, wide: number) {
  const drift = held * (1 - track(t, [[WATERS, 0], [WATERS + 2.6, 1]]))
  const lon = track(t, [[0, -72], [3.6, -44], [6.4, -15], [8, 8], [9.2, 13.2], [10, 13.6]]) - drift * 1.1
  const lat = track(t, [[0, 19], [5.4, 14], [7.2, 24], [8.6, 38.4], [10, 42.6]])
  // Height above the ground in planet radii. Even steps of its logarithm feel like steady speed.
  const height = Math.exp(track(t, [[0, 1.86], [2.4, 1.16], [4.6, 0.52], [6.3, 0.25], [7.2, 0.02], [8.2, -1.25], [9.2, -3.9], [10, -6.2]])) * (1 + 0.62 * wide * (1 - track(t, [[6.4, 0], [8.8, 1]])))
  const pitch = track(t, [[0, 89], [3, 88], [6.4, 87], [7.6, 78], [8.6, 52], [9.4, 26], [10, 11]]) * rad
  const roll = track(t, [[0, -0.34], [5, -0.14], [7.8, 0.02], [9.8, 0]])
  const ground = spot(lon, lat, new Vector3()), east = new Vector3(ground.z, 0, -ground.x).normalize(), north = new Vector3().crossVectors(ground, east)
  const ahead = north.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(ground, -Math.sin(pitch))
  const top = north.clone().multiplyScalar(Math.sin(pitch)).addScaledVector(ground, Math.cos(pitch))
  const right = east.clone().multiplyScalar(Math.cos(roll)).addScaledVector(top, Math.sin(roll))
  top.multiplyScalar(Math.cos(roll)).addScaledVector(east, -Math.sin(roll))
  const r = right, u = top, f = ahead
  // The young sun stands behind the dust. Its light comes round as the rain falls.
  const noon = track(t, [[0, 124], [2.6, 108], [4.4, 46], [6.2, 9], [7.6, -10], [10, -18]]) - drift * 0.55
  return {
    eye: ground.clone().multiplyScalar(1 + height), view: new Matrix3().set(r.x, u.x, f.x, r.y, u.y, f.y, r.z, u.z, f.z),
    sun: spot(noon, track(t, [[0, 9], [4, 13], [9.8, 22]]), new Vector3()),
    // Rain fills the basins, then nearly everything. Later the sea goes down again.
    level: track(t, [[4.1, -7600], [4.9, -4700], [5.8, -900], [6.5, 1900], [7.1, 2500], [8.3, 160], [8.9, 0]]) + 260 * Math.sin(held * 0.5) * Math.min(1, held),
    filling: track(t, [[4.1, 0], [4.6, 1], [8.2, 1], [8.9, 0]]),
    life: track(t, [[7, 0], [8.7, 1]]),
    youth: track(t, [[3.9, 1], [6.5, 0]]),
    cover: track(t, [[2.6, 0], [3.9, 0.9], [4.7, 1.02], [5.9, 0.62], [7.4, 0.66], [8.8, 0.95]]),
    heat: track(t, [[0, 1], [1.7, 0.94], [4.2, 0.26], [5.1, 0]]),
    dust: track(t, [[0, 1.25], [1.4, 1], [4.4, 0]]),
    starry: 1,
  }
}
// The cloud the camera falls through, and what is left of it on the way out.
export const veilAt = (t: number) => track(t, [[8.6, 0], [9.2, 0.42], [9.65, 1], [10, 1], [10.4, 0.42], [10.95, 0]])
