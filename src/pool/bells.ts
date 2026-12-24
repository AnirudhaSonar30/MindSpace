// Soft glass bells for the tide pool. Every note comes from one five-note scale,
// so any two that sound together agree. Each rings briefly and echoes away.
// Nothing is made until the visitor first touches the water.

// D major pentatonic across two octaves.
const SCALE = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99, 880, 987.77]

export function bells() {
  let ctx: AudioContext | undefined, out: GainNode | undefined
  let muted = false
  function start() {
    if (ctx) return
    ctx = new AudioContext()
    const master = ctx.createGain()
    master.gain.value = 0.42
    const soften = ctx.createBiquadFilter()
    soften.type = 'lowpass'
    soften.frequency.value = 5200
    const squash = ctx.createDynamicsCompressor()
    squash.threshold.value = -18
    squash.ratio.value = 3
    // A long soft echo, darker each time it comes back.
    const echo = ctx.createDelay(2)
    echo.delayTime.value = 0.46
    const feedback = ctx.createGain()
    feedback.gain.value = 0.38
    const dark = ctx.createBiquadFilter()
    dark.type = 'lowpass'
    dark.frequency.value = 1900
    const wet = ctx.createGain()
    wet.gain.value = 0.34
    master.connect(soften).connect(squash).connect(ctx.destination)
    master.connect(echo)
    echo.connect(dark).connect(feedback).connect(echo)
    dark.connect(wet).connect(squash)
    out = master
  }
  // x across the pool, 0..1, chooses the note; strength 0..1 its loudness.
  function ring(x: number, strength: number) {
    if (!ctx || !out || muted) return
    if (ctx.state === 'suspended') void ctx.resume()
    const i = Math.max(0, Math.min(SCALE.length - 1, Math.floor(x * SCALE.length)))
    const f = SCALE[i], now = ctx.currentTime, level = 0.05 + 0.22 * strength
    for (const [ratio, gain, length] of [[1, 1, 3.2], [2, 0.28, 1.6], [3.01, 0.09, 0.8], [0.5, 0.12, 2.4]]) {
      const tone = ctx.createOscillator()
      tone.type = 'sine'
      tone.frequency.value = f * ratio
      const env = ctx.createGain()
      env.gain.setValueAtTime(0, now)
      env.gain.linearRampToValueAtTime(level * gain, now + 0.012)
      env.gain.exponentialRampToValueAtTime(0.0001, now + length)
      tone.connect(env).connect(out)
      tone.start(now)
      tone.stop(now + length + 0.05)
    }
  }
  return {
    start,
    ring,
    get started() {
      return !!ctx
    },
    set muted(v: boolean) {
      muted = v
      if (out && ctx) out.gain.setTargetAtTime(v ? 0 : 0.42, ctx.currentTime, 0.08)
    },
    stop() {
      void ctx?.close()
      ctx = undefined
    },
  }
}
