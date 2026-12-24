import { compile, phoneMaps } from '../ocean/gentle'
import * as T from 'three'
import { loader, asset } from './rig'
import { skin, type Light, type CameraTime } from './skin'

type Specimen = { geometry: T.BufferGeometry; material: T.MeshStandardMaterial }
type Catalogue = Map<string, Specimen>
const catalogues = new WeakMap<Light, Promise<Catalogue>>()
export const neighbour = new WeakMap<CameraTime, T.Group>()
export async function specimens() {
  const { scene } = await loader().loadAsync(asset('fish'))
  await phoneMaps(scene, 320)
  scene.updateMatrixWorld(true)
  const list: Catalogue = new Map()
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    // Bake the glTF quantisation transform into floats, retaining UVs and indices.
    const src = o.geometry as T.BufferGeometry
    const g = new T.BufferGeometry()
    const xyz = src.attributes.position
    const p = new T.Float32BufferAttribute(new Float32Array(xyz.count * 3), 3)
    const n = new T.Float32BufferAttribute(new Float32Array(xyz.count * 3), 3)
    const normal = new T.Matrix3().getNormalMatrix(o.matrixWorld)
    const v = new T.Vector3()
    for (let i = 0; i < xyz.count; i++) {
      v.fromBufferAttribute(xyz, i).applyMatrix4(o.matrixWorld)
      p.setXYZ(i, v.x, v.y, v.z)
      if (src.attributes.normal) {
        v.fromBufferAttribute(src.attributes.normal, i).applyNormalMatrix(normal)
        n.setXYZ(i, v.x, v.y, v.z)
      }
    }
    g.setAttribute('position', p)
    g.setAttribute('normal', n)
    g.setIndex(src.index)
    if (!src.attributes.normal) g.computeVertexNormals()
    if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv)
    g.computeBoundingBox()
    const centre = g.boundingBox!.getCenter(v)
    g.translate(-centre.x, -centre.y, -centre.z)
    const length = g.boundingBox!.max.z - g.boundingBox!.min.z
    if (length > 0) g.scale(1 / length, 1 / length, 1 / length)
    list.set(o.name.toLowerCase(), { geometry: g, material: o.material })
  })
  return list
}

// One loading of the scans per light, shared by the reef fish and the shoal game.
export function catalogue(light: Light) {
  if (!catalogues.has(light)) catalogues.set(light, specimens().catch(() => new Map()))
  return catalogues.get(light)!
}

