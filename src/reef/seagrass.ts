import * as THREE from 'three'
import { ground, LAGOON, placings } from '../deep/plan.ts'
import { deepLight } from '../deep/light.ts'
import type { water } from '../deep/water'

const { lerp, smoothstep } = THREE.MathUtils
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  const u = smoothstep(x - i, 0, 1), v = smoothstep(z - j, 0, 1)
  function hash(a: number, b: number) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}

// Broad beds break into smaller tufts at their margins. Jitter one root per cell.
function meadow(coarse: boolean, random: () => number) {
  const roots: THREE.Vector3[] = []
  const spacing = coarse ? .37 : .215, slope = Math.tan(14.8 * Math.PI / 180)
  const cols = Math.ceil(30 / spacing), rows = Math.ceil(24 / spacing)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = -15 + (i + .1 + .8 * random()) * 30 / cols
    const z = -17 - (j + .1 + .8 * random()) * 24 / rows
    const bed = .68 * noise(x / 4, z / 4) + .23 * noise(x / 1.35, z / 1.35) + .09 * noise(x * 2, z * 2)
    if (random() > smoothstep(bed, .35, .55)) continue
    if (placings.some(p => (x-p.x)**2 + (z-p.z)**2 < (2.2*p.scale+.4)**2)) continue
    const y = ground(x,z)
    if (Math.abs(y - LAGOON) > .6) continue
    const dx = ground(x+.03,z) - ground(x-.03,z), dz = ground(x,z+.03) - ground(x,z-.03)
    if (Math.hypot(dx,dz) < .06 * slope) roots.push(new THREE.Vector3(x,y,z))
  }
  return roots
}

// Each blade starts upright and curves away from the shared root. Store its
// transverse axis and rise so the normal can follow the moving tip.
function tuft(count: number, random: () => number) {
  const positions: number[] = [], axes: number[] = [], uv: number[] = [], indices: number[] = []
  for (let i=0; i<count; i++) {
    const angle = i * 2.4 + .35 * random(), c = Math.cos(angle), s = Math.sin(angle)
    const height = .39 - .12 * i / (count-1), lean = height * (.12 + .45 * i / (count-1))
    const half = .0095 + .001 * random(), base = positions.length / 3
    for (let j=0; j<=3; j++) {
      const t = j/3, d = lean * t*t
      for (const side of [-1,1]) {
        positions.push(c*d - s*side*half, height*t, s*d + c*side*half)
        axes.push(-s*half, height, c*half, i)
        uv.push(side,t)
      }
      if (j===3) break
      const k = base + 2*j
      indices.push(k,k+2,k+1,k+1,k+2,k+3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('axis',new THREE.Float32BufferAttribute(axes,4))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  return geometry
}

const vertex = /* glsl */ `
uniform float time,moving;
attribute vec4 axis;
attribute vec2 variety;
varying vec3 site,face;
varying vec4 leaf;
void main(){
  mat4 place=modelMatrix;
#ifdef USE_INSTANCING
  place=modelMatrix*instanceMatrix;
#endif
  float t=uv.y, phase=variety.x, clock=time*moving;
  vec3 across=mat3(place)*vec3(axis.x,0.,axis.z);
  vec3 rise=mat3(place)*vec3(0.,axis.y,0.);
  vec3 curve=mat3(place)*vec3(position.x-uv.x*axis.x,0.,position.z-uv.x*axis.z);
  vec2 surge=vec2(.8,.6)*(.06*sin(clock*.897598+phase));
  vec2 flutter=vec2(-.6,.8)*(.006*sin(clock*3.1+phase*5.+axis.w*2.4));
  vec3 bend=vec3(surge.x,0.,surge.y), ripple=vec3(flutter.x,0.,flutter.y);
  site=(place*vec4(position,1.)).xyz+t*t*(bend+t*ripple);
  vec3 tangent=rise+2.*curve/max(t,.001)+t*(2.*bend+3.*t*ripple);
  face=normalize(cross(tangent,across));
  leaf=vec4(uv.x,(1.-t)*length(rise)/length(across),t,variety.y+axis.w*.137);
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`
const fragment = /* glsl */ `
varying vec3 site,face;
varying vec4 leaf;
${deepLight.replace(/SHADE_TAPS/g,'4')}
void main(){
  vec2 cap=vec2(leaf.x,max(0.,1.-leaf.y));
  if(dot(cap,cap)>1.)discard;
  vec3 n=normalize(face)*(gl_FrontFacing?1.:-1.);
  vec3 colour=mix(vec3(.114,.195,.042),vec3(.205,.262,.061),fract(leaf.w));
  colour=mix(colour,vec3(.38,.30,.12),.58*smoothstep(.70,1.,leaf.z));
  vec2 p=vec2(leaf.x,leaf.y)*2.6+leaf.w*173.;
  float spot=step(.955,hash(floor(p)))*(1.-smoothstep(.12,.34,length(fract(p)-.5)));
  colour+=vec3(.13,.11,.055)*spot*leaf.z;
  gl_FragColor=immerse(colour,n,site,vec3(0.),.6,shadeAt(site,n),mix(.45,1.,leaf.z));
}`

export function seagrass(time: { value: number }, night: { value: number }, deep: ReturnType<typeof water>, coarse: boolean) {
  let seed = 1747
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const roots = meadow(coarse, random), blades = coarse ? 5 : 6
  const count = Math.min(roots.length, Math.floor((coarse ? 70000 : 260000)/(6*blades)))
  const geometry = tuft(blades,random)
  const variety = new THREE.InstancedBufferAttribute(new Float32Array(count*2),2)
  geometry.setAttribute('variety',variety)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const moving = { value: Number(!motion.matches) }
  const change = () => { moving.value = Number(!motion.matches) }
  motion.addEventListener('change',change)
  const material = new THREE.ShaderMaterial({
    uniforms: { ...deep.uniforms, time, night, moving },
    vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide,
  })
  material.stencilWrite = true
  material.stencilRef = 1
  material.stencilFunc = THREE.EqualStencilFunc
  material.userData.linear = true
  const group = new THREE.Group(), mesh = new THREE.InstancedMesh(geometry,material,count)
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3()
  for (let i=0; i<count; i++) {
    const j = i + Math.floor(random()*(roots.length-i))
    const root = roots[j]
    roots[j] = roots[i]
    const spread = .86 + .36 * random()
    scale.set(spread,.70 + .38 * random(),spread)
    matrix.makeRotationY(random()*Math.PI*2).scale(scale).setPosition(root)
    mesh.setMatrixAt(i,matrix)
    variety.setXY(i,(random()-.5)*.52,random())
  }
  mesh.frustumCulled = true
  mesh.computeBoundingSphere()
  mesh.boundingSphere!.radius += .066
  group.add(mesh)
  return { group, dispose() {
    motion.removeEventListener('change',change)
    mesh.dispose()
    geometry.dispose()
    material.dispose()
  } }
}
