const rad = Math.PI / 180
export const LAT = 55 * rad,
  DEC = 10 * rad
const sl = Math.sin(LAT),
  cl = Math.cos(LAT),
  sd = Math.sin(DEC),
  cd = Math.cos(DEC)
const h = Math.acos(-Math.tan(LAT) * Math.tan(DEC))
export const RISE = 0.5 - h / (2 * Math.PI),
  SET = 1 - RISE
const offset = 33 * rad - Math.atan2(cd * Math.sin(h), cl * sd - sl * cd * Math.cos(h))

export function sunAt(t: number, out: number[]) {
  const a = (t - 0.5) * 2 * Math.PI
  const north = cl * sd - sl * cd * Math.cos(a),
    east = -cd * Math.sin(a)
  out[0] = east * Math.cos(offset) + north * Math.sin(offset)
  out[1] = sl * sd + cl * cd * Math.cos(a)
  out[2] = east * Math.sin(offset) - north * Math.cos(offset)
  return out
}

export function alongArc(t: number) {
  return Math.max(0, Math.min(1, (t - RISE) / (SET - RISE)))
}

export function turnAt(s: number) {
  return RISE + s * (SET - RISE)
}
