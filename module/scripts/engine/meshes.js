/**
 * Shader meshes: the building blocks that make effects distinct (not just recoloured particle bursts).
 *   decal(kind)    ground markings with their own animated shader: sunburst, ripples, cracks, scorch, embers,
 *                  frost, sigil, starfield, brand, script, wet
 *   fire()         a billowing ball of noisy fire that burns out from the inside
 *   ring()         an expanding shockwave ring (glowing, or earthy dust)
 *   lightning()    a jagged, branching bolt that re-strikes every few frames
 *   forceSheet(), groundBand(), stormClouds(), pillar()
 * Every mesh lies in move space (1 = one grid square, z up) and is driven by mesh.userData.tick(t seconds, fade).
 * Add them to an effect with ctx.add(mesh, delay) (fx.js). `ground: true` meshes are markings on the floor, drawn in
 * the ground layer under the tokens; `air: true` ones are normally blended above the tokens; the rest are additive light.
 */
import * as THREE from "./three.js";

/* ---------------- geometry ---------------- */

/** A unit quad in the XY plane (centred, side 1), with uvs. */
function quad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
const QUAD = quad();

/* ---------------- GLSL ---------------- */

const COMMON = /* glsl */`
  varying vec2 vUv;
  uniform float uT, uLife, uSeed, uFade;
  uniform vec3 uColor, uColor2;
  float hash(vec2 p) { return fract(sin(dot(p + uSeed, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  // distance to the nearest Voronoi cell border (for cracks)
  float vborder(vec2 x) {
    vec2 n = floor(x), f = fract(x), mg = vec2(0), mr = vec2(0); float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)); vec2 o = vec2(hash(n + g), hash(n + g + 19.7)); vec2 r = g + o - f;
      float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
    md = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j)); vec2 o = vec2(hash(n + g), hash(n + g + 19.7)); vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
    return md; }
  float life() { return clamp(uT / uLife, 0.0, 1.0); }
  float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
  // 1D value noise with LINEAR interpolation: straight segments with sharp kinks (for cracks)
  float zig(float x, float seed) { float i = floor(x); return mix(hash(vec2(i, seed)), hash(vec2(i + 1.0, seed)), fract(x)) - 0.5; }
`;
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Each decal: GLSL computing `vec4 c` (rgb, a) from q (-1..1), r = length(q), ang, p = 0..1 life progress.
const DECALS = {
  // Ilmater's sunburst stamped in light: alternating long and short rays, two rings, a bright heart
  sunburst: { additive: true, glsl: `
    float grow = smoothstep(0.0, 0.22, uT);
    float rot = ang + uT * 0.25;
    float spoke = pow(abs(cos(rot * 12.0)), 60.0);
    float len = (cos(rot * 12.0) > 0.0 ? 1.0 : 0.72) * grow;
    float rays = spoke * smoothstep(len, len - 0.12, r) * smoothstep(0.16, 0.26, r);
    float rings = exp(-abs(r - 0.3 * grow) * 110.0) + 0.7 * exp(-abs(r - 0.2 * grow) * 140.0) + 0.5 * exp(-abs(r - 0.86 * grow) * 160.0);
    float heart = smoothstep(0.16, 0.0, r) * 1.2;
    float k = (rays * 1.4 + rings + heart) * (1.0 - smoothstep(0.55, 1.0, p));
    c = vec4(mix(uColor, uColor2, smoothstep(0.0, 0.8, r)) * k, k);` },
  // spreading ripples on the ground, crests fading as they travel
  ripples: { additive: true, glsl: `
    float w = 0.0;
    for (int i = 0; i < 4; i++) { float cr = uT * 1.1 - float(i) * 0.17;
      if (cr > 0.0) w += exp(-pow((r - cr + (noise(q * 9.0 + uT) - 0.5) * 0.05) * 26.0, 2.0)) * (1.0 - cr); }
    float k = w * (1.0 - p) * smoothstep(1.0, 0.85, r);
    c = vec4(mix(uColor2, uColor, w) * k, k);` },
  // the ground cracking: a few irregular fissures with a pale lip catching the light, hairline cracks between them,
  // and a shallow dent where the blow landed (normal blending: uColor = dark of the crack, uColor2 = pale dust)
  cracks: { additive: false, glsl: `
    float reach = smoothstep(0.0, 0.16, uT) * 0.98;
    float crack = 0.0, lip = 0.0;
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      float base = fi / 7.0 * 6.28318 + (hash(vec2(fi, 1.0)) - 0.5) * 0.8;
      float len = (0.4 + 0.6 * hash(vec2(fi, 2.0))) * reach;
      float a0 = base + zig(r * 8.0, fi * 3.1) * 0.045 / max(r, 0.25) + zig(r * 21.0, fi * 7.7) * 0.012 / max(r, 0.25);   // small sideways wander, never loops
      float sd = (mod(ang - a0 + 3.14159, 6.28318) - 3.14159) * r;           // signed distance across the fissure
      float w = (0.022 + 0.014 * hash(vec2(fi, 5.0))) * (1.0 - r / max(len, 0.01)) + 0.004;
      float inside = step(r, len) * step(0.05, r);
      crack = max(crack, smoothstep(w, w * 0.2, abs(sd)) * inside * (0.6 + 0.4 * noise(vec2(r * 30.0, fi))));
      lip = max(lip, smoothstep(w * 2.2, w * 0.9, abs(sd - w * 1.5)) * inside);
      float fr = 0.2 + 0.3 * hash(vec2(fi, 3.0));
      float fa = a0 + (hash(vec2(fi, 4.0)) > 0.5 ? 0.45 : -0.45) * clamp((r - fr) / 0.25, 0.0, 1.0) + zig(r * 14.0, fi * 9.1) * 0.015 / max(r, 0.25);
      float fsd = (mod(ang - fa + 3.14159, 6.28318) - 3.14159) * r;
      crack = max(crack, smoothstep(w * 0.6, w * 0.15, abs(fsd)) * step(fr, r) * step(r, len * 0.8) * 0.8);
    }
    vec2 hq = q * 6.0 + vec2(fbm(q * 3.0), fbm(q * 3.0 + 5.0)) * 0.9;           // hairline cracks between
    float hair = 0.0;   // (ridged-noise hairlines form closed loops: cartoony, dropped)
    float dent = smoothstep(0.24, 0.0, r) * 0.3 * smoothstep(0.0, 0.08, uT) * (0.7 + 0.3 * fbm(q * 9.0));
    float rim = exp(-pow((r - 0.24) * 16.0, 2.0)) * 0.22 * smoothstep(0.0, 0.08, uT);
    float fade = 1.0 - smoothstep(0.6, 1.0, p);
    float aD = max(max(crack * 0.92, hair), dent) * fade;
    float aL = (lip * 0.4 + rim) * fade * (1.0 - aD);
    float a = aL + aD * (1.0 - aL);
    vec3 rgb = uColor2 * aL + uColor * aD * (1.0 - aL);
    c = vec4(rgb / max(a, 0.0001), a);` },
  // charred ground with a ragged edge (normal blending)
  scorch: { additive: false, glsl: `
    float edge = r + (fbm(q * 3.0) - 0.5) * 0.45;
    float k = smoothstep(0.92, 0.35, edge) * smoothstep(0.0, 0.12, uT) * (1.0 - smoothstep(0.65, 1.0, p));
    c = vec4(uColor * (0.7 + 0.6 * fbm(q * 9.0)), k * 0.62);` },
  // embers glowing in the burnt ring, flickering out
  embers: { additive: true, glsl: `
    float n = fbm(q * 7.0 + vec2(uT * 0.7, -uT * 0.4));
    float band = smoothstep(0.25, 0.55, r) * smoothstep(1.0, 0.75, r);
    float k = smoothstep(0.58, 0.8, n) * band * (0.6 + 0.4 * sin(uT * 13.0 + n * 20.0)) * (1.0 - p);
    c = vec4(mix(uColor2, uColor, smoothstep(0.6, 0.85, n)) * k * 1.6, k);` },
  // rime spreading over the ground: a crystalline vein texture (ridged noise) under a cold haze, with an irregular front
  frost: { additive: true, glsl: `
    float front = smoothstep(0.0, 0.7, uT) * 1.05 + (fbm(q * 3.0) - 0.5) * 0.25;
    float inside = smoothstep(front, front - 0.12, r);
    vec2 w = q * 9.0 + vec2(fbm(q * 3.0), fbm(q * 3.0 + 4.0)) * 1.2;
    float ridge = 1.0 - abs(noise(w) * 2.0 - 1.0);
    float veins = pow(ridge, 14.0) + 0.5 * pow(1.0 - abs(noise(w * 2.3 + 7.0) * 2.0 - 1.0), 16.0);
    float glint = smoothstep(0.95, 1.0, noise(q * 60.0)) * (0.5 + 0.5 * sin(uT * 6.0 + q.x * 40.0)) * 1.2;
    float edge = exp(-abs(r - front) * 30.0) * 0.35;
    float sheen = 0.32 + 0.12 * fbm(q * 6.0);
    float k = (veins * 0.45 + glint + sheen + edge) * inside * smoothstep(1.0, 0.8, r) * (1.0 - smoothstep(0.7, 1.0, p));
    c = vec4(mix(uColor2, uColor, clamp(veins * 0.6 + glint, 0.0, 1.0)) * k, k);` },
  // a turning curse circle: runes in a band, an inner triangle (Hex)
  sigil: { additive: true, glsl: `
    float rot = ang + uT * 0.6;
    float band = smoothstep(0.7, 0.74, r) * smoothstep(0.9, 0.86, r);
    float cell = floor(rot / 6.28318 * 18.0);
    float rune = band * step(0.45, hash(vec2(cell, 3.0))) * step(0.2, fract(rot / 6.28318 * 18.0)) * step(fract(rot / 6.28318 * 18.0), 0.8);
    float circles = exp(-abs(r - 0.92) * 120.0) + exp(-abs(r - 0.68) * 120.0);
    float tri = 0.0; float ta = -ang + uT * 0.9;
    for (int i = 0; i < 3; i++) { float ea = ta + float(i) * 2.0944; tri += exp(-abs(dot(q, vec2(cos(ea), sin(ea))) - 0.32) * 90.0) * step(r, 0.66); }
    float grow = smoothstep(0.0, 0.4, uT);
    float k = (circles + rune * 0.9 + tri * 0.7) * grow * uFade;
    c = vec4(mix(uColor, uColor2, rune) * k, k);` },
  // a disc of twinkling stars (night sky)
  starfield: { additive: true, glsl: `
    vec2 g = q * 14.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    vec2 o = vec2(hash(id), hash(id + 7.3)) - 0.5;
    float tw = 0.5 + 0.5 * sin(uT * (4.0 + 6.0 * hash(id + 2.0)) + hash(id) * 30.0);
    float star = step(0.55, hash(id + 11.0)) * smoothstep(0.12, 0.0, length(f - o * 0.6)) * tw;
    float glow = smoothstep(1.0, 0.0, r) * 0.18;
    float k = (star * 1.4 + glow) * smoothstep(1.0, 0.9, r) * uFade;
    c = vec4(mix(uColor2, uColor, star) * k, k);` },
  // Divine Smite's mark: a white-hot sear with a ragged edge and glowing veins, cooling slowly ("a huge burn mark… not healing")
  brand: { additive: true, glsl: `
    float edge = r + (fbm(q * 5.0) - 0.5) * 0.5;
    float core = smoothstep(0.8, 0.2, edge) * smoothstep(0.0, 0.05, uT);
    float veins = pow(1.0 - abs(noise(q * 9.0 + 3.0) * 2.0 - 1.0), 6.0);
    float cool = 1.0 - smoothstep(0.0, 1.0, p);
    float k = core * (0.45 + 0.55 * veins) * (0.35 + 0.65 * cool) * (0.88 + 0.12 * sin(uT * 9.0));
    c = vec4(mix(uColor2, uColor, veins * cool) * k, k);` },
  // a ring of glowing holy script unrolling around a circle (Yashid: Ioun, god of knowledge)
  script: { additive: true, glsl: `
    float rot = fract(ang / 6.28318 + uT * 0.04);
    float cell = floor(rot * 36.0), f = fract(rot * 36.0);
    float rv = (r - 0.66) / 0.18;
    float g = 0.0;
    for (int j = 0; j < 3; j++) { float fj = float(j);
      vec2 A = vec2(hash(vec2(cell, fj)), hash(vec2(cell, fj + 0.5))) * vec2(0.8, 0.8) + 0.1;
      vec2 B = vec2(hash(vec2(cell, fj + 0.2)), hash(vec2(cell, fj + 0.7))) * vec2(0.8, 0.8) + 0.1;
      g = max(g, smoothstep(0.09, 0.03, seg(vec2(f, rv), A, B))); }
    g *= step(0.0, rv) * step(rv, 1.0);
    float rings = exp(-abs(r - 0.63) * 160.0) + exp(-abs(r - 0.87) * 160.0) + 0.6 * exp(-abs(r - 0.33) * 140.0);
    float unroll = step(fract(ang / 6.28318 + 0.25), smoothstep(0.0, 0.7, uT));   // writes itself round the circle
    float k = (rings * 0.9 + g * 1.1) * unroll * uFade * (1.0 - smoothstep(0.7, 1.0, p));
    c = vec4(mix(uColor2, uColor, g) * k, k);` },
  // a dark wet patch (normal blending): "drenched in seawater"
  wet: { additive: false, glsl: `
    float edge = r + (fbm(q * 4.0 + uSeed) - 0.5) * 0.4;
    float k = smoothstep(0.9, 0.5, edge) * smoothstep(0.0, 0.2, uT) * (1.0 - smoothstep(0.5, 1.0, p));
    c = vec4(uColor, k * 0.4);` }
};

