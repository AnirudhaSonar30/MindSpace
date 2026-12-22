// Puts the baked reef fish into one file.  node fish.mjs <baked folder> <public/life>
// Each fish was photographed from both sides by tools/fish-bake.js. Colour and
// surface direction share one layout: left side above, right side below.
// The direction map is in the fish's own space: +X its left, +Y up, +Z nose.
// Scans: ffish.asia / floraZia.com, CC0.
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { meshopt, unpartition } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { readFileSync, statSync } from 'node:fs'
const [, , from, to] = process.argv
const fish = 'parrotfish boarfish snapper stripey scad puffer yellowtail perch goatfish wrasse sardine trevally rainbow sunrise sweetlips'.split(' ')
await MeshoptEncoder.ready
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('fish')
doc.createExtension(EXTTextureWebP).setRequired(true)
// Empty pixels take the colour of the nearest filled one, so edges never darken.
async function spread(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), { width: w, height: h } = info
  const queue = new Int32Array(w * h), done = new Uint8Array(w * h)
  let head = 0, tail = 0
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 250) { done[i] = 1; queue[tail++] = i }
  while (head < tail) {
    const i = queue[head++], x = i % w
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !done[j]) { done[j] = 1; data.copyWithin(j * 4, i * 4, i * 4 + 3); queue[tail++] = j }
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).removeAlpha().png().toBuffer()
}
async function pair(name, kind, size, quality) {
  const [a, b] = await Promise.all(['left', 'right'].map((s) => spread(`${from}/${name}-${s}${kind}.png`)))
  const whole = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#000' } }).composite([{ input: a, top: 0, left: 0 }, { input: b, top: 512, left: 0 }]).png().toBuffer()
  return sharp(whole).resize(size, size).webp({ quality, effort: 6, smartSubsample: true }).toBuffer()
}
for (const name of fish) {
  const baked = JSON.parse(readFileSync(`${from}/${name}.json`, 'utf8'))
  const texture = (kind, image) => doc.createTexture(`${name}-${kind}`).setImage(image).setMimeType('image/webp')
  const look = doc.createMaterial(name).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true)
    .setBaseColorTexture(texture('colour', await pair(name, '', 640, 80))).setNormalTexture(texture('direction', await pair(name, 'N', 448, 82)))
  for (const [tag, part] of [['', baked.near], ['-far', baked.far]]) {
    const put = (type, list) => doc.createAccessor().setType(type).setArray(new Float32Array(list)).setBuffer(buffer)
    const shape = doc.createPrimitive().setMaterial(look).setAttribute('POSITION', put('VEC3', part.V)).setAttribute('NORMAL', put('VEC3', part.N)).setAttribute('TEXCOORD_0', put('VEC2', part.U))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(part.J)).setBuffer(buffer))
    scene.addChild(doc.createNode(name + tag).setMesh(doc.createMesh(name + tag).addPrimitive(shape)))
  }
}
await doc.transform(unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${to}/fish.glb`, doc)
console.log(fish.length, 'fish', Math.round(statSync(`${to}/fish.glb`).size / 1000), 'KB')
