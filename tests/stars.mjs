import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Matrix3, Vector3 } from 'three'
import { clock } from '../src/sky/clock.ts'
import { skyMatrix, unpackStar } from '../src/sky/stars.ts'
const rad = Math.PI / 180
const c = clock()
c.choose(true, true)
for (let i = 0; i < 300; i++) c.update(0.25)
const s = c.sky
assert(s.starlight > 0.6)
const world = skyMatrix(s.stars, new Matrix3()).transpose()
const bytes = readFileSync('public/sky/stars.bin')
const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
assert.equal(bytes.length, 6871 * 8)
const list = []
for (let i = 0; i < bytes.length / 8; i++) {
  list.push(unpackStar(data, i, new Vector3()))
  if (i) assert(bytes[8 * i + 4] >= bytes[8 * i - 4])
}
for (const [name, ra, dec, b, h] of [
  ['core', 266.4, -28.9, -7.98, 14.08],
  ['Antares', 247.352, -26.432, 9.51, 16.39],
  ['Vega', 279.235, 38.784, -71.58, 72.33],
  ['Altair', 297.696, 8.868, -55.19, 39.12],
  ['Polaris', 37.955, 89.264, -179.32, 46.03],
  ['pole', 0, 90, 180, 46.6],
]) {
  const p = new Vector3(
    Math.cos(ra * rad) * Math.cos(dec * rad),
    Math.sin(ra * rad) * Math.cos(dec * rad),
    Math.sin(dec * rad),
  )
  if (name !== 'core' && name !== 'pole') {
    const i = list.findIndex((q) => p.angleTo(q) < 0.02 * rad)
    assert(i >= 0 && i < 100, name)
    p.copy(list[i])
  }
  p.applyMatrix3(world)
  assert(Math.abs(Math.asin(p.y) / rad - h) < 0.5, name)
  assert(Math.cos(Math.atan2(p.x, -p.z) - b * rad) > Math.cos(0.5 * rad), name)
  if (name === 'Polaris' || name === 'pole') assert(p.z > 0)
}
const v = new Vector3(),
  toSky = new Matrix3()
for (let i = 0; i < 420 * 8; i++) {
  const prev = s.stars,
    light = s.starlight
  c.update(0.25)
  if (!light && !s.starlight) continue
  assert(Math.abs(s.stars - prev - rad / 32) < 1e-9)
  if (i % 20 === 0) {
    skyMatrix(s.stars, toSky)
    for (let b = -60; b <= 60; b += 2)
      for (let h = 0; h <= 62; h += 2) {
        v.set(
          Math.sin(b * rad) * Math.cos(h * rad),
          Math.sin(h * rad),
          -Math.cos(b * rad) * Math.cos(h * rad),
        ).applyMatrix3(toSky)
        const x = 2144 - Math.atan2(v.x, -v.y) * 1303.79729,
          y = 1024 + Math.asin(v.z) * 1303.79729
        assert(x > 0 && x < 4400 && y > 0 && y < 1728)
      }
  }
}
for (const [file, max] of [
  ['milkyway', 900000],
  ['milkyway-small', 260000],
]) {
  const map = readFileSync('public/sky/' + file + '.webp')
  assert.equal(map.toString('ascii', 8, 12), 'WEBP')
  assert(map.length < max)
}
console.log('J2000 positions, sidereal continuity, view coverage and asset budgets passed')
