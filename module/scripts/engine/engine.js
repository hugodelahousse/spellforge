/**
 * The 3D engine: transparent three.js layers over the Foundry canvas, matched to its pan and zoom every frame.
 *
 * World frame = Foundry canvas pixels: x right, y down, and z pointing away from the viewer (so "up", toward the
 * camera, is -z). A perspective camera sits above the scene, so the ground plane lines up exactly with the map and
 * raised things loom toward the viewer.
 *
 * Effects are authored in "move space": 1 unit = 1 grid square, origin at the effect, +x toward its aim, +z up.
 * moveSpace() maps that onto the canvas.
 *
 * What the engine needs from Foundry is small and faked by the lab: canvas.grid.size, canvas.stage.scale / pivot,
 * canvas.app.ticker, a #board element. Nothing renders while no effect is alive.
 */
import * as THREE from "./three.js";
import { Particles, pointsMaterial } from "./particles.js";
import { D2R } from "./math.js";

export const MODULE = "spellforge";
let MODELS = `modules/${MODULE}/assets/models`;   // where Foundry serves the module's models
/** Load models from somewhere else (the lab and the online preview serve them from the repo). */
export function setModelBase(url) { MODELS = String(url).replace(/\/$/, ""); }

/** The engine's time source. Foundry uses real time; the lab swaps it to freeze, step or slow down effects. */
export const clock = { now: () => performance.now() };

class Engine {
  constructor() {
    const board = document.getElementById("board");
    const css = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;";
    const layer = (id, style) => {
      const el = Object.assign(document.createElement("canvas"), { id: `${MODULE}-3d-${id}` });
      el.style.cssText = css + style;
      const renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
      renderer.setClearColor(0x000000, 0);
      return { el, renderer, scene: new THREE.Scene() };
    };
    // Three layers, bottom to top:
    //   ground  markings on the floor (cracks, scorch, wet, frost, sunbursts, dust); belongs between map and tokens, so a
    //           host takes its canvas (Foundry: a sprite below tokens); without a host it sits over the board
    //   air     normally-blended things above the tokens that can darken (storm clouds, the solid fist)
    //   light   additive light: weapons, sparks, beams, fire (with a blurred glow copy)
    this.layers = { ground: layer("ground", "z-index:1;"), air: layer("air", "z-index:1;"), light: layer("light", "z-index:1;mix-blend-mode:screen;") };
    this.canvas = this.layers.light.el; this.renderer = this.layers.light.renderer; this.scene = this.layers.light.scene;
    this.groundCanvas = this.layers.ground.el;
    this.glow = Object.assign(document.createElement("canvas"), { id: `${MODULE}-3d-glow` });
    this.glow.style.cssText = css + "z-index:1;mix-blend-mode:screen;filter:blur(7px) brightness(1.5);opacity:0.9;";
    this.glowCtx = this.glow.getContext("2d");
    board.after(this.layers.air.el, this.canvas, this.glow);
    this.groundHost = groundHost ? groundHost(this.groundCanvas) : (board.after(this.groundCanvas), null);
    this.camera = new THREE.PerspectiveCamera(30, 1, 10, 1e6);
    this.pointsMaterial = pointsMaterial();
    this.effects = new Set();
    this.models = new Map();
    this.loader = new THREE.GLTFLoader();
    this.running = false;
    this.last = clock.now();
    this.tick = this.tick.bind(this);
  }

  /** Load a model once (assets/models/<name>.glb): { body, detail } geometries (spectral body, brighter details). */
  model(name) {
    if (!this.models.has(name)) this.models.set(name, this.loader.loadAsync(`${MODELS}/${name}.glb`).then(gltf => {
      const out = {};
      gltf.scene.traverse(o => { if (o.isMesh) out[o.name.startsWith("detail") ? "detail" : "body"] = o.geometry; });
      return out;
    }));
    return this.models.get(name);
  }

  /** A group that maps move space (grid units, +x toward `aim`, +z up) onto the canvas at `origin`. */
  moveSpace(origin, aimDeg = 0, scale = 1) {
    const root = new THREE.Group();
    root.position.set(origin.x, origin.y, 0);
    root.rotation.z = aimDeg * D2R;
    const inner = new THREE.Group();
    inner.rotation.x = Math.PI;                       // move-space y (left) → canvas -y, +z (up) → toward camera
    inner.scale.setScalar(canvas.grid.size * scale);
    root.add(inner);
    // the same frame in the ground and air layers (kept in step with root every tick)
    const frame = () => { const r = new THREE.Group(), g = new THREE.Group(); g.rotation.x = Math.PI; g.scale.copy(inner.scale); r.add(g); return [r, g]; };
    const [groundRoot, ground] = frame(), [airRoot, air] = frame();
    root.userData.layerRoots = { ground: groundRoot, air: airRoot };
    return { root, inner, ground, air };
  }

