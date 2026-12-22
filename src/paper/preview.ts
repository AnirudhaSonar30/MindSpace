import * as T from 'three'
import { paperVessel } from './boat'
import type { SurfaceWorld } from '../surface/contract'

// Isolated camera study. t=0 is the instant the writing flap closes.
const renderer = new T.WebGLRenderer({ antialias: true })
document.body.append(renderer.domElement)
const camera = new T.PerspectiveCamera(47, 1, 0.08, 500)
camera.position.y = 1.8
camera.rotation.x = -0.085
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.78
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight)
}
resize()
window.addEventListener('resize', resize)
const scene = new T.Scene()
scene.background = new T.Color(0xb4daec)
const sea = new T.Mesh(new T.PlaneGeometry(650, 650), new T.MeshBasicMaterial({ color: 0x427890 }))
sea.rotation.x = -Math.PI / 2
scene.add(sea)
const world: SurfaceWorld = {
  camera,
  time: { value: 0 },
  light: {
    sunDirection: { value: new T.Vector3(0.55, 0.62, 0.56).normalize() },
    sunColour: { value: new T.Color(9.6, 8.75, 7.5) },
    skyLight: { value: new T.Color(1.25, 1.6, 2.25) },
    groundLight: { value: new T.Color(0.25, 0.48, 0.81) },
    shade: { value: 1 },
    rain: { value: 0 },
    night: { value: 0 },
  },
  waterHeight: () => 0,
  waterNormal: (_x, _z, n) => n.set(0, 1, 0),
  ring: () => {},
}
const boat = paperVessel(world)
scene.add(boat.object)
// Production grades in a separate pass. Encode the study directly to sRGB.
const paper = (boat.object.children[0] as T.Mesh<T.BufferGeometry, T.ShaderMaterial>).material
paper.fragmentShader = paper.fragmentShader.replace(
  /}\s*$/,
  '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
)
boat.stage(2, undefined, () => boat.stage(3))
let released = false
function step(dt: number) {
  world.time.value += dt
  if (!released && world.time.value >= 11) {
    released = true
    boat.stage(4, undefined, () => boat.stage(5))
  }
  boat.update(dt, false)
}
const t = new URLSearchParams(location.search).get('t')
if (t !== null) {
  const end = T.MathUtils.clamp(Number(t) || 0, 0, 60)
  for (let i = 0; i < Math.floor(end * 60); i++) step(1 / 60)
  step(Math.max(0, end - world.time.value))
  renderer.render(scene, camera)
} else {
  const clock = new T.Clock()
  renderer.setAnimationLoop(() => {
    step(Math.min(clock.getDelta(), 0.05))
    renderer.render(scene, camera)
  })
}
