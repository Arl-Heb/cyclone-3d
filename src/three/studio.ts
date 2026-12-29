import * as THREE from 'three'
import type { Tier } from '../config'

// The lighting: a fake photo studio made of glowing panels, so there's no big
// HDR file to download. These are what you see reflected in the ice
export function makeStudio(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene()
  room.background = new THREE.Color('#1c1d1a')
  const plane = new THREE.PlaneGeometry(1, 1)
  const made: THREE.Material[] = []
  // Real softboxes are brightest in the middle and fade at the edges. Flat white
  // rectangles are what makes 3D things look 3D
  const softbox = (color: string, power: number, at: [number, number, number], w: number, h: number, soft = 0.3) => {
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color(color).multiplyScalar(power) }, s: { value: new THREE.Vector2(Math.min(0.5, soft), Math.min(0.5, (soft * w) / h)) } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 u; uniform vec3 c; uniform vec2 s;
        void main(){ vec2 d = smoothstep(vec2(0.0), s, min(u, 1.0 - u)); float k = d.x * d.y; gl_FragColor = vec4(c * k * (0.72 + 0.28 * u.y), 1.0); }`,
    })
    made.push(m)
    const mesh = new THREE.Mesh(plane, m)
    mesh.scale.set(w, h, 1); mesh.position.set(...at); mesh.lookAt(0, 0, 0)
    room.add(mesh)
  }
  softbox('#ffffff', 13, [-4.2, 1.2, 3.0], 1.7, 5.2, 0.35) // big one on the left, the long highlight down the ice
  softbox('#fffdf4', 7, [4.2, 0.8, 2.6], 1.3, 4.6, 0.4) // the smaller one on the right
  softbox('#ffffff', 8, [0, 5, 1.5], 4.6, 3, 0.4) // overhead, for the tops of the ropes
  softbox('#fff2a8', 6, [3.2, -0.4, -4], 2, 5.4, 0.45) // sunny pair behind, for the glowing outline
  softbox('#d9f6ff', 6, [-3.4, 0, -4], 1.9, 5.4, 0.45)
  softbox('#ffffff', 0.8, [0, 0.4, 6], 9, 6, 0.5) // the room behind the camera
  softbox('#fff0b0', 0.9, [0, -5, 0], 9, 9, 0.4) // light bouncing back up off the ground
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(room, 0.015)
  pmrem.dispose(); plane.dispose(); made.forEach((m) => m.dispose())
  return target
}

export function makeLights(tier: Tier) {
  const key = new THREE.DirectionalLight('#fffaf0', 2.2); key.position.set(-2.4, 3.6, 4.5)
  const rim = new THREE.DirectionalLight('#ffe9a8', 1.6); rim.position.set(3, 1.5, -3)
  const fill = new THREE.HemisphereLight('#ffffff', '#a8926a', 0.6)
  if (tier === 'high') {
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 3; key.shadow.normalBias = 0.02
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 3, bottom: -3, near: 0.5, far: 14 })
  }
  return [key, rim, fill]
}

// Tiny bumps shared by anything that shouldn't look factory perfect, like
// the ice and the fruit. Red is the bumps, green is how rough it is
export function makeGrain(seed = 3) {
  const S = 256, cells = [4, 9, 23, 61], data = new Uint8Array(S * S * 4)
  let n = seed
  const rand = () => { n = (Math.imul(n, 1664525) + 1013904223) | 0; return (n >>> 0) / 4294967296 }
  const grids = cells.map((c) => Float32Array.from({ length: c * c }, rand))
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0
    cells.forEach((c, k) => {
      // Wraps around at the edges so it can repeat without a seam
      const u = (x / S) * c, w = (y / S) * c, x0 = Math.floor(u), y0 = Math.floor(w)
      const fx = THREE.MathUtils.smoothstep(u - x0, 0, 1), fy = THREE.MathUtils.smoothstep(w - y0, 0, 1)
      const g = (a: number, b: number) => grids[k][(b % c) * c + (a % c)]
      v += THREE.MathUtils.lerp(THREE.MathUtils.lerp(g(x0, y0), g(x0 + 1, y0), fx), THREE.MathUtils.lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), fx), fy) * [0.46, 0.29, 0.16, 0.09][k]
    })
    const i = (y * S + x) * 4
    data[i] = v * 255; data[i + 1] = 90 + v * 165; data[i + 2] = 0; data[i + 3] = 255
  }
  const t = new THREE.DataTexture(data, S, S)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true; t.needsUpdate = true
  return t
}