  #attach(e) { for (const [k, r] of Object.entries(e.root.userData.layerRoots ?? {})) this.layers[k].scene.add(r); }
  #detach(e) { this.scene.remove(e.root); for (const [k, r] of Object.entries(e.root.userData.layerRoots ?? {})) this.layers[k].scene.remove(r); }

  /**
   * Run an effect: { root, update(now, dt) → still alive?, dispose(), ambient? }. Ambient effects (hovering fireworks,
   * lasting spells) let the engine drop to 30 fps while nothing else is playing.
   */
  add(effect) {
    this.scene.add(effect.root);
    this.#attach(effect);
    this.effects.add(effect);
    if (!this.running) { this.running = true; this.last = clock.now(); canvas.app.ticker.add(this.tick); }
    return effect;
  }

  syncCamera() {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (this.w !== w || this.h !== h || this.dpr !== dpr) {
      this.w = w; this.h = h; this.dpr = dpr;
      for (const L of Object.values(this.layers)) { L.renderer.setPixelRatio(dpr); L.renderer.setSize(w, h, false); }
      this.glow.width = Math.ceil(w / 4); this.glow.height = Math.ceil(h / 4);
      this.camera.aspect = w / h;
    }
    const s = canvas.stage.scale.x, { x: cx, y: cy } = canvas.stage.pivot;
    const D = canvas.grid.size * 12;                 // camera height: 12 squares above the map
    this.camera.fov = 2 * Math.atan((h / s / 2) / D) / D2R;
    this.camera.position.set(cx, cy, -D);
    this.camera.up.set(0, -1, 0);
    this.camera.lookAt(cx, cy, 0);
    this.camera.updateProjectionMatrix();
    // point sizes: pixels per world unit at distance 1, times the move-space scale (grid size)
    this.pointsMaterial.uniforms.uScale.value = (h * dpr) / (2 * Math.tan(this.camera.fov * D2R / 2)) * canvas.grid.size;
  }

  tick() {
    const now = clock.now(), dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    for (const e of this.effects) {
      let alive = false;
      try { alive = e.update(now, dt); } catch (err) { console.error(`${MODULE} | 3D effect failed`, err); }
      if (!alive) { this.#detach(e); e.dispose?.(); this.effects.delete(e); continue; }
      for (const r of Object.values(e.root.userData.layerRoots ?? {})) { r.position.copy(e.root.position); r.rotation.copy(e.root.rotation); r.visible = e.root.visible; }
    }
    // only ambient effects running: 30 fps is plenty
    this.frame = (this.frame ?? 0) + 1;
    if (this.effects.size && [...this.effects].every(e => e.ambient) && this.frame % 2) return;
    this.syncCamera();
    for (const L of Object.values(this.layers)) L.renderer.render(L.scene, this.camera);
    this.groundHost?.update?.();
    this.glowCtx.clearRect(0, 0, this.glow.width, this.glow.height);
    if (this.effects.size) this.glowCtx.drawImage(this.canvas, 0, 0, this.glow.width, this.glow.height);
    if (!this.effects.size) { this.running = false; canvas.app.ticker.remove(this.tick); }
  }

  clear() {
    for (const e of this.effects) { this.#detach(e); e.dispose?.(); }
    this.effects.clear();
    for (const L of Object.values(this.layers)) L.renderer.clear();
    this.glowCtx?.clearRect(0, 0, this.glow.width, this.glow.height);
  }
}

let engine = null, groundHost = null;
/** Where the ground layer's canvas goes: fn(canvasElement) → { update() } called after each ground render. Set before first use. */
export function setGroundHost(fn) { groundHost = fn; }
export const getEngine = () => (engine ??= new Engine());
/** Drop every running effect (scene change). */
export function teardown() { engine?.clear(); }
/** Fetch models up front, so the first blow of a session is not late. */
export function preload(models) { const E = getEngine(); for (const m of models) E.model(m); }

/**
 * Run fn `seconds` from now on the engine clock (not setTimeout), so the lab's freeze / step / slow motion holds
 * delayed beats too: a volley's later beams, a punch's impact.
 */
export function later(seconds, fn) {
  if (seconds <= 0) return fn();
  const at = clock.now() + seconds * 1000;
  getEngine().add({ root: new THREE.Group(), ambient: true, update(now) { if (now < at) return true; fn(); return false; } });
}

/** Shake the view (the map and the 3D layers together) on this client. */
export function shake(strength = 6, duration = 320) {
  const E = getEngine(), els = [document.getElementById("board"), E.canvas, E.glow, E.layers.air.el, E.groundHost ? null : E.groundCanvas].filter(Boolean);
  const t0 = performance.now();
  const step = () => {
    const k = (performance.now() - t0) / duration;
    if (k >= 1) { for (const el of els) el.style.translate = ""; return; }
    const a = strength * (1 - k);
    const x = (Math.random() * 2 - 1) * a, y = (Math.random() * 2 - 1) * a;
    for (const el of els) el.style.translate = `${x}px ${y}px`;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export { THREE, Particles };
