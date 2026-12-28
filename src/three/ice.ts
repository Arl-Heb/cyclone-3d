import * as THREE from 'three'
import type { Tier } from '../config'

// Sizes were measured off a photo of the real thing. The ice runs from BOTTOM to TOP
// and the stick carries on underneath
export const TOP = 1.47, BOTTOM = -0.78, RADIUS = 0.36, BULGE = 0.05, PITCH = 0.36, CORNER = 0.1, CORE = 0.225
const TAU = Math.PI * 2
const { lerp, clamp, smoothstep } = THREE.MathUtils

// Two ropes of ice wound round a peach middle. This says how far a rope sticks out
// at any angle and height, and it's the same sum the shader does for the colours
const bulge = (a: number, y: number) => {
  const v = (y / PITCH + a / TAU) * 2, w = v - Math.floor(v), d = Math.abs(2 * w - 1)
  return BULGE * Math.pow(Math.max(0, 1 - Math.pow(d, 2.5)), 0.6) + 0.004 * Math.sin(a * 3 + y * 5) + 0.003 * Math.sin(a * 2 - y * 11)
}

// The outside of the ice as one skin: across the bottom, up the side and over the top
function makeSkin(rows: number, cols: number) {
  type Rib = { r: number; y: number; nr: number; ny: number; k: number }
  const ribs: Rib[] = []
  const end = (dir: 1 | -1) => {
    const edge = dir > 0 ? TOP : BOTTOM, out: Rib[] = []
    for (let i = 0; i < 7; i++) out.push({ r: Math.max(0.0001, (i / 7) * (RADIUS - CORNER)), y: edge + dir * 0.018 * (1 - (i / 7) ** 2), nr: 0, ny: dir, k: 0 })
    for (let i = 0; i <= 8; i++) {
      const b = (i / 8) * (Math.PI / 2)
      out.push({ r: RADIUS - CORNER + Math.sin(b) * CORNER, y: edge - dir * CORNER + dir * Math.cos(b) * CORNER, nr: Math.sin(b), ny: dir * Math.cos(b), k: smoothstep(i / 8, 0, 0.8) })
    }
    return out
  }
  ribs.push(...end(-1))
  for (let i = 1; i < rows; i++) ribs.push({ r: RADIUS, y: lerp(BOTTOM + CORNER, TOP - CORNER, i / rows), nr: 1, ny: 0, k: 1 })
  ribs.push(...end(1).reverse())

  const at = (rib: Rib, a: number, out: THREE.Vector3) => {
    const h = bulge(a, rib.y) * rib.k, r = rib.r + rib.nr * h
    return out.set(Math.sin(a) * r, rib.y + rib.ny * h, Math.cos(a) * r)
  }
  const n = ribs.length, pos = new Float32Array(n * (cols + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array(n * (cols + 1) * 2), idx: number[] = []
  const p = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), b1 = new THREE.Vector3(), b2 = new THREE.Vector3()
  for (let i = 0; i < n; i++) for (let j = 0; j <= cols; j++) {
    const v = i * (cols + 1) + j, a = (j / cols) * TAU
    at(ribs[i], a, p).toArray(pos, v * 3)
    // Work the slope out from the points either side
    at(ribs[i], a + 0.02, a1).sub(at(ribs[i], a - 0.02, a2))
    at(ribs[Math.min(n - 1, i + 1)], a, b1).sub(at(ribs[Math.max(0, i - 1)], a, b2))
    if (ribs[i].r < 0.001) a1.set(0, ribs[i].ny, 0); else a1.cross(b1).normalize().negate()
    if (a1.x * p.x + a1.z * p.z + a1.y * ribs[i].ny < 0) a1.negate()
    a1.toArray(nor, v * 3)
    uv.set([(j / cols) * 5, (ribs[i].y + ribs[i].r * ribs[i].ny) * 2], v * 2)
    if (i < n - 1 && j < cols) idx.push(v, v + 1, v + cols + 1, v + 1, v + cols + 2, v + cols + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// Each row is one bite: x, z, how deep it ends up, how wide, and which bite it belongs to.
// The first is the one off the front corner, and the rest come in threes that go right across
export const BITES: [number, number, number, number, number][] = [
  [0.17, 0.25, 0.98, 0.33, 1],
  [0.17, 0.16, 0.7, 0.62, 2], [-0.2, 0.08, 0.79, 0.62, 2], [0.02, -0.22, 0.83, 0.62, 2],
  [-0.15, 0.17, 0.04, 0.62, 3], [0.21, 0.06, 0.12, 0.62, 3], [-0.03, -0.22, 0.17, 0.62, 3],
  [0.12, 0.18, -1.5, 0.62, 4], [-0.2, 0.02, -1.45, 0.62, 4], [0.1, -0.2, -1.4, 0.62, 4],
]

const n1 = (x: number) => x.toFixed(4)
// Bits of shader shared by the outside and the bitten part
const SHARED = `
  varying vec3 vP;
  float hash(vec3 q){ return fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float soft(vec3 q){
    vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float turns(vec3 q){ return (q.y / ${n1(PITCH)} + atan(q.x, q.z) / ${n1(TAU)}) * 2.0; }`
// How high the ice is left standing after the bites
const HEIGHT = `
  uniform vec4 uBite[${BITES.length}];
  float left(vec2 q){
    float h = 9.0;
    for (int i = 0; i < ${BITES.length}; i++) { float d = distance(q, uBite[i].xy) / uBite[i].w; h = min(h, uBite[i].z + 0.5 * d * d * sqrt(d)); }
    return h + 0.016 * sin(q.x * 37.0 + q.y * 11.0) * sin(q.y * 41.0 - q.x * 7.0) + 0.008 * sin(q.x * 83.0) * sin(q.y * 77.0 + q.x * 20.0);
  }`

export type Kit = ReturnType<typeof makeKit>

// The shapes and materials, made once so every ice block can share them
export function makeKit(grain: THREE.Texture, stickTex: THREE.Texture, tier: Tier) {
  const high = tier === 'high'
  const frost = { roughness: 0.5, clearcoat: 0.32, clearcoatRoughness: 0.36, envMapIntensity: 0.62 }
  const skin = (bitten: boolean) => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', ...frost, ...(bitten ? { bumpMap: grain, bumpScale: high ? 2.6 : 2.2, roughnessMap: grain } : {}) })
    m.onBeforeCompile = (sh) => {
      if (bitten) sh.uniforms.uBite = uBite
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${SHARED}\n${bitten ? HEIGHT : ''}`)
        .replace('#include <color_fragment>', `
          ${bitten ? 'if (vP.y > left(vP.xz) + 0.003) discard;' : ''}
          float v = turns(vP), w = fract(v), isRed = step(1.0, mod(v, 2.0));
          float cloud = soft(vP * 7.0);
          vec3 green = mix(vec3(0.27, 0.62, 0.03), vec3(0.50, 0.50, 0.03), cloud * 0.8);
          vec3 red = mix(vec3(0.36, 0.004, 0.022), vec3(0.60, 0.008, 0.035), cloud);
          diffuseColor.rgb = mix(green, red, isRed);
          // Dark down in the grooves, and the underside of each rope a little dimmer than the top
          float groove = smoothstep(0.0, 0.2, w) * smoothstep(0.0, 0.14, 1.0 - w);
          diffuseColor.rgb *= mix(0.42, 1.0, groove);
          // You can see the peach middle on the flat ends
          float flatEnd = max(smoothstep(${n1(TOP - 0.02)}, ${n1(TOP - 0.003)}, vP.y), 1.0 - smoothstep(${n1(BOTTOM + 0.003)}, ${n1(BOTTOM + 0.02)}, vP.y));
          float mid = 1.0 - smoothstep(${n1(CORE - 0.02)}, ${n1(CORE + 0.012)}, length(vP.xz) + (cloud - 0.5) * 0.03);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.50, 0.31), flatEnd * mid);
          // A thin breath of frost, patchy like it is straight out of the freezer
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.86, 0.80), smoothstep(0.45, 0.95, soft(vP * vec3(9.0, 14.0, 9.0) + 7.0)) * 0.1 * (1.0 - flatEnd * mid));
          // Tiny specks of it too
          ${bitten ? 'float speck = smoothstep(0.93, 1.0, soft(vP * 95.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), speck * 0.4);' : ''}`)
        // Light gets into ice and glows back out, most of all round the edges
        .replace('#include <opaque_fragment>', `
          float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * (0.2 + 0.34 * pow(1.0 - facing, 2.0)) + vec3(0.9, 0.95, 1.0) * pow(1.0 - facing, 4.0) * 0.1;
          // No shine right down in the groove
          outgoingLight *= mix(0.4, 1.0, max(groove, flatEnd));
          #include <opaque_fragment>`)
    }
    return m
  }
  const uBite = { value: BITES.map((b) => new THREE.Vector4(b[0], b[1], 9, b[3])) }

  // The bitten part: a disc pushed down into the shape of the bites, coloured by whatever
  // it's cutting through
  const cut = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.7, side: THREE.DoubleSide })
  cut.onBeforeCompile = (sh) => {
    sh.uniforms.uBite = uBite
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP;\n${HEIGHT}`)
      .replace('#include <beginnormal_vertex>', `
        float e = 0.008, hx = left(position.xz + vec2(e, 0.0)) - left(position.xz - vec2(e, 0.0)), hz = left(position.xz + vec2(0.0, e)) - left(position.xz - vec2(0.0, e));
        vec3 objectNormal = normalize(vec3(-hx, 2.0 * e, -hz));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, left(position.xz), position.z); vP = transformed;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARED}`)
      .replace('#include <color_fragment>', `
        float r = length(vP.xz), v = turns(vP), w = fract(v), dd = abs(2.0 * w - 1.0);
        float rope = ${n1(BULGE)} * pow(max(0.0, 1.0 - pow(dd, 2.5)), 0.6);
        // Trim it to exactly where the outside is, round corners and all
        float over = max(max(vP.y - ${n1(TOP - CORNER)}, ${n1(BOTTOM + CORNER)} - vP.y), 0.0), past = max(0.0, r - ${n1(RADIUS - CORNER)});
        float bend = over > 0.0 ? smoothstep(0.0, 0.8, 1.0 - atan(over, max(past, 0.0001)) / 1.5708) : 1.0;
        if (over > 0.0 ? (past > 0.0 ? length(vec2(past, over)) > ${n1(CORNER + 0.003)} + rope * bend : over > ${n1(CORNER)} + 0.019 * (1.0 - r * r * ${n1(1 / (RADIUS - CORNER) ** 2)})) : r > ${n1(RADIUS + 0.004)} + rope) discard;
        float grit = soft(vP * 88.0) * 0.6 + soft(vP * 40.0) * 0.4, fine = soft(vP * 170.0), cloud = soft(vP * 13.0);
        // Each rope is a round slice, brighter in the middle and yellow where two meet
        float round_ = smoothstep(1.0, 0.25, length(vec2(dd, (r - ${n1((CORE + RADIUS + BULGE) / 2)}) / ${n1((RADIUS + BULGE - CORE) / 2)})) + (grit - 0.5) * 0.4);
        vec3 green = mix(vec3(0.62, 0.60, 0.03), vec3(0.42, 0.62, 0.04), round_);
        vec3 red = mix(vec3(0.34, 0.002, 0.018), vec3(0.62, 0.01, 0.04), round_ * 0.6 + grit * 0.4);
        vec3 peach = mix(vec3(0.94, 0.47, 0.30), vec3(1.0, 0.72, 0.60), cloud * 0.6 + grit * 0.5);
        diffuseColor.rgb = mix(green, red, step(1.0, mod(v, 2.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, peach, 1.0 - smoothstep(${n1(CORE - 0.012)}, ${n1(CORE + 0.012)}, r + (grit - 0.5) * 0.05 + (cloud - 0.5) * 0.03));
        // Broken ice is full of little crystals
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.62, 0.92, fine) * 0.42);
        diffuseColor.rgb *= 0.92 + 0.14 * grit;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (vec3(soft(vP * 70.0), soft(vP * 70.0 + 31.0), soft(vP * 70.0 + 57.0)) - 0.5) * 0.62);`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.34;\n#include <opaque_fragment>')
  }

  // A disc made of rings, packed tighter than the bites need so their edges stay clean
  const [rings, spokes] = high ? [44, 110] : [30, 76]
  const disc = new THREE.RingGeometry(0.0001, RADIUS + BULGE + 0.02, spokes, rings).rotateX(-Math.PI / 2)

  // The stick: a long slot shape with softened edges
  const hw = 0.098, outline = new THREE.Shape()
  outline.moveTo(-hw, 0.3); outline.lineTo(-hw, -1.42)
  outline.absarc(0, -1.42, hw, Math.PI, TAU, false)
  outline.lineTo(hw, 0.3); outline.absarc(0, 0.3, hw, 0, Math.PI, false)
  const stickGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.009, bevelOffset: -0.009, bevelSegments: 3, curveSegments: 14 }).translate(0, 0, -0.015)
  const sp = stickGeo.attributes.position, su = stickGeo.attributes.uv
  for (let i = 0; i < sp.count; i++) su.setXY(i, (sp.getX(i) + hw) / (hw * 2), (sp.getY(i) + 1.52) / 1.92)

  return {
    geo: { skin: makeSkin(high ? 300 : 210, high ? 96 : 64), small: makeSkin(high ? 190 : 130, high ? 56 : 36), disc, stick: stickGeo },
    mat: { main: skin(true), small: skin(false), cut, stick: new THREE.MeshPhysicalMaterial({ map: stickTex, roughness: 0.68, envMapIntensity: 0.75 }) },
    uBite,
  }
}

// The one you can eat. bite goes from 0 (untouched) to 4 (just the stick)
export function makeHero(kit: Kit, grain: THREE.Texture, tier: Tier) {
  const group = new THREE.Group()
  const skin = new THREE.Mesh(kit.geo.skin, kit.mat.main), cut = new THREE.Mesh(kit.geo.disc, kit.mat.cut), stick = new THREE.Mesh(kit.geo.stick, kit.mat.stick)
  skin.castShadow = stick.castShadow = true
  skin.receiveShadow = stick.receiveShadow = true
  cut.frustumCulled = false
  const ropes = makeRopes(grain, tier)
  group.add(skin, cut, stick, ropes.group)
  let was = -1
  return {
    group,
    // 0 is wound up tight, 1 is completely undone. Swaps the solid skin for the loose ropes
    unwind(k: number, time: number) {
      ropes.update(k, time)
      skin.visible = was < 3.999 && k <= 0.001
    },
    bite(b: number) {
      if (b === was) return
      was = b
      cut.visible = b > 0.001
      BITES.forEach(([, , deep, , level], i) => {
        // The three in a set land one after another, like someone's really going for it
        const nth = i ? (i - 1) % 3 : 0, k = clamp((b - (level - 1)) * 1.7 - nth * 0.3, 0, 1)
        kit.uBite.value[i].z = lerp(TOP + 0.35, deep, 1 - (1 - k) ** 3)
      })
      skin.visible = b < 3.999
    },
  }
}

// A lighter one for the box and the row at the end
export function makeSmall(kit: Kit) {
  const group = new THREE.Group(), skin = new THREE.Mesh(kit.geo.small, kit.mat.small), stick = new THREE.Mesh(kit.geo.stick, kit.mat.stick)
  skin.castShadow = true; skin.receiveShadow = true
  group.add(skin, stick)
  return group
}

// Pale wood with the heart stamped near the end, and a bit of juice soaked in at the top
export function makeStickTexture() {
  const W = 256, H = 2048, c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  let seed = 9
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296 }
  g.fillStyle = '#ecd3a0'; g.fillRect(0, 0, W, H)
  for (let i = 0; i < 260; i++) {
    const x = rand() * W, y = rand() * H, l = 120 + rand() * 700
    g.strokeStyle = rand() < 0.5 ? `rgba(196,150,88,${0.05 + rand() * 0.14})` : `rgba(255,240,206,${0.08 + rand() * 0.2})`
    g.lineWidth = 1 + rand() * 5
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + rand() * 8, y + l * 0.3, x - rand() * 8, y + l * 0.6, x + rand() * 5, y + l); g.stroke()
  }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(150,104,52,${0.15 + rand() * 0.25})`; g.fillRect(rand() * W, rand() * H, 1.5, 14 + rand() * 46) }
  const juice = g.createLinearGradient(0, 0, 0, H * 0.42)
  juice.addColorStop(0, 'rgba(226,96,70,.62)'); juice.addColorStop(0.7, 'rgba(240,150,90,.4)'); juice.addColorStop(1, 'rgba(240,170,90,0)')
  g.fillStyle = juice; g.fillRect(0, 0, W, H * 0.42)
  // The heart, turned on its side like the real stamp
  g.save(); g.translate(W * 0.5, H * 0.865); g.rotate(-Math.PI / 2); g.scale(0.27, 0.27 * 0.96); g.translate(-474, -306)
  g.fillStyle = '#b5742a'; g.fill(new Path2D(SWIRL)); g.restore()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