function material(fragBody, { additive, color, color2, life, seed }) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uLife: { value: life }, uSeed: { value: seed }, uFade: { value: 1 },
      uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color(color2 ?? color) } },
    vertexShader: VERT,
    fragmentShader: COMMON + `void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x);
      float p = life(); vec4 c = vec4(0.0); ${fragBody}
      float edgeMask = smoothstep(1.0, 0.8, r);   // never reach the square's border: no straight clipped edges
      ${additive ? "c *= edgeMask;" : "c.a *= edgeMask;"}
      if (c.a < 0.002) discard;
      gl_FragColor = ${additive ? "vec4(c.rgb, min(c.a, 1.0))" : "vec4(c.rgb * c.a, c.a)"}; }`,
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.CustomBlending,
    ...(additive ? {} : { blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })   // premultiplied "over"
  });
}

function driven(mesh, life) {
  mesh.userData.life = life;
  mesh.userData.tick = (t, fade = 1) => { const u = mesh.material.uniforms; u.uT.value = t; u.uFade.value = fade; return t < life; };
  return mesh;
}

/**
 * Glowing marks in the ground layer must only ADD light. That layer is a normally-composited, premultiplied canvas:
 * any alpha written there tints the map dark. So add the (premultiplied) colour and leave the canvas alpha alone.
 */
