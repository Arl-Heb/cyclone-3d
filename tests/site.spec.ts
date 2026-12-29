import { expect, test, type Page } from '@playwright/test'

// Fails the test if anything goes wrong in the background, even if the page looks fine
function watch(page: Page) {
  const bad: string[] = []
  page.on('pageerror', (e) => bad.push(`error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') bad.push(`console: ${m.text()}`) })
  page.on('requestfailed', (r) => bad.push(`failed: ${r.url()}`))
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()}: ${r.url()}`) })
  return bad
}
const live = (page: Page) => expect(page.locator('html')).toHaveClass(/live/, { timeout: 90_000 })
const flat = (page: Page) => expect(page.locator('html')).toHaveClass(/flat/, { timeout: 30_000 })
// Jumps to a scene. 0 is the first one, 3 is the box at the end
const scene = async (page: Page, t: number) => {
  await page.evaluate((n) => scrollTo(0, n * document.querySelector<HTMLElement>('.stop')!.offsetHeight), t)
  await page.waitForTimeout(700)
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const isPhone = (page: Page) => page.viewportSize()!.width <= 820

// Shows the browser's own warnings in the log, which is where 3D problems turn up
test.beforeEach(({ page }, info) => {
  page.on('console', (m) => { if (process.env.CI && m.type() === 'warning') console.log(`[${info.title}] ${m.text().slice(0, 400)}`) })
})

test.describe('with 3D', () => {
  test('loads cleanly all the way down', async ({ page }) => {
    const bad = watch(page)
    await page.goto('/?tier=low'); await live(page)
    await expect(page.locator('#loader')).toBeHidden()
    for (const t of [1, 2, 3]) await scene(page, t)
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    expect(bad).toEqual([])
  })

  test('text holds still while its scene plays', async ({ page }) => {
    await page.goto('/?tier=low'); await live(page)
    for (const [t, id] of [[1.1, 'unwind'], [2.1, 'storm'], [3.1, 'box']] as const) {
      await scene(page, t)
      const top = await page.locator(`#${id} .pin`).evaluate((e) => e.getBoundingClientRect().top)
      expect(Math.abs(top)).toBeLessThan(1)
      await expect(page.locator(`#${id} h2`)).toBeVisible()
    }
    // Text from other scenes shouldn't be reachable while it's faded out
    await expect(page.locator('#rewind')).toBeHidden()
  })

  test('the box never sits under the words on a phone with an address bar', async ({ page }) => {
    test.slow()
    for (const [width, height] of [[385, 701], [360, 592], [320, 568]]) {
      await page.setViewportSize({ width, height })
      // The 3D is as tall as the screen without the address bar, and the text is as tall as the screen with it
      await page.goto('/?tier=low'); await page.addStyleTag({ content: '#stage canvas { height: calc(100vh + 56px) !important }' })
      await live(page); await page.evaluate(() => dispatchEvent(new Event('resize')))
      await page.setViewportSize({ width: width + 1, height }); await page.waitForTimeout(300)
      await scene(page, 3); await page.waitForTimeout(3500)
      const words = (await page.locator('#box .foot').boundingBox())!, head = (await page.locator('#box .head').boundingBox())!
      await page.addStyleTag({ content: '#track { visibility: hidden }' })
      const shot = (await page.screenshot()).toString('base64')
      // Counts box coloured dots in a slice of the screen
      const yellow = (from: number, to: number) => page.evaluate(async ([src, from, to]) => {
        const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode()
        const c = document.createElement('canvas'), k = i.width / innerWidth; c.width = i.width; c.height = i.height
        const g = c.getContext('2d')!; g.drawImage(i, 0, 0)
        const d = g.getImageData(0, Math.round(Number(from) * k), i.width, Math.round((Number(to) - Number(from)) * k)).data
        let n = 0; for (let p = 0; p < d.length; p += 4) if (d[p] > 200 && d[p + 1] > 185 && d[p + 2] < 90) n++
        return n
      }, [shot, from, to] as const)
      expect(await yellow(head.y + head.height, words.y)).toBeGreaterThan(2000)
      expect(await yellow(words.y, height)).toBeLessThan(40)
    }
  })

  test('scrolling back up gives the same picture', async ({ page }) => {
    // With motion turned off nothing floats, so the pictures can be compared
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?tier=low'); await live(page)
    const at = async (t: number) => {
      await scene(page, t); await page.waitForTimeout(800)
      // Copy the canvas on the same frame it's drawn, before the browser clears it
      return page.evaluate(() => new Promise<string>((done) => {
        dispatchEvent(new Event('scroll'))
        const c = document.getElementById('c') as HTMLCanvasElement
        let n = 0
        const look = () => { const u = c.toDataURL('image/png'); if (u.length > 9000 || ++n > 60) done(u); else { dispatchEvent(new Event('scroll')); requestAnimationFrame(look) } }
        requestAnimationFrame(look)
      }))
    }
    const down = [await at(0.5), await at(1.5), await at(2.6)]
    const up = [await at(2.6), await at(1.5), await at(0.5)].reverse()
    expect(new Set(down).size).toBe(3)
    // Graphics cards round see-through layers up or down by a hair, so a few dots can
    // be a shade or two out. Anything you could actually see still fails
    const furthest = (a: string, b: string) => page.evaluate(async (urls) => {
      const [x, y] = await Promise.all(urls.map(async (u) => {
        const im = new Image(); im.src = u; await im.decode()
        const k = document.createElement('canvas'); k.width = im.width; k.height = im.height
        const g = k.getContext('2d')!; g.drawImage(im, 0, 0)
        return g.getImageData(0, 0, k.width, k.height).data
      }))
      if (x.length !== y.length) return 255
      let most = 0, dots = 0
      for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - y[i]); most = Math.max(most, d); if (d > 3) dots++ }
      return dots < 60 && most <= 12 ? 0 : most
    }, [a, b])
    for (let i = 0; i < 3; i++) { expect(down[i].length).toBeGreaterThan(9000); expect(await furthest(up[i], down[i])).toBe(0) }
    expect(await furthest(down[0], down[1])).toBeGreaterThan(60)
  })

  test('the ice block turns with the keyboard and by dragging', async ({ page }) => {
    await page.goto('/?tier=low'); await live(page)
    const grab = page.locator('#grab')
    await grab.focus()
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight')
    await expect(grab).toHaveAttribute('aria-valuenow', '60')
    await expect(page.locator('#loader')).toBeHidden()
    const b = (await grab.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height * 0.45
    await page.mouse.move(x, y); await page.mouse.down()
    await page.mouse.move(x + 60, y, { steps: 6 }); await page.waitForTimeout(200); await page.mouse.up()
    await expect(grab).not.toHaveAttribute('aria-valuenow', '60')
  })

  test('ropes, wind and box all respond', async ({ page }) => {
    await page.goto('/?tier=low'); await live(page)
    await scene(page, 1.05)
    await page.locator('#rewind').click(); await expect(page.locator('#rewind')).toHaveText('Undo it again')
    await scene(page, 2.05)
    await page.locator('[data-wind="2"]').click()
    await expect(page.locator('#wind-note')).toContainText('towel')
    await expect(page.locator('[data-wind="1"]')).toHaveAttribute('aria-pressed', 'false')
    await scene(page, 3.05)
    // Tapping the box works the lid, and so does the keyboard
    const b = (await page.locator('#grab').boundingBox())!
    await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.6); await expect(page.locator('#lid')).toContainText('open it again')
    await page.locator('#grab').focus(); await page.keyboard.press('Enter'); await expect(page.locator('#lid')).toContainText('shut the lid')
  })

  test('headings act out what the ice block is doing', async ({ page }) => {
    await page.goto('/?tier=low'); await live(page); await expect(page.locator('#loader')).toBeHidden()
    const first = (id: string) => page.locator(`#${id} .word i`).first()
    await scene(page, 1)
    // Still one normal heading for screen readers
    await expect(page.getByRole('heading', { name: 'Come undone', exact: true })).toHaveCount(1)
    await page.locator('#rewind').click()
    await expect(first('unwind')).toHaveCSS('transform', 'none')
    await page.locator('#rewind').click()
    await expect(first('unwind')).not.toHaveCSS('transform', 'none')
    await scene(page, 2); await page.locator('[data-wind="0"]').click()
    await expect(first('storm')).toHaveCSS('transform', 'none')
    await scene(page, 3); await page.locator('#grab').focus(); await page.keyboard.press('Enter')
    await expect(first('box')).not.toHaveCSS('transform', 'none')
  })

  test('comes back after the graphics card drops out', async ({ page }) => {
    await page.goto('/?tier=low'); await live(page)
    await page.evaluate(() => (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
    await flat(page)
    await expect(page.locator('#poster')).toBeVisible()
    await live(page)
    await expect(page.locator('#poster')).toBeHidden()
  })

  test('the full quality version runs too', async ({ page }) => {
    test.skip(isPhone(page), 'phones never get this one')
    const bad = watch(page)
    await page.goto('/?tier=high'); await live(page)
    await scene(page, 1); await scene(page, 3)
    expect(bad).toEqual([])
  })
})

test.describe('getting around', () => {
  test('links land where they say', async ({ page }) => {
    await page.goto('/?tier=none'); await flat(page)
    const links = isPhone(page) ? '#menu nav a' : '.links a'
    for (const hash of ['#box', '#unwind', '#storm']) {
      // The menu hides on the way down, so nudge up to bring it back like a person would
      // The last glide can still be finishing, so keep trying until it sticks
      await expect(async () => {
        await page.evaluate(() => scrollBy(0, -120))
        await expect(page.locator('header')).not.toHaveClass(/away/, { timeout: 1000 })
      }).toPass()
      if (isPhone(page)) await page.locator('.menu-button').click()
      await page.locator(`${links}[href="${hash}"]`).click()
      await expect.poll(() => page.locator(hash).evaluate((e) => Math.abs(Math.round(e.getBoundingClientRect().top))), { timeout: 15_000 }).toBeLessThanOrEqual(2)
      expect(await page.evaluate(() => document.activeElement?.id)).toBe(hash.slice(1))
    }
    // Every link on the page has to point at something real
    expect(await page.locator('a[href^="#"]').evaluateAll((l) => l.filter((a) => !document.querySelector((a as HTMLAnchorElement).hash)).length)).toBe(0)
  })

  test('a link still lands right if you scroll just as the last glide ends', async ({ page }) => {
    await page.goto('/?tier=none'); await flat(page)
    const off = (id: string) => page.locator(id).evaluate((e) => Math.abs(Math.round(e.getBoundingClientRect().top)))
    for (const nudge of [-40, -120, 90]) {
      await page.evaluate(() => document.querySelector<HTMLElement>('.links a[href="#box"]')!.click())
      await expect.poll(() => off('#box'), { timeout: 15_000 }).toBeLessThanOrEqual(1)
      await page.evaluate((n) => { scrollBy(0, n); document.querySelector<HTMLElement>('.links a[href="#storm"]')!.click() }, nudge)
      await expect.poll(() => off('#storm'), { timeout: 15_000 }).toBeLessThanOrEqual(2)
    }
  })

  test('phone menu works by tap and keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/?tier=none'); await flat(page)
    const open = page.locator('.menu-button'), menu = page.locator('#menu')
    await open.click(); await expect(menu).toBeVisible(); await expect(open).toHaveAttribute('aria-expanded', 'true')
    // Tabbing round should never leave the menu
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement?.closest('#menu')))).toBe(true) }
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden(); await expect(open).toHaveAttribute('aria-expanded', 'false'); await expect(open).toBeFocused()
  })

  test('skip link is the first stop and jumps to the end', async ({ page, browserName }) => {
    await page.goto('/?tier=none'); await flat(page)
    // Safari only tabs to links with Option held down
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(page.locator('.skip')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => page.locator('#box').evaluate((e) => Math.abs(Math.round(e.getBoundingClientRect().top)))).toBeLessThanOrEqual(2)
  })

  test('the 3D page ends on the box, with two buttons that go to their own pages', async ({ page }) => {
    await page.goto('/?tier=none'); await flat(page)
    await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(500)
    await expect(page.locator('.picks a')).toHaveText(['Ingredients', 'Where to buy'])
    expect(await page.locator('.picks').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight })).toBe(true)
    for (const [id, name] of [['ingredients', 'Made\\sto twist'], ['where-to-buy', 'Where to buy']] as const) {
      const link = page.locator(`.picks [href="#${id}"]`), sheet = page.locator(`#${id}`)
      // Every way back: the button, Escape and the browser's own back button
      for (const back of [() => sheet.locator('.panel-close').click(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
        await page.evaluate(() => scrollTo(0, 1e6)); await link.click(); await expect(sheet).toBeVisible()
        expect(new URL(page.url()).hash).toBe(`#${id}`); await expect(page).toHaveTitle(new RegExp(name))
        expect(await sheet.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
        await back()
        await expect(sheet).toBeHidden()
        await expect.poll(() => new URL(page.url()).hash).toBe(''); await expect(page).toHaveTitle(/Twist it up/)
        // Coming back always starts the 3D from the top
        await page.waitForTimeout(150); expect(await page.evaluate(() => scrollY)).toBe(0)
      }
    }
    // A long page scrolls by itself, without moving the one behind
    await page.setViewportSize({ width: 1100, height: 600 }); await page.waitForTimeout(300)
    await page.evaluate(() => scrollTo(0, 1e6)); await page.locator('.picks [href="#ingredients"]').click()
    const sheet = page.locator('#ingredients')
    await sheet.evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished))) // wait for it to finish sliding up
    if (!isPhone(page) && test.info().project.name !== 'phone') { await page.mouse.move(500, 300); await page.mouse.wheel(0, 300); await expect.poll(() => sheet.evaluate((e) => e.scrollTop)).toBeGreaterThan(50) }
    // From one page to the other, then one step back to the box
    await page.locator('#ingredients .panel-top [href="#where-to-buy"]').click()
    await expect(page.locator('#where-to-buy')).toBeVisible(); await expect(sheet).toBeHidden()
    await page.goBack(); await expect(page.locator('#where-to-buy')).toBeHidden()
  })

  test('a link straight to a page opens it, with its pictures', async ({ page }) => {
    for (const id of ['ingredients', 'where-to-buy']) {
      await page.goto('about:blank'); await page.goto(`/?tier=none#${id}`); await flat(page)
      const sheet = page.locator(`#${id}`); await expect(sheet).toBeVisible()
      await expect.poll(() => sheet.locator('img').evaluateAll((l) => l.length > 0 && (l as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
      // Nothing gets cut off at the sides, headings included
      expect(await sheet.evaluate((d) => [...d.querySelectorAll('h2, h3, p, dd')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right > innerWidth - 8 }).map((e) => e.textContent))).toEqual([])
    }
    await expect(page.locator('.spot h3')).toHaveText(['Your local dairy or gas station', 'Your nearest supermarket'])
    await page.locator('#where-to-buy .name').click(); await expect(page.locator('#where-to-buy')).toBeHidden()
  })

  test('the 3D page always starts at the top', async ({ page }) => {
    const y = () => page.evaluate(() => scrollY)
    await page.goto('/?tier=none'); await flat(page)
    await page.evaluate(() => scrollTo(0, 1500)); await page.waitForTimeout(300)
    await page.reload(); await flat(page); await page.waitForTimeout(500); expect(await y()).toBe(0)
    await page.goto('about:blank'); await page.goto('/?tier=none#box'); await flat(page); await page.waitForTimeout(500); expect(await y()).toBe(0)
    await page.evaluate(() => scrollTo(0, 1500)); await page.goto('about:blank'); await page.goBack(); await page.waitForTimeout(800); expect(await y()).toBe(0)
  })

  test('menu hides going down on phones, and comes back going up or at the end', async ({ page }) => {
    test.skip(!isPhone(page), 'bigger screens keep it the whole time')
    await page.goto('/?tier=none'); await flat(page)
    const top = () => page.locator('header').evaluate((e) => Math.round(e.getBoundingClientRect().bottom))
    await page.evaluate(() => scrollTo(0, 1200)); await expect.poll(top).toBeLessThanOrEqual(0)
    await page.evaluate(() => scrollBy(0, -200)); await expect.poll(top).toBeGreaterThan(40)
    await page.evaluate(() => scrollBy(0, 500)); await expect.poll(top).toBeLessThanOrEqual(0)
    await page.evaluate(() => scrollTo(0, 1e6)); await expect.poll(top).toBeGreaterThan(40)
  })
})

