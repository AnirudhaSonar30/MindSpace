import { Cartography } from './Cartography'
import { useEffect, useRef, useState } from 'react'
import { stops } from './ocean/route'

// Nested depth contours for an imaginary inlet. Use a fixed seed so that
// the curves remain aligned as the viewport changes and the chart reopens.
function contours() {
  const paths: string[] = []
  for (const [x, y, width, height, tilt] of [
    [110, 365, 286, 140, -0.38],
    [830, 0, 395, 122, 0.32],
    [972, 575, 360, 279, -0.17],
    [61, -50, 280, 101, 0.26],
    [431, 231, 140, 59, 0.2],
  ]) {
    for (let j = 2; j <= 30; j++) {
      let d = ''
      for (let i = 0; i <= 145; i++) {
        const t = (i * Math.PI) / 72
        const r =
          (j / 21) *
          (1 +
            0.13 * Math.sin(3 * t + x) +
            0.08 * Math.sin(5 * t + y + j * 0.035) +
            0.021 * Math.cos(17 * t + j * 0.17) +
            0.009 * Math.sin(31 * t))
        const a = width * r * Math.cos(t),
          b = height * r * Math.sin(t)
        d +=
          (i ? 'L' : 'M') +
          Math.round(x + a * Math.cos(tilt) - b * Math.sin(tilt)) +
          ' ' +
          Math.round(y + a * Math.sin(tilt) + b * Math.cos(tilt))
      }
      paths.push(d)
    }
  }
  return paths
}
let rings: string[] | undefined
export function Chart({
  support,
  active,
  night,
  close,
  select,
}: {
  support: React.ReactNode
  active: number
  night: boolean
  close: () => void
  select: (i: number) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [spot, focus] = useState(active)
  const location = stops[spot]
  const lines = (rings ??= contours())
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog className="chart" ref={ref} aria-labelledby="chartTitle" onCancel={close}>
      <div className="chartHeading">
        <h2 id="chartTitle">
          Ocean <em>atlas</em>
        </h2>
        <button aria-label="Close atlas" className="circle" onClick={close}>
          ×
        </button>
      </div>
      {support}
      <div className="atlasBody">
        <div className="chartPlot">
          <svg viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
            {lines.map((d, i) => (
              <path
                d={d + 'Z'}
                key={i}
                strokeWidth={i % 5 ? 1 : 1.5}
                strokeOpacity={i % 5 ? 0.125 : 0.36}
                fill={i % 29 < 7 ? '#f8db99' : '#4eccc1'}
                fillOpacity={i % 29 < 7 ? 0.067 : 0.014}
              />
            ))}
            <Cartography />
            <path
              className="route"
              d="M120 102 C200 100 221 180 320 180 S450 114 580 144 S855 194 790 276 S673 331 570 408 S372 503 240 480"
            />
          </svg>
          <div
            aria-hidden="true"
            className="beacon"
            style={{ left: location.x + '%', top: location.y + '%' }}
          />
          {stops.map((stop, i) => (
            <button
              key={stop.name}
              className="pin"
              aria-label={stop.name}
              aria-pressed={i === spot}
              style={{ left: stop.x + '%', top: stop.y + '%', '--stop': i } as React.CSSProperties}
              onClick={() => focus(i)}
              onFocus={() => focus(i)}
            >
              <span>0{i + 1}</span>
              <b>{night && i === 0 ? 'Moonlight' : stop.name}</b>
            </button>
          ))}
        </div>
        <div className="detail" aria-live="polite">
          <img
            key={spot}
            src={import.meta.env.BASE_URL + 'atlas/' + (night ? 'night' : 'day') + spot + '.webp'}
            alt=""
          />
          <div>
            <small>0{spot + 1} &nbsp;/&nbsp; 06</small>
            <h3>{night && spot === 0 ? 'Moonlight' : location.name}</h3>
            <p>
              {night && spot === 0
                ? 'Moonlit water glows as plankton catch the waves'
                : location.description}
              .
            </p>
          </div>
          <button className="primary" onClick={() => select(spot)}>
            Go here <span>↗</span>
          </button>
        </div>
      </div>
    </dialog>
  )
}