function addLightOnGround(mesh) {
  const m = mesh.material;
  if (m.blending !== THREE.AdditiveBlending) return mesh;
  // SrcAlpha (THREE.SrcAlphaFactor = 204), like AdditiveBlending: not every shader premultiplies its colour
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: 204, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.needsUpdate = true;
  return mesh;
}

/* ---------------- public builders ---------------- */

/** A ground decal of `size` squares across (drawn in the ground layer, under the tokens). */
export function decal(kind, { size = 2, color = 0xffffff, color2 = null, life = 1.5, z = 0.01, seed = Math.random() * 100 } = {}) {
  const D = DECALS[kind];
  const m = new THREE.Mesh(QUAD, material(D.glsl, { additive: D.additive, color, color2, life, seed }));
  m.scale.set(size, size, 1); m.position.z = z; m.frustumCulled = false;
  m.userData.ground = true;
  return driven(addLightOnGround(m), life);
}

/** A ball of billowing fire, `size` squares across at full growth, burning out from the inside over `life`. */
export function fire({ size = 4, life = 1.1, colors = [0xfff6d0, 0xffb347, 0xff5a1f, 0x8a1a0a], z = 0.4, seed = Math.random() * 100 } = {}) {
  const [c0, c1, c2, c3] = colors.map(c => new THREE.Color(c));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uLife: { value: life }, uSeed: { value: seed }, uFade: { value: 1 }, uColor: { value: c0 }, uColor2: { value: c1 },
      uC2: { value: c2 }, uC3: { value: c3 } },
    vertexShader: VERT,
    fragmentShader: COMMON + `uniform vec3 uC2, uC3;
      void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float p = life();
        float R = 0.35 + 0.65 * (1.0 - pow(1.0 - min(1.0, uT / 0.3), 3.0));       // swells fast
        vec2 flow = q * 2.4 + vec2(fbm(q * 2.0 + uT * 0.8), fbm(q * 2.0 - uT * 0.6)) * 1.4;   // churning
        float n = fbm(flow + vec2(0.0, -uT * 1.6));
        float heat = 1.0 - r / R + (n - 0.5) * 0.9;
        float burn = p * 1.15;                                                      // burns out from the inside
        float a = smoothstep(burn, burn + 0.22, heat) * smoothstep(0.0, 0.08, heat);
        vec3 col = heat > 0.85 ? mix(uColor2, uColor, (heat - 0.85) / 0.4) : heat > 0.5 ? mix(uC2, uColor2, (heat - 0.5) / 0.35) : mix(uC3, uC2, heat / 0.5);
        a *= smoothstep(1.0, 0.82, r);           // flames fade out before the square's border
        if (a < 0.003) discard;
        gl_FragColor = vec4(col * a * 1.4, a); }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const m = new THREE.Mesh(QUAD, mat); m.scale.set(size, size, 1); m.position.z = z; m.frustumCulled = false;
  return driven(m, life);
}

/** An expanding shockwave ring to `radius` squares over `life`. dust: true = an earthy, normally-blended ring. */
export function ring({ radius = 2, width = 0.08, life = 0.6, color = 0xffffff, dust = false, z = 0.02, seed = Math.random() * 100 } = {}) {
  const body = `
    float rc = (1.0 - pow(1.0 - p, 2.5)) * 0.7;
    float wob = (noise(vec2(ang * 6.0, uT * 3.0)) - 0.5) * ${dust ? "0.12" : "0.03"};
    float wd = ${width.toFixed(3)} * (${dust ? "1.0 + p * 2.0" : "1.0"});
    float band = exp(-pow((r - rc + wob) / wd, 2.0));
    ${dust ? "band *= 0.55 + 0.45 * fbm(q * 7.0 + uT);" : ""}
    float k = band * (1.0 - p);
    c = vec4(uColor, k ${dust ? "* 0.55" : ""});`;
  const m = new THREE.Mesh(QUAD, material(body, { additive: !dust, color, life, seed }));
  m.scale.set(radius * 2 / 0.7, radius * 2 / 0.7, 1); m.position.z = z; m.frustumCulled = false;   // ring ends at 70% of the quad
  m.userData.ground = true;
  return driven(addLightOnGround(m), life);
}

/**
 * A lightning bolt from a to b ([x, y, z] in move space), re-striking with a new jagged path every ~60 ms,
 * with side branches. Returns a mesh whose geometry is rebuilt by its tick.
 */
export function lightning({ from, to, width = 0.07, life = 0.5, color = 0xd8f4ff, branches = 2, jag = 0.55 } = {}) {   // jag: 0 = straight beam
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uFade: { value: 1 } },
    vertexShader: `attribute float aSide; varying float vSide; void main() { vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uFade; varying float vSide;
      void main() { float core = exp(-abs(vSide) * 7.0); float k = (core + 0.35 * exp(-abs(vSide) * 2.0)) * uFade;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), core) * k * 1.5, min(k, 1.0)); }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const geo = new THREE.BufferGeometry();
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false;
  const path = (a, b, depth, jag) => {
    let pts = [a, b];
    for (let d = 0; d < depth; d++) {
      const next = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1], p1 = pts[i], mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1, off = (Math.random() - 0.5) * jag * len;
        next.push([mid[0] - dy / len * off, mid[1] + dx / len * off, mid[2]], p1);
      }
      pts = next;
    }
    return pts;
  };
  let lastStrike = -1;
  const rebuild = () => {
    const strands = [path(from, to, 6, jag)];
    for (let b = 0; b < branches; b++) {
      const main = strands[0], i = 8 + Math.floor(Math.random() * (main.length - 16)), s = main[i];
      const ang = Math.atan2(to[1] - from[1], to[0] - from[0]) + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
      const L = Math.hypot(to[0] - from[0], to[1] - from[1]) * (0.2 + Math.random() * 0.25);
      strands.push(path(s, [s[0] + Math.cos(ang) * L, s[1] + Math.sin(ang) * L, s[2] * 0.5], 4, 0.6));
    }
    const pos = [], side = [], idx = [];
    for (const [si, pts] of strands.entries()) {
      const w = si ? width * 0.55 : width;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len * w, ny = dx / len * w;
        const base = pos.length / 3;
        pos.push(pts[i][0] + nx, pts[i][1] + ny, pts[i][2], pts[i][0] - nx, pts[i][1] - ny, pts[i][2]);
        side.push(1, -1);
        if (i) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("aSide", new THREE.BufferAttribute(new Float32Array(side), 1));
    geo.setIndex(idx);
  };
  rebuild();
  m.userData.life = life;
  m.userData.tick = (t, fade = 1) => {
    const strike = Math.floor(t / 0.06);
    if (strike !== lastStrike) { lastStrike = strike; rebuild(); }
    mat.uniforms.uFade.value = fade * (t < life ? (0.55 + 0.45 * Math.random()) * (1 - t / life) : 0);
    return t < life;
  };
  m.userData.dispose = () => geo.dispose();
  return m;
}