test.describe('when things go wrong', () => {
  test('no 3D support shows the picture and all the words', async ({ page }) => {
    const bad = watch(page)
    await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null })
    await page.goto('/'); await flat(page)
    await expect(page.locator('#poster')).toBeVisible(); await expect(page.locator('h1')).toBeVisible(); await expect(page.locator('#loader')).toBeHidden()
    await expect(page.locator('#grab')).toBeHidden()
    expect(bad).toEqual([])
  })
  test('a missing texture falls back to the picture', async ({ page }) => {
    await page.route(/box-front.*webp/, (r) => r.abort())
    await page.goto('/?tier=low'); await flat(page)
    await expect(page.locator('#loader')).toBeHidden(); await expect(page.locator('#poster')).toBeVisible()
  })
  test('a download that never finishes gives up after 20 seconds', async ({ page }) => {
    await page.route(/stage.*js/, () => {})
    await page.goto('/', { waitUntil: 'commit' })
    await expect(page.locator('#loader')).toBeVisible()
    await flat(page)
    await expect(page.locator('#loader')).toBeHidden()
  })
  test('the loading screen clears even if no scripts arrive', async ({ page }) => {
    await page.route(/\.js$/, (r) => r.abort())
    await page.goto('/')
    await expect(page.locator('#loader')).toBeVisible()
    await page.evaluate(() => document.getElementById('loader')!.getAnimations().forEach((a) => a.finish()))
    await expect(page.locator('#loader')).toBeHidden()
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('.band')).toHaveCount(6)
  })
  test('motion turned off means no gliding and no fading', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?tier=low'); await live(page)
    await expect(page.locator('html')).not.toHaveClass(/lenis/)
    await scene(page, 2); await expect(page.locator('#storm .head')).toHaveCSS('opacity', '1')
  })
})

