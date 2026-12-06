/**
 * Elandar's unarmed strikes. No coloured ki on record: his hits are sound and feel ("crack", "crunch"), so force
 * cracks and wind. Three looks (style):
 *   "spectral"  a ghostly fist, rim-lit light dissolving at its edges (chosen 2026-12-01; the default)
 *   "real"      a solid, shaded fist (assets/models/fist_real.glb: Blender Studio CC0 hand, curled by tools/blender/fist_real.py)
 *   "force"     no hand at all, just ki: a streak of force, a shockwave out the back, the ground cracking
 * Also here: Step of the Wind.
 */
import { getEngine, shake, later, THREE } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring, lightning } from "../engine/meshes.js";
import { rand, rgb, lerp, pt, angleDeg, distSq } from "../engine/math.js";
import { defineEffect, impact } from "./registry.js";

/** A solid-looking pale hand: shaded from above with a soft spectral rim, normal (premultiplied) blending, air layer. */
function fistMaterial(gain = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 1 }, uGain: { value: gain } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uOpacity, uGain; varying vec3 vN; varying vec3 vV;
      void main() { vec3 n = normalize(vN), v = normalize(vV);
        vec3 L = normalize(vec3(-0.3, 0.4, 1.0));                            // key light from above, upper left (view space)
        float diff = max(dot(n, L), 0.0);
        float rim = pow(1.0 - abs(dot(n, v)), 2.5);
        vec3 col = vec3(0.9, 0.89, 0.97) * (0.16 + 0.84 * diff) + vec3(0.7, 0.8, 1.0) * rim * 0.5;
        float a = 0.92 * uOpacity * uGain;
        gl_FragColor = vec4(col * a, a); }`,
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: true, depthTest: true
  });
}

/** A spectral hand: rim-lit light that flickers and dissolves into noise at its edges. Additive, light layer. */
function spectralFistMaterial(gain = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 1 }, uGain: { value: gain }, uT: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uOpacity, uGain, uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main() { vec3 n = normalize(vN), v = normalize(vV);
        float rim = pow(1.0 - abs(dot(n, v)), 2.0);
        float fill = 0.25 + 0.35 * max(dot(n, normalize(vec3(-0.3, 0.4, 1.0))), 0.0);   // keep some form inside
        float wisp = n3(vP * 28.0 + vec3(0.0, 0.0, uT * 3.0));
        float dissolve = smoothstep(0.25, 0.55, wisp + (1.0 - uOpacity));                 // edges eat away as it fades
        float flick = 0.85 + 0.15 * sin(uT * 40.0 + vP.x * 30.0);
        float k = (fill + rim * 1.6) * flick * uGain * uOpacity * (1.0 - dissolve * 0.9);
        gl_FragColor = vec4(vec3(0.82, 0.88, 1.0) * k, min(k, 1.0)); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
  });
}

/**
 * One punch from `from` to `to`: the fist shoots out with afterimages, straight (arc 0) or hooking in from the side
 * (arc > 0), and the ground cracks on contact. side: which shoulder (+ = the striker's left).
 */
export async function punch({ from, to, side = 0, delay = 0, hit = true, size = 1, look = "spectral", hand = "right", arc = 0 }) {
  const d = distSq(from, to), geo = await getEngine().model("fist_real");
  const spectral = look === "spectral";
  later(delay, () => fx({ at: from, aim: angleDeg(from, to), cap: 300, duration: 0.45,
    init(ctx) {
      ctx.fists = [0, 1, 2, 3].map(g => {
        const mat = spectral ? spectralFistMaterial(g ? 0.45 - g * 0.1 : 1) : fistMaterial(g ? 0.4 - g * 0.1 : 1);
        const f = new THREE.Mesh(geo.body, mat); f.userData.mat = mat;
        const mirror = hand === "left" ? -1 : 1;                                     // the left fist is the right one mirrored
        f.scale.set(1.8 * size, 1.8 * size, 1.8 * size * mirror);                    // along local z: sideways once in profile
        mat.side = THREE.DoubleSide;                                                  // mirroring flips the faces' winding
        (spectral ? ctx.inner : ctx.air).add(f); ctx.mats.push(mat); return f;
      });
    },
    tick({ p, t, fists }) {
      const T = 0.16;
      fists.forEach((f, g) => {
        const u = Math.min(1, Math.max(0, (t - g * 0.018) / T)), e = 1 - (1 - u) ** 3;
        const back = t > 0.24 ? Math.min(1, (t - 0.24) / 0.18) : 0;                  // pull back / dissolve after the blow
        const x0 = 0.1, y0 = side * (0.24 + arc * 0.3), x1 = d - 0.22, y1 = side * 0.08;
        const cx = lerp(x0, x1, 0.5), cy = y0 + side * arc * 0.35;                    // bezier control point, out to the side
        const bx = (1 - e) ** 2 * x0 + 2 * (1 - e) * e * cx + e * e * x1, by = (1 - e) ** 2 * y0 + 2 * (1 - e) * e * cy + e * e * y1;
        f.position.set(bx * (1 - back * 0.5), by, 0.45);
        const tx = 2 * (1 - e) * (cx - x0) + 2 * e * (x1 - cx), ty = 2 * (1 - e) * (cy - y0) + 2 * e * (y1 - cy);
        f.rotation.z = Math.atan2(ty, tx);                                            // the fist points along its path
        f.rotation.x = Math.PI / 2 + side * (1 - e) * 0.4;                            // fist in profile: knuckles lead
        const m = f.userData.mat.uniforms;
        m.uOpacity.value = (g ? (u < 1 ? 1 : 0) : 1) * (1 - back);
        if (m.uT) m.uT.value = t;
      });
      if (t > 0.05 && t < T) for (let k = 0; k < 4; k++)                                 // speed lines behind it
        p.emit([lerp(0.15, d - 0.4, t / T) - rand(0, 0.4), side * 0.1 + rand(-0.12, 0.12), 0.45 + rand(-0.08, 0.08)], [-rand(2, 4), 0, 0],
          spectral ? rgb(0xcfe0ff) : [1, 1, 1], { size: rand(0.03, 0.06), life: 0.12 });
    } }));
  if (hit) later(delay + 0.15, () => impact({ kind: "force", at: to, size: 0.7 * size }));
}

/** No hand, just ki: a streak of pale force into the target, a shockwave cone out *behind* them, the ground cracking. */
export function kiForce({ from, to, hit = true, delay = 0, size = 1 }) {
  const d = distSq(from, to);
  later(delay, () => fx({ at: from, aim: angleDeg(from, to), cap: 700, duration: 0.25,
    init({ p, add }) {
      add(lightning({ from: [0.3, 0, 0.4], to: [d, 0, 0.4], width: 0.1 * size, life: 0.16, color: 0xf4f2ff, branches: 0, jag: 0.04 }));   // the streak
      emit.flash(p, { at: [d, 0, 0.4], size: 1.4 * size, life: 0.1, star: true });
      if (hit) emit.cone(p, { count: 140, at: [d + 0.1, 0, 0.4], spread: 26, speed: [3 * size, 8 * size], up: [-0.3, 0.6],   // the cone out the back
        colors: [0xffffff, 0xe8e4ff, 0xd8d0c0], size: [0.05, 0.12], life: [0.18, 0.4], drag: 3 });
    } }));
  if (hit) later(delay + 0.06, () => {
    fx({ at: to, cap: 10, duration: 0.05, init({ add }) {
      add(decal("cracks", { size: 2.4 * size, color: 0x2a2018, color2: 0xd9c7a0, life: 2.2 }));
      add(ring({ radius: 1.5 * size, width: 0.16, life: 0.8, color: 0xb8a07a, dust: true }));
      for (let k = 0; k < 3; k++) add(ring({ radius: (0.7 + k * 0.3) * size, width: 0.03, life: 0.3 + k * 0.08, color: 0xf0ecff }), k * 0.04);  // pressure rings
    } });
    shake(3, 160);
  });
}

/** One unarmed strike. */
export function unarmedStrike({ from, to, hit = true, style = "spectral" }) {
  if (style === "force") return kiForce({ from, to, hit });
  punch({ from, to, hit, side: -0.6, hand: "right", look: style });
}

/** Flurry of Blows: three strikes, left-right-left, faster than the eye. */
export function flurryOfBlows({ from, to, style = "spectral" }) {
  [["left", 1], ["right", -1], ["left", 1]].forEach(([hand, side], k) => {   // move-space +y is the striker's left
    const jitter = { x: to.x + rand(-14, 14), y: to.y + rand(-14, 14) };
    if (style === "force") kiForce({ from, to: jitter, delay: k * 0.15, size: 0.8 });
    else punch({ from, to: jitter, side, hand, delay: k * 0.15, size: 0.85, look: style, arc: 1 });
  });
}

/** Step of the Wind: air tearing around him as he dashes. Follows the token. */
export function stepOfTheWind({ token }) {
  return fx({
    at: pt(token), follow: token.w ? token : null, cap: 900, duration: 1.4,
    tick({ p, t, dt }) {
      emit.ring(p, { perSec: 240, dt, radius: [0.5, 1.1], z: [0.1, 0.7], swirl: [4, 7], up: [0, 0.6], colors: 0xffffff, size: [0.04, 0.08], life: [0.12, 0.25], drag: 1 });
      if (t < 0.05) for (let k = 0; k < 120; k++) { const a = k / 120 * Math.PI * 2;        // a ring of dust blown out
        p.emit([0, 0, 0.05], [Math.cos(a) * 4, Math.sin(a) * 4, 0], [1, 0.97, 0.9], { size: 0.12, life: 0.4, drag: 3 }); }
    }
  });
}

const STYLES = ["spectral", "real", "force"];
defineEffect("unarmedStrike", unarmedStrike, {
  title: "Unarmed Strike", group: "Elandar",
  demos: STYLES.map(style => ({ label: style, args: lab => ({ from: lab.at("caster"), to: lab.at("target"), style }) }))
    .concat([{ label: "miss", args: lab => ({ from: lab.at("caster"), to: lab.at("target", 0.4, 0.6), hit: false }) }])
});
defineEffect("flurryOfBlows", flurryOfBlows, {
  title: "Flurry of Blows", group: "Elandar",
  demos: STYLES.map(style => ({ label: style, args: lab => ({ from: lab.at("caster"), to: lab.at("target"), style }) }))
});
defineEffect("stepOfTheWind", stepOfTheWind, { title: "Step of the Wind", group: "Elandar", demos: [{ args: lab => ({ token: lab.token("caster") }) }] });
