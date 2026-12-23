// The lookup grid indexes the finest resident height field in each L6 square.
// Parent grids remain available even outside the camera frustum.
export type Field = { id: string; x: number; z: number; size: number; y?: Float32Array }
export type Request = { fields: Field[]; draw: string[]; sun: number[]; modest: boolean }
type Grid = Field & { y: Float32Array }
const grids = new Map<string, Grid>()
const lookup = new Array<Grid>(64 * 64)
let x0 = 0,
  z0 = 0,
  scale = 0
function height(x: number, z: number) {
  const i = Math.floor((x - x0) * scale),
    j = Math.floor((z - z0) * scale)
  if (i < 0 || i >= 64 || j < 0 || j >= 64) return -80
  const t = lookup[i + 64 * j],
    u = ((x - t.x) * 128) / t.size,
    v = ((z - t.z) * 128) / t.size
  const a = Math.min(127, u | 0),
    b = Math.min(127, v | 0),
    k = a + b * 129
  const r = u - a,
    s = v - b,
    h = t.y
  return (h[k] * (1 - r) + h[k + 1] * r) * (1 - s) + (h[k + 129] * (1 - r) + h[k + 130] * r) * s
}
function trace(t: Grid, sun: number[], modest: boolean) {
  const [sx, sy, sz] = sun,
    length = Math.max(0.00001, Math.hypot(sx, sz))
  const dx = sx / length,
    dz = sz / length,
    slope = sy / length
  const step = t.size / 128,
    result = new Uint8Array(129 * 129 * 2)
  const rays = modest ? 6 : 8,
    directions = Array.from({ length: rays }, (_, i) => {
      const a = (i * Math.PI * 2) / rays
      return [Math.cos(a), Math.sin(a)]
    })
  const skip = modest ? 2 : 1
  for (let j = 0; j <= 128; j += skip)
    for (let i = 0; i <= 128; i += skip) {
      const k = i + j * 129,
        x = t.x + i * step,
        z = t.z + j * step,
        y = t.y[k]
      if (y < -15) continue
      // Angular clearance of the highest obstruction. A finite solar disc gives
      // partial light near the horizon. March densely at the foot of a wall.
      let horizon = -2
      const bias = 0.25 + 0.055 * step
      for (
        let d = step;
        d < 23500 && y + d * (slope - 0.02) < 1800;
        d += Math.max(step, d * (modest ? 0.19 : 0.12))
      ) {
        const obstacle = (height(x + d * dx, z + d * dz) - y - bias) / d
        horizon = Math.max(horizon, obstacle)
        if (horizon > slope + 0.04) break
      }
      const sunlit = Math.min(1, Math.max(0, 0.5 + (slope - horizon) / 0.064))
      result[k * 2] = Math.round(255 * sunlit * sunlit * (3 - 2 * sunlit))
      // Sky fraction above the local horizon in each azimuth.
      let blocked = 0
      for (let r = 0; r < rays; r++) {
        const dir = directions[r]
        let tangent = 0
        for (let d = step * 1.5; d < 1250; d *= 2.65)
          tangent = Math.max(tangent, (height(x + d * dir[0], z + d * dir[1]) - y) / d)
        blocked += tangent / Math.sqrt(1 + tangent * tangent)
      }
      result[k * 2 + 1] = Math.round(255 * (1 - blocked / rays))
    }
  if (skip === 2) {
    for (let j = 0; j <= 128; j += 2)
      for (let i = 1; i < 128; i += 2) {
        const k = (j * 129 + i) * 2
        for (let h = k; h <= k + 1; h++) result[h] = (result[h - 2] + result[h + 2]) >> 1
      }
    for (let j = 1; j < 128; j += 2)
      for (let k = j * 258; k < (j + 1) * 258; k++)
        result[k] = (result[k - 258] + result[k + 258]) >> 1
  }
  return result
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  const { fields, draw, sun, modest } = data
  for (const id of grids.keys()) if (!fields.some((t) => t.id === id)) grids.delete(id)
  fields.sort((a, b) => b.size - a.size)
  x0 = fields[0].x
  z0 = fields[0].z
  scale = 64 / fields[0].size
  for (const f of fields) {
    if (f.y) grids.set(f.id, f as Grid)
    const grid = grids.get(f.id)!
    const x = (f.x - x0) * scale,
      z = (f.z - z0) * scale,
      n = f.size * scale
    for (let j = z; j < z + n; j++) lookup.fill(grid, 64 * j + x, 64 * j + x + n)
  }
  for (const id of draw) {
    const light = trace(grids.get(id)!, sun, modest)
    self.postMessage({ id, light }, { transfer: [light.buffer] })
  }
  self.postMessage(null)
}
