import * as THREE from 'three'
import { atmosphere, daylight, follow, skyMapGLSL } from './atmosphere'
import { cloudGLSL, clouds } from './clouds'
import { starGLSL, stars } from '../sky/stars'
import type { Sky } from '../sky/clock'
import { alongArc } from '../sky/arc'
import { feed, picture, type Pause } from '../ocean/gentle'

// Sky, sunlight and cloud shadow, shared by every surface material so the sea,
// the mountains and the boats all answer to the same hour and the same weather.
export const airGLSL = /* glsl */ `
uniform float time,night,rain,tempest,fog,shadeHere;
uniform sampler2D moonMap,photoA,photoB;uniform float photoMix,photoBlend,photoOwn;uniform vec2 photoSun;uniform vec3 sunDirection,sunColour,skyLight,groundLight,sunAt,moonAt,sunFace,moonFace;uniform vec2 home;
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
// Around sunrise and sunset the sky's glow sits in a thin band on the horizon,
// far brighter than anything near it. Air seen low over the water takes its
// colour but never more light than the sky just above the ridges.
// The hours of glow: from the start of twilight before dawn, through sunrise, and
// back again at dusk. Deep night is outside them, whatever the sky's night level.
float glowHour(){return smoothstep(-.45,-.2,sunAt.y)*(1.-smoothstep(.0,.3,sunAt.y));}
vec3 calmHaze(vec3 d,vec3 h){
  float low=glowHour();
  vec3 above=haze(normalize(vec3(d.x,max(d.y,0.)+.12,d.z)));
  return mix(h,min(h,above*1.1),low);
}
// Photographed skies, one for each part of the day, turned so that each one's
// sun stands where ours does. Two are seen at once while the hours pass.
vec2 photoAt(vec3 d,float turn){
  return vec2(atan(d.x,-d.z)/(2.*PI)-atan(sunAt.x,-sunAt.z)/(2.*PI)+turn,asin(clamp(max(d.y,.002),0.,1.))/(.5*PI));
}
vec3 photo(vec3 d,float lod){
  vec3 a=textureLod(photoA,photoAt(d,photoSun.x),lod).rgb,b=textureLod(photoB,photoAt(d,photoSun.y),lod).rgb;
  return pow(mix(a,b,photoBlend),vec3(2.2));
}
vec3 skyColour(vec3 d,float lod){
  vec3 c=clearSky(d);
  if(photoMix>0.){
    // Brought to the brightness of our own sky, measured well away from the sun.
    vec3 ref=normalize(vec3(-sunAt.x,.62,-sunAt.z));
    float scale=dot(clearSky(ref),vec3(.2,.7,.1))/max(dot(photo(ref,6.),vec3(.2,.7,.1)),1e-4);
    c=mix(c,photo(d,lod)*scale,photoMix);
  }
  float away=length(cross(d,sunAt));
  if(dot(d,sunAt)>0.)c+=(1.-photoOwn*photoMix)*sunFace*smoothstep(.0082+lod*.003,.0070,away)*sqrt(max(.2,1.-pow(away/.0086,2.)));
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
  vec4 k=cloudsAt(d,lod)*(1.-photoMix);
  if(tempest>0.){
    float lat=asin(clamp(d.y,0.,1.)),l=dot(k.rgb,vec3(.25,.6,.15));l=l/(1.+l);
    vec3 heavy=vec3(.082,.112,.148)*(.30+1.2*l)*(.75+.5*lat)+gap(d,lat)*(.30+.95*smoothstep(.2,.8,l));
    return mix(c*(1.-k.a)+k.rgb,heavy,tempest);
  }
  return c*(1.-k.a)+k.rgb;
}
// The visible sea ends on a circle at the camera's far distance. Its
// elevation has sine -height/far. Use the same boundary on both meshes.
uniform vec2 seaHorizon; // dip sine, altitude blend
// At low sun the clear sky at grazing incidence is much brighter and
// warmer than the photograph. Reserve that light for the solar bearing.
float lowSun(){
  return seaHorizon.y*smoothstep(-.16,-.065,sunAt.y)*(1.-smoothstep(.12,.36,sunAt.y));
}
vec3 seaScatter(){
  return vec3(.54,.76,1.)*dot(skyLight,vec3(.21,.72,.07))/PI;
}
vec3 offshore(vec3 d,vec3 mist){
  mist=calmHaze(d,mist);
  float y=d.y+seaHorizon.x;
  float dusk=lowSun();
  if(dusk>0.){
    float toward=pow(max(0.,dot(d,sunAt)),32.);
    vec3 cool=seaScatter();
    vec3 glow=min(mist,4.*cool.b)*(.055+.35*toward);
    mist=mix(mist,cool*.68+glow,dusk);
  }
  if(y<0.){
    vec3 r=normalize(vec3(d.x,.004-.5*y,d.z));
    vec3 reflected=calmHaze(r,skyColour(r,2.))*.86;
    vec3 water=mix(reflected,seaScatter()*.32,dusk*.85);
    float depth=smoothstep(0.,mix(.024,.006,dusk),-y);
    return mix(mist,water,mix(.55,.92,dusk)*mix(1.,depth,seaHorizon.y));
  }
  // Lower the bottom of the picture, leaving the upper sky in place.
  vec3 up=d;
  up.y+=seaHorizon.x*(1.-smoothstep(0.,.42,y));
  float veil=seaHorizon.y*(1.-smoothstep(0.,mix(.035,.008,dusk),y));
  return mix(skyColour(normalize(up),0.),mist,veil);
}
// 1 in sunshine, 0 beneath a cloud. The visitor's own water is spared the small clouds.
float sunshine(vec2 p){return mix(mix(cloudOpen(p),shadeHere,exp(-dot(p-home,p-home)/360000.)),1.,.75*photoMix);}
vec3 ambient(vec3 n){return mix(groundLight,skyLight,n.y*.5+.5);}
vec3 throughAir(vec3 c,vec3 d,float distance){return mix(c,haze(d),1.-exp(-distance*fog));}
`
export function air(renderer: THREE.WebGLRenderer, time: { value: number }, modest: boolean) {
  const dome_ = atmosphere(renderer), vapour = clouds(renderer, dome_, modest), light = daylight()
  const heaven = stars(renderer, { glsl: cloudGLSL + 'float hidden(vec3 d){return cloudsAt(d,1.).a;}', uniforms: vapour.uniforms })
  const moonMap = new THREE.Texture(), moonReady = picture(import.meta.env.BASE_URL + 'sky/moon.webp', { anisotropy: 1 }, moonMap)
  // Real skies, photographed (Poly Haven, CC0). \`at\`: the height of our sun, as
  // its sine, where each is seen alone. \`sun\`: where the photo's own sun is, across
  // the picture. \`own\`: the photo keeps its sun; otherwise it was painted out and
  // ours is drawn, and the clouds may drift.
  const skies = [
    { name: 'dusk', at: -0.07, sun: 0.5978, own: 1 },
    { name: 'sunset', at: 0.02, sun: 0.655, own: 1 },
    { name: 'golden', at: 0.19, sun: 0.6217, own: 1 },
    { name: 'day', at: 0.4, sun: 0.6026, own: 0 },
  ].map((s) => ({ ...s, map: new THREE.Texture() }))
  const skiesReady = Promise.all(skies.map((s) => picture(import.meta.env.BASE_URL + 'sky/photo-' + s.name + (modest ? '-small' : '') + '.webp', { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 1 }, s.map)))
  let skiesShown = false
  skiesReady.then(() => { skiesShown = true }, () => {})
  const v3 = () => ({ value: new THREE.Vector3(0, 1, 0) }), c3 = () => ({ value: new THREE.Color() })
  const uniforms = {
    time, seaHorizon: { value: new THREE.Vector2() }, night: { value: 0 }, rain: { value: 0 }, tempest: { value: 0 }, fog: { value: 0.00003 }, shadeHere: { value: 1 }, home: { value: new THREE.Vector2() },
    skyMap: dome_.skyMap, ...vapour.uniforms, ...heaven.uniforms,
    sunDirection: v3(), sunColour: c3(), skyLight: c3(), groundLight: c3(), sunAt: v3(), moonAt: v3(), sunFace: c3(), moonFace: c3(), moonMap: { value: moonMap }, photoA: { value: skies[3].map }, photoB: { value: skies[3].map }, photoMix: { value: 0 }, photoBlend: { value: 0 }, photoOwn: { value: 0 }, photoSun: { value: new THREE.Vector2() }, peakColour: c3(), sunWay: { value: 0 }, moonWay: { value: 0 }, moonGlow: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    defines: modest ? {} : { CLOUD_SHARP: 1 },
    uniforms: { ...uniforms, unproject: { value: new THREE.Matrix4() } }, depthWrite: false, depthTest: true,
    vertexShader: 'uniform mat4 unproject;varying vec3 ray;void main(){vec4 p=unproject*vec4(position.xy,1.,1.);ray=p.xyz/p.w;gl_Position=vec4(position.xy,1.,1.);}',
    // Below the horizon, beyond the reach of the waves, lies far sea: at such a
    // grazing angle it mirrors the sky just above the horizon, veiled by haze.
    fragmentShader: airGLSL + `varying vec3 ray;void main(){
      vec3 d=normalize(ray);
      vec3 c=d.y>=.42||(d.y>=0.&&seaHorizon.y==0.)?skyColour(d,0.):offshore(d,haze(d));
      gl_FragColor=vec4(min(c,vec3(24.)),1.);
    }`,
  })
  const dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  dome.frustumCulled = false
  dome.renderOrder = 20
  heaven.points.renderOrder = 21
  const rotation = new THREE.Matrix4()
  // Which two photographs, and how far from one to the next. After dark, and in
  // grey or wet weather, the drawn sky takes over.
  function choose(height: number, grey: number) {
    const u = uniforms, { smoothstep } = THREE.MathUtils
    let i = 0
    while (i < skies.length - 2 && height > skies[i + 1].at) i++
    const a = skies[i], b = skies[i + 1], k = smoothstep(height, a.at, b.at)
    // The day's clouds move with the wind: about one turn of the sky in five hours.
    const drift = (time.value * 0.0000556) % 1
    u.photoA.value = a.map; u.photoB.value = b.map; u.photoBlend.value = k
    u.photoSun.value.set(a.sun + (a.own ? 0 : drift), b.sun + (b.own ? 0 : drift))
    u.photoOwn.value = THREE.MathUtils.lerp(a.own, b.own, k)
    u.photoMix.value = skiesShown ? smoothstep(height, -0.15, -0.08) * (1 - smoothstep(grey, 0.12, 0.42)) : 0
  }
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
    choose(sky.sun.y, grey)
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
      await skiesReady.catch(() => {})
      for (const s of skies) await feed(renderer, s.map, pause)
    },
    tell,
    // The same moment, complete: every tile of the sky painted.
    async whole(sky: Sky, pause?: Pause, share?: number) { tell(sky); dome_.draw(); await vapour.whole(sky.weather, light, pause, share) },
    update(camera: THREE.PerspectiveCamera, sky: Sky, dt: number, haste = 1, still = 0) {
      tell(sky)
      dome_.draw()
      if (dt > 0) vapour.update(sky.weather, light, dt, haste)
      // A long stillness lets the eye adjust: the stars come up a little.
      heaven.update(sky.stars, sky.starlight * (1 + 0.35 * still), time.value, Math.max(1, (renderer.getRenderTarget()?.height ?? innerHeight) / innerHeight), camera)
      const h = camera.position.y, blend = THREE.MathUtils.smoothstep(h, 60, 150)
      uniforms.seaHorizon.value.set(blend * h / camera.far, blend)
      rotation.extractRotation(camera.matrixWorld)
      material.uniforms.unproject.value.copy(rotation).multiply(camera.projectionMatrixInverse)
    },
    dispose() { for (const s of skies) s.map.dispose(); moonMap.dispose(); dome_.dispose(); vapour.dispose(); heaven.dispose(); material.dispose(); dome.geometry.dispose() },
  }
}
