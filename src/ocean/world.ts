import { baitball } from './baitball'
import { turtle } from './turtle'
import { whales } from './whales'
import { current } from './current'
import { reef } from '../reef/reef'
import { kit } from '../reef/kit'
import { seagrass } from '../reef/seagrass'
import { route, facing, WAY_FROM, meetings, met, oldEye, SEA_LEVEL } from '../deep/plan'
import { shadows } from '../deep/shadow'
import { manta } from './manta'
import * as THREE from 'three'
import { jellies } from './jellies'
import { shoal } from './shoal'
import type { water } from '../deep/water'
import { compile, rehearse, type Pause } from './gentle'
import { narrow } from './look'

// Where the surface camera is, in the reef's coordinates, and how firmly it leads.
export type Pose = { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; fov: number; hold: number; zoom?: number }
// Older materials were painted for the screen. This turns their colour back into light.
const relight = /* glsl */ `
vec3 unfilm(vec3 c){c=pow(clamp(c,0.,.985),vec3(2.2));vec3 a=2.51-2.43*c,b=.03-.59*c;return (-b+sqrt(b*b+.56*a*c))/(2.*a)/.72;}
void main(){painted();gl_FragColor.rgb=unfilm(gl_FragColor.rgb);}`

export function world(time: { value: number }, wake: THREE.Vector3[], night: { value: number }, deep: ReturnType<typeof water>) {
  const camera = new THREE.PerspectiveCamera(56, 1, 0.12, 170)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  const bloom = jellies(time, deep.uniforms)
  const spiral = baitball(time, wake, deep.uniforms)
  scene.add(spiral.school)
  const school = shoal(time, wake, deep.uniforms)
  const dust = current(time, wake, deep.uniforms)
  scene.add(dust.points)
  const pod = whales(time, deep.uniforms)
  scene.add(pod.group)
  const visitor = turtle(time, deep.uniforms)
  scene.add(visitor.mesh)
  const ray = manta(time, deep.uniforms)
  const bed = reef(time, night, wake, deep)
  const pieces = kit(time, night, deep)
  pieces.group.visible = false
  const grass = seagrass(time, night, deep, matchMedia('(pointer:coarse)').matches)
  const at = new THREE.Vector3(), sight = new THREE.Vector3(), spot = new THREE.Vector3()
  // Past the coral channel, shadows are drawn for the stretch ahead of the eye,
  // from stand-ins that share the shapes of the open floor and the reef pieces.
  const follow = shadows(deep.uniforms, matchMedia('(pointer:coarse)').matches), FOLLOW = 0.665
  const casters = new THREE.Scene(), plain = new THREE.MeshBasicMaterial({ colorWrite: false })
  casters.overrideMaterial = plain
  const region = new THREE.Box3(), placed = new THREE.Vector2(Infinity, Infinity), sunWas = new THREE.Vector3(), ahead = new THREE.Vector3()
  let gathered = false, now = 0
  function gather() {
    gathered = true
    bed.group.updateMatrixWorld(true)
    pieces.group.updateMatrixWorld(true)
    const stand = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
      const m = new THREE.Mesh(geometry, plain)
      m.matrixAutoUpdate = false
      m.matrix.copy(matrix)
      casters.add(m)
      return m
    }
    stand(bed.floor.geometry, bed.floor.matrixWorld).frustumCulled = false
    pieces.group.traverse((o) => {
      const many = o as THREE.InstancedMesh, lod = o as THREE.LOD
      if (many.isInstancedMesh) {
        const copy = new THREE.InstancedMesh(many.geometry, plain, many.count)
        copy.instanceMatrix = many.instanceMatrix
        copy.boundingSphere = many.boundingSphere
        copy.matrixAutoUpdate = false
        copy.matrix.copy(many.matrixWorld)
        casters.add(copy)
      } else if (lod.isLOD && lod.levels.length > 1) stand((lod.levels[1].object as THREE.Mesh).geometry, lod.levels[1].object.matrixWorld)
    })
  }
  function cast(renderer: THREE.WebGLRenderer) {
    if (!pieces.group.visible) return bed.cast(renderer)
    if (now < FOLLOW || !pieces.group.children.length) return bed.cast(renderer, pieces.group)
    if (!gathered) gather()
    // The region lies ahead of the eye and moves on in whole steps.
    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion)
    const x = Math.round((camera.position.x + ahead.x * 10) / 4) * 4, z = Math.round((camera.position.z + ahead.z * 10) / 4) * 4
    const sun = deep.uniforms.sunIn.value as THREE.Vector3
    if (x === placed.x && z === placed.y && sun.distanceToSquared(sunWas) < 1e-4) return follow.apply()
    placed.set(x, z)
    sunWas.copy(sun)
    region.min.set(x - 20, SEA_LEVEL - 45, z - 20)
    region.max.set(x + 20, SEA_LEVEL, z + 20)
    follow.draw(renderer, [casters], region)
  }
  let disposed = false
  let entered = Infinity, early = false, prepared: Promise<void> | undefined
  const arrivals = new Map<number, number>()
  // Starting a dive at any stop leaves a quiet interval before the shelf appears.
  function encounter(id: number, depth: number, lo: number, hi: number, delay: number) {
    if (depth <= lo || depth >= hi) {
      arrivals.delete(id)
      return 0
    }
    if (!arrivals.has(id)) arrivals.set(id, early && id === 1 ? time.value - 30 : Math.max(entered + delay, time.value))
    return THREE.MathUtils.smoothstep(time.value - arrivals.get(id)!, 0, 6)
  }
  bloom.group.position.z = -5.1
  scene.add(bloom.group, school.group, ray.group, bed.group, pieces.group, grass.group)
  // Each animal is carried to where the long way meets it.
  const up = new THREE.Vector3(0, 1, 0), then = new THREE.Vector3()
  for (const [name, animal] of [['school', school.group], ['spiral', spiral.school], ['ray', ray.group], ['pod', pod.group], ['bloom', bloom.group]] as const) {
    const m = meetings[name], holder = new THREE.Group()
    route((m.at[0] + m.at[1]) / 2, at, sight)
    const turn = facing(at, sight).yaw
    oldEye((m.was[0] + m.was[1]) / 2, then).applyAxisAngle(up, turn)
    holder.rotation.y = turn
    holder.position.copy(at).sub(then)
    holder.add(animal)
    scene.add(holder)
  }
  scene.traverse((o) => {
    const list = (o as THREE.Mesh).material
    for (const m of Array.isArray(list) ? list : list ? [list] : []) {
      if (m.stencilWrite) continue
      m.stencilWrite = true
      m.stencilRef = 1
      m.stencilFunc = THREE.EqualStencilFunc
      if (m instanceof THREE.ShaderMaterial && !m.userData.linear) m.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void painted()') + relight
    }
  })
  const gaze = new THREE.Vector2(),
    aim = new THREE.Vector2()
  return {
    ready: bed.ready,
    // The opening actually visits the garden at .554 and cues the turtle.
    async garden(renderer: THREE.WebGLRenderer, pause: Pause) {
      await Promise.all([bed.planted, visitor.prepare(renderer, camera)])
      if (disposed) return
      await Promise.all([compile(renderer, scene, camera), bed.precompile(renderer)])
      if (!disposed) await rehearse(renderer, scene, camera, pause, () => disposed)
    },
    camera,
    cast,
    // The opening arrives on a reef that is already alive.
    awake() {
      entered = time.value - 30
      early = true
      bed.regrow()
    },
    // Loads the animals, then readies every picture, shape and shader of the sea.
    // Safe to call more than once: it happens a single time.
    prepare(renderer: THREE.WebGLRenderer, pause: Pause, yieldWork: Pause = pause) {
      return (prepared ??= (async () => {
        await bed.planted
        if (disposed) return
        await visitor.prepare(renderer, camera)
        await pieces.load(yieldWork, pause)
        for (const animal of [school, spiral, ray, pod]) {
          await yieldWork()
          if (disposed) return
          await animal.prepare(renderer, camera)
        }
        if (disposed) return
        if (!gathered) gather()
        await Promise.all([compile(renderer, scene, camera), follow.precompile(renderer, casters)])
        if (disposed) return
        await rehearse(renderer, scene, camera, pause, () => disposed)
        pieces.group.visible = true
      })())
    },
    look(x: number, y: number) {
      aim.set(x, y)
    },
    frame(depth: number, aspect: number, dt: number, yaw: number, height: number, pose?: Pose) {
      now = depth
      if (depth <= 0.02) {
        entered = Infinity
        early = false
        arrivals.clear()
        return yaw
      }
      if (!Number.isFinite(entered)) entered = time.value
      // A static render (paused/reduced motion) must still contain the destination.
      const fixed = dt === 0
      const arrival = (id: number, lo: number, hi: number, delay = 5, at = depth) =>
        fixed ? 1 : encounter(id, at, lo, hi, delay)

      camera.aspect = aspect
      // The visitor's pinch draws the lens in below the water too.
      const lens = narrow(56, pose?.zoom ?? 1)
      camera.fov = lens
      gaze.lerp(aim, 1 - Math.exp(-dt * 2.1))
      const travel = depth - 0.65
      const canyon = THREE.MathUtils.smoothstep(depth, 0.65, 1)
      const drift = time.value * 0.235
      camera.position.set(
        gaze.x * 0.62 + 0.34 * Math.sin(drift),
        -travel * 12 +
          1.58 * Math.exp(-(((depth - 0.831) / 0.089) ** 2)) +
          gaze.y * 0.28 +
          0.095 * Math.sin(drift * 0.74),
        travel * -7.7 - 3.55 * canyon + 0.31 * Math.sin(drift * 0.63),
      )
      const lookDown =
        0.39 * Math.exp(-(((depth - 0.555) / 0.073) ** 2)) +
        0.36 * Math.exp(-(((depth - 0.784) / 0.068) ** 2))
      const seen = (name: keyof typeof meetings) => met(meetings[name], depth)
      dust.update(seen('dust'), height)
      bed.update(depth, camera.position, dt, aspect)
      bloom.update(seen('bloom'), aspect, arrival(5, 0.834, 1.1, 5, seen('bloom')))
      spiral.update(seen('spiral'), arrival(2, 0.57, 0.77, 4, seen('spiral')))
      school.update(seen('school'), arrival(6, 0.56, 0.79, 7, seen('school')))
      pod.update(seen('pod'), aspect, arrival(4, 0.73, 0.92, 5, seen('pod')))
      visitor.update(depth, aspect, arrival(1, 0.51, 0.615))
      ray.update(seen('ray'), aspect, arrival(3, 0.607, 0.747, 8, seen('ray')))
      // Narrow screens need a moving composition. Ease the camera's gaze
      // from one animal to the next without cancelling a deliberate pan.
      const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.43, 1.16)
      const bearing = (object: THREE.Object3D) => {
        const target = object.position
        return Math.atan2(camera.position.x - target.x, Math.max(1, camera.position.z - target.z))
      }
      const weight = (centre: number, width: number) =>
        1 - THREE.MathUtils.smoothstep(Math.abs(depth - centre), 0.01, width)
      const tracking =
        weight(0.555, 0.067) * bearing(visitor.mesh) * 0.64 +
        weight(0.658, 0.091) * bearing(ray.group) * 0.72 +
        weight(0.834, 0.106) * bearing(pod.group.children[0]) * 0.93
      let angle = yaw + gaze.x * 0.067 - 0.045 * Math.sin(canyon * 6.28) + portrait * tracking
      camera.rotation.set(-gaze.y * 0.07 - lookDown, angle, 0)
      // Past the channel the long way of the dive leads.
      const onward = THREE.MathUtils.smoothstep(depth, WAY_FROM, WAY_FROM + 0.02)
      if (onward > 0) {
        route(depth, at, sight)
        const turn = facing(at, sight)
        at.x += gaze.x * 0.45 + 0.22 * Math.sin(drift)
        at.y += gaze.y * 0.2 + 0.07 * Math.sin(drift * 0.74)
        at.z += 0.2 * Math.sin(drift * 0.63)
        camera.position.lerp(at, onward)
        angle = THREE.MathUtils.lerp(angle, turn.yaw + yaw + gaze.x * 0.067, onward)
        // On narrow screens the eye turns and tilts part of the way to the manta, then to the whales.
        let tilt = THREE.MathUtils.lerp(camera.rotation.x, turn.pitch - gaze.y * 0.07, onward)
        const follow = (object: THREE.Object3D, share: number) => {
          if (share <= 0) return
          object.getWorldPosition(spot).sub(camera.position)
          const d = Math.atan2(-spot.x, -spot.z) - angle
          angle += share * Math.atan2(Math.sin(d), Math.cos(d))
          tilt += share * (Math.asin(THREE.MathUtils.clamp(spot.y / Math.max(spot.length(), 1e-3), -1, 1)) - tilt)
        }
        follow(visitor.mesh, portrait * onward * weight(0.555, 0.067) * 0.64)
        follow(ray.group, portrait * onward * weight(0.765, 0.045) * 0.7)
        follow(pod.group.children[0], portrait * onward * weight(0.925, 0.06) * 0.75)
        camera.rotation.set(tilt, angle, 0)
      }
      // Near the surface the two worlds share one eye.
      if (pose && pose.hold > 0) {
        const k = pose.hold, mix = THREE.MathUtils.lerp
        camera.position.set(mix(camera.position.x, pose.x, k), mix(camera.position.y, pose.y, k), mix(camera.position.z, pose.z, k))
        camera.rotation.set(mix(camera.rotation.x, pose.pitch, k), mix(camera.rotation.y, pose.yaw, k), pose.roll * k)
        camera.fov = mix(lens, pose.fov, k)
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      return angle
    },
    render(renderer: THREE.WebGLRenderer) {
      renderer.render(scene, camera)
    },
    dispose() {
      disposed = true
      follow.dispose()
      plain.dispose()
      pieces.dispose()
      grass.dispose()
      dust.dispose()
      bed.dispose()
      bloom.dispose()
      spiral.dispose()
      school.dispose()
      pod.dispose()
      visitor.dispose()
      ray.dispose()
    },
  }
}
