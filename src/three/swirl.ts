import * as THREE from 'three'
import type { Tier } from '../config'

// The streaky ribbons that whip round the ice block, like the ones printed on the box.
// All the movement is done by the graphics card, so it costs next to nothing
export function makeSwirl(tier: Tier) {
  const high = tier === 'high', LONG = high ? 200 : 130, WIDE = 8
  // Where each one starts, how wide it is, how far out it runs and how many times it goes round
  const RIBBONS = [[0.4, 0.44, 0, 1.55], [2.6, 0.3, 0.1, 1.85], [4.5, 0.36, 0.2, 1.4]]
  const uv: number[] = [], kind: number[] = [], idx: number[] = []
  RIBBONS.forEach((r, n) => {
    const base = n * (LONG + 1) * (WIDE + 1)
    for (let i = 0; i <= LONG; i++) for (let j = 0; j <= WIDE; j++) {
      uv.push(i / LONG, j / WIDE); kind.push(...r)
      const a = base + i * (WIDE + 1) + j, b = a + WIDE + 1
      if (i < LONG && j < WIDE) idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 4))
  geo.setIndex(idx)
  const uniforms = { from: { value: 0 }, until: { value: 1 }, time: { value: 0 }, fade: { value: 1 } }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 kind; uniform float from, until, time; varying vec2 u; varying float seed, lit;
      vec3 path(float s){
        float a = kind.x + s * kind.w * 6.2832 + time * 0.35;
        // Wider at the top than the bottom, like an actual cyclone
        float r = mix(0.54, 0.86, s * s) + kind.z + 0.05 * sin(s * 11.0 + time * 0.5 + kind.x);
        return vec3(sin(a) * r, mix(-1.2, 1.45, s) + 0.1 * sin(s * 8.0 + kind.x + time * 0.4), cos(a) * r);
      }
      void main(){
        float s = mix(from, until, uv.x), k = uv.y - 0.5;
        vec3 p = path(s), along = normalize(path(s + 0.004) - p), outward = normalize(vec3(p.x, 0.0, p.z));
        // Tips over as it goes round, so you see it face on and then nearly edge on
        float tip = 0.55 + 0.4 * sin(s * 9.0 + kind.x * 2.0);
        vec3 across = normalize(cross(along, outward)) * cos(tip) + outward * sin(tip);
        float w = kind.y * pow(sin(3.1416 * clamp(uv.x, 0.0, 1.0)), 0.6) * min(1.0, (until - from) * 3.0);
        // Curls in a bit at the edges
        p += across * k * w - outward * k * k * w * 0.7;
        u = vec2(s, uv.y); seed = kind.x;
        lit = 0.5 + 0.5 * dot(normalize(normalMatrix * cross(across, along)), normalize(vec3(-0.5, 0.6, 0.7)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 u; varying float seed, lit; uniform float time, fade, from, until;
      float h(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
      void main(){
        // Long thin streaks, blurred the way they'd be if it was really moving
        float a = n(vec2(u.x * 5.0 - time * 0.5, u.y * 11.0 + seed * 9.0)), b = n(vec2(u.x * 9.0 - time * 0.8, u.y * 27.0 + seed * 5.0));
        float k = clamp(u.y + (a - 0.5) * 0.5, 0.0, 1.0);
        vec3 lime = vec3(0.36, 0.72, 0.03), gold = vec3(1.0, 0.62, 0.02), orange = vec3(1.0, 0.24, 0.03), red = vec3(0.78, 0.02, 0.03);
        vec3 col = mix(lime, gold, smoothstep(0.05, 0.32, k));
        col = mix(col, orange, smoothstep(0.3, 0.52, k)); col = mix(col, red, smoothstep(0.5, 0.68, k) * (0.4 + 0.6 * a)); col = mix(col, lime, smoothstep(0.78, 0.96, k));
        col = mix(col, vec3(1.0, 0.97, 0.8), smoothstep(0.62, 0.95, b) * 0.6) * (0.62 + 0.55 * lit);
        float along = (u.x - from) / max(0.001, until - from);
        float ends = smoothstep(0.0, 0.16, along) * (1.0 - smoothstep(0.8, 1.0, along));
        float sides = smoothstep(0.0, 0.1, u.y) * (1.0 - smoothstep(0.9, 1.0, u.y));
        gl_FragColor = vec4(col, fade * ends * sides * (0.5 + 0.5 * smoothstep(0.2, 0.7, a * 0.6 + b * 0.5)) * 0.9);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false; mesh.renderOrder = 6
  return {
    mesh,
    // from and until are how far up the spiral it starts and stops
    update(from: number, until: number, time: number, fade: number) {
      mesh.visible = until - from > 0.01 && fade > 0.01
      uniforms.from.value = from; uniforms.until.value = until; uniforms.time.value = time; uniforms.fade.value = fade
    },
  }
}
