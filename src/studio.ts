import * as T from 'three'
import { turtle } from './ocean/turtle'
import { manta } from './ocean/manta'
import { whales } from './ocean/whales'
import { baitball } from './ocean/baitball'
import { specimens, vertex } from './life/fish'
import { skin } from './life/skin'

import { studioSurface } from './surface/surface'
import { ocean } from './ocean'
import type { Part, Weather } from './sky/clock'

// Shows one exact moment of the real site, for looking closely and for tests.
// studio.html?depth=.555&time=54&part=sunset&weather=high cloud&yaw=0 or studio.html?birth=2.4
// The page keeps a pose('depth=.6&time=20') for going from moment to moment.
const params = new URLSearchParams(location.search)
const life = params.get('life')
const opening = !life && params.has('birth')
let crossing: ((enabled: boolean) => Promise<void>) | undefined
if (!life && !opening && params.get('terrain') === '1') {
  studioSurface.attach = (renderer, air, modest, camera, things) => {
    let tiles: ReturnType<typeof import('./surface/terrain').terrain> | undefined
    crossing = async enabled => {
      if (!tiles) {
        const { terrain } = await import('./surface/terrain')
        tiles = terrain(renderer, air, modest)
        things.add(tiles.group)
      }
      tiles.group.visible = false
      await tiles.update(camera)
      tiles.group.visible = enabled
    }
    return { active: () => !!tiles?.group.visible, dispose: () => tiles?.dispose() }
  }
}
const scene = ocean(
  document.querySelector('canvas')!,
  !opening,
  () => {},
  () => {},
  () => {},
  opening ? () => {} : undefined,
)
async function pose(query: string) {
  const asked = new URLSearchParams(query),
    number = (key: string, or: number) => Number(asked.get(key) ?? or),
    word = (key: string) => asked.get(key) ?? undefined
  const terrainPose = crossing && asked.get('terrain') !== '0'
  const at = {
    birth: opening ? number('birth', 0) : undefined,
    depth: number('depth', 0),
    time: number('time', 12),
    yaw: number('yaw', 0) * (terrainPose ? Math.PI / 180 : 1),
    part: (word('part') ?? (asked.get('night') === '1' ? 'midnight' : undefined)) as Part,
    weather: word('weather') as Weather['name'],
    turn: asked.has('turn') ? number('turn', 0.35) : undefined,
    drift: asked.get('drift')?.split(',').map(Number),
    place: asked.get('place')?.split(',').map(Number),
    lift: asked.has('lift') ? number('lift', 0) : undefined,
    calm: asked.has('calm') ? number('calm', 0) : undefined,
  }
  // Ocean stores forward travel as positive, studio terrain takes scene x,z.
  if (terrainPose && at.place) at.place[1] *= -1
  await scene.pose(at)
  if (crossing) {
    await crossing(!!terrainPose && (!!at.lift || !!at.place))
    await scene.pose(at)
  }
  // A still pose has no subsequent animation frame to wait for decoding.
  if (at.depth > .88 && !opening) {
    const film = document.querySelector('.deep-film')
    if (film && !film.classList.contains('decoded')) await new Promise<void>(resolve => {
      const done = () => { observer.disconnect(); clearTimeout(timer); resolve() }
      const observer = new MutationObserver(() => { if (film.classList.contains('decoded')) done() })
      const timer = window.setTimeout(done, 32000)
      observer.observe(film, { attributes: true, attributeFilter: ['class'] })
    })
  }
  document.documentElement.dataset.done = query
}
Object.assign(window, { pose, scene })
const preview = life ? inspect(life) : pose(location.search)
preview.catch((error) => console.error(String(error)))

