import * as THREE from 'three'

// Integer wave vectors make the tile seamless. Store analytic slopes beside
// height to avoid differentiating the horizon in screen space.
export function swell(time: { value: number }) {
  const target = new THREE.WebGLRenderTarget(384, 384, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  })
  const scene = new THREE.Scene(),
    camera = new THREE.Camera()
  const geometry = new THREE.PlaneGeometry(2, 2)
  // Each mode has a fixed direction, wavelength and amplitude. Update
  // only its phase per frame instead of evaluating dispersion per texel.
  const modes = Array.from({ length: 26 }, (_, j) => {
    const angle = 1.51 + 0.93 * Math.sin(j * 7.71 + 3) + 0.24 * Math.cos(j * 3)
    const scale = 2.2 * Math.exp(0.143 * j)
    const x = Math.round(scale * Math.cos(angle)),
      y = Math.round(scale * Math.sin(angle))
    const w = Math.hypot(x, y)
    return {
      vector: new THREE.Vector4(x, y, 0.18 / Math.pow(w, 1.16), 0),
      rate: Math.sqrt(9.81 * w * 0.3927) * 0.69,
    }
  })
  const material = new THREE.ShaderMaterial({
    uniforms: { modes: { value: modes.map((m) => m.vector) } },
    vertexShader: 'varying vec2 grid; void main(){grid=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    varying vec2 grid;
    uniform vec4 modes[26];
    void main(){
      vec3 field=vec3(0.);
      for(int i=0;i<26;i++){
        vec4 mode=modes[i];
        float phase=6.283185*dot(mode.xy,grid)+mode.w;
        float s=sin(phase),c=cos(phase);
        field+=mode.z*vec3(s-.135*(1.-2.*s*s),mode.xy*.3927*c*(1.+.54*s));
      }
      gl_FragColor=vec4(.5+field*vec3(1.15,1.55,1.55),1.);
    }`,
  })
  scene.add(new THREE.Mesh(geometry, material))
  return {
    texture: target.texture,
    height(x: number, z: number) {
      let value = 0
      for (const { vector: k } of modes) {
        const phase = ((x * k.x + z * k.y) * Math.PI) / 8 + k.w
        value += k.z * (Math.sin(phase) - 0.135 * Math.cos(2 * phase))
      }
      const t = time.value
      const broad = (a: number) => Math.sin(a) - 0.11 * Math.cos(2 * a)
      return (
        1.38 * value +
        0.29 * broad(0.184 * x + 0.29 * z + 1.17 * t) +
        0.185 * broad(-0.306 * x + 0.48 * z + 1.58 * t) +
        0.105 * broad(0.432 * x + 0.146 * z + 1.41 * t)
      )
    },
    draw(renderer: THREE.WebGLRenderer) {
      for (let j = 0; j < modes.length; j++) {
        const mode = modes[j]
        mode.vector.w = (time.value * mode.rate + j * 4.197) % (2 * Math.PI)
      }
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
    },
    dispose() {
      material.dispose()
      geometry.dispose()
      target.dispose()
    },
  }
}
