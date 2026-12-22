// Bakes the mountain range exactly as it is seen from the water, from 2.5 m
// laser scans that include the trees and 1 m aerial photographs. Each pixel is traced against the scan,
// then given rock, plant and snow colour, sun shadow, moon light and sky light.
// Run from a folder that has `sharp`:
// node tools/panorama.mjs <folder of d_E_N.tif and p_E_N.jpg tiles> <rock textures> <out> [width=8192]
// node tools/panorama.mjs --sky-open <range folder> extracts the approved openness plane.
// Data: Autonome Provinz Bozen - Suedtirol, CC0. Rock: Poly Haven, CC0.
import { sunAt, turnAt } from '../src/sky/arc.ts'
import { moonAt } from '../src/sky/clock.ts'
const moving = !process.env.ORIGINAL
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
const sites = [
  { look: [711000, 5165000], from: 333, span: [9200, 4600], sea: 1900, x: -1500, z: -5300, turn: 0.16, scale: 1.12, edge: 1 },
  { look: [709800, 5155700], from: 315, span: [6000, 3000], sea: 2010, x: 7300, z: -12800, turn: -0.35, scale: 1.1, edge: 1 },
]
const EYE = 2.2, SPREAD = (60 * Math.PI) / 180, LOW = -0.004, HIGH = 0.272
const ease = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v }
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.15 + noise(x * 8.7, y * 8.7) * 0.08
const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l) }
const SUN = norm([0.82, 0.50, 0.34]), MOON = norm([0.36, 0.185, -0.88])

function field(site, H, P, W, D) {
  const c = Math.cos(site.turn), s = Math.sin(site.turn), k = 1 / site.scale
  const sample = (a, i, j) => {
    if (i < 0 || j < 0 || i >= W - 1 || j >= D - 1) return -60
    const x = i | 0, y = j | 0, u = i - x, v = j - y, q = y * W + x
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + W] * (1 - u) + a[q + W + 1] * u) * v
  }
  return {
    site, H, P, W, D,
    // world to scan cells, and back for directions
    cell(x, z) { x = (x - site.x) * k; z = (z - site.z) * k; return [x * c - z * s + site.span[0] / 2, x * s + z * c + site.span[1] / 2] },
    height(x, z) { x = (x - site.x) * k; z = (z - site.z) * k; return sample(H, x * c - z * s + site.span[0] / 2, x * s + z * c + site.span[1] / 2) * site.scale },
    at: (i, j) => sample(H, i, j),
    world: (n) => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c],
  }
}

