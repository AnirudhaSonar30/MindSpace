// Bakes scanned corals and rocks into one small file for the reef.
// node tools/reef.mjs <scans folder> <rocks folder> <output folder>
// Needs @gltf-transform/{core,extensions,functions}, meshoptimizer, draco3dgltf
// and sharp, which are not site dependencies. Run it from a folder with them.
// Corals: Smithsonian Institution, National Museum of Natural History, CC0.
// Rocks and ground: Poly Haven, CC0. See public/reef/credits.txt.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
const need = createRequire(process.cwd() + '/')
const load = (name) => import(pathToFileURL(need.resolve(name)).href)
const { NodeIO, Document } = await load('@gltf-transform/core')
const { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } = await load('@gltf-transform/extensions')
const { weld, simplify, mergeDocuments, unpartition, quantize, reorder, prune, dedup } = await load('@gltf-transform/functions')
const { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } = await load('meshoptimizer')
const draco = (await load('draco3dgltf')).default, sharp = (await load('sharp')).default
const [, , scans, rocks, out] = process.argv
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready])
mkdirSync(out, { recursive: true })
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(), 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
})
// file, triangles near, triangles far, texture size
const list = [
  ['table', 'Acropora_diomedeae', 11000, 2600, 768], ['bouquet', 'Pocillopora_nobilis', 9500, 2400, 768],
  ['thicket', 'Acropora_schmitti', 9500, 2600, 768], ['brain', 'USNM_74947', 6500, 1200, 768],
  ['honeycomb', 'Favia_matthaii', 6500, 1200, 768], ['lettuce', 'Pavona_cactus', 10000, 2600, 768],
  ['scroll', 'Turbinaria_heronensis', 9000, 2200, 768], ['branch', 'Hydnophora_mayori', 11000, 2200, 768],
  ['lace', 'USNM_76340', 9000, 2600, 768], ['fan', 'Thesea_rubra', 11000, 2600, 768],
  ['mound', 'Porites_lobata_centralis', 5000, 900, 768], ['fingers', 'Pavona_maldivensis', 10000, 1800, 768],
  ['rock', 'namaqualand_boulder_05/m.gltf', 5000, 900, 768],
]
const all = new Document()
for (const [name, file, near, far, size] of list) {
  for (const [tag, count] of [['', near], ['-far', far]]) {
    const doc = await io.read(file.includes('/') ? `${rocks}/${file}` : `${scans}/${file}.glb`)
    const root = doc.getRoot(), mesh = root.listMeshes()[0], prim = mesh.listPrimitives()[0]
    const node = root.listNodes().find((n) => n.getMesh()), q = node.getWorldRotation()
    const total = prim.getIndices().getCount() / 3
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, count / total), error: tag ? 0.2 : 0.06 }))
    // Stand it upright, centre it on its base and make it one unit across.
    const p = prim.getAttribute('POSITION'), n = prim.getAttribute('NORMAL'), v = []
    const turn = ([x, y, z]) => {
      const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x)
      return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]
    }
    for (let i = 0; i < p.getCount(); i++) { p.setElement(i, turn(p.getElement(i, v))); if (n) n.setElement(i, turn(n.getElement(i, v))) }
    const lo = p.getMin([]), hi = p.getMax([]), s = 1 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
    for (let i = 0; i < p.getCount(); i++) { p.getElement(i, v); p.setElement(i, v.map((x, k) => (x - (lo[k] + hi[k]) / 2) * s)) }
    for (const k of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(k)) prim.setAttribute(k, null)
    const m = prim.getMaterial()
    if (tag) prim.setMaterial(null)
    else {
      const b = m.getBaseColorTexture(), nm = m.getNormalTexture(), o = m.getOcclusionTexture()
      // Occlusion travels in the red channel of a small map of its own use: alpha is avoided, it is costly in WebP.
      const shade = o ? await sharp(Buffer.from(o.getImage())).resize(size, size).extractChannel(0).raw().toBuffer() : null
      const { data } = await sharp(Buffer.from(b.getImage())).resize(size, size).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      if (shade) for (let i = 0; i < size * size; i++) for (let k = 0; k < 3; k++) data[i * 3 + k] *= Math.pow(shade[i] / 255, 0.7)
      b.setImage(await sharp(data, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 66, effort: 6 }).toBuffer()).setMimeType('image/webp')
      nm.setImage(await sharp(Buffer.from(nm.getImage())).resize(size, size).webp({ quality: 62, effort: 6 }).toBuffer()).setMimeType('image/webp')
      m.setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null)
    }
    node.setRotation([0, 0, 0, 1]).setScale([1, 1, 1]).setTranslation([0, 0, 0]).setName(name + tag)
    console.log(name + tag, prim.getIndices().getCount() / 3, p.getCount(), hi.map((x, k) => ((x - lo[k]) * s).toFixed(2)).join(' x '))
    await doc.transform(prune({ keepAttributes: true }))
    mergeDocuments(all, doc)
  }
}
for (const e of all.getRoot().listExtensionsUsed()) if (/draco/i.test(e.extensionName)) e.dispose()
const scenes = all.getRoot().listScenes()
for (const s of scenes.slice(1)) { for (const c of s.listChildren()) scenes[0].addChild(c); s.dispose() }
all.createExtension(EXTTextureWebP).setRequired(true)
all.createExtension(KHRMeshQuantization).setRequired(true)
all.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
await all.transform(unpartition(), dedup(), prune(), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8, quantizeTexcoord: 11 }))
await io.write(out + '/corals.glb', all)
for (const [from, to, q] of [['coral_mud_01_Diffuse', 'rock-colour', 72], ['coral_mud_01_nor_gl', 'rock-normal', 72], ['sand_03_Diffuse', 'sand-colour', 70], ['sand_03_nor_gl', 'sand-normal', 72]])
  await sharp(`${rocks}/${from}.jpg`).resize(768, 768).webp({ quality: q, effort: 6 }).toFile(`${out}/${to}.webp`)