/* ---------------- more builders: walls, storms, pillars ---------------- */

function custom(frag, { additive = true, uniforms = {}, life = 1, seed = Math.random() * 100 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uLife: { value: life }, uSeed: { value: seed }, uFade: { value: 1 },
      uColor: { value: new THREE.Color(0xffffff) }, uColor2: { value: new THREE.Color(0xffffff) }, ...uniforms },
    vertexShader: VERT, fragmentShader: COMMON + frag,
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.CustomBlending,
    ...(additive ? {} : { blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
  });
}

/**
 * An effect's own shader mesh: a unit quad (XY plane, uvs 0..1, scale/rotate/position it yourself) running
 * `frag`, a full GLSL `void main() { … gl_FragColor = …; }` with the shared helpers (vUv, uT, uLife, uFade, uSeed,
 * uColor, uColor2, hash, noise, fbm, vborder, seg, zig, life()). additive: light (default) or premultiplied "over".
 * ground: true draws it in the ground layer under the tokens; air: true above them, normally blended.
 * Extra uniforms in `uniforms`; drive them from the effect's tick through mesh.material.uniforms.
 */
export function shaderQuad(frag, { additive = true, ground = false, air = false, uniforms = {}, life = 1e9, color = 0xffffff, color2 = null } = {}) {
  const mat = custom(frag, { additive, uniforms, life });
  mat.uniforms.uColor.value.set(color); mat.uniforms.uColor2.value.set(color2 ?? color);
  const m = new THREE.Mesh(QUAD, mat); m.frustumCulled = false;
  if (ground) m.userData.ground = true;
  if (air) m.userData.air = true;
  return driven(ground ? addLightOnGround(m) : m, life);
}

