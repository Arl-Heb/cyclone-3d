// Cuts the scene headings into letters, so each heading can do what its scene is doing:
// one hangs loose, one gets blown about and one gets squashed by the lid. style.css does the moving
export function makeLetters() {
  for (const id of ['t-unwind', 't-storm', 't-box']) {
    const h = document.getElementById(id)!, name = h.textContent!.replace(/\s+/g, ' ').trim()
    // Screen readers get the whole thing in one go
    const whole = document.createElement('span'), show = document.createElement('span')
    whole.className = 'sr'; whole.textContent = name
    show.ariaHidden = 'true'
    let n = 0
    name.split(' ').forEach((word, i) => {
      if (i) show.append(id === 't-box' ? ' ' : document.createElement('br'), id === 't-box' ? '' : ' ')
      const w = document.createElement('span'); w.className = 'word'
      for (const c of word) {
        const l = document.createElement('i'); l.textContent = c
        // Different for every letter, but the same every visit
        l.style.setProperty('--n', String(n)); l.style.setProperty('--r', (Math.sin(n * 12.9 + 1) * 1).toFixed(2)); l.style.setProperty('--d', (Math.sin(n * 7.3 + 2) * 1).toFixed(2))
        w.append(l); n++
      }
      show.append(w)
    })
    h.replaceChildren(whole, show)
  }
}
