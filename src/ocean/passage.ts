// Critically damped motion with a bounded approach speed. A new destination
// changes the acceleration without resetting the current camera velocity.
export function passage() {
  let velocity = 0
  return {
    reset() {
      velocity = 0
    },
    advance(value: number, target: number, seconds: number) {
      // Substeps keep the braking distance stable when frames are dropped.
      const count = Math.ceil(seconds * 120)
      if (!count) return value
      const dt = seconds / count
      for (let i = 0; i < count; i++) {
        const slow = Math.exp(-(((value - 0.54) / 0.23) ** 2))
        const limit = 0.292 - 0.124 * slow
        const error = target - value
        const desired = Math.max(-limit, Math.min(limit, error * 4.5))
        velocity += (desired - velocity) * (1 - Math.exp(-17 * dt))
        value = Math.max(0, Math.min(1, value + dt * velocity))
      }
      if (Math.abs(target - value) < 0.0001 && Math.abs(velocity) < 0.001) {
        velocity = 0
        return target
      }
      return value
    },
  }
}
