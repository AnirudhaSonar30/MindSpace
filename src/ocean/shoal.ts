import { fish } from '../life/fish'
import type { Light } from '../life/skin'
import * as THREE from 'three'

// One indexed mesh for the whole shoal, with tail motion in local coordinates.
export function shoal(time: { value: number }, wake: THREE.Vector3[], light?: Light) {
  // Sweep elliptical sections along the lateral line. At the tail the
  // sections flatten, splitting into the two tips of the caudal fin.
  const positions: number[] = [],
    indices: number[] = []
  const sections = [
    [0.54, 0.006, 0.004],
    [0.42, 0.071, 0.039],
    [0.27, 0.123, 0.065],
    [0.05, 0.14, 0.071],
    [-0.18, 0.093, 0.045],
    [-0.35, 0.023, 0.012],
    [-0.52, 0.147, 0.006],
  ]
  for (let j = 0; j < sections.length; j++) {
    const [x, h, w] = sections[j]
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5,
        y = Math.sin(a)
      positions.push(x - (j === 6 ? 0.13 * Math.abs(y) : 0), h * y, w * Math.cos(a))
      const i = j * 10 + k,
        next = j * 10 + ((k + 1) % 10)
      if (j) indices.push(i - 10, next - 10, i, i, next - 10, next)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: { time, wake: { value: wake }, visibility: { value: 0 } },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
    uniform float time;
    uniform vec3 wake[5];
    varying float distanceToEye;
    varying float light;
    varying vec3 eye,body;
    void main(){
      vec3 p=position;body=p;
      float seed=instanceMatrix[3].x;
      float beat=sin(seed*13.+time*4.7);
      p.z+=.5*beat*pow(max(.0,.18-p.x),2.);
      p.x+=beat*min(0.,p.x+.25)*.22;
      float yaw=.44*sin(seed*3.+time*.75);p.xz=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p.xz;
      vec4 world=instanceMatrix*vec4(p,1.);
      world.y+=.14*sin(world.x*.8+time*.39)+.045*sin(time+seed);
      vec4 mv=modelViewMatrix*world;
      vec4 center=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      vec2 uv=.5+.5*center.xy/max(center.w,.01);
      for(int i=0;i<5;i++){
        float age=time-wake[i].z;
        if(age<4.){
         vec2 delta=uv-wake[i].xy;
         float d=length(delta);
         mv.xy+=delta/(.07+d)*sin(min(3.14,age*1.25))*exp(-12.*d*d-age*.62);
        }
      }
      eye=mv.xyz;
      distanceToEye=-mv.z;
      light=smoothstep(.05,.14,p.y)*(.5+.5*beat);
      gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `
   uniform float visibility;
   varying vec3 eye,body;
   varying float distanceToEye;
   varying float light;
   void main(){
     vec3 normal=normalize(cross(dFdx(eye),dFdy(eye)));
     float flash=pow(max(0.,dot(normal,normalize(vec3(.15,.37,1.)))),9.);
     vec3 hue=vec3(.012,.092,.142)+light*vec3(.23,.54,.61)+flash*vec3(.39,.56,.58);
     hue+=vec3(.29,.36,.38)*(1.-smoothstep(-.09,.075,body.y));
     hue+=vec3(.36,.23,.056)*(1.-smoothstep(-.58,-.34,body.x));
     hue*=.25+.75*smoothstep(.014,.03,length(body.xy-vec2(.37,.015)));
     gl_FragColor=vec4(mix(hue,vec3(.053,.49,.58),.64*smoothstep(3.,14.,distanceToEye)),
        visibility*clamp(1.42-distanceToEye*.1,.12,.9));
   }`,
  })
  const mesh = new THREE.InstancedMesh(
    geometry,
    material,
    matchMedia('(pointer:coarse)').matches ? 32 : 64,
  )
  const transform = new THREE.Object3D()
  let seed = 524
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < mesh.count; i++) {
    const x = (random() - 0.5) * 14
    const width = 0.38 + 0.55 * (1 - Math.abs(x) / 7)
    transform.position.set(
      x,
      Math.sin(0.57 * x) * 0.59 + (random() - 0.5) * width * 2,
      -5.1 - random() * 6,
    )
    transform.scale.setScalar(0.14 + random() * 0.32)
    transform.rotation.set(
      0,
      (random() - 0.5) * 1.1,
      0.26 * Math.cos(0.57 * x) + random() * 0.24 - 0.12,
    )
    transform.updateMatrix()
    mesh.setMatrixAt(i, transform.matrix)
  }
  // Wrap identical schools outside the camera frustum.
  const second = mesh.clone()
  const third = mesh.clone()
  const group = new THREE.Group()
  group.add(mesh, second, third)
  const scans = fish(time, wake, light, false, group, geometry)
  return {
    group: scans.group,
    prepare: scans.prepare,
    update(depth: number, arrival: number) {
      const visibility =
        arrival *
        THREE.MathUtils.smoothstep(depth, 0.56, 0.605) *
        (1 - THREE.MathUtils.smoothstep(depth, 0.749, 0.79))
      scans.update(visibility, depth)
      if (scans.ready) return
      group.visible = visibility > 0
      material.uniforms.visibility.value = visibility
      mesh.position.x = ((time.value * 0.24 + 9) % 18) - 9
      second.position.x = mesh.position.x - 18
      third.position.x = mesh.position.x + 18
      group.position.y = -0.18
    },
    dispose() {
      scans.dispose()
      mesh.dispose()
      second.dispose()
      third.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
