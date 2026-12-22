import * as THREE from 'three'

// Generate nested coast profiles once, sampled by azimuth for both the camera
// and the specular rays. The main channel is open toward the setting sun.
export function headlands() {
  const width = 4096,
    pixels = new Uint8Array(width * 4)
  function value(i: number) {
    const v = Math.sin(127.64 * i + 311.7) * 37267.17
    return v - Math.floor(v)
  }
  function noise(x: number) {
    const i = Math.floor(x),
      u = x - i
    return THREE.MathUtils.lerp(value(i), value(i + 1), u * u * (3 - 2 * u))
  }
  for (let i = 0; i < width; i++) {
    const angle = 2 * Math.PI * (i / width - 0.5)
    for (let k = 0; k < 3; k++) {
      let terrain = 0
      for (let j = 0; j <= 9; j++)
        terrain += Math.pow(0.58, j) * (noise((angle + 19 * k) * 10 * 2 ** j) - 0.39)
      const gap = Math.max(
        0,
        Math.abs(angle - 0.026) + 0.064 * Math.sin(13 * angle) - 0.19 - k * 0.22,
      )
      const taper = 1 - THREE.MathUtils.smoothstep(Math.abs(angle), 1.67, 2.83)
      const h = Math.min(0.19, gap * (0.18 + 0.045 * k)) * (0.68 + terrain) * taper
      pixels[4 * i + k] = Math.round(255 * Math.tanh(Math.max(0, h) / 0.34))
    }
    pixels[4 * i + 3] = 255
  }
  const map = new THREE.DataTexture(pixels, width, 1)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}