const SWIRL = 'M635 487C760 420 835 330 833 240C828 150 760 103 660 103C580 103 515 135 475 162C420 120 340 100 265 103C170 108 112 170 113 265C118 420 300 505 480 510C600 470 690 390 688 290C685 215 620 195 570 205C530 212 500 235 478 250C440 215 380 195 330 210C285 225 260 260 262 310C268 390 370 440 472 437C400 400 340 360 340 300C342 262 375 250 405 255C435 262 460 290 476 316C495 285 520 258 555 257C590 258 605 290 605 330C600 400 540 445 475 470C340 450 190 380 188 270C188 195 240 160 305 165C370 170 430 190 475 215C520 185 590 160 650 160C720 162 765 200 765 265C762 350 715 420 635 487Z'

// The two ropes on their own, for when it comes undone. The graphics card does the
// unwinding: as each rope gets wider it goes round fewer times, same as a real spring
export function makeRopes(grain: THREE.Texture, tier: Tier) {
  const LONG = tier === 'high' ? 460 : 280, ROUND = tier === 'high' ? 16 : 11
  const uv: number[] = [], side: number[] = [], idx: number[] = []
  for (let n = 0; n < 2; n++) for (let i = 0; i <= LONG; i++) for (let j = 0; j <= ROUND; j++) {
    const a = uv.length / 2, b = a + ROUND + 1
    uv.push(i / LONG, j / ROUND); side.push(n)
    if (i < LONG && j < ROUND) idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('side', new THREE.Float32BufferAttribute(side, 1))
  geo.setIndex(idx)
  const open = { value: 0 }, time = { value: 0 }
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.48, clearcoat: 0.36, clearcoatRoughness: 0.34, envMapIntensity: 0.65, side: THREE.DoubleSide })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.open = open; sh.uniforms.time = time
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float side; uniform float open, time; varying vec3 vP; varying float vSide;
        vec3 path(float s){
          // Lets go at the top first and works its way down
          float o = smoothstep(0.0, 1.0, open * 1.7 - (1.0 - s) * 0.7);
          float y = mix(${n1(BOTTOM + 0.09)}, ${n1(TOP - 0.09)}, s), mid = ${n1((TOP + BOTTOM) / 2)};
          float a = (mix(0.25, 0.75, side) - (y - mid) / ${n1(PITCH)} * mix(1.0, 0.4, open) - mid / ${n1(PITCH)}) * ${n1(TAU)} + open * 0.5;
          float r = ${n1((CORE + RADIUS + BULGE) / 2)} + o * (mix(0.2, 0.5, side) + 0.05 * sin(s * 7.0 + time * 1.1 + side * 2.0));
          return vec3(sin(a) * r, mid + (y - mid) * (1.0 + 0.26 * open) + (side - 0.5) * 0.16 * o + o * 0.03 * sin(time * 0.9 + s * 9.0), cos(a) * r);
        }`)
      .replace('#include <beginnormal_vertex>', `
        vec3 rp = path(uv.x), along = normalize(path(uv.x + 0.0012) - path(uv.x - 0.0012));
        vec3 outw = normalize(vec3(rp.x, 0.0, rp.z)); outw = normalize(outw - along * dot(outw, along));
        vec3 up2 = cross(along, outw); float c = uv.y * ${n1(TAU)};
        vec2 sec = vec2(cos(c), sin(c)), shape = sign(sec) * pow(abs(sec), vec2(0.78));
        vec3 objectNormal = normalize(outw * sec.x + up2 * sec.y);`)
      .replace('#include <begin_vertex>', `
        float thick = sqrt(max(0.0, 1.0 - pow(abs(uv.x * 2.0 - 1.0), 60.0)));
        vec3 transformed = rp + (outw * shape.x * ${n1((RADIUS + BULGE - CORE) / 2)} + up2 * shape.y * ${n1(PITCH / 4)}) * thick;
        vP = vec3(uv.x * 15.0 + side * 9.0, shape * 0.1); vSide = side;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARED}\nvarying float vSide;`)
      .replace('#include <color_fragment>', `
        float cloud = soft(vP * 7.0);
        diffuseColor.rgb = mix(mix(vec3(0.27, 0.62, 0.03), vec3(0.50, 0.50, 0.03), cloud * 0.8), mix(vec3(0.40, 0.004, 0.022), vec3(0.64, 0.008, 0.035), cloud), step(0.5, vSide));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.86, 0.80), smoothstep(0.45, 1.0, soft(vP * 11.0 + 7.0)) * 0.05);`)
      .replace('#include <opaque_fragment>', `
        float facing = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
        outgoingLight += diffuseColor.rgb * (0.2 + 0.34 * pow(1.0 - facing, 2.0)) + vec3(0.9, 0.95, 1.0) * pow(1.0 - facing, 4.0) * 0.1;
        #include <opaque_fragment>`)
  }
  const ropes = new THREE.Mesh(geo, mat)
  ropes.frustumCulled = false; ropes.receiveShadow = tier === 'high'
  // The peach middle they were wrapped round
  const shape: THREE.Vector2[] = [new THREE.Vector2(0.0001, BOTTOM + 0.01)]
  for (let i = 0; i <= 6; i++) { const b = (i / 6) * (Math.PI / 2); shape.push(new THREE.Vector2(CORE - 0.05 + Math.sin(b) * 0.05, BOTTOM + 0.06 - Math.cos(b) * 0.05)) }
  for (let i = 1; i < 30; i++) shape.push(new THREE.Vector2(CORE + 0.006 * Math.sin(i * 2.6), lerp(BOTTOM + 0.06, TOP - 0.06, i / 30)))
  for (let i = 6; i >= 0; i--) { const b = (i / 6) * (Math.PI / 2); shape.push(new THREE.Vector2(CORE - 0.05 + Math.sin(b) * 0.05, TOP - 0.06 + Math.cos(b) * 0.05)) }
  shape.push(new THREE.Vector2(0.0001, TOP - 0.01))
  const coreMat = new THREE.MeshPhysicalMaterial({ color: '#ff9d78', roughness: 0.55, bumpMap: grain, bumpScale: 1.6, clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.6, emissive: '#ff8a5e', emissiveIntensity: 0.18 })
  const core = new THREE.Mesh(new THREE.LatheGeometry(shape, 40), coreMat)
  core.castShadow = true
  const group = new THREE.Group(); group.add(ropes, core); group.visible = false
  return { group, update(k: number, t: number) { group.visible = k > 0.001; open.value = k; time.value = t } }
}
