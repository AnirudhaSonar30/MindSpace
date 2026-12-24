import * as THREE from 'three'
import type { Pause } from '../ocean/gentle.ts'

const rad = Math.PI / 180,
  north = Math.sin(46.6 * rad),
  up = Math.cos(46.6 * rad)

// World to J2000 (RA zero, RA six hours, north pole). +X is west.
export function skyMatrix(angle: number, out: THREE.Matrix3) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return out.set(s, up * c, -north * c, -c, up * s, -north * s, 0, north, up)
}

export function unpackStar(data: DataView, i: number, out: THREE.Vector3) {
  let x = data.getUint16(i * 8, true) / 32767.5 - 1,
    y = data.getUint16(i * 8 + 2, true) / 32767.5 - 1
  const z = 1 - Math.abs(x) - Math.abs(y)
  if (z < 0) {
    const a = x
    x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1)
    y = (1 - Math.abs(a)) * (y < 0 ? -1 : 1)
  }
  return out.set(x, y, z).normalize()
}

export const starGLSL = `
uniform sampler2D galaxy;
uniform sampler2D starMirror;
uniform mat3 toSky;
uniform float starlight;
uniform float skyPixel;
vec2 galaxyUV(vec3 d){
  vec3 p=toSky*d;
  return (vec2(2144.,1024.)+vec2(-atan(p.x,-p.y),asin(clamp(p.z,-1.,1.)))*1303.79729)/vec2(4400.,1728.);
}
float skyEdge(vec2 uv){
  vec2 edge=min(uv,1.-uv);
  return smoothstep(0.,.016,min(edge.x,edge.y));
}
vec3 skyDice(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yxz+33.33);
  return fract((q.xxy+q.yzz)*q.zyx);
}
// The stars too faint to have names. Each small square of sky may hold one, and
// more of them do where the photograph of the galaxy is brighter.
vec3 dust(vec2 uv,float crowd){
  vec2 map=uv*vec2(4400.,1728.);
  float squeeze=cos((map.y-1024.)/1303.79729);
  vec3 sum=vec3(0.);
  for(int i=0;i<3;i++){
    float size=i==0?2.5:i==1?4.3:9.5,turn=.43+float(i)*.91,c=cos(turn),s=sin(turn);
    // Each grid is turned its own way and its rows are slid apart, so none shows.
    vec2 at=mat2(c,s,-s,c)*map/size;at.x+=fract(sin(floor(at.y)*12.9898+float(i))*43758.5)*7.;
    vec2 id=floor(at);vec3 dice=skyDice(id+float(i)*61.);
    if(dice.z>(i==0?.04+1.5*crowd:i==1?.07+.95*crowd:.13+.30*crowd))continue;
    float much=fract(dice.z*97.+dice.x*13.),heat=fract(dice.y*71.);much*=much;
    vec2 d=mat2(c,-s,s,c)*((fract(at)-.2-.6*dice.xy)*size)*vec2(squeeze,1.)/1303.79729/skyPixel;
    float power=(i==0?.15:i==1?.30:.62)*(.12+1.9*much*much*much);
    sum+=power*exp(-dot(d,d)*1.35)*mix(mix(vec3(1.,.70,.44),vec3(1.,.95,.88),heat*2.),vec3(.62,.78,1.),max(0.,heat*2.-1.));
  }
  return sum;
}
vec3 milkyWay(vec3 direction,float lod){
  vec2 uv=galaxyUV(direction);
  // Kept at full sharpness, so the dust lanes and glow stay crisp; only the
  // fine sprinkle of the photograph's own faint stars is turned down, so the
  // catalogued stars and their constellations lead.
  vec3 a=textureLod(galaxy,uv,lod).rgb;
  if(lod<=0.){vec3 soft=textureLod(galaxy,uv,1.6).rgb;a=soft+.85*(a-soft);}
  // Clouds of dust stand out better against the glow right around them.
  if(lod<=0.)a=max(a+.85*(a-textureLod(galaxy,uv,4.5).rgb),0.);
  // The long exposure keeps its own colours: amber in the crowded core, blue
  // where young stars lie, dark where dust stands in front.
  vec3 light=max(.6*a*a-vec3(.0034,.0030,.0030),0.);
  float density=dot(light,vec3(.23,.65,.12));
  float strength=1.45*pow(density,.92)/(1.+2.6*density);
  vec3 tint=pow(light/max(.0012,density),vec3(.85));
  tint*=mix(vec3(.60,.82,1.30),vec3(1.12,.95,.76),smoothstep(.010,.13,density));
  vec3 sky=.8*tint*strength*starlight;
  // The faintest stars, sharp points but fewer than a photograph would show.
  if(lod<=0.)sky+=.55*dust(uv,min(density*4.,.3))*smoothstep(.10,.75,starlight);
  return sky*skyEdge(uv)*starlight*smoothstep(.01,.20,direction.y);
}
vec3 sparse(vec3 direction){
  vec2 uv=galaxyUV(direction);
  return textureLod(starMirror,uv,0.).rgb*skyEdge(uv)*starlight*smoothstep(.01,.19,direction.y);
}
`

