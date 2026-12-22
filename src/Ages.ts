// The loading counter: years before today. Every character has its own slot, so
// the numbers fall without jostling. Four figures are shown and the rest are
// zeros: nobody knows the Earth's age to the year, and it is calmer to watch.
export function ages(el: HTMLElement) {
  const slots: HTMLElement[] = []
  let shown = ''
  return (years: number) => {
    const size = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, years))) - 3)
    const text = years < 1 ? '' : (Math.floor(years / size) * size).toLocaleString('en')
    if (text === shown) return
    shown = text
    el.parentElement!.dataset.today = String(!text)
    for (let i = 0; i < Math.max(text.length, slots.length); i++) {
      slots[i] ??= el.appendChild(document.createElement('i'))
      const c = text[i] ?? ''
      if (slots[i].textContent === c) continue
      slots[i].textContent = c
      slots[i].className = c === ',' ? 'comma' : c ? '' : 'gone'
    }
  }
}
