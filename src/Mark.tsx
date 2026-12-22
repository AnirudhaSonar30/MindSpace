export function Mark() {
  return (
    <svg className="mark" width="41" height="36" viewBox="0 0 44 36" fill="none" aria-hidden="true">
      <path d="M8 18a14 14 0 0 1 28 0" />
      {[17, 21, 25, 29].map((y, i) => (
        <path key={y} d={`M${2 + i * 2} ${y} C16 ${y - 9} 26 ${y + 10} ${42 - i * 2} ${y}`} />
      ))}
    </svg>
  )
}
export function Compass() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.7" />
      <path d="m17 7-3.3 6.7L7 17l3.3-6.7Z" />
    </svg>
  )
}
export function Light({ night }: { night: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      {night ? (
        <>
          <circle cx="12" cy="12" r="5.1" />
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} transform={`rotate(${i * 45} 12 12)`} d="M12 1v2.6" />
          ))}
        </>
      ) : (
        <path d="M21.5 14A9.7 9.7 0 1 1 10 2.5a8.8 8.8 0 0 0 11.5 11.5Z" />
      )}
    </svg>
  )
}