const vertexShader = `
attribute vec3 place;
attribute vec3 info;
uniform mat3 toSky;
uniform vec2 pixels;
uniform float seconds,ratio,starlight;
uniform vec3 streakA,streakB;
uniform vec2 passage;
varying vec2 offset;
varying vec3 flux;
varying vec2 profile;
vec4 projectSky(vec3 d){
  return projectionMatrix*vec4(mat3(viewMatrix)*d,1.);
}
void main(){
  vec2 corner=position.xy;
  gl_Position=vec4(2.,2.,2.,1.);
  if(info.x < -2.){
    if(passage.x<=0.) return;
    vec4 a=projectSky(streakA), b=projectSky(streakB);
    if(min(a.w,b.w)<.05) return;
    vec2 path=(b.xy/b.w-a.xy/a.w)*pixels*.5;
    float len=length(path);
    vec2 tangent=path/max(len,.001);
    float head=min(1.,passage.x)*len;
    float tail=max(0.,head-.64*len);
    float x=mix(tail-5.*ratio,head+5.*ratio,.5+.5*corner.x);
    float y=corner.y*5.*ratio;
    vec2 p=a.xy/a.w+2.*(x*tangent+y*vec2(-tangent.y,tangent.x))/pixels;
    gl_Position=vec4(p,1.,1.);
    offset=vec2(x-head,y)/ratio;
    profile=vec2(-1.,max(1.,(head-tail)/ratio));
    flux=vec3(passage,starlight);
    return;
  }
  vec3 d=place*toSky;
  if(d.y<0.) return;
  vec4 clip=projectSky(d);
  if(clip.w<=0.) return;
  float mag=info.x, k=info.y, seed=info.z;
  // Only the stars an eye picks out from a dark beach, so the real
  // constellations read clearly instead of drowning in a crowd.
  if(mag>5.6) return;
  float air=exp(-5.*d.y);
  float t=seconds*(3.+fract(seed*9.)*3.);
  float wave=.5*sin(t+seed)+.31*sin(t*1.73+seed*4.)+.19*sin(.61*t+seed*7.);
  vec3 tint=mix(vec3(1.,.46,.21),vec3(1.,.94,.84),smoothstep(3100.,6200.,k));
  tint=mix(tint,vec3(.63,.79,1.),smoothstep(6200.,10900.,k));
  tint*=vec3(1.,1.-.24*air,1.-.56*air);
  tint+=air*.19*vec3(wave,0.,-wave);
  float power=exp2(-.96*mag)*(1.+.35*(1.-smoothstep(1.,3.,mag)));
  float halo=1.-smoothstep(-.8,3.2,mag);
  float radius=(2.2+11.8*sqrt(halo))*ratio;
  offset=corner*radius/ratio;
  profile=vec2(halo,power);
  flux=tint*starlight*(1.-hidden(d))*smoothstep(.006,.15,d.y)*(1.+(.025+.53*air)*wave);
  clip.xy+=corner*radius*2.*clip.w/pixels;
  gl_Position=clip.xyww;
}
`

