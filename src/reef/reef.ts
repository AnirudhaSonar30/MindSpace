import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { deepLight } from '../deep/light'
import { shadows } from '../deep/shadow'
import type { water } from '../deep/water'
import { picture } from '../ocean/gentle'
import { ground } from '../deep/plan'
import { decoder } from '../ocean/unpack'

// Two limestone shelves fall into an open channel. Everything growing on them
// is a laser scan of a real coral, given back the colours it had in life.
const { smoothstep, lerp } = THREE.MathUtils
// The ground of the whole dive comes from the plan.
const elevation = ground
type Kind = { name: string; turn: [number, number, number]; top?: [number, number, number]; size: [number, number]; sink: number; tints: string[]; tip: string; sway?: number }
// Upright in life, whatever way the specimen lay on the museum table.
const kinds: Kind[] = [
  { name: 'table', turn: [0, 0, 0], top: [0.39, 0.88, -0.25], size: [0.75, 1.5], sink: 0.36, tints: ['#e8a04a', '#c98a3e', '#d8b85a'], tip: '#fff0cf' },
  { name: 'bouquet', turn: [0, 0, 0], size: [0.36, 0.7], sink: 0.3, tints: ['#f0607e', '#f08a5c', '#d08ae8'], tip: '#ffe3e6' },
  { name: 'thicket', turn: [0, 0, 0], size: [0.6, 1.15], sink: 0.26, tints: ['#8496e0', '#b890dc', '#f0a840'], tip: '#eef2ff' },
  { name: 'brain', turn: [0, 0, 0], size: [0.34, 0.8], sink: 0.2, tints: ['#c9b35a', '#9bb56a', '#b88f5c'], tip: '#fff2c0' },
  { name: 'honeycomb', turn: [0, 0, 0.2], size: [0.4, 0.9], sink: 0.22, tints: ['#8fb36e', '#b59a5a', '#7fae9a'], tip: '#e9ffd8' },
  { name: 'lettuce', turn: [0, 0, 0], size: [0.5, 0.95], sink: 0.28, tints: ['#d7925a', '#a9b060', '#c77f62'], tip: '#ffe9c2' },
  { name: 'scroll', turn: [0, 0, 0], size: [0.55, 1.1], sink: 0.28, tints: ['#e6b74c', '#c9c05a', '#d99a50'], tip: '#fff3b8' },
  { name: 'branch', turn: [0, 0, 0], size: [0.45, 0.9], sink: 0.28, tints: ['#7fc09a', '#d8a06a', '#b3c46a'], tip: '#efffe0' },
  { name: 'lace', turn: [Math.PI / 2, 0, 0], size: [0.6, 1.1], sink: 0.36, tints: ['#d0489c', '#e8506a', '#9a5ad8'], tip: '#ffd9ef', sway: 0.35 },
  { name: 'fan', turn: [0, 0, Math.PI - 0.5], size: [0.75, 1.5], sink: 0.42, tints: ['#e2553c', '#e8863a', '#c73f5e'], tip: '#ffd9a8', sway: 1 },
  { name: 'mound', turn: [0, 0, 0], size: [0.6, 1.5], sink: 0.2, tints: ['#a8a860', '#b58f68', '#8f9fb0'], tip: '#f2efc8' },
  { name: 'fingers', turn: [0, 0, 0], size: [0.45, 1], sink: 0.28, tints: ['#c7a35e', '#a8885a', '#cf9a86'], tip: '#fff0c8' },
  { name: 'rock', turn: [0, 0, 0], size: [1.1, 2.9], sink: 0.1, tints: ['#8f8a72', '#7f8673'], tip: '#8f8a72' },
]
// On a tall screen the two shelves draw together, so the coral stays in view.
const pinch = /* glsl */ `uniform float squeeze;float pinch(float x){float a=abs(x);return sign(x)*(a*squeeze+(1.-squeeze)*max(0.,a-5.)*smoothstep(4.,8.,a));}`
type Growth = { kind: number; matrix: THREE.Matrix4; at: THREE.Vector3; radius: number; tint: THREE.Color }

