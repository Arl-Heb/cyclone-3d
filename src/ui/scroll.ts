import Lenis from 'lenis'

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)]

// Looks after everything to do with scrolling: where you are, which text shows,
// what colour the menu is, and gliding to sections
export function makeScroll(opts: { calm: MediaQueryList; onChange: () => void; onMeasure: () => void }) {
  const { calm } = opts
  const track = document.getElementById('track')!
  const header = document.querySelector('header')!, gauge = document.getElementById('gauge')!
  const stops = all('.stop'), links = (all('.links a') as HTMLAnchorElement[]).filter((a) => !document.querySelector(`dialog${a.hash}`)) // just the scenes

  // Measure the page once and remember it. Asking the browser for sizes while
  // scrolling makes it redo the layout every time, which is a big cause of jank
  type Box = { top: number; bottom: number }
  const box = (e: Element): Box => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY } }
  let vh = 1, unit = 1, end = 1, boxes: Box[] = [], linkTops: number[] = []
  const state = { t: 0, covered: false }
  let y = scrollY, turned = scrollY, away = false, ink: boolean | undefined, current = -2, read = -1
  // Where each scene's heading ends and its text starts, down from the top of the screen
  let gaps: [number, number][] = []
  const faded: number[] = [], phone = matchMedia('(max-width: 820px)')

  function measure() {
    vh = stops[0].querySelector<HTMLElement>('.pin')!.offsetHeight
    unit = stops[0].offsetHeight
    boxes = stops.map(box)
    linkTops = links.map((a) => box(document.querySelector(a.hash)!).top)
    end = document.documentElement.scrollHeight - innerHeight
    gaps = stops.map((s, i) => {
      const at = (e: string) => s.querySelector(e)!.getBoundingClientRect(), top = at('.pin').top
      return [i ? at('.head').bottom - top : header.offsetHeight, at('.foot').top - top]
    })
    opts.onMeasure(); update()
  }

  function update() {
    y = scrollY
    state.t = Math.max(0, y / unit)
    // Fade each bit of text in and out as its scene comes and goes. Only touch the
    // page when the number has really changed
    if (!calm.matches) boxes.forEach((b, i) => {
      const stop = b.bottom - vh, last = i === boxes.length - 1
      const o = Math.round(clamp01(Math.min(i ? (y - b.top) / (vh * 0.34) + 1 : 1, last ? 1 : 1 - (y - stop) / (vh * 0.38))) * 200) / 200
      if (faded[i] === o) return
      // Faded out buttons shouldn't be clickable or in the tab order
      if ((o === 0) !== (faded[i] === 0)) stops[i].querySelectorAll('.head, .foot').forEach((p) => p.classList.toggle('gone', o === 0))
      stops[i].style.setProperty('--o', String((faded[i] = o)))
    })
    // On phones the menu gets out of the way going down and comes back going up. It needs a
    // proper move in one direction, so a shaky thumb doesn't set it off. It's always there
    // on the last screen, since there's nothing left to scroll to
    if (away ? y > turned : y < turned) turned = y
    const hide = phone.matches && y > vh * 0.12 && y < end - 4 && (away ? turned - y < 30 : y - turned > 60)
    if (hide !== away) { header.classList.toggle('away', (away = hide)); turned = y }
    // Swap the menu to dark text when it's over a light scene
    const isInk = (at: number) => (document.documentElement.classList.contains('flat') ? at < boxes[0].bottom : [0, 1].includes(Math.round(state.t)))
    const next = isInk(y + 40)
    if (next !== ink) header.classList.toggle('ink', (ink = next))
    gauge.classList.toggle('ink', isInk(y + vh - 60))
    const done = Math.round(clamp01(y / end) * 200) / 200
    if (done !== read) gauge.style.setProperty('--read', String((read = done)))
    // Underline whichever menu link you're in
    let here = -1
    linkTops.forEach((top, i) => { if (y > top - vh * 0.4) here = i })
    if (here !== current) {
      links[current]?.removeAttribute('aria-current')
      links[(current = here)]?.setAttribute('aria-current', 'true')
    }
  }

  // Lenis turns the chunky steps of a mouse wheel into one smooth glide. Touch is
  // left alone because phones already do this better than any library
  let lenis: Lenis | null = null, cover = 0
  const setup = () => {
    lenis?.destroy()
    lenis = calm.matches ? null : new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 })
    track.classList.toggle('fade', !calm.matches)
    if (calm.matches) { faded.length = 0; document.querySelectorAll('.gone').forEach((e) => e.classList.remove('gone')) }
    update(); opts.onChange()
  }
  calm.addEventListener('change', setup)
  addEventListener('scroll', opts.onChange, { passive: true })
  addEventListener('wheel', opts.onChange, { passive: true })

  const goTo = (target: HTMLElement, jump = false, then?: () => void) => {
    const focus = () => { target.tabIndex = -1; target.focus({ preventScroll: true }) } // so the keyboard carries on from here
    if (!lenis) { target.scrollIntoView(); focus(); then?.(); return }
    // Lenis can miss a scroll that lands on the same frame as its last one, and then
    // it glides from the wrong place. So tell it where the page really is first
    const from = scrollY, to = target.getBoundingClientRect().top + from
    lenis.scrollTo(from, { immediate: true, force: true })
    lenis.scrollTo(to, { immediate: jump, force: true, duration: 1.8, easing: (k) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2), onComplete: () => then?.() })
    focus(); opts.onChange()
  }
  // Menu links glide to their section
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')
    const target = a && document.querySelector<HTMLElement>(a.hash)
    if (!a || !target || e.defaultPrevented || e.metaKey || e.ctrlKey) return
    e.preventDefault()
    goTo(target, a.classList.contains('skip'))
  })

  // The 3D always starts from the top, even after a refresh or coming back from another site.
  // Browsers like to put you back where you were, so that's switched off
  const toTop = () => { scrollTo(0, 0); lenis?.scrollTo(0, { immediate: true, force: true }) }
  history.scrollRestoration = 'manual'
  if (document.getElementById(location.hash.slice(1))?.tagName !== 'DIALOG') history.replaceState(null, '', location.pathname + location.search)
  addEventListener('load', toTop, { once: true })
  addEventListener('pageshow', (e) => { if (e.persisted) toTop() })
  toTop()

  setup(); measure()
  // Fonts and pictures can change the page height, so measure again when they do
  new ResizeObserver(measure).observe(document.body)

  return {
    state, measure, goTo, toTop,
    get gaps() { return gaps },
    // Moves the glide along. Says whether it's still going
    frame(now: number) { lenis?.raf(now); update(); return Boolean(lenis?.isScrolling) },
    // Stops the page moving behind a menu. The 3D takes a rest too, once it's properly covered
    hold(on: boolean) {
      clearTimeout(cover)
      if (on) { lenis?.stop(); cover = setTimeout(() => { state.covered = true }, 700) }
      else { lenis?.start(); state.covered = false; opts.onChange() }
    },
  }
}
export type Scroll = ReturnType<typeof makeScroll>
