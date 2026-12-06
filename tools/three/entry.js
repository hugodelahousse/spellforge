// The slice of three.js the module uses, bundled into module/scripts/vendor/three-lite.js by `bun sf vendor`.
// Add an export here when an effect needs more of three, then rebuild.
export {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, PerspectiveCamera, Points, Quaternion, Scene, ShaderMaterial, SrcAlphaFactor, Vector3,
  WebGLRenderer, ZeroFactor
} from 'three';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
