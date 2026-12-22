import * as T from 'three'

// Periodic Catmull-Rom with a short look ahead. Calendar time determines both
// position and attitude, including when seeking directly to a paused frame.
export function course(points: number[][]) {
  const curve = new T.CatmullRomCurve3(
    points.map((p) => new T.Vector3(...p)),
    true,
  )
  const past = new T.Vector3(),
    future = new T.Vector3(),
    forward = new T.Vector3()
  const wrap = (u: number) => u - Math.floor(u)
  return (body: T.Group, u: number, bank: number) => {
    const p = body.position
    curve.getPoint(wrap(u), p)
    curve.getPoint(wrap(u - 0.014), past)
    curve.getPoint(wrap(u + 0.014), future)
    forward.subVectors(future, past).normalize()
    const curvature =
      forward.x * (past.z + future.z - 2 * p.z) - forward.z * (past.x + future.x - 2 * p.x)
    body.rotation.set(
      -Math.asin(forward.y),
      Math.atan2(forward.x, forward.z),
      T.MathUtils.clamp(bank * curvature, -0.39, 0.39),
      'YXZ',
    )
  }
}
