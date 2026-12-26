import type { SlowSwell } from './surface/waves'
import { Letter } from './Letter'
import { lines, years, PACE } from './ocean/genesis'
import { ages } from './Ages'
import { DriftControls, MotionButton } from './DriftControls'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ocean } from './ocean'
import { depthAtScroll, scrollAtDepth, DIVE_END } from './deep/plan'
import { tide } from './tide'
import './ocean.css'
import './arrival.css'
import './shore.css'
import { driftDepth } from './ocean/drift'

import { stops, nearestStop, railProgress } from './ocean/route'
import { Chart } from './Chart'
import { Mark, Compass, Light } from './Mark'
import { narrator, caption, type Line } from './voice/voice'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'

const previewTerrain = new URLSearchParams(location.search).get('terrain') === '1'
const useGlideEffect = previewTerrain ? useLayoutEffect : useEffect

function travel(depth: number) {
  // The renderer controls easing, so native scrolling stays interruptible.
  window.scrollTo({
    top: (document.documentElement.scrollHeight - innerHeight) * scrollAtDepth(depth),
    behavior: 'instant',
  })
}
const motion = matchMedia('(prefers-reduced-motion: reduce)')
// The wind-down's pace: long pauses between lines, and a ten-minute fade after.
const SLEEP_GAP = 16000
const SLEEP_FADE = 600000
// Controls that are still fading back in cannot take focus, so keep offering it.
function giveFocus(target: { current: HTMLElement | null }) {
  let tries = 0
  const timer = window.setInterval(() => {
    target.current?.focus({ preventScroll: true })
    if (document.activeElement === target.current || ++tries > 50) clearInterval(timer)
  }, 40)
  return () => clearInterval(timer)
}
// The film of how this place formed plays only when asked for from Explore:
// a first visit opens straight on the bright shore, with help in reach at once.
// Private browsing can deny access even to the sessionStorage getter.
function openingSeen(action: 'read' | 'remember' | 'forget') {
  try {
    if (action === 'read') return sessionStorage.getItem('formed') !== 'watch'
    if (action === 'remember') sessionStorage.setItem('formed', 'yes')
    else sessionStorage.setItem('formed', 'watch')
  } catch {
    // Without storage there is no asking for the film, so the shore opens.
  }
  return true
}

