import { MotionButton, type MotionProps } from './DriftControls'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import './letter.css'

type Props = MotionProps & {
  support: React.ReactNode
  calm: boolean
  close: () => void
  stage: (n: number, rect?: DOMRect, done?: () => void, sink?: boolean) => void
  trace: (u: number, v: number, tap: boolean) => void
  steer: (x: number) => void
  accent: (x: number) => void
  sound: boolean
  toggle: () => void
}
export function Letter({
  paused,
  onPause,
  support,
  calm,
  close,
  stage,
  trace,
  steer,
  accent,
  sound,
  toggle,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [chapter, set] = useState(1)
  // The boat can sail away, or be let down gently into the water.
  const [sinking, sink] = useState(false)
  const sheet = useRef<DOMRect>()
  const [covering, cover] = useState(false)
  const lane = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const folding = useRef<Animation>()
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    const clear = () => el.querySelector('form')?.reset()
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      clear()
      folding.current?.cancel()
      el.close()
    }
  }, [])
  useEffect(() => {
    if (paused) folding.current?.pause()
    else folding.current?.play()
  }, [paused])
  useEffect(() => {
    stage(
      chapter,
      sheet.current,
      chapter === 2 ? () => set(3) : chapter === 4 ? () => set(5) : undefined,
      sinking,
    )
    heading.current?.focus({ preventScroll: true })
  }, [chapter, stage, sinking])
  useEffect(() => {
    const viewport = window.visualViewport
    const fit = () => {
      const el = dialog.current
      if (!el || !viewport || viewport.scale !== 1) return
      el.style.height = viewport.height + 'px'
      el.style.top = viewport.offsetTop + 'px'
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    return () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
    }
  }, [])
  function guide(x: number) {
    lane.current = Math.max(-1, Math.min(1, x))
    steer(lane.current)
  }
  return (
    <dialog
      ref={dialog}
      className="letter"
      data-calm={calm}
      data-part={chapter}
      aria-labelledby="letter-title"
      onCancel={close}
      onKeyDown={(e) => {
        if (chapter === 3 && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault()
          e.stopPropagation()
          guide(lane.current + (e.key === 'ArrowLeft' ? -0.25 : 0.25))
          accent(0.5 + lane.current * 0.4)
        }
      }}
    >
      {support}
      {chapter !== 5 && (
        <div className="letterTop">
          <button onClick={close}>← Back to shore</button>
          <MotionButton paused={paused} onPause={onPause} />
          <button onClick={toggle}>Sound {sound ? 'on' : 'off'}</button>
        </div>
      )}
      <div className="verse" key={chapter}>
        <h2 aria-live="polite" id="letter-title" tabIndex={-1} ref={heading}>
          {chapter === 1 ? (
            <>
              What can the sea <em>carry?</em>
            </>
          ) : chapter === 2 ? (
            'Folding your boat'
          ) : chapter === 3 ? (
            'Your boat is on the water'
          ) : chapter === 4 ? (
            sinking ? 'Going under' : 'Sailing away'
          ) : sinking ? (
            'The sea has taken it'
          ) : (
            'Your boat has sailed on'
          )}
        </h2>
        {chapter === 1 && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (covering) return
              const form = e.currentTarget
              const field = form.querySelector('textarea')!
              field.readOnly = true
              field.blur()
              const finish = () => {
                form.reset()
                if (!form.isConnected) return
                sheet.current = form.querySelector('.writing')!.getBoundingClientRect()
                if (!calm && dialog.current && sheet.current) {
                  const { left, top, width, height } = sheet.current
                  const bridge = document.createElement('span')
                  Object.assign(bridge.style, {
                    position: 'fixed',
                    left: left + 'px',
                    top: top + 'px',
                    width: width + 'px',
                    height: height + 'px',
                    pointerEvents: 'none',
                    background: 'linear-gradient(#f6eedb,#efe3cb)',
                  })
                  dialog.current.append(bridge)
                  bridge
                    .animate([{ opacity: 1 }, { opacity: 0 }], 320)
                    .finished.finally(() => bridge.remove())
                }
                lane.current = 0
                cover(false)
                set(calm ? 3 : 2)
              }
              if (calm || !form.animate) {
                finish()
                return
              }
              cover(true)
              accent(0.4)
              const fold = form.querySelector('.flap')!.animate(
                [
                  { transform: 'rotateX(0deg)', filter: 'brightness(1)' },
                  { transform: 'rotateX(-90deg)', filter: 'brightness(.76)', offset: 0.48 },
                  { transform: 'rotateX(-180deg)', filter: 'brightness(1)' },
                ],
                { duration: 850, easing: 'cubic-bezier(.4,.04,.28,1)', fill: 'forwards' },
              )
              folding.current = fold
              fold.finished.then(
                () => {
                  folding.current = undefined
                  finish()
                },
                () => form.reset(),
              )
            }}
            data-covering={covering}
          >
            <label className="note">
              <span className="flap" aria-hidden="true" />
              <span className="writing">
                <textarea
                  aria-label="A private thought"
                  spellCheck={false}
                  autoComplete="off"
                  autoCorrect="off"
                  maxLength={180}
                  placeholder="A thought to set down…"
                />
              </span>
            </label>
            <p>Leave it blank if you like. Your words clear on fold or exit.</p>
            <button className="primary" disabled={covering} type="submit">
              Fold a paper boat <span>↗</span>
            </button>
          </form>
        )}
        {chapter === 3 && <p>Drag across the water or use ← → to steer.</p>}
      </div>
      {chapter === 3 && (
        <div
          className="steering"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            guide((e.clientX / innerWidth) * 2 - 1)
            trace(e.clientX / innerWidth, 1 - e.clientY / innerHeight, true)
            accent(e.clientX / innerWidth)
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              trace(e.clientX / innerWidth, 1 - e.clientY / innerHeight, false)
              guide((e.clientX / innerWidth) * 2 - 1)
            }
          }}
        />
      )}
      <div className="letterEnd">
        {(chapter === 2 || chapter === 4) && (
          <button onClick={() => set(chapter + 1)}>Skip animation</button>
        )}
        {chapter === 3 && (
          <button
            className="primary"
            onClick={() => {
              accent(0.65)
              sink(false)
              set(calm ? 5 : 4)
            }}
          >
            Let it sail <span>→</span>
          </button>
        )}
        {chapter === 3 && (
          <button
            onClick={() => {
              accent(0.3)
              sink(true)
              set(calm ? 5 : 4)
            }}
          >
            Let it sink <span>↓</span>
          </button>
        )}
        {chapter === 5 && (
          <>
            <button
              onClick={() => {
                guide(0)
                sink(false)
                set(1)
              }}
            >
              Fold another
            </button>
            <button onClick={close}>Return to shore</button>
          </>
        )}
      </div>
    </dialog>
  )
}
