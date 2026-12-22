import assert from 'node:assert/strict'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { once } from 'node:events'
const rate = 32000
if (!isMainThread) {
  const { formation } = await import('../src/sound/formation.ts')
  const start = performance.now()
  const stems = formation(rate)
  const ms = performance.now() - start
  parentPort.postMessage(
    { ms, stems },
    stems.flat().map((x) => x.buffer),
  )
} else {
  const worker = new Worker(new URL(import.meta.url))
  const [{ ms, stems }] = await once(worker, 'message')
  const bytes = stems.flat().reduce((n, a) => n + a.byteLength, 0)
  assert(ms < 1500, `Render took ${ms} ms`)
  assert(bytes < 25e6)
  const levels = []
  let peak = 0
  const [a, b, c] = stems
  for (let start = 0; start < a[0].length; start += rate) {
    let power = 0,
      n = 0
    for (let i = start; i < Math.min(start + rate, a[0].length); i++)
      for (let k = 0; k < 2; k++) {
        const x = a[k][i] + b[k][i] + c[k][i]
        peak = Math.max(peak, Math.abs(x))
        power += x * x
        n++
      }
    levels.push((10 * Math.log10(power / n)).toFixed(1))
  }
  assert(20 * Math.log10(peak) < -3)
  for (const i of [3, 5]) {
    assert.notEqual(stems[i][0].length, stems[i + 1][0].length)
    for (const [loop] of stems.slice(i, i + 2)) assert(Math.abs(loop[0] - loop.at(-1)) < 0.003)
  }
  console.log('RMS dBFS', levels.join(' '))
  console.log(
    Math.round(ms),
    'ms',
    bytes,
    'bytes, peak',
    (20 * Math.log10(peak)).toFixed(2),
    'dBFS',
  )
}
