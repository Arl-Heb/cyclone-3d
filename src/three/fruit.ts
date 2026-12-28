import * as THREE from 'three'
import type { Tier } from '../config'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { lerp, smoothstep } = THREE.MathUtils

// Random numbers from a seed, so the fruit lands in the same spots every visit
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const C = (c: string) => new THREE.Color(c)
type Point = { p: THREE.Vector3; c: THREE.Color }

// Makes a patch of surface from a grid. Everything here is a few of these stuck together.
// out points away from the fruit, so it knows which side of the patch is the front
function patch(rows: number, cols: number, f: (u: number, v: number) => Point, out: (p: THREE.Vector3) => THREE.Vector3) {
  const o = f(0.47, 0.47).p, du = f(0.53, 0.47).p.sub(o), dv = f(0.47, 0.53).p.sub(o), flip = du.cross(dv).dot(out(o.clone())) > 0
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const { p, c } = f(i / rows, j / cols)
    pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); uv.push((j / cols) * 2, (i / rows) * 2)
    const a = i * (cols + 1) + j, b = a + cols + 1
    if (i < rows && j < cols) idx.push(...(flip ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}
const join = (parts: THREE.BufferGeometry[]) => { const g = mergeGeometries(parts)!; parts.forEach((p) => p.dispose()); return g.center() }

// A slice of peach: blushed skin on the back, yellow flesh, and red where the stone was
export function peach(tier: Tier, shape: number) {
  const r = rng(shape * 31), [m, n] = tier === 'high' ? [26, 12] : [16, 8]
  const R = 0.36, half = 0.36 + r() * 0.14, stone = 0.42 + r() * 0.06
  const skinA = C('#f7a531'), skinB = C('#d8301f'), flesh = C('#ffb62e'), pale = C('#ffd15c'), pit = C('#c42a1c')
  const at = (lat: number, lon: number, k: number) => {
    // Squashed a little top to bottom, with a dip at the stalk end
    const s = Math.sin(lat), y = Math.cos(lat), rr = R * k * (1 - 0.1 * smoothstep(y, 0.75, 1) * k)
    return new THREE.Vector3(Math.sin(lon) * s * rr, y * rr * 0.96, Math.cos(lon) * s * rr)
  }
  const lat = (u: number) => lerp(0.02, Math.PI - 0.02, u)
  const back = patch(m, n, (u, v) => {
    const e = Math.abs(2 * v - 1), blush = smoothstep(Math.sin(u * 5 + v * 4 + shape) * 0.5 + 0.5, 0.2, 0.9)
    return { p: at(lat(u), lerp(-half, half, v), 1 - 0.035 * e ** 6), c: skinA.clone().lerp(skinB, 0.25 + blush * 0.65) }
  }, (p) => p)
  const face = (dir: 1 | -1) => patch(m, 7, (u, v) => {
    const k = lerp(stone, 1 - 0.035, v), wob = 1 + 0.012 * Math.sin(u * 40 + v * 9)
    // Bows outward slightly so the cut catches the light
    const p = at(lat(u), dir * (half + 0.05 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI)), k * wob)
    return { p, c: pit.clone().lerp(flesh, smoothstep(v, 0.02, 0.32)).lerp(pale, 0.55 * smoothstep(v, 0.35, 0.8) * (0.7 + 0.3 * Math.sin(u * 60))) }
  }, () => new THREE.Vector3(dir, 0, 0))
  const hollow = patch(m, 6, (u, v) => ({ p: at(lat(u), lerp(-half, half, v), stone * (1 + 0.05 * Math.sin(u * 46) * Math.sin(v * 17))), c: pit.clone().multiplyScalar(0.72 + 0.3 * Math.sin(u * 46) * Math.sin(v * 17)) }), (p) => p.negate())
  return join([back, face(1), face(-1), hollow])
}

// A fat drip of juice
export function drip(tier: Tier) {
  const pts = Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI; return new THREE.Vector2(Math.max(0.0001, Math.sin(a) * 0.05 * (1 - 0.55 * (1 - Math.cos(a - Math.PI)) * 0.5)), -Math.cos(a) * 0.066) })
  return new THREE.LatheGeometry(pts, tier === 'high' ? 20 : 12)
}

// A pineapple ring, or a wedge cut from one
export function pineapple(tier: Tier, part = 1) {
  const cols = Math.round((tier === 'high' ? 96 : 60) * Math.max(0.5, part)), rows = tier === 'high' ? 22 : 16
  const deep = C('#eda40a'), mid = C('#ffd02a'), light = C('#ffe98a'), arc = Math.PI * 2 * part
  const at = (u: number, a: number) => {
    // Goes round the outside of the slice: a rounded rectangle from the hole to the edge
    const b = u * Math.PI * 2, e = 0.42, x = Math.sign(Math.cos(b)) * Math.abs(Math.cos(b)) ** e, y = Math.sign(Math.sin(b)) * Math.abs(Math.sin(b)) ** e
    const notch = Math.abs(Math.sin(a * 6.5)) ** 0.6, rim = 0.36 + 0.028 * notch, hole = 0.105 + 0.008 * Math.cos(a * 9)
    const r = lerp(hole, rim, x * 0.5 + 0.5), fibre = 0.0075 * Math.sin(a * 52 + r * 6) * smoothstep(r, 0.12, 0.2)
    return { r, y: y * (0.07 + fibre), x }
  }
  const body = patch(rows, cols, (u, v) => {
    const a = v * arc, q = at(u, a), fibre = 0.5 + 0.5 * Math.sin(a * 52 + q.r * 6)
    const c = mid.clone().lerp(light, fibre * 0.6 * smoothstep(q.r, 0.1, 0.2)).lerp(deep, 0.75 * smoothstep(q.r, 0.33, 0.385) + 0.4 * (1 - smoothstep(q.r, 0.1, 0.16)))
    return { p: new THREE.Vector3(Math.cos(a) * q.r, q.y, Math.sin(a) * q.r), c }
  }, (p) => { const l = Math.hypot(p.x, p.z), k = l > 0.24 ? 1 : -1; return new THREE.Vector3((p.x / l) * k, 0, (p.z / l) * k) })
  if (part >= 1) return join([body])
  const cap = (a: number, dir: 1 | -1) => patch(rows, 4, (u, v) => {
    const q = at(u, a), r = lerp(0.24, q.r, v), y = q.y * v
    return { p: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), c: mid.clone().lerp(light, 0.4 + 0.4 * Math.sin(r * 90)) }
  }, () => new THREE.Vector3(-Math.sin(a) * dir, 0, Math.cos(a) * dir))
  return join([body, cap(0, -1), cap(arc, 1)])
}

