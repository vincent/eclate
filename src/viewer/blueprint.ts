/** Line-drawing look for the 3D model. Colors mirror the tokens in ui/blueprint.css. */
import * as THREE from 'three';

export type PartStyle = 'normal' | 'hover' | 'selected' | 'ok' | 'bad';

const PAPER = 0x0e3c86;
const INK = 0xdce8fb;
const MARK = 0xf5c84c;
const LOOK: Record<PartStyle, { line: number; fill: number; hatch: boolean }> = {
  normal: { line: INK, fill: PAPER, hatch: false },
  hover: { line: 0xffffff, fill: 0x2a5cab, hatch: false },
  selected: { line: MARK, fill: PAPER, hatch: true },
  ok: { line: 0x7ee2a0, fill: 0x14603f, hatch: false },
  bad: { line: 0xff9b8f, fill: 0x6e2b45, hatch: true },
};
/** Silhouette width in CSS pixels (times device pixel ratio). */
const HULL_PX = 0.9;

/** Shared by every hull material; the viewer keeps it at the drawing-buffer size. */
export const resolution = { value: new THREE.Vector2(1, 1) };

const fillMaterial = () => new THREE.ShaderMaterial({
  uniforms: { base: { value: new THREE.Color() }, mark: { value: new THREE.Color() }, hatch: { value: 0 } },
  vertexShader: `
    varying vec3 vView;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 base; uniform vec3 mark; uniform float hatch;
    varying vec3 vView;
    void main() {
      // slight face shading, so volumes read without lights
      vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
      vec3 c = base * (0.9 + 0.25 * max(dot(n, normalize(vec3(0.3, 0.8, 0.5))), 0.0));
      float stripe = step(0.62, fract((gl_FragCoord.x - gl_FragCoord.y) / 9.0));
      gl_FragColor = vec4(mix(c, mark, hatch * (0.12 + 0.6 * stripe)), 1.0);
      #include <colorspace_fragment>
    }`,
  side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
});

/** Back faces pushed out in screen space: draws the outline of smooth shapes, which have no hard edges. */
const hullMaterial = () => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color() }, resolution, px: { value: HULL_PX * Math.min(window.devicePixelRatio, 2) } },
  vertexShader: `
    uniform vec2 resolution; uniform float px;
    void main() {
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec2 n = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy * resolution;
      if (length(n) > 0.0) p.xy += normalize(n) * px * 2.0 / resolution * p.w;
      gl_Position = p;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() {
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide,
});

/** Restyle every mesh under `root` in place; returns a setter for one mesh. */
export function applyBlueprint(root: THREE.Object3D): Map<THREE.Mesh, (s: PartStyle) => void> {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const out = new Map<THREE.Mesh, (s: PartStyle) => void>();
  for (const m of meshes) {
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    const fill = fillMaterial();
    const hull = hullMaterial();
    const line = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6 });
    m.material = fill;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 25), line);
    const outline = new THREE.Mesh(m.geometry, hull);
    outline.raycast = () => {};
    m.add(edges, outline);
    const set = (s: PartStyle) => {
      const l = LOOK[s];
      line.color.set(l.line);
      line.opacity = l.hatch ? 0.35 : 0.6; // dense edges must not swallow the hatching
      hull.uniforms.color!.value.set(l.line);
      fill.uniforms.base!.value.set(l.fill);
      fill.uniforms.mark!.value.set(l.line);
      fill.uniforms.hatch!.value = l.hatch ? 1 : 0;
    };
    set('normal');
    out.set(m, set);
  }
  return out;
}
