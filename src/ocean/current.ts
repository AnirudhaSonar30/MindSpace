import * as THREE from 'three'
import type { Light } from '../life/skin'
import { deepLight } from '../deep/light'

// Keep the lamp's beam and attenuation identical to the animals' without
// importing fragment-only derivatives into a vertex program.
const lampFunction = deepLight.slice(deepLight.indexOf('vec3 lamplight(')).split('}')[0] + '}'
export function current(time: { value: number }, wake: THREE.Vector3[], light?: Light) {
  const geometry = new THREE.BufferGeometry()
  const data = new Float32Array(3900 * 3)
  let seed = 99
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < data.length; i += 3) {
    data[i] = (random() - 0.5) * 12
    data[i + 1] = random() * 10 - 5
    data[i + 2] = (random() - 0.5) * 16
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(data, 3))
  const material = new THREE.ShaderMaterial({
    uniforms: { ...light, time, wake: { value: wake }, fade: { value: 0 }, height: { value: 720 }, dark: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
 uniform float fade,time,height,night,dark;
 uniform vec3 wake[5],lamp,aimed,clarity,high,beam;
 varying vec3 hue;
 varying vec4 flake;
 ${lampFunction}
 void main(){
 float key=fract(position.x*97.12);
 float size=.00015+.00285*key*key;
 float turn=position.z*9.+time*.5*(.31+key*.68);
 vec3 p=position+vec3(.18*sin(turn*.46),-time*.5*(.014+.03*key),.12*cos(turn*.6));
 vec3 span=vec3(12.,10.,16.);
 p=mod(p-cameraPosition+span*.5,span)-span*.5;
 float way=max(.01,length(p));
 vec4 view=viewMatrix*vec4(p+cameraPosition,1.);
 vec4 clip=projectionMatrix*view;
 float d=max(.02,-view.z);
 vec2 screen=.5+.5*clip.xy/d;
 float response=0.;
 for(int i=0;i<5;i++){
  float age=time-wake[i].z;
  if(age>=0.&&age<2.){
   vec2 delta=screen-wake[i].xy;
   float r=length(delta);
   float hit=exp(-51.*r*r)*(1.-smoothstep(.12,2.,age));
   clip.xy+=vec2(-delta.y,delta.x)*.3*hit*d*sin(age*1.57);
   response+=hit;
  }
 }
 // At night, and always in the blue dark, what the eye stirs answers with light.
 float flash=max(night,dark)*min(1.,response)*smoothstep(.26,.8,key);
 float blur=1.-smoothstep(.18,1.15,d);
 float px=size*height*.5*projectionMatrix[1][1]/d;
 gl_PointSize=clamp(px+blur*17.+flash*2.4,1.,32.);
 float density=mix(.022,.6,max(fade,night));
 float alpha=(density*(.3+.7*key)*min(1.,px+.29)+flash)*smoothstep(.8,2.,d)*(1.-smoothstep(4.,6.,way));
 flake=vec4(turn,key,blur,alpha);
 hue=(high*.59+beam*.13+lamplight(p/way,way)*.18)*(.55+.37*abs(cos(turn)))+flash*vec3(.01,.67,2.4);
 gl_Position=clip;
 }`,
    fragmentShader: `
 varying vec3 hue;
 varying vec4 flake;
 void main(){
 float c=cos(flake.x),s=sin(flake.x);
 vec2 q=mat2(c,s,-s,c)*(gl_PointCoord-.5)*2.;
 q.x*=mix(1.+2.6*flake.y,1.,flake.z);
 q.x+=.26*q.y*q.y*(1.-flake.z);
 float r=length(q);
 float edge=1.-smoothstep(.15,1.,r);
 gl_FragColor=vec4(hue,edge*flake.w*(1.-.88*flake.z));
 }`,
  })
  material.userData.linear = true
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 20
  points.visible = !!light
  return {
    points,
    update(depth: number, height: number, dark = 0) {
      material.uniforms.dark.value = dark
      material.uniforms.fade.value = THREE.MathUtils.smoothstep(depth, 0.61, 0.91)
      material.uniforms.height.value = height
    },
    dispose() {
      material.dispose()
      geometry.dispose()
    },
  }
}
