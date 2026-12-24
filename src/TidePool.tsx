import { useEffect, useRef, useState } from 'react'
import { tidePool, type Pool } from './pool/pool'
import { bells } from './pool/bells'

// The tide pool: touch the water and it rings. When you stop, raindrops keep
// it playing softly by itself. Nothing is scored, kept or sent.

export function TidePool({ close, support }: { close: () => void; support: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pool = useRef<Pool>()
  const chime = useRef<ReturnType<typeof bells>>()
  chime.current ??= bells()
  const [failed, fail] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const touches = useRef(0)

  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    try {
      pool.current = tidePool(canvas.current!, { reduced, ring: (x, s) => chime.current?.ring(x, s) })
    } catch {
      fail(true)
    }
    const fit = () => pool.current?.resize()
    addEventListener('resize', fit)
    return () => {
      removeEventListener('resize', fit)
      pool.current?.dispose()
      chime.current?.stop()
      d.close()
    }
  }, [])

  const trail = useRef<{ x: number; y: number; note: number } | null>(null)
  function at(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width / r.height }
  }
  function touch(x: number, y: number) {
    // The first touch is the gesture that allows sound.
    chime.current?.start()
    touches.current++
    canvas.current!.dataset.touches = String(touches.current)
    pool.current?.touched()
    pool.current?.drop(x, y, 0.9, 0.03)
    chime.current?.ring(x, 0.75)
  }
  function down(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = at(e)
    touch(p.x, p.y)
    trail.current = { x: p.x, y: p.y, note: performance.now() }
  }
  function move(e: React.PointerEvent) {
    const t = trail.current
    if (!t) return
    const p = at(e)
    pool.current?.touched()
    if (Math.hypot((p.x - t.x) * p.w, p.y - t.y) < 0.03) return
    pool.current?.drop(p.x, p.y, 0.32, 0.018)
    const now = performance.now()
    // A drawn line plays a quiet run of notes, never a flurry.
    if (now - t.note > 170) {
      chime.current?.ring(p.x, 0.32)
      t.note = now
    }
    trail.current = { x: p.x, y: p.y, note: t.note }
  }
  function key(e: React.KeyboardEvent) {
    if (e.target !== canvas.current || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    touch(0.15 + Math.random() * 0.7, 0.2 + Math.random() * 0.6)
  }

  return (
    <dialog className="pool" ref={dialog} aria-labelledby="poolTitle" onCancel={(e) => { e.preventDefault(); close() }}>
      <canvas
        ref={canvas}
        className="water"
        tabIndex={0}
        data-touches="0"
        aria-label="Clear shallow water. Touch it, or press Enter, to make a ripple and a soft note. Rest, and raindrops play by themselves."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (trail.current = null)}
        onPointerCancel={() => (trail.current = null)}
        onKeyDown={key}
      />
      {failed && <p className="poolFallback">The tide pool needs 3D graphics, which this browser can't offer right now.</p>}
      <div className="poolTop">
        <h2 id="poolTitle">Tide pool</h2>
        <p>Touch the water. Then rest, and let the rain play.</p>
      </div>
      <div className="poolActions">
        <button
          aria-pressed={!quiet}
          onClick={() => {
            const next = !quiet
            setQuiet(next)
            if (chime.current) chime.current.muted = next
          }}
        >
          {quiet ? 'Bells off' : 'Bells on'}
        </button>
        <button className="primary" onClick={close}>Back to the ocean</button>
      </div>
      {support}
    </dialog>
  )
}
