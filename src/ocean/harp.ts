export type PaperCue = 'crease' | 'contact' | 'release' | 'gone'
export function paperSounds(ctx: AudioContext, out: AudioNode, sea: AudioBuffer) {
  let stock: AudioBuffer | undefined,
    index = 0
  return {
    load(b: AudioBuffer) {
      stock = b
    },
    cue(kind: PaperCue, strength: number) {
      if (kind === 'gone') return
      const water = kind === 'contact',
        buffer = water ? sea : stock
      if (!buffer) return
      const s = ctx.createBufferSource(),
        g = ctx.createGain(),
        t = ctx.currentTime
      const length = water ? 0.85 : kind === 'release' ? 0.68 : 0.34
      const offset = water ? 2.4 : [0.83, 1.24, 1.71, 2.23][index++ % 4]
      s.buffer = buffer
      s.connect(g).connect(out)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(
        (water ? 0.12 : 2.9) * Math.min(1, Math.max(0, strength)),
        t + length * 0.18,
      )
      g.gain.linearRampToValueAtTime(0, t + length)
      s.start(t, offset, length)
    },
  }
}
