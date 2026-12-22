import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rig } from '../life/rig'
import { course } from '../life/course'
import type { CameraTime, Light } from '../life/skin'

// Coordinates run from the rostrum to the fluke notch in body lengths.
// Loft the different cross sections into a single skinned mesh.
export function legacyFlukeMesh() {
  const pieces: THREE.BufferGeometry[] = []
  function loft(profile: number[][], kind: number, axis = 0, side = 1) {
    const path = new THREE.CatmullRomCurve3(profile.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const shape = new THREE.CatmullRomCurve3(
      profile.map((a, i) => new THREE.Vector3(i, a[3], a[4])),
    )
    const n = profile.length * 6,
      rings = kind === 0 ? 72 : 28
    const points: number[] = [],
      ids: number[] = [],
      indices: number[] = []
    for (let i = 0; i <= n; i++) {
      const c = path.getPoint(i / n),
        r = shape.getPoint(i / n)
      for (let j = 0; j <= rings; j++) {
        const a = (j * 2 * Math.PI) / rings
        const w = Math.cos(a) * r.y,
          h = Math.sin(a) * r.z
        const scallop =
          kind === 1 ? 0.003 * Math.sin((i / n) * 62) * Math.sin((Math.PI * i) / n) : 0
        points.push(
          c.x + (axis ? w + scallop : 0),
          c.y +
            h +
            (kind === 0 && c.x > 0.68 && c.x < 0.92
              ? 0.0035 * Math.max(0, Math.sin(a)) ** 8 * Math.sin(181 * c.x) ** 2
              : 0),
          side * (c.z + (axis ? 0 : w)),
        )
        ids.push(kind)
        if (i && j) {
          const k = ids.length - 1
          indices.push(k - rings - 2, k - rings - 1, k, k, k - 1, k - rings - 2)
        }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    g.setAttribute('part', new THREE.Float32BufferAttribute(ids, 1))
    g.setIndex(indices)
    pieces.push(g)
  }
  loft(
    [
      [0, 0.017, 0, 0, 0],
      [0.016, 0.015, 0, 0.026, 0.011],
      [0.067, 0.009, 0, 0.054, 0.028],
      [0.145, 0.002, 0, 0.077, 0.057],
      [0.24, 0, 0, 0.089, 0.087],
      [0.34, -0.003, 0, 0.086, 0.094],
      [0.46, 0.002, 0, 0.074, 0.081],
      [0.61, 0.009, 0, 0.053, 0.06],
      [0.73, 0.012, 0, 0.035, 0.043],
      [0.84, 0.009, 0, 0.019, 0.031],
      [0.91, 0.004, 0, 0.015, 0.02],
      [0.96, 0, 0, 0.034, 0.009],
      [0.98, 0, 0, 0, 0],
    ],
    0,
  )
  loft(
    [
      [0.56, 0.067, 0, 0, 0],
      [0.63, 0.071, 0, 0.012, 0.018],
      [0.663, 0.087, 0, 0.007, 0.017],
      [0.682, 0.104, 0, 0, 0],
    ],
    3,
  )
  for (const side of [-1, 1]) {
    loft(
      [
        [0.28, -0.028, 0.058, 0.03, 0.018],
        [0.311, -0.043, 0.096, 0.045, 0.016],
        [0.358, -0.076, 0.15, 0.05, 0.012],
        [0.414, -0.105, 0.204, 0.038, 0.009],
        [0.483, -0.137, 0.245, 0.024, 0.006],
        [0.567, -0.151, 0.283, 0, 0],
      ],
      1,
      1,
      side,
    )
    loft(
      [
        [0.94, 0, 0, 0.018, 0.01],
        [0.958, 0.002, 0.043, 0.052, 0.009],
        [0.969, 0.008, 0.102, 0.041, 0.007],
        [0.996, 0.014, 0.152, 0.024, 0.005],
        [1.031, 0.025, 0.188, 0, 0],
      ],
      2,
      1,
      side,
    )
    loft(
      [
        [0.176, -0.012, 0.08, 0, 0],
        [0.185, -0.012, 0.086, 0.004, 0.004],
        [0.192, -0.012, 0.08, 0, 0],
      ],
      4,
      0,
      side,
    )
  }
  const body = mergeGeometries(pieces)
  pieces.forEach((g) => g.dispose())
  body.translate(-0.46, 0, 0)
  return body
}

export function whales(time: CameraTime, light?: Light) {
  const group = new THREE.Group(),
    mother = new THREE.Group(),
    calf = new THREE.Group()
  group.add(mother, calf)
  const model = rig(
    'whale',
    light,
    [mother, calf],
    [14 / 12.03, 5.5 / 12.03],
    new THREE.Vector3(0, 0, -0.34),
  )
  const swim = course([
    [0, -1.84, -13.6],
    [9, -1.45, -16],
    [16, -1.28, -25],
    [12, -1.4, -34],
    [0, -1.8, -38],
    [-13, -1.26, -34],
    [-16, -1.26, -24],
    [-9, -1.56, -16],
  ])
  const flank = new THREE.Vector3()
  const sweep = new THREE.Quaternion()
  const hinge = new THREE.Vector3(1, 0, 0)
  const fins = new Map<THREE.Object3D, THREE.Quaternion>()
  return {
    group,
    prepare: model.prepare,
    dispose: model.dispose,
    update(depth: number, aspect: number, arrival: number) {
      const weight =
        arrival *
        THREE.MathUtils.smoothstep(depth, 0.77, 0.81) *
        (1 - THREE.MathUtils.smoothstep(depth, 0.855, 0.92))
      group.visible = weight > 0
      if (!group.visible) return
      const t = time.value - 30
      // A measured pass with the longest glide broadside to the viewer.
      const lap = t / 150
      swim(mother, lap - 0.125 * Math.sin(2 * Math.PI * lap), 0.14)
      mother.position.z -= Math.max(0, 16.5 / (1.06 * aspect) - 11) + 24 * (1 - weight)
      const tuck = Math.pow(0.5 + 0.5 * Math.cos(((t - 5) * Math.PI) / 75), 48)
      flank
        .set(-2.7 + 0.68 * tuck, -1.74 + 0.58 * tuck, -2.55 + 0.37 * Math.sin(t * 0.19))
        .applyQuaternion(mother.quaternion)
      calf.position.copy(mother.position).add(flank)
      calf.rotation.copy(mother.rotation)
      calf.rotation.z += 0.34 * tuck
      calf.rotation.y += 0.09 * Math.cos(t * 0.27)
      calf.rotation.x += 0.06 * Math.sin(t * 0.4)
      model.mixers[0]?.setTime(
        THREE.MathUtils.euclideanModulo((t * 5) / 12.8 + 0.14 * Math.sin(t * 0.4), 5),
      )
      model.mixers[1]?.setTime(
        THREE.MathUtils.euclideanModulo((t * 5) / 9.1 + 0.17 * Math.sin(t * 0.45) + 1.72, 5),
      )
      if (!fins.size && model.roots.length === 2) {
        for (const root of model.roots)
          root.traverse((o) => {
            if (o.name.startsWith('PFin_FK')) fins.set(o, o.quaternion.clone())
          })
      }
      sweep.setFromAxisAngle(hinge, 0.55 + 0.11 * Math.sin(t * 0.49))
      fins.forEach((base, bone) => bone.quaternion.copy(base).premultiply(sweep))
    },
  }
}