// One way in from Explore: a small picture, a plain name and one line on what it does.
function Way({ pic, title, line, className = '', ...rest }: { pic: string; title: string; line: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const id = 'way-' + pic
  return (
    <button className={'way ' + className} aria-labelledby={id + '-name'} aria-describedby={id} {...rest}>
      <img src={import.meta.env.BASE_URL + 'explore/' + pic + '.webp'} alt="" />
      <span>
        <b id={id + '-name'}>{title}</b>
        <small id={id}>{line}</small>
      </span>
    </button>
  )
}
export function Sanctuary() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof ocean>>()
  const [swell, setSwell] = useState<SlowSwell>('off')
  const [paused, pause] = useState(motion.matches)
  const [writing, write] = useState(false)
  // The optional help path. Nothing chosen here is stored or sent.
  // Support copy is provisional until a mental-health professional reviews it.
  const [help, setHelp] = useState<null | 'notice' | 'letbe' | 'low' | 'return'>(null)
  const [carry, setCarry] = useState<null | 'room' | 'need' | 'trust' | 'step' | 'nothing'>(null)
  const helpButton = useRef<HTMLButtonElement | null>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const helping = !!help
  const interrupted = useRef(false)
  const helpHeading = useRef<HTMLHeadingElement>(null)
  const boatFromHelp = useRef(false)
  const [spoken, setSpoken] = useState<string | null>(null)
  const [voiceLevel, setVoiceLevel] = useState(0.9)
  const voice = useRef<ReturnType<typeof narrator>>()
  voice.current ??= narrator(setSpoken)
  const heard = useRef(new Set<string>())
  const [gliding, glide] = useState(false)
  const [drifting, drift] = useState(false)
  const [frozen, freeze] = useState(false)
  const seconds = useRef(0)
  const hold = useRef(false)
  const previousLap = useRef(0)
  // "I can't sleep": a few slow lines on the night sea while the screen dims (1),
  // then the sea sound fades out by itself and the page settles very dim (2).
  // Nothing here counts, times or keeps anything about the visitor.
  const [sleep, setSleep] = useState<0 | 1 | 2>(0)
  // "I'm done for now": one kind line, and a way to stay.
  const [leaving, leave] = useState(false)
  const stay = useRef<HTMLButtonElement>(null)
  // The sea sound's share of its set level: lowered slowly for sleep and goodbye.
  const hush = useRef(1)
  const hushTimer = useRef(0)
  const soundOn = useRef(false)
  // The opening plays once in a visit, and never when motion is unwelcome.
  const [forming, setForming] = useState(() => !motion.matches && !openingSeen('read'))
  const title = useRef<HTMLHeadingElement>(null)
  const skip = useRef<HTMLButtonElement>(null)
  const announce = useRef<HTMLSpanElement>(null)
  const age = useRef<HTMLElement>(null)
  const moment = useRef<[seconds: number, held: number]>([0, 0])
  const focusAfterOpening = useRef(forming)
  const initialOpening = useRef(forming)
  const veil = useRef<HTMLDivElement>(null)
  const boatButton = useRef<HTMLButtonElement>(null)
  const explore = useRef<HTMLButtonElement>(null)
  const mixer = useRef<HTMLButtonElement>(null)
  const routes = useRef<HTMLDialogElement>(null)
  const [raining, rain] = useState(false)
  const [resting, rest] = useState(false)
  const [night, moon] = useState(false)
  const [atlas, openAtlas] = useState(false)
  const [leading, setLeading] = useState(false)
  // The five answers open from one small button; open at first on the shore.
  const [asking, setAsking] = useState(true)
  const [ready, setReady] = useState(false)
  const [loading, load] = useState(false)
  const [shimmer, setShimmer] = useState(0.54)
  const strings = 0.48
  const [quiet, hide] = useState(false)
  const [sound, play] = useState(false)
  const [music, setMusic] = useState(0.62)
  const [surf, setSurf] = useState(0.55)
  const [mix, setMix] = useState(false)
  const [audioError, setError] = useState(false)
  useEffect(
    () => audio.current?.level(music * hush.current, surf * hush.current, strings * hush.current, shimmer * hush.current),
    [music, surf, strings, shimmer],
  )
  soundOn.current = sound
  // Move the sea sound's share towards a target over some time.
  function soften(target: number, ms: number) {
    clearInterval(hushTimer.current)
    const from = hush.current, start = performance.now()
    const step = () => {
      const k = ms > 0 ? Math.min(1, (performance.now() - start) / ms) : 1
      const f = (hush.current = from + (target - from) * k)
      audio.current?.level(music * f, surf * f, strings * f, shimmer * f)
      if (k === 1) clearInterval(hushTimer.current)
    }
    step()
    hushTimer.current = window.setInterval(step, 250)
  }
  useEffect(() => () => clearInterval(hushTimer.current), [])
  const [still, setStill] = useState(false)
  const audio = useRef<ReturnType<typeof tide>>()
  const [diving, dive] = useState(false)
  const [zone, setZone] = useState(0)
  // At the end of the dive: one line and three quiet ways on.
  const [arrived, setArrived] = useState(false)
  const position = useRef(0)
  const guided = useRef(false)
  const [hasStars, enableNight] = useState(false)
  const view = useRef<HTMLButtonElement>(null)
  const meter = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!ready) return
    if (!forming && focusAfterOpening.current) {
      focusAfterOpening.current = false
      return giveFocus(title)
    }
  }, [ready, forming])
  useEffect(() => {
    const analyser = audio.current?.analyser
    if (!sound || !analyser || !meter.current || quiet || motion.matches || matchMedia("(max-width: 560px)").matches) return
    const bins = new Uint8Array(analyser.frequencyBinCount)
    const bars = Array.from(meter.current.querySelectorAll('path'))
    const cuts = [1, 3, 6, 11, 19, 34, 75]
    const timer = window.setInterval(() => {
      if (document.hidden) return
      analyser.getByteFrequencyData(bins)
      bars.forEach((bar, i) => {
        let peak = 0
        for (let j = cuts[i]; j < cuts[i + 1]; j++) peak = Math.max(peak, bins[j])
        bar.style.transform = 'scaleY(' + (0.16 + peak / 255) + ')'
      })
    }, 75)
    return () => {
      clearInterval(timer)
      bars.forEach((bar) => bar.style.removeProperty('transform'))
    }
  }, [sound, quiet])
  // The narrator speaks only once sound is on, each part of the dive once a visit.
  useEffect(() => {
    if (voice.current) voice.current.volume = voiceLevel
  }, [voiceLevel])
  useEffect(() => {
    if (!sound) return voice.current?.stop()
    if (help || writing || forming || still || sleep || leaving) return
    const key = (['bay', 'waterline', 'terraces', 'shoal', 'drifters'] as const)[zone]
    if (!key || heard.current.has(key)) return
    // A place speaks once the visitor has stayed a moment, and never over another
    // line: passing straight through stays quiet, and a line always finishes.
    let wait: ReturnType<typeof setTimeout>
    const speak = () => {
      if (voice.current?.speaking) {
        wait = setTimeout(speak, 400)
        return
      }
      heard.current.add(key)
      void voice.current?.say(('dive-' + key) as Line, true)
    }
    wait = setTimeout(speak, 1500)
    return () => clearTimeout(wait)
  }, [sound, zone, help, writing, forming, still, sleep, leaving])
  // The wind-down: one small picture at a time, with long pauses, no story and
  // nothing that shows how far along it is. Without sound, the lines still come.
  useEffect(() => {
    if (sleep !== 1) return
    let live = true, timer = 0
    const wait = (ms: number) => new Promise<void>((done) => { timer = window.setTimeout(done, ms) })
    const keys = ['rest', 'stars', 'boat', 'swell', 'moon', 'peaks', 'thought', 'heavy', 'down']
    void (async () => {
      await wait(2200)
      for (const [i, key] of keys.entries()) {
        if (!live) return
        void voice.current?.say(('sleep-' + key) as Line, soundOn.current)
        await wait(600)
        while (live && voice.current?.speaking) await wait(300)
        if (i < keys.length - 1) await wait(SLEEP_GAP)
      }
      await wait(8000)
      if (live) setSleep(2)
    })()
    return () => {
      live = false
      clearTimeout(timer)
      voice.current?.stop()
    }
  }, [sleep])
  // After the last line the sea sound fades over ten minutes; then the picture
  // stops drawing, so a phone left on the pillow is not kept busy all night.
  useEffect(() => {
    if (sleep !== 2) return
    soften(0, SLEEP_FADE)
    const rest = window.setTimeout(() => scene.current?.suspend(true), SLEEP_FADE)
    return () => {
      clearTimeout(rest)
      scene.current?.suspend(false)
    }
  }, [sleep])
  // Any way out of the wind-down brings the sound back gently.
  useEffect(() => {
    if (sleep) return
    if (hush.current < 1 && !leaving) soften(1, 1500)
  }, [sleep])
  // The stars may still be on their way when it begins: the night comes when they do.
  useEffect(() => {
    if (sleep && hasStars && !night) moon(true)
  }, [sleep, hasStars])
  function beginSleep() {
    if (hasStars && !night) moon(true)
    setMix(false)
    drift(false)
    glide(false)
    if (diving) travel(0)
    hide(true)
    setSleep(1)
  }
  function endSleep() {
    setSleep(0)
    hide(false)
  }
  // A stray scroll in bed ends it, the way it ends the drift; so do Escape and Stop.
  useEffect(() => {
    if (!sleep) return
    const cancel = (event: WheelEvent | TouchEvent) => {
      if (interrupted.current) return
      if (event instanceof WheelEvent ? event.ctrlKey : event.touches.length > 1) return
      endSleep()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !interrupted.current) endSleep()
    }
    addEventListener('wheel', cancel, { passive: true })
    addEventListener('touchmove', cancel, { passive: true })
    addEventListener('keydown', key)
    return () => {
      removeEventListener('wheel', cancel)
      removeEventListener('touchmove', cancel)
      removeEventListener('keydown', key)
    }
  }, [sleep])
  function beginGoodbye() {
    routes.current?.close()
    setMix(false)
    drift(false)
    glide(false)
    setSleep(0)
    hide(true)
    leave(true)
    soften(0.25, 6000)
    if (sound) void voice.current?.say('bye-gently', true)
  }
  function endGoodbye() {
    leave(false)
    voice.current?.stop()
    hide(false)
    soften(1, 1500)
    giveFocus(explore)
  }
  useEffect(() => {
    if (!leaving) return
    const focus = giveFocus(stay)
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !interrupted.current) endGoodbye()
    }
    addEventListener('keydown', key)
    return () => {
      focus()
      removeEventListener('keydown', key)
    }
  }, [leaving])
  function beginHelp(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    helpButton.current = event.currentTarget
    // Help takes over from the wind-down or the goodbye.
    setSleep(0)
    leave(false)
    setCarry(null)
    setHelp('notice')
  }
  function endHelp() {
    voice.current?.stop()
    setCarry(null)
    setHelp(null)
    if (!helpButton.current?.isConnected)
      helpButton.current = document.querySelector('.filmHelp, .feelings .helpEntry')
    if (helpButton.current?.closest('.feelings')) setAsking(true)
    giveFocus(helpButton)
  }
  const support = (
    <div className="supportLinks">
      <button onClick={beginHelp}>Help me through this moment</button>
      <a className="needHelp" href="./help.html">Need help now?</a>
    </div>
  )
  useLayoutEffect(() => {
    if (!helping) return
    const dialog = panel.current!
    interrupted.current = true
    scene.current?.suspend(true)
    dialog.showModal()
    return () => {
      dialog.close()
      interrupted.current = false
      scene.current?.suspend(false)
    }
  }, [helping])
  useEffect(() => {
    if (!help) return
    helpHeading.current?.focus({ preventScroll: true })
    // A choice-specific clip URL would disclose the selection.
    const line = 'help-' + help
    if (sound && !carry) void voice.current?.say(line as Line, true)
    else voice.current?.stop()
  }, [help, carry, sound])
  useEffect(() => () => voice.current?.stop(), [])
  useEffect(() => {
    const el = canvas.current!
    let lost = false
    const fallback = () => {
      initialOpening.current = false
      drift(false)
      rest(false)
      enableNight(false)
      write(false)
      glide(false)
      scene.current?.dispose()
      scene.current = undefined
      position.current = 0
      openAtlas(false)
      hide(false)
      setReady(true)
      audio.current?.calm()
      setStill(true)
      setForming(false)
      el.parentElement?.style.removeProperty('--intro')
      el.parentElement?.style.removeProperty('--progress')
      moon(false)
      dive(false)
      setZone(0)
      audio.current?.descend(0)
    }
    const start = () => {
      // Mark the first rendered frame, including a film interrupted by tab eviction.
      if (initialOpening.current) openingSeen('remember')
      setReady(true)
      setStill(false)
    }
    const lose = (event: Event) => {
      event.preventDefault() // Allow the browser to restore this canvas.
      lost = true
      fallback()
    }
    const restore = () => {
      if (!lost) return
      lost = false
      // Leave the still shore interactive until a new renderer has drawn a frame.
      connect(true)
    }
    const stars = () => enableNight(true)
    el.addEventListener('nightready', stars)
    el.addEventListener('oceanready', start)
    el.addEventListener('webglcontextlost', lose)
    el.addEventListener('webglcontextrestored', restore)
    el.addEventListener('oceanerror', fallback)
    function connect(restoring: boolean) {
      let lastCaption = -Infinity
      let count: ReturnType<typeof ages> | undefined
      let captions: NodeListOf<HTMLParagraphElement> | undefined
      let active = -1, zone = 0, deep = false, intro = 0, end = false
      try {
        scene.current = ocean(
          el,
          restoring || motion.matches,
          (value) => {
            const next = nearestStop(value), share = Math.min(1, value / 0.075)
            if (deep !== (value > 0.075)) { deep = value > 0.075; dive(deep) }
            if (zone !== next) { zone = next; setZone(zone) }
            if (end !== value >= DIVE_END - 0.004) { end = !end; setArrived(end) }
            el.parentElement?.style.setProperty('--progress', String(railProgress(value)))
            if (intro !== share) {
              intro = share
              el.parentElement?.style.setProperty('--intro', String(share))
            }
            position.current = value
            audio.current?.descend(value)
          },
          (x) => audio.current?.accent(x),
          (kind, strength) => audio.current?.cue?.(kind, strength),
          initialOpening.current
            ? (t, held) => {
                if (t < 0) {
                  setForming(false)
                  audio.current?.calm()
                  return
                }
                // The score runs on real seconds; the film is authored on a slower clock.
                moment.current[0] = t / PACE
                moment.current[1] = held
                audio.current?.follow(t / PACE, held)
                const el = veil.current
                if (!el) return
                if (age.current) (count ??= ages(age.current))(years(t, held))
                const next = lines.findIndex(line => t > line.from && t < line.to)
                if (next === active) return
                captions ??= el.querySelectorAll('p')
                if (active >= 0) captions[active].dataset.on = 'false'
                if (next >= 0) captions[next].dataset.on = 'true'
                active = next
                // Announce each line once, never in quick succession.
                if (next >= 0 && announce.current && t - lastCaption >= 2.6 * PACE) {
                  lastCaption = t
                  announce.current.textContent = lines[next].text
                }
              }
            : undefined,
          previewTerrain,
        )
      } catch (error) {
        console.warn('Ocean renderer unavailable', error)
        fallback()
      }
    }
    connect(false)
    const scroll = () => {
      if (interrupted.current || guided.current || el.parentElement?.dataset.resting === 'true') return
      const span = document.documentElement.scrollHeight - innerHeight
      const value = span > 0 ? depthAtScroll(Math.min(1, Math.max(0, scrollY / span))) : 0
      scene.current?.seek(value)
    }
    // Reloaded tabs may otherwise recover their old underwater scroll offset.
    if (performance.getEntriesByType('navigation').some(entry =>
      (entry as PerformanceNavigationTiming).type === 'reload')) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', scroll)
    const reduce = () => pause(motion.matches)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (interrupted.current) return
        rest(false)
        drift(false)
        glide(false)
        hide(false)
        setMix(false)
        setSleep(0)
      }
    }
    motion.addEventListener('change', reduce)
    window.addEventListener('keydown', escape)
    return () => {
      audio.current?.stop()
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', scroll)
      scene.current?.dispose()
      motion.removeEventListener('change', reduce)
      window.removeEventListener('keydown', escape)
      el.removeEventListener('oceanready', start)
      el.removeEventListener('nightready', stars)
      el.removeEventListener('webglcontextlost', lose)
      el.removeEventListener('webglcontextrestored', restore)
      el.removeEventListener('oceanerror', fallback)
    }
  }, [])
  useEffect(() => {
    if (!forming) return
    // A stray nudge should not end it. A deliberate push does.
    let push = 0, finger = 0
    const impatient = (e: WheelEvent | TouchEvent) => {
      if (interrupted.current) return
      // A pinch is not a push.
      if (e instanceof WheelEvent ? e.ctrlKey : e.touches.length > 1) return
      if (e instanceof WheelEvent) push += Math.abs(e.deltaY)
      else {
        const y = e.touches[0].clientY
        if (e.type === 'touchstart') push = 0
        else push += Math.abs(y - finger) * 2
        finger = y
      }
      if (push > 1100) scene.current?.skip()
    }
    const escapeOpening = (e: KeyboardEvent) => {
      if (e.key === 'Escape') scene.current?.skip()
    }
    window.scrollTo(0, 0)
    window.addEventListener('wheel', impatient, { passive: true })
    window.addEventListener('touchstart', impatient, { passive: true })
    window.addEventListener('touchmove', impatient, { passive: true })
    window.addEventListener('keydown', escapeOpening)
    return () => {
      window.removeEventListener('wheel', impatient)
      window.removeEventListener('touchstart', impatient)
      window.removeEventListener('touchmove', impatient)
      window.removeEventListener('keydown', escapeOpening)
    }
  }, [forming])
  // In stillness the weather settles by itself, slowly, and eases back after.
  useEffect(() => scene.current?.slowSwell(swell), [swell, ready])
  useEffect(() => scene.current?.settle(resting), [resting, ready])
  // In free glide the sound follows the height: waves below, open air above.
  useEffect(() => {
    if (!gliding) {
      audio.current?.flight(0)
      return
    }
    const timer = window.setInterval(() => audio.current?.flight(scene.current?.height() ?? 0), 250)
    return () => {
      clearInterval(timer)
      audio.current?.flight(0)
    }
  }, [gliding])
  useEffect(() => {
    hold.current = drifting && frozen
    // Stillness puts the controls away and stops the journey, but the sea keeps
    // breathing: a picture that has stopped dead reads as something broken.
    scene.current?.pause(paused || still || atlas || hold.current)
  }, [paused, still, atlas, drifting, frozen])
  useEffect(() => {
    if (!quiet || frozen || motion.matches) return
    const root = canvas.current?.parentElement
    if (!root) return
    let timer = 0
    function reveal() {
      root?.removeAttribute('data-idle')
      clearTimeout(timer)
      timer = window.setTimeout(() => root?.setAttribute('data-idle', 'true'), 3900)
    }
    reveal()
    window.addEventListener('resize', reveal)
    window.addEventListener('wheel', reveal)
    window.addEventListener('pointermove', reveal)
    window.addEventListener('pointerdown', reveal)
    window.addEventListener('keydown', reveal)
    return () => {
      clearTimeout(timer)
      root.removeAttribute('data-idle')
      window.removeEventListener('resize', reveal)
      window.removeEventListener('wheel', reveal)
      window.removeEventListener('pointermove', reveal)
      window.removeEventListener('pointerdown', reveal)
      window.removeEventListener('keydown', reveal)
    }
  }, [quiet, frozen])
  // With the living sea, the sound follows the same sky that is seen. Without it,
  // the buttons speak to the sound directly.
  useEffect(() => {
    if (scene.current) scene.current.rain(raining)
    else audio.current?.rain(raining)
  }, [raining])
  useEffect(() => {
    if (scene.current) scene.current.light(night)
    else audio.current?.light(night)
  }, [night])
  useEffect(() => {
    if (!sound) return
    const hear = () => { if (scene.current) audio.current?.sky(scene.current.sky) }
    hear()
    const timer = window.setInterval(hear, 250)
    return () => clearInterval(timer)
  }, [sound])
  // Closing a layer returns the keyboard to the button that opened it.
  const layers = useRef({ away: false, mix: false })
  useEffect(() => {
    const away = gliding || drifting || atlas
    const target = layers.current.away && !away ? explore : layers.current.mix && !mix && !away ? mixer : null
    layers.current = { away, mix }
    if (target) return giveFocus(target)
  }, [gliding, drifting, atlas, mix])
  useGlideEffect(() => {
    scene.current?.glide(gliding)
    if (!gliding) return
    travel(0)
    if (still) {
      glide(false)
      hide(false)
    }
  }, [gliding, still])
  // Lead the shoal: go to the shoal, hide the controls, hold the page still,
  // and let the visitor's finger or mouse lead the fish.
  function beginLead(here = false) {
    setMix(false)
    if (!here) navigate(3)
    hide(true)
    setLeading(true)
    document.documentElement.classList.add('leading')
    scene.current?.lead(true, (x) => audio.current?.accent(x))
  }
  function endLead() {
    scene.current?.lead(false)
    document.documentElement.classList.remove('leading')
    setLeading(false)
    hide(false)
    giveFocus(explore)
  }
  // Registered once per game, so a re-render from another Escape handler
  // cannot swap it out in the middle of the key press.
  useEffect(() => {
    if (!leading || help) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endLead()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [leading, help])
  // The five answers fold away once the visitor dives, on Escape, or on a tap elsewhere.
  useEffect(() => {
    if (diving) setAsking(false)
  }, [diving])
  useEffect(() => {
    if (!asking) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.feelings')) setAsking(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAsking(false)
    }
    addEventListener('pointerdown', away)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointerdown', away)
      removeEventListener('keydown', key)
    }
  }, [asking])
  // How many fish follow, for tests only: never shown, never kept.
  useEffect(() => {
    if (!leading) return
    const root = document.documentElement
    const tick = setInterval(() => (root.dataset.shoal = String(scene.current?.shoal ?? 0)), 1000)
    return () => {
      clearInterval(tick)
      delete root.dataset.shoal
    }
  }, [leading])
  function navigate(i: number) {
    scene.current?.center()
    drift(false)
    openAtlas(false)
    hide(false)
    if (atlas || drifting) requestAnimationFrame(() => travel(stops[i].depth))
    else travel(stops[i].depth)
  }
  function positionDrift(elapsed: number) {
    seconds.current = elapsed
    const lap = Math.floor((elapsed + 32) / 96)
    if (lap !== previousLap.current) {
      if (canvas.current?.dataset.stars === 'true') moon((v) => !v)
      previousLap.current = lap
    }
    scene.current?.seek(driftDepth(elapsed))
  }
  useEffect(() => {
    if (!drifting) {
      freeze(false)
      return
    }
    if (paused || still || atlas) {
      drift(false)
      return
    }
    scene.current?.center()
    guided.current = true
    previousLap.current = 0
    seconds.current = 0
    let previous = performance.now(),
      frame = 0
    function advance(now: number) {
      if (!interrupted.current && !document.hidden && !hold.current)
        positionDrift(seconds.current + Math.max(0, Math.min(0.25, (now - previous) / 1000)))
      previous = now
      frame = requestAnimationFrame(advance)
    }
    function cancel(event?: WheelEvent | TouchEvent) {
      if (interrupted.current) return
      // A pinch draws the lens in; it does not end the drift.
      if (event && (event instanceof WheelEvent ? event.ctrlKey : event.touches.length > 1)) return
      hide(false)
      drift(false)
    }
    function key(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLInputElement ||
        (event.target instanceof HTMLButtonElement && event.key === ' ')
      )
        return
      if (
        ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Escape', ' '].includes(
          event.key,
        )
      )
        cancel()
    }
    frame = requestAnimationFrame(advance)
    window.addEventListener('wheel', cancel, { passive: true })
    window.addEventListener('touchmove', cancel, { passive: true })
    window.addEventListener('keydown', key)
    return () => {
      guided.current = false
      travel(position.current)
      cancelAnimationFrame(frame)
      window.removeEventListener('wheel', cancel)
      window.removeEventListener('touchmove', cancel)
      window.removeEventListener('keydown', key)
    }
  }, [drifting, paused, still, atlas])
  function toggle() {
    setError(false)
    load(!sound)
    setMix(false)
    if (sound) audio.current?.stop()
    else {
      try {
        audio.current = tide(
          () => {
            audio.current?.stop()
            audio.current = undefined
            play(false)
            setError(true)
            load(false)
            setMix(false)
          },
          () => load(false),
        )
        audio.current.level(music * hush.current, surf * hush.current, strings * hush.current, shimmer * hush.current)
        if (scene.current) audio.current.sky(scene.current.sky)
        else {
          audio.current.light(night)
          audio.current.rain(raining)
        }
        audio.current.descend(position.current)
      } catch {
        load(false)
        setError(true)
        return
      }
    }
    if (sound) audio.current = undefined
    play(!sound)
  }
  return (
    <main
      className={quiet ? 'quiet' : ''}
      data-resting={resting}
      data-raining={raining}
      data-gliding={gliding}
      data-leading={leading}
      data-drifting={drifting}
      data-still={still}
      data-ready={ready}
      data-forming={forming}
      data-night={night}
      data-deep={diving}
      data-quiet={quiet}
      data-sleep={sleep}
      data-leaving={leaving}
    >
      <canvas
        hidden={still}
        ref={canvas}
        aria-label={
          !diving && !gliding
            ? 'Pale Dolomite peaks rising from ' + (night ? 'a moonlit sea' : raining ? 'a rainy sea' : 'a bright turquoise sea')
            : stops[zone].description
        }
        onClick={() => setMix(false)}
      />
      <div className="dusk" aria-hidden="true" />
      <div className="loader" role="status" aria-hidden={ready}>
        <Mark />
        <span>MindSpace</span>
        <span aria-hidden="true" className="horizon" />
        {!ready && support}
      </div>
      {forming && !still && (
        <div className="forming" ref={veil}>
          <div className="brand" aria-hidden="true">
            <Mark />
            MindSpace
          </div>
          <div className="story" aria-hidden="true">
            {lines.map((line) => (
              <p key={line.text}>{line.text}</p>
            ))}
            <div className="age">
              <b ref={age} />
              <small>years ago</small>
              <strong>Today</strong>
            </div>
          </div>
          <span className="openingCaption">Loading. The Earth forms: fire, rain, a world of water, then the mountains.</span>
          <span ref={announce} className="openingCaption" role="status" aria-atomic="true" />
          <button className="filmHelp" onClick={beginHelp}>Help me through this moment</button>
          <div className="ways">
            <a className="needHelp" href="./help.html">Need help now?</a>
            <button
              aria-pressed={sound}
              disabled={loading}
              onClick={() => {
                toggle()
                if (!sound) audio.current?.form?.(...moment.current)
              }}
            >
              {sound ? 'Sound on' : 'Turn on sound'}
            </button>
            <button
              ref={skip}
              className="skip"
              onClick={() => scene.current?.skip()}
            >
              Skip
            </button>
          </div>
        </div>
      )}
      {(diving || quiet || gliding || drifting) && !forming && !writing && !atlas && support}
      <header>
        <div className="brand">
          <Mark />
          MindSpace
        </div>
        <div className="actions">
          {!diving && <a className="needHelp" href="./help.html">Need help now?</a>}
          {!still && (
            <>
              {!diving && (
                <button className="weather" aria-label="Rain" aria-pressed={raining} onClick={() => rain(!raining)}>
                  <svg width="23" height="24" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 14a4 4 0 1 1 .35-8A6 6 0 0 1 18 8a3.2 3.2 0 1 1 .3 6H16M9 13l-2 4m6-4-4 8m7-4-2 4" />
                  </svg>
                  Rain
                </button>
              )}
              <button
                className="light circle"
                disabled={!hasStars}
                aria-label={night ? 'Daylight' : 'Moonlight'}
                title={night ? 'Daylight' : 'Moonlight'}
                onClick={() => moon(!night)}
              >
                <Light night={night} />
              </button>
            </>
          )}
          <button
            className="explore"
            ref={explore}
            aria-haspopup="dialog"
            onClick={() => {
              setMix(false)
              routes.current?.showModal()
            }}
          >
            Explore
            <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden="true">
              <path d="M1 5h22M1 11h22" />
            </svg>
          </button>
        </div>
      </header>
      {!forming && (
        <>
        {/* One question, five honest answers, on every screen. Each opens something
            already here; nothing chosen is stored, sent or used to guess a mood. */}
        <div className="feelings" data-open={asking} data-dim={quiet} data-away={writing || !!help || atlas || !!sleep || leaving}>
          <button
            className="askToggle"
            aria-expanded={asking}
            aria-controls="feel-list"
            onClick={() => setAsking((v) => !v)}
          >
            <span id="ask">{asking ? 'What would help right now?' : 'What would help?'}</span>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d={asking ? 'M3 7.5 6 4.5 9 7.5' : 'M3 4.5 6 7.5 9 4.5'} />
            </svg>
          </button>
          <div
            id="feel-list"
            className="feelList"
            role="group"
            aria-labelledby="ask"
            onClick={(e) => {
              if ((e.target as Element).closest('.feel')) setAsking(false)
            }}
          >
          {!still && (
            <button
              ref={boatButton}
              className="feel first"
              title="Fold a paper boat"
              onClick={() => {
                travel(0)
                scene.current?.center()
                setMix(false)
                write(true)
              }}
            >
              My mind won't stop
            </button>
          )}
          <button className="feel helpEntry" title="Help me through this moment" onClick={beginHelp}>
            I feel tense
          </button>
          <button
            className="feel"
            title="A few kind words"
            onClick={(event) => {
              beginHelp(event)
              setHelp('low')
            }}
          >
            I feel low
          </button>
          <button className="feel" title="A slow wind-down on the night sea" onClick={beginSleep}>
            I can't sleep
          </button>
          {!still && !paused && (
            <button
              className="feel"
              title="Let the ocean carry you"
              onClick={() => {
                setMix(false)
                drift(true)
                hide(true)
                if (sound) void voice.current?.say('help-rest', true)
              }}
            >
              I just need a break
            </button>
          )}
          </div>
        </div>
        </>
      )}
      <dialog
        className="routes"
        ref={routes}
        aria-labelledby="routes-title"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest('button'))
            routes.current?.close()
        }}
      >
        <div>
          <div className="routeTitle">
            <h2 id="routes-title">Explore</h2>
            <button aria-label="Close exploration menu">×</button>
          </div>
          {support}
          {/* Each way in says plainly what it does, with a picture of where it goes. */}
          {!still && !paused && (
            <Way className="leadLink" pic="lead" title="Lead the shoal" line="Swim slowly and a shoal of fish follows you." onClick={() => beginLead()} />
          )}
          {!still && !paused && (
            <Way
              className="driftLink"
              pic="drift"
              title="Drift"
              line="The sea carries you down to the lagoon and back. Nothing to do."
              onClick={() => {
                drift(true)
                hide(true)
                setMix(false)
              }}
            />
          )}
          {!still && !paused && (
            <Way
              className="glide"
              pic="glide"
              title="Glide freely"
              line="Steer yourself anywhere, over the water or under it."
              onClick={() => {
                glide(true)
                hide(true)
                setMix(false)
              }}
            />
          )}
          {!still && (
            <Way
              pic="map"
              title="Map of the sea"
              line="See every place on the way down and go straight to one."
              onClick={() => {
                setMix(false)
                openAtlas(true)
              }}
            />
          )}
          {!still && !motion.matches && (
            <Way
              pic="formed"
              title="How this place formed"
              line="A short film, from fire and rain to this morning."
              onClick={() => {
                openingSeen('forget')
                location.reload()
              }}
            />
          )}
          <a className="way" href="./practices.html" aria-describedby="way-practices">
            <img src={import.meta.env.BASE_URL + 'explore/practices.webp'} alt="" />
            <span>
              <b>
                Calm practices <i aria-hidden="true">↗</i>
              </b>
              <small id="way-practices">Short, simple things to try, written plainly.</small>
            </span>
          </a>
          {paused && !still && <p>Resume motion to drift or glide.</p>}
          {!still && (
            <div className="settings">
              <label className="slowSwell">
                <span>
                  Slow swell
                  <small>Waves that rise and fall at an even, slow pace.</small>
                </span>
                <select value={swell} onChange={(event) => setSwell(event.target.value as SlowSwell)}>
                  <option value="off">Off</option>
                  <option>4·6</option>
                  <option>4·4·4·4</option>
                  <option>4·7·8</option>
                </select>
              </label>
              <button className="toWater" onClick={() => navigate(diving ? 0 : 1)}>
                <span aria-hidden="true">{diving ? '↑' : '↓'}</span>
                {diving ? 'Surface' : 'Waterline'}
              </button>
            </div>
          )}
          <button className="leave" onClick={beginGoodbye}>I'm done for now</button>
          <p className="phoneOrigin">These mountains were once a reef, under a warm sea.</p>
          <a className="creditsLink" href="./about.html">About MindSpace</a>
          <p className="ownership">© 2026 Anirudha Sonar · MindSpace. All rights reserved.</p>
        </div>
      </dialog>
      {!still && (
        <nav aria-label="Ocean locations">
          {stops.map((stop, i) => (
            <button
              key={stop.name}
              style={{ '--stop': i } as React.CSSProperties}
              aria-label={night && i === 0 ? 'Moonlight' : stop.name}
              aria-current={i === zone ? 'location' : undefined}
              onClick={() => navigate(i)}
            >
              <span>{night && i === 0 ? 'Moonlight' : stop.name}</span>
            </button>
          ))}
        </nav>
      )}
      <section className="shore" aria-hidden={diving || drifting || writing || quiet || !!help}>
        <h1 ref={title} tabIndex={-1}>
          <span>Infinite</span> <em>Ocean</em>
        </h1>
        <p className="purpose">A quiet place for a busy mind.</p>
        <p className="origin">These mountains were once a reef, under a warm sea.</p>
        {still && (
          <div className="choices">
            <button
              className="primary"
              onClick={() => {
                rest(true)
                hide(true)
                view.current?.focus()
              }}
            >
              Enter stillness
            </button>
          </div>
        )}
        <a className="needHelp inline" href="./help.html">Need help now?</a>
      </section>
      {!still && (
        <button
          className="journey"
          onClick={() => {
            if (drifting) drift(false)
            else navigate(diving ? 0 : 3)
          }}
        >
          <span>{drifting ? 'Stop drift' : diving ? 'Return to surface' : 'Scroll to dive'}</span>
          <svg
            width="16"
            height="20"
            viewBox="0 0 16 20"
            aria-hidden="true"
            style={{ transform: diving ? 'rotate(180deg)' : '' }}
          >
            <path d="M8 2v16m-6-6 6 6 6-6" />
          </svg>
        </button>
      )}
      {diving && !quiet && !drifting && (
        <div className="chapter" key={zone} data-zone={zone}>
          <small>0{zone + 1} / 0{stops.length}</small>
          {night && zone === 0 ? 'Moonlight' : stops[zone].name}
        </div>
      )}
      {diving && !quiet && !drifting && !leading && !gliding && !help && !writing && (() => {
        const line = stops[zone].line, last = zone === stops.length - 1
        if (!line || (last && !arrived)) return null
        return (
          <div className="diveLine" key={'line' + zone + arrived} data-zone={zone} data-end={last}>
            <p>
              {line[0]}
              <em>{line[1]}</em>
              {line[2]}
            </p>
            {last && (
              <div className="endWays">
                {!paused && (
                  <button className="pill" onClick={() => beginLead(true)}>
                    Lead the shoal
                  </button>
                )}
                <button onClick={() => hide(true)}>Stay here</button>
                <button onClick={() => navigate(0)}>
                  Back to the surface
                  <svg width="12" height="14" viewBox="0 0 16 20" aria-hidden="true">
                    <path d="M8 18V2M2 8l6-6 6 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        )
      })()}
      {audioError && (
        <div role="status" className="mixer">
          Audio unavailable. Try again.
        </div>
      )}
      {mix && !quiet && (
        <aside className="mixer" aria-label="Sound mix">
          <h2>Soundscape</h2>
          <label>
            Music
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={music}
              onChange={(e) => setMusic(+e.target.value)}
            />
          </label>
          <label>
            Details
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={shimmer}
              onChange={(e) => setShimmer(+e.target.value)}
            />
          </label>
          <label>
            Sea
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={surf}
              onChange={(e) => setSurf(+e.target.value)}
            />
          </label>
          <label>
            Voice
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={voiceLevel}
              onChange={(e) => setVoiceLevel(+e.target.value)}
            />
          </label>
          <div>

            <button onClick={() => setMix(false)}>Done</button>
          </div>
        </aside>
      )}
      {gliding && (
        <div className="pilot">
          <button
            className="stop"
            onClick={() => {
              glide(false)
              hide(false)
            }}
          >
            ← Exit glide
          </button>
          <div className="guidance">
            <span>Drag to look around</span>
            <span className="wheelHint">Scroll or ↑ ↓ to change speed</span>
            <span>Use + and − to change height</span>
          </div>
          <div className="conditions">
            <MotionButton paused={paused} onPause={() => pause(!paused)} />
            <button
              aria-label={sound ? 'Mute ocean' : 'Enable ocean sound'}
              onClick={toggle}
              aria-pressed={sound}
            >
              <svg width="21" height="20" viewBox="0 0 21 20" aria-hidden="true">
                <path d="M1 8H5L10 4V16L5 12H1Z" />
                <path d={sound ? 'M13 6Q17 10 13 14M16 3Q23 10 16 17' : 'M14 8L19 13M19 8L14 13'} />
              </svg>
            </button>
            <button
              aria-label={night ? 'Daylight' : 'Moonlight'}
              disabled={!hasStars}
              onClick={() => moon(!night)}
            >
              <Light night={night} />
            </button>
          </div>
          <div className="altitude">
            <button aria-label="Fly lower" onClick={() => scene.current?.lift(-0.42)}>
              −
            </button>
            <button aria-label="Recenter view" onClick={() => scene.current?.center()}>
              <Compass />
            </button>
            <button aria-label="Fly higher" onClick={() => scene.current?.lift(0.42)}>
              +
            </button>
          </div>
        </div>
      )}
      {leading && (
        <>
          <p className="leadHint" role="status">Move slowly, and lone fish will join you. Rest, and the shoal circles you.</p>
          <button className="stop leadStop" onClick={endLead}>
            ◻ Stop leading
          </button>
        </>
      )}
      {drifting && quiet && (
        <DriftControls
          seconds={seconds}
          zone={zone}
          frozen={frozen}
          freeze={() => freeze((v) => !v)}
          seek={(t) => positionDrift(96 * Math.floor(seconds.current / 96) + t)}
        />
      )}
      {drifting && quiet && (
        <button
          className="stop"
          onClick={() => {
            drift(false)
            hide(false)
          }}
        >
          ◻ Stop drift
        </button>
      )}
      <footer>
        <button className="sound" onClick={toggle} aria-pressed={sound} aria-busy={loading} title={'Sound ' + (sound ? 'on' : 'off')}>
          <svg ref={meter} width="26" height="24" aria-hidden="true">
            {[5, 12, 19, 9, 16, 6].map((h, i) => (
              <path key={i} d={`M${3 + i * 4} ${12 - h / 2}v${h}`} />
            ))}
          </svg>
          <span className="label">Sound {sound ? 'on' : 'off'}</span>
        </button>
        {sound && (
          <button className="mixButton" ref={mixer} aria-expanded={mix} onClick={() => setMix(!mix)}>
            Mix
          </button>
        )}
        {!still && (
          <button className="pause" onClick={() => (drifting ? freeze(!frozen) : pause(!paused))} title={paused || frozen ? 'Resume' : 'Pause'}>
            <span aria-hidden="true">{paused || frozen ? '▷' : 'Ⅱ'}</span>
            <span className="label">{paused || frozen ? 'Resume' : 'Pause'}</span>
          </button>
        )}
        <button
          ref={view}
          className="view"
          onClick={() => {
            if (gliding) glide(false)
            rest(!quiet && !diving && !gliding && !drifting)
            hide(!quiet)
            setMix(false)
          }}
        >
          <span className="label">{quiet ? 'Show controls' : !diving && !still ? 'Enter stillness' : 'Hide controls'}</span>
          <svg width="18" height="18" aria-hidden="true">
            <path d="M1 6V1H6M12 1H17V6M17 12V17H12M6 17H1V12" />
          </svg>
        </button>
      </footer>
      {writing && scene.current && (
        <Letter
          support={support}
          calm={paused}
          paused={paused || helping}
          onPause={() => pause(!paused)}
          stage={scene.current.stage}
          trace={scene.current.trace}
          steer={scene.current.steer}
          accent={(x) => audio.current?.accent(x)}
          sound={sound}
          toggle={toggle}
          close={() => {
            scene.current?.stage(0)
            write(false)
            if (boatFromHelp.current) {
              boatFromHelp.current = false
              setHelp('return')
            } else {
              setAsking(true)
              giveFocus(boatButton)
            }
          }}
        />
      )}
      {help && (
        <dialog ref={panel} className="helpPath" aria-labelledby="help-title"
          onCancel={e => { e.preventDefault(); endHelp() }}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Escape') { e.preventDefault(); endHelp() }
          }}>
          <a className="needHelp" href="./help.html">Need help now?</a>
          {help === 'notice' && (
            <>
              <h2 id="help-title" ref={helpHeading} tabIndex={-1}>Notice</h2>
              <p>If you want, notice one steady thing — the horizon, or something in the room around you.</p>
              <p className="small">You can look away, move, or stop whenever you like.</p>
              <div className="helpChoices">
                <button className="primary" onClick={() => setHelp('letbe')}>Next</button>
              </div>
            </>
          )}
          {help === 'low' && (
            <>
              <h2 id="help-title" ref={helpHeading} tabIndex={-1}>Go gently</h2>
              <p>{caption('help-low')}</p>
              <p className="small">You can stop whenever you like.</p>
              <div className="helpChoices">
                <button className="primary" onClick={() => setHelp('return')}>Next</button>
              </div>
            </>
          )}
          {help === 'letbe' && (
            <>
              <h2 id="help-title" ref={helpHeading} tabIndex={-1}>Let it be</h2>
              <p>If a thought keeps coming back, you can notice it is here without answering it right now.</p>
              <div className="helpChoices">
                {!still && !writing && !forming && !atlas && !diving && !quiet && !routes.current?.open && (
                  <button
                    className="primary"
                    onClick={() => {
                      voice.current?.stop()
                      boatFromHelp.current = true
                      setHelp(null)
                      write(true)
                    }}
                  >
                    Fold a paper boat <span>(writing is optional)</span>
                  </button>
                )}
                <button onClick={() => setHelp('return')}>{still ? 'Next' : 'Skip'}</button>
              </div>
            </>
          )}
          {help === 'return' && (
            <>
              <h2 id="help-title" ref={helpHeading} tabIndex={-1}>Return</h2>
              <p>{caption('help-return')}</p>
              {!carry ? (
                <div className="helpChoices list">
                  {([
                    ['room', 'Notice the room around me'],
                    ['need', 'Take care of one basic need'],
                    ['trust', 'Reach out to someone I trust'],
                    ['step', 'Take one small next step'],
                    ['nothing', 'Nothing right now'],
                  ] as const).map(([key, label]) => (
                    <button key={key} onClick={() => setCarry(key)}>{label}</button>
                  ))}
                </div>
              ) : (
                <>
                  <p className="carried" role="status">{caption(('help-' + carry) as Line)}</p>
                  <div className="helpChoices">
                    <button
                      className="primary"
                      onClick={endHelp}
                    >
                      Stay
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          <button
            className="helpClose"
            onClick={endHelp}
          >
            Back to the ocean
          </button>
        </dialog>
      )}
      {spoken && !help && !sleep && !leaving && (
        <p className="spoken" aria-live="polite">{spoken}</p>
      )}
      {sleep > 0 && (
        <>
          <p className="sleepLine" aria-live="polite" key={spoken ?? ''}>{spoken}</p>
          {sleep === 2 && (
            <p className="sleepNote">
              Still awake after a while? It's okay to get up, sit somewhere calm, and come back when you feel sleepy.
            </p>
          )}
          <button className="stop" onClick={endSleep}>
            ◻ Stop wind-down
          </button>
        </>
      )}
      {leaving && (
        <div className="goodbye" role="region" aria-labelledby="goodbye-line">
          <p id="goodbye-line">
            Thank you for spending a little time by the sea. <em>Go gently.</em>
          </p>
          <div className="endWays">
            <button ref={stay} onClick={endGoodbye}>
              Stay a little longer
            </button>
          </div>
        </div>
      )}
      {atlas && (
        <Chart support={support} active={zone} night={night} close={() => openAtlas(false)} select={navigate} />
      )}
    </main>
  )
}
// Own reload positioning before the browser restores scroll. A live bfcache
// document retains its existing scroll and scene.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
createRoot(document.getElementById('root')!).render(<Sanctuary />)

if (import.meta.env.PROD && !import.meta.env.DEV && !navigator.webdriver &&
    import.meta.env.BASE_URL === '/MindSpace/' && 'serviceWorker' in navigator) {
  const register = () => void navigator.serviceWorker.register('/MindSpace/sw.js', {
    scope: '/MindSpace/',
  }).catch(() => {}) // Private browsing may disable storage.
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
