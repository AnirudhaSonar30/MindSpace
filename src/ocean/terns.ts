import * as THREE from 'three'

// Wing stations along each half-span, from shoulder through wrist to tip.
// The outer primaries trail the powered half of a wingbeat.
export function terns(
  time: { value: number },
  depth: { value: number },
  night: { value: number },
  horizon: THREE.Vector2,
  bank: { value: number },
) {
  const data: number[] = [],
    indices: number[] = []
  for (const sign of [-1, 1]) {
    const start = data.length / 3
    for (let i = 0; i <= 14; i++) {
      const f = i / 14
      const sweep = 0.24 * f * f - 0.16 * Math.sin(Math.PI * f)
      const chord = 0.18 * (1 - f * f) + 0.018
      data.push(sweep - chord, 0, sign * f, sweep + chord, 0, sign * f)
      if (i) {
        const k = start + i * 2
        indices.push(k - 2, k - 1, k, k - 1, k, k + 1)
      }
    }
  }
  const b = data.length / 3
  data.push(
    -0.56,
    0,
    0,
    -0.06,
    -0.09,
    -0.11,
    -0.06,
    -0.09,
    0.11,
    0.63,
    0,
    -0.18,
    0.39,
    0,
    0,
    0.63,
    0,
    0.18,
  )
  indices.push(b, b + 1, b + 2, b + 1, b + 2, b + 4, b + 1, b + 3, b + 4, b + 2, b + 4, b + 5)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data, 3))
  geometry.setIndex(indices)
  const aspect = { value: 1 }
  const material = new THREE.ShaderMaterial({
    uniforms: { bank, time, depth, night, aspect, horizon: { value: horizon } },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
 uniform float bank,time,depth,night,aspect;
 uniform vec2 horizon;
 varying float alpha;
 void main(){
   float id=float(gl_InstanceID);
   float seed=fract(sin(32.47*id)*473.71);
   float age=fract((time+9.)/43.);
   float margin=.55/aspect;
   float lead=mix(1.19+margin,-.5-margin,age);
   float x=lead+id*.043+.018*cos(time*.34+id);
   float y=.184+.028*sin(id*13.4+time*.36)+seed*.062;
   float speed=time*(6.6+seed)+4.1*id;
   float phase=.48+.52*sin(.73*time+seed*6.);
   vec3 p=position;
   float span=abs(p.z);
   p.y+=span*(.28+.5*phase*sin(speed-.91*span))-.18*span*span;
   float lean=.44*sin(time*.6+id);
   p.y+=lean*p.z;
   float width=.49+.31*sin(time*.24+id*1.2);
   vec2 wing=vec2(p.x*.89+p.z*width,p.y);
   vec2 screen=vec2(x+tan(horizon.x)/aspect,horizon.y+y);
   screen.y+=bank*(screen.x-.5)*aspect;
   screen+=wing*(.008+.012*seed)/vec2(aspect,1.);
   gl_Position=vec4(screen*2.-1.,0.,1.);
   alpha=smoothstep(.05,.52,cos(horizon.x))*(1.-night)*(.52+.36*seed)*(1.-smoothstep(.18,.34,depth));
 }`,
    fragmentShader: `
 varying float alpha;
 void main(){gl_FragColor=vec4(.034,.064,.09,alpha);}
 `,
  })
  material.forceSinglePass = true
  const flock = new THREE.InstancedMesh(geometry, material, 7)
  flock.frustumCulled = false
  return {
    flock,
    update(ratio: number) {
      aspect.value = ratio
      flock.visible = depth.value < 0.34 && night.value < 0.999
    },
    dispose() {
      flock.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
