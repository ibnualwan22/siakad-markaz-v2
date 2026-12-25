import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BANNER_WIDTH, FENCE_MIN_WIDTH, GATE_WIDTH, type Landmark } from "@/lib/denah-landmarks";

const FLOOR = 3.2, PLINTH = 0.35;
const STYLE = {
  sakan: { title: "SAKAN", wall: 0xf3ead4, band: 0x0f766e, roof: 0xb5532f, board: "#0b5f58" },
  maktab: { title: "MAKTAB", wall: 0xf6f5ef, band: 0x1d4f7c, roof: 0x8d9aa3, board: "#173f66" },
  qoah: { title: "QOAH", wall: 0xf4eedf, band: 0x8a5a16, roof: 0x2f7d6b, board: "#6f4710" },
} as const;
const TRIM = 0xfaf7ef, GLASS = 0x355a68, WOOD = 0x6f4a2c, CONCRETE = 0xa7a294, METAL = 0x4a5558, LEAF = 0x3f8f52;

/** Collects flat-coloured parts so that a whole building is a single draw call. */
function builder() {
  const parts: THREE.BufferGeometry[] = [];
  function add(geometry: THREE.BufferGeometry, color: number) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute("uv");
    const paint = new THREE.Color(color), colors = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3)); parts.push(g);
  }
  /** Box standing on `y`, centred on x and z. */
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
  function faces(points: [number, number, number][][], color: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points.flatMap(p => p.length === 4 ? [p[0], p[1], p[2], p[0], p[2], p[3]] : p).flat(), 3));
    g.computeVertexNormals(); add(g, color);
  }
  return { add, box, faces, merge() { const g = mergeGeometries(parts, false)!; parts.forEach(p => p.dispose()); return g; } };
}
type Builder = ReturnType<typeof builder>;

function hipRoof(b: Builder, w: number, d: number, z: number, y: number, color: number) {
  const x = w / 2 + 0.55, s = d / 2 + 0.55, rise = Math.min(2.6, Math.min(x, s) * 0.55), top = y + rise;
  const rx = Math.max(0, x - s), rz = Math.max(0, s - x);
  b.box(x * 2, 0.16, s * 2, 0, y - 0.14, z, TRIM);
  b.faces([
    [[-x, y, z + s], [x, y, z + s], [rx, top, z + rz], [-rx, top, z + rz]],
    [[x, y, z - s], [-x, y, z - s], [-rx, top, z - rz], [rx, top, z - rz]],
    [[x, y, z + s], [x, y, z - s], [rx, top, z - rz], [rx, top, z + rz]],
    [[-x, y, z - s], [-x, y, z + s], [-rx, top, z + rz], [-rx, top, z - rz]],
  ], color);
}
function gableRoof(b: Builder, w: number, d: number, z: number, y: number, color: number, wall: number) {
  const x = w / 2 + 0.5, s = d / 2 + 0.5, top = y + Math.min(3, s * 0.6);
  b.faces([[[-x, y - 0.05, z + s], [x, y - 0.05, z + s], [x, top, z], [-x, top, z]], [[x, y - 0.05, z - s], [-x, y - 0.05, z - s], [-x, top, z], [x, top, z]]], color);
  const e = w / 2, t = top - 0.25;
  b.faces([[[e, y, z + d / 2], [e, y, z - d / 2], [e, t, z]], [[-e, y, z - d / 2], [-e, y, z + d / 2], [-e, t, z]]], wall);
  b.box(x * 2, 0.14, 0.3, 0, top - 0.05, z, TRIM);
}

