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
  // A southern right whale cow, about nine and a half metres here, and a calf
  // a little over a third of her length.
  const LONG = [9.5, 3.7]
  const model = rig(
    'whale',
    light,
    [mother, calf],
    LONG.map((l) => l / 12.03),
    new THREE.Vector3(0, 0, -0.34),
  )
  // A long, narrow circuit in the scene's own metres: a near pass from left to
  // right, a wide turn, and a farther pass back.
  const points = [
    [-24, -0.6, -66.5],
    [-13, -0.4, -62],
    [0, -0.3, -61.2],
    [13, -0.5, -62],
    [24, -0.8, -66.5],
    [13, -1.2, -72],
    [0, -1.4, -73.5],
    [-13, -1.0, -72],
  ]
  const swim = course(points)
  const loop = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), true).getLength()
  const flank = new THREE.Vector3(), echelon = new THREE.Vector3(), infant = new THREE.Vector3()
  const turn = new THREE.Quaternion(), hinge = new THREE.Vector3(1, 0, 0), forward = new THREE.Vector3(0, 0, 1)
  const frame = new THREE.Quaternion(), local = new THREE.Quaternion()
  // Whales beat their flukes up and down, never side to side. The front of the
  // body stays almost still; the bend grows down the back to the tail stock,
  // each vertebra a little later than the one ahead, so the wave travels aft,
  // and the flukes trail it, pitching as they push.
  const SPINE = ['011', '007', '015', '005', '013', '009', '017', '004', '012', '008', '016', '006', '014', '010', '018']
  const FLUKES = [['019', '021', '023'], ['020', '022', '024']]
  const rule = (name: string): [number, number] | undefined => {
    const m = /^Head(\d{3})_/.exec(name)
    if (!m) return /^Head_R/.test(name) ? [-0.9, -0.2] : undefined
    const k = SPINE.indexOf(m[1])
    if (k >= 0) {
      const s = k / (SPINE.length - 1)
      return [0.15 + 4.6 * s * s * s, 1.5 * s]
    }
    for (const side of FLUKES) {
      const j = side.indexOf(m[1])
      if (j >= 0) return [5 + 2.5 * j, 1.75 + 0.25 * j]
    }
  }
  type Joint = { bone: THREE.Object3D; base: THREE.Quaternion; size: number; lag: number }
  const joints: Joint[][] = [[], []], fins: Joint[][] = [[], []]
  return {
    group,
    prepare: model.prepare,
    dispose: model.dispose,
    update(aspect: number, weight: number) {
      model.presence.value = weight
      group.visible = weight > 0
      if (!group.visible) return
      if (!joints[0].length && model.roots.length === 2) {
        model.mixers.forEach((m) => m.stopAllAction())
        model.roots.forEach((root, i) =>
          root.traverse((o) => {
            const r = rule(o.name)
            if (r) joints[i].push({ bone: o, base: o.quaternion.clone(), size: (r[0] * Math.PI) / 180, lag: r[1] })
            // The flipper roots, left (+x) and right; size holds the side.
            if (/^Head02[78]_/.test(o.name)) fins[i].push({ bone: o, base: o.quaternion.clone(), size: o.name.startsWith('Head027') ? 1 : -1, lag: 0 })
          }),
        )
      }
      const t = time.value
      // A slow cruise, about seventy centimetres a second, easing a little where
      // the pass is broadside to the eye.
      const lap = t / 125 - 0.24
      const u = lap - 0.06 * Math.sin(2 * Math.PI * lap)
      swim(mother, u, 0.14)
      // On a narrow screen, keep a little further off so the whole body fits.
      mother.position.z -= Math.max(0, 6 / aspect - 5)
      // The flukes keep time with the distance swum: one beat for about seven
      // tenths of a body length, so a slower whale beats more slowly.
      const gone = u * loop
      // Mother and calf swim in echelon: the calf close beside her flank, riding
      // the water she moves. Now and then it drops back to the
      // infant position under her tail stock, and returns.
      const under = THREE.MathUtils.smoothstep(Math.sin(t * 0.021 + 1.3), 0.55, 0.95)
      // On her near side for the pass in front of the arch.
      echelon.set(-1.6, -0.5, -0.4)
      infant.set(-0.15, -1.25, -3.1)
      flank.lerpVectors(echelon, infant, under)
      flank.y += 0.12 * Math.sin(t * 0.23)
      flank.x += 0.1 * Math.sin(t * 0.17)
      calf.position.copy(flank.applyQuaternion(mother.quaternion)).add(mother.position)
      calf.rotation.copy(mother.rotation)
      calf.rotation.y += 0.05 * Math.sin(t * 0.19)
      calf.rotation.z += 0.12 * Math.sin(t * 0.11) * (1 - under)
      ;[mother, calf].forEach((body, i) => {
        // Long glides between bouts of steady beating, more often for the mother.
        const bout = i ? 0.8 + 0.2 * Math.sin(t * 0.13) : 0.45 + 0.55 * THREE.MathUtils.smoothstep(Math.sin(t * 0.045), -0.6, 0.4)
        const phase = (2 * Math.PI * gone) / (LONG[i] * 0.72)
        for (const j of joints[i]) {
          turn.setFromAxisAngle(hinge, j.size * bout * Math.sin(phase - j.lag))
          j.bone.quaternion.copy(j.base).multiply(turn)
        }
        // The body answers each beat: the head dips and rises a touch.
        body.position.y += LONG[i] * 0.006 * bout * Math.cos(phase)
        body.rotation.x += 0.012 * bout * Math.sin(phase + 0.6)
        // Flippers held out from the flanks like wings, not hanging, and trimmed
        // slowly as she steers.
        for (const f of fins[i]) {
          const parent = f.bone.parent!
          parent.updateWorldMatrix(true, false)
          body.updateWorldMatrix(true, false)
          frame.copy(body.getWorldQuaternion(frame).invert().multiply(parent.getWorldQuaternion(local)))
          turn.setFromAxisAngle(forward, f.size * (0.62 + 0.05 * Math.sin(t * 0.31 + i)) + 0.04 * Math.sin(phase))
          f.bone.quaternion.copy(frame).invert().multiply(turn).multiply(frame).multiply(f.base)
        }
      })
    },
  }
}
