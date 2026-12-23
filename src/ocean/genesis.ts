import { MathUtils } from 'three'
import { track, WATERS } from './orbit'
const { smoothstep } = MathUtils

// The opening, in one unbroken shot, is also the loading screen. A ball of fire
// cools, rain fills its low places, and the camera falls through cloud into a
// warm sea, where a reef is living; then the sea floor rises and carries it up
// to become the Dolomites. The weather breaks, forests return, the water settles.
// This is what happened: those peaks were a reef 240 million years ago.
const SPACE = 2.8
export { PACE } from './orbit'
export const LENGTH = 19.5 + SPACE
// The camera leaves space inside the cloud.
export const LANDFALL = 7.1 + SPACE
export const lines = [
  { from: 0.7, to: 3.3, text: 'In the beginning, fire.' },
  { from: 4.0, to: 6.4, text: 'Then rain, filling the low places.' },
  { from: 6.9, to: 8.9, text: 'A world of water. Slowly, land.' },
  { from: 11.6, to: 13.9, text: 'In the warm sea, life built a reef.' },
  { from: 15.2, to: 18.0, text: 'Then the sea floor rose into the light.' },
  { from: 19.0, to: 21.9, text: 'All that time, to make this morning.' },
]
// Years before today. The numbers fall through ten digits to none.
const ages: [number, number][] = [[0, 4.54e9], [3.4, 4.46e9], [4.4, 4.39e9], [WATERS, 3.1e9]]
export function years(t: number, held: number) {
  // Most of the Earth's story was ocean, so waiting for the sea to load fits there.
  const waited = 6.2e8 + 2.48e9 * Math.exp(-held / 11)
  if (t <= WATERS) return t < 4.4 || !held ? Math.exp(track(t, ages.map(([a, b]) => [a, Math.log(b)]))) : waited
  return Math.exp(track(t, [[WATERS, Math.log(waited)], [LANDFALL, Math.log(2.6e8)], [11.8, Math.log(2.4e8)], [13.9, Math.log(2.2e8)], [16.2, Math.log(3.4e7)], [18, Math.log(2.2e6)], [19.6, Math.log(21000)], [20.8, Math.log(1100)], [21.7, Math.log(24)], [LENGTH, Math.log(0.4)]]))
}
// The same moment on the film's own clock, which starts after the space.
const LAND = LANDFALL - SPACE
export function genesis(seconds: number) {
  const t = seconds - SPACE
  const surge = smoothstep(t, 10.5, 12.6) * (1 - smoothstep(t, 14.6, 18))
  const settled = smoothstep(t, 13.2, 18.6)
  return {
    // Same scale as scrolling: .555 is the reef, 0 is the open air.
    depth: track(t, [[8.32, 0], [8.8, 0.34], [9.4, 0.545], [10.2, 0.554], [10.95, 0.546], [11.95, 0.3], [12.5, 0]]),
    form: Math.min(1, Math.max(0, (t - 11.1) / 5.9)),
    // Fair weather for the fall; dark sky with a gap of light for the rising.
    tempest: track(t, [[10.5, 0], [11.9, 1], [13.5, 1], [15.6, 0]]),
    storm: 1 + 1.1 * surge,
    tremble: 0,
    // Ages pass while we look at the reef. Then, over the new land, the sun comes up.
    sun: t < 11.4 ? 1 - smoothstep(t, 10.1, 11.3) : smoothstep(Math.max(0, (t - 13.4) / 6.1) ** 1.35, 0, 1),
    green: track(t, [[15.2, 0], [18.4, 1]]),
    settle: smoothstep(t, 18.7, 19.35),
    // Where the camera is, in metres from its resting place.
    x: -520 * (1 - settled),
    y: t < 9 ? 1500 * Math.pow(Math.max(0, 1 - (t - LAND) / (8.5 - LAND)), 1.7) : 34 * track(t, [[12, 0], [14.4, 1], [15.4, 0.94], [18.7, 0]]),
    z: 640 * (1 - settled),
    pitch: t < 9 ? track(t, [[7, -0.52], [8.1, -0.34], [8.5, -0.16]]) : track(t, [[12.2, 0.03], [13.4, 0.05], [15.6, 0.045], [18.7, 0]]),
    turn: t < 9 ? 0 : -0.085 * (1 - settled),
    zoom: t < 9 ? 6 : track(t, [[12, -8], [14.4, -15], [15.2, -14.5], [18.8, 0]]),
  }
}
