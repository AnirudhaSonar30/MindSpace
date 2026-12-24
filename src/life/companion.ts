import * as T from 'three'
import { compile } from '../ocean/gentle'
import { catalogue, vertex } from './fish'
import { skin, type Light, type CameraTime } from './skin'

// A small pufferfish keeps the visitor company under the water. It is a real
// scan, swimming with the same body as the reef fish: puffers hold the body
// still and scull with their fins, so it hovers and turns rather than darts.
// It waits a little ahead and to one side, follows a moving hand or finger,
// and when the visitor stays still for a while it comes closer and looks back.
// Nothing about the visitor is measured or kept: only where the pointer is now.
const LENGTH = 0.23
const { sin, cos, atan2, asin, exp, min, max } = Math
const clamp = T.MathUtils.clamp

export function companion(time: CameraTime, wake: T.Vector3[], light: Light | undefined) {
  const group = new T.Group()
  group.visible = false
  let mesh: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial> | undefined
  let pending: Promise<void> | undefined, dead = false
  const presence = { value: 0 }

  async function setup(renderer: T.WebGLRenderer, camera: T.Camera) {
    if (!light) return
    const item = (await catalogue(light)).get('puffer')
    if (!item || dead) return
    const material = skin(light, item.material, 'puffer', vertex)
    material.defines.FLOW = 0
    material.defines.COMPANION = 1
    // Nothing else steers it aside; ripples from a touch still sway it.
    Object.assign(material.uniforms, { visitor: { value: new T.Vector3(1e3, 1e3, 1e3) }, presence, wake: { value: wake } })
    const one = new T.InstancedMesh(item.geometry, material, 1)
    one.frustumCulled = false
    const staging = new T.Scene()
    staging.add(one)
    await compile(renderer, staging, camera)
    if (dead) return material.dispose()
    mesh = one
    group.add(one)
  }

  // Where the pointer last moved, in screen units from the centre, and when.
  const pointer = new T.Vector2()
  let pointed = -1e9, quietSince = performance.now()
  function point(x: number, y: number) {
    pointer.set(x * 2, y * 2)
    pointed = quietSince = performance.now()
  }

  const p = new T.Vector3(), v = new T.Vector3(), want = new T.Vector3(), goal = new T.Vector3()
  const eye = new T.Vector3(), pose = new T.Object3D()
  let heading = 0, pitch = 0, roll = 0, turn = 0, stroke = 0.4, beat = 0, placed = false, lastTime = -1

  function update(weight: number, camera: T.PerspectiveCamera, aspect: number) {
    // Fully arrived means fully there: no last speckles of the fade.
    presence.value = weight > 0.97 ? 1 : weight
    group.visible = weight > 0 && !!mesh
    if (!group.visible || !mesh) {
      if (weight === 0) placed = false
      return
    }
    const t = time.value
    const dt = lastTime < 0 ? 0 : clamp(t - lastTime, 0, 0.1)
    lastTime = t
    const now = performance.now()
    const following = now - pointed < 2600
    const near = !following && now - quietSince > 9000
    // The place it keeps, in the eye's own frame.
    const phone = aspect < 1
    if (following) {
      const d = 1.75, h = Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * d
      goal.set(clamp(pointer.x, -0.85, 0.85) * h * aspect, clamp(pointer.y, -0.75, 0.75) * h - 0.06, -d)
    } else if (near) goal.set(phone ? 0.04 : 0.16, -0.1, -1.3)
    else goal.set(phone ? 0.16 : 0.52, phone ? -0.36 : -0.28, -2.05)
    goal.x += 0.13 * sin(t * 0.31)
    goal.y += 0.06 * sin(t * 0.47 + 1)
    goal.z += 0.12 * sin(t * 0.23 + 2)
    camera.localToWorld(goal)
    camera.getWorldPosition(eye)

    if (!placed || dt === 0 && p.distanceTo(goal) > 6) {
      // It swims in from the side rather than appearing in front of the eye.
      p.copy(goal)
      if (dt > 0) p.add(want.set(phone ? 0.9 : 1.6, -0.3, 0).applyQuaternion(camera.quaternion))
      v.set(0, 0, 0)
      heading = atan2(eye.x - p.x, eye.z - p.z)
      placed = true
    }
    // Steer towards its place. Far behind (a fast scroll), it hurries.
    want.subVectors(goal, p)
    const gap = want.length()
    const top = 0.34 + 1.1 * max(0, gap - 0.6)
    want.multiplyScalar(1.15).clampLength(0, top)
    v.lerp(want, 1 - exp(-dt * 1.7))
    p.addScaledVector(v, dt)
    const speed = v.length()

    // It faces where it swims; hovering, it turns to look back at the visitor.
    const moving = T.MathUtils.smoothstep(speed, 0.05, 0.16)
    const toEye = atan2(eye.x - p.x, eye.z - p.z)
    const onward = speed > 1e-4 ? atan2(v.x, v.z) : heading
    const bearing = toEye + moving * atan2(sin(onward - toEye), cos(onward - toEye))
    // Looking back, it holds a little off the line of sight so its profile shows.
    const aside = (1 - moving) * 0.55 * (goal.x - eye.x > 0 ? 1 : -1)
    let error = bearing + aside - heading
    error = atan2(sin(error), cos(error))
    turn += (clamp(2 * error, -1.8, 1.8) - turn) * (1 - exp(-dt * 3))
    heading += turn * dt
    const climb = speed > 1e-4 ? -asin(clamp(v.y / speed, -1, 1)) * moving : 0
    pitch += (clamp(climb * 0.8, -0.4, 0.4) - pitch) * (1 - exp(-dt * 1.6))
    roll += (clamp(-0.5 * turn * min(speed, 0.4), -0.22, 0.22) - roll) * (1 - exp(-dt * 2))

    // Fins never stop; the tail joins in only when it travels.
    stroke += (clamp(0.22 + 2.2 * speed, 0.22, 1) - stroke) * (1 - exp(-dt * 2))
    beat += dt * 2 * Math.PI * (1.5 + 2.4 * min(speed, 0.6) / LENGTH * 0.2)
    pose.position.copy(p)
    pose.rotation.set(pitch, heading, roll, 'YXZ')
    pose.scale.setScalar(LENGTH)
    pose.updateMatrix()
    const e = pose.matrix.elements
    e[3] = beat
    e[7] = stroke
    e[11] = clamp((0.5 * LENGTH * turn) / max(speed, 0.08), -0.25, 0.25)
    mesh.setMatrixAt(0, pose.matrix)
    mesh.instanceMatrix.needsUpdate = true
  }

  return {
    group,
    point,
    update,
    prepare(renderer: T.WebGLRenderer, camera: T.Camera) {
      return (pending ??= setup(renderer, camera).catch((e) => console.warn('Companion preparation failed', e)))
    },
    dispose() {
      dead = true
      // The scan's pictures belong to the shared catalogue, disposed with the reef fish.
      mesh?.material.dispose()
    },
  }
}
