import type { SlowSwell } from './surface/waves'
import * as THREE from 'three'
import { surface } from './surface/surface'
import { water } from './deep/water'
import { descent, REEF_Z } from './deep/descent'
import { scrollAtDepth } from './deep/plan'
import { SEA } from './deep/light'
import { sailboat } from './surface/sailboat'
import { paperVessel } from './paper/boat'
import { passage } from './ocean/passage'
import { wakeField } from './ocean/wake'
import { lens } from './ocean/lens'
import { lookout, narrow } from './ocean/look'
import { world as reefWorld } from './ocean/world'
import { genesis, LANDFALL, LENGTH, PACE } from './ocean/genesis'
import { planet } from './ocean/planet'
import { veilAt } from './ocean/orbit'
import { patience, rehearse } from './ocean/gentle'
import { clock, type Part, type Weather } from './sky/clock'
import { sunAt } from './sky/arc'
import { film } from './deep/film'

const { smoothstep, damp } = THREE.MathUtils
// The moment on the sea's clock when the turtle crosses the reef in full view.
const REEF = 51.6
export type PaperCue = 'crease' | 'contact' | 'release' | 'gone'

// Joins the surface, the passage through the waterline and the reef below.
export function ocean(
  canvas: HTMLCanvasElement,
  paused: boolean,
  onDepth: (depth: number) => void,
  onTouch: (x: number) => void,
  onPaper: (kind: PaperCue, strength: number) => void,
  // Present when the opening should play. Receives its clock, then -1 at the end.
  onBirth?: (seconds: number, held: number) => void,
  mountains = false,
) {
  // Probe the same canvas with Three's attributes. A missing context is an
  // expected fallback, before Three installs listeners and logs an error.
  const options = { powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true } as const
  if (!canvas.getContext('webgl2', { ...options, alpha: true })) throw Error('WebGL unavailable')
  const renderer = new THREE.WebGLRenderer({ canvas, ...options })
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    renderer.dispose()
    throw Error('Floating point rendering unavailable')
  }
  const fail = () => { if (!disposed) canvas.dispatchEvent(new Event('oceanerror')) }
  renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
    console.error(gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment))
    queueMicrotask(fail)
  }
  renderer.autoClear = false
  const modest = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 560
  const time = { value: 12 }, depth = { value: 0 }
  const resolution = new THREE.Vector2()
  let ready = false, disposed = false
  const reveal = mountains ? { value: 0 } : undefined
  const pause = patience(() => !disposed, modest ? 4 : 6), above = surface(renderer, time, modest, pause, reveal)
  const { camera, light } = above.world
  const { night } = light
  // One clock moves the sun, the moon, the stars and the weather.
  const hours = clock(1 + Math.floor(Math.random() * 1e9)), sky = hours.sky
  let suspended = false
  const controls = lookout(canvas, () => paused || suspended)
  let flight: ReturnType<typeof import('./surface/terrain').crossing> | undefined
  // Preview only. One mesh per resident tile, including hidden fallback parents.
  if (reveal) Object.defineProperty(canvas, 'crossing', {
    configurable: true,
    get() {
      const { x, y, z } = camera.position
      const tiles = []
      for (const group of above.things.children) for (const mesh of group.children) {
        if (!(mesh instanceof THREE.Mesh) || mesh.material.uniforms?.reveal !== reveal || !mesh.material.uniforms.refined) continue
        const p = mesh.geometry.getAttribute('position')
        tiles.push({ x: p.getX(0), z: p.getZ(0), step: p.getX(1) - p.getX(0),
          height: (i: number) => p.getY(i), mask: mesh.visible ? mesh.material.uniforms.refined.value.toArray() : null })
      }
      return { passes: structuredClone(above.profile), width: resolution.x, height: resolution.y, x, y, z, modest, speed: controls.speed, yaw: controls.yaw.value, tiles }
    },
  })
  let glideGeneration = 0
  function glide(enabled: boolean) {
    controls.glide(enabled)
    if (!reveal) return
    const generation = ++glideGeneration
    if (!enabled) {
      if (!flight) return
      flight.exit()
      flight = undefined
      // Exit runs before paint. A paused glide has no next animation frame.
      if (ready && !disposed) render(0)
      return
    }
    void import('./surface/terrain').then(({ crossing }) => {
      if (disposed || generation !== glideGeneration || flight) return
      flight = crossing(renderer, above, modest, controls, reveal)
    }).catch(error => console.warn('Mountain preview unavailable', error))
  }
  const ride = passage(), wake = wakeField()
  const deep = water(time, depth, above.weather.uniforms, above.weather.light, above.field, modest)
  const optics = lens(wake, depth, night, deep.line)
  const ripple = Array.from({ length: 5 }, () => new THREE.Vector3(0, 0, -100))
  const marine = reefWorld(time, ripple, night, deep)
  // The reef as it is seen through the surface, from the air.
  const peek = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: true })
  above.water.uniforms.deepView.value = peek.texture
  const sail = sailboat(above.world)
  const story = paperVessel(above.world)
  story.onEvent = onPaper
  above.things.add(sail.object, story.object)
  let next = 0, target = 0, diveReady = false, dark = false, haste = 1
  // A long stillness lets the weather settle by itself: after half a minute the
  // wind starts to drop, by two minutes the water is close to glass and the
  // clouds drift slower. Any return to the controls lets it ease back gently.
  let settling = false, settled = 0, calm = 0
  const calmAt = (t: number) => Math.min(1, Math.max(0, (t - 30) / 90)) ** 1.3
  // Seconds since the picture appeared. Cloud shadow lifts during the first few.
  let since = paused ? 60 : 0
  let birth = onBirth && !paused ? 0 : -1
  if (birth === 0) since = 20.1
  // Align the continuous sea clock with the turtle pass at reef entry.
  if (birth === 0) time.value = REEF - 11.8 / PACE
  let landed = birth < 0, hurry = false, idle = 0, cloud = 0, dived = false
  const held = 0
  const earth = birth === 0 ? planet(modest) : undefined
  const gaze = new THREE.Vector2(), aim = new THREE.Vector2()
  let zoom = 0
  // The first sky, painted a tile at a time.
  const heaven = above.weather.prepare(pause, 32).then(() => above.weather.whole(sky, pause, 24))
  const stars = above.weather.stars
  const loading = Promise.all([
    above.ready.then(() => earth && !disposed ? above.solid().catch(() => { hurry = true }) : undefined),
    marine.garden(renderer, pause),
    heaven, stars.catch(() => {}), deep.prepare(renderer), optics.precompile(renderer),
    earth?.precompile(renderer),
    earth?.load(renderer, pause).then(() => earth.refine(renderer, pause)).catch(() => { hurry = true }),
  ]).then(async () => {
    if (disposed) return
    if (earth) above.form(0)
    await warm()
    if (disposed) return
    landed = ready = true
    if (earth && (hurry || !marine.ready())) finishBirth()
    render(0)
    canvas.dataset.ready = 'true'
    canvas.dispatchEvent(new Event('oceanready'))
    sync()
    if (!earth) {
      if (paused) seek(target)
      if (target > 0) queueDive()
    }
  }).catch(() => { if (!disposed) fail() })

  // Hold at the garden while the next stretch loads. A dive request
  // takes priority over waiting for idle slots, but still yields frames.
  const available = () => diveReady ? target : Math.min(target, 0.555)
  let queued = false
  function queueDive() {
    if (queued) return
    queued = true
    const idleSlot = async () => {
      if (disposed) return
      if (target > 0) return pause()
      await new Promise<void>(done => {
        if (window.requestIdleCallback) window.requestIdleCallback(() => done(), { timeout: 500 })
        else setTimeout(done, 32)
      })
    }
    void marine.prepare(renderer, pause, idleSlot).catch(error => {
      if (!disposed) console.warn('Dive preparation incomplete', error)
    }).then(() => {
      if (disposed) return
      diveReady = true
      canvas.removeAttribute('aria-busy')
      if (paused) seek(target)
    })
  }
  stars.then(() => {
    if (disposed) return
    canvas.dataset.stars = 'true'
    canvas.dispatchEvent(new Event('nightready'))
  }, () => {})
  async function warm() {
    const rising = birth >= 0
    await above.precompile()
    if (disposed) return
    await rehearse(renderer, above.scene, camera, pause, () => disposed)
    if (disposed) return
    // Exercise the two offscreen buffers first used in the fall and cloud.
    if (earth && !hurry) {
      const { x: w, y: h } = resolution
      optics.begin(renderer, resolution, 0, true)
      above.paint(renderer.getRenderTarget() as THREE.WebGLRenderTarget, () => {
        earth.draw(renderer, 8.01, 8.01, 0, w / h, 46, w, h)
        earth.veil(renderer, 9, 1, w / h, 46, -0.5, w, h)
      })
      renderer.setRenderTarget(null)
      await pause()
      if (disposed) return
    }
    const now = depth.value
    depth.value = 0.4
    marine.frame(0.4, resolution.x / resolution.y, 0.016, 0, resolution.y)
    marine.cast(renderer)
    await new Promise(requestAnimationFrame)
    if (disposed) return
    if (rising) above.form(0.5, 0.5, 0)
    optics.begin(renderer, resolution, 0, true)
    picture(renderer.getRenderTarget() as THREE.WebGLRenderTarget, 0.016)
    deep.beams(renderer, resolution.x, resolution.y)
    depth.value = now
    marine.frame(0, resolution.x / resolution.y, 0.016, 0, resolution.y)
    above.water.uniforms.glass.value = 0
    renderer.setRenderTarget(null)
    if (rising) above.form(0)
  }
  function finishBirth() {
    if (birth < 0) return
    if (!landed) {
      hurry = true
      return
    }
    // Skipping before the weather has cleared still earns the sunlight's arrival.
    if (birth < LENGTH) since = birth < 17.8 ? 0 : 20.1
    birth = -1
    hours.rise(1)
    above.form(1)
    above.field.storm.value = 1
    above.weather.uniforms.tempest.value = 0
    above.weather.uniforms.home.value.set(0, 0)
    earth?.dispose()
    depth.value = available()
    if (target > 0) queueDive()
    onDepth(depth.value)
    onBirth?.(-1, held)
  }
  let rhythm: SlowSwell = 'off'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const blue = film(canvas)
  function aimCamera(dt: number) {
    const aspect = resolution.x / resolution.y, tall = 1 - smoothstep(aspect, 0.6, 1.35)
    const way = descent(depth.value), fly = controls.flight.value
    const settle = (1 - smoothstep(since, 0.4, 9)) ** 2
    camera.fov = narrow(THREE.MathUtils.lerp(46 + 13 * tall, 56, way.wide) + zoom, controls.zoom)
    const x = controls.offset.x + 0.5 * gaze.x + 0.16 * Math.sin(0.21 * time.value)
    const z = -controls.offset.y - depth.value * 7.7
    const surfaceShare = birth < 0 ? (1 - fly) * (1 - smoothstep(depth.value, 0.02, 0.26)) : 0
    const strength = surfaceShare * (reduced.matches ? 0.35 : 1) * (1 - 0.5 * calm)
    const level = above.field.rhythm(rhythm, dt, x, z, strength)
    // Keep the water's full crest out of the camera path.
    const bob = reduced.matches ? 1 - surfaceShare * above.field.rhythmBlend : 1
    const swellHeight = above.field.height(x, z, true) * bob
    const lift = reduced.matches ? 0 : 0.03 * level
    const standing = way.y + 1.1 * settle
    const flying = 2.1 * Math.exp(controls.altitude * 1.45)
    camera.position.set(x, lift + standing * (1 - fly) + flying * fly + swellHeight * (0.82 - 0.4 * Math.min(1, fly * controls.altitude)) * (1 - smoothstep(depth.value, 0.45, 0.56)), z)
    const perScreen = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const home = 0.1 + 0.012 * tall + 0.05 * settle
    camera.rotation.set(
      home * (1 - fly) - Math.atan((controls.pitch + 0.028 * gaze.y + Math.min(controls.altitude, 2.35) * 0.1 * fly) * perScreen) + way.pitch + 0.005 * Math.sin(time.value * 0.61),
      controls.yaw.value + (0.16 + 0.12 * tall) * (1 - fly) - 0.05 * gaze.x + 0.006 * Math.sin(0.18 * time.value),
      controls.bank.value + 0.006 * Math.sin(time.value * 0.47),
      'YXZ',
    )
  }
  function render(dt: number, now = birth >= 0 ? genesis(birth) : undefined) {
    if (!ready) return
    since += birth < 0 ? dt : 0
    controls.update(dt)
    if (dt > 0) {
      const { x, y, z } = sky.sun
      if (now) hours.rise(now.sun)
      hours.update(dt)
      // When the hours fly, the sky is repainted faster to keep up with them.
      // Under the storm the clouds are hardly seen, so they need not keep up.
      const hidden = birth >= 0 ? above.weather.uniforms.tempest.value : 0
      haste = damp(haste, 1 + (1 - hidden) * Math.min(birth >= 0 ? 3.4 : 2.2, (Math.hypot(sky.sun.x - x, sky.sun.y - y, sky.sun.z - z) / dt) * 9), 3, dt)
    }
    const aspect = resolution.x / resolution.y
    zoom = now?.zoom ?? 0
    if (earth && now) {
      idle += dt
      cloud += dt
      if (birth < LANDFALL || !landed) {
        deep.line.split.value = 0
        optics.begin(renderer, resolution, dt)
        above.paint(renderer.getRenderTarget() as THREE.WebGLRenderTarget, () => {
          earth.draw(renderer, birth, idle, held, aspect, 46, resolution.x, resolution.y)
          earth.veil(renderer, cloud, veilAt(birth), aspect, 46, -0.5, resolution.x, resolution.y)
        })
        optics.end(renderer)
        return
      }
      const weather = above.weather.uniforms
      weather.tempest.value = now.tempest
      // Cloud closes over the sea while the land is rising, then breaks.
      const { weather: w } = sky, k = now.tempest
      w.cumulus += (0.95 - w.cumulus) * k
      w.grey += (0.62 - w.grey) * k
      w.mist += (0.5 - w.mist) * k
      weather.home.value.set(now.x, now.z)
      above.form(now.form, now.green, now.settle)
      above.field.storm.value = now.storm
    }
    light.shade.value = above.weather.uniforms.shadeHere.value
    gaze.lerp(aim, 1 - Math.exp(-dt * 1.6))
    const dry = depth.value < 0.575
    if (dry) {
      aimCamera(dt)
      flight?.advance(dt)
      if (now) {
        camera.position.x += now.x
        camera.position.y += now.y
        camera.position.z += now.z
        camera.rotation.y += now.turn
        camera.rotation.x += now.pitch + now.tremble * Math.sin(time.value * 31) * Math.sin(time.value * 7.3)
        camera.rotation.z += now.tremble * 0.7 * Math.sin(time.value * 27 + 1)
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      sail.update(dt, birth >= 0 ? smoothstep(birth, 20, 22) : 1 - smoothstep(story.presence.value, 0.2, 0.9))
    }
    story.update(dt, paused)
    wake.update(dt)
    optics.begin(renderer, resolution, dt, !!now)
    const frame = renderer.getRenderTarget() as THREE.WebGLRenderTarget
    picture(frame, dt, earth && now && birth < 11.8 ? () => earth.veil(renderer, cloud, veilAt(birth), aspect, camera.fov, camera.rotation.x, resolution.x, resolution.y) : undefined)
    optics.end(renderer)
  }
  // One frame of sea, sky and reef. The window in front of the eye decides what
  // is seen: air above the waterline, water below it, and often both at once.
  let study: { scene: THREE.Scene; track: (dt: number) => void } | undefined
  function picture(frame: THREE.WebGLRenderTarget, dt: number, over?: () => void) {
    const d = depth.value, { x: w, y: h } = resolution, aspect = w / h, wet = d > 0.02
    // The reef travels with the visitor, wherever on the open sea they are.
    const { home } = above.weather.uniforms, x = controls.offset.x + home.value.x, z = home.value.y - controls.offset.y
    settled = settling ? settled + dt : 0
    calm += (Math.max(calmAt(settled), settling ? calm : 0) - calm) * (settling ? 1 - Math.exp(-dt / 4) : 1 - Math.exp(-dt / 9))
    above.water.uniforms.calm.value = calm
    if (birth < 0) above.field.storm.value = 1 - 0.3 * calm
    above.prepare(sky, dt, haste * (1 - 0.6 * calm), calm)
    deep.uniforms.shift.value.set(x, z - REEF_Z)
    blue.update(d, time.value, paused || suspended || reduced.matches)
    marine.frame(d, aspect, dt, controls.yaw.value, h, {
      x: camera.position.x - x, y: camera.position.y + SEA, z: camera.position.z - z + REEF_Z,
      pitch: camera.rotation.x, yaw: camera.rotation.y, roll: camera.rotation.z, fov: camera.fov, hold: 1 - smoothstep(d, 0.47, 0.57), zoom: controls.zoom,
    })
    study?.track(dt)
    deep.update(renderer, wet)
    if (d > .82) {
      const { x, y, z } = deep.uniforms.wide.value
      blue.water(x, y, z, night.value)
    }
    if (wet && !study) marine.cast(renderer)
    // Where daylight ends, the visitor has a light of their own. It looks where they look.
    const { lamp, aimed } = deep.uniforms, tall = Math.tan((marine.camera.fov * Math.PI) / 360)
    const dusk = Math.max(smoothstep(d, 0.75, 0.93), night.value * smoothstep(d, 0.5, 0.58))
    lamp.value.set(15, 12, 9).multiplyScalar(dusk * (1 + 0.03 * Math.sin(time.value * 1.7)))
    aimed.value.set(2 * gaze.x * tall * aspect, 2 * gaze.y * tall - 0.05, -1).applyQuaternion(marine.camera.quaternion).normalize()
    const half = Math.tan((camera.fov * Math.PI) / 360) * Math.cos(camera.rotation.x), lean = Math.sin(camera.rotation.x)
    const high = camera.position.y - above.field.height(camera.position.x, camera.position.z), reach = 0.34 + 0.2 * above.field.storm.value * Number(d > 0)
    // Beside the paper boat the eye stays just above the water: never half under it.
    const boating = story.object.visible && d <= 0.02
    const touching = !boating && high + 0.9 * (lean - half) < reach, under = !!study || d >= 0.575 || high + 0.9 * (lean + half) < -reach
    deep.line.split.value = touching && !under ? 1 : 0
    const below = () => {
      deep.view(marine.camera, h, !under)
      renderer.clearDepth()
      deep.background(renderer)
      if (study) renderer.render(study.scene, marine.camera)
      else marine.render(renderer)
      deep.beams(renderer, w, h)
    }
    if (under) {
      above.paint(frame, below, night.value)
      return
    }
    const glass = above.water.uniforms.glass
    glass.value = wet ? descent(d).glass * (1 - controls.flight.value) : 0
    if (glass.value > 0) {
      const scale = modest ? 0.4 : 0.5, pw = Math.ceil(w * scale), ph = Math.ceil(h * scale)
      if (peek.width !== pw || peek.height !== ph) peek.setSize(pw, ph)
      renderer.setRenderTarget(peek)
      renderer.clear()
      deep.view(marine.camera, ph, false)
      deep.background(renderer)
      marine.render(renderer)
    }
    // Reflections near the paper boat use the height of its own patch of sea.
    const hull = story.object.children[0].position
    above.mirrorLevel.value = story.object.visible && hull.y < 1.3 ? above.world.waterHeight(hull.x, hull.z) : 0
    above.draw(frame, () => { if (touching) below(); over?.() }, sky.weather.rain * (1 - smoothstep(d, 0.28, 0.4)))
  }
  // A still picture of another hour.
  function still() { void heaven.then(() => above.weather.whole(sky)).then(() => { if (!disposed) render(0) }) }
  let trail = { x: 1e9, z: 0 }
  function touchWater(u: number, v: number, tap: boolean) {
    const hit = above.pick(u, v)
    if (!hit || hit.distance > (tap ? 90 : 26)) return false
    if (!tap && Math.hypot(hit.x - trail.x, hit.z - trail.z) < 0.16 + hit.distance * 0.035) return false
    trail = hit
    above.world.ring(hit.x, hit.z, tap ? 1 : 0.3)
    return true
  }
  function look(e: PointerEvent) {
    if (canvas.dataset.looking === 'true' || paused || birth >= 0) return
    const u = e.clientX / innerWidth, v = 1 - e.clientY / innerHeight
    aim.set(u - 0.5, v - 0.5)
    if (e.pointerType !== 'mouse') return
    if (depth.value > 0.46) {
      wake.disturb(u, v, false)
      // In the dark a moving hand leaves a trail of living light.
      const last = ripple[(next + ripple.length - 1) % ripple.length]
      if (Math.max(night.value, smoothstep(depth.value, 0.8, 0.95)) > 0.5 && Math.hypot(u - last.x, v - last.y) > 0.05 && time.value - last.z > 0.14) ripple[next++ % ripple.length].set(u, v, time.value)
    } else touchWater(u, v, false)
    marine.look(u - 0.5, v - 0.5)
  }
  function touch(e: MouseEvent) {
    if (paused || birth >= 0) return
    const u = e.clientX / innerWidth, v = 1 - e.clientY / innerHeight
    if (depth.value > 0.46) {
      wake.disturb(u, v, true)
      ripple[next++ % ripple.length].set(u, v, time.value)
    } else if (!touchWater(u, v, true)) return
    onTouch(u)
  }
  // Adjust resolution from two-second windows so single slow frames don't show.
  const best = 1
  let trial: { fps: number; quality: number } | null = null, ceiling = 0
  let quality: number = best, sampled = 0, frames = 0, steady = 0, frame = 0, last = 0
  function measure(elapsed: number) {
    // The opening keeps the quality it started with.
    if (!ready || birth >= 0 || since < 3) return
    frames++
    sampled += Math.min(elapsed, 0.1)
    if (sampled < 2) return
    const fps = frames / sampled
    sampled = frames = 0
    // Some screens and power-saving modes cap the rate. If a smaller picture
    // was no faster, the picture was never the problem, so give it back.
    if (trial && fps < trial.fps * 1.08) {
      ceiling = fps
      quality = trial.quality
      trial = null
      size()
      return
    }
    trial = null
    if (Math.abs(fps - ceiling) > 5) ceiling = 0
    steady = fps > 50 || ceiling ? steady + 1 : 0
    if (fps < 42 && !ceiling && quality > 0.5) {
      trial = { fps, quality }
      quality = Math.max(0.5, quality - 0.15)
      steady = 0
      size()
    } else if (steady >= 4 && quality < best) {
      quality = Math.min(best, quality + 0.05)
      steady = 0
      size()
    }
  }
  function draw(now: number) {
    const elapsed = (now - last) / 1000
    // Very fast displays rest every other frame. Others follow the screen.
    if (elapsed >= 1 / 100) {
      const dt = Math.min(birth >= 0 ? 1 / 30 : 0.1, elapsed)
      measure(elapsed)
      time.value += dt
      const previous = depth.value
      let pose
      if (birth >= 0 && ready) {
        birth += dt * PACE
        if (birth >= LENGTH) finishBirth()
        else {
          pose = genesis(birth)
          depth.value = pose.depth
          if (!dived && depth.value > 0.47) { dived = true; marine.awake() }
          onBirth?.(birth, held)
        }
      } else depth.value = ride.advance(previous, available(), dt)
      if (previous !== depth.value && birth < 0) onDepth(depth.value)
      render(dt, pose)
      last = now
    }
    frame = requestAnimationFrame(draw)
  }
  function seek(value: number) {
    target = value
    if (!diveReady && value > 0.555) canvas.setAttribute('aria-busy', 'true')
    else canvas.removeAttribute('aria-busy')
    if (birth >= 0) return
    if (ready && !diveReady && value > 0) queueDive()
    if (paused && ready) { depth.value = available(); onDepth(depth.value); render(0) }
  }
  function size() {
    // Keep DOM at native resolution. On high-density phones start at 75%
    // of device resolution, then let sustained frame times set the scale.
    const density = modest ? Math.min(2.25, Math.max(1.75, devicePixelRatio * .75)) : 2
    const scale = quality * Math.min(devicePixelRatio, density, Math.sqrt((modest ? 1550000 : 3400000) / (innerWidth * innerHeight)))
    if (resolution.x === Math.floor(innerWidth * scale) && resolution.y === Math.floor(innerHeight * scale)) return
    renderer.setSize(innerWidth * scale, innerHeight * scale, false)
    renderer.getDrawingBufferSize(resolution)
    above.size(resolution.x, resolution.y)
    wake.resize(resolution.x / resolution.y)
  }
  function resize() {
    const w = resolution.x, h = resolution.y
    size()
    if (w !== resolution.x || h !== resolution.y) render(0)
  }
  function sync() {
    blue.update(depth.value, time.value, paused || suspended || reduced.matches)
    cancelAnimationFrame(frame)
    last = performance.now()
    if (ready && !suspended && !paused && !document.hidden) frame = requestAnimationFrame(draw)
  }
  resize()
  sync()
  canvas.addEventListener('pointermove', look)
  canvas.addEventListener('click', touch)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', sync)
  return {
    seek,
    // Studio only. Keep the actual water, lighting and frame clock.
    async inspection() {
      await loading
      return {
        time, light: deep.uniforms, camera: marine.camera,
        start(at: number, subject: THREE.Scene, track: (dt: number) => void) {
          study = { scene: subject, track }
          target = depth.value = at
          diveReady = true
          paused = false
          sync()
        },
      }
    },
    // One exact moment, held still. Used by the studio page.
    async pose(at: { depth: number; time: number; part?: Part; weather?: Weather['name']; turn?: number; drift?: number[]; yaw: number; birth?: number; place?: number[]; lift?: number; calm?: number }) {
      await loading
      if (at.birth !== undefined && earth) {
        cancelAnimationFrame(frame)
        ready = landed = true
        birth = at.birth
        time.value = at.time
        idle = cloud = at.birth
        depth.value = genesis(birth).depth
        for (let i = 0; i < 70 && birth < 8; i++) earth.draw(renderer, birth, idle, 0, 1.6, 46, 16, 9)
        for (let i = 0; i < 3; i++) { cancelAnimationFrame(frame); render(0.0001) }
        await above.weather.whole(sky)
        render(0)
        return
      }
      await Promise.all([above.ready, heaven, stars])
      await marine.prepare(renderer, pause)
      since = 60
      hours.seek(at.part ?? 'morning', at.weather ?? 'fair')
      if (at.turn !== undefined) { sky.turn = at.turn; sky.sun.fromArray(sunAt(at.turn, [0, 0, 0])) }
      target = depth.value = at.depth
      time.value = at.time
      controls.yaw.value = at.yaw
      // Studio: stand somewhere else on the sea, and as high as a glider can climb.
      if (at.place) controls.offset.set(at.place[0], at.place[1])
      if (at.lift !== undefined) controls.hover(at.lift)
      if (at.calm !== undefined) { calm = at.calm; settling = at.calm > 0 }
      if (at.drift) above.weather.clouds.drift.fromArray(at.drift)
      await above.weather.whole(sky)
      for (let i = 0; i < 3; i++) render(0)
    },
    skip: finishBirth,
    stage(...args: Parameters<typeof story.stage>) { story.stage(...args); if (paused) render(0) },
    steer(value: number) { story.steer(value); if (paused) render(0) },
    trace(u: number, v: number, tap: boolean) { if (!paused) touchWater(u, v, tap) },
    center: controls.center,
    glide,
    lift: controls.lift,
    sky, weather: above.weather, renderer,
    rain(value: boolean) { hours.rain(value || null); if (paused) still() },
    light(night: boolean) { if (dark !== night) { dark = night; hours.choose(night, paused) } if (paused) still() },
    suspend(value: boolean) { suspended = value; sync() },
    slowSwell(value: SlowSwell) { rhythm = value },
    settle(value: boolean) { settling = value },
    // Height of the eye above the sea, for sound.
    height: () => camera.position.y,
    pause(value: boolean) {
      if (paused === value) return
      paused = value
      if (paused) {
        finishBirth()
        ride.reset()
        target = depth.value
        if (since < 20) { since = 60; render(0) }
        window.scrollTo({ top: scrollAtDepth(depth.value) * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' })
      }
      sync()
    },
    dispose() {
      disposed = true
      if (reveal) Reflect.deleteProperty(canvas, 'crossing')
      canvas.removeAttribute('aria-busy')
      cancelAnimationFrame(frame)
      canvas.removeEventListener('click', touch)
      canvas.removeEventListener('pointermove', look)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', sync)
      flight?.exit()
      earth?.dispose()
      blue.dispose()
      for (const part of [controls, above, sail, story, optics, wake, marine, deep, peek, renderer]) part.dispose()
    },
  }
}
