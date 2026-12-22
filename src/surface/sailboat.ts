import * as THREE from 'three'
import type { SurfaceWorld } from './contract'

// A cutter working along the far side of the bay. It shares the wind, the waves
// and the light with everything else, and gives the mountains their scale.
export function sailboat(world: SurfaceWorld) {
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
  const fade = { value: 1 }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...world.light, time: world.time, fade },
    vertexShader: `attribute vec3 detail;varying vec3 cloth,site;uniform float time;
      void main(){
        vec3 p=position;cloth=detail;
        float wind=sin(p.x*19.+p.y*4.-time*2.2);
        if(detail.z==5.)p.z+=.039*detail.x*wind;
        else if(detail.z>=3.&&detail.z<5.)p.z+=sin(detail.x*3.14159)*(1.-detail.y)*(.016*sin(time*.89+detail.y*3.)+.004*wind);
        vec4 w=modelMatrix*vec4(p,1.);site=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `varying vec3 cloth,site;uniform float shade,night,fade,rain;uniform vec3 sunDirection,sunColour,skyLight,groundLight;
      float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      void main(){
        if(hash(gl_FragCoord.xy)>fade)discard;
        vec3 n=normalize(cross(dFdx(site),dFdy(site)));if(dot(n,cameraPosition-site)<0.)n=-n;
        float k=cloth.z,through=0.;
        vec3 a=vec3(.035,.045,.06);
        if(k<.5)a=mix(a,vec3(.62,.55,.45),smoothstep(.89,.92,cloth.y));
        if(k>.5)a=vec3(.30,.17,.085);
        if(k>1.5)a=vec3(.62,.58,.5);
        if(k>2.5&&k<4.5){
          a=mix(vec3(.80,.74,.63),vec3(.70,.20,.085),k>3.5?1.:0.);
          a*=1.-.10*smoothstep(.91,.995,cos(50.*cloth.y+2.4*cloth.x*cloth.x));
          through=.55;
        }
        if(k>4.5)a=vec3(.70,.10,.03);
        float l=dot(n,sunDirection);
        vec3 c=a*(sunColour*shade*(max(l,0.)+through*max(-l,0.))+mix(groundLight,skyLight,n.y*.5+.5))/3.14159;
        if(k>5.5)c+=vec3(2.6,1.5,.6)*(.1+night);
        gl_FragColor=vec4(c,1.);
      }`,
  })
  const object = new THREE.Mesh(geo, material)
  object.scale.setScalar(10.5)
  object.frustumCulled = false
  let heel = 0, trim = 0, heave = 0
  return {
    object,
    update(dt: number, visible: number) {
      const t = world.time.value
      fade.value = visible
      object.visible = visible > 0.01
      const x = 74 - 13 * Math.sin(t * 0.021), z = -176 + 9 * Math.cos(t * 0.017)
      const h = world.waterHeight
      const smooth = (a: number, b: number) => (dt ? THREE.MathUtils.damp(a, b, 1.6, dt) : b)
      heave = smooth(heave, (h(x - 4, z) + h(x + 4, z) + h(x, z) * 2) / 4)
      heel = smooth(heel, Math.atan2(h(x + 5, z) - h(x - 5, z), 10))
      trim = smooth(trim, Math.atan2(h(x, z + 1.3) - h(x, z - 1.3), 2.6))
      object.position.set(x, heave - 0.12, z)
      object.rotation.set(0.13 + 0.4 * trim + 0.02 * Math.sin(t * 0.5), 0.42 + 0.1 * Math.sin(t * 0.031), heel * 0.8, 'YXZ')
    },
    dispose() { geo.dispose(); material.dispose() },
  }
}