// life: turtle, manta, whale, school, parrotfish, boarfish, snapper, stripey,
// scad, puffer, yellowtail, perch, goatfish, wrasse, sardine, trevally,
// rainbow, sunrise, sweetlips.
async function inspect(name: string) {
  const { time, light, camera, start } = await scene.inspection()
  const subject = new T.Scene(),
    carrier = new T.Group()
  subject.add(carrier)
  const wake = Array.from({ length: 5 }, () => new T.Vector3(0, 0, -100))
  const centre = new T.Vector3()
  let body: T.Object3D, swim: () => void
  let span = 1,
    distance = 2.4,
    defaultDepth = 0.555
  if (name === 'school') {
    const ball = baitball(time, wake, light)
    await ball.prepare(scene.renderer, camera)
    carrier.add(ball.school)
    body = ball.school
    centre.set(0, -0.22, -7.6)
    swim = () => ball.update(1)
    span = 5.6
    distance = 4
    defaultDepth = 0.69
  } else if (['turtle', 'manta', 'whale'].includes(name)) {
    const animal =
      name === 'turtle'
        ? turtle(time, light)
        : name === 'manta'
          ? manta(time, light)
          : whales(time, light)
    await animal.prepare(scene.renderer, camera)
    const root = 'mesh' in animal ? animal.mesh : animal.group
    carrier.add(root)
    body = name === 'whale' ? root.children[0] : root
    if (!body.children.length) throw Error('Missing rig for ' + name)
    swim = () => animal.update(camera.aspect, 1)
    if (name === 'whale') {
      span = 13.5
      distance = 4
      defaultDepth = 0.925
    }
    if (name === 'manta') {
      span = 3.8
      distance = 3.8
      defaultDepth = 0.765
    }
  } else {
    const lengths: Record<string, number> = {
      parrotfish: 0.55,
      boarfish: 0.42,
      snapper: 0.32,
      stripey: 0.17,
      scad: 0.24,
      puffer: 0.11,
      yellowtail: 0.3,
      perch: 0.16,
      goatfish: 0.38,
      wrasse: 0.34,
      sardine: 0.19,
      trevally: 0.7,
      rainbow: 0.18,
      sunrise: 0.28,
      sweetlips: 0.5,
    }
    const fish = (await specimens()).get(name)
    if (!fish || !lengths[name]) throw Error('Unknown fish ' + name)
    const mat = skin(light, fish.material, name, vertex)
    mat.defines.FLOW = 0
    Object.assign(mat.uniforms, {
      presence: { value: 1 },
      visitor: { value: new T.Vector3(100, 0, 0) },
      wake: { value: wake },
    })
    const mesh = new T.InstancedMesh(fish.geometry, mat, 1)
    mesh.setMatrixAt(0, new T.Matrix4().makeScale(lengths[name], lengths[name], lengths[name]))
    carrier.add(mesh)
    body = mesh
    span = lengths[name] * 1.35
    // The circle is swum at 1.4 * .32 m/s. Beat, stroke and bend follow it, as the reef does.
    const length = lengths[name],
      hz = 0.75 + (1.25 * 1.4 * 0.32) / length,
      pose = new T.Matrix4().makeScale(length, length, length)
    swim = () => {
      const t = time.value * 0.32
      body.position.set(1.4 * (1 - Math.cos(t)), 0.04 * Math.sin(2 * t), 1.4 * Math.sin(t))
      body.rotation.y = t
      pose.elements[3] = time.value * hz * 2 * Math.PI
      pose.elements[7] = 1
      pose.elements[11] = (0.5 * length) / 1.4
      mesh.setMatrixAt(0, pose)
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  subject.traverse((o) => {
    if (o instanceof T.Mesh && o.material instanceof T.ShaderMaterial) {
      o.material.defines.STUDIO_CLOSE = 1
      o.material.needsUpdate = true
    }
  })
  const requested = Number(params.get('depth') ?? defaultDepth)
  const depth = Number.isFinite(requested) ? T.MathUtils.clamp(requested, 0.51, 1) : defaultDepth
  const above = params.get('from') === 'above'
  const focus = new T.Vector3(),
    offset = new T.Vector3()
  let elapsed = 0,
    drawn = false
  subject.traverse((o) => {
    if (o instanceof T.Mesh)
      o.onAfterRender = () => {
        drawn = true
      }
  })
  start(depth, subject, (dt) => {
    swim()
    // Keep the swim at the route's depth in open water.
    carrier.position.y = camera.position.y - body.position.y - centre.y
    body.updateWorldMatrix(true, false)
    focus.copy(centre).applyMatrix4(body.matrixWorld)
    const yaw = body.rotation.y
    // studio.html?life=perch&from=above looks down on the swimming body.
    if (above) offset.set(0.02 * Math.cos(yaw), 1, -0.02 * Math.sin(yaw)).setLength(distance)
    else offset.set(Math.cos(yaw), name === 'manta' ? -0.45 : 0.08, -Math.sin(yaw)).setLength(distance)
    camera.position.copy(focus).add(offset)
    camera.lookAt(focus)
    camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(span / (2 * distance * Math.min(camera.aspect, 2))),
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    elapsed = drawn ? elapsed + dt : 0
    drawn = false
    if (elapsed >= 2 && !document.documentElement.hasAttribute('data-done'))
      document.documentElement.dataset.done = location.search
  })
}
