import * as THREE from 'three'

// The regular view keeps native vertical scrolling. In free glide the
// camera travels through the wave field and drag controls both axes.
export function lookout(canvas: HTMLCanvasElement, paused: () => boolean) {
  const { clamp, damp } = THREE.MathUtils
  const yaw = { value: 0 },
    bank = { value: 0 },
    flight = { value: 0 }
  const offset = new THREE.Vector2()
  let angle = 0,
    pitch = 0,
    targetPitch = 0,
    rise = 0,
    altitude = 0,
    speed = 0
  let active: number | null = null,
    moved = false,
    flying = false
  let px = 0,
    py = 0,
    start = 0,
    tilt = 0,
    dx = 0,
    dy = 0
  const held = new Set<string>()
  function down(e: PointerEvent) {
    if (paused() || !e.isPrimary || e.button !== 0) return
    px = e.clientX
    py = e.clientY
    start = angle
    tilt = targetPitch
    active = e.pointerId
    moved = false
    canvas.setPointerCapture(active)
  }
  function move(e: PointerEvent) {
    if (paused()) return
    if (active !== e.pointerId) {
      if (e.pointerType === 'mouse' && flying) {
        dx = 0.5 - e.clientX / innerWidth
        dy = 0.5 - e.clientY / innerHeight
      }
      return
    }
    const x = e.clientX - px,
      y = e.clientY - py
    if (Math.abs(x) > 4 || Math.abs(y) > 4) moved = true
    if (!moved) return
    dx = dy = 0
    angle = flying
      ? start + (x * 2.5) / innerWidth
      : clamp(start + (x * 1.65) / innerWidth, -0.9, 0.9)
    targetPitch = clamp(
      tilt - (y * (flying ? 0.91 : 0.39)) / innerHeight,
      -0.235,
      flying ? 0.59 : 0.264,
    )
    canvas.dataset.looking = 'true'
  }
  function release() {
    active = null
    canvas.dataset.looking = 'false'
    dx = dy = 0
  }
  function finish(e: PointerEvent) {
    if (active === e.pointerId) release()
  }
  function leave() {
    dx = dy = 0
  }
  function center() {
    yaw.value = Math.atan2(Math.sin(yaw.value), Math.cos(yaw.value))
    angle = targetPitch = dx = dy = 0
    rise = 0
    held.clear()
  }
  function keys(e: KeyboardEvent) {
    if (
      paused() ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      document.querySelector('dialog[open]')
    )
      return
    if (e.key === 'Home' || e.key === 'Escape') {
      center()
      return
    }
    const name = e.key.toLowerCase()
    if (
      flying &&
      ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', 'q', 'e'].includes(
        name,
      )
    ) {
      held.add(name)
      e.preventDefault()
    } else if (name === 'arrowleft' || name === 'arrowright') {
      angle = clamp(angle + (name === 'arrowleft' ? 0.12 : -0.12), -0.88, 0.88)
      e.preventDefault()
    }
  }
  const up = (e: KeyboardEvent) => held.delete(e.key.toLowerCase())
  function blur() {
    held.clear()
    release()
  }
  function click(e: MouseEvent) {
    if (moved) {
      e.stopImmediatePropagation()
      moved = false
    }
  }
  function wheel(e: WheelEvent) {
    if (!flying || e.ctrlKey) return
    e.preventDefault()
    rise = clamp(rise - e.deltaY * (e.deltaMode === 1 ? 0.054 : 0.003), -0.45, 2.35)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', finish)
  canvas.addEventListener('pointercancel', finish)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('click', click, true)
  window.addEventListener('keydown', keys)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', blur)
  window.addEventListener('wheel', wheel, { passive: false })
  const pressed = (...names: string[]) => Number(names.some((n) => held.has(n)))
  return {
    yaw,
    bank,
    flight,
    offset,
    center,
    glide(value: boolean) {
      flying = value
      center()
      release()
    },
    lift(delta: number) {
      rise = clamp(rise + delta, -0.45, 2.35)
    },
    get pitch() {
      return pitch
    },
    get altitude() {
      return altitude
    },
    update(dt: number) {
      const steering = pressed('arrowleft', 'a') - pressed('arrowright', 'd')
      const lift = pressed('arrowup', 'w') - pressed('arrowdown', 's')
      if (flying) angle += dt * steering * 0.91
      targetPitch = clamp(targetPitch + dt * lift * 0.48, -0.235, 0.59)
      rise = clamp(rise + dt * (pressed('e') - pressed('q')) * 1.27, -0.45, 2.35)
      const target = angle + dx * 0.58
      bank.value = damp(bank.value, clamp((target - yaw.value) * 0.16, -0.051, 0.051), 3.5, dt)
      yaw.value = damp(yaw.value, target, active === null ? 3.35 : 7.2, dt)
      pitch = damp(pitch, targetPitch - dy * 0.35, 4.3, dt)
      flight.value = damp(flight.value, flying ? 1 : 0, 1.7, dt)
      altitude = damp(altitude, rise, 2.4, dt)
      speed = damp(speed, flying ? 2.4 + Math.max(0, rise) ** 2 * 5.5 : 0, 1.1, dt)
      offset.x -= Math.sin(yaw.value) * speed * dt
      offset.y += Math.cos(yaw.value) * speed * dt
    },
    dispose() {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', finish)
      canvas.removeEventListener('pointercancel', finish)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('click', click, true)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      window.removeEventListener('wheel', wheel)
    },
  }
}