const fragmentShader = `
varying vec2 offset;
varying vec3 flux;
varying vec2 profile;
void main(){
  float rr=dot(offset,offset);
  if(profile.x<0.){
    float t=flux.x,slow=flux.y;
    float f=clamp(1.+offset.x/profile.y,0.,1.);
    float width=.13+.49*f;
    float trail=f*f*exp(-offset.y*offset.y/(width*width))*step(offset.x,0.);
    float live=smoothstep(0.,.14,t)*(1.-smoothstep(.74,1.,t));
    vec3 color=mix(vec3(1.,.56,.19),vec3(.74,1.,.87),f);
    float glow=exp(-rr*.19);
    gl_FragColor=vec4(color*flux.z*((trail+2.*exp(-rr)+.23*glow)*live*(1.+slow)+
      .12*slow*trail*(1.-smoothstep(.86,4.33,t))),1.);
    return;
  }
  float halo=profile.x;
  float core=1.5*exp(-rr/(.22+.30*halo));
  float wings=.11*exp(-rr*.25)+.016*exp(-rr*.026);
  gl_FragColor=vec4(flux*profile.y*(2.25*core+halo*wings),1.);
}
`

function direction(v: THREE.Vector3, b: number, h: number) {
  v.set(Math.sin(b) * Math.cos(h), Math.sin(h), -Math.cos(b) * Math.cos(h))
}

