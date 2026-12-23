import { orbit, stones, PACE } from '../ocean/orbit.ts'

// Render three stereo stems in memory. Shared phases keep bass mono-compatible.
// The score is written on the film's own clock. Rendering it at a lower rate,
// with every pitch lowered to match, and playing it back at the true rate
// shortens it to the film's pace with every note at its written pitch.
export function formation(sampleRate: number) {
  const rate = sampleRate / PACE
  const n = Math.ceil(rate * 22.3),
    tau = (Math.PI * 2) / PACE,
    sin = Math.sin
  let seed = 104729
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 2147483648 - 1
  const stems = Array.from({ length: 3 }, () => [new Float32Array(n), new Float32Array(n)])
  function smooth(t: number, a: number, b: number) {
    const x = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return x * x * (3 - 2 * x)
  }
  const [pad, sea, rock] = stems
  const channels = sea.map(() => ({ water: 0, mid: 0, dark: 0, stone: 0, air: 0 }))
  let phase = 0
  for (let i = 0; i < n; i++) {
    const s = i / rate,
      t = s - 2.8
    const windowed = (a: number, b: number, c: number, d: number) =>
      smooth(t, a, b) * (1 - smooth(t, c, d))
    const fire = smooth(s, 0, 0.45) * (1 - smooth(s, 3.85, 5.15))
    const steam = windowed(1, 1.8, 2.1, 2.8)
    const basin = windowed(1.55, 2.5, 3, 4.45)
    const wind = windowed(4.1, 6.38, 6.42, 7.36)
    const roll = tau * 55 * s + 0.73 * sin(s * 2)
    const heat =
      fire *
      (0.055 + 0.009 * sin(s * 3)) *
      (sin(roll) + 0.42 * sin(2 * roll) + 0.17 * sin(3 * roll))
    const cloud = windowed(6.16, 6.75, 7.24, 7.8)
    const rush = windowed(7.45, 8.37, 8.4, 8.54)
    const plunge = windowed(8.34, 8.435, 8.45, 8.93)
    const submerged = windowed(8.39, 8.56, 11, 12.35)
    const rise = windowed(10.58, 14.1, 14.78, 17.2)
    const flood = windowed(11.57, 13.94, 14.92, 18.65)
    const breath = windowed(11.95, 12.39, 12.48, 13.8)
    const light = smooth(t, 15.77, 16.84)
    const air = (1 - submerged) * (1 - 0.83 * cloud)
    const veil = windowed(-2.8, -2.45, 17, 19.5)
    phase += (tau * (37.5 - 1.6 * smooth(t, 10.6, 14) + 0.81 * smooth(t, 14, 16))) / rate
    const bass =
      rise *
      (0.093 * sin(phase) +
        0.063 * sin(2 * phase) +
        0.036 * sin(3 * phase) +
        0.016 * sin(5 * phase))
    const pressure = 0.026 * submerged * sin(tau * 73.42 * t) + 0.052 * plunge * sin(tau * 83 * t)
    const choir = windowed(11.1, 14.35, 16.82, 19.42)
    // The same D–A interval frames the first ocean and returns at full scale.
    const life = windowed(2.85, 4.1, 4.65, 6.5)
    const green = windowed(4.1, 5, 5.3, 6.32)
    const orbit =
      life * (0.032 * sin(tau * 73.42 * t) + 0.024 * sin(tau * 110 * t)) +
      green * (0.025 * sin(tau * 185 * t) + 0.015 * sin(tau * 293.66 * t)) +
      (wind + 0.46 * cloud) * 0.021 * sin(tau * 220 * t)
    const chord =
      0.054 * sin(tau * 146.83 * t) + 0.041 * sin(tau * 220 * t) + 0.024 * sin(tau * 293.66 * t)
    const band = 0.056 + 0.024 * sin(t * 2.64) + 0.013 * sin(t * 5.2)
    for (let c = 0; c < 2; c++) {
      const f = channels[c],
        side = c ? 1 : -1
      const white = random()
      f.water += (white - f.water) * (0.031 + 0.54 * air)
      f.mid += (f.water - f.mid) * band
      f.dark += (f.mid - f.dark) * 0.011
      f.air += (f.water - f.air) * 0.24
      f.stone += (random() - f.stone) * 0.024
      const pour =
        (f.mid - f.dark) *
          (0.29 * flood + 0.23 * wind + 0.29 * rush + 0.24 * basin + 0.36 * plunge) +
        (f.water - f.air) *
          (0.066 * flood +
            0.101 * breath +
            0.078 * rush +
            0.021 * wind +
            0.043 * basin +
            0.034 * steam)
      sea[c][i] =
        veil *
        (pour +
          f.dark *
            (0.42 * basin +
              0.65 * wind +
              0.3 * cloud +
              0.64 * rush +
              1.1 * plunge +
              0.21 * submerged +
              1.03 * flood))
      rock[c][i] =
        veil *
        (heat +
          fire * (0.18 * f.stone + 0.006 * white * (1 + sin(73 * s + side))) +
          bass +
          0.51 * rise * f.stone)
      const detune = tau * t + side * (0.006 * t + 0.001 * sin(2 * t))
      const third = (1 - light) * sin(detune * 196) + light * sin(detune * 185)
      const halo =
        0.021 * sin(detune * 440) + 0.014 * sin(detune * 587.33) + 0.009 * sin(detune * 660)
      pad[c][i] =
        veil *
        (orbit +
          pressure +
          choir * (chord + 0.055 * third + halo * (0.66 + 0.34 * sin(1.7 * t + side))))
    }
  }
  // Short resonances at irregular spacings, with soft attacks and no impulses.
  for (let k = 0; k < 92; k++) {
    const at = 17.08 + 1.33 * (random() + random()),
      pan = random() * 0.72
    const hz = 125 + 125 * (random() + 1),
      a = 0.019 + 0.012 * random()
    let grain = 0
    for (let j = 0; j < rate * 0.28; j++) {
      const u = j / rate
      grain += 0.21 * (random() - grain)
      const v =
        a *
        smooth(u, 0, 0.016) *
        Math.exp(-24 * u) *
        (grain + sin(tau * hz * u * (1 - 0.34 * u)) * 0.72)
      const i = Math.floor(at * rate) + j
      rock[0][i] += v * (1 - pan)
      rock[1][i] += v * (1 + pan)
    }
  }
  // A surface droplet rings briefly. A submerged bubble rises in pitch.
  for (let k = 0; k < 116; k++) {
    const bubble = k >= 56
    const start = bubble ? 11.213 + 0.69 * (1 + random()) ** 2 * 0.38 : 4.6 + 0.98 * (1 + random())
    const hz = (bubble ? 490 : 1450) * (1 + 0.54 * random())
    const pan = random() * 0.81
    for (let j = 0; j < 0.19 * rate; j++) {
      const t = j / rate,
        i = Math.floor(start * rate) + j
      const v =
        (bubble ? 0.031 : 0.006) *
        smooth(t, 0, 0.009) *
        Math.exp(-34 * t) *
        sin(tau * hz * t * (1 + (bubble ? 1.65 : 0.17) * t))
      rock[0][i] += v * (1 - pan)
      rock[1][i] += v * (1 + pan)
    }
  }
  // Reef phrase, repeated in the upper strings as the light arrives.
  for (const [start, hz] of [
    [8.91, 293.66],
    [9.55, 440],
    [10.34, 369.99],
    [15.38, 293.66],
    [16, 440],
    [16.57, 369.99],
  ]) {
    for (let j = 0; j < rate * 2.8; j++) {
      const u = j / rate,
        i = Math.floor((start + 2.8) * rate) + j
      const gain = 0.053 * smooth(u, 0, 0.16) * Math.exp(-1.53 * u) * (1 - smooth(u, 2.12, 2.8))
      const a = tau * hz * u + 0.13 * sin(5 * u)
      for (let c = 0; c < 2; c++)
        pad[c][i] += gain * (sin(a) + 0.23 * sin(2 * a) + 0.29 * sin(a + (c ? 1 : -1) * u * 1.75))
    }
  }
  for (const stone of stones) {
    const r = orbit(stone.w, 0, 0).view.elements
    const pan = stone.x * r[0] + stone.y * r[1] + stone.z * r[2]
    for (let j = 0; j < rate; j++) {
      const t = j / rate,
        i = Math.round(stone.w * rate) + j
      const a = tau * (68 * t + 3 * (1 - Math.exp(-6 * t)))
      const v = 0.085 * smooth(t, 0, 0.11) * (1 - smooth(t, 0.11, 0.92))
      for (let c = 0; c < 2; c++)
        rock[c][i] += v * (sin(a) + 0.32 * sin(3 * a) * (1 + (c ? pan : -pan)))
    }
  }
  // High-pass only the difference signal. Keep fundamentals in the centre.
  for (const [l, r] of stems) {
    const state = new Float64Array(6)
    for (let i = 0; i < n; i++) {
      const mid = (l[i] + r[i]) * 0.5
      let side = (l[i] - r[i]) * 0.5
      for (let j = 0; j < state.length; j++) {
        state[j] += 0.035 * (side - state[j])
        side -= state[j]
      }
      l[i] = 0.86 * (mid + side)
      r[i] = 0.86 * (mid - side)
    }
  }
  // Each pair runs at two unrelated periods. Whole cycles meet at the seam.
  // These loops play at their own pace, so they use the true rate and turn.
  for (const water of [false, true])
    for (const length of [5.3, 7.7]) {
      const samples = new Float32Array(Math.round(sampleRate * length))
      let low = 0
      for (let i = 0; i < samples.length; i++) {
        const t = i / sampleRate,
          u = (Math.PI * 2 * i) / samples.length
        low += 0.02 * (random() - low)
        const root = u * Math.round(length * (water ? 73.42 : 55))
        samples[i] =
          0.036 * sin(root + 0.22 * sin(u)) +
          0.018 * sin(water ? u * Math.round(110 * length) : 2 * root) +
          smooth(t, 0, 0.18) * smooth(length - t, 0, 0.18) * (0.13 * low + 0.004 * random())
      }
      stems.push([samples])
    }
  return stems
}
