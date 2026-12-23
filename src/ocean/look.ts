import * as THREE from 'three'

// The closest the lens draws in, and the glide's resting and fastest pace (m/s).
// The highest a glider climbs, as the eased `rise` (about 250 m above the sea).
const HIGHEST = 3.3,
  NEAREST = 2.6,
  CRUISE = 8,
  FASTEST = 30
// A vertical field of view, drawn in by a zoom factor.
export const narrow = (fov: number, zoom: number) =>
  (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) / zoom)

// The regular view keeps native vertical scrolling. In free glide the
// camera travels through the wave field and drag controls both axes.
// Everywhere, a pinch draws the lens in.
export function lookout(canvas: HTMLCanvasElement, paused: () => boolean) {
  const { clamp, damp } = THREE.MathUtils
  const yaw = { value: 0 },
    bank = { value: 0 },
    flight = { value: 0 }
  const offset = new THREE.Vector2()
  let ceiling = HIGHEST
  let angle = 0,
    pitch = 0,
    targetPitch = 0,
    rise = 0,
    altitude = 0,
    speed = 0,
    cruise = CRUISE,
    zoom = 1,
    zoomTo = 1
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
  // Two fingers on the sea draw the lens in or out instead of turning the view.
  const fingers = new Map<number, { x: number; y: number }>()
  let pinch = 0,
    pinchAt = 1,
    gesture = false,
    gestureAt = 1
  const spread = () => {
    const [a, b] = fingers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const draw = (value: number) => {
    zoomTo = clamp(value, 1, NEAREST)
  }
  function down(e: PointerEvent) {
    if (paused()) return
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2) {
        release()
        pinch = Math.max(spread(), 1)
        pinchAt = zoomTo
        canvas.setPointerCapture(e.pointerId)
        return
      }
    }
    if (!e.isPrimary || e.button !== 0) return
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
    const finger = fingers.get(e.pointerId)
    if (finger) {
      finger.x = e.clientX
      finger.y = e.clientY
      if (pinch > 0 && fingers.size >= 2) {
        draw((pinchAt * spread()) / pinch)
        return
      }
    }
    if (active !== e.pointerId) {
      if (e.pointerType === 'mouse' && flying) {
        dx = (0.5 - e.clientX / innerWidth) / zoom
        dy = (0.5 - e.clientY / innerHeight) / zoom
      }
      return
    }
    if (Math.abs(e.clientX - px) > 4 || Math.abs(e.clientY - py) > 4) moved = true
    if (!moved) return
    // Drawn in, the same drag turns the view less.
    const x = (e.clientX - px) / zoom,
      y = (e.clientY - py) / zoom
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
    fingers.delete(e.pointerId)
    if (fingers.size < 2) pinch = 0
    if (active === e.pointerId) release()
  }
  function leave() {
    dx = dy = 0
  }
  function center() {
    yaw.value = Math.atan2(Math.sin(yaw.value), Math.cos(yaw.value))
    angle = targetPitch = dx = dy = 0
    rise = 0
    zoomTo = 1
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
      [
        'arrowleft',
        'arrowright',
        'arrowup',
        'arrowdown',
        'w',
        'a',
        's',
        'd',
        'q',
        'e',
        'r',
        'f',
      ].includes(name)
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
    // A trackpad pinch arrives as a wheel with ctrl held. Over the sea it draws
    // the lens in; over text it is left to the browser, which enlarges the page.
    if (e.ctrlKey) {
      if (paused() || gesture || e.target !== canvas) return
      e.preventDefault()
      draw(zoomTo * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.01)))
      return
    }
    if (!flying || paused()) return
    e.preventDefault()
    // In free glide, scrolling on carries the eye faster; scrolling back slows it.
    cruise = clamp(cruise + e.deltaY * (e.deltaMode === 1 ? 0.4 : 0.014), 0, FASTEST)
  }
  // Safari reports a trackpad pinch as a gesture with its own scale.
  type Gesture = Event & { scale: number }
  function gestureStart(e: Event) {
    e.preventDefault()
    gesture = true
    gestureAt = zoomTo
  }
  function gestureChange(e: Event) {
    e.preventDefault()
    if (!paused() && fingers.size < 2) draw(gestureAt * (e as Gesture).scale)
  }
  function gestureEnd(e: Event) {
    e.preventDefault()
    gesture = false
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', finish)
  canvas.addEventListener('pointercancel', finish)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('click', click, true)
  canvas.addEventListener('gesturestart', gestureStart)
  canvas.addEventListener('gesturechange', gestureChange)
  canvas.addEventListener('gestureend', gestureEnd)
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
      cruise = CRUISE
      center()
      release()
    },
    get speed() { return speed },
    mountains(loaded: boolean) {
      ceiling = loaded ? Math.log(1900 / 2.1) / 1.45 : HIGHEST
    },
    returnToSea(x: number, z: number) {
      offset.set(x, -z)
      altitude = rise = speed = flight.value = 0
    },
    lift(delta: number) {
      rise = clamp(rise + delta, -0.45, ceiling)
    },
    // Studio only: already gliding, at this height, with nothing left to ease.
    hover(value: number) {
      flying = true
      flight.value = 1
      rise = altitude = value
    },
    get pitch() {
      return pitch
    },
    get altitude() {
      return altitude
    },
    // How far the lens is drawn in: 1 is the plain view.
    get zoom() {
      return zoom
    },
    update(dt: number) {
      const steering = pressed('arrowleft', 'a') - pressed('arrowright', 'd')
      const onward = pressed('arrowup', 'w') - pressed('arrowdown', 's')
      const look = pressed('r') - pressed('f')
      if (flying) {
        angle += (dt * steering * 0.91) / zoom
        cruise = clamp(cruise + dt * onward * 8, 0, FASTEST)
      }
      targetPitch = clamp(targetPitch + (dt * look * 0.48) / zoom, -0.235, 0.59)
      rise = clamp(rise + dt * (pressed('e') - pressed('q')) * 1.27, -0.45, ceiling)
      const target = angle + dx * 0.58
      bank.value = damp(bank.value, clamp((target - yaw.value) * 0.16, -0.051, 0.051), 3.5, dt)
      yaw.value = damp(yaw.value, target, active === null ? 3.35 : 7.2, dt)
      pitch = damp(pitch, targetPitch - dy * 0.35, 4.3, dt)
      flight.value = damp(flight.value, flying ? 1 : 0, 1.7, dt)
      altitude = damp(altitude, rise, 2.4, dt)
      // The lens eases in and out evenly at every strength.
      zoom = Math.exp(damp(Math.log(zoom), Math.log(zoomTo), 5, dt))
      speed = damp(speed, flying ? cruise + Math.min(30, Math.max(0, rise) ** 2 * 5.5) : 0, 1.1, dt)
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
      canvas.removeEventListener('gesturestart', gestureStart)
      canvas.removeEventListener('gesturechange', gestureChange)
      canvas.removeEventListener('gestureend', gestureEnd)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      window.removeEventListener('wheel', wheel)
    },
  }
}
