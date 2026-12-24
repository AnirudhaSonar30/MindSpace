import { useEffect, useRef, useState } from 'react'

// A sand garden: drag to rake, tap to set down a smooth stone, and smooth it all
// away when you like. Nothing is scored, kept or sent; it is gone when it closes.
// Plain 2D drawing, so it costs little, and the ocean behind rests meanwhile.

const TINES = 5

function grain(width: number, height: number, scale: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const g = c.getContext('2d')!
  const fill = g.createLinearGradient(0, 0, width, height)
  fill.addColorStop(0, '#e9dcc3')
  fill.addColorStop(1, '#dccbab')
  g.fillStyle = fill
  g.fillRect(0, 0, width, height)
  // Fine grains, light and dark, and a few broad soft undulations.
  const img = g.getImageData(0, 0, width, height)
  const d = img.data
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 22
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n * 0.9
  }
  g.putImageData(img, 0, 0)
  g.globalAlpha = 0.05
  for (let i = 0; i < 9; i++) {
    const x = rand() * width, y = rand() * height, r = (120 + rand() * 260) * scale
    const blob = g.createRadialGradient(x, y, 0, x, y, r)
    blob.addColorStop(0, rand() > 0.5 ? '#fff6e4' : '#b9a27c')
    blob.addColorStop(1, 'transparent')
    g.fillStyle = blob
    g.fillRect(0, 0, width, height)
  }
  return c
}

type Stone = { x: number; y: number; r: number; tone: number; tilt: number }

