import * as T from 'three'
import { rig } from '../life/rig'
import { course } from '../life/course'
import type { CameraTime, Light } from '../life/skin'
const { smoothstep } = T.MathUtils
export function manta(time: CameraTime, light?: Light) {
  const group = new T.Group()
  const model = rig('manta', light, [group], [0.98], new T.Vector3(0, 0.12, -0.19))
  const swim = course([
    [0, 1, -10], [4, 1.2, -10.5], [6, 1.4, -12], [4, 1.3, -14],
    [0, 1, -15], [-4, 0.9, -14], [-6, 0.8, -12], [-4, 0.9, -10.5],
  ])
  return {
    group,
    prepare: model.prepare,
    dispose: model.dispose,
    update(aspect: number, weight: number) {
      model.presence.value = weight
      group.visible = weight > 0
      if (!group.visible) return
      const t = time.value * 0.5 - 28
      const u = t / 60 - 0.014 * Math.sin(t * 0.29)
      swim(group, u, 1.7)
      const portrait = 1 - smoothstep(aspect, 0.43, 1.27)
      group.position.z -= 4 + portrait * 2
      group.rotation.x -= 0.11 + 0.09 * portrait
      const beat = t * 0.704
      model.mixers[0]?.setTime(
        T.MathUtils.euclideanModulo(1 + beat + 0.47 * Math.sin(beat * 1.31), 24),
      )
    },
  }
}
