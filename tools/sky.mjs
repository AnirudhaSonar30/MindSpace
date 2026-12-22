// Build the GPU lookup table from a 4096 x 2048 Poly Haven Radiance map.
// Usage: node tools/sky.mjs source.hdr sunX output.png
import fs from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'
import { FloatType } from 'three'
const [, , source, sunX, output] = process.argv
const { width, height, data } = new RGBELoader()
  .setDataType(FloatType)
  .parse(fs.readFileSync(source).buffer)
if (width !== 4096 || height !== 2048) throw Error('Expected 4k equirectangular source')
const w = width,
  h = 768
const raw = Buffer.alloc((1 + w * 3) * h)
for (let y = 0; y < h; y++) {
  let idx = y * (1 + w * 3)
  raw[idx++] = 1
  const last = [0, 0, 0]
  for (let x = 0; x < w; x++) {
    const offset = 4 * ((height / 2 - h + y) * width + ((Number(sunX) - w / 2 + x + width) % width))
    for (let i = 0; i < 3; i++) {
      const value = Math.min(255, Math.round(30 * Math.log2(1 + data[offset + i] * 8)))
      raw[idx++] = value - last[i]
      last[i] = value
    }
  }
}
function uint(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, bytes) {
  const part = Buffer.concat([Buffer.from(type), bytes])
  return Buffer.concat([uint(bytes.length), part, uint(crc32(part))])
}
fs.writeFileSync(
  output,
  Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([uint(w), uint(h), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]),
)
