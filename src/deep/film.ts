// The blue dark is filmed, not drawn. Past the wall the 3D sea gives way to
// real footage from NOAA Ocean Exploration's deep dives (public domain):
// marine snow falling through dark water, and now and then one of the
// animals that live there drifting through it, a siphonophore colony or a
// lobate comb jelly, before the snow is alone again.
// It sits just above the canvas and below every control, so help and exit
// never depend on it. It loads only when someone dives this deep.
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const VISITORS = ['colony', 'comb']
const FADE = 3

export function film(canvas: HTMLCanvasElement) {
  const base = import.meta.env.BASE_URL + 'deep/'
  const root = document.createElement('div')
  root.className = 'deep-film'
  root.setAttribute('aria-hidden', 'true')
  const clip = (kind: string) => {
    const v = document.createElement('video')
    v.muted = true
    v.playsInline = true
    v.preload = 'none'
    v.disablePictureInPicture = true
    v.setAttribute('muted', '')
    v.setAttribute('playsinline', '')
    v.className = kind
    root.append(v)
    return v
  }
  const snow = clip('snow'), visit = clip('visit')
  snow.loop = true
  canvas.insertAdjacentElement('afterend', root)
  let loaded = false, shown = -1, next = 14, which = 0, on = false
  const play = (v: HTMLVideoElement) => { if (v.paused) v.play().catch(() => {}) }
  return {
    // depth: where the eye is; time: the scene clock in seconds; still: whether
    // motion should stop (reduced motion or a paused scene).
    update(depth: number, time: number, still: boolean) {
      if (!loaded && depth > 0.82) {
        loaded = true
        snow.src = base + 'snow.mp4'
        snow.preload = 'auto'
      }
      const show = smooth(depth, 0.9, 0.97)
      if (show !== shown) {
        shown = show
        root.style.opacity = show.toFixed(3)
        root.style.visibility = show > 0 ? 'visible' : 'hidden'
      }
      if (show <= 0 || still) {
        snow.pause()
        visit.pause()
        if (show <= 0) { on = false; visit.style.opacity = '0'; next = time + 14 }
        return
      }
      play(snow)
      // The film drifts very slowly, as if the eye were sinking with the snow.
      root.style.setProperty('--sway', (Math.sin(time * 0.05) * 1.2).toFixed(3) + '%')
      root.style.setProperty('--sink', (Math.sin(time * 0.031) * 1.4).toFixed(3) + '%')
      if (!on && show > 0.98 && time >= next) {
        on = true
        visit.src = base + VISITORS[which++ % VISITORS.length] + '.mp4'
        visit.currentTime = 0
        play(visit)
      }
      if (on) {
        const d = visit.duration, t = visit.currentTime
        const level = Number.isFinite(d) && d > 0 ? smooth(t, 0, FADE) * (1 - smooth(t, d - FADE, d)) : 0
        visit.style.opacity = level.toFixed(3)
        if (visit.ended || (Number.isFinite(d) && t >= d - 0.05)) {
          on = false
          visit.style.opacity = '0'
          // Long quiet spells of snow between visitors.
          next = time + 24 + 20 * Math.random()
        }
      }
    },
    dispose() {
      snow.pause()
      visit.pause()
      snow.removeAttribute('src')
      visit.removeAttribute('src')
      root.remove()
    },
  }
}
