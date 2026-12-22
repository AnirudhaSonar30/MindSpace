import { neighbour } from '../life/fish'
import * as T from 'three'
import { rig } from '../life/rig'
import type { Light, CameraTime } from '../life/skin'
const { sin, PI } = Math
const smooth = T.MathUtils.smoothstep
export function turtle(time: CameraTime, light?: Light) {
  const mesh = new T.Group()
  neighbour.set(time, mesh)
  const model = rig('turtle', light, [mesh], [0.45], new T.Vector3(0, 0.26, 0.06))
  const head = new T.Quaternion(),
    rudder = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0)
  const joints: T.Object3D[] = [],
    base: T.Quaternion[] = []
  const path = new T.CatmullRomCurve3(
    [
      [0, 0.48, -0.94],
      [1.12, 0.3, -1.42],
      [1.29, 0.04, -3.25],
      [0.58, -0.45, -5.16],
      [-0.88, -0.37, -4.86],
      [-1.31, 0.02, -3.17],
      [-1.03, 0.34, -1.51],
    ].map((p) => new T.Vector3(...p)),
    true,
  )
  const before = new T.Vector3(),
    after = new T.Vector3(),
    direction = new T.Vector3()
  function update(depth: number, aspect: number, arrival: number) {
    const visible = arrival * smooth(depth, 0.51, 0.55) * (1 - smooth(depth, 0.576, 0.615))
    mesh.visible = visible > 0
    if (!mesh.visible) return
    const t = time.value - 51.6
    const cycle = t / 19.8
    const u = cycle + 0.009 * sin(4 * PI * cycle)
    path.getPoint(u - Math.floor(u), mesh.position)
    path.getPoint(u - 0.02 - Math.floor(u - 0.02), before)
    path.getPoint(u + 0.02 - Math.floor(u + 0.02), after)
    direction.subVectors(after, before).normalize()
    const bank =
      direction.x * (before.z + after.z - 2 * mesh.position.z) -
      direction.z * (before.x + after.x - 2 * mesh.position.x)
    mesh.rotation.set(
      -Math.asin(direction.y),
      Math.atan2(direction.x, direction.z),
      T.MathUtils.clamp(4 * bank, -0.37, 0.37),
      'YXZ',
    )
    const narrow = 1 - smooth(aspect, 0.43, 1.16)
    mesh.position.x *= 1 - 0.29 * narrow
    mesh.position.z -= 0.08 + 2.85 * narrow + 9 * (1 - visible)
    mesh.position.y -= 0.78 * narrow
    if (!model.mixers.length) return
    if (!joints.length)
      model.roots[0].traverse((o) => {
        if (/^(Head003|Hind_[LR]001)_/.test(o.name)) {
          joints.push(o)
          base.push(o.quaternion.clone())
        }
      })
    for (let i = 0; i < joints.length; i++) joints[i].quaternion.copy(base[i])
    // Two beats settle into an extended pose. The next pair starts on the climb.
    const beat = T.MathUtils.euclideanModulo(t + 5.7, 9.67)
    const progress = beat < 5.7 ? beat / 5.7 : 1
    const ease = progress - 0.074 * sin(2 * PI * progress)
    model.mixers[0].setTime(
      (0.97 + 5.142857 * (ease + 0.032 * direction.y * sin(PI * progress))) % 5.142857,
    )
    head.setFromAxisAngle(up, -bank * 1.52 + 0.075 * sin(t * 0.78))
    rudder.setFromAxisAngle(up, bank * 1.8)
    for (let i = 0; i < joints.length; i++) {
      base[i].copy(joints[i].quaternion)
      joints[i].quaternion.multiply(joints[i].name.startsWith('Head') ? head : rudder)
    }
  }
  return { mesh, update, prepare: model.prepare, dispose: model.dispose }
}
