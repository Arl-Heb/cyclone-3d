import * as THREE from 'three'
import { BUDGET, JUICE, LAST, SCENES, type SceneKey, type Tier } from '../config'
import { BOX, loadTextures, makeBox } from './box'
import { blueberry, blurredSprite, chip, drip, peach, pineapple, rng } from './fruit'
import { BITES, BOTTOM, RADIUS, TOP, makeHero, makeKit, makeSmall, makeStickTexture } from './ice'
import { makeGrain, makeLights, makeStudio } from './studio'
import { makeSwirl } from './swirl'
import { makeSky } from './wall'
import { makeRibbon } from './words'

const { lerp, clamp, smoothstep, smootherstep, degToRad } = THREE.MathUtils
const TAU = Math.PI * 2, FOV = 30, TAN = Math.tan(degToRad(FOV / 2))
const COL = SCENES.map((k) => ({ sky: new THREE.Color(k.sky), low: new THREE.Color(k.low) }))
const YELLOW = new THREE.Color(JUICE)

// Everything that decides what one frame looks like. Same numbers in, same
// picture out, which is why scrolling backwards just works
export type View = {
  t: number // scroll position in scenes, a little behind the real one
  now: number // the real scroll position, right now
  time: number // seconds, for the floating and swirling
  px: number; py: number // mouse, -1 to 1
  spin: number // how far the ice block has been turned by hand, in radians
  shake: number // 1 right after a tap, fading to 0
  wound: number // 1 winds the loose ropes back up
  wind: number // 0 breeze, 1 gust, 2 cyclone
  blown: number // how far the wind has carried everything round so far
  bite: number // 0 untouched to 4 just the stick
  shut: number // 1 puts everything back in the box
}
export const REST: View = { t: 0, now: 0, time: 0, px: 0, py: 0, spin: 0, shake: 0, wound: 0, wind: 1, blown: 0, bite: 1, shut: 0 }

// Slow start, then picks up speed, like something being lifted
const rise = (k: number) => { const c = Math.max(0, k); return c * c * (3 - Math.min(c, 1) * 2) }
// Goes a little too far and settles back
const spring = (k: number) => { const c = clamp(k, 0, 1) - 1; return 1 + 2.3 * c ** 3 + 1.3 * c ** 2 }
// Where the six stand in the open box: x, z, how high, and how far they lean.
// The first is the main one
const SLOTS: [number, number, number, number][] = [
  [0.04, 0.16, 1.2, -0.03], [-0.66, 0.26, 0.86, 0.3], [0.72, 0.24, 0.9, -0.3], [-0.38, -0.3, 1.22, 0.14], [0.42, -0.3, 1.16, -0.17], [-0.86, -0.28, 0.98, 0.4],
]

export type Stage = Awaited<ReturnType<typeof createStage>>

