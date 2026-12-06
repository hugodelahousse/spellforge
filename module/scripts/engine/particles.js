/**
 * A pool of soft additive points (sparks, stars, motes) with simple physics: velocity, drag, gravity, fade.
 * Sizes are in move-space units, with perspective. Every effect owns one pool; the engine shares the material.
 */
import * as THREE from "./three.js";

/** Soft round additive points; aShape 1 draws a four-pointed star instead of a disc. */
export function pointsMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 } },
    vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aShape; uniform float uScale;
      varying vec3 vC; varying float vA; varying float vS;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aColor; vA = aAlpha; vS = aShape;
        gl_PointSize = max(1.0, aSize * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; varying float vS;
      void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; float d = length(q); float a;
        if (vS > 0.5) {   // a four-pointed star: two thin crossed spikes and a small hot core
          vec2 aq = abs(q);
          a = (exp(-aq.x * 16.0) * exp(-aq.y * 2.6) + exp(-aq.y * 16.0) * exp(-aq.x * 2.6) + smoothstep(0.3, 0.0, d) * 0.8) * vA;
        } else a = (smoothstep(1.0, 0.0, d) * 0.75 + smoothstep(0.45, 0.0, d) * 0.6) * vA;   // glow + hot core
        if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
  });
}

export class Particles {
  /** `capacity` points at most; the oldest is reused when full. `engine.pointsMaterial` is shared. */
  constructor(capacity, engine) {
    this.n = capacity; this.alive = 0;
    this.p = new Float32Array(capacity * 3); this.v = new Float32Array(capacity * 3);
    this.c = new Float32Array(capacity * 3); this.s = new Float32Array(capacity); this.a = new Float32Array(capacity);
    this.age = new Float32Array(capacity); this.life = new Float32Array(capacity).fill(-1);
    this.size0 = new Float32Array(capacity); this.drag = new Float32Array(capacity); this.grav = new Float32Array(capacity);
    this.twinkle = new Uint8Array(capacity); this.shape = new Float32Array(capacity); this.held = new Uint8Array(capacity);
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.p, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(this.c, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.s, 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.a, 1));
    g.setAttribute("aShape", new THREE.BufferAttribute(this.shape, 1));
    this.material = engine.pointsMaterial;
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.next = 0;
  }

  /** One point at `pos` moving at `vel` (squares/s), colour [r, g, b]. star: a four-pointed star; twinkle: flickers as it fades. */
  emit(pos, vel, color, { size = 0.05, life = 1, drag = 0, gravity = 0, twinkle = false, star = false } = {}) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.p.set(pos, i * 3); this.v.set(vel, i * 3); this.c.set(color, i * 3);
    this.size0[i] = size; this.life[i] = life; this.age[i] = 0; this.drag[i] = drag; this.grav[i] = gravity; this.twinkle[i] = twinkle ? 1 : 0; this.shape[i] = star ? 1 : 0;
    this.held[i] = 0;
    return i;
  }

  /**
   * A steady light for this frame only: full strength and size at `pos`, gone next frame. Call it every tick for a
   * glow that holds (eyes, a halo, a lamp). Unlike re-emitting short-lived points, it looks the same at any frame rate.
   */
  hold(pos, color, { size = 0.5, star = false } = {}) {
    const i = this.emit(pos, [0, 0, 0], color, { size, life: 1, star });
    this.held[i] = 1;
  }

  /** Step `dt` seconds. Returns how many points are still alive. */
  update(dt) {
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] < 0) { this.a[i] = 0; continue; }
      if (this.held[i]) {   // hold(): drawn for the frame it was made in, then dropped
        if (this.held[i]++ > 1) { this.life[i] = -1; this.a[i] = 0; this.held[i] = 0; continue; }
        alive++; this.a[i] = 1; this.s[i] = this.size0[i]; continue;
      }
      const age = (this.age[i] += dt), k = age / this.life[i];
      if (k >= 1) { this.life[i] = -1; this.a[i] = 0; continue; }
      alive++;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] *= d; this.v[i * 3 + 2] = this.v[i * 3 + 2] * d - this.grav[i] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      let a = k < 0.08 ? k / 0.08 : 1 - (k - 0.08) / 0.92;
      if (this.twinkle[i] && k > 0.45) a *= 0.35 + 0.65 * Math.abs(Math.sin(age * 38 + i));
      this.a[i] = a; this.s[i] = this.size0[i] * (1 - 0.5 * k);
    }
    for (const name of ["position", "aColor", "aSize", "aAlpha", "aShape"]) this.geometry.attributes[name].needsUpdate = true;
    this.alive = alive;
    return alive;
  }

  dispose() { this.geometry.dispose(); }
}
