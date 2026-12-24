import type { Sky } from './sky/clock'
import { tideLoop } from './ocean/song'
import { paperSounds, type PaperCue } from './ocean/harp'
import { PACE } from './ocean/genesis'
// The opening's score, in real seconds.
const FILM_END = 22.3 / PACE

export function tide(onFailure: () => void, onReady: () => void) {
  // On iPhone the ring/silent switch mutes web audio unless the page asks to
  // play as media, like a music app (Safari 16.4+; ignored elsewhere).
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback'
  const ctx = new AudioContext({ sampleRate: 32000 })
  const cancel = new AbortController()
  let stopped = false,
    night = false,
    rain = 0,
    wind = 0,
    darkness = 0,
    quiet = 1,
    depth = 0,
    // 0 on the water, 1 from about 600 m up in free glide.
    up = 0,
    music = 0.62,
    sea = 0.55,
    details = 0.54
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 8193 }, (_, i) => {
    const x = i / 4096 - 1
    return Math.abs(x) <= 0.43
      ? x
      : Math.sign(x) * (0.43 + 0.098 * Math.tanh((Math.abs(x) - 0.43) / 0.098))
  })
  ceiling.oversample = '4x'
  ceiling.connect(analyser).connect(ctx.destination)
  const filter = ctx.createBiquadFilter()
  filter.Q.value = -0.7
  const volume = ctx.createGain()
  filter.connect(volume).connect(ceiling)
  function bus(out: AudioNode = filter) {
    const g = ctx.createGain()
    g.gain.value = 0
    g.connect(out)
    return g
  }
  const master = bus(),
    breeze = bus(master),
    score = bus(master),
    near = bus(master),
    far = bus(master),
    drops = bus(master),
    fx = bus(master)
  const low = ctx.createBiquadFilter()
  low.frequency.value = 210
  low.Q.value = -2
  low.connect(master)
  const deep = bus(low)
  function fade(g: GainNode, v: number, t = 0.5) {
    g.gain.setTargetAtTime(v, ctx.currentTime, t)
  }
  function mix() {
    const d = Math.min(1, Math.max(0, (depth - 0.26) / 0.39))
    filter.frequency.setTargetAtTime(15000 * Math.pow(0.045, d), ctx.currentTime, 0.26)
    fade(score, music * 0.76 * (1 - 0.77 * d))
    // Climbing, the lapping at your feet goes first, then the open sea softens
    // and the wind of open air takes over.
    const lapping = 1 - Math.min(1, up * 4)
    fade(near, sea * 0.34 * (1 - 0.93 * d) * (1 - 0.23 * darkness) * lapping, 1.2)
    fade(far, sea * 1.72 * (1 - 0.7 * d) * (1 - 0.6 * up), 1.2)
    fade(deep, sea * 3 * d)
    fade(drops, rain * sea * 2.7 * (1 - d), 1.5)
    fade(breeze, Math.max(wind * 0.055, 0.11 * up) * sea * (1 - d), 2)
    fade(fx, details)
    fade(volume, quiet, 2)
  }
  function stemLevels() {
    if (forming) {
      fade(stems[0], Math.sqrt(music), 0.08)
      fade(stems[1], Math.sqrt(sea), 0.08)
      fade(stems[2], Math.sqrt(details), 0.08)
    }
  }
  const opening = bus(ceiling)
  const stems = [bus(opening), bus(opening), bus(opening)]
  const handover = 18.6 / PACE
  let buffers: AudioBuffer[] = []
  let playing: { source: AudioBufferSourceNode; gain: GainNode }[] = []
  let picture: number | undefined
  let wait = 0,
    heldTime = 0,
    entered = 0
  let worker: Worker | undefined,
    forming = false,
    finished = false,
    origin = 0,
    clock = 0
  function ordinary() {
    if (!ready || forming || stopped) return
    fade(master, 1, finished ? 0.32 : 1.2)
    void change()
  }
  // Replace all three stems on one audio quantum, fading both sides of a seek.
  function align(offset: number, bed: number) {
    const now = ctx.currentTime
    origin = now - offset
    entered = now
    wait = bed
    for (const { source, gain } of playing) {
      fade(gain, 0, 0.09)
      source.stop(now + 0.65)
    }
    const first = bed === 3.9 ? 3 : bed === 6.9 ? 5 : 0
    playing = buffers.slice(first, first + (bed ? 2 : 3)).map((buffer, k) => {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = !!bed
      const gain = bus(stems[bed ? (bed === 3.9 ? 2 : 0) : k])
      source.connect(gain)
      fade(gain, bed ? 0.7 : 1, 0.09)
      source.start(now, bed ? heldTime % buffer.duration : offset)
      return { source, gain }
    })
  }
  function follow(seconds: number, held = 0) {
    if (!forming || stopped || !Number.isFinite(seconds)) return
    if (seconds < 0 || seconds >= FILM_END) return calm()
    const bed =
      (seconds === 3.9 || seconds === 6.9) && (picture === seconds || (seconds === 6.9 && held > 0))
        ? seconds
        : 0
    picture = seconds
    heldTime = held
    if (!buffers.length) return
    if (wait !== bed || (!bed && Math.abs(ctx.currentTime - origin - seconds) > 0.24))
      align(seconds, bed)
    if (bed) {
      const t = bed === 6.9 && held > 0 ? held : ctx.currentTime - entered
      const angle = Math.PI / 4 + 0.65 * Math.sin(0.89 * t + 0.23 * Math.sin(0.31 * t))
      fade(playing[0].gain, Math.cos(angle), 0.15)
      fade(playing[1].gain, Math.sin(angle), 0.15)
    }
  }

  function tick() {
    if (!forming || stopped) return
    const sound = ctx.currentTime - origin
    const t = picture ?? sound
    if (t >= handover && ready && active === undefined && !loading) void change()
    if (t >= FILM_END) calm()
    else clock = window.setTimeout(tick, 45)
  }
  function clearFormation(duration: number) {
    clearTimeout(clock)
    worker?.terminate()
    worker = undefined
    fade(opening, 0, duration / 5)
    for (const { source } of playing) source.stop(ctx.currentTime + duration)
    playing = []
    buffers = []
  }
  function calm() {
    if (stopped || finished) return
    forming = false
    finished = true
    clearFormation(1.45)
    ordinary()
  }
  function form(seconds: number, held = 0) {
    if (stopped || finished) return
    if (forming) return follow(seconds, held)
    if (!Number.isFinite(seconds) || seconds >= FILM_END) {
      calm()
      return
    }
    forming = true
    origin = ctx.currentTime - Math.max(0, seconds)
    heldTime = held
    fade(opening, 1, 0.09)
    worker = new Worker(new URL('./sound/worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = () => calm()
    worker.onmessage = ({ data }: { data: Float32Array[][] }) => {
      worker?.terminate()
      worker = undefined
      if (!forming || stopped) return
      buffers = data.map((pair) => {
        const b = ctx.createBuffer(pair.length, pair[0].length, ctx.sampleRate)
        pair.forEach((x, c) => b.getChannelData(c).set(x))
        return b
      })
      const t = picture ?? ctx.currentTime - origin
      if (t >= FILM_END) return calm()
      align(t, t === 3.9 || t === 6.9 ? t : 0)
    }
    worker.postMessage(ctx.sampleRate)
    stemLevels()
    tick()
  }
  function visibility() {
    if (stopped) return
    if (document.hidden) void ctx.suspend()
    else void ctx.resume()
  }
  document.addEventListener('visibilitychange', visibility)
  async function load(name: string) {
    const r = await fetch(import.meta.env.BASE_URL + 'audio/' + name + '.m4a', {
      signal: cancel.signal,
    })
    if (!r.ok) throw Error('Audio unavailable')
    const data = await r.arrayBuffer()
    return ctx.decodeAudioData(data)
  }
  let cues: ReturnType<typeof paperSounds> | undefined
  const pieces = new Map<boolean, GainNode>()
  let active: boolean | undefined,
    loading = false,
    ready = false
  function balance(t = 2) {
    for (const [moon, g] of pieces)
      fade(g, moon ? 1.06 * Math.sqrt(darkness) : Math.sqrt(1 - darkness), t)
  }
  const fail = () => {
    if (!stopped) onFailure()
  }
  let pending: { moon: boolean; track: AudioBuffer } | undefined
  async function change() {
    if (forming && (picture ?? ctx.currentTime - origin) < handover) return
    if (!ready || loading || stopped || active === night) return
    if (pieces.has(night)) {
      active = night
      balance()
      return
    }
    loading = true
    try {
      const moon = night
      const track = pending?.moon === moon ? pending.track : await load(moon ? 'night' : 'day')
      pending = undefined
      if (stopped) return
      if (forming && active === undefined) fade(master, 1, 0.75)
      active = moon
      const g = bus(score)
      pieces.set(moon, g)
      // Keep both timelines running, including the breath between repeats.
      function play() {
        if (stopped) return
        const s = ctx.createBufferSource()
        s.buffer = track
        s.connect(g)
        s.onended = () => {
          if (!stopped) playAfterPause()
        }
        s.start(0, forming ? Math.max(0, (picture ?? ctx.currentTime - origin) - handover) : 0)
      }
      function playAfterPause() {
        timers[+moon] = window.setTimeout(play, 53000)
      }
      play()
      balance(forming ? 0.62 : finished ? 0.34 : 2.6)
    } catch {
      ready = false
      fail()
    } finally {
      loading = false
      if (!stopped && active !== night) void change()
    }
  }
  const timers: number[] = []
  async function begin() {
    await ctx.resume()
    if (stopped) return
    if (document.hidden) visibility()
    const moon = night
    const [water, first] = await Promise.all([load('near'), load(moon ? 'night' : 'day')])
    if (stopped) return
    const noise = ctx.createBuffer(1, ctx.sampleRate * 8, ctx.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1
    const air = ctx.createBiquadFilter()
    air.frequency.value = 460
    air.Q.value = -3
    air.connect(breeze)
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.connect(air)
    source.start()
    tideLoop(ctx, water, near)
    cues = paperSounds(ctx, fx, water)
    ready = true
    pending = { track: first, moon }
    mix()
    ordinary()
    onReady()
    const extra = await Promise.all([load('far'), load('rain'), load('paper')])
    if (stopped) return
    const distant = bus(far)
    distant.connect(deep)
    tideLoop(ctx, extra[0], distant)
    fade(distant, 1, 2)
    const weather = bus(drops)
    tideLoop(ctx, extra[1], weather)
    fade(weather, 1, 2)
    cues.load(extra[2])
  }
  void begin().catch(fail)
  return {
    analyser,
    form,
    follow,
    calm,
    sky(sky: Sky) {
      rain = sky.weather.rain
      wind = sky.weather.wind
      if (sky.day < 0.16) night = true
      if (sky.day > 0.65) night = false
      const u = Math.min(1, Math.max(0, (0.65 - sky.day) / 0.26))
      darkness = night ? u * u * (3 - 2 * u) : 0
      quiet = 1 - 0.14 * sky.moonlight
      mix()
      void change()
      if (pieces.has(night)) balance()
    },
    rain(v: boolean) {
      rain = +v
      mix()
    },
    light(v: boolean) {
      darkness = +v
      night = v
      mix()
      void change()
    },
    level(p: number, w: number, _s: number, h: number) {
      music = p
      sea = w
      details = h
      stemLevels()
      mix()
    },
    descend(v: number) {
      depth = v
      mix()
    },
    flight(metres: number) {
      const next = Math.min(1, Math.max(0, metres / 600))
      if (Math.abs(next - up) < 0.004) return
      up = next
      mix()
    },
    // A fish joins the shoal: one soft, low note from a five-note scale, so
    // any that overlap agree. x across the screen, 0..1, picks the note.
    accent(x: number) {
      if (stopped) return
      const scale = [196, 220, 246.94, 293.66, 329.63, 392, 440]
      const f = scale[Math.max(0, Math.min(scale.length - 1, Math.floor(x * scale.length)))]
      const now = ctx.currentTime
      for (const [ratio, level, length] of [[1, 0.05, 2.6], [2, 0.012, 1.2]]) {
        const tone = ctx.createOscillator()
        tone.frequency.value = f * ratio
        const env = ctx.createGain()
        env.gain.setValueAtTime(0, now)
        env.gain.linearRampToValueAtTime(level, now + 0.04)
        env.gain.exponentialRampToValueAtTime(0.0001, now + length)
        tone.connect(env).connect(fx)
        tone.start(now)
        tone.stop(now + length + 0.05)
      }
    },
    cue(kind: PaperCue, strength: number) {
      if (!stopped) cues?.cue(kind, strength)
    },
    stop() {
      if (stopped) return
      stopped = true
      document.removeEventListener('visibilitychange', visibility)
      clearFormation(0.32)
      pending = undefined
      cancel.abort()
      timers.forEach(clearTimeout.bind(window))
      fade(master, 0, 0.055)
      setTimeout(() => void ctx.close(), 400)
    },
  }
}
