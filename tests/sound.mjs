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

if (isMainThread) {
  const { paperSounds } = await import('../src/ocean/harp.ts')
  // Capture the exact PCM handed to Web Audio. Stand in for the two decoded
  // recordings with deterministic noise so this also runs without an AAC codec.
  const output = {},
    played = []
  const ctx = {
    sampleRate: rate,
    createBuffer(channels, length, sampleRate) {
      assert.equal(channels, 1)
      const pcm = new Float32Array(length)
      return { sampleRate, getChannelData: () => pcm }
    },
    createBufferSource() {
      return {
        connect(node) {
          assert.equal(node, output)
        },
        start() {
          played.push(this.buffer.getChannelData(0))
        },
      }
    },
  }
  let seed = 123
  function recording(level) {
    const buffer = ctx.createBuffer(1, rate * 5, rate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++)
      data[i] = level * ((seed = (seed * 16807) % 2147483647) / 1073741824 - 1)
    return buffer
  }
  const sounds = paperSounds(ctx, output, recording(0.16))
  sounds.load(recording(0.035))
  sounds.cue('crease', 0)
  assert.equal(played.length, 0)
  function play(kind, strength, duration) {
    sounds.cue(kind, strength)
    assert.equal(played.length, 1)
    const pcm = played.pop()
    assert.equal(pcm.length, Math.round(rate * duration))
    let max = 0,
      energy = 0
    for (const v of pcm) {
      max = Math.max(max, Math.abs(v))
      energy += v * v
    }
    assert(max > 0.025 && max < 0.12, kind + ' peak ' + max)
    assert(Math.abs(pcm[0]) < 1e-6 && Math.abs(pcm.at(-1)) < 1e-6)
    assert(energy / pcm.length > 1e-6)
    console.log(kind, duration + 's', (20 * Math.log10(max)).toFixed(1), 'dBFS')
    return pcm
  }
  const folds = Array.from({ length: 9 }, () => play('crease', 0.52, 0.32))
  for (const [i, a] of folds.entries()) {
    for (const b of folds.slice(0, i)) {
      let aa = 0,
        bb = 0,
        ab = 0
      for (let j = 0; j < a.length; j++) {
        aa += a[j] * a[j]
        bb += b[j] * b[j]
        ab += a[j] * b[j]
      }
      assert(Math.abs(ab) / Math.sqrt(aa * bb) < 0.8, 'Repeated fold shape')
    }
  }
  play('contact', 0.85, 0.94)
  play('release', 0.6, 1.18)
  play('gone', 1, 2.6)
}
