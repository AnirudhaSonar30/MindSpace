import * as T from 'three'
import { compile } from '../ocean/gentle'
import { ground } from '../deep/plan'
import { catalogue, vertex } from './fish'
import { skin, type Light, type CameraTime } from './skin'

// Lead the shoal. A few of the reef's own scanned fish follow the visitor's
// finger or mouse through the sunlit water. Lone fish nearby join as the shoal
// passes, until it is hundreds strong; when the visitor rests, the shoal turns
// slowly around them. There is no score, no timer and nothing to lose.

const KINDS = [
  { name: 'scad', size: 0.15 },
  { name: 'yellowtail', size: 0.21 },
]
const WANDER = 0, SCHOOL = 1, OFF = 2
type Fish = {
  p: T.Vector3; v: T.Vector3; want: T.Vector3; home: T.Vector3; offset: T.Vector3
  heading: number; pitch: number; roll: number; turn: number; speed: number; stroke: number; beat: number
  phase: number; pace: number; size: number; kind: number; state: number; near: boolean
}
const { sin, cos, atan2, asin, exp, min, max, random } = Math
const clamp = T.MathUtils.clamp, smooth = T.MathUtils.smoothstep

export function leader(time: CameraTime, wake: T.Vector3[], light: Light | undefined) {
  const group = new T.Group()
  group.visible = false
  const coarse = matchMedia('(pointer:coarse)').matches
  const MAX = coarse ? 200 : 320, DETAIL = coarse ? 12 : 24
  // On a wide screen the shoal swims nearer and carries more gold, so it reads
  // clearly against the pale sand; a phone's narrow view already brings it close.
  const REACH = coarse ? 3.2 : 2.9, GOLD = coarse ? 0.18 : 0.42
  const presence = { value: 0 }
  const batches: { near: T.InstancedMesh; far: T.InstancedMesh }[] = []
  let ready = false, dead = false, pending: Promise<void> | undefined

  async function setup(renderer: T.WebGLRenderer, camera: T.Camera) {
    if (!light) return
    const list = await catalogue(light)
    if (dead) return
    const staging = new T.Scene()
    for (const kind of KINDS) {
      const make = (far: boolean) => {
        const item = list.get(kind.name + (far ? '-far' : ''))
        if (!item) return undefined
        const material = skin(light, item.material, kind.name, vertex, far)
        material.defines.FLOW = 0
        material.defines.CLOSE_FADE = 1
        Object.assign(material.uniforms, { visitor: { value: new T.Vector3(1e3, 1e3, 1e3) }, presence, wake: { value: wake } })
        const mesh = new T.InstancedMesh(item.geometry, material, MAX)
        mesh.count = 0
        mesh.frustumCulled = false
        staging.add(mesh)
        return mesh
      }
      const near = make(false), far = make(true)
      if (!near || !far) return
      batches.push({ near, far })
    }
    await compile(renderer, staging, camera)
    if (dead) return
    while (staging.children.length) group.add(staging.children[0])
    ready = true
  }

  const fish: Fish[] = Array.from({ length: MAX }, (_, i) => ({
    p: new T.Vector3(), v: new T.Vector3(), want: new T.Vector3(), home: new T.Vector3(),
    // Each fish keeps its own place in the cloud: a flattened point on a sphere.
    offset: new T.Vector3(cos(i * 2.39996), (((i * 0.4142136 + 0.31) % 1) - 0.5) * 0.9, sin(i * 2.39996)).multiplyScalar(0.35 + 0.65 * Math.sqrt(((i * 0.7548777) % 1))),
    heading: 0, pitch: 0, roll: 0, turn: 0, speed: 0.3, stroke: 1, beat: i * 7.1,
    phase: i * 2.399963, pace: 0.88 + 0.24 * ((i * 0.381966) % 1),
    size: 1, kind: (i * 0.618034) % 1 < 1 - GOLD ? 0 : 1, state: OFF, near: false,
  }))
  for (const f of fish) f.size = KINDS[f.kind].size * (0.85 + 0.3 * ((f.phase * 0.159) % 1))

  // Where the shoal is led: the pointer, or a slow circle when the visitor rests.
  const pointer = new T.Vector2()
  let pointed = -1e9, circle = 0, joinedAt = 0, playing = false, started = false
  const lead = new T.Vector3(), target = new T.Vector3(), eye = new T.Vector3(), was = new T.Vector3()
  let calm = 0
  const forward = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3()
  const centre = new T.Vector3(), flow = new T.Vector3(), diff = new T.Vector3(), local = new T.Vector3()
  let onJoin: (x: number) => void = () => {}

  function place(f: Fish, camera: T.Camera, x: number, y: number, z: number) {
    f.p.copy(local.set(x, y, z)).applyMatrix4(camera.matrixWorld)
    f.home.copy(f.p)
    f.heading = random() * Math.PI * 2
    f.speed = 0.25
    f.v.set(sin(f.heading), 0, cos(f.heading)).multiplyScalar(0.25)
  }
  function begin(camera: T.Camera) {
    for (const f of fish) f.state = OFF
    // A good shoal to start with, just ahead; the rest arrive and join it.
    for (let i = 0; i < (coarse ? 70 : 90); i++) {
      const f = fish[i]
      place(f, camera, (random() - 0.5) * 1.2, -0.1 + (random() - 0.5) * 0.4, -REACH + (random() - 0.5) * 0.9)
      f.state = SCHOOL
    }
    started = true
  }
  const seen = new T.Vector3()
  function spawnGroup(camera: T.Camera) {
    const free = fish.filter((f) => f.state === OFF)
    if (!free.length) return
    const n = min(free.length, 4 + Math.floor(random() * 7))
    // Just out of sight at either side, level with the shoal, so each small
    // group swims straight in to join it rather than wandering over the sand.
    const side = random() < 0.5 ? -1 : 1, jitter = random()
    for (let i = 0; i < n; i++) arrive(free[i], camera, side, jitter)
  }
  function arrive(f: Fish, camera: T.Camera, side: number, jitter: number) {
    seen.copy(lead).applyMatrix4(camera.matrixWorldInverse)
    const x = side * (-seen.z * 1.25 + 0.8 + jitter), y = seen.y + (jitter - 0.5) * 0.4, z = seen.z - jitter * 1.2
    place(f, camera, x + (random() - 0.5) * 0.6, y + (random() - 0.5) * 0.3, z + (random() - 0.5) * 0.6)
    f.state = WANDER
  }

  const ndc = new T.Vector3(), pose = new T.Object3D()
  const order: Fish[] = []
  function update(weight: number, dtIn: number, camera: T.PerspectiveCamera) {
    presence.value = weight > 0.97 ? 1 : weight
    group.visible = ready && weight > 0
    if (!group.visible) {
      calm = 0
      return
    }
    const dt = clamp(dtIn, 0, 0.05)
    const t = time.value
    camera.getWorldPosition(eye)
    // Begin only once the eye has arrived and holds still, so no fish is left behind.
    const moved = was.distanceTo(eye) / max(dt, 1e-3)
    was.copy(eye)
    calm = moved < 0.15 ? calm + dt : 0
    if (!started) {
      if (calm < 1) return
      begin(camera)
    }
    camera.getWorldDirection(forward)
    right.crossVectors(forward, camera.up).normalize()
    up.crossVectors(right, forward)

    const resting = performance.now() - pointed > 2500
    if (!resting) {
      ndc.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(eye).normalize()
      target.copy(eye).addScaledVector(ndc, REACH)
    } else {
      // At rest the shoal turns slowly in front of the visitor.
      circle += dt * 0.32
      // Held in open water a little above the middle of the view, never down on the sand.
      target.copy(eye).addScaledVector(forward, REACH + 0.15).addScaledVector(up, 0.38)
        .addScaledVector(right, cos(circle) * 0.8).addScaledVector(forward, sin(circle) * 0.45).addScaledVector(up, sin(circle * 2) * 0.1)
    }
    // Keep well above the sand, so the shoal is seen against blue water.
    target.y = max(target.y, ground(target.x, target.z) + 0.95)
    if (lead.lengthSq() === 0) lead.copy(target)
    lead.lerp(target, 1 - exp(-dt * 1.4))

    let count = 0
    centre.set(0, 0, 0)
    flow.set(0, 0, 0)
    for (const f of fish) if (f.state === SCHOOL) {
      centre.add(f.p)
      flow.add(f.v)
      count++
    }
    if (count) {
      centre.divideScalar(count)
      flow.divideScalar(count)
    }
    // Sized so every fish has about the same room: an even, unhurried cloud.
    const radius = 0.2 + 0.11 * Math.cbrt(count)
    const join = 0.55 + radius * 1.3
    // Until every fish has come, more small groups arrive and all of them join.
    let arriving = 0
    for (const f of fish) if (f.state === WANDER) arriving++
    if (playing && arriving < 24 && random() < dt * 1.3) spawnGroup(camera)

    const swirl = t * (resting ? 0.22 : 0.1)
    const cs = cos(swirl), sn = sin(swirl)
    for (const f of fish) {
      if (f.state === OFF) continue
      // Anything left far behind (a sudden turn of the view) swims back in from the side.
      if (playing && f.p.distanceToSquared(lead) > 64) arrive(f, camera, random() < 0.5 ? -1 : 1, random())
      if (f.state === WANDER) {
        // Small groups come in together: the place each group circles drifts
        // steadily towards the shoal, so they arrive as one and merge.
        const gap = f.p.distanceTo(lead)
        if (playing) {
          diff.subVectors(lead, f.home)
          const far = diff.length()
          if (far > 1e-3) f.home.addScaledVector(diff, min(far, 0.85 * dt) / far)
        }
        const a = t * 0.3 + f.phase
        f.want.set(f.home.x + 0.22 * cos(a) - f.p.x, f.home.y + 0.06 * sin(a * 1.7) - f.p.y, f.home.z + 0.16 * sin(a) - f.p.z).multiplyScalar(1.2)
        f.want.clampLength(0, playing ? 1.1 : 0.3)
        if (playing && gap < join) {
          f.state = SCHOOL
          if (t - joinedAt > 0.3) {
            joinedAt = t
            ndc.copy(f.p).project(camera)
            onJoin(clamp(0.5 + 0.5 * ndc.x, 0, 1))
          }
        }
      } else {
        // Each fish swims to its own place in the turning cloud around the lead.
        const ox = f.offset.x * cs - f.offset.z * sn, oz = f.offset.x * sn + f.offset.z * cs
        f.want.set(lead.x + ox * radius * 1.3 - f.p.x, lead.y + f.offset.y * radius * 1.25 - f.p.y, lead.z + oz * radius * 1.1 - f.p.z).multiplyScalar(1.5)
        f.want.addScaledVector(diff.subVectors(flow, f.v), 0.6)
        // Each keeps an even, gentle distance from its neighbours: a soft push, never a jolt.
        const room = f.size * 1.8
        for (const o of fish) {
          if (o === f || o.state !== SCHOOL) continue
          diff.subVectors(f.p, o.p)
          const d = diff.lengthSq()
          if (d < room * room && d > 1e-8) {
            const r = Math.sqrt(d)
            f.want.addScaledVector(diff, (0.9 * (room - r)) / (room * r))
          }
        }
        const fast = resting ? 0.5 : 0.9 + 0.45 * smooth(f.p.distanceTo(lead), radius * 2, radius * 6)
        f.want.clampLength(0, fast)
        if (!playing) f.want.addScaledVector(diff.copy(f.p).sub(eye).setY(0).normalize(), 0.4)
      }
      // Never into the sand.
      const floor = ground(f.p.x, f.p.z) + 0.3
      if (f.p.y < floor + 0.2) f.want.y += (floor + 0.2 - f.p.y) * 2
    }

    // Fish swim where they face: turning, climbing and banking change smoothly,
    // and speed eases between beats and glides, as on the reef.
    for (const f of fish) {
      if (f.state === OFF) continue
      const want = f.want.length()
      const ease = (rate: number) => 1 - exp(-rate * dt)
      const least = f.state === SCHOOL ? 0.22 : 0.12
      const bearing = want > 1e-4 ? atan2(f.want.x, f.want.z) : f.heading
      let error = bearing - f.heading
      error = atan2(sin(error), cos(error))
      // Unhurried turns: a shoal that flows rather than darts.
      const agility = 1.7 * min(1.25, Math.sqrt(0.2 / f.size))
      f.turn += (clamp(1.8 * error, -agility, agility) - f.turn) * ease(2.2)
      f.heading += f.turn * dt
      const climb = want > 1e-4 ? -asin(clamp(f.want.y / want, -1, 1)) : 0
      f.pitch += (clamp(climb * 0.8, -0.4, 0.4) - f.pitch) * ease(1.2)
      const cruise = max(least, want) * (0.6 + 0.4 * cos(min(1.4, Math.abs(error))))
      f.speed += (cruise - f.speed) * ease(1.3)
      const thrust = clamp(0.35 + 2.2 * max(0, cruise - f.speed) + 0.35 * Math.abs(f.turn) / agility + 0.5 * f.speed, 0.15, 1)
      f.stroke += (thrust - f.stroke) * ease(2.5)
      f.roll += (clamp(-0.32 * f.turn * f.speed / 0.5, -0.28, 0.28) - f.roll) * ease(2.2)
      const cp = cos(f.pitch)
      f.v.set(sin(f.heading) * cp, -sin(f.pitch), cos(f.heading) * cp).multiplyScalar(f.speed)
      f.p.addScaledVector(f.v, dt)
      const hz = (0.75 + 1.25 * f.speed / f.size) * f.pace * (0.45 + 0.55 * f.stroke)
      f.beat += dt * hz * 2 * Math.PI
      // Once the game ends, fish that have swum far out of sight are done.
      if (!playing && f.p.distanceTo(eye) > 9) f.state = OFF
    }

    // The nearest few are drawn with full detail.
    order.length = 0
    for (const f of fish) {
      f.near = false
      if (f.state !== OFF) order.push(f)
    }
    order.sort((a, b) => a.p.distanceToSquared(eye) - b.p.distanceToSquared(eye))
    for (let i = 0; i < min(DETAIL, order.length); i++) order[i].near = true
    for (const b of batches) b.near.count = b.far.count = 0
    for (const f of order) {
      const b = batches[f.kind]
      if (!b) continue
      pose.position.copy(f.p)
      pose.rotation.set(f.pitch, f.heading, f.roll, 'YXZ')
      pose.scale.setScalar(f.size)
      pose.updateMatrix()
      const e = pose.matrix.elements
      e[3] = f.beat
      e[7] = f.stroke
      e[11] = clamp((0.5 * f.size * f.turn) / max(f.speed, 0.06), -0.3, 0.3)
      const mesh = f.near ? b.near : b.far
      mesh.setMatrixAt(mesh.count++, pose.matrix)
    }
    for (const b of batches) {
      b.near.instanceMatrix.needsUpdate = b.far.instanceMatrix.needsUpdate = true
    }
  }

  return {
    group,
    update,
    // x, y from the centre of the screen, -0.5..0.5.
    point(x: number, y: number) {
      pointer.set(x * 2, y * 2)
      pointed = performance.now()
    },
    play(on: boolean, joined?: (x: number) => void) {
      if (on && !playing) {
        started = false
        lead.set(0, 0, 0)
        pointed = -1e9
      }
      playing = on
      if (joined) onJoin = joined
    },
    get playing() {
      return playing
    },
    get size() {
      return fish.reduce((n, f) => n + (f.state === SCHOOL ? 1 : 0), 0)
    },
    prepare(renderer: T.WebGLRenderer, camera: T.Camera) {
      return (pending ??= setup(renderer, camera).catch((e) => console.warn('Shoal game preparation failed', e)))
    },
    dispose() {
      dead = true
      for (const b of batches) for (const m of [b.near, b.far]) {
        m.dispose()
        ;(m.material as T.Material).dispose()
      }
    },
  }
}