/** Window or door panel on one wall: 0 front, 1 right, 2 back, 3 left. */
function panel(b: Builder, side: number, half: [number, number], z: number, u: number, y: number, w: number, h: number, thick: number, color: number) {
  const out = half[side % 2 ? 0 : 1] + thick / 2, sign = side === 0 || side === 1 ? 1 : -1;
  if (side % 2) b.box(thick, h, w, sign * out, y, z + u, color);
  else b.box(w, h, thick, u, y, z + sign * out, color);
}
function windowAt(b: Builder, side: number, half: [number, number], z: number, u: number, y: number, w: number, h: number) {
  panel(b, side, half, z, u, y - 0.09, w + 0.18, h + 0.18, 0.07, TRIM);
  for (const s of [-1, 1]) panel(b, side, half, z, u + s * w * 0.255, y, w * 0.47, h, 0.1, GLASS);
}

/** Local frame: origin at the plot centre, front towards +z, metres. */
function buildLandmark(l: Landmark) {
  const b = builder(), style = STYLE[l.kind], body = l.body!, w = body.width, d = body.depth;
  const z = -l.yard / 2, half: [number, number] = [w / 2, d / 2], front = z + d / 2, eaves = PLINTH + l.floors * FLOOR;
  b.box(w, eaves, d, 0, 0, z, style.wall);
  b.box(w + 0.08, PLINTH, d + 0.08, 0, 0, z, CONCRETE);
  for (let f = 1; f < l.floors; f++) b.box(w + 0.1, 0.18, d + 0.1, 0, PLINTH + f * FLOOR - 0.09, z, style.band);

  const bays = Math.max(1, Math.round(w / 3)), door = l.kind === "qoah" ? 2 : 1.05;
  for (let f = 0; f < l.floors; f++) {
    const y = PLINTH + f * FLOOR;
    for (let side = 0; side < 4; side++) {
      const length = side % 2 ? d : w, count = side === 0 ? bays : Math.max(1, Math.round(length / 3.4));
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) * length / count - length / 2;
        if (side === 0 && f === 0 && Math.abs(u) < door / 2 + 0.95) continue;
        if (l.kind === "sakan") windowAt(b, side, half, z, u, y + 1.05, Math.min(1.3, length / count - 0.6), 1.25);
        else if (l.kind === "maktab") windowAt(b, side, half, z, u, y + 0.75, Math.min(2.2, length / count - 0.5), 1.75);
        else windowAt(b, side, half, z, u, y + 0.6, Math.min(1.25, length / count - 0.6), 2.05);
      }
    }
  }
  panel(b, 0, half, z, 0, PLINTH, door + 0.24, 2.32, 0.08, TRIM);
  for (const s of door > 1.5 ? [-1, 1] : [0]) panel(b, 0, half, z, s * door / 4, PLINTH, s ? door / 2 - 0.03 : door, 2.2, 0.13, l.kind === "maktab" ? GLASS : WOOD);
  b.box(door + 0.8, PLINTH / 2, 0.5, 0, 0, front + 0.25, CONCRETE);

  let signY = PLINTH + 2.55, signZ = front + 0.12;
  if (l.kind === "sakan") {
    hipRoof(b, w, d, z, eaves, style.roof);
    // Terrace: raised floor, canopy and posts; the yard in front of it stays open.
    const deep = Math.min(2, l.yard * 0.6), wide = w * 0.92, edge = front + deep;
    b.box(wide, PLINTH * 0.6, deep, 0, 0, front + deep / 2, 0xc9b79a);
    b.box(wide + 0.2, 0.16, deep + 0.25, 0, PLINTH + 2.45, front + deep / 2 + 0.1, style.band);
    const posts = Math.max(2, Math.round(wide / 3.5) + 1);
    for (let i = 0; i < posts; i++) {
      const x = -wide / 2 + 0.15 + i * (wide - 0.3) / (posts - 1);
      if (Math.abs(x) > 0.75) b.box(0.18, PLINTH + 2.45, 0.18, x, 0, edge - 0.12, TRIM);
    }
    // Upper floors use the canopy as a balcony.
    if (l.floors > 1) {
      b.box(wide + 0.1, 0.07, 0.07, 0, PLINTH + 2.61 + 0.9, edge + 0.12, METAL);
      const bars = Math.round(wide / 0.45);
      for (let i = 0; i <= bars; i++) b.box(0.035, 0.9, 0.035, -wide / 2 + i * wide / bars, PLINTH + 2.61, edge + 0.12, METAL);
    }
    signY = PLINTH + 2.61; signZ = edge + 0.24;
    if (w >= FENCE_MIN_WIDTH) {
      const line = front + l.yard - 0.06, wing = (w - GATE_WIDTH) / 2;
      for (const s of [-1, 1]) {
        b.box(0.12, 0.75, l.yard, s * (w / 2 - 0.06), 0, front + l.yard / 2, style.wall);
        b.box(wing, 0.75, 0.12, s * (GATE_WIDTH + wing) / 2, 0, line, style.wall);
        b.box(wing, 0.08, 0.2, s * (GATE_WIDTH + wing) / 2, 0.75, line, style.band);
        b.box(0.28, 1.25, 0.28, s * (GATE_WIDTH / 2 + 0.14), 0, line, style.band);
        const plant = new THREE.IcosahedronGeometry(0.42, 1).scale(1, 0.85, 1);
        b.add(plant.translate(s * (w / 2 - 0.75), 0.42, line - 0.62), LEAF);
      }
    }
  } else if (l.kind === "maktab") {
    b.box(w + 0.3, 0.55, d + 0.3, 0, eaves - 0.1, z, style.band);
    b.box(w - 0.2, 0.02, d - 0.2, 0, eaves + 0.45, z, style.roof);
    b.box(Math.min(w * 0.7, 4), 0.16, 1.1, 0, PLINTH + 2.5, front + 0.55, style.band);
    signY = l.floors > 1 ? PLINTH + 2.7 : eaves - 0.02; signZ = front + (l.floors > 1 ? 1.12 : 0.24);
  } else {
    gableRoof(b, w, d, z, eaves, style.roof, style.wall);
    for (let i = 0; i <= bays; i++) {
      const x = -w / 2 + i * w / bays;
      if (Math.abs(x) > door / 2 + 0.2) b.box(0.22, eaves, 0.18, x, 0, front + 0.05, TRIM);
    }
    // Clear of the roof overhang on one floor, below it on more.
    signY = l.floors > 1 ? PLINTH + 2.6 : eaves - 0.3; signZ = front + (l.floors > 1 ? 0.18 : 0.6);
  }
  return { geometry: b.merge(), sign: { y: signY, z: signZ, width: Math.min(w * 0.75, 6) } };
}

