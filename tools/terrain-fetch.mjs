// node tools/terrain-fetch.mjs <out folder> <west> <south> <east> <north> [photo year=2023]
// Fetches the South Tyrol tiles that tools/panorama.mjs reads, in UTM 32N
// (EPSG:25832) metres, 2 km to a tile:
//   d_E_N.tif  laser terrain model, 2.5 m, 800 x 800 float heights (WCS)
//   p_E_N.jpg  orthophoto, 1 m, 2000 x 2000 (WMS)
// Data: Autonome Provinz Bozen - Suedtirol, open data; the services state no
// fees and no access constraints. Tiles already on disk are kept.
import fs from 'node:fs'

const [, , out, ...rest] = process.argv
const [west, south, east, north] = rest.slice(0, 4).map(Number)
const year = rest[4] ?? '2023'
if (!out || [west, south, east, north].some((v) => !Number.isFinite(v))) {
  console.log('usage: node tools/terrain-fetch.mjs <out> <west> <south> <east> <north> [year]')
  process.exit(1)
}
fs.mkdirSync(out, { recursive: true })

const WCS = 'https://geoservices9.civis.bz.it/geoserver/ows'
const WMS = 'https://geoservices.buergernetz.bz.it/mapproxy/ows'
const T = 2000

async function save(url, file, check) {
  if (fs.existsSync(file)) return 'kept'
  for (let tries = 0; tries < 3; tries++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000) })
      const b = Buffer.from(await r.arrayBuffer())
      if (!r.ok || !check(b)) throw new Error(`${r.status} ${b.subarray(0, 120).toString()}`)
      fs.writeFileSync(file + '.part', b)
      fs.renameSync(file + '.part', file)
      return 'fetched'
    } catch (e) {
      if (tries === 2) return 'failed: ' + e.message
      await new Promise((ok) => setTimeout(ok, 2000 * (tries + 1)))
    }
  }
}

const tiff = (b) => (b[0] === 0x49 || b[0] === 0x4d) && b.length > 800 * 800 * 4
const jpeg = (b) => b[0] === 0xff && b[1] === 0xd8

const keys = []
for (let n = Math.floor(south / T) * T; n < north; n += T)
  for (let e = Math.floor(west / T) * T; e < east; e += T) keys.push([e, n])

let failed = 0
for (const [i, [e, n]] of keys.entries()) {
  const key = `${e}_${n}`
  // The model is sampled at cell centres: ask for exactly 800 cells of 2.5 m.
  const d = await save(
    `${WCS}?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=p_bz-Elevation__DigitalTerrainModel-2.5m` +
      `&subset=E(${e},${e + T})&subset=N(${n},${n + T})&format=image/tiff`,
    `${out}/d_${key}.tif`, tiff)
  const p = await save(
    `${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=p_bz-Orthoimagery:Aerial-${year}-RGB&styles=` +
      `&crs=EPSG:25832&bbox=${e},${n},${e + T},${n + T}&width=${T}&height=${T}&format=image/jpeg`,
    `${out}/p_${key}.jpg`, jpeg)
  if (d.startsWith('failed') || p.startsWith('failed')) failed++
  console.log(`${i + 1}/${keys.length} ${key} terrain ${d}, photo ${p}`)
}
process.exit(failed ? 1 : 0)