export const vertex = `
uniform float time;
uniform vec3 wake[5],visitor;
varying vec3 site,axis,rest;
varying vec2 tex;
varying float tint;
varying mat3 bent;
// Hunters and prey share the same local clock, even after a seek.
vec3 hunter(float a){
 return vec3(2.55*cos(a),-.18+.64*sin(2.*a+.7),-7.35+1.1*sin(a));
}
vec3 path(float a,float r,float k){
 #if FLOW==1
   return vec3((1.72+r)*cos(a),-.22+.58*sin(a*2.+.48)+.57*r*sin(k),-7.6+(1.22+r)*sin(a)+.32*cos(k));
 #else
   return vec3(6.5*sin(a),-.59+.53*cos(3.*a+k*.09)+r*.38,-7.9+1.35*cos(a)+.52*sin(k));
 #endif
}
void main(){
 vec3 seed=instanceMatrix[3].xyz;
 float id=fract(float(gl_InstanceID)*.618034+.13);
 #if FLOW==0
   id=fract(length(instanceMatrix[0].xyz)*73.);
 #endif
 tint=.89+.22*id;
 vec3 centre=seed;
 mat3 basis=mat3(instanceMatrix);
 #if FLOW>0
   float pace=time*.29;
   // Curvature of the path, for banking and bending into turns.
   vec3 arc;
   #if FLOW==3
    float a=pace+float(gl_InstanceID)*2.094395;
    centre=hunter(a);
    vec3 fore=hunter(a+.028),aft=hunter(a-.028);
    vec3 ahead=normalize(fore-centre);
    arc=(fore+aft-2.*centre)/max(1e-4,dot(fore-aft,fore-aft)*.25);
    float size=.70;
   #else
    float a=seed.x+time*(FLOW==1?.2:.088);
    float drift=FLOW==1?.28:.11;
    float k=seed.z+drift*time;
    centre=path(a,seed.y,k);
    float stepA=FLOW==1?.02:.0088;
    vec3 fore=path(a+stepA,seed.y,k+.1*drift),aft=path(a-stepA,seed.y,k-.1*drift);
    vec3 ahead=normalize(fore-aft);
    arc=(fore+aft-2.*centre)/max(1e-4,dot(fore-aft,fore-aft)*.25);
    float size=FLOW==1?.19:.24;
    #if FLOW==1
     vec3 split=vec3(0.);
     for(int j=0;j<3;j++){
       vec3 d=centre-hunter(pace+.09+float(j)*2.094395);
       split+=d*2.4*exp(-2.6*dot(d,d));
     }
     centre+=split;
     ahead=normalize(ahead+.38*split);
    #endif
   #endif
   vec3 lateral=normalize(cross(vec3(0.,1.,0.),ahead));
   vec3 above=cross(ahead,lateral);
   float scale=(.82+.36*fract(id*71.))*size;
   // Lean the back towards the inside of the turn, then bend the body along it.
   float curve=dot(arc,lateral);
   float lean=clamp(.55*curve,-.32,.32);
   basis=mat3(lateral*cos(lean)-above*sin(lean),above*cos(lean)+lateral*sin(lean),ahead)*scale;
   float bend=clamp(.5*scale*curve,-.3,.3);
 #else
   float bend=instanceMatrix[2].w;
 #endif
 vec3 avoid=centre-visitor;
 centre+=avoid*exp(-dot(avoid,avoid)*1.65)*1.65;
 centre=(modelMatrix*vec4(centre,1.)).xyz;
 basis=mat3(modelMatrix)*basis;
 vec4 clip=projectionMatrix*viewMatrix*vec4(centre,1.);
 vec2 screen=.5+.5*clip.xy/max(.01,clip.w);
 vec3 steer=vec3(0.);
 for(int i=0;i<5;i++){
  float age=time-wake[i].z;
  if(age>=0.&&age<3.8){
    vec2 delta=screen-wake[i].xy;
    delta.x*=projectionMatrix[1][1]/projectionMatrix[0][0];
    vec2 impulse=delta/(.025+length(delta))*exp(-15.*dot(delta,delta)-.59*age)*sin(min(age*1.26,3.14159));
    steer+=(vec3(impulse,0.)*mat3(viewMatrix));
  }
 }
 steer*=.18;
 centre+=steer;
 rest=position;tex=uv;
 #if !PIGMENT
 tex=position.zy;
 #endif
 // Integrate speed into phase rather than multiplying changing speed by time.
 float bodyLength=length(basis[2]);
 #if FLOW==0
   float beat=instanceMatrix[0].w;
   float stroke=instanceMatrix[1].w;
 #else
   // Mean cruise speed plus a periodic correction for the long sides of the oval.
   float speed=FLOW==3?.55:(FLOW==1?.33:.39);
   // Each fish has its own rhythm, and eases between bursts and short glides.
   // The beat is the integral of that thrust, so it slows rather than stops.
   float rate=(.9+1.3*speed/bodyLength)*(.88+.24*fract(id*13.7));
   float lull=.55*smoothstep(.15,.5,bodyLength)+.25;
   float w=.9+.5*fract(id*5.3),cycle=w*time+id*27.;
   float coast=lull*(.5+.5*sin(cycle));
   float stroke=1.-.8*coast;
   float beat=6.2831853*rate*(time-.4*lull*(.5*time-.5*cos(cycle)/w))/(1.-.2*lull)
     +id*41.+(FLOW==2?.68:-.36)*sin(2.*a);
 #endif
 float h=.5-position.z;
 float phase=beat-5.6*h;
 float amp=.104*h*h*h;
 // The head swings against the tail around a pivot near the middle.
 float yaw=-.03*stroke*sin(beat+.68)+.63*dot(steer,normalize(basis[0]));
 float slope=stroke*(5.6*amp*cos(phase)-.312*h*h*sin(phase))+yaw+2.*bend*position.z;
 vec3 p=position;
 p.x+=stroke*amp*sin(phase)+yaw*p.z+bend*p.z*p.z;
 // The scans have no fin bones. Feather just the outer edges behind the gills.
 float fin=smoothstep(.055,.105,abs(position.x))*(1.-smoothstep(.045,.15,abs(p.z-.14)))
          *(1.-smoothstep(.04,.12,abs(p.y+.035)));
 p.y+=.014*fin*sin(beat*1.6+abs(p.x)*18.);
 site=centre+basis*p;
 // Rotate the scanned object-space normal with the local spine tangent.
 float c=inversesqrt(1.+slope*slope),s=c*slope;
 bent=basis*mat3(c,0.,-s,0.,1.,0.,s,0.,c);
 axis=bent*normal;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`
