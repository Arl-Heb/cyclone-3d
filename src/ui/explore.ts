import type { View } from '../three/stage'
import { FOLLOW, LAST } from '../config'
import { makeDrag } from './drag'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const TAU = Math.PI * 2

const WIND = [
  'Barely moving. You could still read the paper.',
  'Peach, pineapple and blueberry, all going the same way round.',
  'Hold on to your towel.',
]
const BITES = [
  ['Untouched', 'Go on, somebody has to start.'],
  ['First bite', 'Straight off the top corner.'],
  ['Getting there', 'You can see right down the middle.'],
  ['Nearly gone', 'Now it’s a race with the drips.'],
  ['Just the stick', 'There are six more coming up.'],
]

type Hands = Pick<View, 'spin' | 'shake' | 'wound' | 'wind' | 'blown' | 'bite' | 'shut'>

// All the bits you can play with. want is where each thing is heading, and live
// is where it's got to, so everything eases instead of jumping
export function makeExplore(calm: MediaQueryList, onChange: () => void) {
  const live: Hands = { spin: 0, shake: 0, wound: 0, wind: 1, blown: 0, bite: 1, shut: 0 }
  const want = { ...live }
  let coast = 0, grabbedAt = 0, t = 0

  // Turn the ice block, or the whole box when that's out
  const grab = $('grab')
  const describe = () => {
    const deg = ((Math.round((want.spin / TAU) * 360) % 360) + 360) % 360
    grab.setAttribute('aria-valuenow', String(deg))
    grab.setAttribute('aria-valuetext', deg < 45 || deg > 315 ? 'Front facing you' : deg < 135 ? 'Turned right' : deg <= 225 ? 'Back facing you' : 'Turned left')
  }
  const turn = (by: number) => { want.spin += by; grabbedAt = t; describe(); onChange() }
  const shake = () => { if (!calm.matches) live.shake = 1; onChange() }
  makeDrag(grab, {
    move: (dx) => { coast = 0; turn(dx * 0.0095) },
    release: (speed) => { coast = calm.matches ? 0 : Math.max(-9, Math.min(9, speed * 9.5)); onChange() },
    // While you're eating it, a tap is a bite. Any other time it just gives it a shake
    tap: () => { if (Math.abs(t - 3) < 0.5) chomp(); shake() },
    key: (dir) => turn((dir * TAU) / 12),
  })

  // Buttons that switch between two states
  const toggle = (id: string, key: 'wound' | 'shut', off: string, on: string) => {
    const b = $(id)
    b.addEventListener('click', () => { want[key] = want[key] ? 0 : 1; b.textContent = want[key] ? on : off; b.closest('section')!.classList.toggle('done', Boolean(want[key])); onChange() })
  }
  toggle('rewind', 'wound', 'Wind it back up', 'Undo it again')
  toggle('lid', 'shut', 'Shut the lid', 'Open it again')

  // How hard the wind blows
  const winds = [...document.querySelectorAll<HTMLButtonElement>('[data-wind]')], note = $('wind-note')
  winds.forEach((b) => b.addEventListener('click', () => {
    want.wind = Number(b.dataset.wind)
    winds.forEach((o) => o.setAttribute('aria-pressed', String(o === b)))
    note.textContent = WIND[want.wind]
    $('storm').dataset.blow = String(want.wind)
    onChange()
  }))

  // Eat it, by tapping the ice block or the button
  const out = $('bite-out'), next = $('bite-next'), heading = $('t-bite')
  function chomp() {
    want.bite = (want.bite + 1) % BITES.length
    const [name, line] = BITES[want.bite]
    out.querySelector('b')!.textContent = name; out.querySelector('span')!.textContent = line
    next.textContent = want.bite === BITES.length - 1 ? 'Start a new one' : 'Take a bite'
    // The heading melts a bit more each time, and loses a bite too
    heading.dataset.bites = String(want.bite)
    heading.style.setProperty('--melt', String(1979 + want.bite * 14))
    onChange()
  }
  next.addEventListener('click', chomp)

  let place = ''
  return {
    live, shake,
    // Moves everything along by one frame. Says whether anything is still moving
    frame(dt: number, scrollT: number) {
      t = scrollT
      if (coast) { want.spin += coast * dt; coast *= Math.exp(-2.4 * dt); if (Math.abs(coast) < 0.05) { coast = 0; describe() } }
      // Scrolling on turns it back round to the front
      if (want.spin && Math.abs(t - grabbedAt) > 0.55) { coast = 0; const home = Math.round(want.spin / TAU) * TAU; live.spin -= home; want.spin = 0; describe() }
      let moving = coast !== 0 || live.shake > 0
      for (const k of ['spin', 'wound', 'wind', 'bite', 'shut'] as const) {
        const gap = want[k] - live[k]
        if (calm.matches || Math.abs(gap) < 0.0005) { live[k] = want[k]; continue }
        live[k] += gap * (1 - Math.exp(-(k === 'spin' ? FOLLOW.spin : FOLLOW.choice) * dt))
        moving = true
      }
      // The wind adds up while the storm's on screen, so changing its strength never makes it jump
      if (!calm.matches && Math.abs(t - 2) < 0.95) live.blown += (live.wind * 0.32 + live.wind ** 3 * 0.09) * dt
      live.shake = Math.max(0, live.shake - dt / 0.9)
      return moving
    },
    // Keeps the grab area on top of the ice block
    follow(spot: { x: number; y: number; w: number; h: number }, visible: boolean) {
      const show = visible && t < LAST + 0.25
      if (grab.hidden === show) grab.hidden = !show
      if (!show) return
      const next = `${Math.round(spot.x - spot.w / 2)}px,${Math.round(spot.y - spot.h / 2)}px,${Math.round(spot.w)},${Math.round(spot.h)}`
      if (next === place) return
      place = next
      const [x, y, w, h] = next.split(',')
      grab.style.transform = `translate(${x}, ${y})`; grab.style.width = `${w}px`; grab.style.height = `${h}px`
    },
  }
}
