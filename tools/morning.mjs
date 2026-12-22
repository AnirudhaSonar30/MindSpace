// Encode the upper half of an 8K Poly Haven panorama as a compact log-light WebP.
// Usage: node tools/morning.mjs kloofendal_48d_partly_cloudy_puresky_8k.hdr public   (needs: npm i sharp)
// Source: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky (CC0)
import fs from 'node:fs'
import sharp from 'sharp'
const [file, out] = process.argv.slice(2), b = fs.readFileSync(file)
let at = b.indexOf('\n\n') + 2; const end = b.indexOf(10, at), [, h0, w] = /-Y (\d+) \+X (\d+)/.exec(b.toString('latin1', at, end)).map(Number)
at = end + 1
const h = h0 / 2, sun = Math.round(2437 / 4096 * w), px = Buffer.alloc(w * h * 3), row = new Uint8Array(w * 4)
for (let y = 0; y < h; y++) {
  at += 4 // run-length header: 2, 2, width
  for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { const n = b[at++]; if (n > 128) { row.fill(b[at++], c * w + x, c * w + x + n - 128); x += n - 128 } else { row.set(b.subarray(at, at + n), c * w + x); at += n; x += n } }
  // The sun goes in the centre column. Dither before rounding to hide steps.
  for (let x = 0; x < w; x++) { const s = (x + sun - w / 2 + w) % w, e = row[3 * w + s] ? 2 ** (row[3 * w + s] - 136) : 0
    for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = Math.max(0, Math.min(255, 46 * Math.log2(1 + 8 * row[c * w + s] * e) + Math.random() - .5)) }
}
const raw = { raw: { width: w, height: h, channels: 3 }, limitInputPixels: false }
for (const [name, width, quality] of [['morning', w, 88], ['morning-small', w / 2, 88]]) {
  const r = await sharp(px, raw).resize(width).webp({ quality, smartSubsample: true, effort: 6 }).toFile(`${out}/${name}.webp`); console.log(name, r.size >> 10, 'KB', r.width, r.height) }
