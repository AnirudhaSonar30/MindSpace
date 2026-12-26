import lines from './lines.json'

// Plays the narration clips made by tools/voice.mjs, one at a time, with captions.
// Nothing plays until the visitor has chosen sound; every line is also a caption.
type Group = 'dive' | 'help' | 'sleep' | 'bye'
export type Line = `${Group}-${string}`

export function caption(id: Line) {
  const [group, name] = id.split('-') as [Group, string]
  return (lines[group] as Record<string, string>)[name] ?? ''
}

export function narrator(onCaption: (text: string | null) => void) {
  const base = import.meta.env.BASE_URL + 'voice/'
  let clip: HTMLAudioElement | null = null, current: Line | null = null, volume = 0.9
  // The clips exist only once someone has run the tool; until then, captions alone.
  const available: Promise<Record<string, string>> = fetch(base + 'manifest.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
  function stop() {
    if (clip) {
      clip.pause()
      clip.src = ''
      clip = null
    }
    current = null
    onCaption(null)
  }
  async function say(id: Line, withVoice: boolean) {
    if (current === id) return
    stop()
    current = id
    const text = caption(id)
    onCaption(text)
    const have = await available
    if (!withVoice || current !== id || !have[id]) {
      // Captions stay long enough to read, then clear.
      const wait = 2500 + text.length * 55
      setTimeout(() => { if (current === id && !clip) { current = null; onCaption(null) } }, wait)
      return
    }
    const audio = new Audio(base + id + '.mp3')
    audio.volume = volume
    clip = audio
    audio.addEventListener('ended', () => { if (clip === audio) { clip = null; current = null; onCaption(null) } })
    audio.play().catch(() => { if (clip === audio) clip = null })
  }
  return {
    say,
    stop,
    set volume(v: number) { volume = v; if (clip) clip.volume = v },
    get speaking() { return current },
  }
}
