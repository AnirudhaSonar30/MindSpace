// Run with Node 22.13+ using node --experimental-strip-types tests/motion.mjs
import { Vector2, Vector3 } from 'three'
import { disturbance } from '../src/ocean/disturbance.ts'
import { passage } from '../src/ocean/passage.ts'
import assert from 'node:assert/strict'
import { driftDepth } from '../src/ocean/drift.ts'
import { stops, railProgress } from '../src/ocean/route.ts'
import { wakeField } from '../src/ocean/wake.ts'

for (const [index, stop] of stops.entries()) {
  assert.equal(railProgress(stop.depth), index / (stops.length - 1))
}
let speed = 0
for (let ms = 1; ms <= 192000; ms++) {
  const t = ms / 1000
  const d = driftDepth(t)
  const velocity = (d - driftDepth((ms - 1) / 1000)) * 1000
  assert(d >= 0 && d <= 1)
  assert((ms - 1) % 96000 < 72000 ? velocity > 0 : velocity < 0)
  assert(Math.abs(velocity - speed) < 0.0001, 'camera speed jumped at ' + t)
  speed = velocity
}

function pulse(hz, aspect) {
  const wake = wakeField()
  wake.resize(aspect)
  wake.disturb(0.5, 0.5, true)
  for (let i = 0; i < hz / 2; i++) wake.update(1 / hz)
  const bytes = wake.field.value.image.data.slice()
  assert(bytes.some((x) => x > 128) && bytes.some((x) => x < 128))
  wake.update(0)
  assert.deepEqual(wake.field.value.image.data, bytes, 'paused ripples moved')
  for (let i = 0; i < 4 * hz; i++) wake.update(1 / hz)
  assert.equal(wake.wakeAmount.value, 0)
  wake.dispose()
  return bytes
}
for (const aspect of [0.46, 1.6]) {
  const normal = pulse(60, aspect)
  assert.deepEqual(normal, pulse(30, aspect))
  assert.deepEqual(normal, pulse(120, aspect))
}
console.log('Two drift cycles and six fixed-step ripple simulations passed')

for (const hz of [15, 30, 60, 120]) {
  const camera = passage()
  let value = 0
  for (const dest of [1, 0.4, 0.555, 0.834, 0.65, 0]) {
    for (let i = 0; i < 8 * hz; i++) {
      const next = camera.advance(value, dest, 1 / hz)
      assert(next >= 0 && next <= 1)
      assert(Math.abs(next - value) * hz <= 0.293)
      value = next
    }
    assert.equal(value, dest)
  }
}
console.log('Camera motion passed at 15, 30, 60 and 120 Hz')

// A screen-centre tap hits the same water plane in every bearing.
// Once launched, the centre stays put even when the camera flies on.
const origin = new Vector3(2, 3, 1)
const horizon = new Vector2(0, 0.5)
const clock = { value: 0 }
const rings = disturbance(origin, horizon, { value: 0 }, clock, () => 0)
assert(!rings.hit(0.5, 0.7, 1.5, true))
for (let i = 0; i < 8; i++) {
  horizon.x = (i * Math.PI) / 4
  clock.value += 0.1
  assert(rings.hit(0.5, 0.25, 1.5, true))
  const hit = rings.impulses[i]
  assert(Math.abs(hit.x - (2 - 4 * Math.sin(horizon.x))) < 0.01)
  assert(Math.abs(hit.y - (3 + 4 * Math.cos(horizon.x))) < 0.01)
}
const site = rings.impulses[0].clone()
origin.x += 19
clock.value += 1
rings.update()
assert(rings.impulses[0].equals(site))
assert.equal(rings.strength.value, 1)
clock.value += 5
rings.update()
assert.equal(rings.strength.value, 0)
console.log('Water contact and world-space ripple lifetime passed')
