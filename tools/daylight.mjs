// How bright and what colour the light is for every height of the sun, worked out
// from the same air the sky is drawn with (src/surface/atmosphere.ts). Prints the
// table used there:  node tools/daylight.mjs
const RG = 6360, RT = 6460, RAY = [5.802e-3, 13.558e-3, 33.1e-3], OZO = [1.9e-3, 1.881e-3, 0.085e-3], MIE = 3.996e-3 * 1.25, MIA = 0.44e-3 * 1.25
const add = (h, f) => [0, 1, 2].map(f)
function air(h) {
  const r = Math.exp(-h / 8), m = Math.exp(-h / 1.2), o = Math.max(0, 1 - Math.abs(h - 25) / 15)
  return { ray: RAY.map((k) => k * r), mie: MIE * m, all: add(h, (i) => RAY[i] * r + (MIE + MIA) * m + OZO[i] * o) }
}
const out = (r, mu, R) => { const d = r * r * (mu * mu - 1) + R * R; return d < 0 ? -1 : -r * mu + Math.sqrt(d) }
function through(r, mu) {
  // The edge of the Earth covers the sun gradually.
  const dip = Math.asin(mu) + Math.acos(Math.min(1, RG / r)), seen = Math.max(0, Math.min(1, (dip + 0.0047) / 0.0094))
  if (seen <= 0) return [0, 0, 0]
  const L = out(r, mu, RT), N = 60, sum = [0, 0, 0]
  for (let i = 0; i < N; i++) { const a = (i / N) ** 2, b = ((i + 1) / N) ** 2, t = L * (a + b) / 2, h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG, e = air(Math.max(0, h)).all; for (let k = 0; k < 3; k++) sum[k] += e[k] * L * (b - a) }
  return sum.map((s) => Math.exp(-s) * seen)
}
const phaseR = (c) => 0.0596831 * (1 + c * c), phaseM = (c, g = 0.8) => (0.1193662 * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5)
// Light that has been scattered more than once, as a table over height and sun.
const MH = 14, MS = 40, multi = []
for (let j = 0; j < MH; j++) for (let i = 0; i < MS; i++) {
  const h = ((j + 0.5) / MH) ** 2 * 100, ms = (i + 0.5) / MS * 2 - 1, r = RG + h, L2 = [0, 0, 0], F = [0, 0, 0], K = 8
  for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
    const ct = 1 - 2 * (a + 0.5) / K, st = Math.sqrt(1 - ct * ct), ph = (b + 0.5) / K * 6.28318, sd = Math.sqrt(1 - ms * ms), c = ct * ms + st * Math.cos(ph) * sd
    const g = r * r * (ct * ct - 1) + RG * RG, hit = ct < 0 && g >= 0, L = hit ? -r * ct - Math.sqrt(g) : out(r, ct, RT), T = [1, 1, 1], N = 20
    for (let n = 0; n < N; n++) {
      const t = (n + 0.5) / N * L, ds = L / N, rr = Math.sqrt(r * r + t * t + 2 * r * t * ct), q = air(Math.max(0, rr - RG)), mu = (r * ms + t * c) / rr, s = through(rr, Math.max(-1, Math.min(1, mu)))
      for (let k = 0; k < 3; k++) { const e = Math.exp(-q.all[k] * ds), sc = q.ray[k] + q.mie, w = (1 - e) / q.all[k] * T[k]; L2[k] += sc * s[k] * 0.0795775 * w; F[k] += sc * w; T[k] *= e }
    }
    if (hit) { const mu = (r * ms + L * c) / RG, s = through(RG, Math.max(0, Math.min(1, mu))); for (let k = 0; k < 3; k++) L2[k] += T[k] * s[k] * Math.max(0, mu) * 0.06 / Math.PI }
  }
  multi.push(L2.map((l, k) => (l / (K * K)) / (1 - F[k] / (K * K))))
}
const ms = (h, mu) => { const y = Math.max(0, Math.min(MH - 1.001, Math.sqrt(Math.max(0, h) / 100) * MH - 0.5)), x = Math.max(0, Math.min(MS - 1.001, (mu * 0.5 + 0.5) * MS - 0.5)), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, at = (a, b) => multi[b * MS + a]
  return [0, 1, 2].map((k) => (at(i, j)[k] * (1 - u) + at(i + 1, j)[k] * u) * (1 - v) + (at(i, j + 1)[k] * (1 - u) + at(i + 1, j + 1)[k] * u) * v) }
function sky(el, az, sunE) { // radiance for a sun of strength 1, looking up at el, az from the sun
  const r = RG + 0.05, mu = Math.sin(el), L = out(r, mu, RT), T = [1, 1, 1], sum = [0, 0, 0], c = Math.sin(el) * Math.sin(sunE) + Math.cos(el) * Math.cos(sunE) * Math.cos(az), N = 40
  for (let n = 0; n < N; n++) {
    const a = (n / N) ** 2 * L, b = ((n + 1) / N) ** 2 * L, t = (a + b) / 2, rr = Math.sqrt(r * r + t * t + 2 * r * t * mu), q = air(rr - RG), m = (r * Math.sin(sunE) + t * c) / rr, s = through(rr, Math.max(-1, Math.min(1, m))), f = ms(rr - RG, m)
    for (let k = 0; k < 3; k++) { const e = Math.exp(-q.all[k] * (b - a)), w = (1 - e) / q.all[k] * T[k]; sum[k] += w * (s[k] * (q.ray[k] * phaseR(c) + q.mie * phaseM(c)) + f[k] * (q.ray[k] + q.mie)); T[k] *= e }
  }
  return sum
}
const rows = []
for (const e of [-18, -14, -11, -9, -7.5, -6, -5, -4, -3, -2.5, -2, -1.6, -1.4, -1.3, -1.2, -0.9, -0.6, -0.3, 0, 0.6, 1.3, 2.2, 3.5, 5, 7.5, 11, 16, 23, 32, 45]) {
  const E = e * Math.PI / 180, dome = [0, 0, 0], low = [0, 0, 0], A = 8, B = 8
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const el = Math.asin((i + 0.5) / A), L = sky(el, (j + 0.5) / B * Math.PI, E); for (let k = 0; k < 3; k++) dome[k] += L[k] * Math.sin(el) * 2 * Math.PI / (A * B) }
  for (let j = 0; j < B; j++) { const L = sky(0.035, (j + 0.5) / B * Math.PI, E); for (let k = 0; k < 3; k++) low[k] += L[k] / B }
  rows.push([e, ...through(RG + 1.2, Math.sin(E)), ...dome, ...low])
}
console.log('  // height, sunlight, light of the whole sky, colour of the far air\n' + rows.map((r) => '  [' + r.map((v) => +v.toPrecision(3)).join(', ') + '],').join('\n'))
