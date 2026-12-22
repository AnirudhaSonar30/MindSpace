import { fish } from '../life/fish'
import type { Light } from '../life/skin'
import * as THREE from 'three'

// A loose toroidal school shears as it turns. The cross section travels
// around the same curve so each fish can bank along its local tangent.
export function baitball(time: { value: number }, wake: THREE.Vector3[], light?: Light) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.55, 0, 0, 0.12, 0.125, 0, -0.38, 0, 0, 0.12, -0.105, 0, 0.07, 0, 0.084, 0.07, 0, -0.084,
        -0.61, 0.16, 0, -0.61, -0.16, 0, -0.46, 0, 0,
      ],
      3,
    ),
  )
  geometry.setIndex([
    0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 1, 0, 5, 2, 1, 5, 3, 2, 5, 0, 3, 5, 2, 6, 8, 2, 8, 7,
  ])
  const material = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { time, wake: { value: wake }, strength: { value: 0 } },
    vertexShader: `
    uniform float time;
    uniform vec3 wake[5];
    varying float flash,tint;
    vec3 path(float a,float strand,float radius){
      float r=3.25+.52*sin(3.*a+time*.27)+radius*cos(strand);
      return vec3(r*cos(a),.26+1.13*sin(a*2.+.7)+.61*cos(a)+radius*sin(strand),-8.48+.73*r*sin(a));
    }
    void main(){
      vec3 seed=instanceMatrix[3].xyz;
      float a=seed.x+time*(.215+.037*seed.y);
      float strand=seed.z+.71*a+time*.2;
      vec3 centre=path(a,strand,seed.y);
      vec3 forward=normalize(path(a+.018,strand+.013,seed.y)-centre);
      vec3 right=normalize(cross(forward,vec3(0.,1.,0.)));
      vec3 up=cross(right,forward);
      float beat=sin(time*8.+seed.z*69.);
      vec3 p=position;
      p.z+=.4*beat*pow(max(0.,.14-p.x),2.);
      vec3 vertex=centre+(.093+.116*fract(seed.z*47.))*(p.x*forward+p.y*up+p.z*right);
      vec4 mv=modelViewMatrix*vec4(vertex,1.);
      vec4 focus=projectionMatrix*modelViewMatrix*vec4(centre,1.);
      vec2 st=.5+.5*focus.xy/max(.1,focus.w);
      for(int i=0;i<5;i++){
        float age=time-wake[i].z;
        if(age<4.){
          vec2 d=st-wake[i].xy;
          float len=length(d);
          mv.xy+=d/(len+.04)*exp(-16.*len*len-.74*age)*sin(min(age*1.6,3.14));
        }
      }
      float glint=dot(right,normalize(vec3(.3,.24,1.)))+.14*beat;
      flash=pow(min(1.,abs(glint)),9.);
      tint=clamp(.78-1.6*p.y+.14*beat,.1,1.);
      gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `
      varying float flash,tint;
      uniform float strength;
      void main(){
        vec3 silver=mix(vec3(.12,.32,.39),vec3(.75,.99,1.),flash)*tint;
        gl_FragColor=vec4(silver,strength*(.59+.31*flash));
      }`,
  })
  material.forceSinglePass = true
  const school = new THREE.InstancedMesh(
    geometry,
    material,
    matchMedia('(pointer:coarse)').matches ? 132 : 320,
  )
  school.frustumCulled = false
  school.renderOrder = -3
  const m = new THREE.Matrix4()
  let seed = 908
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < school.count; i++) {
    const a = random() * Math.PI * 2
    m.makeTranslation(
      a + 0.18 * Math.sin(a * 4),
      0.76 * Math.pow(random(), 0.81),
      random() * Math.PI * 2,
    )
    school.setMatrixAt(i, m)
  }
  const scans = fish(time, wake, light, true, school, geometry)
  return {
    school: scans.group,
    prepare: scans.prepare,
    update(depth: number, arrival: number) {
      const weight =
        arrival *
        THREE.MathUtils.smoothstep(depth, 0.57, 0.634) *
        (1 - THREE.MathUtils.smoothstep(depth, 0.724, 0.769))
      scans.update(weight)
      if (scans.ready) return
      school.visible = weight > 0
      material.uniforms.strength.value = weight
    },
    dispose() {
      scans.dispose()
      geometry.dispose()
      material.dispose()
      school.dispose()
    },
  }
}