if (!isMainThread) {
  const { shared, from, to, width, rows, rocks } = workerData
  const fields = shared.map((f, i) => Object.assign(field(sites[i], new Float32Array(f.H), new Uint8Array(f.P), f.W, f.D), { K: new Uint8Array(f.K) }))
  const textures = rocks.map((b) => new Uint8Array(b))
  const out = Object.fromEntries(Object.entries(workerData.out).map(([k, v]) => [k, new Float32Array(v)]))
  const any = (x, z) => Math.max(fields[0].height(x, z), fields[1].height(x, z))
  const tex = (t, u, v, c) => { const i = (Math.floor(u * 1024) % 1024 + 1024) % 1024, j = (Math.floor(v * 1024) % 1024 + 1024) % 1024; return t[(j * 1024 + i) * 3 + c] / 255 }
  const open = (x, y, z, d, soft, start) => {
    const run = Math.hypot(d[0], d[2]), tan = d[1] / run, dx = d[0] / run, dz = d[2] / run
    let light = 1
    for (let r = start; r < 2600; r *= 1.11) {
      const gap = y + tan * r - any(x + dx * r, z + dz * r)
      light = Math.min(light, 0.5 + (gap / r) * soft)
      if (light <= 0) return 0
    }
    return light
  }
  // Three binary subdivisions of each interval give a 1/768 turn grid.
  function path(at) {
    return Array.from({length:769}, (_,i)=>{
      const [x,y,z]=at(i/768,[]), r=Math.hypot(x,z)
      return [x/r,y/r,z/r]
    })
  }
  const sun=path((u,v)=>sunAt(turnAt(u),v)), moon=path(moonAt)
  function clear(x,y,z,start,d) {
    for(let r=start;r<2600;r+=Math.max(1,r*.105)){
      if(y+d[1]*r<any(x+d[0]*r,z+d[2]*r))return false
    }
    return true
  }
  function times(x,y,z,start,path,k){
    let lit=clear(x,y,z,start,path[0]), a=lit?0:-1, last=0, left=0,right=0,begin=0,longest=0,ma=0
    for(let i=8;i<=768;i+=8){
      if(clear(x,y,z,start,path[i])===lit)continue
      let lo=i-8
      for(let step=4;step;step>>=1)if(clear(x,y,z,start,path[lo+step])===lit)lo+=step
      const t=(lo+.5)/768
      if(lit){
        last=t
        if(t-begin>longest){ma=begin;longest=t-begin}
      }else{
        begin=t
        if(a<0)a=t
        else if(t-last>right-left){left=last;right=t}
      }
      lit=!lit
    }
    if(lit){
      last=1
      if(1-begin>longest){ma=begin;longest=1-begin}
    }
    if(path===moon){
      out.ma[k]=longest?ma:.5
      out.mb[k]=longest?ma+longest:.5
    }else{
      out.first[k]=a<0?.5:a
      out.last[k]=a<0?.5:last
      out.left[k]=left
      out.right[k]=right
    }
  }
  const SS = 2
  const far = new Float32Array(rows * SS), which = new Uint8Array(rows * SS)
  for (let col = from; col < to; col++) {
    for (let sub = 0; sub < SS; sub++) {
      const az = (((col + (sub + 0.5) / SS) / width) * 2 - 1) * SPREAD, sx = Math.sin(az), sz = -Math.cos(az)
      far.fill(0)
      let top = 0, before = LOW, beforeD = 0
      const row = (s) => ((s - LOW) / (HIGH - LOW)) * rows * SS
      for (let q = 0; q < 2 && top < rows * SS; q++) {
        const f = fields[q], a = q ? 8500 : 2000, b = q ? 18500 : 9300
        beforeD = 0
        for (let d = a; d < b; d += q ? 1.8 : 0.9) {
          const h = f.height(sx * d, sz * d)
          if (h < -50) { beforeD = 0; continue }
          const s = (h - EYE) / d
          if (beforeD === 0) { before = s; beforeD = d }
          const limit = Math.min(rows * SS, Math.floor(row(s)))
          while (top < limit) {
            const want = LOW + ((top + 0.5) / (rows * SS)) * (HIGH - LOW)
            const w = s > before ? Math.max(0, Math.min(1, (want - before) / (s - before))) : 1
            far[top] = beforeD + (d - beforeD) * w
            which[top++] = q
          }
          before = s; beforeD = d
        }
      }
      for (let r = 0; r < top; r++) {
        const d = far[r], tan = LOW + ((r + 0.5) / (rows * SS)) * (HIGH - LOW), x = sx * d, z = sz * d, y = d * tan + EYE
        const f = fields[which[r]], [ci, cj] = f.cell(x, z), W = f.W, D = f.D, px = d * (2 * SPREAD / width)
        // Shape at the size of a tree, and at the size of a buttress.
        const slope = (e) => [(f.at(ci + e, cj) - f.at(ci - e, cj)) / (2 * e), (f.at(ci, cj + e) - f.at(ci, cj - e)) / (2 * e)]
        const b = slope(5), cliff = ease(0.35, 0.6, 1 - 1 / Math.hypot(b[0], 1, b[1])), a = slope(1.1 + 2.6 * cliff), m = 0.62, gx = a[0] * m + b[0] * (1 - m), gz = a[1] * m + b[1] * (1 - m)
        let n = norm([-gx, 1, -gz])
        // Slopes made by sinking the edge of the survey are hillside, not cliff.
        const keep = f.K[Math.max(0, Math.min(D - 1, Math.round(cj))) * W + Math.max(0, Math.min(W - 1, Math.round(ci)))] / 255
        const bn = norm([-b[0], 1, -b[1]]), steep = (1 - bn[1]) * ease(0.55, 0.97, keep)
        const pi = Math.max(0, Math.min(W - 1, Math.round(ci))), pj = Math.max(0, Math.min(D - 1, Math.round(cj))), p = (pj * W + pi) * 3
        const R = (f.P[p] / 255) ** 2.2, G = (f.P[p + 1] / 255) ** 2.2, B = (f.P[p + 2] / 255) ** 2.2, lum = 0.25 * R + 0.65 * G + 0.1 * B
        const hy = y / f.site.scale, across = ci * 0.83 + cj * 0.56
        // Broken rock, projected on to the face it belongs to.
        const bend = 14 * (fbm(across / 90, hy / 70) - 0.5), u = across + bend, v = hy + 0.10 * across + bend * 0.6
        const t1 = textures[0], t2 = textures[1], t3 = textures[2]
        const fine = tex(t1, u / 61, v / 61, 1), mid = tex(t2, u / 167 + 0.3, v / 167, 1), big = tex(t3, u / 420, v / 420, 1)
        const face = ease(0.16, 0.42, steep)
        const bump = 1.25, e1 = 1.6 / 61, e2 = 3 / 167
        const bu = (tex(t1, u / 61 + e1, v / 61, 1) - fine) * 1 + (tex(t2, u / 167 + 0.3 + e2, v / 167, 1) - mid) * 1.2
        const bv = (tex(t1, u / 61, v / 61 + e1, 1) - fine) * 1 + (tex(t2, u / 167 + 0.3, v / 167 + e2, 1) - mid) * 1.2
        n = norm([n[0] - 0.83 * bu * bump * face, n[1] - bv * bump * face, n[2] - 0.56 * bu * bump * face])
        if(moving){
          const wn=f.world(n), at=(r>>1)*width+col
          out.nx[at]+=-sz*wn[0]+sx*wn[2]
          out.ny[at]+=wn[1]
          out.a[at]++
          if((col&1) && !sub && (r&3)===1){
            const k=(r>>2)*(width>>1)+(col>>1), off=1.2+3.2*cliff
            const X=x+wn[0]*off,Y=y+wn[1]*off+.6,Z=z+wn[2]*off
            times(X,Y,Z,2.5+6*cliff,sun,k)
            times(X,Y,Z,2.5+6*cliff,moon,k)
            out.valid[k]=1
          }
          continue
        }
        const bed = fbm(v / 34, across / 420), seam = ease(0.10, 0.015, Math.abs(noise(v / 21 + 40, across / 230) - 0.5)) * ease(0.35, 0.6, noise(across / 70, v / 40 + 9))
        const stain = fbm(across / 34, hy / 190), warm = ease(0.44, 0.72, fbm(across / 310 + 3, hy / 210))
        let tone = (0.42 + 1.1 * fine) * (0.55 + 0.9 * mid) * (0.62 + 0.75 * big) * (0.66 + 0.68 * bed) * (1 - 0.30 * seam) * (0.70 + 0.62 * stain)
        let c = [0.345, 0.302, 0.250].map((k, q) => k * tone * (1 + warm * [0.13, -0.04, -0.22][q]))
        const trust = ease(0.07, 0.2, lum) * (1 - ease(0.22, 0.5, steep))
        c = c.map((k, q) => k * (1 - 0.8 * trust) + 0.8 * trust * Math.min(0.40, [R, G, B][q] * 0.62))
        const greenness = ease(0.0, 0.16, (G - Math.max(R * 0.96, B)) / (lum + 0.012)), dark = ease(0.085, 0.03, lum)
        const belt = ease(470, 260, hy + 240 * (fbm(ci / 330, cj / 330) - 0.5))
        // The photograph was taken in autumn. Dry pasture turns back to summer grass.
        const dry = ease(0.40, 0.54, (R - B) / (R + 0.004)) * ease(0.46, 0.30, lum) * ease(0.02, 0.06, lum)
        const grow = Math.max(greenness, belt * dark, dry * 0.94) * (1 - ease(0.34, 0.6, steep))
        // Roughness of the scan shows where trees stand.
        const rough = Math.abs(f.at(ci, cj) - (f.at(ci + 4, cj) + f.at(ci - 4, cj) + f.at(ci, cj + 4) + f.at(ci, cj - 4)) / 4)
        const tree = ease(0.5, 2.2, rough) * belt * Math.max(dark, 0.35) * (1 - ease(0.82, 0.95, steep))
        // Ground between trees belongs to the wood around it, not to the scree.
        let around = 0
        for (let e = 0; e < 8; e++) {
          const ei = Math.max(0, Math.min(W - 1, Math.round(ci + Math.cos(e * 0.785) * (6 + (e % 3) * 6)))), ej = Math.max(0, Math.min(D - 1, Math.round(cj + Math.sin(e * 0.785) * (6 + (e % 3) * 6)))), q = (ej * W + ei) * 3
          const er = f.P[q], eg = f.P[q + 1], eb = f.P[q + 2]
          around += er + eg + eb < 260 || eg > Math.max(er * 1.0, eb) + 3 ? 0.125 : 0
        }
        const floor = ease(0.2, 0.5, around) * ease(560, 380, hy) * (1 - ease(0.4, 0.6, steep) * ease(200, 320, hy))
        const meadow = [0.072, 0.103, 0.030].map((k, q) => k * (0.55 + 4.2 * lum) * (0.62 + 0.76 * fbm(ci / 23, cj / 23)) * [1 + 0.5 * stain + 0.45 * dry * ease(0.4, 0.7, fbm(ci / 140, cj / 140)), 1, 1][q])
        const cover = Math.max(grow, floor * 0.92)
        c = c.map((k, q) => k * (1 - cover) + Math.min([0.105, 0.135, 0.045][q], meadow[q]) * cover)
        // Light and dark within a crown, and boughs on the open edge of a wood.
        const wood = (0.65 + 0.7 * hash(Math.floor(ci / 5), Math.floor(cj / 5))) * (0.30 + 0.95 * noise(across / 1.9, hy / 2.3) + 0.55 * noise(across / 0.9 + 7, hy / 1.1))
        c = c.map((k, q) => k * (1 - tree) + [0.023, 0.041, 0.018][q] * wood * tree)
        const snow = ease(800, 1000, hy + 170 * (stain - 0.5)) * (1 - ease(0.14, 0.34, steep)) * 0.75
        c = c.map((k, q) => k * (1 - snow) + [0.78, 0.82, 0.87][q] * snow)
        const wet = ease(9, 1, hy + 5 * stain)
        c = c.map((k) => k * (1 - 0.55 * wet))
        const wn = f.world(n), dot = (l) => wn[0] * l[0] + wn[1] * l[1] + wn[2] * l[2]
        const at = (Math.floor(r / SS) * width + col), w = 1 / (SS * SS)
        out.r[at] += Math.min(0.9, c[0]) * w; out.g[at] += Math.min(0.9, c[1]) * w; out.b[at] += Math.min(0.9, c[2]) * w; out.a[at] += w
        out.d[at] = Math.max(out.d[at], d)
        // A tree's far side still glows a little; rock does not.
        const wrap = 0.25 * tree
        if ((r + sub) % 2 === 0) {
          const off = 1.2 + 3.2 * cliff, sx0 = x + wn[0] * off, sy0 = y + wn[1] * off + 0.6, sz0 = z + wn[2] * off
          const l = Math.max(0, (dot(SUN) + wrap) / (1 + wrap)), m = Math.max(0, (dot(MOON) + wrap) / (1 + wrap))
          out.s[at] += (l > 0 ? l * open(sx0, sy0, sz0, SUN, 26, 2.5 + 6 * cliff) : 0) * 2 * w
          out.m[at] += (m > 0 ? m * open(sx0, sy0, sz0, MOON, 14, 2.5 + 6 * cliff) : 0) * 2 * w
          let sky = 0
          for (let q = 0; q < 10; q++) {
            const g = (q / 10) * 6.2832 + hash(col, r) * 0.6, cx = Math.cos(g), cz = Math.sin(g); let up = 0
            for (let e = 2; e < 420; e *= 2.1) up = Math.max(up, (any(x + cx * e, z + cz * e) - sy0) / e)
            // Light from this slice of sky that also faces the surface.
            const lift = up / Math.hypot(1, up), tilt = 0.5 + 0.5 * (wn[0] * cx + wn[2] * cz) * 0.8 + 0.1 * wn[1]
            sky += (1 - lift) * tilt * 1.35
          }
          out.o[at] += Math.min(1, sky / 10) * 2 * w
        }
      }
    }
    if ((col - from) % 64 === 0) parentPort.postMessage(64)
  }
  parentPort.postMessage('done')
} else {
  const sharp = createRequire(process.cwd() + '/')('sharp')
  const [, , dir, rockDir, outDir, w = '8192', only] = process.argv
  const width = Number(w), rows = Math.round(((HIGH - LOW) / (2 * SPREAD)) * width / 8) * 8
  const began = Date.now(), say = (...x) => console.log(((Date.now() - began) / 1000).toFixed(0) + 's', ...x)
  function tiff(file) {
    const b = fs.readFileSync(file), d = new DataView(b.buffer, b.byteOffset, b.length), le = b[0] === 73
    const start = d.getUint32(4, le), tags = {}, size = { 3: 2, 4: 4 }
    for (let i = 0; i < d.getUint16(start, le); i++) {
      const p = start + 2 + i * 12, type = d.getUint16(p + 2, le), count = d.getUint32(p + 4, le)
      if (!size[type]) continue
      const at = count * size[type] > 4 ? d.getUint32(p + 8, le) : p + 8
      tags[d.getUint16(p, le)] = Array.from({ length: count }, (_, k) => type === 3 ? d.getUint16(at + 2 * k, le) : d.getUint32(at + 4 * k, le))
    }
    const w = tags[256][0], h = tags[257][0], tw = tags[322]?.[0] ?? w, th = tags[323]?.[0] ?? tags[278][0], across = Math.ceil(w / tw)
    const data = new Float32Array(w * h)
    ;(tags[324] ?? tags[273]).forEach((offset, i) => {
      const X = (i % across) * tw, Y = Math.floor(i / across) * th
      for (let y = 0; y < th && Y + y < h; y++) for (let x = 0; x < tw && X + x < w; x++) { const v = d.getFloat32(offset + 4 * (y * tw + x), le); data[(Y + y) * w + X + x] = v > 0 && v < 5000 ? v : 0 }
    })
    return data
  }
  sharp.concurrency(3)
  if (dir === '--sky-open') {
    await openness(sharp, rockDir)
    process.exit(0)
  }
  if (process.env.PREVIEWS) { await previews(sharp,outDir); process.exit(0) }
  if(moving && process.env.REPACK){
    const f={}
    for(const key of ['nx','ny','a','first','left','right','last','ma','mb','valid']){
      const data=fs.readFileSync(outDir+'/'+key+'.raw')
      f[key]=new Float32Array(data.buffer,data.byteOffset,data.length/4)
    }
    await pack(sharp,f,width,rows,outDir,say)
    process.exit(0)
  }
  const tiles = new Map()
  async function tile(e, n) {
    const key = e + '_' + n
    if (!tiles.has(key)) {
      const d = `${dir}/d_${key}.tif`, p = `${dir}/p_${key}.jpg`
      tiles.set(key, { d: fs.existsSync(d) ? tiff(d) : null, p: fs.existsSync(p) ? await sharp(p).removeAlpha().raw().toBuffer() : null })
    }
    return tiles.get(key)
  }
  const shared = []
  for (const [q, site] of sites.entries()) {
    const stash = `${dir}/ready_${q}`
    if (fs.existsSync(stash + '.h')) {
      const load = (f) => { const b = fs.readFileSync(f), s = new SharedArrayBuffer(b.length); new Uint8Array(s).set(b); return s }
      shared.push({ H: load(stash + '.h'), P: load(stash + '.p'), K: load(stash + '.k'), W: site.span[0], D: site.span[1] })
      continue
    }
    const [W, D] = site.span, H = new SharedArrayBuffer(W * D * 4), P = new SharedArrayBuffer(W * D * 3), K = new SharedArrayBuffer(W * D), shore = new Uint8Array(K), h = new Float32Array(H), p = new Uint8Array(P)
    const a = ((site.from + 180) * Math.PI) / 180, ahead = [Math.sin(a), Math.cos(a)], right = [Math.cos(a), -Math.sin(a)]
    const spot = (i, j) => { const x = i - W / 2, z = D / 2 - j; return [site.look[0] + right[0] * x + ahead[0] * z, site.look[1] + right[1] * x + ahead[1] * z] }
    for (let j = 0; j <= D; j += 250) for (let i = 0; i <= W; i += 250) { const [e, n] = spot(i, j); await tile(Math.floor(e / 2000) * 2000, Math.floor(n / 2000) * 2000) }
    const near = (e, n) => { const E = Math.floor(e / 2000) * 2000, N = Math.floor(n / 2000) * 2000, t = tiles.get(E + '_' + N); return t ? [t, Math.min(1999, Math.floor(e - E)), Math.min(1999, Math.floor(N + 2000 - n))] : null }
    // The scan has one height every 2.5 m, 800 to a tile. Smooth cubic reading
    // keeps ridges rounded rather than faceted between the samples.
    const raw = (i, j) => { // global sample indices, east and north
      const E = Math.floor(i / 800), N = Math.floor(j / 800), t = tiles.get(E * 2000 + '_' + N * 2000)
      return t?.d ? t.d[(799 - (j - N * 800)) * 800 + (i - E * 800)] : 0
    }
    const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    const read = (e, n) => {
      const x = e / 2.5 - 0.5, y = n / 2.5 - 0.5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, row = []
      for (let q = -1; q < 3; q++) row.push(cubic(raw(i - 1, j + q), raw(i, j + q), raw(i + 1, j + q), raw(i + 2, j + q), u))
      return cubic(...row, v)
    }
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const [e, n] = spot(i, j), k = j * W + i, u = i / (W - 1), v = j / (D - 1)
      const z = read(e, n) - site.sea
      const wander = 0.15 * (fbm(u * 7, v * 4) - 0.5) + 0.006 * (fbm(u * 60, v * 30) - 0.5)
      // The near shore on the right comes down slowly, so it never hides the cliffs.
      const front = 0.1 + (q ? 0 : 0.36 * ease(0.52, 0.8, u))
      const keep = ease(0, 0.16, u + wander) * ease(0, 0.2, 1 - u + wander) * ease(0, front, 1 - v + wander) * ease(0, 0.05, v)
      shore[k] = keep * 255
      // Spurs and gullies, where bending the land down would leave it smooth.
      const bent = 4 * keep * (1 - keep), spur = bent > 0.01 && z > 0 ? bent * (105 * (0.55 - Math.abs(2 * fbm(i / 560 + 3, j / 560) - 1) * 1.7) + 26 * (fbm(i / 90, j / 90) - 0.5)) : 0
      h[k] = z > 0 ? z * keep - 60 * (1 - keep) + spur : Math.max(-60, z)
      const t = near(e, n); if (t?.[0].p) { const q = (t[2] * 2000 + t[1]) * 3; p[k * 3] = t[0].p[q]; p[k * 3 + 1] = t[0].p[q + 1]; p[k * 3 + 2] = t[0].p[q + 2] }
    }
    // Woods on that bent shore, tree by tree, where the photograph has none.
    const cell = 7
    for (let b = 1; b < D / cell - 1; b++) for (let a = 1; a < W / cell - 1; a++) {
      const x = (a + 0.15 + 0.7 * hash(a, b)) * cell, y = (b + 0.15 + 0.7 * hash(b + 71, a)) * cell, k = Math.round(y) * W + Math.round(x), sunk = 1 - ease(0.72, 0.96, shore[k] / 255)
      if (sunk < 0.05 || h[k] < 3 || h[k] > 520 + 160 * (hash(a, 9) - 0.5)) continue
      const thick = ease(0.40, 0.56, fbm(x / 300 + 5, y / 300) + 0.10 * (fbm(x / 45, y / 45) - 0.5) + 0.1 * ease(200, 20, h[k]))
      if (hash(a + 13, b + 5) > sunk * (0.03 + 0.95 * thick)) continue
      const tall = 9 + 11 * hash(a, b + 400) * (0.5 + 0.5 * thick), wide = 2.1 + tall * 0.085, tint = 0.75 + 0.5 * hash(a + 90, b), N = Math.ceil(wide)
      for (let dy = -N; dy <= N; dy++) for (let dx = -N; dx <= N; dx++) {
        const X = Math.round(x) + dx, Y = Math.round(y) + dy, away = Math.hypot(X - x, Y - y) / wide
        if (away >= 1 || X < 0 || Y < 0 || X >= W || Y >= D) continue
        const m = Y * W + X; h[m] += tall * (1 - away) ** 0.85 * (0.85 + 0.3 * hash(X, Y))
        p[m * 3] = 38 * tint; p[m * 3 + 1] = 52 * tint; p[m * 3 + 2] = 36 * tint
      }
    }
    // Below 2.5 m the photograph shows what the scan cannot: crowns of single
    // trees and blocks on the ground. Bright spots stand a little proud.
    const g = new Float32Array(W * D), soft = new Float32Array(W * D)
    for (let k = 0; k < W * D; k++) g[k] = (p[k * 3] + 2 * p[k * 3 + 1] + p[k * 3 + 2]) / 1020
    const R = 5
    for (let j = 0; j < D; j++) { let sum = 0; for (let i = -R; i < W; i++) { if (i + R < W) sum += g[j * W + i + R]; if (i - R - 1 >= 0) sum -= g[j * W + i - R - 1]; if (i >= 0) soft[j * W + i] = sum / (2 * R + 1) } }
    const line = new Float32Array(D)
    for (let i = 0; i < W; i++) { let sum = 0; for (let j = -R; j < D; j++) { if (j + R < D) sum += soft[(j + R) * W + i]; if (j - R - 1 >= 0) sum -= soft[(j - R - 1) * W + i]; if (j >= 0) line[j] = sum / (2 * R + 1) }
      for (let j = 0; j < D; j++) { const k = j * W + i, wood = ease(0.36, 0.24, line[j]); if (h[k] > 0) g[k] = Math.max(-1.5, Math.min(1.5, (g[k] - line[j]) / (line[j] + 0.06))) * (1.1 + 4.2 * wood); else g[k] = 0 } }
    for (let j = 1; j < D - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i, slope = Math.hypot(h[k + 1] - h[k - 1], h[k + W] - h[k - W]) / 2
      g[k] *= 1 - ease(0.7, 1.3, slope)
    }
    for (let k = 0; k < W * D; k++) h[k] += g[k]
    fs.writeFileSync(stash + '.h', new Uint8Array(H)); fs.writeFileSync(stash + '.p', p); fs.writeFileSync(stash + '.k', shore)
    tiles.clear(); shared.push({ H, P, K, W, D }); say('terrain ready', W, D)
  }
  // Lighter geometry of the same scan, for the moment the mountains rise.
  // Keeping part of each cell's highest point lets slender summits survive.
  fs.mkdirSync(outDir, { recursive: true })
  if (!moving) shared.forEach(({ H, W, D }, q) => {
    const h = new Float32Array(H), cols = 768, rows = 384, coarse = new Uint16Array(cols * rows), rx = W / cols / 2, rz = D / rows / 2
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = (i / (cols - 1)) * (W - 1), y = (j / (rows - 1)) * (D - 1); let top = -60, sum = 0, n = 0
      for (let b = -rz; b <= rz; b += 2) for (let a = -rx; a <= rx; a += 2) { const v = h[Math.max(0, Math.min(D - 1, Math.round(y + b))) * W + Math.max(0, Math.min(W - 1, Math.round(x + a)))]; top = Math.max(top, v); sum += v; n++ }
      coarse[j * cols + i] = Math.round((Math.max(-60, 0.45 * top + (0.55 * sum) / n) + 60) * 40)
    }
    fs.writeFileSync(`${outDir}/${['odle', 'lang'][q]}.bin`, Buffer.from(coarse.buffer))
  })
  const rocks = []
  for (const name of ['rock_face', 'rock_face_03', 'cliff_side']) {
    const { data } = await sharp(`${rockDir}/${name}.jpg`).resize(1024, 1024).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    let mean = 0; for (let i = 1; i < data.length; i += 3) mean += data[i]; mean /= data.length / 3
    const b = new Uint8Array(new SharedArrayBuffer(data.length)); for (let i = 0; i < data.length; i++) b[i] = Math.max(0, Math.min(255, (data[i] / mean) * 118)); rocks.push(b.buffer)
  }
  const keys = moving ? ['nx','ny','a','first','left','right','last','ma','mb','valid'] : ['r', 'g', 'b', 'a', 'd', 's', 'm', 'o'], out = Object.fromEntries(keys.map((k) => [k, new SharedArrayBuffer(width * rows * (moving && keys.indexOf(k)>=3?1:4))]))
  const [A, B] = only ? only.split(',').map((x) => Math.round(Number(x) * width)) : [0, width]
  let next = A, count = 0
  await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve, reject) => {
    // Interleaved bands keep the work even between the middle and the edges.
    const run = () => {
      if (next >= B) return resolve()
      const from = next; next = Math.min(B, next + 64)
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { shared, from, to: next, width, rows, rocks, out } })
      worker.on('error', reject); worker.on('message', (m) => { if (m === 'done') { count++; if(count%16===0)say(count,'bands'); run() } })
    }
    run()
  })))
  say('traced', count, 'bands')
  const f = Object.fromEntries(keys.map((k) => [k, new Float32Array(out[k])])), n = width * rows
  if(moving){
    for(const key of keys) fs.writeFileSync(outDir+'/'+key+'.raw',Buffer.from(out[key]))
    let total=0,two=0
    for(let i=0;i<n/4;i++)if(f.valid[i]){total++;if(f.right[i]>f.left[i])two++}
    say({total,two,share:two/total})
    await pack(sharp,f,width,rows,outDir,say)
    process.exit(0)
  }
  // Extend colours above the skyline so that its edge has no dark fringe.
  for (let x = 0; x < width; x++) {
    let last = -1
    for (let y = 0; y < rows; y++) {
      const k = y * width + x
      if (f.a[k] > 0) { for (const q of ['r', 'g', 'b', 's', 'm', 'o']) f[q][k] = Math.min(f[q][k] / f.a[k], 1.2); last = k }
      else if (last >= 0) for (const q of ['r', 'g', 'b', 's', 'm', 'o', 'd']) f[q][k] = f[q][last]
    }
  }
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))), flip = (k) => (rows - 1 - Math.floor(k / width)) * width + (k % width)
  const colour = Buffer.alloc(n * 4), sun = Buffer.alloc(n), low = [Buffer.alloc(n), Buffer.alloc(n), Buffer.alloc(n)]
  for (let k = 0; k < n; k++) {
    const q = flip(k)
    colour[q * 4] = byte(f.r[k] ** (1 / 2.2)); colour[q * 4 + 1] = byte(f.g[k] ** (1 / 2.2)); colour[q * 4 + 2] = byte(f.b[k] ** (1 / 2.2)); colour[q * 4 + 3] = byte(f.a[k])
    sun[q] = byte(Math.sqrt(Math.min(1, f.s[k]))); low[0][q] = byte(Math.sqrt(f.o[k])); low[1][q] = byte(Math.sqrt(Math.min(1, f.m[k]))); low[2][q] = byte(Math.log(Math.max(1500, f.d[k]) / 1500) / Math.log(14))
  }
  fs.mkdirSync(outDir, { recursive: true })
  const raw = (c) => ({ raw: { width, height: rows, channels: c } })
  await sharp(colour, raw(4)).webp({ quality: 90, alphaQuality: 92, smartSubsample: true, effort: 5 }).toFile(`${outDir}/colour.webp`)
  await sharp(sun, raw(1)).webp({ quality: 86, effort: 5 }).toFile(`${outDir}/sun.webp`)
  // Phones get half the width.
  await sharp(colour, raw(4)).resize(width / 2, rows / 2).webp({ quality: 80, alphaQuality: 90, effort: 5 }).toFile(`${outDir}/colour-small.webp`)
  await sharp(sun, raw(1)).resize(width / 2, rows / 2).webp({ quality: 82, effort: 5 }).toFile(`${outDir}/sun-small.webp`)
  const half = [width / 2, rows / 2]
  const strips = await Promise.all(low.map((b) => sharp(b, raw(1)).resize(...half).raw().toBuffer()))
  await sharp(Buffer.concat(strips.map((b) => b.length === half[0] * half[1] ? b : Buffer.from(b.filter((_, i) => i % (b.length / half[0] / half[1]) === 0)))), { raw: { width: half[0], height: half[1] * 3, channels: 1 } }).webp({ quality: 86, effort: 5 }).toFile(`${outDir}/sky.webp`)
  await openness(sharp, outDir)
  await sharp(low[2], raw(1)).resize(width / 4, rows / 4).toColourspace('b-w').webp({ lossless: true, effort: 6 }).toFile(`${outDir}/far.webp`)
  // A plain lit preview for judging the bake.
  const look = Buffer.alloc(n * 3)
  for (let k = 0; k < n; k++) { const q = flip(k) * 3, sky = [0.36, 0.52, 0.80]; ['r', 'g', 'b'].forEach((c, i) => {
    let v = f[c][k] * ([3.6, 3.25, 2.7][i] * f.s[k] + sky[i] * 0.8 * f.o[k]); const h = 1 - Math.exp(-f.d[k] * 0.000035); v = v * (1 - h) + [0.55, 0.68, 0.85][i] * h
    v = v * f.a[k] + [0.22, 0.42, 0.75][i] * (1 - f.a[k]); look[q + i] = byte(Math.min(1, v * 1.05 / (1 + 0.25 * v)) ** (1 / 2.2)) }) }
  await sharp(look, raw(3)).jpeg({ quality: 92 }).toFile(`${outDir}/preview.jpg`)
  fs.writeFileSync(`${outDir}/size.json`, JSON.stringify({ width, rows, spread: SPREAD, low: LOW, high: HIGH }))
  for (const x of ['colour.webp', 'sun.webp', 'sky.webp']) say(x, (fs.statSync(`${outDir}/${x}`).size / 1024) | 0, 'KB', width, rows)
}

