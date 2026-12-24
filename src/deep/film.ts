import { deepLook } from './looks'
import './film.css'

// The film sits above the canvas and below every control.
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const FADE = 3
// Vite expands just the keys. Missing phone clips never cause a request.
const compactFiles = Object.keys(import.meta.glob('/public/deep/*-540.mp4'))

export function film(canvas: HTMLCanvasElement) {
  const look = deepLook(new URLSearchParams(location.search).get('deep'))
  const visitors = look.showVisitors ? look.visitors ?? [] : []
  const base = import.meta.env.BASE_URL + 'deep/'
  const root = document.createElement('div')
  root.className = 'deep-film'
  root.dataset.look = look.id
  root.dataset.blend = look.blend ?? 'screen'
  if (!look.loop) root.dataset.loop = 'none'
  const first = look.firstVisit ?? 14, [gapMin, gapMax] = look.gap ?? [24, 44]
  root.style.setProperty('--grade', look.grade)
  root.style.setProperty('--tint', look.tint)
  const picture = document.createElement('div')
  picture.className = 'deep-picture'
  root.append(picture)
  root.setAttribute('aria-hidden', 'true')
  canvas.insertAdjacentElement('afterend', root)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const data = matchMedia('(prefers-reduced-data: reduce)')
  const connection = (navigator as Navigator & { connection?: EventTarget & { saveData: boolean } }).connection
  const small = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 560
  const poster = document.createElement('img')
  poster.alt = ''
  picture.append(poster)
  const events = new AbortController()
  const options = { signal: events.signal }
  let time = 0, depth = 0, paused = false, release = 0, next = 0, which = 0
  let shown = false, photo = false, opacity = 0

  // Bound both dimensions: cover scales by the larger of the two ratios.
  function fit(node: HTMLElement, w: number, h: number) {
    if (small) return
    node.style.maxWidth = 1.25 * w + 'px'
    node.style.maxHeight = 1.25 * h + 'px'
    node.classList.toggle('soft-edge', innerWidth * 1.04 > 1.25 * w || innerHeight * 1.04 > 1.25 * h)
  }
  function clip(kind: string) {
    const v = document.createElement('video')
    v.muted = v.defaultMuted = v.playsInline = v.disablePictureInPicture = true
    v.preload = 'auto'
    v.className = kind
    picture.append(v)
    let name = '', compact = false, ready = false, blocked = false, pending = false, generation = 0
    let watchdog = 0
    function stop() {
      if (!v.paused || pending) {
        generation++
        pending = false
        v.pause()
      }
    }
    function clear() {
      if (!name) return
      clearTimeout(watchdog)
      stop()
      generation++
      name = ''
      ready = blocked = false
      v.removeAttribute('src')
      v.load()
    }
    function rate() {
      // Media selection can reset the rate. Leave unsupported players at 1x.
      try {
        v.defaultPlaybackRate = look.playbackRate
        v.playbackRate = look.playbackRate
      } catch { /* Older players keep their native rate. */ }
    }
    function load(file: string, phone = small && compactFiles.includes('/public/deep/' + file.replace(/\.mp4$/, '-540.mp4'))) {
      clear()
      name = file
      compact = phone
      watch()
      v.src = base + (phone ? file.replace(/\.mp4$/, '-540.mp4') : file)
      rate()
    }
    function play() {
      if (!ready || pending || blocked || !v.paused || v.ended) return
      const token = ++generation
      pending = true
      v.play().catch(() => {
        if (token === generation) blocked = true
      }).finally(() => {
        if (token === generation) pending = false
      })
    }
    v.addEventListener('loadedmetadata', () => {
      fit(v, v.videoWidth, v.videoHeight)
      rate()
    }, options)
    v.addEventListener('playing', rate, options)
    v.addEventListener('canplay', () => {
      if (!name || v.readyState < 3) return
      clearTimeout(watchdog)
      ready = true
      sync()
    }, options)
    function waiting() {
      // A stalled download can still have plenty of buffered frames.
      if (!name || v.readyState >= 3) return
      ready = false
      watch()
      sync()
    }
    v.addEventListener('waiting', waiting, options)
    v.addEventListener('stalled', waiting, options)
    function watch() {
      clearTimeout(watchdog)
      watchdog = window.setTimeout(() => {
        if (document.hidden) watch()
        else failed()
      }, 15000)
    }
    function failed() {
      if (!name) return
      if (depth <= .82) clear()
      else if (compact) load(name, false)
      else {
        clear()
        if (kind === 'snow') photo = true
        else next = time + 30
      }
      sync()
    }
    v.addEventListener('error', () => { if (v.error) failed() }, options)
    return {
      v, load, clear, stop, play,
      retry() { blocked = false },
      get loaded() { return !!name },
      get ready() { return ready && v.readyState >= 2 },
    }
  }
  const snow = clip('snow'), visit = clip('visit')
  snow.v.loop = true
  function resize() {
    for (const { v } of [snow, visit]) {
      const h = v.videoHeight || look.nativeHeight
      fit(v, v.videoWidth || h * 16 / 9, h)
    }
    fit(poster, poster.naturalWidth || look.nativeHeight * 16 / 9, poster.naturalHeight || look.nativeHeight)
  }
  resize()
  window.addEventListener('resize', resize, options)
  poster.addEventListener('load', resize, options)
  function unload() {
    release = 0
    snow.clear()
    visit.clear()
    photo = false
  }
  function sync() {
    const still = motion.matches || data.matches || !!connection?.saveData || photo
    const show = smooth(depth, .88, .97)
    if (depth <= .82) {
      if (!release && (snow.loaded || visit.loaded || photo)) release = window.setTimeout(unload, 30000)
    } else {
      if (release) { clearTimeout(release); release = 0 }
      if (still) {
        if (!poster.src && look.poster) poster.src = base + look.poster
        snow.clear()
        visit.clear()
      } else if (look.loop && !snow.loaded && !document.hidden) snow.load(look.loop)
    }
    const visible = show > 0 && (still ? poster.naturalWidth > 0 : !look.loop || snow.ready)
    if (shown !== visible) {
      shown = visible
      root.style.visibility = visible ? 'visible' : 'hidden'
      root.classList.toggle('decoded', visible)
    }
    if (opacity !== (visible ? show : 0)) {
      opacity = visible ? show : 0
      root.style.opacity = String(opacity)
      picture.style.opacity = String(.55 + .38 * opacity)
      root.style.setProperty('--mix', (opacity * 80).toFixed(1) + '%')
    }
    if (poster.hidden === still) poster.hidden = !still
    if (snow.v.hidden !== still) snow.v.hidden = visit.v.hidden = still
    if (!show) next = time + first
    if (!show || still) visit.clear()
    if (!visit.ready && visit.v.style.opacity !== '0') visit.v.style.opacity = '0'
    if (!visible || still || paused || document.hidden) {
      snow.stop()
      visit.stop()
      return
    }
    if (look.loop) {
      snow.play()
      if (snow.v.paused) { visit.stop(); return }
    }
    root.style.setProperty('--sway', (Math.sin(time * .05) * 1.2).toFixed(3) + '%')
    root.style.setProperty('--sink', (Math.sin(time * .031) * 1.4).toFixed(3) + '%')
    if (visitors.length && !visit.loaded && show > .98 && time >= next) visit.load(visitors[which++ % visitors.length])
    if (!visit.loaded) return
    const { duration, currentTime: t, ended } = visit.v
    if (ended || t >= duration - .05) {
      visit.clear()
      visit.v.style.opacity = '0'
      next = time + gapMin + (gapMax - gapMin) * Math.random()
      return
    }
    visit.play()
    const level = visit.ready && Number.isFinite(duration) ? smooth(t, 0, FADE) * (1 - smooth(t, duration - FADE, duration)) : 0
    visit.v.style.opacity = level.toFixed(3)
  }
  function retry() {
    snow.retry()
    visit.retry()
    sync()
  }
  for (const event of ['pointerup', 'keydown', 'click']) document.addEventListener(event, retry, { ...options, capture: true })
  document.addEventListener('visibilitychange', sync, options)
  poster.addEventListener('load', sync, options)
  for (const pref of [motion, data, connection]) pref?.addEventListener('change', sync, options)
  // Apply the same exposure, film curve and sRGB transfer as surface/grade.ts
  // to the open-water colour straight ahead, without reading back the GPU.
  let previous = ''
  function water(x: number, y: number, z: number, night: number) {
    if (depth <= .82) return
    const scale = .72 * (1 + .9 * night)
    const curve = (v: number) => v * (2.51 * v + .03) / (v * (2.43 * v + .59) + .14)
    const l = Math.max(.0001, (.2126 * x + .7152 * y + .0722 * z) * scale)
    const channel = (v: number) => {
      const c = .62 * curve(v * scale) + .38 * v * scale * curve(l) / l
      return Math.round(255 * (c < .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055))
    }
    const rgb = 'rgb(' + channel(x) + ' ' + channel(y) + ' ' + channel(z) + ')'
    if (previous !== rgb) root.style.setProperty('--water', previous = rgb)
  }
  return {
    water,
    update(d: number, seconds: number, stop: boolean) {
      if (!depth && !d) return
      if (depth <= .82 && d > .82) next = seconds + first
      depth = d
      time = seconds
      paused = stop
      sync()
    },
    dispose() {
      events.abort()
      clearTimeout(release)
      unload()
      root.remove()
    },
  }
}
