import * as THREE from 'three'
import type { SurfaceWorld } from '../surface/contract'
import { panels, point, beats } from './fold.ts'
const { smoothstep: ease, damp, lerp } = THREE.MathUtils
type Cue = 'crease' | 'contact' | 'release' | 'gone'
export function paperVessel(world: SurfaceWorld) {
  const object = new THREE.Group()
  object.visible = false
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = [],
    uv: number[] = [],
    layers: number[] = []
  panels.forEach((p, index) => {
    for (let i = 1; i < p.points.length - 1; i++) {
      ;[0, i, i + 1].forEach((k) => {
        vertices.push(index, k)
        const v = p.points[k]
        uv.push(p.end * v.x, p.side * v.y)

        layers.push((index + 0.5) / panels.length)
      })
    }
  })
  const position = new THREE.BufferAttribute(new Float32Array((vertices.length / 2) * 3), 3)
  geometry.setAttribute('position', position)
  // Estimate optical density at each facet's centre from nearby layers.
  const density = new THREE.BufferAttribute(new Float32Array(position.count), 1)
  geometry.setAttribute('density', density)
  const facets = Array.from({ length: position.count / 3 }, () => new THREE.Triangle())
  const sample = new THREE.Vector3(),
    nearest = new THREE.Vector3()
  const bounds = facets.map(() => new THREE.Box3())
  function updateLayers() {
    facets.forEach(({ a, b, c }, i) => {
      a.fromBufferAttribute(position, i * 3)
      b.fromBufferAttribute(position, i * 3 + 1)
      c.fromBufferAttribute(position, i * 3 + 2)
      bounds[i].makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).expandByScalar(0.035)
    })
    facets.forEach((face, i) => {
      face.getMidpoint(sample)
      let extra = 0
      for (let k = 0; k < facets.length; k++) {
        if (k === i || !bounds[k].containsPoint(sample)) continue
        const other = facets[k]
        const distance = other.closestPointToPoint(sample, nearest).distanceTo(sample)
        extra += 1 - ease(distance, 0.001, 0.035)
      }
      const opacity = 1 - Math.pow(0.46, extra)
      for (let j = 0; j < 3; j++) density.setX(3 * i + j, opacity)
    })
    density.needsUpdate = true
  }
  for (const [name, data, n] of [
    ['uv', uv, 2],
    ['layer', layers, 1],
  ] as const)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, n))
  const waterLevel = { value: 0 },
    wet = { value: 0 },
    openness = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...world.light, waterLevel, wet, openness },
    side: THREE.DoubleSide,
    vertexShader: `

 attribute float layer,density;
 varying float thick;
 varying vec3 site;
 varying vec2 stock;
 uniform float openness;
 void main(){
 vec3 p=position;
 float curl=pow(abs(uv.x),12.)*sin(uv.y*5.)*.003*openness;
 p.z+=curl;
 site=(modelMatrix*vec4(p,1.)).xyz;
 thick=density;stock=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
 gl_Position.z-=layer*.00009*min(1.,5./gl_Position.w);
 }`,
    fragmentShader: `
 uniform vec3 skyLight,groundLight,sunColour,sunDirection;
 uniform float shade,waterLevel,wet,openness;
 varying float thick;
 varying vec3 site;
 varying vec2 stock;
 float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 void main(){
 vec3 n=normalize(cross(dFdx(site),dFdy(site)));
 float grain=hash(floor(stock*vec2(139.,370.)))-.5;
 float fibre=hash(floor(stock*vec2(470.,89.)))-.5;
 n=normalize(n+.052*vec3(grain,fibre,grain-fibre));
 // Measure creases on the unfolded stock. Triangulation edges stay invisible.
 vec2 st=abs(stock);
 float d=min(st.y,min(abs(st.x-st.y)*.707,abs(st.y-1.)));
 d=min(d,min(1.-st.x,1.414214-st.y));
 d=min(d,abs(st.x+st.y-1.)*.707);
 float px=max(.001,length(fwidth(stock)));
 float cut=(1.-smoothstep(.0,px+.003,d))*openness;
 float trough=(1.-smoothstep(.0,px+.013,d))*openness;
 

 float seam=abs(st.y-1.);
 float flap=exp(-48.*seam)+.65*exp(-60.*abs(st.x-st.y));
 float dotL=dot(n,sunDirection);
 vec3 ambient=mix(groundLight,skyLight,n.y*.5+.5);
 vec3 direct=sunColour*shade*(max(dotL,0.)+max(-dotL,0.)*vec3(.53,.33,.17)*(1.-.72*thick));
 float dampness=wet*(1.-smoothstep(.0,.11,site.y-waterLevel));
 vec3 paper=vec3(.96,.894,.755)*(.94+grain*.043+fibre*.029+.155*cut-.081*trough-.26*dampness);
 float pocket=openness*(1.-smoothstep(.0,.34,abs(stock.x)))*.18;
 vec3 lit=paper*(direct+ambient*(1.-pocket-.12*thick))*.31830989;
 float peak=max(lit.r,max(lit.g,lit.b));
 if(peak>1.2)lit*=(1.2+1.09*(1.-exp(-(peak-1.2)/1.09)))/peak;
 float relief=1.+.07*sin(5.*st.x+2.*st.y)+.08*grain+.045*fibre
   +.22*cut-.35*trough-.21*flap-.16*thick;
 lit*=mix(1.,relief,openness);
 lit=mix(mix(vec3(2.16,1.83,1.33),vec3(1.82,1.44,.95),st.y*.707),lit,smoothstep(0.,.37,openness));
 lit=max(lit,vec3(.48,.43,.35)*shade*(1.-wet)*openness);
 gl_FragColor=vec4(min(lit,vec3(2.29)),1.);
 }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  object.add(mesh)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { wet },
      vertexShader:
        'varying vec2 st;void main(){st=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 st;uniform float wet;void main(){gl_FragColor=vec4(0.,0.,0.,wet*.42*exp(-dot(st,st)*21.));}',
    }),
  )
  object.add(shadow)
  const presence = { value: 0 }
  let phase = 0,
    age = 0,
    lane = 0,
    target = 0,
    last = -1,
    heave = 0,
    nextRing = 0,
    sinking = false
  let finish: (() => void) | undefined, rect: DOMRect | undefined
  const camera = world.camera
  const up = new THREE.Vector3(0, 1, 0),
    normal = up.clone(),
    temp = up.clone(),
    axis = up.clone(),
    q = new THREE.Quaternion(),
    tip = new THREE.Quaternion()
  const centre = new THREE.Vector3()
  const contact = 8.06
  // Seconds for a boat that is let down to go under.
  const SUNK = 15

  const launch = new THREE.Vector3(),
    course = new THREE.Vector3()
  let launchSize = 1
  // aimCamera supplies a fresh pose each frame. Also handle a stationary preview camera.
  let baseY = 0,
    basePitch = 0,
    lastY = NaN,
    lastPitch = NaN
  const api = {
    object,
    presence,
    onEvent: undefined as undefined | ((kind: Cue, strength: number) => void),
    get level() {
      return waterLevel.value
    },
    get farewell() {
      return phase === 5 ? 1 : phase === 4 ? (sinking ? ease(age, 8, SUNK) : ease(age, 24, 46)) : 0
    },
    stage(n: number, r?: DOMRect, done?: () => void, sink = false) {
      if (n === phase) return
      sinking = n === 4 && sink
      phase = n
      object.visible = n >= 2 && n <= 4
      age = 0
      finish = done
      rect = r
      if (n < 3) {
        lane = target = 0
        normal.copy(up)
        nextRing = 0
      }
      if (n === 4) {
        api.onEvent?.('release', 0.6)
        nextRing = 0.1
        target = lane
        course.copy(axis)
      }
    },
    steer(x: number) {
      target = THREE.MathUtils.clamp(x, -1, 1)
    },
    update(dt: number, still: boolean) {
      presence.value = still ? +!!phase : damp(presence.value, +!!phase, 4, dt)
      object.visible = phase >= 2 && phase <= 4
      if (camera.position.y === lastY) camera.position.y = baseY
      if (camera.rotation.x === lastPitch) camera.rotation.x = basePitch
      baseY = camera.position.y
      basePitch = camera.rotation.x
      lastY = lastPitch = NaN
      if (!object.visible) {
        camera.updateMatrixWorld()
        return
      }
      const before = age
      if (!still) age += dt
      const t = phase === 2 ? age : contact + 1
      if (phase === 2)
        beats.forEach((b) => {
          if (before < b && age >= b) api.onEvent?.('crease', 0.52)
        })
      const pose = Math.min(6.92, t)
      if (last !== pose) {
        last = pose
        for (let i = 0; i < vertices.length; i += 2) {
          const p = panels[vertices[i]],
            v = point(p, p.points[vertices[i + 1]], pose)
          position.setXYZ(i / 2, v.x, -v.y, v.z)
        }
        position.needsUpdate = true
        updateLayers()
        geometry.computeBoundingBox()
        geometry.boundingBox!.getCenter(centre)
      }
      const away = phase === 4 ? age : 0
      const land = ease(t, 6.6, contact)
      openness.value = ease(t, 0.1, 0.8)
      wet.value = ease(t, 7.92, contact + 0.18)
      const dip = ease(t, 6.28, contact) * (1 - ease(away, 4, 21))
      lastY = camera.position.y = lerp(
        baseY,
        0.82 + world.waterHeight(camera.position.x, camera.position.z) * 0.65,
        dip,
      )
      lastPitch = camera.rotation.x = lerp(basePitch, -0.16, dip)
      camera.updateMatrixWorld()
      const f = (2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom
      const aspect = camera.aspect
      const size = phase === 4 ? launchSize : Math.min(0.58, aspect * f * 0.72)
      const viewport = typeof window === 'undefined' ? null : window
      const width = rect && viewport ? rect.width / viewport.innerWidth : 0.48
      const ox = rect && viewport ? (rect.x + rect.width / 2) / viewport.innerWidth - 0.5 : 0
      const oy = rect && viewport ? 0.5 - (rect.y + rect.height / 2) / viewport.innerHeight : 0
      const reveal = ease(t, 0, 1.2)
      const distance = 3.5
      const scale =
        lerp(width * aspect * 0.5, Math.min(0.27 * aspect, 0.31), reveal) * distance * f
      const hand = new THREE.Vector3(
        ox * aspect * (1 - reveal),
        lerp(oy, 0.023, reveal),
        0,
      ).multiplyScalar(distance * f)
      hand.z = -distance
      hand.applyMatrix4(camera.matrixWorld)
      const tilt = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          -0.17 * Math.sin(reveal * 1.57),
          0.24 * Math.sin(t * 1.32) * reveal,
          0.065 * Math.sin(t * 1.7) * reveal,
        ),
      )
      tilt.premultiply(camera.quaternion)
      hand.sub(centre.clone().multiplyScalar(scale).applyQuaternion(tilt))
      camera.getWorldDirection(axis)
      axis.y = 0
      axis.normalize()
      const start = 2.48
      // A light puff first, then the outgoing current takes over.
      const travel = sinking
        ? 0.07 * away * (1 - 0.5 * ease(away, 2, 12))
        : 0.055 * away + 0.026 * away * away + 0.074 * Math.max(0, away - 10) ** 2
      lane = still ? target : damp(lane, target, 2.35, dt)
      const lateral = lane
      if (phase === 4) axis.copy(course)
      const side = lateral * 0.225 * aspect * f * start
      const drift =
        travel * 0.11 + 1.1 * Math.sin(away * 0.24) * ease(away, 0, 8) * Math.min(1, aspect)
      if (phase !== 4) {
        launchSize = size
        launch.set(
          camera.position.x + axis.x * start - axis.z * side,
          0,
          camera.position.z + axis.z * start + axis.x * side,
        )
      }
      const x = launch.x + axis.x * travel - axis.z * drift
      const z = launch.z + axis.z * travel + axis.x * drift
      const yaw =
        Math.atan2(-axis.x, -axis.z) + 0.24 + 0.28 * (target - lane) + ease(away, 2, 18) * 0.94
      const avg = new THREE.Vector3()
      let level = 0
      for (const [u, v] of [
        [-0.36, 0],
        [0.36, 0],
        [0, 0.18],
        [0, -0.18],
        [0, 0],
      ]) {
        const a = x + size * (u * Math.cos(yaw) + v * Math.sin(yaw)),
          b = z + size * (v * Math.cos(yaw) - u * Math.sin(yaw))
        level += world.waterHeight(a, b) / 5
        avg.add(world.waterNormal(a, b, temp))
      }
      waterLevel.value = level
      normal.lerp(avg.normalize(), still ? 1 : 1 - Math.exp(-dt * 4)).normalize()
      heave =
        still || t < contact || (phase === 3 && before === 0) ? level : damp(heave, level, 10, dt)
      q.setFromAxisAngle(up, yaw).premultiply(new THREE.Quaternion().setFromUnitVectors(up, normal))
      const settle = phase === 2 ? Math.max(0, t - contact) : 10
      const surface = new THREE.Vector3(x, heave, z)
      const keel = 0.444 * size - 0.053 * Math.sin(9 * settle) * Math.exp(-4 * settle)
      const afloat = surface.clone().addScaledVector(normal, keel)
      // Let down: the paper drinks the water, settles stern first, and goes under.
      const under = sinking ? ease(away, 1.5, SUNK - 2) : 0
      if (under > 0) {
        afloat.y -= under * under * size * 1.1
        q.multiply(tip.setFromAxisAngle(temp.set(1, 0, 0), -0.55 * ease(away, 2, 9)))
        q.multiply(tip.setFromAxisAngle(temp.set(0, 0, 1), 0.18 * Math.sin(away * 0.7) * ease(away, 1, 5)))
      }
      mesh.position.copy(hand).lerp(afloat, land)
      mesh.position.y += 0.24 * Math.sin(Math.PI * land)
      mesh.quaternion.copy(tilt).slerp(q, land)
      mesh.scale.setScalar(lerp(scale, size, land))
      shadow.visible = wet.value > 0
      shadow.position.copy(surface).addScaledVector(normal, 0.012)
      shadow.scale.set(size * 1.91, size * 1.34, 1)
      shadow.quaternion.copy(q)
      shadow.rotateX(-Math.PI / 2)
      if (!still && phase === 2 && before < contact && age >= contact) {
        world.ring(x, z, 0.88)
        api.onEvent?.('contact', 0.85)
      }
      if (!still && phase >= 3 && age >= nextRing && away < 14) {
        world.ring(x, z, sinking ? 0.12 + 0.3 * under : 0.14 + 0.18 * ease(away, 0, 4))
        nextRing = age + (phase === 3 ? 0.85 : sinking ? 0.6 + 0.8 * under : 0.36)
      }
      const gone = sinking ? SUNK : 46
      if (finish && ((phase === 2 && age > contact + 0.55) || (phase === 4 && age >= gone))) {
        const fn = finish
        finish = undefined
        if (phase === 4) api.onEvent?.('gone', 1)
        fn()
      }
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
    },
  }
  return api
}