const CANVAS = 512, BOARD = 336, STRIP = 96;
/** Banner on top and facade nameplate below share one texture. */
function nameTexture(l: Landmark) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = CANVAS;
  const ctx = canvas.getContext("2d")!, style = STYLE[l.kind];
  const name = l.name.replace(new RegExp(`^${l.kind}\\s+`, "i"), "").trim() || l.name;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const font = (size: number) => { ctx.font = `800 ${size}px system-ui, sans-serif`; };
  ctx.fillStyle = style.board; ctx.fillRect(0, 0, CANVAS, CANVAS);
  ctx.strokeStyle = "#f4c95d"; ctx.lineWidth = 8; ctx.strokeRect(14, 14, CANVAS - 28, BOARD - 28);
  ctx.fillStyle = "#f4c95d"; font(44); ctx.fillText(style.title, CANVAS / 2, 62);
  ctx.fillStyle = "#ffffff";
  // Largest size at which the name fits on one or two lines.
  const words = name.split(/\s+/);
  const splits = [[name], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])];
  let best = { size: 0, lines: [name] };
  for (const lines of splits) {
    font(100);
    const size = Math.min(lines.length > 1 ? 96 : 132, 100 * 440 / Math.max(...lines.map(line => ctx.measureText(line).width)));
    if (size > best.size) best = { size, lines };
  }
  font(best.size);
  best.lines.forEach((line, i) => ctx.fillText(line, CANVAS / 2, 204 + (i - (best.lines.length - 1) / 2) * best.size * 1.08));
  const plate = name.toLowerCase() === l.kind ? style.title : `${style.title} ${name.toUpperCase()}`;
  font(100); font(Math.min(58, 100 * 480 / ctx.measureText(plate).width)); ctx.fillText(plate, CANVAS / 2, CANVAS - STRIP / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
function board(width: number, height: number, top: number, bottom: number) {
  const g = new THREE.PlaneGeometry(width, height), uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? top : bottom);
  return g;
}

