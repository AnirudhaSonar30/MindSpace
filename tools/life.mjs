// Prepares the three large animals: keeps skeleton and swim cycle, drops what is
// not needed, and compresses. Run in a folder with @gltf-transform, sharp and meshoptimizer:
//   node life.mjs <folder with the original .glb files> <public/life>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, resample, textureCompress, meshopt, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { mkdirSync, statSync } from 'node:fs'
const [, , from, to] = process.argv
// DigitalLife3D, University of Massachusetts Amherst. CC BY-NC 4.0.
const animals = [
  { name: 'manta', id: '7dfe925693d24f7395ea8166c3de042c' },
  { name: 'turtle', id: 'c90a930f8b2a4cc8bc516742a0df01d9' },
  { name: 'whale', id: '3bddfdfafc6c43758df9b94bc9e0fe9e' },
]
mkdirSync(to, { recursive: true })
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
for (const { name, id } of animals) {
  const doc = await io.read(`${from}/${id}.glb`)
  for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
    for (const key of ['TANGENT', 'TEXCOORD_1', 'TEXCOORD_2']) part.setAttribute(key, null)
    // The manta carries one broken shape key, hundreds of metres wide. It would ruin the compression.
    for (const target of part.listTargets()) part.removeTarget(target)
  }
  for (const mesh of doc.getRoot().listMeshes()) mesh.setWeights([])
  for (const node of doc.getRoot().listNodes()) node.setWeights([])
  for (const clip of doc.getRoot().listAnimations()) for (const channel of clip.listChannels()) if (channel.getTargetPath() === 'weights') channel.dispose()
  await doc.transform(dedup(), weld(), resample(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  await io.write(`${to}/${name}.glb`, doc)
  console.log(name, Math.round(statSync(`${to}/${name}.glb`).size / 1000), 'KB')
}
