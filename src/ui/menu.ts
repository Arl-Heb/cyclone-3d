import type { Scroll } from './scroll'

// The full screen menu for phones, and the two pages behind the buttons at the end.
// A real <dialog> looks after the hard parts: Escape closes it, and the keyboard and
// screen readers can't wander off behind it
export function makeMenu(scroll: Scroll) {
  const root = document.documentElement, title = document.title
  const all = [...document.querySelectorAll('dialog')]
  const menu = document.getElementById('menu') as HTMLDialogElement, pages = all.filter((d) => d !== menu)
  const button = document.querySelector<HTMLButtonElement>('.menu-button')!
  const page = (hash: string) => pages.find((d) => `#${d.id}` === hash)
  const sync = () => {
    const open = all.some((d) => d.open), here = pages.find((d) => d.open)
    button.setAttribute('aria-expanded', String(menu.open))
    root.classList.toggle('menu-open', open)
    document.title = here ? `${here.querySelector('h2')!.textContent}: Cyclone (unofficial)` : title
    scroll.hold(open)
  }
  const show = (d: HTMLDialogElement) => { if (d.open) return; d.showModal(); if (d !== menu) { d.tabIndex = -1; d.focus() } d.scrollTop = 0; sync() }

  // Shows whichever page the address asks for, or none. The browser's own back and
  // forward buttons come through here too
  const match = () => {
    const next = page(location.hash)
    if (next) show(next)
    pages.forEach((d) => { if (d !== next && d.open) d.close() })
  }
  pages.forEach((d) => {
    d.addEventListener('close', () => {
      // Closed by Escape, the Back button or a phone's back gesture, so the address has to catch up
      if (location.hash === `#${d.id}`) {
        if (history.state?.page) history.back()
        else history.replaceState(null, '', location.pathname + location.search)
      }
      sync()
      // Going back to the 3D always means going back to the start of it
      if (!all.some((o) => o.open)) { scroll.toTop(); document.getElementById('top')!.focus({ preventScroll: true }) }
    })
    d.querySelector('.panel-close')!.addEventListener('click', () => d.close())
  })
  addEventListener('popstate', match)

  menu.addEventListener('close', sync)
  menu.querySelector('.menu-close')!.addEventListener('click', () => menu.close())
  button.addEventListener('click', () => show(menu))
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return
    const inside = a.closest('dialog')
    // Close the menu first, then go wherever the link goes
    if (inside === menu) { menu.close(); sync() }
    if (page(a.hash)) {
      e.preventDefault()
      if (a.hash === location.hash) return
      // Going from one page to the other still takes one step back to the box
      if (inside && inside !== menu) history.replaceState(history.state, '', a.hash)
      else history.pushState({ page: true }, '', a.hash)
      match()
    } else if (inside && inside !== menu) { history.replaceState(null, '', location.pathname + location.search); match() }
  }, true)
  // So a link straight to one of the pages opens it
  match()
  // Turning the phone or widening the window brings the normal links back
  matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches && menu.open) menu.close() })
}
