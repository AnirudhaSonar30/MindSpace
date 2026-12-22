import * as THREE from 'three'

// The vessel is one indexed mesh. Its local colour pass is sampled from
// both the direct and reflected view, including the rigging and lights.
export function cutter(time: { value: number }, night: { value: number }) {
  const vertices: number[] = [],
    faces: number[] = [],
    details: number[] = []
  type Point = [number, number, number]
  function patch(kind: number, cols: number, rows: number, point: (u: number, v: number) => Point) {
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows,
          k = vertices.length / 3
        vertices.push(...point(u, v))
        details.push(u, v, kind)
        if (i && j) faces.push(k - cols - 2, k - cols - 1, k, k, k - 1, k - cols - 2)
      }
  }
  function spar(a: Point, b: Point, r: number, kind = 1) {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b)
    const tangent = end.clone().sub(start).normalize()
    const x = tangent
      .clone()
      .cross(Math.abs(tangent.z) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1))
      .normalize()
    const y = tangent.clone().cross(x)
    patch(kind, 6, 1, (u, v) =>
      start
        .clone()
        .lerp(end, v)
        .addScaledVector(x, r * Math.cos(u * 2 * Math.PI))
        .addScaledVector(y, r * Math.sin(u * 2 * Math.PI))
        .toArray(),
    )
  }
  const beam = (u: number) => 0.117 * Math.sin(Math.PI * u * 0.86) ** 0.74
  const rail = (u: number) => 0.074 + 0.035 * (2 * u - 1) ** 2 - 0.015 * u
  for (const side of [-1, 1]) {
    patch(0, 48, 8, (u, v) => [
      -0.54 + u + 0.097 * (1 - v) ** 2 * (1 - 2 * u),
      rail(u) * v - 0.052 * (1 - v),
      side * beam(u) * Math.sin(v * 1.57),
    ])
    patch(2, 16, 1, (u, v) => [
      -0.175 + 0.39 * u + 0.042 * v * (1 - 2 * u),
      0.072 + 0.064 * v,
      side * (0.077 - 0.013 * v),
    ])
    for (let i = 0; i < 5; i++)
      spar(
        [-0.119 + i * 0.062, 0.108, side * 0.071],
        [-0.087 + i * 0.062, 0.108, side * 0.071],
        0.009,
        6,
      )
    for (let i = 0; i < 10; i++) {
      const u = i / 10
      const post = (f: number, h: number): Point => [f - 0.54, rail(f) + h, side * beam(f)]
      spar(post(u, 0), post(u, 0.034), 0.0015)
      spar(post(u, 0.034), post(u + 0.1, 0.034), 0.0013)
    }
    spar([-0.04, 0.95, 0], [0.044, 0.09, side * 0.109], 0.00165)
    spar([-0.04, 0.63, 0], [-0.04, 0.63, side * 0.088], 0.003)
  }
  patch(1, 48, 1, (u, v) => [u - 0.54, rail(u), (2 * v - 1) * beam(u)])
  patch(1, 1, 1, (u, v) => [-0.14 + 0.32 * u, 0.137, (2 * v - 1) * 0.071])
  patch(0, 1, 1, (u, v) => [
    0.363 + 0.097 * v,
    rail(1) * v - 0.052 * (1 - v),
    (2 * u - 1) * beam(1) * Math.sin(v * 1.57),
  ])
  spar([-0.04, 0.08, 0], [-0.04, 1.12, 0], 0.006)
  spar([-0.04, 0.193, 0], [0.39, 0.22, 0.079], 0.006)
  spar([-0.04, 1.08, 0], [-0.55, 0.105, 0], 0.002)
  spar([-0.04, 1.08, 0], [0.45, 0.11, 0], 0.0018)
  spar([-0.04, 1.113, 0], [-0.04, 1.126, 0], 0.007, 6)
  spar([0.328, 0.11, 0], [0.328, 0.138, 0], 0.01, 6)
  // The foot and head stay attached. Draft peaks forward of the chord centre.
  patch(3, 32, 38, (u, v) => [
    -0.026 + u * (1 - v) * (0.402 + 0.13 * v),
    0.205 + 0.863 * v + 0.023 * u * (1 - v),
    (0.081 * u + 0.109 * Math.sin(Math.PI * u)) * (1 - v),
  ])
  patch(4, 29, 36, (u, v) => [
    -0.52 + 0.47 * v + 0.425 * u * (1 - v),
    0.12 + 0.905 * v + 0.058 * u * (1 - v),
    (0.035 * u + 0.146 * Math.sin(Math.PI * u)) * (1 - v),
  ])
  patch(5, 16, 1, (u, v) => [-0.04 + 0.17 * u, 1.095 - 0.042 * v - 0.013 * u, 0])
  const geo = new THREE.BufferGeometry()
  geo.setIndex(faces)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('detail', new THREE.Float32BufferAttribute(details, 3))
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time, night },
    vertexShader: `
      attribute vec3 detail;
      varying vec3 cloth,eye;
      uniform float time;
      void main(){
        vec3 p=position;
        cloth=detail;
        float wind=sin(p.x*19.+p.y*4.-time*2.2);
        if(detail.z==5.)p.z+=.039*detail.x*wind;
        else if(detail.z>=3.&&detail.z<5.){
          p.z+=sin(detail.x*3.14159)*(1.-detail.y)*(.022*sin(time*.89+detail.y*3.)+.009*wind);
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        eye=v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying vec3 cloth,eye;
      uniform float night;
      void main(){
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        float l=clamp(dot(n,normalize(vec3(-.87,.48,.2))),0.,1.);
        float k=cloth.z;
        vec3 c=vec3(.115,.077,.091)+l*.23;
        if(k<.5)c+=vec3(.56,.36,.19)*smoothstep(.89,.92,cloth.y);
        if(k>1.5)c=vec3(.65,.39,.22);
        if(k>2.5&&k<4.5){
          float seam=smoothstep(.91,.995,cos(50.*cloth.y+2.4*cloth.x*cloth.x));
          float light=.18+.76*l+.17*cloth.y-.11*seam;
          light+=.16*smoothstep(.9,.99,cloth.x);
          c=mix(vec3(.77,.285,.106),vec3(1.,.962,.8),light);
          if(k>3.5)c=mix(c,vec3(1.,.89,.7),.26);
          c=mix(c,vec3(.056,.13,.24)+light*vec3(.32,.44,.52),night);
        }else{
          if(k>4.5)c=vec3(.83,.16,.052);
          c*=mix(vec3(1.),vec3(.23,.48,.71),night);
          if(k>5.5)c=vec3(1.,.87,.52);
        }
        gl_FragColor=vec4(c,1.);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat),
    scene = new THREE.Scene()
  scene.add(mesh)
  const camera = new THREE.OrthographicCamera(-0.75, 0.75, 1.25, -0.25, 0.1, 10)
  camera.position.z = 3
  const target = new THREE.WebGLRenderTarget(512, 512, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  })
  // Angular bearing, projected mast height and waterline for both light passes.
  const berth = { value: new THREE.Vector3() }
  let heel = 0,
    pitch = 0,
    heave = 0
  return {
    berth,
    texture: target.texture,
    draw(
      renderer: THREE.WebGLRenderer,
      dt: number,
      eye: THREE.Vector3,
      aspect: number,
      height: (x: number, z: number) => number,
    ) {
      const t = time.value
      const bearing = Math.atan(0.326 * aspect) - 0.043 * Math.sin(t * 0.059)
      const distance = 38 + 2 * Math.sin(0.083 * t)
      const x = eye.x + distance * Math.sin(bearing),
        z = eye.y + distance * Math.cos(bearing)
      const fore = height(x + 1.52, z),
        aft = height(x - 1.52, z)
      const port = height(x, z + 0.58),
        starboard = height(x, z - 0.58)
      const smooth = (value: number, target: number) =>
        dt ? THREE.MathUtils.damp(value, target, 3.2, dt) : target
      heave = smooth(heave, (fore + aft + port + starboard + height(x, z) * 2) / 6)
      heel = smooth(heel, Math.atan2(fore - aft, 3.04))
      pitch = smooth(pitch, Math.atan2(port - starboard, 1.16))
      berth.value.set(
        bearing,
        (2.94 + Math.min(1, aspect) * 0.67) / distance,
        (heave - eye.z) / distance,
      )
      mesh.rotation.set(
        0.085 + 0.56 * pitch,
        0.31 + 0.23 * Math.sin(t * 0.085),
        0.026 + 0.76 * heel,
        'YXZ',
      )
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setClearColor(0, 1)
      renderer.setRenderTarget(null)
    },
    dispose() {
      geo.dispose()
      mat.dispose()
      target.dispose()
    },
  }
}