test.describe('fits every screen', () => {
  for (const [w, h, name] of [[320, 568, 'small phone'], [430, 932, 'big phone'], [844, 390, 'phone on its side'], [768, 1024, 'tablet'], [1024, 768, 'tablet on its side'], [1440, 900, 'laptop'], [2560, 1080, 'ultrawide']] as const) {
    test(`${name} ${w}x${h}`, async ({ page }) => {
      // Faded text sits slightly lower, so turn that off to measure where it ends up
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width: w, height: h })
      await page.goto('/?tier=none'); await flat(page)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      // Every scene's text has to fit on the screen, since it can't be scrolled to
      const spill = await page.locator('.stop :is(.head, .foot)').evaluateAll((l) => l.map((e) => { const p = e.closest('.pin')!.getBoundingClientRect(), c = e.getBoundingClientRect(); return { id: e.closest('section')!.id, over: Math.round(Math.max(p.top - c.top, c.bottom - p.bottom, -c.left, c.right - p.right)) } }).filter((x) => x.over > 0))
      expect(spill).toEqual([])
      // Big enough to tap
      const tiny = await page.locator('a, button, summary, input').evaluateAll((l) => l.filter((e) => (e as HTMLElement).offsetParent && !e.closest('.skip, #menu, footer') && getComputedStyle(e).pointerEvents !== 'none' && e.getBoundingClientRect().height < 44).map((e) => `${e.textContent} ${Math.round(e.getBoundingClientRect().height)}`))
      expect(tiny).toEqual([])
    })
  }
})
