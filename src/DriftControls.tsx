import { useEffect, useRef } from 'react'
import { stops } from './ocean/route'

function timestamp(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function DriftControls({
  seconds,
  zone,
  frozen,
  freeze,
  seek,
}: {
  seconds: { current: number }
  zone: number
  frozen: boolean
  freeze: () => void
  seek: (value: number) => void
}) {
  const slider = useRef<HTMLInputElement>(null)
  const stamp = useRef<HTMLTimeElement>(null)
  useEffect(() => {
    const update = () => {
      const current = seconds.current % 96
      const input = slider.current
      if (!input || !stamp.current) return
      input.value = String(current)
      const label = timestamp(current)
      input.setAttribute('aria-valuetext', label + ' of 1:36')
      input.style.setProperty('--played', (current / 96) * 100 + '%')
      stamp.current.textContent = label
    }
    update()
    const timer = window.setInterval(update, 100)
    return () => clearInterval(timer)
  }, [seconds])
  return (
    <div className="transport" role="group" aria-label="Guided drift">
      <button onClick={freeze} aria-label={frozen ? 'Resume drift' : 'Pause drift'}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          {frozen ? (
            <path d="M3 2L14 8 3 14Z" fill="currentColor" />
          ) : (
            <path d="M5 2V14M11 2V14" strokeWidth="2.5" />
          )}
        </svg>
      </button>
      <div>
        <div className="driftLegend">
          <span>{zone === 0 ? 'Open water' : stops[zone].name}</span>
          <span>
            <time ref={stamp}>0:00</time> / 1:36
          </span>
        </div>
        <input
          ref={slider}
          type="range"
          aria-label="Drift position"
          min="0"
          max="95.99"
          step="0.1"
          defaultValue="0"
          onInput={(event) => seek(+event.currentTarget.value)}
          onTouchMove={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') e.stopPropagation()
          }}
        />
      </div>
    </div>
  )
}

export type MotionProps = { paused: boolean; onPause: () => void }
export function MotionButton({ paused, onPause }: MotionProps) {
  return (
    <button type="button" onClick={onPause} aria-label={paused ? 'Play motion' : 'Pause motion'}>
      {paused ? 'Play' : 'Pause'}
    </button>
  )
}
