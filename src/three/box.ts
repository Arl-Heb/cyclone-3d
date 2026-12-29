import * as THREE from 'three'
import frontUrl from '../assets/box-front.webp'
import sideUrl from '../assets/box-side.webp'
import topUrl from '../assets/box-top.webp'

export const BOX = { w: 2.36, h: 1.217, d: 1.428 }
export type Textures = Awaited<ReturnType<typeof loadTextures>>

// Loads the printed sides of the box and reports progress for the loading screen
export async function loadTextures(maxAniso: number, onProgress: (k: number) => void) {
  const loader = new THREE.TextureLoader()
  let done = 0
  const load = async (url: string) => {
    const t = await loader.loadAsync(url)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = maxAniso
    onProgress(++done / 3)
    return t
  }
  const [front, side, top] = await Promise.all([frontUrl, sideUrl, topUrl].map(load))
  return { front, side, top }
}

// A real cardboard box: five thin panels, a lid hinged along the back and two little flaps
export function makeBox(tex: Textures) {
  const { w, h, d } = BOX, T = 0.014
  const group = new THREE.Group()
  const card = { roughness: 0.52, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.7 }
  const inside = new THREE.MeshPhysicalMaterial({ color: '#e9e4d8', roughness: 0.85, envMapIntensity: 0.55 })
  const plain = new THREE.MeshPhysicalMaterial({ color: '#f1d800', emissive: '#f1d800', emissiveIntensity: 0.22, ...card })
  const print = (map: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.3, ...card })
  const front = print(tex.front), side = print(tex.side), top = print(tex.top)
  // Box faces come in this order: right, left, top, bottom, front, back. The printed
  // side always faces out
  const panel = (pw: number, ph: number, out: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, T), [plain, plain, plain, plain, out, inside])
    m.castShadow = m.receiveShadow = true
    return m
  }
  const f = panel(w, h, front); f.position.set(0, 0, d / 2)
  const b = panel(w, h, front); b.position.set(0, 0, -d / 2); b.rotation.y = Math.PI
  const l = panel(d, h, side); l.position.set(-w / 2, 0, 0); l.rotation.y = -Math.PI / 2
  const r = panel(d, h, side); r.position.set(w / 2, 0, 0); r.rotation.y = Math.PI / 2
  const base = panel(w, d, plain); base.position.set(0, -h / 2, 0); base.rotation.x = Math.PI / 2
  // The light's at the front left, so nothing ever lands in these ones' shadows
  for (const m of [b, r, base]) m.castShadow = false
  group.add(f, b, l, r, base)

  // The lid turns on its back edge. Its print reads from behind, same as the real one
  const lid = new THREE.Group(), sheet = panel(w, d, top)
  sheet.rotation.set(-Math.PI / 2, 0, Math.PI); sheet.position.set(0, 0, d / 2)
  const tuckHinge = new THREE.Group(), tuck = panel(w * 0.97, 0.2, plain)
  tuck.position.set(0, -0.1, 0); tuckHinge.position.set(0, 0, d); tuckHinge.add(tuck); tuck.castShadow = false
  lid.add(sheet, tuckHinge)
  lid.position.set(0, h / 2 + T / 2, -d / 2)
  const flap = (dir: 1 | -1) => {
    const hinge = new THREE.Group(), p = panel(d * 0.9, 0.42, plain)
    p.rotation.y = dir * Math.PI / 2; p.position.y = 0.21
    hinge.position.set((dir * w) / 2, h / 2, 0); hinge.add(p)
    return hinge
  }
  const fl = flap(-1), fr = flap(1)
  group.add(lid, fl, fr)

  return {
    group,
    // 0 is shut, 1 is wide open
    open(k: number) {
      const lift = THREE.MathUtils.smoothstep(k, 0, 0.8), side = THREE.MathUtils.smoothstep(k, 0.3, 1)
      lid.rotation.x = -lift * 1.95
      tuckHinge.rotation.x = -lift * 0.75
      tuckHinge.position.z = d - 0.02 * (1 - lift)
      fl.rotation.z = (1 - side) * -1.54 + side * 0.75; fr.rotation.z = (1 - side) * 1.54 - side * 0.75
    },
  }
}
