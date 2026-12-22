import * as T from 'three'
import { rig } from '../life/rig'
import { course } from '../life/course'
import type { CameraTime, Light } from '../life/skin'
const { smoothstep } = T.MathUtils
export function manta(time: CameraTime, light?: Light) {
  const group = new T.Group()
  const model = rig('manta', light, [group], [1.61], new T.Vector3(0, 0.12, -0.19))
  const swim = course([
    [0, 0.26, -4.7],
    [0.13, 1.15, -1],
    [0.38, 1.42, 2.6],
    [1.73, 1.46, 2.2],
    [1.82, 1.45, -3],
    [2.95, 1.47, -8.3],
    [0.24, 1.06, -11.4],
    [-1.9, 0.05, -8.6],
  ])
  return {
    group,
    prepare: model.prepare,
    dispose: model.dispose,
    update(depth: number, aspect: number, arrival: number) {
      const weight = arrival * smoothstep(depth, 0.616, 0.65) * (1 - smoothstep(depth, 0.69, 0.747))
      group.visible = weight > 0
      if (!group.visible) return
      const t = time.value - 28
      const u = t / 60 - 0.014 * Math.sin(t * 0.29)
      swim(group, u, 1.7)
      // A roll only over the deep channel, once in three circuits.
      const lap = T.MathUtils.euclideanModulo(u, 3)
      group.rotation.z += 2 * Math.PI * smoothstep(lap, 1.72, 1.91)
      const portrait = 1 - smoothstep(aspect, 0.43, 1.27)
      group.position.z -= portrait * 6.75 + (1 - weight) * 17
      group.rotation.x -= 0.11 + 0.09 * portrait
      const beat = t * 0.704
      model.mixers[0]?.setTime(
        T.MathUtils.euclideanModulo(1 + beat + 0.47 * Math.sin(beat * 1.31), 24),
      )
    },
  }
}
