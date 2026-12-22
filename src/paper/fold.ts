import { Vector3 as V } from 'three'

// Half sheet after the DOM fold. Coordinates are right, down, towards viewer.
// Both layers remain separate throughout. Cut the flat stock at every future
// crease before animation, so no triangle ever straddles a hinge.
const R = Math.SQRT2
type Panel = {
  points: V[]
  side: number
  end: number
  corner: boolean
  brim: boolean
  ear: boolean
  tip: boolean
  base: boolean
}
export const panels: Panel[] = []
type Line = (v: V) => number
function clip(poly: V[], line: Line) {
  const out: V[] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length],
      u = line(a),
      v = line(b)
    if (u >= -1e-9) out.push(a)
    if (u * v < 0 && Math.min(Math.abs(u), Math.abs(v)) > 1e-9)
      out.push(a.clone().lerp(b, u / (u - v)))
  })
  return out
}
function flat(p: Panel, v: V) {
  let { x, y } = v
  if (p.corner) [x, y] = [y, x]
  if (p.ear) [x, y] = [2 - y, 2 - x]
  if (p.brim) y = 2 - y
  return { x, y }
}
for (const side of [-1, 1])
  for (const end of [-1, 1]) {
    function split(p: Panel, step: number) {
      const flag = (['corner', 'brim', 'ear', 'tip', 'base'] as const)[step]
      if (!flag) {
        panels.push(p)
        return
      }
      const line: Line = (v) => {
        const { x, y } = flat(p, v)
        if (step === 0) return v.x - v.y
        if (step === 1) return v.y - 1
        if (step === 2) return p.brim ? v.x + v.y - 2 : -1
        if (step === 3) return x + y - 1
        // In the second diamond, height is y for the inner sheet.
        return p.tip ? -1 : y - 0.5
      }
      for (const yes of [false, true]) {
        const points = clip(p.points, (v) => (yes ? 1 : -1) * line(v))
        if (points.length >= 3) split({ ...p, [flag]: yes, points }, step + 1)
      }
    }
    split(
      {
        side,
        end,
        points: [new V(), new V(1, 0), new V(1, R), new V(0, R)],
        corner: false,
        brim: false,
        ear: false,
        tip: false,
        base: false,
      },
      0,
    )
  }
const ease = (t: number, a: number, b: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
export const beats = [0.87, 1.26, 1.88, 2.45, 3.56, 4.3, 4.88, 5.84, 6.92]
export function point(p: Panel, v: V, t: number) {
  const s = p.corner ? p.end : p.side,
    e = p.end
  let { x, y } = v,
    z = 0
  const hinge = (a: number, b: number) => Math.PI * ease(t, a, b)
  if (p.corner) {
    const angle = e < 0 ? hinge(0.02, 0.87) : hinge(0.41, 1.26)
    const d = (x - y) / 2
    x -= d * (1 - Math.cos(angle))
    y += d * (1 - Math.cos(angle))
    z = R * d * Math.sin(angle)
  }
  if (p.ear) {
    const angle = hinge(1.07, 1.57)
    const d = (x + y - 2) / 2
    x -= d * (1 - Math.cos(angle))
    y -= d * (1 - Math.cos(angle))
    z = s * R * d * Math.sin(angle)
  }
  if (p.brim) {
    const angle = s > 0 ? hinge(1.57, 2.09) : hinge(1.89, 2.45)
    z += s * (y - 1) * Math.sin(angle)
    y = 1 + (y - 1) * Math.cos(angle)
  }
  if (t < 2.45) return new V(e * x, y, z)
  ;({ x, y } = flat(p, v))
  // Unit centre ray and diagonal ray of length sqrt(2) have dot product 1.
  // Rotate the entire pocket a quarter turn as it flattens.
  function pocket(u: number, w: number, progress: number, end: number, side: number) {
    const a = (Math.PI / 4) * progress
    const h = 1 / Math.cos(a)
    return new V(
      end * u * Math.sqrt(Math.max(0, 2 - h * h)),
      u * h + (w - u) * Math.cos(a),
      side * (w - u) * Math.sin(a),
    ).applyAxisAngle(new V(0, 1, 0), (progress * Math.PI) / 2)
  }
  if (t < 3.56) return pocket(x, y, Math.sin((Math.PI / 2) * ease(t, 2.45, 3.56)), e, s)
  const u = (y - x) / R
  let w = (y + x) / R
  if (p.tip) {
    const a = e < 0 ? hinge(3.56, 4.3) : hinge(4.14, 4.88)
    z = -e * (w - R / 2) * Math.sin(a)
    w = R / 2 + (w - R / 2) * Math.cos(a)
  }
  if (t < 4.88) return new V(s * u, w, z)
  if (t < 5.84) return pocket(u, w, Math.sin((Math.PI / 2) * ease(t, 4.88, 5.84)), s, -e)
  // Final pull. The outer corner travels on a circle about the keel.
  // Its radius must be perpendicular to the rim seam at all times.
  const a = 2.32 * ease(t, 5.84, 6.92)
  const b = 0.5 * Math.cos(a),
    d = 0.5 * Math.sin(a)
  const l = (w - u) / R,
    h = (w + u) / R
  const r = new V(-e * l, h, 0)
  if (p.tip || p.base) {
    const weight = p.tip ? h - l : 2 * (h - 0.5)
    r.y += weight * (b - 0.5)
    r.z = -s * weight * d
    if (p.tip) {
      const f = 1 - h - l,
        k = R / 2 / Math.hypot(0.5, b)
      r.x -= e * f * (0.5 - b * k)
      r.y += f * (0.5 - 0.5 * k)
    }
  }
  return r
}
