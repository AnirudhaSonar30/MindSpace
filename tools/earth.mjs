// Prepares the planet for the opening from NASA Blue Marble (July 2004) colour,
// GEBCO land and sea-floor heights, and a composite of real clouds.
// Run from a folder that has `sharp`: node tools/earth.mjs <folder of downloads> <out>
// Sources: assets.science.nasa.gov (Blue Marble Next Generation, public domain),
// solarsystemscope.com/textures (clouds, CC BY 4.0).
import sharp from 'sharp'
import fs from 'node:fs'
const [dir, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true })
// Only the half of the world the camera sees: 100 W to 110 E, 70 S to 85 N.
const W0 = -100, W1 = 110, N0 = 85, S0 = -70
const cut = (w, h) => ({ left: Math.round(((W0 + 180) / 360) * w), top: Math.round(((90 - N0) / 180) * h), width: Math.round(((W1 - W0) / 360) * w), height: Math.round(((N0 - S0) / 180) * h) })
const big = { limitInputPixels: false }
const size = { width: 4096, height: Math.round((4096 * (N0 - S0)) / (W1 - W0)) }
const say = (n) => console.log(n, (fs.statSync(`${out}/${n}`).size / 1024) | 0, 'KB')
async function colour() {
  const c = await sharp(`${dir}/colour.jpg`, big).extract(cut(21600, 10800)).resize({ ...size, fit: 'fill' }).raw().toBuffer({ resolveWithObject: true })
  const raw = { raw: { width: c.info.width, height: c.info.height, channels: c.info.channels } }
  await sharp(c.data, raw).webp({ quality: 84, smartSubsample: true, effort: 5 }).toFile(`${out}/colour.webp`)
  await sharp(c.data, raw).resize(2048).webp({ quality: 82, effort: 5 }).toFile(`${out}/colour-small.webp`)
  say('colour.webp'); say('colour-small.webp')
}
// Europe at four times that detail, for the fall.
async function near() {
  const px = 21600 / 90, lon = [-4, 32], lat = [58, 32], b = { left: 0, top: Math.round((90 - lat[0]) * px), width: Math.round(lon[1] * px), height: Math.round((lat[0] - lat[1]) * px) }
  // The western strip comes from the world map, whose detail is a quarter.
  const W = 3072, H = Math.round((W * (lat[0] - lat[1])) / (lon[1] - lon[0]))
  const east = await sharp(`${dir}/near.jpg`, big).extract(b).resize(Math.round((W * lon[1]) / (lon[1] - lon[0])), H, { fit: 'fill' }).png().toBuffer()
  const w = W - Math.round((W * lon[1]) / (lon[1] - lon[0]))
  const west = await sharp(`${dir}/colour.jpg`, big).extract({ left: Math.round((176 / 360) * 21600), top: Math.round((32 / 180) * 10800), width: 240, height: Math.round((26 / 180) * 10800) }).resize(w, H, { fit: 'fill' }).png().toBuffer()
  await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } }).composite([{ input: west, left: 0, top: 0 }, { input: east, left: w, top: 0 }]).webp({ quality: 82, smartSubsample: true, effort: 5 }).toFile(`${out}/near.webp`)
  say('near.webp')
}
// Height in one strip, slope east and slope north in two more.
async function shape() {
  const get = async (n) => sharp(`${dir}/${n}.tif`, big).extract(cut(5400, 2700)).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true })
  const [land, sea] = await Promise.all([get('elev'), get('bath')]), { width: w, height: h } = land.info
  const z = new Float32Array(w * h), ch = land.info.channels, cs = sea.info.channels
  for (let i = 0; i < w * h; i++) z[i] = sea.data[i * cs] < 255 && land.data[i * ch] === 0 ? (sea.data[i * cs] / 255 - 1) * 8000 : (land.data[i * ch] / 255) * 6400
  // Soften the eight-bit steps before taking slopes.
  let s = z; for (let k = 0; k < 2; k++) { const t = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0, n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = Math.min(w - 1, Math.max(0, x + i)), Y = Math.min(h - 1, Math.max(0, y + j)), q = 4 >> (Math.abs(i) + Math.abs(j)); a += s[Y * w + X] * q; n += q } t[y * w + x] = a / n } s = t }
  const strip = [0, 1, 2].map(() => Buffer.alloc(w * h)), cell = (40075000 * (W1 - W0)) / 360 / w
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, lat = ((N0 - ((y + .5) / h) * (N0 - S0)) * Math.PI) / 180
    const ex = (s[y * w + Math.min(w - 1, x + 1)] - s[y * w + Math.max(0, x - 1)]) / (2 * cell * Math.max(.2, Math.cos(lat))), ny = (s[Math.max(0, y - 1) * w + x] - s[Math.min(h - 1, y + 1) * w + x]) / (2 * cell)
    const v = s[k], soft = (g) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * Math.tanh(g * 22))))
    // Most of the steps go to the sea floor, where water will creep uphill.
    strip[0][k] = Math.round(v < 0 ? 204 * (1 + Math.max(-8000, v) / 8000) : 204 + 51 * Math.sqrt(Math.min(1, v / 6400)))
    strip[1][k] = soft(ex); strip[2][k] = soft(ny)
  }
  for (const [name, W, quality] of [['shape', 2200, 82], ['shape-small', 1400, 80]]) {
    const H = Math.round((W * h) / w)
    const parts = await Promise.all(strip.map((b) => sharp(b, { raw: { width: w, height: h, channels: 1 } }).resize(W, H, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer()))
    await sharp(Buffer.concat(parts), { raw: { width: W, height: H * 3, channels: 1 } }).webp({ quality, effort: 5 }).toFile(`${out}/${name}.webp`)
  }
  console.log(w, h); say('shape.webp'); say('shape-small.webp')
}
async function clouds() {
  const c = await sharp(`${dir}/sss.jpg`, big).extract(cut(8192, 4096)).resize({ ...size, fit: 'fill' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true })
  const raw = { raw: { width: c.info.width, height: c.info.height, channels: c.info.channels } }
  await sharp(c.data, raw).webp({ quality: 76, effort: 5 }).toFile(`${out}/clouds.webp`)
  await sharp(c.data, raw).resize(2048).webp({ quality: 76, effort: 5 }).toFile(`${out}/clouds-small.webp`)
  say('clouds.webp'); say('clouds-small.webp')
}
await Promise.all([colour(), near(), shape(), clouds()])
