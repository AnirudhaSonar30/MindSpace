import assert from 'node:assert/strict'
import { panels, point } from '../src/paper/fold.ts'
let area = 0,
  max = 0,
  gap = 0
for (const p of panels) {
  const a = p.points
  for (let i = 1; i < a.length - 1; i++)
    area +=
      a[i]
        .clone()
        .sub(a[0])
        .cross(a[i + 1].clone().sub(a[0]))
        .length() / 2
}
assert(Math.abs(area - 4 * Math.SQRT2) < 1e-8)
for (const t of [
  ...Array.from({ length: 701 }, (_, i) => i / 100),
  0.87,
  1.26,
  2.45,
  3.56,
  4.88,
  5.84,
]) {
  const joints = new Map()
  for (const p of panels) {
    const pts = p.points.map((v) => point(p, v, t))
    p.points.forEach((v, i) => {
      const key = [p.end * v.x, p.side * v.y].map((x) => Math.round(x * 1e7)).join()
      if (joints.has(key)) gap = Math.max(gap, pts[i].distanceTo(joints.get(key)))
      joints.set(key, pts[i])
      if ([0, 2.45, 3.56, 4.88, 5.84].includes(t)) assert(Math.abs(pts[i].z) < 1e-7)
      p.points.forEach(
        (u, j) => (max = Math.max(max, Math.abs(v.distanceTo(u) - pts[i].distanceTo(pts[j])))),
      )
    })
  }
}
console.log({ area, max, gap, panels: panels.length })
assert(max < 1e-7 && gap < 1e-7)

import { PerspectiveCamera, Vector3 } from 'three'
import { paperVessel } from '../src/paper/boat.ts'
for (const aspect of [390 / 844, 1440 / 900]) {
  const camera = new PerspectiveCamera(47, aspect, 0.08, 500)
  camera.position.y = 1.8
  camera.rotation.x = -0.085
  const rings = [],
    events = []
  const vessel = paperVessel({
    camera,
    light: {},
    waterHeight: () => 0,
    waterNormal: (_x, _z, n) => n.set(0, 1, 0),
    ring: (x, z, s) => rings.push([x, z, s]),
  })
  vessel.onEvent = (k) => events.push(k)
  const mesh = vessel.object.children[0]
  vessel.stage(2, undefined, () => vessel.stage(3))
  for (let i = 0; i < 550; i++) {
    vessel.update(1 / 60, false)
    const a = mesh.geometry.attributes.position
    mesh.updateMatrixWorld()
    for (let j = 0; j < a.count; j++) {
      const p = new Vector3()
        .fromBufferAttribute(a, j)
        .applyMatrix4(mesh.matrixWorld)
        .project(camera)
      assert(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1)
    }
  }
  assert.equal(events.filter((k) => k === 'contact').length, 1)
  assert.equal(rings.filter((r) => r[2] > 0.7).length, 1)
  vessel.steer(1)
  vessel.update(0, true)
  assert(mesh.position.x > 0)
  vessel.stage(4, undefined, () => vessel.stage(5))
  let last = mesh.position.z
  for (let i = 0; i < 2800; i++) {
    vessel.update(1 / 60, false)
    assert(mesh.position.z <= last)
    last = mesh.position.z
  }
  assert(last < -140)
  assert.equal(events.at(-1), 'gone')
  assert.equal(vessel.object.visible, false)
  vessel.stage(1)
  vessel.update(0, true)
  assert(!vessel.object.visible)
  vessel.stage(3)
  vessel.update(0, true)
  assert(vessel.object.visible && mesh.position.y > 0)
  vessel.dispose()
}
