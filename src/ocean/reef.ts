import { fans } from './fans'
import * as THREE from 'three'
import fragmentShader from './reef.frag?raw'

// The whole reef is built in camera-independent coordinates. Two submerged
// shelves fall away into a channel, leaving an open route down the centre.
function elevation(x: number, z: number) {
  const side = Math.abs(x + 0.29 * Math.sin(z * 1.6))
  const ledge = THREE.MathUtils.smoothstep(side, 1.15, 5.9)
  return (
    -2.17 -
    5.38 * THREE.MathUtils.smoothstep(-z, 3.5, 7.2) +
    ledge * (2.57 + 0.83 * Math.sin(z * 1.37 + x) + 0.5 * Math.sin(0.54 * z - 0.9 * x)) +
    0.18 * Math.sin(x * 1.2 + z) * Math.cos(z * 0.85) +
    0.064 * Math.sin(4 * x + 3 * z)
  )
}
export function reef(
  time: { value: number },
  night: { value: number },
  wake: THREE.Vector3[],
  reveal: { value: number },
) {
  const coarse = matchMedia('(pointer:coarse)').matches
  const tap = { value: new THREE.Vector3(0, 0, -100) }
  const group = new THREE.Group()
  const depth = { value: 0 }
  const materials: THREE.ShaderMaterial[] = []
  const pieces: THREE.Mesh[] = []
  let seed = 462
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const m = new THREE.Object3D()
  function add(geometry: THREE.BufferGeometry, kind: number, count = 0) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { time, depth, night, reveal, tap },
      defines: { KIND: kind },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      fragmentShader,
      vertexShader: `
    uniform float time; varying vec4 clipSite;
    varying vec3 site;
    varying vec2 st;
    varying float variant;
    void main(){
      st=uv;
      vec3 p=position;
      variant=0.;
      #ifdef USE_INSTANCING
        vec3 anchor=instanceMatrix[3].xyz;
        variant=fract(anchor.x*36.531+anchor.z*17.15);
        #if KIND==2
          float h=uv.y;
          float beat=anchor.x*.87+anchor.z*.52+time*.81;
          float curl=h*5.+beat+variant*4.;
          p.x*=pow(1.-h,.52)*(.86+.14*sin(h*47.+beat));
          p.z=p.x*sin(curl*1.65)+.091*h*h*sin(curl);
          p.x+=.14*h*sin(beat-h*3.4)+.13*h*h;
          p.y-=.06*h*h*(1.+cos(beat));
        #endif
        p=(instanceMatrix*vec4(p,1.)).xyz;
        #if KIND==1
         float grain=sin(p.x*12.3+p.z*6.)*cos(p.y*17.+p.x*8.);
         p+=normal*(.066*grain+.13*sin(p.x*4.+p.y*3.)*cos(p.z*4.1));
         p.y+=.068*sin(p.z*7.+p.x*4.);
        #endif
      #endif
      site=p;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);clipSite=gl_Position;
    }`,
    })
    mat.forceSinglePass = true
    const part = count
      ? new THREE.InstancedMesh(geometry, mat, count)
      : new THREE.Mesh(geometry, mat)
    part.renderOrder = -20 + kind
    group.add(part)
    materials.push(mat)
    pieces.push(part)
    return part as THREE.InstancedMesh
  }
  const bottom = new THREE.PlaneGeometry(29, 25, 104, 115)
  bottom.rotateX(-Math.PI / 2)
  bottom.translate(0, 0, -10)
  const v = bottom.getAttribute('position')
  for (let i = 0; i < v.count; i++) v.setY(i, elevation(v.getX(i), v.getZ(i)))
  add(bottom, 0)

  const boulders = add(new THREE.IcosahedronGeometry(1, 2), 1, coarse ? 100 : 195)
  for (let i = 0; i < boulders.count; i++) {
    const z = 1.45 - 17 * rand(),
      x = (i % 2 ? 1 : -1) * (1.82 + rand() * 8.2)
    const size = Math.min((Math.abs(x) - 1.28) * 0.66, 0.12 + 1.45 * rand() ** 2)
    m.position.set(x, elevation(x, z) - 0.06, z)
    m.scale.set(size, 0.19 * size + size * rand() * 0.84, size * (0.78 + rand()))
    m.rotation.set(0.26 * rand(), rand() * 6, 0.32 * rand())
    m.updateMatrix()
    boulders.setMatrixAt(i, m.matrix)
  }
  const blade = new THREE.PlaneGeometry(0.108, 1, 1, 10)
  blade.translate(0, 0.5, 0)
  const leaves = add(blade, 2, coarse ? 160 : 400)
  leaves.frustumCulled = false
  for (let i = 0; i < leaves.count; ) {
    const z = 0.5 - rand() * 13,
      x = (i % 16 === 0 ? 1 : -1) * (1.55 + 5.6 * rand())
    const height = 0.11 + rand() ** 2 * 0.41
    for (let j = 0; j < 8; j++) {
      const a = x + rand() * 0.45 - 0.225,
        b = z + rand() * 0.38 - 0.19
      m.position.set(a, elevation(a, b) - 0.12, b)
      const scale = height * (0.54 + 0.6 * rand())
      m.scale.set(0.36 + scale * 0.49, scale, 0.26 + scale * 0.32)
      m.rotation.set(rand() * 0.52 - 0.26, rand() * 6.28, rand() * 0.64 - 0.32)
      m.updateMatrix()
      leaves.setMatrixAt(i++, m.matrix)
    }
  }
  // Each colony shares an anchor and a growth direction. Staghorns fork
  // from a common trunk, plates stack on the lip of the limestone.
  const n = coarse ? 19 : 44
  const plate = add(new THREE.SphereGeometry(1, 16, 6), 3, n * 3)
  const brain = add(new THREE.SphereGeometry(1, 16, 10), 4, n)
  const antler = add(new THREE.CylinderGeometry(0.043, 0.083, 1, 5), 5, n * 24)
  const up = new THREE.Vector3(0, 1, 0)
  let index = 0
  function branch(a: THREE.Vector3, b: THREE.Vector3, r: number) {
    const d = b.clone().sub(a)
    m.position.lerpVectors(a, b, 0.5)
    m.scale.set(r, d.length() * 1.08, r)
    m.quaternion.setFromUnitVectors(up, d.normalize())
    m.updateMatrix()
    antler.setMatrixAt(index++, m.matrix)
  }
  for (let i = 0; i < n * 3; i++) {
    const z = -0.9 - rand() * 10,
      x = (i % 2 ? 1 : -1) * (1.42 + rand() * 3.65)
    const y = elevation(x, z) - 0.04
    const r = 0.29 + 0.46 * rand()
    m.rotation.set(0.14 * rand(), rand() * 6, 0.24 * rand() - 0.12)
    if (i % 3 === 0) {
      m.position.set(x, y, z)
      m.scale.set(r, r * 0.78, r * 0.91)
      m.updateMatrix()
      brain.setMatrixAt(i / 3, m.matrix)
    } else if (i % 3 === 1) {
      for (let j = 0; j < 3; j++) {
        const a = r * (1 - 0.19 * j)
        m.position.set(x + 0.14 * j, y + 0.09 + j * 0.14, z + 0.08 * j)
        m.scale.set(a, 0.084 * a, a * 0.83)
        m.updateMatrix()
        plate.setMatrixAt(i - 1 + j, m.matrix)
      }
    } else {
      const root = new THREE.Vector3(x, y, z)
      for (let j = 0; j < 6; j++) {
        const angle = j * 2.4,
          mid = root
            .clone()
            .add(
              new THREE.Vector3(
                0.45 * Math.cos(angle),
                0.38 + 0.3 * rand(),
                0.45 * Math.sin(angle),
              ).multiplyScalar(r),
            )
        branch(root, mid, r)
        for (let k = -1; k <= 1; k++)
          branch(
            mid,
            mid
              .clone()
              .add(
                new THREE.Vector3(
                  0.23 * k,
                  0.29 + 0.32 * rand(),
                  0.18 * Math.sin(angle + k),
                ).multiplyScalar(r),
              ),
            r * 0.58,
          )
      }
    }
  }
  const coral = fans(time, depth, tap, reveal)
  for (let i = 0; i < coral.mesh.count; i++) {
    const z = -2.18 - i * 0.39
    const x = (i % 2 ? 1 : -1) * (1.52 + rand() * 0.83)
    coral.place(i, x, elevation(x, z) - 0.044, z, 0.55 + 0.88 * rand())
  }
  coral.mesh.renderOrder = -16
  pieces.push(coral.mesh)
  materials.push(coral.mesh.material as THREE.ShaderMaterial)
  group.add(coral.mesh)
  return {
    group,
    update(value: number) {
      depth.value = value
      for (const p of wake) if (p.z > tap.value.z) tap.value.copy(p)
      group.visible = value > 0.46 && reveal.value > 0
    },
    dispose() {
      for (const piece of pieces) {
        piece.geometry.dispose()
        if (piece instanceof THREE.InstancedMesh) piece.dispose()
      }
      materials.forEach((mat) => mat.dispose())
    },
  }
}