/** A standing sheet of force (Wall of Force panel): `length` along +x from the origin, `height` up. */
export function forceSheet({ length, height = 2, color = 0xa874ff, color2 = 0xe8dcff, life = 1e9 } = {}) {
  const mat = custom(`void main() { float u = vUv.x, v = vUv.y;
      float grow = smoothstep(0.0, 0.5, uT);
      float ends = smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.95, u);
      float ripple = fbm(vec2(u * 10.0 + uT * 0.4, v * 5.0 - uT * 0.9));
      float shimmer = 0.55 + 0.45 * sin(u * 50.0 - uT * 3.0 + ripple * 6.0);
      float base = exp(-v * 3.5) * 0.8, top = exp(-pow((v - 0.97) * 28.0, 2.0)) * 0.45;
      float k = (base + ripple * 0.32 * shimmer + top) * ends * step(v, grow) * uFade;
      if (k < 0.002) discard;
      gl_FragColor = vec4(mix(uColor, uColor2, base + top) * k, min(k, 1.0)); }`, { life });
  mat.uniforms.uColor.value.set(color); mat.uniforms.uColor2.value.set(color2);
  const m = new THREE.Mesh(QUAD, mat);
  m.rotation.x = Math.PI / 2; m.scale.set(length, height, 1); m.position.set(length / 2, 0, height / 2); m.frustumCulled = false;
  return driven(m, life);
}