// Push the centres of real gaps up a pyramid, then interpolate back down.
// A wide gap has more influence than a momentary grazing intersection.
function spread(values, weights, w, h) {
  if (w*h===1) return
  const W=Math.ceil(w/2), H=Math.ceil(h/2)
  const v=new Float32Array(W*H), m=new Float32Array(W*H)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,j=(y>>1)*W+(x>>1)
    v[j]+=weights[i]*values[i]
    m[j]+=weights[i]
  }
  for(let i=0;i<v.length;i++) v[i]=m[i]?v[i]/m[i]:.5
  spread(v,m,W,H)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    if(weights[i])continue
    const u=Math.max(0,x*.5-.25), t=Math.max(0,y*.5-.25)
    const a=u|0,b=t|0,c=Math.min(a+1,W-1),d=Math.min(b+1,H-1)
    values[i]=(v[b*W+a]*(1-u+a)+v[b*W+c]*(u-a))*(1-t+b)+(v[d*W+a]*(1-u+a)+v[d*W+c]*(u-a))*(t-b)
  }
}

async function pack(sharp,f,width,rows,outDir,say){
  const w=width/2,h=rows/2,n=w*h
  const centres=new Float32Array(n),weights=new Float32Array(n)
  for(let i=0;i<n;i++){
    centres[i]=(f.left[i]+f.right[i])*.5
    weights[i]=f.right[i]-f.left[i]
  }
  spread(centres,weights,w,h)
  for(let pass=0;pass<18;pass++)for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x
    if(!weights[i]&&f.valid[i])centres[i]=(centres[i-1]+centres[i+1]+centres[i-w]+centres[i+w])*.25
  }
  for(let i=0;i<n;i++)if(!weights[i])
    f.left[i]=f.right[i]=Math.min(f.last[i],Math.max(f.first[i],centres[i]))
  const light=Buffer.alloc(n*6,128),normal=Buffer.alloc(n*8,128)
  function planes(buffer,W,H,mask,fields){
    for(let x=0;x<W;x++){
      let last=-1
      for(let y=0;y<H;y++){
        const k=y*W+x, j=(H-1-y)*W+x
        if(mask[k])last=k
        if(last<0||k-last>W*6)continue
        for(let p=0;p<fields.length;p++){
          const val=fields[p][last]
          buffer[j+p*W*H]=Math.round(255*(fields.length===2?.5+.5*val/mask[last]:val))
        }
      }
    }
  }
  planes(normal,width,rows,f.a,[f.nx,f.ny])
  planes(light,w,h,f.valid,[f.first,f.left,f.right,f.last,f.ma,f.mb])
  async function encode(name,buffer,W,H,N,quality,small){
    const raw={width:W,height:H,channels:1}
    if(small){
      const strips=[]
      for(let p=0;p<N;p++) strips.push(await sharp(buffer.subarray(p*W*H,(p+1)*W*H),{raw}).resize(W/2,H/2,{kernel:'linear'}).greyscale().raw().toBuffer())
      buffer=Buffer.concat(strips)
      W/=2;H/=2
    }
    const file=outDir+'/'+name+(small?'-small':'')+'.webp'
    const coded=Buffer.from(buffer)
    if(N===6 && quality===100)for(let i=0;i<coded.length;i++)coded[i]=Math.round(buffer[i]/3)*3
    const data=await sharp(coded,{raw:{width:W,height:H*N,channels:1}}).webp({quality,effort:5,lossless:quality===100}).toBuffer()
    const decoded=await sharp(data).greyscale().raw().toBuffer()
    let err=0,ok=0,total=0
    const hist=new Uint32Array(256)
    for(let i=0;i<buffer.length;i++){
      const j=i%(W*H), k=(H-1-Math.floor(j/W))*W+j%W
      if(!(N===6?f.valid:f.a)[small?4*W*Math.floor(k/W)+2*(k%W):k])continue
      const e=Math.abs(decoded[i]-buffer[i])
      hist[e]++;err+=e;total++;if(e<=1)ok++
    }
    let p=0,s=hist[0]
    while(s<.95*total)s+=hist[++p]
    fs.writeFileSync(file,data)
    say(name,small?'small':'full',quality,data.length,'within 1', (100*ok/total).toFixed(2),'MAE',(err/total).toFixed(2),'p95',p)
  }
  const q=Number(process.env.LIGHT||100),r=Number(process.env.NORMAL||78)
  await encode('light',light,w,h,6,q,false)
  await encode('light',light,w,h,6,q,true)
  await encode('normal',normal,width,rows,2,r,false)
  await encode('normal',normal,width,rows,2,r,true)
}

