export type PaperCue = 'crease' | 'contact' | 'release' | 'gone'

const length = { crease: 0.32, contact: 0.94, release: 1.18, gone: 2.6 }
const peak = { crease: 0.115, contact: 0.082, release: 0.088, gone: 0.048 }
const tau = 2 * Math.PI

function ease(t: number) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

export function paperSounds(ctx: AudioContext, out: AudioNode, sea: AudioBuffer) {
  let stock: AudioBuffer | undefined,
    seed = 8539
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const rate = ctx.sampleRate

  function render(kind: PaperCue, strength: number) {
    const fold = kind === 'crease',
      duration = length[kind]
    const buffer = ctx.createBuffer(1, Math.round(rate * duration), rate)
    const samples = buffer.getChannelData(0)
    const source = fold ? stock : sea
    const grain = source?.getChannelData(0)
    const hull = kind === 'release' ? stock?.getChannelData(0) : undefined
    const speed = ((source?.sampleRate ?? rate) / rate) * (0.88 + 0.2 * random())
    const offset = Math.floor(random() * Math.max(0, (grain?.length ?? 0) - samples.length * speed))
    const stretch = 0.82 + random() * 0.32,
      press = 0.078 + random() * 0.048
    const plip = 390 + random() * 85
    let fast = 0,
      mid = 0,
      low = 0,
      body = 0,
      bubble = 0,
      max = 0
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate,
        white = random() * 2 - 1
      const position = i * speed,
        j = Math.floor(position),
        fraction = position - j
      const recorded =
        (grain?.[offset + j] ?? 0) * (1 - fraction) + (grain?.[offset + j + 1] ?? 0) * fraction
      // Three bands of friction, from the edge of a sheet to a low wash.
      fast += 0.64 * (white - fast)
      mid += 0.23 * (fast - mid)
      low += 0.072 * (mid - low)
      body += 0.022 * (low - body)
      let v: number
      if (fold) {
        const x = t / stretch,
          u = t - press
        const edge = ease(x / 0.009) * Math.exp(-29 * x)
        const palm = ease(u / 0.038) * Math.exp(-15 * Math.max(0, u))
        v =
          edge * (fast - mid + 0.6 * (mid - low) + recorded * 6) +
          palm * (0.76 * (mid - body) + recorded * 4)
      } else if (kind === 'contact') {
        // A tiny pocket of air pinches off, rises in pitch and dies away.
        bubble += (tau * (plip + 175 * (1 - Math.exp(-31 * t)))) / rate
        const drop = ease(t / 0.014) * Math.exp(-24 * t)
        const rings = ease(t / 0.075) * Math.exp(-3.9 * t) * (0.78 + 0.22 * Math.cos(32 * t))
        v =
          drop * (0.48 * Math.sin(bubble) + 0.12 * Math.sin(1.91 * bubble) + 0.34 * mid) +
          rings * (low - body + 0.51 * recorded)
      } else if (kind === 'release') {
        const push = ease(t / 0.095) * Math.exp(-4.8 * t)
        const wake = ease((t - 0.11) / 0.24) * Math.exp(-2.3 * t)
        v =
          push * (low + 0.24 * (mid - low) + 2.4 * (hull?.[i] ?? 0)) +
          wake * (recorded + 0.58 * (low - body))
      } else {
        // A single unpitched exhale, with a longer ebb than attack.
        const breath = ease(t / 0.84) * ease((duration - t) / 1.85)
        v = breath * (body + 0.19 * (low - body) + 0.15 * recorded)
      }
      samples[i] = v * ease((duration - t) / (0.21 * duration))
    }
    if (fold) {
      // Short, uneven runs of fibres giving way along the moving crease.
      for (let k = 0; k < 19; k++) {
        const start = Math.floor(rate * stretch * (0.006 + 0.083 * random() ** 2))
        const width = Math.round(rate * (0.0015 + 0.005 * random()))
        const hz = 1250 + random() * 3050
        const gain = (0.055 + 0.18 * random()) * (1 - start / (rate * 0.12))
        for (let j = 0; j < width; j++) {
          samples[start + j] +=
            gain * Math.sin((Math.PI * j) / width) ** 2 * Math.sin((tau * hz * j) / rate)
        }
      }
    }
    for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i]))
    const gain =
      (peak[kind] * strength * (fold ? 0.84 + 0.16 * random() : 1)) / Math.max(max, 0.001)
    for (let i = 0; i < samples.length; i++) samples[i] *= gain
    return buffer
  }

  return {
    load(b: AudioBuffer) {
      stock = b
    },
    cue(kind: PaperCue, strength: number) {
      if (!(strength > 0)) return
      const source = ctx.createBufferSource()
      source.buffer = render(kind, Math.min(1, strength))
      source.connect(out)
      source.start()
    },
  }
}
