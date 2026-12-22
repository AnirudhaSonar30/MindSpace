import * as THREE from 'three'

// Trace the pointer ray against the same moving water as surface.vert.
// Store impacts in ocean coordinates so camera motion cannot drag the rings.
export function disturbance(
  observer: THREE.Vector3,
  horizon: THREE.Vector2,
  bank: { value: number },
  time: { value: number },
  height: (x: number, z: number) => number,
) {
  const impulses = Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, -20, 0))
  let cursor = 0,
    last = -10
  const strength = { value: 0 }
  function emit(x: number, z: number, amplitude: number) {
    impulses[cursor].set(x, z, time.value, amplitude)
    last = time.value
    cursor = (cursor + 1) % impulses.length
  }
  // Keep surface.vert's impulse displacement in the floating bodies' samples.
  function waterHeight(x: number, z: number) {
    let y = height(x, z)
    if (time.value - last >= 5) return y
    for (const hit of impulses) {
      const age = time.value - hit.z
      if (age >= 5) continue
      const distance = Math.hypot(x - hit.x, z - hit.y)
      if (distance > 6) continue
      const f = distance - age * 0.96
      const envelope =
        hit.w * Math.exp(-age * 0.75 - 11 * f * f) * THREE.MathUtils.smoothstep(age, 0, 0.125)
      y += envelope * 0.026 * Math.sin(f * 24 + age * 3.1)
    }
    return y
  }
  function hit(u: number, v: number, aspect: number, tap: boolean) {
    const x = (u - 0.5) * aspect
    const fall = horizon.y + bank.value * x - v
    if (fall <= 0.023 || (!tap && time.value - last < 0.053)) return false
    const c = Math.cos(horizon.x),
      s = Math.sin(horizon.x)
    const dx = x * c - s,
      dz = x * s + c
    const gap = (d: number) =>
      observer.z - fall * d - height(observer.x + dx * d, observer.y + dz * d)
    let lo = Math.max(0.16, (observer.z - 1.75) / fall)
    const limit = Math.min(72, (observer.z + 1.75) / fall)
    if (lo >= limit) return false
    const step = (limit - lo) / 40
    let hi = lo
    do {
      lo = hi
      hi += step
      if (hi > limit + step) return false
    } while (gap(hi) > 0)
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2
      if (gap(mid) > 0) lo = mid
      else hi = mid
    }
    const xx = observer.x + dx * hi,
      zz = observer.y + dz * hi
    const previous = impulses[(cursor + impulses.length - 1) % impulses.length]
    if (!tap && Math.hypot(previous.x - xx, previous.y - zz) < 0.082) return false
    emit(xx, zz, (tap ? 1 : 0.31) * Math.min(1, 15 / hi))
    return true
  }
  return {
    impulses,
    strength,
    hit,
    waterHeight,
    emit,
    update() {
      strength.value = time.value - last < 5 ? 1 : 0
    },
  }
}
