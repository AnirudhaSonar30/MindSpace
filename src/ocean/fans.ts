import * as THREE from 'three'

// Gorgonians grow in branching fans, broadside to the prevailing current.
// Build a single reusable mesh of tapered branches with luminous growing tips.
export function fans(
  time: { value: number },
  depth: { value: number },
  tap: { value: THREE.Vector3 },
  reveal: { value: number },
) {
  const position: number[] = [],
    stage: number[] = [],
    index: number[] = []
  let seed = 82
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const V = THREE.Vector3
  function shoot(root: THREE.Vector3, angle: number, length: number, generation: number) {
    const stem = new V(Math.sin(angle), Math.cos(angle), 0.24 * (random() - 0.5)).normalize()
    const end = root.clone().addScaledVector(stem, length)
    const tangent = new V(stem.y, -stem.x, 0).normalize()
    const normal = new V().crossVectors(tangent, stem)
    const offset = position.length / 3
    for (let row = 0; row <= 1; row++) {
      for (let i = 0; i < 4; i++) {
        const theta = i * Math.PI * 0.5
        const radius = (0.0018 + 0.015 * Math.pow(0.69, generation)) * (1 - 0.26 * row)
        const p = (row ? end : root)
          .clone()
          .addScaledVector(tangent, radius * Math.cos(theta))
          .addScaledVector(normal, radius * Math.sin(theta))
        position.push(p.x, p.y, p.z)
        stage.push((generation + row) / 8)
        const a = offset + i,
          b = offset + ((i + 1) % 4)
        index.push(a, b, a + 4, b, b + 4, a + 4)
      }
    }
    if (generation < 7) {
      const arc = 0.24 + random() * 0.48
      const bend = angle * 0.85 + (random() - 0.5) * 0.58
      shoot(end, bend - arc, length * (0.67 + random() * 0.22), generation + 1)
      shoot(end, bend + arc, length * (0.69 + random() * 0.21), generation + 1)
    }
  }
  shoot(new V(), 0, 0.215, 0)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('growth', new THREE.Float32BufferAttribute(stage, 1))
  geometry.setIndex(index)
  const material = new THREE.ShaderMaterial({
    uniforms: { time, depth, tap, reveal },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: `
  uniform float time;
  uniform vec3 tap;attribute float growth;
  varying float age;
  varying float dist;
  varying float hue;
  void main(){
    vec3 p=position;
    float a=instanceMatrix[3].x;
    hue=fract(a*6.72);
    p.x+=p.y*p.y*.09*sin(time*.82+a+p.y);
    vec4 view=modelViewMatrix*instanceMatrix*vec4(p,1.);
    float since=time-tap.z;
    if(since>=0.&&since<3.){
      vec4 screen=projectionMatrix*view;
      vec2 delta=.5+.5*screen.xy/screen.w-tap.xy;
      view.xy+=delta*growth*exp(-dot(delta,delta)*26.)*sin(5.*since)*exp(-since)*1.8;
    }
    age=growth;
    dist=-view.z;
    gl_Position=projectionMatrix*view;
  }`,
    fragmentShader: `
   uniform float depth,reveal;
   varying float age;
   varying float dist;
   varying float hue;
   void main(){
     vec3 tip=mix(vec3(1.,.32,.17),vec3(.96,.74,.38),hue);
     tip=mix(tip,vec3(.35,.62,1.),smoothstep(.73,.96,depth));
     vec3 colour=mix(vec3(.096,.07,.11),tip,pow(age,1.43));
     gl_FragColor=vec4(mix(colour,vec3(.02,.18,.25),smoothstep(1.,12.,dist)),reveal*smoothstep(.46,.57,depth)*(1.-smoothstep(8.,14.,dist)));
   }`,
  })
  material.forceSinglePass = true
  const mesh = new THREE.InstancedMesh(
    geometry,
    material,
    matchMedia('(pointer:coarse)').matches ? 14 : 26,
  )
  const matrix = new THREE.Object3D()
  function place(i: number, x: number, y: number, z: number, scale: number) {
    matrix.position.set(x, y, z)
    matrix.rotation.set(0.12 * random(), random() * 1.1 - 0.55, x > 0 ? 0.29 : -0.29)
    matrix.scale.set(scale * 0.98, scale, 0.62 * scale)
    matrix.updateMatrix()
    mesh.setMatrixAt(i, matrix.matrix)
  }
  return { mesh, place }
}
