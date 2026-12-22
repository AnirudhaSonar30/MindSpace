// NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC.
// Yale Bright Star Catalogue, 5th edition. Run with the scratch directory as argv[2].
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const root = resolve(process.argv[2] ?? '/private/tmp/claude-501/s/519473173627/scratchpad')
const require = createRequire(root + '/gt/exr.mjs')
const sharp = require('sharp')
const { EXRLoader } = await import(require.resolve('three/examples/jsm/loaders/EXRLoader.js'))
const source = (name) => readFileSync(root + '/stars/' + name)
const dir = 'public/sky/'
mkdirSync(dir, { recursive: true })
const rad = Math.PI / 180,
  rows = []
for (const line of gunzipSync(source('bsc5.dat.gz')).toString('ascii').split('\n')) {
  const f = (a, b) => line.slice(a - 1, b).trim()
  if (!f(76, 83) || !f(103, 107)) continue
  const mag = +f(103, 107)
  const ra = 15 * rad * (+f(76, 77) + f(78, 79) / 60 + f(80, 83) / 3600)
  const dec = (f(84, 84) === '-' ? -1 : 1) * (+f(85, 86) + f(87, 88) / 60 + f(89, 90) / 3600)
  if (dec <= -43.4 || mag > 6.5) continue
  const bv = Math.max(-0.4, +(f(110, 114) || 0.55))
  const k = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))
  rows.push({ ra, d: dec * rad, mag, k })
}
rows.sort((a, b) => a.mag - b.mag)
const bytes = Buffer.alloc(rows.length * 8)
let seed = 419
rows.forEach(({ ra, d, mag, k }, i) => {
  const x = Math.cos(d) * Math.cos(ra),
    y = Math.cos(d) * Math.sin(ra),
    z = Math.sin(d)
  const n = Math.abs(x) + Math.abs(y) + Math.abs(z)
  function oct(a, b) {
    return Math.round(32767.5 * (1 + (z < 0 ? (a < 0 ? -1 : 1) * (1 - Math.abs(b) / n) : a / n)))
  }
  bytes.writeUInt16LE(oct(x, y), 8 * i)
  bytes.writeUInt16LE(oct(y, x), 8 * i + 2)
  bytes[8 * i + 4] = Math.round(((mag + 1.5) * 255) / 8)
  bytes[8 * i + 5] = Math.round(255 * Math.min(1, Math.max(0, Math.log(k / 2000) / Math.log(20))))
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  bytes[8 * i + 6] = seed >>> 24
})
writeFileSync(dir + 'stars.bin', bytes)
console.log(rows.length, 'stars')
const input = source('milkyway_2020_8k.exr')
const { width, height, data } = new EXRLoader()
  .setDataType(require('three').FloatType)
  .parse(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength))
if (width !== 8192 || height !== 4096) throw Error('Expected 8k')
const stride = data.length / (width * height)
const w = 4400,
  h = 1728,
  pixels = Buffer.alloc(w * h * 3)
// Native texels across the RA wrap. EXRLoader starts in the south.
// Decode linear RGB as .6 * sample^2. Smooth the low-density floor only.
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const i = ((2751 - y) * width + ((4000 + x) % width)) * stride
    const mean =
      (data[i - stride + 1] +
        data[i + stride + 1] +
        data[i + 1 - width * stride] +
        data[i + 1 + width * stride]) *
      0.25
    const weight = Math.min(1, Math.max(0, (mean - 0.009) / 0.035))
    for (let c = 0; c < 3; c++) {
      const j = i + c
      const blur =
        (data[j - stride] +
          data[j + stride] +
          data[j - width * stride] +
          data[j + width * stride] +
          data[j] * 2) /
        6
      pixels[(y * w + x) * 3 + c] = Math.round(
        255 * Math.sqrt(Math.min(1, Math.max(0, (blur + (data[j] - blur) * weight) / 0.6))),
      )
    }
  }
for (const small of [false, true]) {
  const name = small ? 'milkyway-small.webp' : 'milkyway.webp'
  const image = sharp(pixels, { raw: { width: w, height: h, channels: 3 } })
  if (small) image.resize(w / 2)
  let lo = 1,
    hi = 96,
    best
  while (lo <= hi) {
    const quality = (lo + hi) >> 1
    const file = await image.clone().webp({ quality, effort: 5 }).toBuffer()
    if (file.length < (small ? 260000 : 900000)) {
      best = file
      lo = quality + 1
    } else hi = quality - 1
  }
  writeFileSync(dir + name, best)
  console.log(name, best.length, hi)
}
