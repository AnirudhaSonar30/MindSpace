import * as THREE from 'three'

// Damped wave equation in the plane of the screen. Run at a fixed time step,
// independent of the display, and upload the two slopes only while the surface is disturbed.
export function wakeField() {
  let w = 0,
    h = 0,
    remaining = 0,
    acc = 0
  let height = new Float32Array(),
    velocity = new Float32Array(),
    damping = new Float32Array()
  const slopes = new THREE.DataTexture()
  slopes.minFilter = slopes.magFilter = THREE.LinearFilter
  const field = { value: slopes }
  const wakeAmount = { value: 0 }
  let lastX = -1,
    lastY = -1
  function resize(aspect: number) {
    const width = Math.round(Math.min(320, 192 * aspect))
    const cols = Math.max(width, 48),
      rows = Math.min(320, Math.max(48, Math.round(cols / aspect)))
    if (w === cols && h === rows) return
    w = cols
    h = rows
    height = new Float32Array(w * h)
    velocity = new Float32Array(w * h)
    damping = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) {
      const x = i % w,
        y = Math.floor(i / w)
      damping[i] = 0.972 - 0.29 * Math.max(0, 1 - Math.min(x, w - 1 - x, y, h - 1 - y) / 9) ** 2
    }
    slopes.dispose()
    slopes.image = { data: new Uint8Array(w * h * 4).fill(128), width: w, height: h }
    slopes.needsUpdate = true
    remaining = wakeAmount.value = acc = 0
    lastX = lastY = -1
  }
  function disturb(u: number, v: number, tap: boolean) {
    const x = u * w,
      y = v * h
    const distance = Math.hypot(x - lastX, y - lastY)
    if (!tap && distance < 0.7) return
    const n = tap || lastX < 0 || distance > 23 ? 1 : Math.ceil(distance / 2)
    for (let k = 1; k <= n; k++) {
      const cx = x + (lastX - x) * (1 - k / n),
        cy = y + (lastY - y) * (1 - k / n)
      for (let j = Math.max(1, Math.floor(cy) - 6); j < Math.min(h - 1, cy + 6); j++)
        for (let i = Math.max(1, Math.floor(cx) - 6); i < Math.min(w - 1, cx + 6); i++) {
          const d = ((i - cx) ** 2 + (j - cy) ** 2) / (tap ? 7 : 3)
          velocity[i + j * w] -= (1 - d) * Math.exp(-d) * (tap ? 1.5 : 0.135)
        }
    }
    lastX = x
    lastY = y
    remaining = 3.8
  }
  function update(dt: number) {
    if (!remaining || !dt) return
    remaining = Math.max(0, remaining - dt)
    wakeAmount.value = Math.min(1, remaining * 2)
    acc += Math.min(dt, 0.1)
    if (acc < 1 / 60) return
    while (acc >= 1 / 60) {
      acc -= 1 / 60
      for (let i = w; i < height.length - w; i++) {
        if (i % w === 0 || i % w === w - 1) continue
        const lap = height[i - 1] + height[i + 1] + height[i - w] + height[i + w] - 4 * height[i]
        velocity[i] = damping[i] * (velocity[i] + 0.37 * lap)
      }
      for (let i = w; i < height.length - w; i++) height[i] = (height[i] + velocity[i]) * 0.991
    }
    const data = slopes.image.data
    for (let i = w; i < height.length - w; i++) {
      if (i % w === 0 || i % w === w - 1) continue
      data[i * 4] = THREE.MathUtils.clamp(
        Math.round(128 + (height[i + 1] - height[i - 1]) * 132),
        0,
        255,
      )
      data[i * 4 + 1] = THREE.MathUtils.clamp(
        Math.round(128 + (height[i + w] - height[i - w]) * 132),
        0,
        255,
      )
    }
    slopes.needsUpdate = true
  }
  return { field, wakeAmount, resize, disturb, update, dispose: () => slopes.dispose() }
}