// `cover` says how much cloud hides a direction, so no star shines through one.
export function stars(renderer: THREE.WebGLRenderer, cover: { glsl: string; uniforms: Record<string, THREE.IUniform> } = { glsl: 'float hidden(vec3 d){return 0.;}', uniforms: {} }, pause?: Pause) {
  const pixels = renderer.getDrawingBufferSize(new THREE.Vector2())
  const base = import.meta.env.BASE_URL + 'sky/'
  const small = pixels.x < 1100 || renderer.capabilities.maxTextureSize < 4400
  const mirror = new THREE.DataTexture(new Uint8Array(880 * 346 * 4), 880, 346)
  mirror.minFilter = mirror.magFilter = THREE.LinearFilter
  const uniforms = {
    galaxy: { value: null as THREE.Texture | null },
    starMirror: { value: mirror },
    toSky: { value: new THREE.Matrix3() },
    starlight: { value: 0 },
    skyPixel: { value: 0.0007 },
  }
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    passage = new THREE.Vector2()
  const controls = {
    ...uniforms,
    ...cover.uniforms,
    pixels: { value: pixels },
    seconds: { value: 0 },
    ratio: { value: 1 },
    streakA: { value: a },
    streakB: { value: b },
    passage: { value: passage },
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  )
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.instanceCount = 0
  const material = new THREE.ShaderMaterial({
    uniforms: controls,
    vertexShader: cover.glsl + vertexShader,
    fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  })
  material.userData.linear = true
  const points = new THREE.Mesh(geometry, material)
  points.frustumCulled = false
  points.visible = false
  let disposed = false
  function catalogue(buffer: ArrayBuffer) {
    if (disposed) return
    const data = new DataView(buffer),
      n = data.byteLength / 8
    const place = new Float32Array(3 * n + 3),
      info = new Float32Array(place.length)
    const p = new THREE.Vector3()
    // Only reflect stars that enter the southern window at some point.
    const sample = new THREE.Vector3(),
      rotation = new THREE.Matrix3()
    let count = 0
    for (let i = 0; i < n; i++) {
      unpackStar(data, i, p).toArray(place, i * 3)
      const mag = (data.getUint8(i * 8 + 4) * 8) / 255 - 1.5
      const k = 2000 * 20 ** (data.getUint8(i * 8 + 5) / 255)
      info.set([mag, k, data.getUint8(i * 8 + 6) * 0.71], i * 3)
      const x = (2144 - Math.atan2(p.x, -p.y) * 1303.79729) / 5
      const y = ((1024 + Math.asin(p.z) * 1303.79729) * 346) / 1728
      if (count >= 20 || x < 4 || x > 876 || y < 4 || y > 342) continue
      let visible = false
      for (let angle = 240; angle < 293; angle++) {
        sample.copy(p).applyMatrix3(skyMatrix(angle * rad, rotation).transpose())
        if (sample.y > 0.01 && sample.y < 0.883 && Math.abs(sample.x) < -1.732 * sample.z) {
          visible = true
          break
        }
      }
      if (!visible) continue
      count++
      for (let j = Math.floor(y) - 3; j <= y + 3; j++)
        for (let l = Math.floor(x) - 3; l <= x + 3; l++) {
          const v =
            255 *
            Math.min(1, 2 ** (-0.48 * mag)) *
            Math.exp(-((j + 0.5 - y) ** 2 + (l + 0.5 - x) ** 2) * 0.55)
          mirror.image.data.set(
            [v * Math.min(1, 8200 / k), v * 0.83, v * Math.min(1, k / 7200), 255],
            4 * (j * 880 + l),
          )
        }
    }
    mirror.needsUpdate = true
    info[n * 3] = -3
    geometry.setAttribute('place', new THREE.InstancedBufferAttribute(place, 3))
    geometry.setAttribute('info', new THREE.InstancedBufferAttribute(info, 3))
    geometry.instanceCount = n + 1
  }
  async function loadGalaxy() {
    // Keep the catalogue helpers usable in Node without the browser loaders.
    const { picture, feed, patience } = await import('../ocean/gentle.ts')
    if (disposed) return
    const phone = matchMedia('(pointer:coarse)').matches
    async function show(name: string) {
      const map = await picture(base + name, { anisotropy: 1 })
      const old = uniforms.galaxy.value
      try {
        if (!disposed) await feed(renderer, map, pause ?? patience(() => true))
        if (!disposed) uniforms.galaxy.value = map
      } finally {
        if (uniforms.galaxy.value !== map) {
          map.dispose()
          map.image?.close?.()
        } else if (old && old !== map) old.dispose()
      }
    }
    await show(phone ? 'milkyway-small-phone.webp' : small ? 'milkyway-small.webp' : 'milkyway.webp')
    // Phones start light, then take the sharper sky quietly in the background,
    // so the Milky Way is crisp by the time anyone looks up at night.
    if (phone && !disposed)
      setTimeout(() => {
        if (!disposed) show('milkyway-small.webp').catch(() => {})
      }, 8000)
  }
  const ready = Promise.all([
    fetch(base + 'stars.bin')
      .then((r) => {
        if (!r.ok) throw Error('Star catalogue unavailable')
        return r.arrayBuffer()
      })
      .then(catalogue),
    loadGalaxy(),
  ]).then(() => {})
  function update(
    angle: number,
    starlight: number,
    time: number,
    pixelRatio: number,
    camera: THREE.Camera,
  ) {
    skyMatrix(angle, uniforms.toSky.value)
    uniforms.starlight.value = starlight
    points.visible = starlight > 0 && geometry.instanceCount > 0
    points.layers.mask = camera.layers.mask
    if (!points.visible) return
    const target = renderer.getRenderTarget()
    if (target) pixels.set(target.width, target.height)
    else renderer.getDrawingBufferSize(pixels)
    if (camera instanceof THREE.PerspectiveCamera) uniforms.skyPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / pixels.y
    controls.ratio.value = Math.max(1, pixelRatio)
    controls.seconds.value = time
    const slot = Math.floor(time / 50)
    const rand = (n: number) => {
      const u = Math.sin(slot * 73.7 + n * 17.1) * 43758.5453
      return u - Math.floor(u)
    }
    const slow = rand(1) < 1 / 6
    const age = time - slot * 50 - 5 - 39 * rand(2)
    const duration = slow ? 0.9 : 0.5 + 0.35 * rand(3)
    passage.set(0, 0)
    if (age < 0 || age > duration + (slow ? 3 : 0)) return
    const middle = (rand(4) - 0.5) * 68 * rad
    const span = (rand(5) < 0.5 ? -1 : 1) * (6 + rand(6) * 9) * rad
    const low = (13 + rand(7) * 20) * rad
    direction(a, middle - span * 0.5, low + rad * (4 + rand(8) * 11))
    direction(b, middle + span * 0.5, low)
    passage.set(age / duration, slow ? 1 : 0)
  }
  function dispose() {
    disposed = true
    points.removeFromParent()
    geometry.dispose()
    material.dispose()
    mirror.dispose()
    uniforms.galaxy.value?.dispose()
  }
  return { points, uniforms, ready, update, dispose }
}
