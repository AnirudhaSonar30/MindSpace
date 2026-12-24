import * as THREE from 'three'
import { air } from './air'
import { panorama } from './panorama'
import { sea } from './sea'
import { waves } from './waves'
import { grade } from './grade'
import type { SurfaceWorld } from './contract'
import { compile, type Pause } from '../ocean/gentle'
import type { Sky } from '../sky/clock'

// Installed by the studio before creating its ocean. No terrain import here.
export const studioSurface: {
  attach?: (renderer: THREE.WebGLRenderer, air: Record<string, THREE.IUniform>, modest: boolean,
    camera: THREE.PerspectiveCamera, things: THREE.Group) => { dispose(): void; active(): boolean }
} = {}

// The world above the water. One camera, one sun, one set of waves.
export function surface(renderer: THREE.WebGLRenderer, time: { value: number }, modest: boolean, pause: Pause = async () => {}, reveal?: THREE.IUniform<number>) {
  const camera = new THREE.PerspectiveCamera(46, 1, 0.15, 40000)
  camera.rotation.order = 'YXZ'
  const weather = air(renderer, time, modest), field = waves(time, pause)
  const reflection = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: modest ? 0 : 2 })
  const water = sea(weather.uniforms, field, reflection.texture, modest ? 130 : 230)
  const scene = new THREE.Scene(), things = new THREE.Group()
  const crossing = studioSurface.attach?.(renderer, weather.uniforms, modest, camera, things)
  scene.add(things, water.mesh, weather.dome, weather.starfield)
  const finish = grade(modest)
  let width = 1, height = 1, disposed = false
  let land: Awaited<ReturnType<typeof panorama>> | undefined, form = 1
  const ready = panorama(renderer, weather.uniforms, modest, pause, reveal).then((result) => {
    if (disposed) return result.dispose()
    land = result
    land.form(form)
    things.add(land.group)
  })
  // A second camera under the surface looks up at the same things.
  const mirrored = new THREE.PerspectiveCamera(), flip = new THREE.Matrix4(), mirrorLevel = { value: 0 }
  mirrored.matrixAutoUpdate = mirrored.matrixWorldAutoUpdate = false
  const shade = { value: 1 }, rest = new THREE.Vector3()
  const world: SurfaceWorld = {
    camera, time,
    light: { sunDirection: weather.uniforms.sunDirection, sunColour: weather.uniforms.sunColour, skyLight: weather.uniforms.skyLight, groundLight: weather.uniforms.groundLight, shade, night: weather.uniforms.night, rain: weather.uniforms.rain },
    waterHeight: (x, z) => field.height(x, z) + water.lift(x, z),
    waterNormal: (x, z, out) => field.slope(x, z, out).normalize(),
    ring: water.ring,
  }
  // Preview counters measure CPU submission, not GPU completion.
  const pass = () => ({ ms: 0, calls: 0, triangles: 0 })
  const profile = reveal ? { sky: pass(), waves: pass(), mirror: pass(), scene: pass(), grade: pass(), bands: 3 } : undefined
  let start = 0, reset = true
  function begin() {
    reset = renderer.info.autoReset
    renderer.info.autoReset = false
    renderer.info.reset()
    start = performance.now()
  }
  function end(sample: ReturnType<typeof pass>) {
    sample.ms = performance.now() - start
    const { calls, triangles } = renderer.info.render
    sample.calls = calls
    sample.triangles = triangles
    renderer.info.autoReset = reset
  }
  let primed = false
  function prepare(sky: Sky, dt: number, haste = 1, still = 0) {
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (profile) begin()
    weather.update(camera, sky, dt, haste, still)
    land?.follow(camera.position)
    if (land && crossing) land.group.visible = !crossing.active()
    // Lower bound on metres per pixel on the flat high-altitude grid.
    // Match the three cutoff wavelengths in sea.ts, with a safety margin.
    const h = camera.position.y
    const pixel = primed && h >= 150 ? 1.9 * h / (height * camera.projectionMatrix.elements[5]) : 0
    const bands = pixel < .28 * .36 ? 3 : pixel < .28 * 1.9 ? 2
      : pixel < .28 * 9.5 || weather.uniforms.tempest.value > .01 ? 1 : 0
    if (profile) { end(profile.sky); profile.bands = bands; begin() }
    field.draw(renderer, bands)
    primed = true
    if (profile) end(profile.waves)
  }
  return {
    precompile: () => Promise.all([field.ready, compile(renderer, scene, camera), compile(renderer, things, mirrored), field.precompile(renderer), finish.precompile(renderer)]),
    profile, world, things, scene, weather, mirrorLevel, water, ready, field, finish,
    // The solid range is fetched only when the opening will be shown.
    solid: () => land?.solid(pause) ?? Promise.resolve(),
    form(value: number, green = 1, settle = 1) { form = value; land?.form(value, green, settle) },
    // Draws something else entirely through the same film.
    paint(output: THREE.WebGLRenderTarget | null, picture: () => void, night = 0) {
      renderer.setRenderTarget(finish.target)
      renderer.clear()
      picture()
      finish.end(renderer, output, time.value, night)
    },
    size(w: number, h: number) {
      width = w; height = h
      finish.size(w, h)
      reflection.setSize(Math.ceil(w * (modest ? 0.4 : 0.5)), Math.ceil(h * (modest ? 0.4 : 0.5)))
      camera.aspect = w / h
    },
    // Where a screen point meets the moving sea, or null above the horizon.
    pick(u: number, v: number) {
      rest.set(u * 2 - 1, v * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize()
      if (rest.y > -0.012) return null
      let d = camera.position.y / -rest.y
      for (let i = 0; i < 5; i++) d = (camera.position.y - field.height(camera.position.x + rest.x * d, camera.position.z + rest.z * d)) / -rest.y
      return d > 0 && d < 160 ? { x: camera.position.x + rest.x * d, z: camera.position.z + rest.z * d, distance: d } : null
    },
    // Moves the weather and the waves on by one frame.
    prepare,
    draw(output: THREE.WebGLRenderTarget | null, over?: () => void, rain = weather.uniforms.rain.value) {
      water.update(camera, width, height)
      if (profile) begin()
      renderer.setClearColor(0, 0)
      if (water.uniforms.reflection.value > 0) {
        mirrored.projectionMatrix.copy(camera.projectionMatrix)
        mirrored.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
        flip.makeScale(1, -1, 1).setPosition(0, 2 * mirrorLevel.value, 0)
        mirrored.matrixWorld.multiplyMatrices(flip, camera.matrixWorld)
        mirrored.matrixWorldInverse.copy(mirrored.matrixWorld).invert()
        land?.mirror(true)
        renderer.setRenderTarget(reflection)
        renderer.clear()
        renderer.render(things, mirrored)
        land?.mirror(false)
      }
      if (profile) { end(profile.mirror); begin() }
      renderer.setRenderTarget(finish.target)
      renderer.clear()
      renderer.render(scene, camera)
      if (profile) { end(profile.scene); begin() }
      over?.()
      finish.end(renderer, output, time.value, weather.uniforms.night.value, rain)
      if (profile) end(profile.grade)
      renderer.setClearColor(0, 1)
    },
    dispose() { disposed = true; crossing?.dispose(); land?.dispose(); weather.dispose(); field.dispose(); water.dispose(); finish.dispose(); reflection.dispose() },
  }
}
