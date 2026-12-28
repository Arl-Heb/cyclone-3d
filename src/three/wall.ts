import * as THREE from 'three'

// The sky: one flat shape covering the screen, with the colours and clouds worked out in
// the shader. The clouds all bend round the middle, like you're looking into the weather
export function makeSky() {
  const uniforms = {
    top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, nextTop: { value: new THREE.Color() }, nextLow: { value: new THREE.Color() },
    wipe: { value: 0 }, c: { value: new THREE.Vector2() }, asp: { value: 1 }, turn: { value: 0 }, clouds: { value: 1 }, wild: { value: 0 }, night: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    depthWrite: false, uniforms,
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `varying vec2 p; uniform vec3 top, low, nextTop, nextLow; uniform vec2 c; uniform float wipe, asp, turn, clouds, wild, night;
      float h(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 q = (p - c) * vec2(min(asp, 1.8), 1.0);
        float d = length(q), a = atan(q.y, q.x), swirl = a + 1.5 * log(d + 0.16) - turn;
        // Noise laid out on a circle, so it joins up all the way round
        vec2 ring = vec2(cos(swirl), sin(swirl));
        float puff = n(ring * 2.1 + d * 1.1 + 20.0) * 0.55 + n(ring * 4.6 - d * 2.3 + 40.0) * 0.3 + n(ring * 9.0 + d * 5.0 + 60.0) * 0.15;
        // The next sky spirals in from the middle. Fading straight from one to the other goes muddy
        float reach = wipe * 3.6, next = 1.0 - smoothstep(reach - 0.6, reach, d + puff * 0.8 * smoothstep(0.0, 0.3, d));
        float up = smoothstep(-1.05, 0.95, p.y + (puff - 0.5) * 0.25);
        vec3 col = mix(mix(low, top, up), mix(nextLow, nextTop, up), next);
        float cloud = smoothstep(0.5 - wild * 0.12, 0.78, puff) * smoothstep(0.12, 0.8, d) * clouds;
        col = mix(col, mix(vec3(1.0), col * 1.7 + 0.05, max(wild, night)), cloud * mix(0.62, 0.5, max(wild, night)));
        // Tiny stars once the sun's down
        vec2 cell = floor(gl_FragCoord.xy / 5.0);
        col += step(0.9965, h(cell)) * night * smoothstep(-0.1, 0.8, p.y) * (0.3 + 0.7 * h(cell + 3.0)) * smoothstep(3.0, 0.5, length(mod(gl_FragCoord.xy, 5.0) - 2.5));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h(gl_FragCoord.xy) - 0.5) / 160.0;
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false; mesh.renderOrder = 5 // after the solid things, so it only fills in the gaps they leave
  return { mesh, uniforms }
}
