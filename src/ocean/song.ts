// Join the tail to the head, then wrap to the sample immediately following
// the overlap. Leave the first four seconds intact for the initial entrance.
export function tideLoop(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode) {
  const n = 4 * buffer.sampleRate
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 0.5 * i) / (n - 1),
        j = x.length - n + i
      x[j] = x[j] * Math.cos(a) + x[i] * Math.sin(a)
    }
  }
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  src.loopStart = 4
  src.connect(out)
  src.start()
}
