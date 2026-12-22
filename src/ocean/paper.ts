import * as THREE from 'three'

const { damp, smoothstep: ease, lerp } = THREE.MathUtils
const contact = 3.6
type Impact = (x: number, z: number, strength: number) => void

// Five stations along a single sheet. Each side runs from the ridge
// through the pocket, over the lip, down the hull and under the keel.
function sheet() {
  const geometry = new THREE.BufferGeometry()
  const uv: number[] = [],
    indices: number[] = []
  for (let i = -2; i <= 2; i++) {
    for (let j = -5; j <= 5; j++) {
      const n = uv.length / 2
      uv.push(i * 0.5, j * 0.2)
      if (i < 2 && j < 5) {
        if (i < 0 !== j < 0) indices.push(n, n + 11, n + 1, n + 1, n + 11, n + 12)
        else indices.push(n, n + 11, n + 12, n, n + 12, n + 1)
      }
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const pos = new THREE.BufferAttribute(new Float32Array(uv.length * 1.5), 3)
  geometry.setAttribute('position', pos)
  let previous = -1
  function fold(t: number) {
    if (t === previous) return
    previous = t
    const lift = ease(t, 0, 1.65),
      pinch = ease(t, 0.6, 2.1),
      open = ease(t, 1.75, 2.88)
    for (let i = -2; i <= 2; i++) {
      const k = Math.abs(i),
        end = Math.sign(i)
      for (const side of [-1, 1]) {
        const turn = ease(t, 0.22 + (side + 1) * 0.12, 1.92)
        // Rotate successive strips around the preceding longitudinal crease.
        // The ends gather into points as the pockets open.
        let y = 0,
          z = lerp(0, [0.59, 0.13, 0.396][k], pinch) + 0.12 * k * lift * (1 - open)
        const breadth = lerp(1, [1, 0.55, 0.012][k], pinch)
        const angles = [
          0,
          -1.42 * pinch,
          0.99 * lift + 0.31 * pinch - 0.54 * open,
          -1.38 * turn,
          -2.9 * turn + 0.98 * open,
          -3.14 * turn,
        ]
        const lengths = [
          0,
          [0.61, 0.16, 0.009][k],
          [0.32, 0.33, 0.01][k],
          0.018,
          [0.355, 0.39, 0.55][k],
          0.13,
        ]
        for (let j = 0; j <= 5; j++) {
          const len = lerp(0.19, lengths[j], pinch)
          y += Math.cos(angles[j]) * len
          z += Math.sin(angles[j]) * len
          const x = lerp(
            0.46 * k,
            k === 2 ? (j >= 4 ? 0.49 : 0.925) : k === 1 ? (j >= 4 ? 0.34 : 0.455) : 0,
            pinch,
          )
          pos.setXYZ(
            (i + 2) * 11 + 5 + side * j,
            end * x,
            side * (y * breadth + (j === 3 && k === 1 ? 0.07 : 0) * open),
            z + (j === 3 && k === 0 ? 0.056 : 0) * open,
          )
        }
      }
    }
    pos.needsUpdate = true
  }
  return { geometry, fold }
}

export function paperBoat(
  height: (x: number, z: number) => number,
  night: { value: number },
  impact: Impact,
) {
  const { geometry, fold } = sheet()
  const paper = { value: new THREE.Vector4() },
    pose = { value: new THREE.Vector4() }
  const page = { value: new THREE.Vector4() },
    view = { value: new THREE.Vector4() }
  const presence = { value: 0 },
    size = { value: 1 },
    afterglow = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { paper, pose, page, view, size, night },
    side: THREE.DoubleSide,
    transparent: true,
    vertexShader: `
 uniform vec4 paper,pose,page,view;
 uniform float size;
 varying vec3 world;
 varying vec2 stock;
 void main(){
  vec3 p=position*size;
  float a=pose.w;
  p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
  p.z+=dot(p.xy,pose.yz);
  world=p;
  stock=uv;
  vec3 q=paper.xyz+p;
  vec2 scene=vec2(q.x*2./pose.x,2.*q.z+view.x*q.y);
  vec2 start=page.xy+vec2(position.x/.92,position.y/.95)*page.zw;
  start.y+=position.z*.52;
  gl_Position=vec4(mix(start*q.y,scene,view.y),q.y-.21,q.y);
 }`,
    fragmentShader: `
 varying vec3 world;
 varying vec2 stock;
 uniform vec4 paper,view;
 uniform float night;
 float hash(vec2 v){vec3 p=fract(v.xyx*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 void main(){
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  float u=abs(stock.y);
  float sun=dot(n,normalize(vec3(.83,.48,.31)));
  float valley=abs(stock.x);
  float seam=valley+2.5*(u-.6);
  float flap=smoothstep(.49,.51,seam)*step(.598,u);
  float edge=exp(-abs(seam-.5)*96.)*step(.598,u);
  float lip=smoothstep(.38,.4,u)*(1.-smoothstep(.60,.61,u));
  float pocket=exp(-abs(u-.2)*17.);
  float ridge=exp(-u*110.);
  float grit=hash(floor(stock*vec2(470.,195.)))-.5;
  float pulp=hash(floor(stock*vec2(103.,280.)))-.5;
  vec3 ivory=vec3(1.,.957,.866)-.045*step(stock.x,0.);
  float high=smoothstep(-.08,.42,world.z);
  vec3 cream=mix(vec3(.68,.39,.22),vec3(1.,.955,.84),.26+.74*high);
  cream+=.35*sun+.12*abs(sun)+.16*lip+.14*ridge;
  cream+=.14*edge-.115*flap;
  cream+=vec3(.11,.085,.06)*smoothstep(.0,.008,stock.x)*(1.-smoothstep(.13,.2,u));
  cream-=.075*exp(-abs(u-.61)*65.);
  cream+=vec3(.1,.12,.16)*(1.-high);
  cream-=.32*pocket+.12*(1.-smoothstep(.2,.42,u))*(1.-high);
  cream+=vec3(.21,.086,.012)*exp(-length(world)*2.6);
  vec3 moon=cream*vec3(.56,.77,1.04)+vec3(.3,.13,.01)*exp(-length(world)*2.);
  vec3 c=mix(ivory,mix(cream,moon,night),view.z);
  gl_FragColor=vec4(c+.048*grit+.028*pulp,view.w);
 }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 7
  mesh.visible = false
  let phase = 0,
    age = 0,
    lane = 0,
    steer = 0,
    blend = 0,
    roll = 0,
    trim = 0,
    heave = 0,
    lastWake = 0
  let done: (() => void) | undefined
  return {
    mesh,
    paper,
    presence,
    afterglow,
    get farewell() {
      return phase === 5 ? 1 : phase === 4 ? ease(age, 9.8, 12.6) : 0
    },
    stage(next: number, rect?: DOMRect, finish?: () => void) {
      if (next === phase) return
      if (next === 0 && this.farewell === 1) blend = 0
      phase = next
      lastWake = 0.26
      done = finish
      age = 0
      if (next < 2) steer = lane = roll = trim = 0
      if (rect)
        page.value.set(
          (2 * rect.x + rect.width) / innerWidth - 1,
          1 - (2 * rect.y + rect.height) / innerHeight,
          rect.width / innerWidth,
          rect.height / innerHeight,
        )
    },
    steer(x: number) {
      steer = THREE.MathUtils.clamp(x, -1, 1)
    },
    update(
      dt: number,
      observer: THREE.Vector3,
      horizon: THREE.Vector2,
      aspect: number,
      calm = false,
    ) {
      if (calm) blend = phase ? 1 : 0
      else blend = damp(blend, phase ? 1 : 0, 3, dt)
      if (!phase && blend < 0.001) blend = 0
      presence.value = blend
      mesh.visible = phase >= 2 && phase < 5
      afterglow.value = 0
      paper.value.w = 0
      if (!blend) return
      horizon.x *= 1 - blend
      horizon.y = lerp(horizon.y, 0.59 - 0.082 * this.farewell, blend)
      if (!mesh.visible) return
      const before = age
      age += dt
      const t = phase === 2 ? age : contact + 1
      const away = phase === 4 ? age : 0
      fold(t)
      const sail = ease(away, 0, 5.7),
        land = ease(t, 2.64, contact)
      const dist = 4.35 + away * (0.17 + 0.68 * sail) + 0.078 * away * away
      lane = calm ? steer : damp(lane, steer, 1.85, dt)
      const x =
        (lane * 0.236 * (1 - ease(away, 0, 13)) +
          0.021 * Math.sin(observer.y * 0.8) +
          sail * (0.12 + 0.054 * Math.sin(0.56 * away))) *
        Math.min(aspect, 1.55) *
        dist
      const X = observer.x + x,
        Z = observer.y + dist
      const s = (size.value = Math.min(1.16, aspect * 1.49))
      const yaw =
        0.27 +
        0.38 * (steer - lane) +
        0.086 * Math.sin(Z) +
        sail * (0.71 + 0.21 * Math.sin(0.58 * away))
      const c = Math.cos(yaw),
        b = Math.sin(yaw)
      const sample = (u: number, v: number) =>
        height(X + s * (c * u - b * v), Z + s * (b * u + c * v))
      const left = sample(-0.48, 0),
        right = sample(0.48, 0),
        front = sample(0, 0.19),
        back = sample(0, -0.19)
      const water = (left + right + front + back + 2 * height(X, Z)) / 6
      const along = (right - left) / (0.96 * s),
        across = (front - back) / (0.38 * s)
      if (calm) {
        roll = c * along - b * across
        trim = b * along + c * across
      }
      roll = damp(roll, c * along - b * across - 0.1 * (steer - lane), 6, dt)
      trim = damp(trim, b * along + c * across, 5, dt)
      heave = calm || t < contact ? water : damp(heave, water, 12, dt)
      pose.value.set(aspect, roll * land, trim * land, yaw + 0.44 * Math.sin(t * 1.9) * (1 - land))
      observer.z = lerp(observer.z, water + 1.26, 0.87 * ease(t, 0, 1.3) * (1 - ease(away, 0, 9)))
      const settle = Math.max(0, t - contact)
      const sink = 0.067 * Math.sin(9 * settle) * Math.exp(-4 * settle)
      const alpha = 1 - ease(away, 11, 15)
      afterglow.value = ease(away, 7, 12) * (1 - ease(away, 12, 16))
      paper.value.set(
        x,
        dist,
        heave - observer.z + 0.006 * s + 1.05 * (1 - land) - sink,
        land * alpha,
      )
      view.value.set(horizon.y * 2 - 1, ease(t, 0, 1.58), ease(t, 0.05, 1.26), alpha)
      if (phase === 2 && before < contact && age >= contact) impact(X, Z, 0.98)
      if (phase >= 3 && age >= lastWake && alpha > 0) {
        impact(X, Z, 0.19 + 0.22 * sail + 0.24 * Math.abs(steer - lane))
        lastWake = age + 0.31 - 0.12 * sail
      }
      if (done && ((phase === 2 && age >= contact + 0.66) || (phase === 4 && age >= 16.2))) {
        const finish = done
        done = undefined
        finish()
      }
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
