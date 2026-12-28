import * as THREE from 'three'
import type { Tier } from '../config'

// The headline is printed on a long ribbon that winds down round the ice block. The
// real <h1> is still in the page for screen readers and search
export function makeRibbon(text: string, tier: Tier) {
  const H = 256, font = `400 ${H * 0.62}px "Climate Crisis Variable", "Arial Black", sans-serif`
  const c = document.createElement('canvas')
  let g = c.getContext('2d')!
  g.font = font
  const wide = g.measureText(text).width, gap = wide * 0.36
  c.width = Math.ceil(wide + gap); c.height = H
  g = c.getContext('2d')!
  g.fillStyle = '#ffe11a'; g.fillRect(0, 0, c.width, H)
  g.fillStyle = '#dc0d24'
  g.fillRect(0, 0, c.width, H * 0.045); g.fillRect(0, H * 0.955, c.width, H * 0.045)
  g.font = font; g.textBaseline = 'middle'; g.fillText(text, 0, H * 0.53)
  // A little whirl between each go
  g.strokeStyle = '#17803a'; g.lineWidth = H * 0.075; g.lineCap = 'round'; g.beginPath()
  for (let i = 0; i <= 60; i++) { const a = i * 0.19, r = H * (0.02 + i * 0.0038); g.lineTo(wide + gap / 2 + Math.cos(a) * r, H * 0.5 + Math.sin(a) * r) }
  g.stroke()
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 8

  // The words come round exactly twice per turn, so there's always one facing you
  const TURNS = 2.75, R = 1.08, high = (Math.PI * R) / (c.width / H), LONG = tier === 'high' ? 260 : 170, WIDE = 4
  const uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= LONG; i++) for (let j = 0; j <= WIDE; j++) {
    const a = i * (WIDE + 1) + j, b = a + WIDE + 1
    uv.push(i / LONG, j / WIDE)
    if (i < LONG && j < WIDE) idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  // Lines the words up so they start off square to the camera
  const home = (wide / 2 / c.width) - TURNS
  const uniforms = { map: { value: map }, away: { value: 0 }, slide: { value: 0 }, time: { value: 0 }, thin: { value: 1 } }
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `uniform float away, time, thin; varying vec2 u; varying float front, lit;
      void main(){
        float a = (uv.x - 0.5) * ${(TURNS * Math.PI * 2).toFixed(4)}, k = uv.x;
        // Flies off outwards and upwards, the top end first
        float go = smoothstep(0.0, 1.0, away * 1.6 - k * 0.6);
        a += go * 2.6;
        float r = ${R.toFixed(3)} * thin * (1.0 + go * 3.4) + 0.035 * sin(k * 17.0 + time * 0.9);
        float flare = 0.1 * sin(k * 13.0 - time * 0.7);
        vec3 outw = vec3(sin(a), 0.0, cos(a));
        vec3 p = outw * r + vec3(0.0, 0.32 + (0.5 - k) * 2.45 + go * 2.6 + 0.03 * sin(k * 11.0 + time), 0.0);
        p += normalize(vec3(outw.x * flare, 1.0, outw.z * flare)) * (uv.y - 0.5) * ${high.toFixed(4)} * thin;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 n = normalize(normalMatrix * outw);
        front = dot(n, normalize(-mv.xyz)); lit = 0.5 + 0.5 * dot(n, normalize(vec3(-0.4, 0.5, 0.75)));
        u = uv; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D map; uniform float slide, away; varying vec2 u; varying float front, lit;
      void main(){
        // Both ends are cut on a slant, and it reels itself in as it leaves
        float end = u.x + (u.y - 0.5) * 0.025;
        if (end < 0.015 || end > 0.985) discard;
        vec3 face = texture2D(map, vec2(u.x * ${(TURNS * 2).toFixed(3)} + slide, u.y)).rgb;
        vec3 col = front > 0.0 ? face * (0.72 + 0.4 * lit) : vec3(0.93, 0.44, 0.0) * (0.62 + 0.3 * lit);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  return {
    mesh, map,
    // away goes from 0 (wound on) to 1 (gone). thin pulls it in closer for narrow screens.
    // Turning the ice block by hand sends the words running round the ribbon
    update(away: number, time: number, thin: number, spin: number) {
      mesh.visible = away < 0.999
      uniforms.away.value = away; uniforms.time.value = time; uniforms.slide.value = home + Math.sin(time * 0.35) * 0.035 + away * 0.5 - spin / Math.PI; uniforms.thin.value = thin
    },
  }
}
