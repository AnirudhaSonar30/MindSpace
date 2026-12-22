import * as THREE from 'three'

// A dart folded from two wings and a narrow keel, plus the return folds.
// Travelling waves move across the flock. Wingbeats lag at the tips.
export function paperFlock(
  time: { value: number },
  night: { value: number },
  gust: { value: THREE.Vector3 },
) {
  const geometry = new THREE.BufferGeometry()
  const points: number[] = [],
    tones: number[] = []
  type Point = [number, number, number]
  function face(shade: number, a: Point, b: Point, c: Point) {
    points.push(...a, ...b, ...c)
    tones.push(shade, shade, shade)
  }
  const nose: Point = [-0.82, 0.06, 0],
    tail: Point = [0.88, 0.37, 0]
  for (const d of [-1, 1]) {
    const neck: Point = [-0.5, 0.26, d * 0.035],
      root: Point = [-0.16, 0, d * 0.1],
      back: Point = [0.26, 0.01, d * 0.086]
    const keel: Point = [0.03, -0.22, 0],
      tip: Point = [0.29, 0.25, d],
      crease: Point = [0.015, 0.16, d * 0.68]
    face(0.85, nose, neck, [-0.58, 0.15, 0])
    face(0.72, neck, [-0.58, 0.15, 0], root)
    face(0.52, neck, root, keel)
    face(0.67, root, keel, back)
    face(0.85, back, keel, tail)
    face(0.95, root, back, tail)
    face(0.93, root, crease, back)
    face(0.72, crease, tip, back)
    face(1, root, tip, crease)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('tone', new THREE.Float32BufferAttribute(tones, 1))
  const material = new THREE.ShaderMaterial({
    uniforms: { time, night, gust },
    side: THREE.DoubleSide,
    vertexShader: `
   attribute float tone;
   uniform float time;
   uniform vec3 gust;
   varying float shade;
   varying float ink;
   mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
   float hash(float n){return fract(sin(n*36.741+4.1)*17985.24);}
   void main(){
     float id=float(gl_InstanceID);
     float a=hash(id),b=hash(id+17.),c=hash(id+43.);
     float age=time-gust.z;
     float lane=floor(c*3.);
     float t=age-.76*b-.46*lane;
     float u=t*.181;
     float launch=smoothstep(.0,.26,u)*(1.-smoothstep(.70,1.,u));
     float x=.62-u*1.29+.25*(a-.5);
     float phase=7.*x+lane*1.77-age*.41;
     float y=.14*sin(phase)+.08*(b-.5)+.05*cos(id);
     vec3 centre=vec3(x,y,.055+.32*c);
     float angle=.54*cos(phase);
     float beat=sin(3.4*t+a*6.28-abs(position.z)*.36);
     vec3 p=position;
     p.y+=abs(p.z)*(.48*beat+.24);
     p.yz=turn(.43+.37*sin(phase*.67+2.*a))*p.yz;
     p.xz=turn(.64+.53*sin(phase+id))*p.xz;
     p.xy=turn(angle)*p.xy;
     float span=.009+.046*pow(c,6.);
     p=p*span*launch+centre;
     shade=tone*(.89+.11*beat);
     ink=b;
     gl_Position=vec4(p.x,p.y*2.,-p.z,1.-p.z*.3);
   }`,
    fragmentShader: `
     uniform float night;
     varying float shade,ink;
     void main(){
       vec3 pearl=mix(vec3(1.,.89,.61),vec3(.58,.94,1.),night);
       vec3 paper=mix(vec3(.055,.22,.32),pearl,step(.38,ink));
       gl_FragColor=vec4(paper*(shade*1.3),1.);
     }`,
  })
  const flight = new THREE.InstancedMesh(geometry, material, 156)
  flight.frustumCulled = false
  return flight
}