/** A soft glowing band on the ground along +x (where a wall meets the floor). */
export function groundBand({ length, width = 0.6, color = 0xa874ff, life = 1e9 } = {}) {
  const mat = custom(`void main() { float across = exp(-pow((vUv.y - 0.5) * 5.0, 2.0));
      float ends = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
      float k = across * ends * (0.75 + 0.25 * fbm(vec2(vUv.x * 14.0 - uT, vUv.y * 3.0))) * smoothstep(0.0, 0.4, uT) * uFade * 0.8;
      if (k < 0.002) discard; gl_FragColor = vec4(uColor * k, min(k, 1.0)); }`, { life });
  mat.uniforms.uColor.value.set(color);
  const m = new THREE.Mesh(QUAD, mat);
  m.scale.set(length, width, 1); m.position.set(length / 2, 0, 0.02); m.frustumCulled = false;
  m.userData.ground = true;
  return driven(addLightOnGround(m), life);
}

/**
 * A storm cloud vortex overhead (air layer: normally blended, darkens what is under it), with a clear eye.
 * mesh.userData.flash(): lights the clouds from inside for a moment (lightning).
 */
export function stormClouds({ radius = 3, z = 2.2, color = 0x1a1f3a, color2 = 0xcfd8ff, life = 1e9, radiant = false } = {}) {   // radiant: glowing clouds of light (additive)
  const mat = custom(`uniform float uFlash;
    void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
      float sw = uT * 0.35 + (1.0 - r) * 2.6;                                    // swirling, faster toward the eye
      vec2 w = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * q;
      float n = fbm(w * 3.0 + uT * 0.08), n2 = fbm(w * 6.5 - uT * 0.12);
      float eye = smoothstep(0.16, 0.36, r), disc = smoothstep(1.0, 0.72, r);
      float density = smoothstep(0.32, 0.72, n * 0.75 + n2 * 0.4) * eye * disc;
      float lit = smoothstep(0.55, 0.85, n2) * 0.7 * (1.0 - r * 0.5);            // silver linings
      vec3 col = mix(uColor, uColor2, clamp(lit * 0.55 + uFlash * (0.6 + 0.4 * n2), 0.0, 1.0));
      float a = density * ${radiant ? "(0.42 + 0.5 * uFlash)" : "0.72"} * smoothstep(0.0, 1.2, uT) * uFade;
      if (a < 0.003) discard;
      gl_FragColor = vec4(col * a, a); }`, { additive: radiant, life, uniforms: { uFlash: { value: 0 } } });
  mat.uniforms.uColor.value.set(color); mat.uniforms.uColor2.value.set(color2);
  const m = new THREE.Mesh(QUAD, mat);
  m.scale.set(radius * 2, radius * 2, 1); m.position.z = z; m.frustumCulled = false;
  m.userData.air = !radiant;
  let flash = 0;
  m.userData.flash = (k = 1) => { flash = Math.max(flash, k); };
  m.userData.life = life;
  m.userData.tick = (t, fade = 1) => { const u = mat.uniforms; u.uT.value = t; u.uFade.value = fade; flash *= 0.86; u.uFlash.value = flash; return t < life; };
  return m;
}

