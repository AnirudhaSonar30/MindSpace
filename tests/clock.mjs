import assert from 'node:assert/strict'
import { RISE, SET, sunAt, alongArc, turnAt } from '../src/sky/arc.ts'
import { clock } from '../src/sky/clock.ts'

const deg = 180 / Math.PI
const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`)
const bearing = ([x, , z]) => Math.atan2(x, -z) * deg
const delta = (a, b, p = 1) => a - b - p * Math.round((a - b) / p)
near(bearing(sunAt(RISE, [])), 33)
near(bearing(sunAt(SET, [])), -112, 1)
near(Math.asin(sunAt(0.5, [])[1]) * deg, 45)
for (let i = 0; i <= 100; i++) near(alongArc(turnAt(i / 100)), i / 100)
const parts = [
  'dawn',
  'morning',
  'noon',
  'afternoon',
  'golden hour',
  'sunset',
  'blue hour',
  'night',
  'midnight',
  'first light',
]
for (const p of parts) {
  const c = clock()
  c.seek(p)
  assert.equal(c.sky.part, p)
}
function numbers(s) {
  const w = s.weather
  return [
    ...s.sun,
    ...s.moon,
    s.moonlight,
    s.day,
    s.turn,
    s.stars,
    s.hour,
    w.cumulus,
    w.high,
    w.grey,
    w.rain,
    w.mist,
    w.wind,
    w.bow,
    s.starlight,
  ]
}
const labels =
  'sx sy sz mx my mz moonlight day turn stars hour cumulus high grey rain mist wind bow starlight'.split(
    ' ',
  )
for (const hz of [60, 30]) {
  const peaks = labels.map(() => 0)
  for (const night of [false, true]) {
    const c = clock(3),
      other = clock(3)
    c.choose(night, true)
    other.choose(night, true)
    const s = c.sky,
      w = s.weather
    let prev = numbers(s),
      last = -500,
      wet = false,
      count = 0
    for (let i = 1; i <= (night ? 3 * 420 : 7 * 450) * hz; i++) {
      c.update(1 / hz)
      other.update(1 / hz)
      const v = numbers(s)
      for (let j = 0; j < v.length; j++) {
        if (j === 9 && !v.at(-1) && !prev.at(-1)) continue
        const diff =
          j === 8 ? delta(v[j], prev[j]) : j === 10 ? delta(v[j], prev[j], 24) : v[j] - prev[j]
        peaks[j] = Math.max(peaks[j], Math.abs(diff) * hz)
        if (j >= 11) assert.ok(v[j] >= 0 && v[j] <= 1)
      }
      prev = v
      if (i % hz === 0) assert.deepEqual(c.sky, other.sky)
      near(s.sun.length(), 1)
      near(s.moon.length(), 1)
      const e = Math.asin(s.sun.y) * deg
      assert.ok(night ? e <= -4 : e >= -6.500001)
      if (w.bow > 0) assert.ok(e > 4 && e < 38 && Math.abs(bearing(s.sun)) > 95)
      if (w.rain > 0) {
        if (!wet) {
          assert.ok(i / hz >= 100 && i / hz - last >= 360)
          last = i / hz
          count++
        }
        assert.ok(i / hz - last <= 75)
      }
      wet = w.rain > 0
    }
    assert.ok(night ? count === 0 : count > 0)
  }
  console.log(hz + ' Hz max/s', peaks.map((x, i) => labels[i] + '=' + x.toFixed(5)).join(' '))
  peaks.forEach((x, i) =>
    assert.ok(
      x <
        [
          0.09, 0.03, 0.09, 0.04, 0.03, 0.04, 0.05, 0.035, 0.012, 0.003, 0.28, 0.09, 0.09, 0.09,
          0.11, 0.09, 0.09, 0.2, 0.15,
        ][i],
      labels[i] + ' ' + x,
    ),
  )
}
function run(c, s) {
  for (let i = 0; i < 4 * s; i++) c.update(0.25)
}
for (const night of [false, true])
  for (let i = 0; i < 12; i++) {
    const c = clock()
    c.choose(night, true)
    run(c, i * (night ? 35 : 37.5))
    const v = numbers(c.sky)
    c.choose(!night)
    numbers(c.sky).forEach((x, j) => near(x, v[j]))
    for (let k = 0; k < 540; k++) {
      const before = c.sky.sun.clone()
      c.update(1 / 60)
      assert.ok(before.distanceTo(c.sky.sun) < 0.025)
    }
    near(c.sky.turn, night ? clock().sky.turn : 0)
  }
const c = clock(),
  d = clock()
c.update(0)
assert.deepEqual(c.sky, d.sky)
c.update(600)
d.update(0.25)
assert.deepEqual(c.sky, d.sky)
// The sunrise of the opening: from just below the sea, always forward, to morning.
{
  const a = clock(), morning = a.sky.turn
  a.rise(0)
  assert.ok(a.sky.sun.y < 0 && a.sky.sun.y > -0.09)
  assert.ok(Math.abs(bearing(a.sky.sun.toArray()) - 33) < 8)
  let last = a.sky.turn
  for (let i = 1; i <= 100; i++) {
    a.rise(i / 100)
    assert.ok(a.sky.turn > last && a.sky.starlight === 0)
    last = a.sky.turn
  }
  near(last, morning)
  a.update(1 / 60)
  assert.ok(a.sky.turn > morning && a.sky.part === 'morning')
}
for (const release of [false, null]) {
  c.rain(true)
  run(c, 12)
  near(c.sky.weather.rain, 1)
  run(c, 400)
  near(c.sky.weather.rain, 1)
  c.rain(release)
  run(c, 12)
  near(c.sky.weather.rain, 0)
  assert.equal(c.sky.weather.name, 'clearing')
  c.seek('golden hour')
  near(c.sky.weather.bow, 1)
}
console.log('arc, laps, determinism, pause, 24 switches, arrival and weather passed')
const front = clock()
front.rain(true)
run(front, 0.75)
assert.ok(front.sky.weather.wind > 0.28)
near(front.sky.weather.high, 0.24)
run(front, 3.25)
assert.ok(front.sky.weather.high > 0.24)
near(front.sky.weather.rain, 0)
run(front, 8)
front.rain(null)
run(front, 8)
assert.ok(front.sky.weather.mist > 0.26)
const story = clock()
story.seek('dawn')
let since = 0
const names = ['fair']
for (let i = 1; i <= 4000 && names.length < 8; i++) {
  story.update(0.25)
  const last = names.at(-1)
  if (story.sky.weather.name !== last) {
    const duration = i / 4 - since
    assert.ok(last === 'rain' ? duration === 40 : duration >= 80 && duration <= 140.25)
    since = i / 4
    names.push(story.sky.weather.name)
  }
}
assert.deepEqual(names, [
  'fair',
  'high cloud',
  'grey',
  'drizzle',
  'rain',
  'clearing',
  'fair',
  'clear',
])
console.log('wind, cloud, rain, mist and forecast order passed')
