import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const PLINTH = 0.35;
type Point = [number, number, number];

/** Repeatable pseudo-random value in 0..1, so every visitor sees the same neighbourhood. */
export function noise(seed: number) { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }

function tiled(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}
/** Grey speckle that tints whatever colour it is multiplied with. */
export function grainTexture(base: number, spread: number, size = 256, blotches = 0) {
  return tiled(size, ctx => {
    ctx.fillStyle = `rgb(${base},${base},${base})`; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < blotches; i++) {
      const x = noise(i + 0.1) * size, y = noise(i + 0.2) * size, r = size * (0.08 + noise(i + 0.4) * 0.14), dark = noise(i + 0.6) > 0.5;
      // Repeat over the edges to keep the tile seamless.
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, dark ? "rgba(60,60,40,.13)" : "rgba(255,255,220,.13)"); g.addColorStop(1, "rgba(128,128,128,0)");
        ctx.fillStyle = g; ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < size * size / 7; i++) {
      const v = Math.round(base + (noise(i + 0.3) - 0.5) * spread), s = 1 + noise(i + 0.9) * 2;
      ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(noise(i + 0.5) * size, noise(i + 0.7) * size, s, s);
    }
  });
}
function roofTexture() {
  return tiled(256, ctx => {
    const step = 32;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const v = 205 + Math.floor(noise(x * 7 + y * 31 + 1) * 45), g = ctx.createLinearGradient(x * step, 0, (x + 1) * step, 0);
      g.addColorStop(0, `rgb(${v - 65},${v - 65},${v - 65})`); g.addColorStop(0.35, `rgb(${v},${v},${v})`); g.addColorStop(1, `rgb(${v - 40},${v - 40},${v - 40})`);
      ctx.fillStyle = g; ctx.fillRect(x * step, y * step, step, step);
      ctx.fillStyle = "rgba(0,0,0,.34)"; ctx.fillRect(x * step, (y + 1) * step - 4, step, 4);
    }
  });
}

/** Two shared materials draw every wall, frame and roof in the neighbourhood. */
export function createSurfaces() {
  const plaster = grainTexture(238, 26), tiles = roofTexture();
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, map: plaster, side: THREE.DoubleSide });
  const roof = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, map: tiles, side: THREE.DoubleSide });
  return { body, roof, dispose() { for (const m of [body, roof]) { m.map!.dispose(); m.dispose(); } } };
}
export type Surfaces = ReturnType<typeof createSurfaces>;

/** Metre-based UVs: along the wall or eaves, and up the wall or slope. */
export function metreUv(g: THREE.BufferGeometry, scale: number) {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), flat = Math.hypot(nx, nz);
    if (flat < 0.05) { uv[i * 2] = x * scale; uv[i * 2 + 1] = z * scale; continue; }
    const tx = nz / flat, tz = -nx / flat;
    uv[i * 2] = (x * tx + z * tz) * scale;
    uv[i * 2 + 1] = (y * flat - ny * (x * nx + z * nz) / flat) * scale;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}

/** Collects coloured parts of one or more buildings into a body and a roof geometry. */
export function createBuilder() {
  const parts = { body: [] as THREE.BufferGeometry[], roof: [] as THREE.BufferGeometry[] };
  function add(geometry: THREE.BufferGeometry, color: number, kind: "body" | "roof" = "body") {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    const paint = new THREE.Color(color), colors = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3)); parts[kind].push(metreUv(g, kind === "roof" ? 0.42 : 0.25));
  }
  /** Box standing on `y`, centred on x and z. */
  function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) { add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color); }
  function faces(polygons: Point[][], color: number, kind: "body" | "roof" = "body") {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(polygons.flatMap(p => p.length === 4 ? [p[0], p[1], p[2], p[0], p[2], p[3]] : p).flat(), 3));
    g.computeVertexNormals(); add(g, color, kind);
  }
  function merge(kind: "body" | "roof") {
    if (!parts[kind].length) return null;
    const g = mergeGeometries(parts[kind], false)!; parts[kind].forEach(p => p.dispose()); parts[kind] = []; return g;
  }
  return { add, box, faces, body: () => merge("body"), roof: () => merge("roof") };
}
export type Builder = ReturnType<typeof createBuilder>;

export function hipRoof(b: Builder, w: number, d: number, z: number, y: number, color: number, trim: number, eaves = 0.55) {
  const x = w / 2 + eaves, s = d / 2 + eaves, top = y + Math.min(2.8, Math.min(x, s) * 0.55);
  const rx = Math.max(0, x - s), rz = Math.max(0, s - x);
  b.box(x * 2, 0.16, s * 2, 0, y - 0.15, z, trim);
  b.faces([
    [[-x, y, z + s], [x, y, z + s], [rx, top, z + rz], [-rx, top, z + rz]],
    [[x, y, z - s], [-x, y, z - s], [-rx, top, z - rz], [rx, top, z - rz]],
    [[x, y, z + s], [x, y, z - s], [rx, top, z - rz], [rx, top, z + rz]],
    [[-x, y, z - s], [-x, y, z + s], [-rx, top, z + rz], [-rx, top, z - rz]],
  ], color, "roof");
}
/** Ridge runs along x, or along z when `turned`. */
export function gableRoof(b: Builder, w: number, d: number, z: number, y: number, color: number, wall: number, trim: number, turned = false, eaves = 0.5) {
  const along = turned ? d : w, across = turned ? w : d;
  const e = along / 2 + eaves, s = across / 2 + eaves, top = y + Math.min(3, s * 0.6), low = y - 0.05;
  const at = (a: number, h: number, c: number): Point => turned ? [c, h, z - a] : [a, h, z + c];
  b.faces([[at(-e, low, s), at(e, low, s), at(e, top, 0), at(-e, top, 0)], [at(e, low, -s), at(-e, low, -s), at(-e, top, 0), at(e, top, 0)]], color, "roof");
  const g = along / 2, c = across / 2, peak = y + (top - low) * c / s - 0.08;
  b.faces([[at(g, y - 0.02, c), at(g, y - 0.02, -c), at(g, peak, 0)], [at(-g, y - 0.02, -c), at(-g, y - 0.02, c), at(-g, peak, 0)]], wall);
  if (turned) b.box(0.26, 0.12, e * 2, 0, top - 0.06, z, trim); else b.box(e * 2, 0.12, 0.26, 0, top - 0.06, z, trim);
}
