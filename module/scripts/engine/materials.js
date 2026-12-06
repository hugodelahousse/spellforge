/** Shared materials. Effect-specific ones (the fist's) live with their effect. */
import * as THREE from "../vendor/three-lite.js";

/**
 * Spectral ghost: additive light, brightest at grazing angles (rim), faint through the middle.
 * Fade it with uniforms.uOpacity.
 */
export function spectralMaterial(color, gain, { edge = 3.2, core = 0.18 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uGain: { value: gain }, uEdge: { value: edge }, uCore: { value: core }, uOpacity: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uGain, uEdge, uCore, uOpacity; varying vec3 vN; varying vec3 vV;
      void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float k = (uCore + uEdge * f) * uGain * uOpacity; gl_FragColor = vec4(uColor * k, min(k, 1.0)); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide
  });
}
