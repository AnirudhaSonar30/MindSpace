import { compile, phoneMaps } from '../ocean/gentle'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { decoder } from '../ocean/unpack'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { skin, rigVertex, type Light } from './skin'
export function loader() {
  return new GLTFLoader().setMeshoptDecoder(decoder)
}
export const asset = (name: string) => import.meta.env.BASE_URL + 'life/' + name + '.glb'
export function rig(
  name: string,
  light: Light | undefined,
  owners: T.Group[],
  scales: number[],
  centre: T.Vector3,
) {
  const presence = { value: 0 }
  let disposed = false,
    promise: Promise<void> | undefined
  const mixers: T.AnimationMixer[] = [],
    roots: T.Object3D[] = []
  const resources = new Set<{ dispose(): void }>()
  async function load(renderer: T.WebGLRenderer, camera: T.Camera) {
    if (!light) return
    const file = await loader().loadAsync(asset(name))
    await phoneMaps(file.scene, 512)
    const clip = file.animations[0]
    const staging = new T.Scene()
    file.scene.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const old = o.material as T.MeshStandardMaterial
      for (const t of Object.values(old)) if (t instanceof T.Texture) resources.add(t)
      resources.add(old)
      resources.add(o.geometry)
      if (/outer/i.test(old.name) || /Eyeball.*_1$/.test(o.name)) {
        o.visible = false
        return
      }
      o.frustumCulled = false
      o.material = skin(light, old, name, rigVertex)
      o.material.uniforms.presence = presence
      resources.add(o.material)
    })
    for (let i = 0; i < owners.length; i++) {
      const model = i ? clone(file.scene) : file.scene
      model.traverse((o) => {
        if (o instanceof T.SkinnedMesh) resources.add(o.skeleton)
        if (
          i &&
          name === 'whale' &&
          o instanceof T.Mesh &&
          o.material instanceof T.ShaderMaterial
        ) {
          const calf = o.material.clone()
          calf.uniforms = o.material.uniforms
          calf.defines.CALF = 1
          resources.add(calf)
          o.material = calf
        }
      })
      const mixer = new T.AnimationMixer(model)
      mixer.clipAction(clip).play()
      mixers.push(mixer)
      roots.push(model)
      const pivot = new T.Group()
      pivot.scale.setScalar(scales[i])
      pivot.position.copy(centre).multiplyScalar(-scales[i])
      pivot.add(model)
      staging.add(pivot)
    }
    if (!disposed) await compile(renderer, staging, camera)
    if (disposed) {
      dispose()
      return
    }
    owners.forEach((o) => o.add(staging.children[0]))
  }
  function dispose() {
    disposed = true
    resources.forEach((r) => r.dispose())
    resources.clear()
    mixers.forEach((m) => m.stopAllAction())
  }
  return {
    presence,
    roots,
    mixers,
    prepare(renderer: T.WebGLRenderer, camera: T.Camera) {
      return (promise ??= load(renderer, camera).catch((e) => {
        dispose()
        console.warn('Unable to prepare ' + name, e)
      }))
    },
    dispose,
  }
}
