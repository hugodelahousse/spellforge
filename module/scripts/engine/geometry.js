/** Tiny procedural geometries (domes, boxes), in move space. */
import * as THREE from "../vendor/three-lite.js";
import { TAU } from "./math.js";

export function geometry(pos, nrm, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nrm), 3));
  g.setIndex(idx);
  return g;
}

/** Upper hemisphere (a dome), radius r, z up. */
export function domeGeo(r, seg = 40, rings = 14) {
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const v = i / rings * Math.PI / 2, z = Math.sin(v), rr = Math.cos(v);
    for (let j = 0; j <= seg; j++) {
      const u = j / seg * TAU, x = Math.cos(u) * rr, y = Math.sin(u) * rr;
      pos.push(x * r, y * r, z * r); nrm.push(x, y, z);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return geometry(pos, nrm, idx);
}

/** Axis-aligned box centred on the origin. */
export function boxGeo(sx, sy, sz) {
  const pos = [], nrm = [], idx = [];
  const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push((n[0] + u[0] * a + v[0] * b) * sx / 2, (n[1] + u[1] * a + v[1] * b) * sy / 2, (n[2] + u[2] * a + v[2] * b) * sz / 2);
      nrm.push(...n);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return geometry(pos, nrm, idx);
}
