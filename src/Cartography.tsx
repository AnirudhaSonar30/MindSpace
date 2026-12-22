import { memo } from 'react'

// Symbols are drawn in chart coordinates. Render together so switching
// destinations never restarts the currents.
export const Cartography = memo(function Cartography() {
  return (
    <g stroke="#c4efeb" strokeWidth="1.2">
      <defs>
        <g id="whale-symbol">
          <path
            fill="#12394a"
            d="M-67 3Q-62-16-24-15C-2-13 18 1 48-1Q52-14 63-21L60-1L66 18Q54 16 48 4C13 7-6 18-29 16Q-61 14-67 3Z"
          />
          <path d="M-35-12Q-20-31 1-35L-16-12M-29 14Q-13 34 9 34L-9 14M-56-2Q-32-20 16-2M-49 8Q-27 14-8 9M-44-1Q-13 0 34 2" />
          <path strokeDasharray="1 4" d="M-53 4L-10 6M-30-6L-7-4" />
        </g>
        <g id="ray-symbol">
          <path
            fill="#113b4b"
            d="M-4-16Q-14-14-5-25L-13-21C-20-8-48-17-68-20Q-49-10-29 10L0 19L29 10Q49-10 68-20C48-17 20-8 13-21L5-25Q14-14 4-16Z"
          />
          <path d="M0 19Q3 44-6 56M-44-13Q-19-10-12 2M44-13Q19-10 12 2M-22-10Q0 17 22-10" />
        </g>
        <g id="medusa-symbol">
          <path
            fill="#143749"
            d="M-23 0C-23-38 23-38 23 0Q13 7-23 0ZM-17 0C-16-32 16-32 17 0M-6 0Q0-49 6 0"
          />
          {Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              transform={`translate(${i * 4 - 16} 2)`}
              d={`M0 0Q-6 12 0 20T-4 ${29 + 11 * Math.sin(i * 2)}`}
            />
          ))}
        </g>
      </defs>
      <g opacity=".76">
        <use href="#whale-symbol" transform="translate(438 360) rotate(-16) scale(1.04)" />
        <use href="#whale-symbol" transform="translate(441 404) rotate(-14) scale(.48)" />
        <use href="#ray-symbol" transform="translate(703 222) rotate(22) scale(.77)" />
        <use href="#medusa-symbol" transform="translate(145 467) rotate(-18) scale(.92)" />
        <use href="#medusa-symbol" transform="translate(107 505) rotate(-28) scale(.51)" />
        <g transform="translate(201 93) rotate(-6)">
          <path d="M-32 0L30 0L21 10H-22ZM0 0V-57L23-6H0M-4-49V-6H-24ZM-37 16Q-23 12 0 16T35 16M-19 21L12 22" />
        </g>
        <g transform="translate(499 114)">
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${(i - 3) * 13})`}
              d={`M0 0C10-16 -9-27 0 ${-34 - (i % 3) * 8}Q-14-20 0 0`}
            />
          ))}
        </g>
        <g transform="translate(925 516)">
          <circle r="35" />
          <circle r="41" strokeDasharray="1 4" />
          {[0, 90, 180, 270].map((r) => (
            <g key={r} transform={`rotate(${r})`}>
              <path d="M-7-7L0-50L7-7L0 0Z" />
              <path d="M0 0L0-50L7-7Z" fill="#c4efeb" />
            </g>
          ))}
          <path d="M-5-60V-73L5-60V-73" />
        </g>
      </g>
      <g className="currents" strokeWidth="1.35">
        {Array.from({ length: 32 }, (_, i) => (
          <path
            key={i}
            d={`M-20 ${148 + i * 2.8}C210 ${118 + i * 4} 196 ${415 - i * 3} 502 ${280 + i * 2.6} S730 ${462 + i * 6} 1040 ${180 + i * 5}`}
            strokeDasharray={`${6 + (i % 7) * 2} ${130 + (i % 5) * 29}`}
            opacity={0.12 + (i % 4) * 0.047}
            style={{ animationDelay: -i * 3.71 + 's', animationDuration: 16 + (i % 5) * 2 + 's' }}
          />
        ))}
      </g>
    </g>
  )
})
