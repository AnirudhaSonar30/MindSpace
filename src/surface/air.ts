import * as THREE from 'three'
import { atmosphere, daylight, follow, skyMapGLSL } from './atmosphere'
import { cloudGLSL, clouds } from './clouds'
import { starGLSL, stars } from '../sky/stars'
import type { Sky } from '../sky/clock'
import { alongArc } from '../sky/arc'
import { picture, type Pause } from '../ocean/gentle'

// Sky, sunlight and cloud shadow, shared by every surface material so the sea,
// the mountains and the boats all answer to the same hour and the same weather.
export const airGLSL = /* glsl */ `
uniform float time,night,rain,tempest,fog,shadeHere;
uniform sampler2D moonMap;uniform vec3 sunDirection,sunColour,skyLight,groundLight,sunAt,moonAt,sunFace,moonFace;uniform vec2 home;
const float PI=3.14159265;
float hash12(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float vnoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);
}
` + skyMapGLSL + cloudGLSL + starGLSL + /* glsl */ `
// While the mountains rise: dark cloud, with one gap of low light behind them.
vec3 gap(vec3 d,float lat){
  float side=max(0.,dot(normalize(d.xz+1e-5),vec2(-.14,-.99)));
  return (vec3(1.9,1.16,.60)*pow(side,22.)*exp(-max(lat,0.)*11.)+vec3(.30,.26,.24)*side*side*exp(-max(lat,0.)*6.))*.92;
}
// Thin marine air, the colour of the sky low down in the same direction.
vec3 haze(vec3 d){
  float e=max(asin(clamp(d.y,0.,1.))*.5,.014);
  vec3 c=textureLod(skyMap,vec2(atan(d.x,-d.z)/(2.*PI)+.5,sqrt(e/(.5*PI))*(159./160.)+.5/160.),0.).rgb;
  if(tempest>0.)c=mix(c,vec3(.070,.096,.126)+gap(d,max(d.y,0.))*.55,tempest);
  return c;
}
vec3 skyColour(vec3 d,float lod){
  vec3 c=clearSky(d);
  float away=length(cross(d,sunAt));
  if(dot(d,sunAt)>0.)c+=sunFace*smoothstep(.0082+lod*.003,.0070,away)*sqrt(max(.2,1.-pow(away/.0086,2.)));
  if(starlight>0.){
    c+=milkyWay(d,lod);
    if(lod>0.)c+=sparse(d);
  }
  if(moonFace.g>0.&&dot(d,moonAt)>0.){
    // The moon's real face, a little larger than life, as it feels to the eye.
    float off=length(cross(d,moonAt));
    vec3 side=normalize(vec3(-moonAt.z,0.,moonAt.x));vec2 face=vec2(dot(d,side),dot(d,cross(side,moonAt)))/.0236+.5;
    c+=moonFace*(.030*exp(-off*17.)+.10*exp(-off*75.));
    if(off<.02){
      vec3 ground=pow(textureLod(moonMap,vec2(face.x,face.y),max(lod-1.,0.)).rgb,vec3(2.6));
      c=mix(c,moonFace*(.10+2.3*ground),smoothstep(.0118+lod*.004,.0112-min(lod,1.)*.001,off));
    }
  }
  vec4 k=cloudsAt(d,lod);
  if(tempest>0.){
    float lat=asin(clamp(d.y,0.,1.)),l=dot(k.rgb,vec3(.25,.6,.15));l=l/(1.+l);
    vec3 heavy=vec3(.082,.112,.148)*(.30+1.2*l)*(.75+.5*lat)+gap(d,lat)*(.30+.95*smoothstep(.2,.8,l));
    return mix(c*(1.-k.a)+k.rgb,heavy,tempest);
  }
  return c*(1.-k.a)+k.rgb;
}
// 1 in sunshine, 0 beneath a cloud. The visitor's own water is spared the small clouds.
float sunshine(vec2 p){return mix(cloudOpen(p),shadeHere,exp(-dot(p-home,p-home)/360000.));}
vec3 ambient(vec3 n){return mix(groundLight,skyLight,n.y*.5+.5);}
vec3 throughAir(vec3 c,vec3 d,float distance){return mix(c,haze(d),1.-exp(-distance*fog));}
`
export function air(renderer: THREE.WebGLRenderer, time: { value: number }, modest: boolean) {
  const dome_ = atmosphere(renderer), vapour = clouds(renderer, dome_, modest), light = daylight()
  const heaven = stars(renderer, { glsl: cloudGLSL + 'float hidden(vec3 d){return cloudsAt(d,1.).a;}', uniforms: vapour.uniforms })
  const moonMap = new THREE.Texture(), moonReady = picture(import.meta.env.BASE_URL + 'sky/moon.webp', { anisotropy: 1 }, moonMap)
  const v3 = () => ({ value: new THREE.Vector3(0, 1, 0) }), c3 = () => ({ value: new THREE.Color() })
  const uniforms = {
    time, night: { value: 0 }, rain: { value: 0 }, tempest: { value: 0 }, fog: { value: 0.00003 }, shadeHere: { value: 1 }, home: { value: new THREE.Vector2() },
    skyMap: dome_.skyMap, ...vapour.uniforms, ...heaven.uniforms,
    sunDirection: v3(), sunColour: c3(), skyLight: c3(), groundLight: c3(), sunAt: v3(), moonAt: v3(), sunFace: c3(), moonFace: c3(), moonMap: { value: moonMap }, peakColour: c3(), sunWay: { value: 0 }, moonWay: { value: 0 }, moonGlow: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    defines: modest ? {} : { CLOUD_SHARP: 1 },
    uniforms: { ...uniforms, unproject: { value: new THREE.Matrix4() } }, depthWrite: false, depthTest: true,
    vertexShader: 'uniform mat4 unproject;varying vec3 ray;void main(){vec4 p=unproject*vec4(position.xy,1.,1.);ray=p.xyz/p.w;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: airGLSL + 'varying vec3 ray;void main(){gl_FragColor=vec4(min(skyColour(normalize(ray),0.),vec3(24.)),1.);}',
  })
  const dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  dome.frustumCulled = false
  dome.renderOrder = 20
  heaven.points.renderOrder = 21
  const rotation = new THREE.Matrix4()
  function tell(sky: Sky) {
    const { grey, mist, rain } = sky.weather, u = uniforms, a = dome_.uniforms
    follow(light, sky)
    u.night.value = light.night
    u.rain.value = rain
    u.sunDirection.value.copy(light.keyFrom)
    u.sunColour.value.copy(light.key)
    u.skyLight.value.copy(light.sky)
    u.groundLight.value.copy(light.ground)
    u.peakColour.value.copy(light.peak)
    u.sunWay.value = alongArc(sky.turn)
    u.moonWay.value = sky.moonTurn
    u.moonGlow.value = sky.moonlight
    u.sunAt.value.copy(sky.sun)
    u.moonAt.value.copy(sky.moon)
    u.moonFace.value.copy(light.moon).multiplyScalar(3.6)
    u.shadeHere.value = 1 - 0.94 * THREE.MathUtils.smoothstep(grey, 0.3, 0.92)
    u.fog.value = 0.000028 + 0.00012 * rain + 0.00005 * mist * mist
    a.sun.value.copy(sky.sun); a.moon.value.copy(sky.moon)
    a.sunPower.value = light.power; a.moonPower.value.copy(light.moon).multiplyScalar(1.8)
    a.nightGlow.value.copy(light.glow); a.overcast.value.copy(light.overcast)
    a.grey.value = THREE.MathUtils.smoothstep(grey, 0.2, 0.95); a.mist.value = mist
    // The sun's own face reddens as it sinks into thicker air.
    const s = light.key, most = Math.max(s.r, s.g, s.b, 1e-4), up = THREE.MathUtils.smoothstep(sky.sun.y, -0.022, -0.004)
    u.sunFace.value.copy(light.night > 0.5 ? light.moon : s).multiplyScalar((up * 46) / (light.night > 0.5 ? 1e9 : most))
  }
  return {
    uniforms, dome, light, clouds: vapour, starfield: heaven.points, stars: Promise.all([heaven.ready, moonReady]).then(() => {}),
    async prepare(pause: Pause, share?: number) {
      await Promise.all([dome_.precompile(renderer), vapour.precompile(renderer)])
      await vapour.prepare(pause, share)
    },
    tell,
    // The same moment, complete: every tile of the sky painted.
    async whole(sky: Sky, pause?: Pause, share?: number) { tell(sky); dome_.draw(); await vapour.whole(sky.weather, light, pause, share) },
    update(camera: THREE.PerspectiveCamera, sky: Sky, dt: number, haste = 1) {
      tell(sky)
      dome_.draw()
      if (dt > 0) vapour.update(sky.weather, light, dt, haste)
      heaven.update(sky.stars, sky.starlight, time.value, Math.max(1, (renderer.getRenderTarget()?.height ?? innerHeight) / innerHeight), camera)
      rotation.extractRotation(camera.matrixWorld)
      material.uniforms.unproject.value.copy(rotation).multiply(camera.projectionMatrixInverse)
    },
    dispose() { moonMap.dispose(); dome_.dispose(); vapour.dispose(); heaven.dispose(); material.dispose(); dome.geometry.dispose() },
  }
}
