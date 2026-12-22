import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { daylight, eyeOpening, follow } from '../src/surface/atmosphere.ts'

const sky = {
  sun: new Vector3(),
  moon: new Vector3(0, 0.4, Math.sqrt(0.84)),
  moonlight: 0,
  weather: { cumulus: 0, high: 0, grey: 0 },
}
const light = daylight()
function sample(degrees, moonlight = 0) {
  const angle = (degrees * Math.PI) / 180
  sky.sun.set(Math.cos(angle), Math.sin(angle), 0)
  sky.moonlight = moonlight
  return follow(light, sky)
}

let previous = eyeOpening(-90)
for (let i = -8999; i <= 9000; i++) {
  const height = i / 100
  const value = eyeOpening(height)
  assert(value > 0 && value <= previous + 1e-10, 'Exposure increased at ' + height)
  // Even the steepest twilight segment changes by less than 1% per .01 degree.
  assert(previous / value < 1.01, 'Exposure jumped at ' + height)
  previous = value
}
for (const knot of [-9, -7.5, -6, -4, -2, 0, 2, 5, 10, 20, 30]) {
  assert(Math.abs(eyeOpening(knot - 1e-7) / eyeOpening(knot + 1e-7) - 1) < 2e-7)
}
assert(eyeOpening(-9) > eyeOpening(0) && eyeOpening(0) > eyeOpening(30))

for (const cloud of [0, 0.5, 1]) {
  sky.weather = { cumulus: cloud, high: cloud, grey: cloud }
  for (let i = -900; i <= 900; i++) {
    const h = i / 10
    const { key, night } = sample(h)
    if (h < -2.2) assert.deepEqual(key.toArray(), [0, 0, 0])
    const t = Math.max(0, Math.min(1, (-2.5 - h) / 6))
    assert(Math.abs(night - t * t * (3 - 2 * t)) < 1e-12, 'Night blend at ' + h)
    for (const moon of [0, 1]) {
      sample(h, moon)
      for (const [name, c] of Object.entries(light))
        if (c.isColor) {
          for (const channel of c.toArray())
            assert(Number.isFinite(channel) && channel >= 0, name + ' at ' + h)
        }
      if (h < -2.2) {
        assert(light.keyFrom.equals(sky.moon))
        assert(light.key.equals(light.moon))
        if (moon) assert(light.key.r > 0)
      } else if (h > -2.2) assert(light.keyFrom.equals(sky.sun))
    }
  }
}
assert(sample(-2.201, 1).keyFrom.equals(sky.moon))
assert(sample(-2.199, 1).keyFrom.equals(sky.sun))
// Find both last lit elevations without assuming the precise table cutoffs.
let sea, peak
for (let i = 0; i >= -300; i--) {
  const l = sample(i / 100)
  if (l.key.r > 1e-9) sea = i / 100
  if (l.peak.r > 1e-9) peak = i / 100
}
assert(
  peak < sea,
  'Peaks must stay sunlit longer. Last lit elevations were peak ' + peak + '°, sea ' + sea + '°',
)
console.log('Exposure, colours, night blend, moon key and sunset passed')
