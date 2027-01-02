import type { Document } from "@gltf-transform/core";

/** Lebar gambar uji; untuk gedung 25 meter satu titik kira-kira 3 cm. */
const SIZE = 900;
/** Arah pandang: [ketinggian sudut, jumlah arah mengelilingi]. Cukup rapat untuk melihat ke dalam teras. */
const RINGS: [number, number][] = [[2, 16], [14, 12], [32, 12], [58, 8], [90, 1]];

interface Part { positions: Float32Array; indices: Uint32Array; solid: boolean; seen: Uint8Array }

function directions() {
  return RINGS.flatMap(([elevation, count], ring) => Array.from({ length: count }, (_, i) => {
    const e = elevation * Math.PI / 180, a = (i + ring * 0.37) / count * Math.PI * 2;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)] as const;
  }));
}

/** Gambar semua segitiga dari satu arah dan tandai yang tampak. Bahan tembus pandang tidak menutupi yang lain. */
function look(parts: Part[], [dx, dy, dz]: readonly [number, number, number], centre: number[], radius: number, depth: Float32Array, owner: Int32Array, starts: number[]) {
  const flat = Math.hypot(dx, dz), rx = flat > 1e-6 ? dz / flat : 1, rz = flat > 1e-6 ? -dx / flat : 0;
  const ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx, scale = SIZE / 2 / radius;
  depth.fill(-Infinity); owner.fill(-1);
  for (const pass of [true, false]) parts.forEach((part, index) => {
    if (part.solid !== pass) return;
    const { positions: p, indices } = part, count = p.length / 3, sx = new Float32Array(count), sy = new Float32Array(count), sd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = p[i * 3] - centre[0], y = p[i * 3 + 1] - centre[1], z = p[i * 3 + 2] - centre[2];
      sx[i] = (x * rx + z * rz) * scale + SIZE / 2; sy[i] = (x * ux + y * uy + z * uz) * scale + SIZE / 2; sd[i] = x * dx + y * dy + z * dz;
    }
    for (let t = 0, id = starts[index]; t < indices.length; t += 3, id++) {
      const a = indices[t], b = indices[t + 1], c = indices[t + 2];
      const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(SIZE - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(SIZE - 1, Math.floor(Math.max(ay, by, cy)));
      if (Math.abs(area) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        const u = ((cx - bx) * (qy - by) - (cy - by) * (qx - bx)) / area, v = ((ax - cx) * (qy - cy) - (ay - cy) * (qx - cx)) / area, w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const d = u * sd[a] + v * sd[b] + w * sd[c], at = y * SIZE + x;
        if (pass) { if (d > depth[at]) { depth[at] = d; owner[at] = id; } }
        else if (d > depth[at]) part.seen[t / 3] = 1;
      }
    }
  });
  for (let i = 0, part = 0; i < owner.length; i++) {
    const id = owner[i]; if (id < 0) continue;
    while (id < starts[part]) part--;
    while (part + 1 < parts.length && id >= starts[part + 1]) part++;
    parts[part].seen[id - starts[part]] = 1;
  }
}

/** Buang segitiga yang tidak pernah tampak dari luar: isi ruangan, sisi dalam dinding, dan detail terlalu kecil. */
export function keepVisible(doc: Document) {
  const primitives = doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives());
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const parts = primitives.map((primitive): Part => {
    const position = primitive.getAttribute("POSITION")!, positions = new Float32Array(position.getCount() * 3), point = [0, 0, 0];
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, point); positions.set(point, i * 3);
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], point[k]); max[k] = Math.max(max[k], point[k]); }
    }
    const source = primitive.getIndices(), indices = source ? new Uint32Array(source.getArray()!) : Uint32Array.from({ length: position.getCount() }, (_, i) => i);
    return { positions, indices, solid: (primitive.getMaterial()?.getAlphaMode() ?? "OPAQUE") === "OPAQUE", seen: new Uint8Array(indices.length / 3) };
  });
  const centre = min.map((v, k) => (v + max[k]) / 2), radius = Math.hypot(...min.map((v, k) => (max[k] - v) / 2)) * 1.01;
  let total = 0; const starts = parts.map(part => { const start = total; total += part.indices.length / 3; return start; });
  const depth = new Float32Array(SIZE * SIZE), owner = new Int32Array(SIZE * SIZE);
  for (const direction of directions()) look(parts, direction, centre, radius, depth, owner, starts);
  primitives.forEach((primitive, i) => {
    const { indices, seen } = parts[i], kept: number[] = [];
    for (let t = 0; t < seen.length; t++) if (seen[t]) kept.push(indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]);
    if (!kept.length) { primitive.dispose(); return; }
    const array = new Uint32Array(kept), accessor = primitive.getIndices();
    if (accessor) accessor.setArray(array); else primitive.setIndices(doc.createAccessor().setArray(array).setBuffer(doc.getRoot().listBuffers()[0]));
  });
}
