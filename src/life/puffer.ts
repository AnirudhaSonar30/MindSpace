import * as T from 'three'
import { deepLight } from '../deep/light'
import type { Light } from './skin'

// The companion's body, drawn rather than scanned: round, soft, with large dark
// eyes, a small mouth and fins fine enough to see light through. It is lit by
// the same sea as everything else, so it belongs to the water it swims in.
// Units: the body is about one long, nose towards +z.

const vertex = /* glsl */ `
varying vec3 site,axis,rest;
void main(){
  rest=position;
  vec4 w=modelMatrix*vec4(position,1.);
  site=w.xyz;
  axis=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const fragment = /* glsl */ `
uniform float presence,blush;
varying vec3 site,axis,rest;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
void main(){
  float cover=presence*smoothstep(.3,.5,distance(cameraPosition,site));
  if(cover<=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
  vec3 v=normalize(site-cameraPosition);
  vec3 n=normalize(axis)*(gl_FrontFacing?1.:-1.);
  float thin=0.;
  vec3 glow=vec3(0.);
  float facing=clamp(-dot(n,v),0.,1.);
  vec3 reflection=reflect(v,n);
  #if PART==0
    // Golden back, cream belly, and soft brown freckles over the top.
    float belly=smoothstep(.06,-.16,rest.y+.04*rest.z);
    vec3 c=mix(lin(vec3(.80,.71,.47)),lin(vec3(.97,.95,.89)),belly);
    vec3 q=rest*11.;
    vec3 id=floor(q);
    float h=hash(id.xy+id.z*7.31);
    vec3 dot3=fract(q)-.5-.28*vec3(h-.5,hash(id.yz+3.1)-.5,hash(id.zx+8.7)-.5);
    float spot=(1.-smoothstep(.13,.2,length(dot3)))*step(.4,h)*(1.-belly);
    c=mix(c,lin(vec3(.55,.42,.26)),.7*spot);
    // A small mouth at the front, and the faintest warmth on the cheeks.
    float mouth=1.-smoothstep(.03,.042,length(vec2(rest.x*1.15,rest.y+.07)));
    c=mix(c,lin(vec3(.62,.3,.3)),mouth*smoothstep(.3,.42,rest.z));
    float cheek=exp(-45.*(pow(abs(rest.x)-.3,2.)+pow(rest.y+.06,2.)+pow(rest.z-.3,2.)));
    c=mix(c,lin(vec3(.98,.6,.55)),.7*blush*cheek);
    vec3 albedo=c*.72;
    glow+=openWater(reflection)*(.02+.98*pow(1.-facing,5.))*.35;
    // A soft wet sheen where the light comes from above.
    glow+=beam*.05*pow(max(0.,dot(reflection,sunIn)),24.);
  #elif PART==1
    // Fins: pale gold, fine rays, light passing through, edges melting away.
    float r=length(rest.yz),a=atan(rest.y,-rest.z);
    float edge=r/max(1e-3,FIN_R);
    if(smoothstep(.7,1.,edge)>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.00583715,.06711056)))+.37)) discard;
    vec3 albedo=lin(vec3(.93,.83,.55))*(.82+.18*cos(a*34.))*.7;
    thin=.95;
  #else
    // Eyes: deep and dark, a gold ring, and two points of light that make them alive.
    vec3 e=normalize(rest);
    float out_=dot(e,normalize(vec3(sign(rest.x)*.8,.15,.6)));
    vec3 albedo=lin(vec3(.02,.025,.03));
    albedo=mix(albedo,lin(vec3(.78,.62,.25)),smoothstep(.62,.68,1.-out_)*(1.-smoothstep(.74,.8,1.-out_)));
    albedo=mix(lin(vec3(.93,.91,.84)),albedo,smoothstep(.2,.32,out_));
    float big=smoothstep(.93,.955,dot(e,normalize(vec3(sign(rest.x)*.5,.62,.6))));
    float small=smoothstep(.975,.985,dot(e,normalize(vec3(sign(rest.x)*.85,.05,.52))));
    glow+=vec3(1.)*(1.1*big+.6*small)+high*.4*pow(1.-facing,3.);
  #endif
  float shade=shadeAt(site,n),open=opening(site);
  gl_FragColor=immerse(albedo,n,site,glow,thin,shade,open);
}`

function body() {
  const g = new T.SphereGeometry(0.5, 56, 36)
  const p = g.attributes.position as T.BufferAttribute
  const v = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const back = T.MathUtils.smoothstep(-v.z, 0.05, 0.5)
    // Taper behind into a short tail stalk; a full, blunt, friendly face in front.
    const girth = 1 - 0.58 * back * back
    v.x *= girth * 1.04
    v.y *= girth * (v.y < 0 ? 0.9 : 1)
    v.z *= v.z < 0 ? 1.18 : 0.94
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

// A fan of fin in the y-z plane, opening towards -z.
function fan(radius: number, spread: number) {
  const n = 24, pos = [0, 0, 0], index: number[] = []
  for (let i = 0; i <= n; i++) {
    const a = -spread + (2 * spread * i) / n
    const r = radius * (0.86 + 0.14 * Math.cos(a * 5))
    pos.push(0, r * Math.sin(a), -r * Math.cos(a))
    if (i) index.push(0, i, i + 1)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 0 ? 1 : 0)), 3))
  g.setIndex(index)
  return g
}

// Set into the face, high and forward, half out of the skin.
const EYE = new T.Vector3(0.28, 0.16, 0.31)

export function pufferBody(light: Light) {
  const presence = { value: 0 }, blush = { value: 1 }
  const made: { dispose(): void }[] = []
  function material(part: number, finRadius = 1) {
    const m = new T.ShaderMaterial({
      uniforms: { ...light, presence, blush },
      defines: { PART: part, FIN_R: finRadius.toFixed(3) },
      vertexShader: vertex,
      fragmentShader: deepLight.replace(/SHADE_TAPS/g, '4') + fragment,
      side: part === 1 ? T.DoubleSide : T.FrontSide,
      blending: T.NoBlending,
      stencilWrite: true,
      stencilFunc: T.EqualStencilFunc,
      stencilRef: 1,
    })
    m.userData.linear = true
    made.push(m)
    return m
  }
  const root = new T.Group()
  const skin = material(0)
  const shape = body()
  made.push(shape)
  const torso = new T.Mesh(shape, skin)
  root.add(torso)

  const eyeShape = new T.SphereGeometry(0.122, 28, 20)
  made.push(eyeShape)
  const eyeSkin = material(2)
  const eyes = [-1, 1].map((side) => {
    const eye = new T.Mesh(eyeShape, eyeSkin)
    eye.position.set(side * EYE.x, EYE.y, EYE.z)
    root.add(eye)
    return eye
  })

  const fins: { mesh: T.Mesh; pivot: T.Group; kind: 'tail' | 'side' | 'top'; side: number }[] = []
  function fin(radius: number, spread: number, kind: 'tail' | 'side' | 'top', at: T.Vector3, side = 0, roll = 0) {
    const g = fan(radius, spread)
    made.push(g)
    const pivot = new T.Group()
    pivot.position.copy(at)
    pivot.rotation.z = roll
    const mesh = new T.Mesh(g, material(1, radius))
    pivot.add(mesh)
    root.add(pivot)
    fins.push({ mesh, pivot, kind, side })
  }
  fin(0.3, 0.95, 'tail', new T.Vector3(0, 0.01, -0.56))
  fin(0.17, 0.85, 'side', new T.Vector3(-0.46, -0.05, 0.0), -1)
  fin(0.17, 0.85, 'side', new T.Vector3(0.46, -0.05, 0.0), 1)
  fin(0.15, 0.6, 'top', new T.Vector3(0, 0.3, -0.36), 0, 0)
  fin(0.13, 0.6, 'top', new T.Vector3(0, -0.27, -0.36), 0, Math.PI)
  for (const f of fins) {
    if (f.kind === 'top') f.mesh.rotation.x = 0.5
  }

  let blinkAt = 3, puffed = 0, puffWant = 0, puffUntil = -1
  return {
    root,
    presence,
    puff(now: number) {
      puffWant = 1
      puffUntil = now + 1.4
    },
    // t: seconds; stroke: 0 hovering .. 1 swimming hard; turn: rad/s.
    animate(t: number, dt: number, stroke: number, turn: number) {
      if (t > puffUntil) puffWant = 0
      puffed += (puffWant - puffed) * (1 - Math.exp(-dt * (puffWant ? 7 : 1.6)))
      const breathe = 1 + 0.018 * Math.sin(t * 1.7)
      const round = 1 + 0.26 * puffed
      torso.scale.set(breathe * round, breathe * (1 + 0.3 * puffed), breathe * (1 + 0.12 * puffed))
      for (const [i, eye] of eyes.entries()) {
        eye.position.set((i ? 1 : -1) * EYE.x * round, EYE.y * (1 + 0.3 * puffed), EYE.z * (1 + 0.12 * puffed))
      }
      // Now and then, a slow blink.
      if (t > blinkAt + 0.16) blinkAt = t + 3 + 4 * Math.abs(Math.sin(t * 12.9898))
      const closing = t > blinkAt ? Math.sin(((t - blinkAt) / 0.16) * Math.PI) : 0
      for (const eye of eyes) eye.scale.set(1, 1 - 0.88 * closing, 1)
      // Puffers row with their side fins and steer with the tail; the tail joins
      // the stroke only when it travels.
      const flutter = 7 + 6 * stroke + 6 * puffed
      for (const f of fins) {
        if (f.kind === 'side') {
          f.pivot.rotation.y = -f.side * (1.05 + 0.42 * Math.sin(t * flutter + (f.side > 0 ? 0 : 0.9)))
          f.mesh.rotation.z = 0.25 * Math.sin(t * flutter + 1.3)
        } else if (f.kind === 'tail') {
          f.pivot.rotation.y = 0.18 * Math.sin(t * (2.2 + 5 * stroke)) * (0.4 + stroke) - 0.25 * T.MathUtils.clamp(turn, -1, 1)
        } else f.pivot.rotation.y = 0.12 * Math.sin(t * flutter * 0.7 + f.pivot.position.y * 9)
      }
    },
    dispose() {
      made.forEach((m) => m.dispose())
    },
  }
}