/**
 * A shaft of light from the sky: stacked glowing discs from the ground up to `height`, so from above it reads as a
 * beam with depth. Returns a Group; .userData.tick drives it; .userData.flicker(k) brightens it for a moment.
 */
export function pillar({ radius = 0.6, height = 4, color = 0xffffff, color2 = null, life = 1, layers = 9, intensity = 1 } = {}) {
  const g = new THREE.Group(), mats = [];
  for (let i = 0; i < layers; i++) {
    const f = i / (layers - 1);
    const mat = custom(`uniform float uK;
      void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
        float k = (smoothstep(1.0, 0.0, r) * 0.6 + smoothstep(0.45, 0.0, r) * 0.6) * uK * uFade;
        k *= 0.85 + 0.15 * noise(q * 6.0 + uT * 4.0);
        if (k < 0.002) discard; gl_FragColor = vec4(mix(uColor2, uColor, smoothstep(0.7, 0.0, r)) * k, min(k, 1.0)); }`,
      { life, uniforms: { uK: { value: 0 } } });
    mat.uniforms.uColor.value.set(color); mat.uniforms.uColor2.value.set(color2 ?? color);
    const m = new THREE.Mesh(QUAD, mat);
    const rr = radius * (1 + f * 0.25);
    m.scale.set(rr * 2, rr * 2, 1); m.position.z = 0.05 + f * height; m.frustumCulled = false;
    g.add(m); mats.push({ mat, f });
  }
  let boost = 0;
  g.userData.flicker = (k = 1) => { boost = Math.max(boost, k); };
  g.userData.life = life;
  g.material = { dispose() { mats.forEach(m => m.mat.dispose()); } };   // so effect cleanup disposes every layer
  g.userData.tick = (t, fade = 1) => {
    const env = Math.min(1, t / 0.08) * (life < 1e8 ? Math.max(0, 1 - Math.max(0, t - life * 0.6) / (life * 0.4)) : 1);
    boost *= 0.85;
    for (const { mat, f } of mats) { const u = mat.uniforms; u.uT.value = t; u.uFade.value = fade;
      u.uK.value = intensity * env * (0.14 + 0.1 * (1 - f)) * (1 + boost * 1.5); }
    return t < life;
  };
  return g;
}