const BANNER_TOP = 8;
export function createLandmarkLayer(changed: () => void = () => {}) {
  const group = new THREE.Group(), signs = new THREE.Group(), byBuilding = new Map<number, THREE.Object3D>();
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  let current = "";
  function clear() {
    // `paint` is shared by every landmark and lives until the layer is disposed.
    for (const root of [group, signs]) {
      root.traverse(node => {
        const mesh = node as THREE.Mesh; if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshBasicMaterial;
        if (mesh.material !== paint) { material.map?.dispose(); material.dispose(); }
      });
      root.clear();
    }
    byBuilding.clear();
  }
  return {
    /** Solid walls; the camera must not pass through these. */
    group,
    /** Banners and nameplates; never block the camera. */
    signs,
    get: (id: number) => byBuilding.get(id) ?? null,
    sync(landmarks: Landmark[]) {
      const signature = JSON.stringify(landmarks);
      if (signature === current) return;
      current = signature; clear();
      for (const l of landmarks) {
        const material = l.body || l.banner ? new THREE.MeshBasicMaterial({ map: nameTexture(l), toneMapped: false }) : null;
        const plates: THREE.BufferGeometry[] = [];
        if (l.body) {
          const built = buildLandmark(l), root = new THREE.Mesh(built.geometry, paint);
          const s = Math.sin(l.body.rotation), c = Math.cos(l.body.rotation);
          // Geometry is relative to the plot, which extends beyond the walls by the yard.
          root.position.set(l.body.x + s * l.yard / 2, 0, l.body.z + c * l.yard / 2); root.rotation.y = l.body.rotation;
          root.userData.buildingId = l.buildingId; group.add(root); byBuilding.set(l.buildingId!, root); root.updateMatrixWorld(true);
          const height = built.sign.width * STRIP / CANVAS;
          plates.push(board(built.sign.width, height, STRIP / CANVAS, 0).translate(0, built.sign.y + height / 2 + 0.04, built.sign.z).applyMatrix4(root.matrixWorld));
        }
        if (l.banner) {
          const { x, z, rotation, shift } = l.banner, height = BANNER_WIDTH * BOARD / CANVAS, middle = BANNER_TOP - height / 2;
          const place = new THREE.Matrix4().makeRotationY(rotation).setPosition(x, 0, z);
          // Across the road, so the name reads from both walking directions like a shop sign.
          for (const side of [-1, 1]) plates.push(board(BANNER_WIDTH, height, 1, 1 - BOARD / CANVAS).translate(0, middle, 0.17).rotateY(side * Math.PI / 2).translate(0, 0, shift).applyMatrix4(place));
          const b = builder();
          b.add(new THREE.CylinderGeometry(0.1, 0.13, BANNER_TOP + 0.25, 10).translate(0, (BANNER_TOP + 0.25) / 2, 0), METAL);
          b.box(0.32, height + 0.16, BANNER_WIDTH + 0.16, 0, middle - height / 2 - 0.08, shift, TRIM);
          b.box(0.5, 0.3, 0.5, 0, 0, 0, CONCRETE);
          b.add(new THREE.SphereGeometry(0.17, 10, 8).translate(0, BANNER_TOP + 0.35, 0), 0xf4c95d);
          signs.add(new THREE.Mesh(b.merge().applyMatrix4(place), paint));
        }
        if (material) { const merged = mergeGeometries(plates, false)!; plates.forEach(p => p.dispose()); signs.add(new THREE.Mesh(merged, material)); }
      }
      changed();
    },
    dispose() { clear(); paint.dispose(); },
  };
}