// Light in the water, plus a ring that brightens where the visitor touches.
const coarse = matchMedia('(pointer:coarse)').matches
const sunlit = `uniform mat4 projectionMatrix;uniform vec3 tap;` + deepLight.replace(/SHADE_TAPS/g, coarse ? '4' : '9') + /* glsl */ `
vec4 sunken(vec3 a,vec3 n,vec3 site,vec3 glow,float thin){
  vec4 c=immerse(a,n,site,glow,thin,shadeAt(site,n),opening(site));
  float age=time-tap.z;
  if(age>=0.&&age<3.){
    vec4 s=projectionMatrix*viewMatrix*vec4(site,1.);
    float r=length((.5+.5*s.xy/s.w-tap.xy)*vec2(1.6,1.));
    c.rgb+=(a*1.5+.04)*vec3(.30,.80,.72)*exp(-abs(r-.15*sqrt(age))*26.)*sin(age*1.047)*.9;
  }
  return c;
}`
export function reef(time: { value: number }, night: { value: number }, wake: THREE.Vector3[], deep: ReturnType<typeof water>) {
  const base = import.meta.env.BASE_URL + 'reef/'
  const tap = { value: new THREE.Vector3(0, 0, -100) }, squeeze = { value: 1 }, shared = { ...deep.uniforms, time, night, tap, squeeze }
  const shade = shadows(deep.uniforms, coarse)
  const group = new THREE.Group(), trash: { dispose(): void }[] = []
  const sorted = new THREE.Vector3(99, 0, 0)
  let seed = 462, disposed = false, drawn = -1
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647

  // Only drawn where the window looks into water; see the line in deep/water.ts.
  function show<T extends THREE.Mesh>(mesh: T) {
    const look = mesh.material as THREE.ShaderMaterial
    look.stencilWrite = true
    look.stencilRef = 1
    look.stencilFunc = THREE.EqualStencilFunc
    look.blending = THREE.NoBlending
    mesh.frustumCulled = false
    group.add(mesh)
    trash.push(look, mesh.geometry)
    return mesh
  }
  const pictures: Promise<unknown>[] = []
  function image(name: string) {
    const map = new THREE.Texture()
    pictures.push(picture(base + name, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, map).catch(() => {}))
    trash.push(map)
    return map
  }
  const across = coarse ? 110 : 200
  const bottom = new THREE.PlaneGeometry(29, 14.5, across, Math.round(across * 0.58))
  bottom.rotateX(-Math.PI / 2)
  bottom.translate(0, 0, -4.75)
  const v = bottom.getAttribute('position')
  for (let i = 0; i < v.count; i++) v.setY(i, elevation(v.getX(i), v.getZ(i)))
  bottom.computeVertexNormals()
  const rockColour = { value: image('rock-colour.webp') }, rockNormal = { value: image('rock-normal.webp') }
  const sandNormal = { value: image('sand-normal.webp') }, sandColour = { value: image('sand-colour.webp') }
  show(new THREE.Mesh(bottom, new THREE.ShaderMaterial({
    uniforms: { ...shared, rockColour, rockNormal, sandNormal, sandColour },
    vertexShader: pinch + 'varying vec3 site,facing;varying float across;void main(){across=position.x;site=vec3(pinch(position.x),position.yz);facing=normalize(vec3(normal.x/squeeze,normal.yz));gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);}',
    fragmentShader: `uniform sampler2D rockColour,rockNormal,sandNormal,sandColour;varying vec3 site,facing;varying float across;` + sunlit + `
    void main(){
      vec3 n=normalize(facing),w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;
      vec3 p=site*.62;
      vec3 rock=texture2D(rockColour,p.zy).rgb*w.x+texture2D(rockColour,p.xz).rgb*w.y+texture2D(rockColour,p.xy).rgb*w.z;
      vec3 a=texture2D(rockNormal,p.zy).xyz*2.-1.,b=texture2D(rockNormal,p.xz).xyz*2.-1.,c=texture2D(rockNormal,p.xy).xyz*2.-1.;
      vec3 rn=normalize(n+(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,-b.y)*w.y+vec3(c.x,c.y,0.)*w.z)*1.1);
      rock=pow(rock,vec3(2.2));
      // Algae and encrusting growth colour the limestone in soft patches.
      float patchy=noise(site.xz*1.7+site.y),fine=noise(site.xz*6.+site.y*5.);
      rock*=mix(vec3(.72,.92,.70),mix(vec3(1.15,.74,.82),vec3(1.05,.98,.72),fine),patchy)*1.25;
      float bank=abs(across+.29*sin(site.z*1.6))+.55*(noise(site.xz*1.9)-.5)+.25*(fine-.5);
      float sand=(1.-smoothstep(1.25,1.95,bank))*smoothstep(.62,.86,n.y);
      sand=max(sand,smoothstep(.93,.99,n.y)*smoothstep(.52,.72,noise(site.xz*.9+9.))*.9);
      vec2 s=mat2(.94,.34,-.34,.94)*site.xz;
      vec3 d=texture2D(sandNormal,s*.42).xyz*2.-1.,e=texture2D(sandNormal,s*1.9+.3).xyz*2.-1.;
      vec3 sn=normalize(n+vec3(d.x*2.+e.x*.8,0.,-d.y*2.-e.y*.8));
      float grain=texture2D(sandColour,s*2.3).g;
      vec3 pale=vec3(.52,.45,.33)*(.55+.9*grain)*(.82+.36*noise(site.xz*31.));
      gl_FragColor=sunken(mix(rock,pale,sand),normalize(mix(rn,sn,sand)),site,vec3(0.),0.);
    }`,
  })))

  // Beyond the channel the dive opens out: lagoon, reef wall, terrace and drop-off.
  // Rows crowd four times closer where the wall falls away, so that it keeps its shape.
  const step = coarse ? 0.5 : 0.3, rows = [-100], columns = Math.round(82 / step)
  while (rows[rows.length - 1] < -12) {
    const z = rows[rows.length - 1]
    rows.push(Math.min(-12, z + step / (1 + 3 * smoothstep(-z, 53, 55.5) * (1 - smoothstep(-z, 67.5, 70)))))
  }
  const open = new THREE.PlaneGeometry(82, 88, columns, rows.length - 1)
  open.rotateX(-Math.PI / 2)
  open.translate(5, 0, -56)
  const o = open.getAttribute('position')
  for (let i = 0; i < o.count; i++) {
    const z = rows[Math.floor(i / (columns + 1))]
    o.setZ(i, z)
    o.setY(i, elevation(o.getX(i), z))
  }
  open.computeVertexNormals()
  const floor = show(new THREE.Mesh(open, new THREE.ShaderMaterial({
    uniforms: { ...shared, rockColour, rockNormal, sandNormal, sandColour },
    vertexShader: 'varying vec3 site,facing;void main(){site=position;facing=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D rockColour,rockNormal,sandNormal,sandColour;varying vec3 site,facing;` + sunlit + `
    void main(){
      vec3 n=normalize(facing),w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;
      vec3 p=site*.62;
      vec3 rock=texture2D(rockColour,p.zy).rgb*w.x+texture2D(rockColour,p.xz).rgb*w.y+texture2D(rockColour,p.xy).rgb*w.z;
      vec3 a=texture2D(rockNormal,p.zy).xyz*2.-1.,b=texture2D(rockNormal,p.xz).xyz*2.-1.,c=texture2D(rockNormal,p.xy).xyz*2.-1.;
      vec3 rn=normalize(n+(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,-b.y)*w.y+vec3(c.x,c.y,0.)*w.z)*1.1);
      rock=pow(rock,vec3(2.2));
      // On the wall the patterns run across its face, not down it in streaks.
      float steep=1.-smoothstep(.45,.8,n.y);vec2 face=vec2(site.x+site.z,site.y*1.4);
      float patchy=mix(noise(site.xz*1.7+site.y),noise(face*1.7),steep),fine=mix(noise(site.xz*6.+site.y*5.),noise(face*6.),steep);
      rock*=mix(vec3(.72,.92,.70),mix(vec3(1.15,.74,.82),vec3(1.05,.98,.72),fine),patchy)*1.25;
      // Overhangs and cracks shade the wall in uneven bands.
      rock*=1.-steep*.5*smoothstep(.5,.85,noise(vec2(face.x*.4,face.y*1.6)+3.))*(.6+.4*fine);
      // Flat ground is sand, except on top of the reef wall; rubble and rock show through in patches.
      float sand=smoothstep(.72,.9,n.y)*(1.-.85*smoothstep(-6.3,-5.,site.y));
      sand*=smoothstep(.25,.5,noise(site.xz*.35)*.6+noise(site.xz*1.3)*.4+.18);
      // Near the lip of the drop-off the reef is bare rock.
      sand*=smoothstep(-.5,-3.5,-site.z-58.-1.6*sin(site.x*.21));
      vec2 s=mat2(.94,.34,-.34,.94)*site.xz;
      vec3 d=texture2D(sandNormal,s*.42).xyz*2.-1.,e=texture2D(sandNormal,s*1.9+.3).xyz*2.-1.;
      vec3 sn=normalize(n+vec3(d.x*2.+e.x*.8,0.,-d.y*2.-e.y*.8));
      float grain=texture2D(sandColour,s*2.3).g;
      vec3 pale=vec3(.52,.45,.33)*(.55+.9*grain)*(.82+.36*noise(site.xz*31.));
      gl_FragColor=sunken(mix(rock,pale,sand),normalize(mix(rn,sn,sand)),site,vec3(0.),0.);
    }`,
  })))

  // A reef grows in gatherings: a few species, close together, at many ages.
  const growths: Growth[] = [], m = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), lean = new THREE.Vector3(), q = new THREE.Quaternion(), spot = new THREE.Vector3(), hold = new THREE.Matrix4()
  function grow(kind: number, x: number, z: number, size: number, tint: number) {
    const k = kinds[kind], e = 0.16
    lean.set(elevation(x - e, z) - elevation(x + e, z), 2 * e, elevation(x, z - e) - elevation(x, z + e)).normalize().lerp(up, k.name === 'rock' ? 0.3 : k.name === 'table' ? 0.93 : 0.62).normalize()
    let y = elevation(x, z)
    // Settle on top of a boulder when there is one here.
    if (k.name !== 'rock') for (const g of growths) {
      if (kinds[g.kind].name !== 'rock') continue
      spot.set(x, g.at.y, z).applyMatrix4(hold.copy(g.matrix).invert())
      const r = (spot.x / 0.47) ** 2 + (spot.z / 0.25) ** 2
      if (r < 0.62) { spot.y = Math.sqrt(1 - r) * 0.17; y = Math.max(y, spot.applyMatrix4(g.matrix).y) }
    }
    m.position.set(x, y, z).addScaledVector(lean, size * k.sink)
    const facing = k.sway ? (rand() - 0.5) * 1.1 : rand() * 6.283
    m.quaternion.setFromUnitVectors(up, lean).multiply(q.setFromAxisAngle(up, facing)).multiply(k.top ? q.setFromUnitVectors(lean.set(...k.top).normalize(), up) : q.setFromEuler(new THREE.Euler(...k.turn)))
    m.scale.set(size, size * (0.86 + rand() * 0.28), size)
    m.updateMatrix()
    growths.push({ kind, matrix: m.matrix.clone(), at: m.position.clone(), radius: size * 0.6, tint: new THREE.Color(k.tints[tint % k.tints.length]).offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.09) })
  }
  const index = (name: string) => kinds.findIndex((k) => k.name === name)
  for (let i = 0; i < 46; i++) {
    const z = 1.2 - i * 0.36, side = i % 2 ? 1 : -1, x = side * (2.5 + rand() * 4.6)
    grow(index('rock'), x, z, lerp(1.1, 2.7, rand()), i)
  }
  const society = [
    ['table', 'bouquet', 'thicket', 'fan'], ['brain', 'branch', 'scroll', 'lace'], ['lettuce', 'honeycomb', 'fan', 'bouquet'],
    ['thicket', 'mound', 'fingers', 'table'], ['scroll', 'brain', 'lace', 'fingers'],
  ].map((names) => names.map(index))
  const gatherings = coarse ? 36 : 70
  for (let i = 0; i < gatherings; i++) {
    const side = i % 2 ? 1 : -1, z = 0.1 - (i / gatherings) * 13.5 - rand() * 0.4, x = side * (1.55 + rand() ** 1.4 * 3.6)
    const company = society[(i * 3 + (i >> 2)) % society.length], tint = Math.floor(rand() * 3)
    for (let j = 0; j < 10; j++) {
      const a = rand() * 6.283, far = 0.14 + 0.86 * Math.sqrt(j / 10), kind = company[j < 1 ? 0 : Math.floor(rand() * 4)], k = kinds[kind]
      const px = x + Math.cos(a) * far, pz = z + Math.sin(a) * far
      if (Math.abs(px + 0.29 * Math.sin(pz * 1.6)) < 1.12) continue
      grow(kind, px, pz, lerp(k.size[0], k.size[1], rand() ** 1.6) * (j < 1 ? 1.12 : 0.82 - j * 0.035), tint + (j >> 2))
    }
  }

  const colonies: { near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = []
  const grown = { value: 0 }
  let pace = 2.2
  async function plant() {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(decoder).loadAsync(base + 'corals.glb')
    if (disposed) return
    kinds.forEach((k, i) => {
      const near = scene.getObjectByName(k.name) as THREE.Mesh, far = scene.getObjectByName(k.name + '-far') as THREE.Mesh
      const source = near.material as THREE.MeshStandardMaterial, count = growths.filter((g) => g.kind === i).length
      for (const t of [source.map!, source.normalMap!]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; trash.push(t) }
      const make = (mesh: THREE.Mesh) => {
        // The scan keeps its own quantised scale, so fold that into the geometry.
        mesh.updateMatrix()
        const part = new THREE.InstancedMesh(mesh.geometry, new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          defines: { SWAY: (k.sway ?? 0).toFixed(2), ROCK: Number(k.name === 'rock'), PLAIN: Number(coarse) },
          uniforms: { ...shared, grown, rockColour, rockNormal, colour: { value: source.map }, bumps: { value: source.normalMap }, tip: { value: new THREE.Color(k.tip) }, fit: { value: mesh.matrix.clone() } },
          vertexShader: pinch + `uniform float time,grown;uniform mat4 fit;uniform vec3 tap;varying vec2 st;varying vec3 site,facing,own;varying vec4 tint;
          void main(){
            st=uv;vec3 p=(fit*vec4(position,1.)).xyz;own=p;
            vec3 root=instanceMatrix[3].xyz;
            // Colonies grow one after another.
            float turn=fract(root.x*17.3+root.z*9.1),size=ROCK==1?1.:1.-pow(1.-clamp(grown*1.8-.8*turn,0.,1.),3.);
            vec4 w=instanceMatrix*vec4(p*size*(.5+.5*squeeze),1.);w.x+=pinch(root.x)-root.x;
            float h=max(0.,w.y-root.y+.25);
            w.x+=SWAY*h*h*.12*sin(time*.82+root.x*1.7+root.z+h*1.4);
            w.z+=SWAY*h*h*.07*sin(time*.63+root.x);
            float since=time-tap.z;
            if(SWAY>0.&&since>=0.&&since<3.){
              vec4 s=projectionMatrix*viewMatrix*w;vec2 d=.5+.5*s.xy/s.w-tap.xy;
              w.x+=d.x*h*exp(-dot(d,d)*26.)*sin(5.*since)*exp(-since)*1.6;
            }
            site=w.xyz;facing=normalize(mat3(instanceMatrix)*normal);
            tint=vec4(instanceColor,turn);
            gl_Position=projectionMatrix*viewMatrix*w;
          }`,
          fragmentShader: `uniform sampler2D colour,bumps,rockColour,rockNormal;uniform vec3 tip;varying vec2 st;varying vec3 site,facing,own;varying vec4 tint;` + sunlit + `
          void main(){
            vec3 n=normalize(facing)*(gl_FrontFacing?1.:-1.);
            #if PLAIN==0
              vec3 dp=dFdx(site),dq=dFdy(site);vec2 du=dFdx(st),dv=dFdy(st);
              vec3 x=cross(dq,n),y=cross(n,dp);
              vec3 t=x*du.x+y*dv.x,b=x*du.y+y*dv.y;
              float s=inversesqrt(max(dot(t,t),dot(b,b))+1e-12);
              vec3 m=texture2D(bumps,st).xyz*2.-1.;
              n=normalize(t*s*m.x+b*s*m.y+n*max(m.z,.2));
            #endif
            vec3 scan=pow(texture2D(colour,st).rgb,vec3(2.2));
            float l=dot(scan,vec3(.3,.6,.1));
            #if ROCK==1
              float patchy=noise(site.xz*2.3+site.y*2.);
              // Encrusting growth, laid on from above and from the side.
              vec2 u=abs(n.y)>.6?site.xz:vec2(site.x+site.z,site.y);
              vec3 crust=pow(texture2D(rockColour,u*.8).rgb,vec3(2.2)),r=texture2D(rockNormal,u*.8).xyz*2.-1.;
              n=normalize(n+vec3(r.x,0.,-r.y)*.85);
              vec3 living=mix(vec3(.62,.95,.60),mix(vec3(1.3,.62,.80),vec3(1.2,.92,.50),noise(site.zx*1.1)),smoothstep(.35,.65,patchy));
              vec3 a=mix(scan,crust*1.5,.72)*living*1.25;
              vec3 glow=vec3(0.);
            #else
              // Museum corals are bare skeletons. Living tissue covers the form and
              // thins to pale new growth at the tips.
              float relief=smoothstep(.02,.52,l);
              float edge=smoothstep(.26,.55,length(own*vec3(1.,.9,1.)))*smoothstep(.25,.6,l);
              vec3 a=tint.rgb*(.18+2.5*relief);
              a=mix(a,tip*(.6+1.4*relief),edge*.55);
              a*=.86+.28*noise(site.xz*9.+site.y*7.);
              // Some corals fluoresce in blue light. It is faint and it is real.
              float blue=max(smoothstep(.80,1.,deepness),night*.8);
              vec3 hue=mix(vec3(.05,.85,.50),vec3(.95,.28,.18),step(.62,tint.a));
              vec3 glow=hue*blue*(edge*.75+relief*.16)*(.75+.25*sin(time*.5+tint.a*20.))*1.9;
            #endif
            gl_FragColor=sunken(a,n,site,glow*.5,ROCK==1?0.:.35);
          }`,
        }), count)
        part.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
        part.count = 0
        part.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        return show(part)
      }
      colonies.push({ near: make(near), far: make(far) })
    })
    sorted.set(99, 0, 0)
  }
  const planted = Promise.all([...pictures, plant().catch((e) => console.warn('The coral scans could not be loaded', e))])

  // Nearby corals use the detailed scan, the rest a lighter one.
  function arrange(eye: THREE.Vector3, everything = false) {
    if (!colonies.length || (!everything && sorted.distanceToSquared(eye) < 0.09)) return
    sorted.copy(eye)
    const reach = coarse ? 1.7 : 3.6
    colonies.forEach(({ near, far }, kind) => {
      let a = 0, b = 0
      for (const g of growths) {
        if (g.kind !== kind) continue
        const d = Math.hypot(g.at.x * squeeze.value - eye.x, g.at.y - eye.y, g.at.z - eye.z) - g.radius
        if (!everything && (d > 17 || g.at.z > eye.z + 1.6)) continue
        if (d < reach && !everything) { near.setMatrixAt(a, g.matrix); near.setColorAt(a++, g.tint) } else { far.setMatrixAt(b, g.matrix); far.setColorAt(b++, g.tint) }
      }
      near.count = a
      far.count = b
      for (const part of [near, far]) { part.visible = part.count > 0; part.instanceMatrix.needsUpdate = true; part.instanceColor!.needsUpdate = true }
    })
  }
  return {
    group, planted, floor,
    precompile: (renderer: THREE.WebGLRenderer) => shade.precompile(renderer, group),
    ready: () => colonies.length > 0,
    update(value: number, eye: THREE.Vector3, dt: number, aspect: number) {
      squeeze.value = lerp(0.4, 1, smoothstep(aspect, 0.5, 1.35))
      for (const p of wake) if (p.z > tap.value.z) tap.value.copy(p)
      group.visible = value > 0.02
      if (colonies.length) grown.value = dt === 0 ? 1 : Math.min(1, grown.value + dt / pace)
      arrange(eye)
    },
    // In the opening the whole reef is built in front of the eye.
    regrow() { grown.value = 0.12; pace = 2.7 },
    // Shadows are drawn again only when the reef itself has changed.
    cast(renderer: THREE.WebGLRenderer, also?: THREE.Object3D) {
      const key = Number(colonies.length > 0) + squeeze.value * 10 + Math.floor(grown.value * 4) * 100 + Math.round(night.value) * 1000 + (also?.children.length ?? 0) * 10000
      if (!colonies.length) return
      // Unchanged: the shadows already drawn are put back, in case others were in use.
      if (key === drawn) return shade.apply()
      drawn = key
      arrange(sorted.set(0, 0, 0), true)
      const was = group.visible
      group.visible = true
      shade.cast(renderer, also ? [group, also] : [group], lerp(0.55, 1, (squeeze.value - 0.4) / 0.6))
      group.visible = was
      sorted.set(99, 0, 0)
    },
    dispose() {
      disposed = true
      for (const c of colonies) { c.near.dispose(); c.far.dispose() }
      shade.dispose()
      trash.forEach((t) => t.dispose())
    },
  }
}