// Builds the whole 3D scene and gives back what main.ts needs to run it
export async function createStage(canvas: HTMLCanvasElement, opts: { tier: Tier; cutout?: boolean; onProgress?: (k: number) => void }) {
  // cutout leaves out everything but the ice block, for making the pictures lower down the page
  const { tier, cutout = false } = opts, high = tier === 'high'
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: cutout, antialias: devicePixelRatio < 2 || !high, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = high
  renderer.shadowMap.type = THREE.PCFShadowMap

  let tex: Awaited<ReturnType<typeof loadTextures>>
  try {
    tex = await loadTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()), (k) => opts.onProgress?.(k * 0.6))
  } catch (e) { renderer.dispose(); throw e }

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40)
  const env = makeStudio(renderer), grain = makeGrain(), stickTex = makeStickTexture()
  scene.environment = env.texture
  scene.add(...makeLights(tier))
  const sky = makeSky()
  scene.add(sky.mesh)

  // The main ice block, with the headline wound round it and streaks of wind for the storm
  const kit = makeKit(grain, stickTex, tier)
  const hero = makeHero(kit, grain, tier), holder = new THREE.Group(), swirl = makeSwirl(tier), ribbon = makeRibbon('TWIST IT UP', tier)
  holder.add(hero.group, swirl.mesh, ribbon.mesh)
  scene.add(holder)

  // The box and the other five that come out of it
  const box = makeBox(tex), slots = new THREE.Group()
  scene.add(box.group)
  box.group.add(slots)
  const mates = SLOTS.slice(1).map(() => { const g = makeSmall(kit); slots.add(g); return g })

  // Chips of ice that jump out when the box opens
  const pr = rng(5)
  const frosty = new THREE.MeshPhysicalMaterial({ color: '#e9f8ff', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.5, transparent: true, opacity: 0.66, flatShading: true })
  const chips = [1, 2].map(chip)
  const popSeeds = Array.from({ length: high ? 54 : 32 }, () => ({ a: pr() * TAU, out: Math.pow(pr(), 0.7), h: pr(), s: 0.07 + 0.32 * Math.pow(pr(), 2.4), p: pr() * TAU }))
  const pop = new THREE.InstancedMesh(chips[0], frosty, popSeeds.length)
  pop.frustumCulled = false
  box.group.add(pop)

  // Fruit and ice caught in the wind. It all goes round the ice block in one big funnel,
  // narrow at the bottom and wide at the top
  const flesh = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, bumpMap: grain, bumpScale: 0.8, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.85 })
  const dusty = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, bumpMap: grain, bumpScale: 0.4, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#9fb2f0'), envMapIntensity: 0.75 })
  const r = rng(23), between = (a: number, b: number) => a + r() * (b - a), tint = new THREE.Color()
  type Kind = 'peach' | 'pineapple' | 'blueberry' | 'ice'
  // calm is how many are always about, and gusty is how many more the storm brings
  const layer = (kind: Kind, geo: THREE.BufferGeometry, mat: THREE.Material, calm: number, gusty: number, size: [number, number]) => {
    const n = calm + gusty, mesh = new THREE.InstancedMesh(geo, mat, n)
    mesh.frustumCulled = false; mesh.castShadow = high && kind !== 'ice'; mesh.receiveShadow = high
    const seeds = Array.from({ length: n }, (_, i) => {
      const g = between(0.86, 1.1)
      // No two are quite the same shade
      mesh.setColorAt(i, tint.setRGB(g * between(0.95, 1.05), g, g * between(0.92, 1.05)))
      return { a: r() * TAU, h: r(), out: between(-0.16, 0.3), s: between(...size), e: new THREE.Euler(r() * TAU, r() * TAU, r() * TAU), v: between(-1, 1), late: i >= calm }
    })
    scene.add(mesh)
    return { mesh, seeds, calm }
  }
  const k = high ? 1 : 0.6, some = (n: number) => Math.max(1, Math.round(n * k))
  const slices = [1, 2].map((i) => peach(tier, i)), ring = pineapple(tier), wedge = pineapple(tier, 0.24), berry = blueberry(tier)
  const layers = [
    ...slices.map((g) => layer('peach', g, flesh, some(4), some(9), [0.7, 1.05])),
    layer('pineapple', ring, flesh, some(4), some(8), [0.7, 1]),
    layer('pineapple', wedge, flesh, some(4), some(11), [0.85, 1.3]),
    layer('blueberry', berry, dusty, some(12), some(38), [0.55, 1.05]),
    ...chips.map((g) => layer('ice', g, frosty, some(6), some(14), [0.35, 1])),
  ]

  // Drips off the bottom as it melts, and crumbs that jump out with each bite
  const juicy = new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 })
  const drips = new THREE.InstancedMesh(drip(tier), juicy, 9), crumbs = new THREE.InstancedMesh(chips[0], juicy, high ? 72 : 48)
  const ICE = ['#dc0d24', '#9bd419', '#ffa183'].map((c) => new THREE.Color(c))
  const dripSeeds = Array.from({ length: drips.count }, (_, i) => { drips.setColorAt(i, ICE[i % 2]); return { a: i * 2.4, p: pr(), v: 0.16 + pr() * 0.12, s: 0.7 + pr() * 0.6 } })
  const crumbSeeds = Array.from({ length: crumbs.count }, (_, i) => { crumbs.setColorAt(i, ICE[i % 3]); return { a: pr() * TAU, out: 0.4 + pr() * 1.1, up: 0.5 + pr() * 1.1, s: 0.1 + 0.26 * pr() ** 2, spot: i } })
  drips.frustumCulled = crumbs.frustumCulled = false
  scene.add(drips); hero.group.add(crumbs)

  // Blurry fruit right in front of the camera
  const softTex = [blurredSprite(renderer, env.texture, slices[0], flesh, 4, 1.45), blurredSprite(renderer, env.texture, berry, dusty, 4, 2.4), blurredSprite(renderer, env.texture, ring, flesh, 4, 1.35)]
  const near = [-0.72, 0.8, 0.35, -0.55].map((y, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softTex[i % 3], transparent: true, depthWrite: false, toneMapped: false }))
    m.renderOrder = 10; scene.add(m)
    return { m, side: i % 2 ? 1 : -1, y, d: [2.0, 1.7, 2.6, 1.5, 2.3, 1.9][i], s: [0.66, 0.5, 0.46, 0.6, 0.52, 0.46][i], rot: i * 1.9 }
  })

  let W = 1, H = 1, quality = 1
  const resize = (q = quality) => {
    quality = q
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight
    const sharp = Math.min(devicePixelRatio || 1, BUDGET.density[tier], Math.sqrt(BUDGET.pixels[tier] / (W * H)))
    renderer.setPixelRatio(sharp * quality)
    renderer.setSize(W, H, false)
    camera.aspect = W / H; camera.updateProjectionMatrix()
  }

  // Where the frosty white background finishes. scroll.ts works it out from the page layout
  let out = LAST + 0.6
  // Where the ice block is on screen, so the drag area can sit right on top of it
  const spot = { x: 0, y: 0, w: 0, h: 0 }

  // Made once and reused, so scrolling never has to stop for memory clean-up
  const from = new THREE.Vector3(), to = new THREE.Vector3(), pos = new THREE.Vector3(), scl = new THREE.Vector3()
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), eu = new THREE.Euler()

  // Where the words sit in each scene, in screen halves from the middle: left, right,
  // bottom, top. Fruit shrinks away from here so the text stays easy to read
  const TEXT: { wide: number[][]; tall: number[][] }[] = [
    { wide: [[-1, -0.42, -1, -0.45], [0.42, 1, -1, -0.6]], tall: [[-1, 1, -1, -0.5]] },
    { wide: [[-1, -0.3, 0.15, 0.85], [0.36, 1, -0.95, 0]], tall: [[-1, 1, 0.5, 0.95], [-1, 1, -1, -0.42]] },
    { wide: [[-1, -0.36, -0.95, -0.2], [0.32, 1, 0.1, 0.9]], tall: [[-1, 1, 0.5, 0.95], [-1, 1, -1, -0.42]] },
    { wide: [[0.26, 1, 0.1, 0.85], [-1, -0.32, -0.95, -0.1]], tall: [[-1, 1, 0.5, 0.95], [-1, 1, -1, -0.42]] },
    { wide: [[-0.7, 0.7, 0.5, 0.95], [-1, -0.42, -1, -0.5], [0.42, 1, -1, -0.5]], tall: [[-1, 1, 0.45, 0.95], [-1, 1, -1, -0.5]] },
  ]

  function render(v: View) {
    const { t, now, time, px, py } = v
    // Tall screens put the heading on top, the ice block in the middle and everything else below
    const tall = W / H < 0.85
    // Which two scenes we're between, and how far through
    const seg = clamp(Math.floor(t), 0, LAST - 1)
    const e = smootherstep(clamp(t - seg, 0, 1), 0.08, 0.92)
    const A = SCENES[seg], B = SCENES[seg + 1]
    // Little phones lose more of the screen to text, so step back
    const squeeze = tall ? 1 - smoothstep(H, 540, 780) : 0
    const pose = (n: 'x' | 'y' | 'z') => (tall ? lerp(A.phone[n], B.phone[n], e) + squeeze * { x: 0, y: 0.1, z: 2.2 }[n] : lerp(A[n], B[n], e))
    const at = (n: keyof Pick<SceneKey, 'rx' | 'ry' | 'rz'>) => lerp(A[n], B[n], e)
    const during = (c: number, w: number) => smoothstep(t, c - w, c - w * 0.35) * (1 - smoothstep(t, c + w * 0.35, c + w))
    // The ending: the sky turns yellow while the box drops away. The colour uses the
    // real scroll position, so it's always finished before the next section shows
    const juice = smootherstep(now, LAST + 0.14, out)
    const storm = during(2, 0.9), gale = storm * smoothstep(v.wind, 0.6, 2)

    const U = sky.uniforms
    U.top.value.copy(COL[seg].sky); U.nextTop.value.copy(COL[seg + 1].sky)
    U.low.value.copy(COL[seg].low); U.nextLow.value.copy(COL[seg + 1].low)
    U.wipe.value = e
    if (juice > 0) { U.top.value.copy(COL[LAST].sky); U.low.value.copy(COL[LAST].low); U.nextTop.value.copy(YELLOW); U.nextLow.value.copy(YELLOW); U.wipe.value = juice }
    U.clouds.value = (1 - juice) * (1 - 0.35 * during(1, 0.8))
    U.wild.value = storm; U.night.value = smoothstep(t, 3.5, 4) * (1 - juice)
    U.turn.value = time * 0.03 + t * 0.8 + v.blown * 0.16
    U.asp.value = W / H; U.c.value.set(0, tall ? 0.1 : -0.05)

    // Pull back a touch in the middle of each move, and rattle a bit in a proper cyclone
    camera.position.set(px * 0.26 + Math.sin(time * 23) * 0.012 * gale, py * 0.16 + Math.sin(time * 29) * 0.012 * gale, pose('z') + Math.sin(Math.PI * e) * 0.4)
    camera.lookAt(px * 0.05, 0, 0)

    // How much has been eaten. The picture follows what's left up and down the stick
    const eating = during(3, 0.75), bite = v.bite * smoothstep(t, 2.5, 2.92) * (1 - smoothstep(t, 3.16, 3.4))
    hero.bite(bite)
    const drop = eating * (bite < 2 ? 0.52 * Math.max(0, bite - 1) : bite < 3 ? lerp(0.52, 0.95, bite - 2) : lerp(0.95, 0.75, bite - 3)) * (tall ? 0.8 : 1)
    // Comes undone in the second scene
    const loose = smoothstep(t, 0.42, 0.95) * (1 - smoothstep(t, 1.22, 1.72)) * (1 - v.wound)
    hero.unwind(loose, time)

    // Main ice block
    const jolt = v.shake * v.shake
    // It jumps up out of the way while the box slides in below, then drops in through the open lid
    const b = t - LAST + 1, hop = smoothstep(b, 0.08, 0.44) * (1 - smoothstep(b, 0.66, 0.95)) * (tall ? 3.1 : 2.5)
    holder.position.set(pose('x'), pose('y') + drop + Math.sin(time * 0.8) * 0.035 + Math.sin(time * 41) * 0.05 * jolt + hop, 0)
    holder.rotation.set(at('rx') - py * 0.05, 0, at('rz') + Math.sin(time * 0.5) * 0.015 + Math.sin(time * 33) * 0.09 * jolt + Math.sin(time * 2.3) * 0.07 * gale)
    holder.scale.setScalar(1)
    hero.group.rotation.y = at('ry') + px * 0.18 + Math.sin(time * 0.35) * 0.06 + v.spin + time * 0.25 * loose + v.blown * storm

    // Drips swell on the bottom edge, then let go and fall straight down
    const melting = Math.max(1 - smoothstep(t, 0.12, 0.4), eating * (1 - smoothstep(bite, 2.6, 3.2)))
    drips.visible = melting > 0.01
    if (drips.visible) {
      holder.updateMatrixWorld()
      dripSeeds.forEach((d, i) => {
        const k = (d.p + time * d.v) % 1, grow = smoothstep(k, 0, 0.62), fall = Math.max(0, k - 0.62) / 0.38, s = d.s * grow * melting * (1 - smoothstep(fall, 0.22, 0.42)) + 1e-5 // gone before it gets to the words
        pos.set(Math.sin(d.a) * RADIUS * 0.8, BOTTOM + 0.02, Math.cos(d.a) * RADIUS * 0.8)
        holder.localToWorld(pos); pos.y -= 0.07 * s + 5 * fall * fall
        drips.setMatrixAt(i, m4.compose(pos, q.identity(), scl.set(s, s * (1 + 0.5 * Math.min(1, fall * 4)), s)))
      })
      drips.instanceMatrix.needsUpdate = true
    }
    // Which bite is being taken, and how far through it is
    const chew = Math.min(3, Math.floor(bite)), pop01 = bite - chew
    crumbs.visible = bite > 0.02 && bite < 3.98 && pop01 > 0.02 && pop01 < 0.98
    if (crumbs.visible) {
      const mine = BITES.filter((b) => b[4] === chew + 1)
      crumbSeeds.forEach((d, i) => {
        const b = mine[d.spot % mine.length], f = pop01 * 1.15
        pos.set(b[0] + Math.sin(d.a) * d.out * f, Math.min(TOP, b[2] + 0.3) + d.up * f * 1.5 - 1.9 * f * f, b[1] + Math.cos(d.a) * d.out * f)
        const s = d.s * Math.sin(Math.PI * pop01) ** 0.6 + 1e-5
        q.setFromEuler(eu.set(d.a + f * 5, d.a * 2, f * 4))
        crumbs.setMatrixAt(i, m4.compose(pos, q, scl.set(s, s, s)))
      })
      crumbs.instanceMatrix.needsUpdate = true
    }

    // The headline flies off as you start scrolling. The wind picks up for the storm
    ribbon.update(smoothstep(t, 0.04, 0.62), time, tall ? 0.9 : 1, v.spin)
    swirl.update(-0.1, 1.05, time * (1 + storm) + v.blown * 1.5, storm * lerp(0.25, 1, v.wind / 2))
    swirl.mesh.scale.set(1.25, 1.1, 1.25)

    // The box comes up from underneath and opens, and all six drop in
    const boxed = smootherstep(b, 0.44, 0.94), arrive = smootherstep(b, 0.24, 0.68), gone = Math.max(0, now - LAST - 0.16) / 0.5
    box.group.visible = arrive > 0.001 && juice < 1
    if (box.group.visible) {
      const P = SCENES[LAST], home = tall ? P.phone : P, size = tall ? 0.8 : 0.86
      const shut = smoothstep(v.shut, 0, 1), opened = smoothstep(b, 0.42, 0.7) * (1 - smoothstep(shut, 0.45, 1))
      box.group.position.set(home.x, home.y - 4.6 * (1 - spring(arrive)) - 6 * rise(gone) + Math.sin(time * 0.8) * 0.02 + shut * 0.4 + Math.sin(time * 41) * 0.04 * jolt, 0)
      box.group.rotation.set(0.34 - py * 0.05, P.ry + px * 0.16 + v.spin - (1 - arrive) * 2.4 + gone * 1.2, Math.sin(time * 33) * 0.05 * jolt)
      box.group.scale.setScalar(size)
      box.open(opened)
      box.group.updateMatrixWorld()
      // They fall in one after another from way up high, and all duck down when it shuts
      const place = (o: THREE.Object3D, i: number) => {
        const [x, z, h, lean] = SLOTS[i], land = smoothstep(b, 0.5 + i * 0.045, 0.74 + i * 0.045), up = spring(land) * (1 - smoothstep(shut, 0, 0.62))
        const s = lerp(0.36, 0.66, 1 - smoothstep(shut, 0.05, 0.62))
        o.position.set(x * lerp(0.7, 1.06, up), lerp(shut > 0 ? -BOX.h * 0.02 : h, h, up) + (1 - land) ** 2 * 5.5 + Math.sin(time * 1.1 + i * 1.9) * 0.022 * up, z)
        o.rotation.set(0.05 * up, i * 1.3 + Math.sin(time * 0.4 + i) * 0.12 + (1 - land) * 5, lean * up)
        o.scale.setScalar(s)
      }
      mates.forEach((m, i) => { place(m, i + 1); m.visible = shut < 0.97 })
      // The main one joins them
      if (boxed > 0) {
        from.copy(holder.position); q.copy(holder.quaternion)
        const ry = hero.group.rotation.y
        place(slots, 0)
        if (v.shut === 0) slots.position.y = SLOTS[0][2] + Math.sin(time * 1.1) * 0.022 // comes in from above, so it never goes through the lid
        const spin = slots.rotation.y; slots.rotation.y = 0; slots.updateMatrix()
        m4.multiplyMatrices(box.group.matrixWorld, slots.matrix).decompose(to, q2, scl)
        to.y += hop // it lands from above
        slots.position.set(0, 0, 0); slots.rotation.set(0, 0, 0); slots.scale.setScalar(1)
        holder.position.lerpVectors(from, to, boxed)
        holder.quaternion.slerpQuaternions(q, q2, boxed)
        holder.scale.setScalar(lerp(1, scl.x, boxed))
        hero.group.rotation.y = ry + spin * boxed - v.spin * boxed
      }
      // Bits of ice fly out as the lid goes up
      const burst = smoothstep(opened, 0.2, 1)
      pop.visible = burst > 0.01
      if (pop.visible) {
        popSeeds.forEach((d, i) => {
          const up = burst * (0.5 + d.h * 1.7), w = burst * d.out * (0.5 + d.h * 0.95)
          pos.set(Math.cos(d.a) * w * 1.5, BOX.h * 0.3 + up + Math.sin(time * 0.8 + d.p) * 0.03, Math.sin(d.a) * w * 0.8)
          const s = d.s * smoothstep(burst, d.h * 0.3, d.h * 0.3 + 0.5) + 1e-5
          q.setFromEuler(eu.set(d.p + time * 0.2, d.a + burst * 3, d.p * 2))
          pop.setMatrixAt(i, m4.compose(pos, q, scl.set(s, s, s)))
        })
        pop.instanceMatrix.needsUpdate = true
      }
    }
    hero.group.visible = juice < 1 && !(boxed > 0.9 && v.shut > 0.97)

    // In the box scene the whole box can be grabbed
    const inBox = boxed > 0.5
    pos.copy(inBox ? box.group.position : holder.position)
    if (inBox) pos.y += 0.5
    pos.project(camera)
    spot.x = (pos.x * 0.5 + 0.5) * W; spot.y = (0.5 - pos.y * 0.5) * H
    spot.h = ((inBox ? 2.6 : 3) / (2 * TAN * camera.position.z)) * H; spot.w = spot.h * (inBox ? 0.95 : lerp(0.36, 0.6, loose))

    // The funnel. Everything in it goes round at its own height, faster lower down
    const near01 = clamp(1 - Math.abs(t - Math.round(t)) / 0.42, 0, 1), here = TEXT[clamp(Math.round(t), 0, LAST)][tall ? 'tall' : 'wide'], show = smoothstep(near01, 0, 0.6)
    const halfW = TAN * camera.aspect, wide = tall ? 0.6 : 1
    const spread = wide * (1.12 + 0.3 * during(1, 0.7) - 0.16 * storm + 0.3 * eating + 0.45 * smoothstep(t, 3.4, 4)), tallness = lerp(2.5, 2.05, storm)
    q2.setFromEuler(eu.set(at('rx') * 0.9, 0, at('rz') * 1.4))
    for (const l of layers) {
      l.mesh.count = storm > 0 ? l.seeds.length : l.calm
      l.mesh.visible = juice < 1
      if (l.mesh.visible) for (let i = 0; i < l.mesh.count; i++) {
        const d = l.seeds[i]
        // Climbs slowly, then starts again from the bottom
        const h = (d.h + t * 0.24 + time * 0.012 + v.blown * 0.05) % 1, fast = 1.5 - h
        const a = d.a + time * 0.16 * fast + t * 1.9 * fast + v.blown * fast * 1.5
        const R = (0.95 + 2.1 * h ** 1.5 + d.out * (0.5 + h)) * spread, x = Math.sin(a) * R, z = Math.cos(a) * R
        pos.set(x, (h - 0.5) * 2 * tallness + d.v * 0.14, z > 0 ? z * 0.62 : z).applyQuaternion(q2)
        // Shrink anything floating behind the text
        const depth = camera.position.z - pos.z, sx = pos.x / (halfW * depth), sy = pos.y / (TAN * depth)
        let hide = 0
        for (const [x0, x1, y0, y1] of here) hide = Math.max(hide, smoothstep(sx, x0 - 0.08, x0 + 0.04) * (1 - smoothstep(sx, x1 - 0.04, x1 + 0.08)) * smoothstep(sy, y0 - 0.12, y0) * (1 - smoothstep(sy, y1, y1 + 0.1)))
        const top = smoothstep(sy, 0.64, 0.8) * smoothstep(Math.abs(sx), 0.2, 0.34) // the menu
        // Only the storm gets to throw things right in front of the ice block
        const close = (z > 0 ? 1 - storm : Math.max(eating, smoothstep(t, 3.4, 3.8))) * (1 - smoothstep(Math.abs(pos.x), 0.7 + 0.35 * during(0, 0.7), 1.05 + 0.35 * during(0, 0.7)))
        const ends = smoothstep(h, 0, 0.1) * (1 - smoothstep(h, 0.9, 1))
        const s = d.s * ends * (d.late ? storm * smoothstep(v.wind + 0.6, i / l.seeds.length, i / l.seeds.length + 0.7) : 1) * (tall ? 0.8 : 1) * (1 - juice) * (1 - Math.min(1, Math.max(hide * show, top, close))) + 1e-5
        const tumble = time * 0.3 + t * 2 + v.blown * 1.6
        q.setFromEuler(eu.set(d.e.x + tumble * d.v, d.e.y + tumble * 0.6, d.e.z + tumble * d.v * 0.5))
        l.mesh.setMatrixAt(i, m4.compose(pos, q, scl.set(s, s, s)))
      }
      l.mesh.instanceMatrix.needsUpdate = true
    }

    // Blurry bits that whip past the lens, only while things are moving between scenes
    near.forEach((n, i) => {
      const past = (t * 1.6 + i * 0.27 + v.blown * 0.35) % 1, rush = Math.sin(Math.PI * clamp(t - seg, 0, 1)) ** 2
      n.m.visible = juice < 1 && rush > 0.02
      if (!n.m.visible) return
      const hh = TAN * n.d
      n.m.position.set(camera.position.x + (past * 2 - 1) * n.side * hh * camera.aspect * 1.5, camera.position.y + (n.y + Math.sin(past * Math.PI) * 0.25) * hh, camera.position.z - n.d)
      n.m.scale.setScalar(n.s * hh * 1.5 * (tall ? 0.56 : 1)); n.m.rotation.z = n.rot + past * 4 * n.side
      n.m.material.opacity = 0.9 * rush * (1 - juice)
    })

    if (cutout) { sky.mesh.visible = ribbon.mesh.visible = swirl.mesh.visible = drips.visible = crumbs.visible = false; for (const l of layers) l.mesh.visible = false; for (const n of near) n.m.visible = false }
    renderer.render(scene, camera)
  }

  // Draw every scene once while the loading screen is still up. Otherwise the
  // graphics card sets things up the first time you scroll to them, and it hitches
  const warm = async () => {
    // Lets the graphics card prepare everything side by side where it can, without freezing the page
    await renderer.compileAsync(scene, camera)
    // A tiny picture sets things up just as well as a full one
    renderer.setPixelRatio(0.25)
    const stops = [0, 0.6, 1, 2, 2.75, 3, 3.7, 4]
    for (const [i, t] of stops.entries()) {
      render({ ...REST, t, now: t })
      opts.onProgress?.(0.6 + (0.4 * (i + 1)) / stops.length)
      await new Promise((done) => setTimeout(done))
    }
    resize()
  }

  // Hands all the graphics memory back
  const dispose = () => {
    const bin = new Set<{ dispose(): void }>([env, grain, stickTex, ribbon.map, ...Object.values(tex), ...softTex])
    scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.Light) bin.add(o)
      if (!(o instanceof THREE.Mesh)) return
      bin.add(o.geometry)
      for (const m of [o.material].flat() as THREE.Material[]) {
        bin.add(m)
        if (m instanceof THREE.MeshBasicMaterial) for (const x of [m.map, m.alphaMap]) if (x) bin.add(x)
      }
    })
    bin.forEach((b) => b.dispose())
    renderer.dispose()
  }

  resize()
  return { render, warm, resize, dispose, spot, setOut: (n: number) => { out = n } }
}