async function previews(sharp,out){
  const dir=fileURLToPath(new URL('../public/range/',import.meta.url))
  const w=4096,h=540,n=w*h
  const grey=(file)=>sharp(file).greyscale().raw().toBuffer()
  const colour=await sharp(dir+'colour.webp').resize(w,h).ensureAlpha().raw().toBuffer()
  const sky=await grey(dir+'sky.webp'), old=await grey(dir+'sun.webp')
  const light=await grey(out+'/light.webp'), normal=await grey(out+'/normal.webp')
  const sheets=[]
  for(const s of [.12,.25,.38,.5,.62,.75,.88,.96,.384,-1]){
    const [dx,dy,dz]=sunAt(turnAt(s),[])
    const image=Buffer.alloc(n*3)
    for(let x=0;x<w;x++){
      const az=((x+.5)*2/w-1)*SPREAD
      const right=dx*Math.cos(az)+dz*Math.sin(az), toward=dz*Math.cos(az)-dx*Math.sin(az)
      for(let y=0;y<h;y++){
        const k=y*w+x,a=light[k]/255,b=light[k+3*n]/255,l=light[k+n]/255,r=light[k+2*n]/255
        const lit=(ease(a-.006,a+.006,s)-ease(b-.006,b+.006,s))*(1-ease(l-.006,l+.006,s)+ease(r-.006,r+.006,s))
        let direct=0
        for(let j=0;j<4;j++){
          const p=4*y*w+2*x+(j&1)+(j>>1)*2*w
          const u=normal[p]/127.5-1,v=normal[p+4*n]/127.5-1
          direct+=.25*(s<0?(old[p]/255)**2:lit*Math.max(0,right*u+dy*v+toward*Math.sqrt(Math.max(0,1-u*u-v*v))))
        }
        const alpha=colour[k*4+3]/255
        for(let c=0;c<3;c++){
          const ambient=[.28,.42,.68][c]*(sky[k]/255)**2
          const value=(colour[k*4+c]/255)**2.2*(ambient+direct*[3.6,3.25,2.7][c])
          image[k*3+c]=255*(alpha*value/(1+value)+(1-alpha)*[.22,.42,.75][c])**(1/2.2)
        }
      }
    }
    const pic=sharp(image,{raw:{width:w,height:h,channels:3}})
    await pic.clone().jpeg({quality:94}).toFile(out+'/'+(s<0?'old':s)+'.jpg')
    sheets.push({input:await pic.resize(1056,139).png().toBuffer(),left:0,top:sheets.length*140})
  }
  await sharp({create:{width:1056,height:1400,channels:3,background:'white'}}).composite(sheets).jpeg({quality:95}).toFile(out+'/sheet.jpg')
}

// The shader reads red. Preserve even the old WebP decoder's rounding.
async function openness(sharp, folder) {
  const image = sharp(folder + '/sky.webp')
  const { width, height } = await image.metadata()
  if (height % 3) throw Error('Expected three equal sky planes')
  const plane = { left: 0, top: 0, width, height: height / 3 }
  const pixels = await image.extract(plane).extractChannel(0).raw().toBuffer()
  const data = await sharp(pixels, { raw: { width, height: plane.height, channels: 1 } })
    .webp({ lossless: true, effort: 6 }).toBuffer()
  const check = await sharp(data).extractChannel(0).raw().toBuffer()
  if (!pixels.equals(check)) throw Error('Openness changed during encoding')
  fs.writeFileSync(folder + '/sky-open.webp', data)
  console.log(width, plane.height, pixels.length, 'identical red samples,', data.length, 'bytes')
}
