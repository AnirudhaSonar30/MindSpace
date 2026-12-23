import { compile } from '../ocean/gentle'
import * as THREE from 'three'
import { SEA } from './light'

// The reef does not move, so its shadows are drawn only when the place being
// shaded changes: the view from the sun, and the view from straight above,
// which tells how sheltered each place is. Only depth is kept from either view.
// Stands in for the shadows while they are drawn: a picture cannot be read while it is being drawn into.
const none = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
none.needsUpdate = true

export function shadows(uniforms: Record<string, THREE.IUniform>, modest: boolean) {
  const sun = new THREE.OrthographicCamera(), top = new THREE.OrthographicCamera()
  const target = (size: number) => {
    const t = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
    return t
  }
  const a = target(modest ? 1024 : 2048), b = target(modest ? 512 : 1024)
  const heights = new THREE.WebGLRenderTarget(b.width, b.width, { format: modest ? THREE.RedFormat : THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const box = new THREE.Box3(new THREE.Vector3(-8, -8, -15), new THREE.Vector3(8, SEA, 3))
  // The height the view from above was taken at, how deep it reached, and what an empty place reads as.
  const span = { value: new THREE.Vector3() }
  const copy = new THREE.ShaderMaterial({
    uniforms: { from: { value: b.depthTexture }, span }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
    // Row order follows z, so a place is found with x and z alone.
    fragmentShader: 'uniform sampler2D from;uniform vec3 span;varying vec2 st;void main(){float d=texture2D(from,vec2(st.x,1.-st.y)).r;gl_FragColor=vec4(d>.9999?span.z:span.x-d*span.y);}',
  })
  const scene = new THREE.Scene(), flat = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy)
  quad.frustumCulled = false
  scene.add(quad)
  const corner = new THREE.Vector3(), middle = new THREE.Vector3(), seen = new THREE.Box3()
  const shadeFrom = new THREE.Matrix4(), roofFrom = new THREE.Vector4()
  let drawn = false
  // Points every material at these shadows.
  function apply() {
    if (!drawn) return
    uniforms.shades.value = a.depthTexture
    uniforms.roofs.value = heights.texture
    uniforms.shadeFrom.value.copy(shadeFrom)
    uniforms.roofFrom.value.copy(roofFrom)
    uniforms.shaded.value = 1
  }
  // Draws the shadows of everything in `reef` over the region, from the sun and from above.
  function draw(renderer: THREE.WebGLRenderer, reef: THREE.Object3D[], region: THREE.Box3) {
    box.copy(region)
    box.getCenter(middle)
    sun.up.set(0, 0, -1)
    sun.position.copy(middle).addScaledVector(uniforms.sunIn.value, 20)
    sun.lookAt(middle)
    sun.updateMatrixWorld()
    seen.makeEmpty()
    for (let i = 0; i < 8; i++) seen.expandByPoint(corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(sun.matrixWorldInverse))
    // Held to whole texels, so that shadows stay put when the region moves on.
    const texel = Math.max(seen.max.x - seen.min.x, seen.max.y - seen.min.y) / a.width
    const left = Math.floor(seen.min.x / texel) * texel, bottom = Math.floor(seen.min.y / texel) * texel
    Object.assign(sun, { left, right: left + texel * a.width, bottom, top: bottom + texel * a.width, near: -seen.max.z, far: -seen.min.z })
    sun.updateProjectionMatrix()
    const high = box.max.y + 1, deep = high - box.min.y
    Object.assign(top, { left: box.min.x - middle.x, right: box.max.x - middle.x, top: (box.max.z - box.min.z) / 2, bottom: (box.min.z - box.max.z) / 2, near: 0, far: deep })
    top.up.set(0, 0, -1)
    top.position.set(middle.x, high, middle.z)
    top.lookAt(middle.x, high - 1, middle.z)
    top.updateMatrixWorld()
    top.updateProjectionMatrix()
    span.value.set(high, deep, box.min.y - 1)
    const before = renderer.getRenderTarget(), { shades, roofs, shaded } = uniforms, hold = shades.value, clears = renderer.autoClear
    // While it is being drawn, the reef must not read its own shadow.
    shaded.value = 0
    shades.value = roofs.value = none
    renderer.autoClear = false
    for (const [t, c] of [[a, sun], [b, top]] as const) {
      renderer.setRenderTarget(t)
      renderer.clear()
      for (const part of reef) renderer.render(part, c)
    }
    renderer.autoClear = clears
    renderer.setRenderTarget(heights)
    renderer.render(scene, flat)
    renderer.setRenderTarget(before)
    if (hold !== none && hold instanceof THREE.DataTexture) hold.dispose()
    shadeFrom.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
    roofFrom.set(box.min.x, box.min.z, 1 / (box.max.x - box.min.x), 1 / (box.max.z - box.min.z))
    drawn = true
    apply()
  }
  const channel = new THREE.Box3()
  return {
    precompile(renderer: THREE.WebGLRenderer, reef: THREE.Object3D) {
      return Promise.all([compile(renderer, reef, sun), compile(renderer, reef, top), compile(renderer, scene, flat)])
    },
    apply,
    draw,
    // The coral channel, as wide as the reef is drawn, out to the great coral head.
    cast(renderer: THREE.WebGLRenderer, reef: THREE.Object3D[], width: number) {
      channel.min.set(-8 * width, -8, -20)
      channel.max.set(8 * width, SEA, 3)
      draw(renderer, reef, channel)
    },
    dispose() { for (const t of [a, b]) { t.depthTexture?.dispose(); t.dispose() } heights.dispose(); copy.dispose(); quad.geometry.dispose() },
  }
}
