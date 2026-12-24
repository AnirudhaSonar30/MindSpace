import { baitball } from './baitball'
import { turtle } from './turtle'
import { leader } from '../life/leader'
import { current } from './current'
import { reef } from '../reef/reef'
import { kit } from '../reef/kit'
import { seagrass } from '../reef/seagrass'
import { route, facing, ground, WAY_FROM, meetings, met, oldEye, SEA_LEVEL, DIVE_END } from '../deep/plan'
import { shadows } from '../deep/shadow'
import { manta } from './manta'
import * as THREE from 'three'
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
  const spiral = baitball(time, wake, deep.uniforms)
  scene.add(spiral.school)
  // At the end of the way a larger school turns far off over the lagoon:
  // small with distance, slow, the one living thing in view.
  const far = baitball(time, wake, deep.uniforms)
  const school = shoal(time, wake, deep.uniforms), neighbours = shoal(time, wake, deep.uniforms)
  const dust = current(time, wake, deep.uniforms)
  scene.add(dust.points)
  const visitor = turtle(time, deep.uniforms)
  // Lead the shoal: the reef's own fish, following the visitor when asked.
  const game = leader(time, wake, deep.uniforms)
  scene.add(game.group)
  let leading = 0
  scene.add(visitor.mesh)
  const ray = manta(time, deep.uniforms)
  const bed = reef(time, night, wake, deep)
  const pieces = kit(time, night, deep)
  pieces.group.visible = false
  const grass = seagrass(time, night, deep, bed.samples)
  const at = new THREE.Vector3(), sight = new THREE.Vector3()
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
  // Average directions on both sides of each stop, without moving the eye.
  // The longer window anticipates the turn over the drop-off.
  const smooth = THREE.MathUtils.smoothstep
  const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1)
  const directions = Array.from({ length: 531 }, (_, i) => {
    route(WAY_FROM + i / 1000, at, sight)
    return facing(at, sight)
  })
  const course = directions.map((_, i) => {
    const radius = Math.round(20 + 41 * smooth(i, 240, 340))
    const sum = new THREE.Vector2()
    for (let j = 1 - radius; j < radius; j++) {
      const d = directions[THREE.MathUtils.clamp(i + j, 0, directions.length - 1)]
      const w = (radius - Math.abs(j)) / (radius * radius)
      sum.x += w * d.yaw
      sum.y += w * d.pitch
    }
    return sum
  })
  const view = new THREE.Vector2(), target = new THREE.Vector2()
  const presence = new Float32Array(7)
  let last = -1, lastTime = -1
  // The ball turns a few metres ahead of the eye, out in the blue.
  spiral.school.position.z = 3.6
  scene.add(ray.group, bed.group, pieces.group, grass.group)
  // Reef fish all along the way: two communities take turns, each waiting at a
  // stop ahead until the eye has passed the other, so some are always in view.
  const STOPS = [0.52, 0.575, 0.63, 0.685, 0.74, 0.795, 0.85]
  const relay = [school, neighbours].map((animal, k) => {
    const holder = new THREE.Group()
    holder.add(animal.group)
    scene.add(holder)
    return { animal, holder, stops: STOPS.filter((_, i) => i % 2 === k), stop: -1, fade: 0 }
  })
  function settle(r: (typeof relay)[number], stop: number) {
    r.stop = stop
    route(stop, at, sight)
    const turn = facing(at, sight).yaw, c = Math.cos(turn), s = Math.sin(turn)
    r.holder.position.copy(at)
    r.holder.rotation.y = turn
    // Down the wall the eye sinks as it goes: meet them at the height it will pass.
    r.holder.position.y = Math.min(at.y, route(stop + 0.035, at, sight).y)
    // Keep the lowest of them clear of the sand under where they gather.
    let low = Infinity
    const h = r.holder.position
    for (const [x, z] of [[-1.3, -5.4], [1.6, -5.4], [-1.3, -9.3], [1.6, -9.3], [0.2, -7.4]]) low = Math.min(low, h.y - ground(h.x + x * c + z * s, h.z - x * s + z * c))
    r.animal.group.position.set(0, THREE.MathUtils.clamp(2.35 - low, -0.7, 0.9), -3)
  }
  const shown = (d: number, stop: number) => smooth(d, stop - 0.04, stop - 0.015) * (1 - smooth(d, stop + 0.045, stop + 0.07))
  // Each animal is carried to where the long way meets it.
  const up = new THREE.Vector3(0, 1, 0), then = new THREE.Vector3()
  for (const [name, animal] of [['spiral', spiral.school], ['ray', ray.group]] as const) {
    const m = meetings[name], holder = new THREE.Group()
    route((m.at[0] + m.at[1]) / 2, at, sight)
    const turn = facing(at, sight).yaw
    oldEye((m.was[0] + m.was[1]) / 2, then).applyAxisAngle(up, turn)
    holder.rotation.y = turn
    holder.position.copy(at).sub(then)
    holder.add(animal)
    scene.add(holder)
  }
  {
    const holder = new THREE.Group()
    route(DIVE_END, at, sight)
    holder.rotation.y = facing(at, sight).yaw
    holder.position.copy(at)
    far.school.scale.setScalar(2.1)
    far.school.position.set(1.5, 3.2, -3)
    holder.add(far.school)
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
      await Promise.all([bed.planted, grass.planted, visitor.prepare(renderer, camera)])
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
        for (const animal of [school, neighbours, spiral, far, ray, game]) {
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
    // The shoal game: start or end it, and where the visitor points.
    lead(on: boolean, joined?: (x: number) => void) {
      game.play(on, joined)
    },
    point(x: number, y: number) {
      game.point(x, y)
    },
    get shoal() {
      return game.size
    },
    look(x: number, y: number) {
      aim.set(x, y)
    },
    frame(depth: number, aspect: number, dt: number, yaw: number, height: number, pose?: Pose) {
      now = depth
      if (depth <= 0.02) {
        entered = Infinity
        early = false
        presence.fill(0)
        last = -1
        leading = 0
        game.update(0, 0, camera)
        return yaw
      }
      if (!Number.isFinite(entered)) entered = time.value
      // A static render (paused/reduced motion) must still contain the destination.
      const fixed = dt === 0
      const still = fixed && last === depth && lastTime === time.value
      function arrival(id: number, d: number, start: number, full: number, leave: number, end: number, delay: number) {
        const amount = smooth(d, start, full) * (1 - smooth(d, leave, end))
        const want = fixed || (early && id === 1) || time.value >= entered + delay ? amount : 0
        const old = presence[id]
        if (!still) presence[id] = fixed ? want : old + THREE.MathUtils.clamp(want - old, -dt / 2, dt / 2)
        return smooth(presence[id], 0, 1)
      }

      camera.aspect = aspect
      // The visitor's pinch draws the lens in below the water too.
      // While the visitor leads the shoal the view opens a little wider.
      const lens = narrow(56 + 12 * smooth(leading, 0, 1), pose?.zoom ?? 1)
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
      const onward = smooth(depth, WAY_FROM, WAY_FROM + 0.02)
      const index = THREE.MathUtils.clamp((depth - WAY_FROM) * 1000, 0, course.length - 1)
      target.lerpVectors(course[Math.floor(index)], course[Math.ceil(index)], index % 1)
      if (onward > 0) {
        route(depth, at, sight)
        at.x += gaze.x * 0.45 + 0.22 * Math.sin(drift)
        at.y += gaze.y * 0.2 + 0.07 * Math.sin(drift * 0.74)
        at.z += 0.2 * Math.sin(drift * 0.63)
        camera.position.lerp(at, onward)
      }
      camera.rotation.set(target.y - gaze.y * 0.07, yaw + target.x + gaze.x * 0.067, 0)
      // Near the surface the two worlds share one eye.
      if (pose && pose.hold > 0) {
        const k = pose.hold, mix = THREE.MathUtils.lerp
        camera.position.set(mix(camera.position.x, pose.x, k), mix(camera.position.y, pose.y, k), mix(camera.position.z, pose.z, k))
        camera.rotation.set(mix(camera.rotation.x, pose.pitch, k), mix(camera.rotation.y, pose.yaw, k), pose.roll * k)
        camera.fov = mix(lens, pose.fov, k)
      }
      // Damp the automatic framing only. A deliberate pan stays under direct control.
      target.set(camera.rotation.y - yaw, camera.rotation.x)
      if (last < WAY_FROM || depth <= WAY_FROM || (fixed && !still)) view.copy(target)
      else {
        target.sub(view)
        target.multiplyScalar(1 - Math.exp(-dt * 4)).clampLength(0, dt * Math.PI / 30)
        view.add(target)
      }
      lastTime = time.value
      last = depth
      // On a fast return, hand any remaining lag back gradually before the waterline.
      const join = smooth(depth, WAY_FROM, 0.62)
      camera.rotation.set(
        THREE.MathUtils.lerp(camera.rotation.x, view.y, join),
        THREE.MathUtils.lerp(camera.rotation.y, view.x + yaw, join),
        camera.rotation.z,
      )
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      const seen = (name: keyof typeof meetings) => met(meetings[name], depth)
      dust.update(seen('dust'), height)
      bed.update(depth, camera.position, dt, aspect)
      visitor.update(aspect, arrival(1, depth, 0.51, 0.55, 0.576, 0.615, 5))
      for (const r of relay) {
        let best = r.stop, most = r.stop < 0 ? 0 : shown(depth, r.stop)
        for (const stop of r.stops) if (shown(depth, stop) > most) { best = stop; most = shown(depth, stop) }
        // A shoal is either there or gone: it comes and goes over about a second,
        // never left half-dissolved for someone who stops between two meetings.
        const want = r.stop >= 0 && shown(depth, r.stop) >= 0.5 ? 1 : 0
        if (!still) r.fade = fixed ? want : r.fade + THREE.MathUtils.clamp(want - r.fade, -dt / 1.1, dt / 1.1)
        if (best !== r.stop && (r.stop < 0 || (shown(depth, r.stop) < 0.5 && r.fade === 0))) {
          settle(r, best)
          if (fixed) r.fade = shown(depth, best) >= 0.5 ? 1 : 0
        }
        // While the visitor leads, every shoal in sight is theirs: the reef's own step aside.
        r.animal.update(smooth(r.fade, 0, 1) * (1 - smooth(leading, 0, 1)))
      }
      spiral.update(arrival(2, seen('spiral'), 0.57, 0.634, 0.724, 0.769, 4) * (1 - smooth(leading, 0, 1)))
      far.update(arrival(6, depth, DIVE_END - 0.05, DIVE_END - 0.01, 2, 3, 0))
      // The shoal fades in when the game begins and out a while after it ends.
      leading = clamp01(leading + (game.playing ? dt / 1.2 : -dt / 4))
      game.update(fixed ? 0 : smooth(leading, 0, 1), dt, camera)
      ray.update(aspect, arrival(3, seen('ray'), 0.616, 0.65, 0.69, 0.747, 8))
      return camera.rotation.y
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
      spiral.dispose()
      far.dispose()
      school.dispose()
      neighbours.dispose()
      visitor.dispose()
      game.dispose()
      ray.dispose()
    },
  }
}
