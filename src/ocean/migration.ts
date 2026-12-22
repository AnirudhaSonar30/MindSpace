import * as THREE from 'three'
import { paperFlock } from './paperFlock'
import { legacyFlukeMesh } from './whales'

// Legacy paper study. Each triangle
// has its own centre so a moving fold can separate it from its neighbours.
export function migration(time: { value: number }, night: { value: number }) {
  const source = legacyFlukeMesh()
  const skin = source.toNonIndexed()
  source.dispose()
  const pos = skin.getAttribute('position')
  const centres = new Float32Array(pos.count * 3)
  const seed = new Float32Array(pos.count * 2)
  const edge = new Float32Array(pos.count * 3)
  const p = new THREE.Vector3(),
    q = new THREE.Vector3()
  let state = 17
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < pos.count; i += 3) {
    p.set(0, 0, 0)
    for (let k = 0; k < 3; k++) p.add(q.fromBufferAttribute(pos, i + k))
    p.multiplyScalar(1 / 3)
    const a = random(),
      b = random()
    for (let k = 0; k < 3; k++) {
      p.toArray(centres, 3 * (i + k))
      edge[3 * (i + k) + k] = 1
      seed[2 * (i + k)] = a
      seed[2 * (i + k) + 1] = b
    }
  }
  skin.setAttribute('centre', new THREE.BufferAttribute(centres, 3))
  skin.setAttribute('seed', new THREE.BufferAttribute(seed, 2))
  skin.setAttribute('edge', new THREE.BufferAttribute(edge, 3))
  const gust = { value: new THREE.Vector3(0, 0, -80) }
  const wind = { value: new THREE.Vector3(0, 0, 0) }
  const placement = { value: new THREE.Vector4() }
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 2 })
  const flock = paperFlock(time, night, gust)

  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const material = new THREE.ShaderMaterial({
    uniforms: { time, night, gust, wind },
    side: THREE.DoubleSide,
    vertexShader: `
    uniform float time;
    uniform vec3 gust,wind;
    attribute vec3 centre,edge;
    attribute vec2 seed;
    attribute float part;
    varying vec3 local,eye,seams;
    varying vec2 fleck;
    varying float piece,free;
    mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
    vec3 swim(vec3 p){
      float x=p.x+.46;
      float t=time*.68;
      float tail=smoothstep(.42,1.08,x);
      float stroke=t-4.6*x;
      float spread=smoothstep(.071,.26,abs(p.z));
      if(part==1.){
       p.y+=.055*spread*(.19+.78*sin(t*.71+sign(p.z)));
       p.x+=.039*spread*sin(t*.42);
      }
      p.yz=turn(mix(-.29-.1*sin(t*.64),.58+.19*sin(t*.73),tail))*p.yz;
      p.y+=tail*(.065+.064*sin(stroke))+.022*cos(x*6.1-.3*t);
      p.x-=tail*.039*sin(stroke)*sin(stroke);
      p.xz=turn(.21*sin(.41*t)-.22)*p.xz;
      p.xy=turn(-.105+.065*sin(.63*t))*p.xy;
      p.y+=.026*sin(.67*t);
      return p;
    }
    void main(){
      local=position+vec3(.46,0.,0.);
      seams=edge;
      fleck=seed;
      piece=part;
      vec3 c=swim(centre);
      vec3 p=swim(position);
      float x=centre.x+.46;
      float clock=time-gust.z;
      float radius=length(c.xy-gust.xy);
      float age=clock-radius*2.75-seed.x*.78;
      float lift=smoothstep(0.,1.58,age)*(1.-smoothstep(3.1,6.5,age+1.6*x));
      float eddy=wind.z*exp(-78.*dot(c.xy-wind.xy,c.xy-wind.xy));
      float loose=smoothstep(.86,1.,seed.y)*smoothstep(.37,1.,x);
      float flight=max(lift,loose*(.56+.44*sin(time*.95+32.*seed.x)));
      free=max(flight,eddy*.64);
      vec3 r=p-c;
      float phase=seed.y*31.+time*1.36+seed.x*7.;
      r.xz=turn(free*(phase+4.*seed.x))*r.xz;
      r.xy=turn(free*(seed.x*6.+time*1.3))*r.xy;
      float band=floor(seed.x*4.);
      float trail=7.*x+clock*.72+1.74*band;
      vec3 path=vec3(.82*sin(3.4*x-1.63+.43*sin(time*.6+band))+.038*sin(phase),
         .127*cos(trail)+.07*sin(6.3*x+time*.9)+.047*(seed.y-.5),
         .28*sin(trail)+seed.y*.14);
      c=mix(c,path,lift);
      c+=free*vec3(.06*cos(phase),.066*sin(phase),.05*cos(phase+1.));
      c.xy+=eddy*(c.xy-wind.xy)*.92;
      c.x+=.37*loose*(1.-lift)*(.5+.5*sin(seed.x*38.+time*.46));
      p=c+r*(1.-.52*free);
      eye=p;
      float w=1.-p.z*.42;
      gl_Position=vec4(p.x,p.y*2.,-p.z,w);
    }`,
    fragmentShader: `
    uniform float time,night;
    varying vec3 local,eye,seams;
    varying vec2 fleck;
    varying float piece,free;
    float hash(vec2 p){
      vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
      vec3 light=normalize(vec3(.62,-.51,.48));
      float lit=dot(n,light);
      float rim=pow(1.-abs(n.z),2.);
      vec2 uv=local.xy+local.z*vec2(.16,.52);
      float x=local.x,y=local.y,z=abs(local.z);
      float silk=noise(uv*23.+time*.09)*.58+.27*noise(uv*47.-time*.13)+.15*noise(uv*96.);
      float ventral=1.-smoothstep(-.071,-.041,y+.024*(silk-.45));
      ventral*=1.-smoothstep(.5,.89,x);
      float pleat=cos(z*640.+x*x*127.-y*34.);
      float groove=.5+.5*pleat;
      float pale=ventral*(.57+.43*groove);
      if(piece==1.)pale=.35+.58*smoothstep(.3,.67,silk);
      if(piece==2.)pale=.12+.44*smoothstep(.49,.63,silk);
      vec3 deep=mix(vec3(.032,.114,.202),vec3(.058,.41,.53),silk);
      vec3 ice=mix(vec3(.94,.81,.62),vec3(.52,.92,1.),night);
      vec3 gold=mix(vec3(1.,.74,.36),vec3(.38,.95,1.),night);
      vec3 col=mix(deep,ice,pale)*(.76+.28*lit+.24*(fleck.x-.5));
      col+=vec3(.26,.59,.72)*(.19+.36*night)*max(n.y,0.);
      // Contours on the stock carry the ocean's wave shape around each panel.
      float line=uv.y*104.+2.*sin(x*11.-time*.22)+silk*3.-time*.5;
      float thread=pow(.5+.5*cos(line*3.),11.);
      float gild=smoothstep(.69,.99,fleck.y);
      vec3 dist=seams/max(fwidth(seams),vec3(.001));
      float cut=1.-smoothstep(0.,.8,min(dist.x,min(dist.y,dist.z)));
      float shines=pow(max(0.,dot(n,normalize(light+vec3(0.,0.,1.)))),18.);
      float pulse=pow(.5+.5*cos(x*11.-time*1.46+silk*3.),7.);
      col+=gold*(.1+gild)*(.32*cut+.68*thread+.56*pulse);
      col+=ice*(.24*thread+.13*cut)*silk;
      col+=gold*(.55*rim+.51*shines)*(.67+.33*lit);
      col=mix(col,gold*1.16,free*(.25+.73*fleck.y));
      float jaw=.014-.031*smoothstep(.016,.19,x);
      if(piece==0.)col*=1.-.82*(1.-smoothstep(.001,.003,abs(y-jaw)))*(1.-smoothstep(.14,.19,x));
      // Vary the gilding with the local normal, like foil catching the sun.
      float foil=pow(max(0.,sin(23.*x+18.*y+time*.66)),8.)*smoothstep(.43,.75,silk);
      col+=gold*(.32+.68*cut)*foil;
      float eyeSpot=length(vec2(x-.185,y+.012));
      if(piece==0.)col*=.28+.72*smoothstep(.004,.008,eyeSpot);
      if(piece==4.)col=gold*.97;
      gl_FragColor=vec4(col,1.);
    }`,
  })
  const mesh = new THREE.Mesh(skin, material)
  mesh.frustumCulled = false
  scene.add(mesh, flock)
  let last = -80,
    arriving = false
  // Start part way through the flight so birds resolve into a body on entry.
  // The clock here is renderer time, including when the visitor holds the scene.
  function gather() {
    arriving = true
    last = time.value - 3.85
    gust.value.set(0.25, 0.04, last)
  }
  const pointer = new THREE.Vector2()
  let inside = false
  function local(u: number, v: number, aspect: number) {
    const frame = placement.value
    if (frame.w < 0.5) return false
    pointer.set(((u - 0.5) * aspect - frame.x) / frame.z, (v - frame.y) / frame.z)
    return Math.abs(pointer.x) < 0.63 && Math.abs(pointer.y) < 0.265
  }
  return {
    texture: target.texture,
    placement,
    gather,
    point(u: number, v: number, aspect: number) {
      inside = local(u, v, aspect)
      if (inside && wind.value.z < 0.01) {
        wind.value.x = pointer.x
        wind.value.y = pointer.y
      }
      return inside
    },
    leave() {
      inside = false
    },
    scatter(u?: number, v?: number, aspect = 1) {
      if (u === undefined || v === undefined) pointer.set(0, 0)
      else if (!local(u, v, aspect)) return false
      if (arriving || time.value - last > 8.8) {
        arriving = false
        last = time.value
        gust.value.set(pointer.x, pointer.y, last)
        return true
      }
      return false
    },
    draw(
      renderer: THREE.WebGLRenderer,
      dt: number,
      aspect: number,
      horizon: THREE.Vector2,
      fade: number,
    ) {
      const size = Math.min(0.836, aspect * 0.79)
      const centre =
        0.249 + 0.012 * Math.cos(time.value * 0.23) - Math.max(0, horizon.y - 0.51) * 0.62
      const x =
        Math.sin(horizon.x) * Math.min(0.94, aspect * 0.52) -
        0.037 * size +
        0.028 * size * Math.cos(time.value * 0.24)
      placement.value.set(x, horizon.y + centre, size, fade)
      wind.value.x = THREE.MathUtils.damp(wind.value.x, pointer.x, 7, dt)
      wind.value.y = THREE.MathUtils.damp(wind.value.y, pointer.y, 7, dt)
      wind.value.z = THREE.MathUtils.damp(wind.value.z, inside ? 1 : 0, 3, dt)
      if (fade <= 0.001) {
        inside = false
        return
      }
      // Keep the offscreen pass proportional to the projected span. Round
      // to stable tiers to avoid reallocating as adaptive resolution changes.
      const pixels = renderer.domElement.height * size
      const width = pixels < 460 ? 896 : pixels < 650 ? 1280 : 1536
      if (target.width !== width) target.setSize(width, width / 2)
      flock.visible = time.value - last < 7.1
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setClearColor(0, 1)
      renderer.setRenderTarget(null)
    },
    dispose() {
      target.dispose()
      material.dispose()
      skin.dispose()
      flock.geometry.dispose()
      flock.material.dispose()
      flock.dispose()
    },
  }
}