/**
 * A one-off shader quad for an effect's own look, `size` squares across (or [w, h]), lying flat at height `z`.
 * `frag` is a full GLSL `void main()` with COMMON's helpers (hash, noise, fbm, vborder, seg, zig, life()) and the
 * uniforms uT, uLife, uSeed, uFade, uColor, uColor2 plus any in `uniforms`; varying vUv (0..1). Additive light unless
 * `additive: false` (then write premultiplied colour). `ground: true` draws it in the ground layer, under the tokens.
 * Write gl_FragColor yourself and discard below ~0.002 alpha.
 */
export function shaderMesh(frag, { size = 2, z = 0.02, additive = true, ground = false, air = false, life = 1, color = 0xffffff, color2 = null, uniforms = {} } = {}) {
  const mat = custom(frag, { additive, life, uniforms });
  mat.uniforms.uColor.value.set(color); mat.uniforms.uColor2.value.set(color2 ?? color);
  const m = new THREE.Mesh(QUAD, mat);
  const [w, h] = Array.isArray(size) ? size : [size, size];
  m.scale.set(w, h, 1); m.position.z = z; m.frustumCulled = false;
  if (ground) { m.userData.ground = true; addLightOnGround(m); }
  if (air) m.userData.air = true;
  return driven(m, life);
}