// A blueberry with its little crown and the dusty bloom on the skin
export function blueberry(tier: Tier) {
  const [m, n] = tier === 'high' ? [26, 30] : [18, 20]
  const dark = C('#1b2160'), dusty = C('#6f86cf'), crown = C('#12163f')
  return join([patch(m, n, (u, v) => {
    const a = v * Math.PI * 2, l = u * Math.PI, star = 0.5 + 0.5 * Math.cos(a * 5)
    // Pinches up into a five pointed rim, then drops into the middle
    const rim = smoothstep(l, 0.3, 0.42) * (1 - smoothstep(l, 0.46, 0.66)) * (0.012 + 0.026 * star), dip = 0.05 * (1 - smoothstep(l, 0.16, 0.42))
    const r = 0.16 * (1 + 0.012 * Math.sin(a * 3 + l * 4)), h = Math.cos(l) * r * 0.9 + rim - dip
    const c = dark.clone().lerp(dusty, 0.62 * smoothstep(Math.sin(l * 3 + a * 2) + Math.sin(a * 5 - l * 2) * 0.6, -0.9, 1.3)).lerp(crown, 1 - smoothstep(l, 0.36, 0.58))
    return { p: new THREE.Vector3(Math.sin(l) * Math.cos(a) * r, h, Math.sin(l) * Math.sin(a) * r), c }
  }, (p) => p)])
}

// A knocked about chip of ice
export function chip(shape: number) {
  const g = new THREE.IcosahedronGeometry(0.17, 1), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.26 * Math.sin(x * 23 + shape * 3) * Math.cos(y * 19 + z * 13 + shape)
    p.setXYZ(i, x * k * 1.1, y * k * 0.78, z * k)
  }
  g.computeVertexNormals()
  return g
}

// Takes a picture of a piece of fruit and blurs it, for the ones right up close to the
// camera. Way cheaper than doing real depth of field every frame
export function blurredSprite(renderer: THREE.WebGLRenderer, env: THREE.Texture, geo: THREE.BufferGeometry, mat: THREE.Material, radius: number, zoom: number) {
  const S = 160
  const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 })
  const scene = new THREE.Scene(); scene.environment = env
  const mesh = new THREE.Mesh(geo, mat); mesh.rotation.set(0.9, 0.5, 0.7); mesh.scale.setScalar(zoom)
  const light = new THREE.DirectionalLight('#fff', 2.5); light.position.set(-1, 2, 2)
  scene.add(mesh, light)
  const cam = new THREE.OrthographicCamera(-0.85, 0.85, 0.85, -0.85, -5, 5)
  const old = renderer.getClearAlpha()
  renderer.setClearAlpha(0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam)
  const raw = new Uint8Array(S * S * 4)
  renderer.readRenderTargetPixels(rt, 0, 0, S, S, raw)
  renderer.setRenderTarget(null); renderer.setClearAlpha(old); rt.dispose()
  let src = Float32Array.from(raw)
  for (let i = 0; i < src.length; i += 4) { const k = src[i + 3] / 255; src[i] *= k; src[i + 1] *= k; src[i + 2] *= k }
  const w = radius * 2 + 1
  // Blur sideways then up and down, three times each
  for (let pass = 0; pass < 6; pass++) {
    const dst = new Float32Array(src.length), step = pass % 2 ? S * 4 : 4, line = pass % 2 ? 4 : S * 4
    for (let l = 0; l < S; l++) for (let c = 0; c < 4; c++) {
      let sum = 0
      const at = (i: number) => (i < 0 || i >= S ? 0 : src[l * line + i * step + c])
      for (let i = -radius; i <= radius; i++) sum += at(i)
      for (let i = 0; i < S; i++) { dst[l * line + i * step + c] = sum / w; sum += at(i + radius + 1) - at(i - radius) }
    }
    src = dst
  }
  const out = new Uint8Array(src.length)
  for (let i = 0; i < src.length; i += 4) {
    const k = src[i + 3] / 255 || 1
    // Convert back to normal screen colours, otherwise it comes out too dark
    for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, 255 * Math.pow(Math.min(1, src[i + c] / k / 255), 1 / 2.2))
    out[i + 3] = src[i + 3]
  }
  const tex = new THREE.DataTexture(out, S, S)
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true
  return tex
}
