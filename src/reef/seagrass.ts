import * as THREE from 'three'
import type { Samples } from './sample'
import { deepLight } from '../deep/light.ts'
import type { water } from '../deep/water'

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

export function seagrass(time: { value: number }, night: { value: number }, deep: ReturnType<typeof water>, samples: Promise<Samples>) {
  const geometry = new THREE.BufferGeometry()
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
  const group = new THREE.Group()
  let mesh: THREE.InstancedMesh | undefined, disposed = false
  const planted = samples.then(data => {
    if (disposed) return
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions,3))
    geometry.setAttribute('axis', new THREE.BufferAttribute(data.axes,4))
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uv,2))
    geometry.setAttribute('variety', new THREE.BufferAttribute(data.variety,2))
    geometry.setIndex(new THREE.BufferAttribute(data.indices,1))
    mesh = new THREE.InstancedMesh(geometry, material, data.matrices.length / 16)
    mesh.instanceMatrix.array.set(data.matrices)
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius += .066
    group.add(mesh)
  })
  return { group, planted, dispose() {
    disposed = true
    motion.removeEventListener('change',change)
    mesh?.dispose()
    geometry.dispose()
    material.dispose()
  } }
}
