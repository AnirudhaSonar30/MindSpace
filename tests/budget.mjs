// Cold portrait phone, first opening, sound off. Charge binary assets at full
// size and HTML, JS and CSS at gzip transfer size. No browser cache assumed.
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const assets = readdirSync('dist/assets')
const entry = readFileSync('dist/index.html','utf8')
const groups = {
  shell: ['index.html','icon.svg','sw.js', ...assets.filter(n =>
    /\.woff2$/.test(n) || entry.includes('/assets/'+n)
  ).map(n => 'assets/'+n)],
  sky: ['sky/moon.webp','sky/stars.bin','sky/milkyway-small-phone.webp',
    ...['shape-small','clouds-small','colour-small','near'].map(n => 'earth/'+n+'-phone.webp')],
  range: ['odle-delta.bin','lang-delta.bin','colour-small.webp','light-small.webp','normal-small.webp','sky-open-phone.webp','far.webp'].map(n=>'range/'+n),
  garden: ['life/turtle.glb', ...['corals-phone.glb','rock-normal.webp','rock-colour.webp','sand-normal.webp','sand-colour.webp'].map(n=>'reef/'+n),
    ...assets.filter(n=>/^(terrain\.worker-|unpacker-).*\.js$/.test(n)).map(n=>'assets/'+n)],
  dive: ['reef/kit-a.glb','reef/kit-b.glb','reef/kit-c.glb','life/fish.glb','life/manta.glb','life/whale.glb'],
}
const sizes = {}
for (const [name, files] of Object.entries(groups)) {
  sizes[name] = files.reduce((sum,file)=>{
    const raw = readFileSync('dist/'+file)
    return sum + (/\.(js|css|html)$/.test(file) ? gzipSync(raw).length : raw.length)
  },0)
}
sizes.start = sizes.shell + sizes.sky + sizes.range + sizes.garden
console.table(sizes)
assert(sizes.shell < 1_000_000, 'Shell over 1 MB')
assert(sizes.start < 5_000_000, 'Opening over 5 MB')