export function SandGarden({ close, support }: { close: () => void; support: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sand = useRef<HTMLCanvasElement>(null)
  const top = useRef<HTMLCanvasElement>(null)
  const [stones, setStones] = useState<Stone[]>([])
  const [smoothing, setSmoothing] = useState(false)
  const base = useRef<HTMLCanvasElement>()
  const scale = useRef(1)

  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])

  // Size the sand to the screen once, at full sharpness.
  useEffect(() => {
    const c = sand.current!, t = top.current!
    const fit = () => {
      const ratio = Math.min(2, devicePixelRatio || 1)
      const w = Math.round(c.clientWidth * ratio), h = Math.round(c.clientHeight * ratio)
      if (c.width === w && c.height === h) return
      for (const k of [c, t]) {
        k.width = w
        k.height = h
      }
      scale.current = ratio
      base.current = grain(w, h, ratio)
      c.getContext('2d')!.drawImage(base.current, 0, 0)
      setStones((s) => [...s])
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])

  // Stones sit on their own layer, with a soft shadow and a little sheen.
  useEffect(() => {
    const t = top.current!, g = t.getContext('2d')!
    g.clearRect(0, 0, t.width, t.height)
    for (const s of stones) {
      g.save()
      g.translate(s.x, s.y)
      g.rotate(s.tilt)
      g.shadowColor = 'rgba(60,45,25,.35)'
      g.shadowBlur = s.r * 0.5
      g.shadowOffsetY = s.r * 0.18
      const body = g.createRadialGradient(-s.r * 0.35, -s.r * 0.4, s.r * 0.1, 0, 0, s.r * 1.15)
      const v = 150 + s.tone * 60
      body.addColorStop(0, `rgb(${v + 50},${v + 48},${v + 44})`)
      body.addColorStop(0.6, `rgb(${v},${v - 2},${v - 6})`)
      body.addColorStop(1, `rgb(${v - 55},${v - 57},${v - 60})`)
      g.fillStyle = body
      g.beginPath()
      g.ellipse(0, 0, s.r, s.r * 0.78, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }, [stones])

  // Raking: five tines, each groove a shadow, a lit edge and a pale floor.
  const last = useRef<{ x: number; y: number; nx: number; ny: number; moved: number } | null>(null)
  function at(e: React.PointerEvent) {
    const r = sand.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) * scale.current, y: (e.clientY - r.top) * scale.current }
  }
  function rake(x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) {
    const g = sand.current!.getContext('2d')!
    const k = scale.current, gap = 9 * k
    g.lineCap = 'round'
    for (const [dx, dy, colour, width] of [
      // Solid colours: overlapping see-through segments would bead the grooves.
      [0.9, 1.1, '#c9b48f', 3.4],
      [-0.8, -1, '#f3eadb', 2.2],
      [0, 0, '#d6c5a6', 2.2],
    ] as const) {
      g.strokeStyle = colour
      g.lineWidth = width * k
      g.beginPath()
      for (let i = 0; i < TINES; i++) {
        const o = (i - (TINES - 1) / 2) * gap
        g.moveTo(x0 + nx * o + dx * k, y0 + ny * o + dy * k)
        g.lineTo(x1 + nx * o + dx * k, y1 + ny * o + dy * k)
      }
      g.stroke()
    }
  }
  function down(e: React.PointerEvent) {
    if (smoothing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = at(e)
    last.current = { ...p, nx: 0, ny: 1, moved: 0 }
  }
  function move(e: React.PointerEvent) {
    const l = last.current
    if (!l) return
    const p = at(e)
    const dx = p.x - l.x, dy = p.y - l.y, len = Math.hypot(dx, dy)
    if (len < 2.5 * scale.current) return
    // The rake turns smoothly to stay across the way it is drawn.
    let nx = -dy / len, ny = dx / len
    if (l.moved && nx * l.nx + ny * l.ny < 0) {
      nx = -nx
      ny = -ny
    }
    nx = l.moved ? l.nx * 0.7 + nx * 0.3 : nx
    ny = l.moved ? l.ny * 0.7 + ny * 0.3 : ny
    const n = Math.hypot(nx, ny) || 1
    rake(l.x, l.y, p.x, p.y, nx / n, ny / n)
    last.current = { ...p, nx: nx / n, ny: ny / n, moved: l.moved + len }
  }
  function up(e: React.PointerEvent) {
    const l = last.current
    last.current = null
    if (!l || l.moved > 6 * scale.current) return
    // A tap: set down a stone, or lift the one under the finger.
    const p = at(e)
    setStones((s) => {
      const hit = s.findIndex((t) => Math.hypot(t.x - p.x, t.y - p.y) < t.r)
      if (hit >= 0) return s.filter((_, i) => i !== hit)
      if (s.length >= 9) return s
      const r = (22 + Math.random() * 20) * scale.current
      return [...s, { ...p, r, tone: Math.random(), tilt: Math.random() * Math.PI }]
    })
  }

  // Smoothing: a soft edge sweeps across and leaves the sand even again.
  function smooth() {
    const c = sand.current!, g = c.getContext('2d')!, b = base.current!
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      g.drawImage(b, 0, 0)
      return
    }
    setSmoothing(true)
    const start = performance.now(), span = 1600
    const step = (now: number) => {
      const f = Math.min(1, (now - start) / span)
      const e = f * f * (3 - 2 * f)
      const x = e * c.width
      g.drawImage(b, 0, 0, x, c.height, 0, 0, x, c.height)
      if (f < 1) requestAnimationFrame(step)
      else setSmoothing(false)
    }
    requestAnimationFrame(step)
  }

  // Keyboard: arrow keys rake from the middle, S smooths.
  const pen = useRef<{ x: number; y: number } | null>(null)
  function key(e: React.KeyboardEvent) {
    if (e.target !== sand.current) return
    const c = sand.current!
    pen.current ??= { x: c.width / 2, y: c.height / 2 }
    const step = 14 * scale.current, p = pen.current
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const d = dirs[e.key]
    if (!d) return
    e.preventDefault()
    const x = Math.max(0, Math.min(c.width, p.x + d[0] * step)), y = Math.max(0, Math.min(c.height, p.y + d[1] * step))
    rake(p.x, p.y, x, y, -d[1], d[0])
    pen.current = { x, y }
  }

  return (
    <dialog className="garden" ref={dialog} aria-labelledby="gardenTitle" onCancel={(e) => { e.preventDefault(); close() }}>
      <div className="gardenBed">
        <canvas
          ref={sand}
          className="sand"
          tabIndex={0}
          aria-label="Sand. Drag to rake lines, tap to place or lift a stone. With a keyboard, use the arrow keys to rake."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (last.current = null)}
          onKeyDown={key}
        />
        <canvas ref={top} className="stones" aria-hidden="true" />
      </div>
      <div className="gardenTop">
        <h2 id="gardenTitle">Sand garden</h2>
        <p>Drag to rake. Tap to place a stone.</p>
      </div>
      <div className="gardenActions">
        <button onClick={smooth} disabled={smoothing}>Smooth the sand</button>
        <button className="primary" onClick={close}>Back to the ocean</button>
      </div>
      {support}
    </dialog>
  )
}
