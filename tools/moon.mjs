// node moon.mjs IN.jpg OUT.webp : the near side of the moon as the eye sees it
import sharp from 'sharp'
const [, , input, output] = process.argv, N = 144
const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const out = Buffer.alloc(N * N * 3), at = (x, y, c) => data[(Math.max(0, Math.min(info.height - 1, y)) * info.width + ((x % info.width) + info.width) % info.width) * 3 + c]
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  let x = (i + .5) / N * 2 - 1, y = 1 - (j + .5) / N * 2; const r = Math.hypot(x, y) ; if (r > .999) { x *= .999 / r; y *= .999 / r }
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), lon = Math.atan2(x, z), lat = Math.asin(y)
  const u = (lon / (2 * Math.PI) + .5) * info.width - .5, v = (.5 - lat / Math.PI) * info.height - .5, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b
  for (let c = 0; c < 3; c++) out[(j * N + i) * 3 + c] = (at(a, b, c) * (1 - p) + at(a + 1, b, c) * p) * (1 - q) + (at(a, b + 1, c) * (1 - p) + at(a + 1, b + 1, c) * p) * q
}
await sharp(out, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88 }).toFile(output)
await sharp(output).png().toFile(output.replace('.webp', '.png'))
console.log(info.width, info.height)