const residents: [string, number, number, number, number, number][] = [
  ['parrotfish', 2, 0.68, -1.82, -4.18, 0.55],
  ['goatfish', 2, -0.79, -1.94, -4.64, 0.38],
  ['puffer', 1, -0.54, -0.62, -2.38, 0.11],
  ['stripey', 12, 0.77, -0.47, -3.87, 0.17],
  ['perch', 33, -1.16, -0.25, -4.4, 0.16],
  ['rainbow', 5, 1.58, -0.94, -4.84, 0.18],
  ['wrasse', 2, -1.32, -0.93, -3.5, 0.34],
  ['sunrise', 2, -1.3, -0.76, -5.45, 0.28],
  ['sweetlips', 1, -0.56, -1.26, -5.64, 0.5],
  ['boarfish', 1, 1.17, -1.16, -3.61, 0.42],
  ['snapper', 3, -0.74, -0.95, -6.33, 0.32],
  ['yellowtail', 5, 1.39, -0.07, -6.24, 0.3],
]
const { sin, cos } = Math
const smooth = T.MathUtils.smoothstep
export function fish(
  time: CameraTime,
  wake: T.Vector3[],
  light: Light | undefined,
  ball: boolean,
  fallback: T.Object3D,
  shape: T.BufferGeometry,
) {
  const group = new T.Group()
  const textures = new Set<T.Texture>()
  group.add(fallback)
  const coarse = matchMedia('(pointer:coarse)').matches
  const visitor = { value: new T.Vector3(100, 100, 100) },
    presence = { value: 0 }
  const staging = new T.Scene()
  const batches: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>[] = []
  const matrix = new T.Matrix4(),
    pose = new T.Object3D()
  const schools: {
    name: string
    near: T.InstancedMesh
    far: T.InstancedMesh
    home: T.Vector3
    size: number
    fish: {
      p: T.Vector3
      v: T.Vector3
      next: T.Vector3
      heading: number
      pitch: number
      roll: number
      turn: number
      speed: number
      stroke: number
      beat: number
      phase: number
      pace: number
      priority: number
      detailed: boolean
    }[]
  }[] = []
  let camera: T.Camera,
    ready = false,
    dead = false,
    previous = -1
  let pending: Promise<void> | undefined
  async function setup(renderer: T.WebGLRenderer, eye: T.Camera) {
    if (!light) return
    camera = eye
    const list = await catalogue(light)
    // While the specimens are unavailable the original forked-tail loft still
    // receives the same caustics and flock steering as a finished scan.
    const substitute = shape.clone().rotateY(-Math.PI / 2)
    substitute.computeVertexNormals()
    const original = { geometry: substitute, material: new T.MeshStandardMaterial() }

    if (dead) return
    function batch(name: string, count: number, flow: number, far: boolean) {
      const item = list.get(name + (far ? '-far' : '')) ?? original
      for (const value of Object.values(item.material))
        if (value instanceof T.Texture) textures.add(value)
      const mat = skin(light!, item.material, name, vertex, far)
      mat.defines.FLOW = flow
      Object.assign(mat.uniforms, { visitor, presence, wake: { value: wake } })
      const mesh = new T.InstancedMesh(item.geometry, mat, count)
      mesh.frustumCulled = false
      if (flow) {
        for (let i = 0; i < count; i++) {
          const a = (i * 6.283185) / count
          mesh.setMatrixAt(
            i,
            matrix.makeTranslation(a + (0.65 / count) * sin(i * 79.3), sin(i * 92.1) * 0.64, i * 2.4),
          )
        }
      } else mesh.count = 0
      batches.push(mesh)
      staging.add(mesh)
      return mesh
    }
    if (ball) {
      batch('sardine', coarse ? 142 : 196, 1, true)
      batch('trevally', 3, 3, false)
    } else {
      batch('scad', coarse ? 79 : 121, 2, true)
      for (const [name, n, x, y, z, size] of residents) {
        const count = coarse ? Math.ceil(n * 0.76) : n
        const near = batch(name, count, 0, false)!,
          far = batch(name, count, 0, true)!
        const home = new T.Vector3(x, y, z)
        const fish = Array.from({ length: count }, (_, i) => ({
          p: home.clone(),
          v: new T.Vector3(),
          next: new T.Vector3(),
          heading: 0, pitch: 0, roll: 0, turn: 0, speed: 0, stroke: 1, beat: 0,
          phase: i * 2.399963 + z,
          // Each individual keeps its own tail rhythm, never in step with the rest.
          pace: 0.88 + 0.24 * (0.5 + 0.5 * sin(i * 12.9898 + z * 78.233)),
          priority: 0,
          detailed: false,
        }))
        schools.push({ name, home, size, near, far, fish })
      }
    }
    original.material.dispose()
    if (!batches.length) return
    await compile(renderer, staging, camera)
    if (dead) return
    while (staging.children.length) group.add(staging.children[0])
    ready = true
    fallback.visible = false
  }
  const inverse = new T.Matrix4(),
    eyeLocal = new T.Vector3()
  const goal = new T.Vector3(),
    diff = new T.Vector3()
  // A fixed shortlist keeps the triangle ceiling independent of the viewing angle.
  type Resident = (typeof schools)[number]['fish'][number]
  const shortlist = new Array<Resident | undefined>(coarse ? 9 : 14)
  const view = new T.Matrix4()
  function update(weight: number) {
    group.visible = weight > 0
    if (!ready || !group.visible) return
    const turtle = neighbour.get(time)
    group.updateWorldMatrix(true, false)
    inverse.copy(group.matrixWorld).invert()
    eyeLocal.copy(camera.position).applyMatrix4(inverse)
    if (turtle?.visible) {
      turtle.updateWorldMatrix(true, false)
      visitor.value.setFromMatrixPosition(turtle.matrixWorld).applyMatrix4(inverse)
    } else visitor.value.set(100, 100, 100)
    presence.value = weight
    if (ball) return
    const t = time.value * 0.75
    const reset = previous < 0 || Math.abs(t - previous) > 0.6
    const dt = reset ? 0 : Math.min(0.09, Math.max(0, t - previous))
    previous = t
    shortlist.fill(undefined)
    camera.updateMatrixWorld()
    view
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(group.matrixWorld)
    // Fish swim where they face. Steering turns the head at a limited, smoothly
    // changing rate, the body banks and bends into the turn, and speed eases
    // between bursts of tail beats and short glides. Units: t = time * .75.
    const ease = (rate: number) => 1 - Math.exp(-rate * dt)
    for (const school of schools) {
      const { home, size, fish, name } = school
      const graze = name === 'parrotfish' || name === 'goatfish'
      const cloud = name === 'perch' || name === 'stripey'
      // Grazers and the puffer potter, but never hang still in the water.
      const slow = graze ? 0.46 : name === 'puffer' ? 0.36 : cloud ? 0.68 : 0.52
      const span = cloud ? 0.73 : graze ? 0.62 : 0.85
      const least = slow * (graze ? 0.5 : 0.36)
      // Large bodies turn more slowly than small ones.
      const agility = 2.3 * Math.min(1.25, Math.sqrt(0.2 / size))
      const influence = 1 / Math.max(1, fish.length - 1)
      for (const f of fish) {
        const a = t * slow + f.phase
        goal
          .set(
            span * cos(a) + 0.17 * sin(t * 0.46 + home.z),
            (graze ? 0.065 : cloud ? 0.29 : 0.16) * sin(1.6 * a),
            0.22 * sin(a) + 0.19 * cos(f.phase * 7),
          )
          .add(home)
        if (reset) {
          f.p.copy(goal)
          f.v.set(-span * sin(a), 0, 0.22 * cos(a)).normalize()
          f.heading = Math.atan2(f.v.x, f.v.z)
          f.speed = slow * Math.max(0.5, Math.hypot(span * sin(a), 0.22 * cos(a)))
          f.v.multiplyScalar(f.speed)
          f.pitch = f.roll = f.turn = 0
          f.stroke = 1
        }
        f.next.copy(goal).sub(f.p).multiplyScalar(1.3)
        for (const other of fish) {
          if (other === f) continue
          diff.subVectors(f.p, other.p)
          const d = diff.lengthSq()
          f.next.addScaledVector(diff, d < size * size ? 0.095 / (0.012 + d) : -0.21 * influence)
          f.next.addScaledVector(other.v, 0.46 * influence)
        }
        f.next.x += 0.064 * sin(t * 0.53 + home.z)
        f.next.clampLength(0, slow)
      }
      for (const f of fish) {
        const length = size * (1 + 0.18 * sin(f.phase * 14))
        const want = f.next.length()
        if (!reset) {
          // Heading: turn rate follows the bearing error, and itself changes
          // gradually, so a fish never snaps round on one frame.
          const bearing = want > 1e-4 ? Math.atan2(f.next.x, f.next.z) : f.heading
          let error = bearing - f.heading
          error = Math.atan2(sin(error), cos(error))
          const rate = T.MathUtils.clamp(2.2 * error, -agility, agility)
          f.turn += (rate - f.turn) * ease(3.2)
          f.heading += f.turn * dt
          const climb = want > 1e-4 ? -Math.asin(T.MathUtils.clamp(f.next.y / want, -1, 1)) : 0
          f.pitch += (T.MathUtils.clamp(climb * 0.8, -0.42, 0.42) - f.pitch) * ease(1.6)
          // Slow a little through sharp turns; then burst and glide around cruise.
          const cruise = Math.max(least, want) * (0.6 + 0.4 * cos(Math.min(1.4, Math.abs(error))))
          const coast = smooth(sin(t * (0.9 + 0.35 * f.pace) + f.phase * 3.1), 0.35, 0.9) * smooth(length, 0.12, 0.3)
          const target = cruise * (1.08 - 0.28 * coast)
          f.speed += (target - f.speed) * ease(coast > 0.5 ? 0.7 : 1.8)
          const thrust = T.MathUtils.clamp(1 - 0.85 * coast + 2.5 * Math.max(0, target - f.speed) / slow + 0.3 * Math.abs(f.turn) / agility, 0.12, 1)
          f.stroke += (thrust - f.stroke) * ease(2.5)
          // Bank into the turn, as much as the speed carries.
          const lean = T.MathUtils.clamp((-0.32 * f.turn * f.speed) / slow, -0.26, 0.26)
          f.roll += (lean - f.roll) * ease(2.2)
        }
        const cp = cos(f.pitch)
        f.v.set(sin(f.heading) * cp, -sin(f.pitch), cos(f.heading) * cp).multiplyScalar(f.speed)
        f.p.addScaledVector(f.v, dt)
        // A close neighbour nudges the body aside a touch; most avoidance is by turning.
        for (const other of fish) {
          if (other === f) continue
          diff.subVectors(f.p, other.p)
          const d = diff.lengthSq()
          if (d < 0.56 * size * size) f.p.addScaledVector(diff, ((1.6 * size * dt) / Math.sqrt(d + 1e-6)) * (1 - d / (0.56 * size * size)))
        }
        // Tail beat frequency rises with speed in body lengths: slow for the big
        // fish, three to four beats a second for small ones cruising.
        const hz = (0.75 + 1.25 * (f.speed * 0.75) / length) * f.pace * (0.45 + 0.55 * f.stroke)
        if (reset) f.beat = f.phase * 17 + time.value * hz * 2 * Math.PI
        else f.beat += (dt / 0.75) * hz * 2 * Math.PI
        diff.copy(f.p)
        const distance = diff.distanceToSquared(eyeLocal)
        diff.applyMatrix4(view)
        const boost = f.detailed ? 1.12 : 1
        f.detailed = false
        if (
          distance > 52 ||
          Math.abs(diff.x) > 1.17 ||
          Math.abs(diff.y) > 1.17 ||
          Math.abs(diff.z) > 1
        )
          continue
        f.priority = (boost * size * size) / Math.max(distance, 0.01)
        let slot = shortlist.length
        while (slot && (shortlist[slot - 1]?.priority ?? 0) < f.priority) slot--
        if (slot === shortlist.length) continue
        shortlist.copyWithin(slot + 1, slot)
        shortlist[slot] = f
      }
    }
    for (const f of shortlist) if (f) f.detailed = true
    for (const { near, far, fish, size } of schools) {
      near.count = far.count = 0
      for (const f of fish) {
        const length = size * (1 + 0.18 * sin(f.phase * 14))
        pose.position.copy(f.p)
        pose.rotation.set(f.pitch, f.heading, f.roll, 'YXZ')
        pose.scale.setScalar(length)
        pose.updateMatrix()
        // The shader reads only the affine xyz rows. The spare row carries the
        // beat, the stroke and the bend of the turn with the individual, even
        // when the detail shortlist changes its instance slot.
        const e = pose.matrix.elements
        e[3] = f.beat
        e[7] = f.stroke
        // A body following an arc of radius r bends by length / (2r) at its ends.
        e[11] = T.MathUtils.clamp((0.5 * length * f.turn) / Math.max(f.speed, 0.06), -0.3, 0.3)
        const mesh = f.detailed ? near : far
        mesh.setMatrixAt(mesh.count++, pose.matrix)
      }
      near.visible = near.count > 0
      far.visible = far.count > 0
      near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true
    }
  }
  return {
    group,
    update,
    get ready() {
      return ready
    },
    prepare(renderer: T.WebGLRenderer, eye: T.Camera) {
      return (pending ??= setup(renderer, eye).catch((e) =>
        console.warn('Fish preparation failed', e),
      ))
    },
    dispose() {
      dead = true
      textures.forEach((t) => t.dispose())
      for (const m of batches) {
        m.dispose()
        m.material.dispose()
        m.geometry.dispose()
      }
    },
  }
}
