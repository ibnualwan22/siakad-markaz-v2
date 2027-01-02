import { getBounds, type Document, type Material, type Node, type Primitive, type Scene } from "@gltf-transform/core";
import { KHRMaterialsTransmission, type Transmission } from "@gltf-transform/extensions";

/** Ringkasan satu gambar kecil: kosong (tembus pandang semua), satu warna, atau bergambar. */
export interface ImageSample { blank: boolean; flat: boolean; color: [number, number, number] }
export type SampleImage = (image: Uint8Array, mimeType: string) => Promise<ImageSample>;

/** Nilai satu gambar dari contoh kecil berformat RGBA. */
export function summarizePixels(rgba: Uint8Array | Uint8ClampedArray): ImageSample {
  let opaque = 0; const low = [255, 255, 255, 255], high = [0, 0, 0, 0], sum = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    for (let k = 0; k < 4; k++) { low[k] = Math.min(low[k], rgba[i + k]); high[k] = Math.max(high[k], rgba[i + k]); }
    for (let k = 0; k < 3; k++) sum[k] += rgba[i + k];
    opaque = Math.max(opaque, rgba[i + 3]);
  }
  const pixels = rgba.length / 4;
  return { blank: opaque === 0, flat: opaque > 0 && low.every((v, k) => high[k] - v <= 6) && low[3] > 250, color: sum.map(v => v / pixels / 255) as [number, number, number] };
}

/**
 * Warna pengganti per bagian. Editor arsitektur web mengekspor tekstur
 * pustakanya dalam keadaan kosong, sehingga warna aslinya tidak ada di berkas.
 */
const ROLE_COLORS = {
  roof: "#7a5648", wall: "#ece3d0", floor: "#c3bbad", column: "#eee7d8", ceiling: "#f3efe5", wood: "#8b5c38", other: "#d8d0c0",
} as const;
type Role = keyof typeof ROLE_COLORS;
const GLASS = "#6f8f9f";
/** Gambar yang lebih besar dari ini pasti berisi, jadi tidak perlu diperiksa. */
const SAMPLE_BYTES = 20_000;

const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
function fromHex(hex: string): [number, number, number, number] {
  return [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)).concat(1) as [number, number, number, number];
}

function roleOf(node: Node): Role {
  let names = "";
  for (let n: Node | null = node, depth = 0; n && depth < 3; n = n.getParentNode(), depth++) names += ` ${n.getName()}`;
  if (/roof|rseg|painted-segment/i.test(names)) return "roof";
  if (/column|capital/i.test(names)) return "column";
  if (/ceiling/i.test(names)) return "ceiling";
  if (/door|daun|window|kusen/i.test(names)) return "wood";
  if (/slab|zone|stair|foundation|floor/i.test(names)) return "floor";
  if (/wall/i.test(names)) return "wall";
  return "other";
}

/** Perbandingan luas yang menghadap ke atas atau bawah; dinding mendekati nol. */
function flatness(primitive: Primitive) {
  const position = primitive.getAttribute("POSITION"), indices = primitive.getIndices();
  if (!position) return 1;
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], count = indices?.getCount() ?? position.getCount(), at = (i: number) => indices ? indices.getScalar(i) : i;
  let up = 0, total = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    position.getElement(at(i), a); position.getElement(at(i + 1), b); position.getElement(at(i + 2), c);
    const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    up += Math.abs(n[1]); total += Math.hypot(...n);
  }
  return total ? up / total : 1;
}

/** Pegangan ungu milik editor yang ikut terekspor saat sebuah bagian sedang dipilih. */
function isEditorHandle(node: Node) {
  const color = node.getName() ? null : node.getMesh()?.listPrimitives()[0]?.getMaterial()?.getBaseColorFactor();
  return Boolean(color && [0.23, 0.22, 0.85].every((v, i) => Math.abs(v - color[i]) < 0.03));
}

/**
 * Buang yang bukan bangunan: alas lantai editor, rangka utilitas, dan bagian yang diminta.
 * Mengembalikan ketinggian tanah bila alasnya ditemukan.
 */
export function removeSurroundings(scene: Scene, drop: (name: string) => boolean, trimPaving = false): number | null {
  const doomed: Node[] = [];
  let ground: number | null = null;
  scene.traverse(node => {
    const inSite = /^site_/.test(node.getParentNode()?.getName() ?? "");
    if (/^bonesframing_/.test(node.getName()) || drop(node.getName()) || (inSite && node.getMesh()) || isEditorHandle(node)) doomed.push(node);
    // Editor itu selalu menaruh tanah di ketinggian nol.
    if (inSite && node.getMesh()) ground = 0;
  });
  const discard = (nodes: Node[]) => nodes.forEach(node => { node.traverse(n => n.setMesh(null)); });
  discard(doomed);
  // Alas datar dari aplikasi lain dikenali dari luasnya yang jauh melampaui bangunan.
  const flat: Node[] = [], rest = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] }, whole = getBounds(scene);
  const area = (whole.max[0] - whole.min[0]) * (whole.max[2] - whole.min[2]);
  scene.traverse(node => {
    if (!node.getMesh()) return;
    const { min, max } = getBounds(node), width = max[0] - min[0], depth = max[2] - min[2];
    if (max[1] - min[1] < 0.01 * Math.max(width, depth) && width * depth > area * 0.85 && min[1] - whole.min[1] < 0.02 * (whole.max[1] - whole.min[1])) { flat.push(node); return; }
    rest.min = [Math.min(rest.min[0], min[0]), Math.min(rest.min[1], min[2])]; rest.max = [Math.max(rest.max[0], max[0]), Math.max(rest.max[1], max[2])];
  });
  if (flat.length && (rest.max[0] - rest.min[0]) * (rest.max[1] - rest.min[1]) < area * 0.6) {
    ground = Math.max(...flat.map(node => getBounds(node).max[1]));
    discard(flat);
  }
  if (trimPaving && ground !== null) discard(outerPaving(scene, ground));
  return ground;
}

/** Jalan dan trotoar di luar bangunan; kawasan denah sudah punya jalannya sendiri. */
function outerPaving(scene: Scene, ground: number) {
  const paving: { node: Node; min: number[]; max: number[] }[] = [], min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  scene.traverse(node => {
    if (!node.getMesh()) return;
    const b = getBounds(node);
    if (b.max[1] < ground + 0.15 && b.min[1] > ground - 0.5) { paving.push({ node, min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]] }); return; }
    min[0] = Math.min(min[0], b.min[0]); min[1] = Math.min(min[1], b.min[2]); max[0] = Math.max(max[0], b.max[0]); max[1] = Math.max(max[1], b.max[2]);
  });
  return paving.filter(p => {
    const inside = [0, 1].reduce((area, k) => area * Math.max(0, Math.min(max[k], p.max[k]) - Math.max(min[k], p.min[k])), 1);
    return inside < 0.5 * (p.max[0] - p.min[0]) * (p.max[1] - p.min[1]);
  }).map(p => p.node);
}

/** Permukaan sedangkal ini masih dianggap permukaan tanah. */
const SHALLOW = 0.2;

/** Bagian yang tertanam di tanah dipotong, supaya bangunan tidak terangkat saat ditaruh di denah. */
export function cutBelow(doc: Document, ground: number) {
  const shared = new Set<unknown>();
  for (const primitive of doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives())) {
    let position = primitive.getAttribute("POSITION"), indices = primitive.getIndices();
    if (!position || !indices) continue;
    // Bagian kembar berbagi data; salin dulu supaya potongan satu bagian tidak mengenai yang lain.
    if (shared.has(position)) primitive.setAttribute("POSITION", position = position.clone());
    if (shared.has(indices)) primitive.setIndices(indices = indices.clone());
    shared.add(position).add(indices);
    const point = [0, 0, 0], buried = new Uint8Array(position.getCount());
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, point);
      const under = ground - point[1];
      if (under <= 0.005) continue;
      // Rumput dan tanah taman sedikit di bawah nol; ratakan, jangan dibuang.
      buried[i] = Number(under > SHALLOW); point[1] = ground + 0.02 * Math.max(0, 1 - under / SHALLOW); position.setElement(i, point);
    }
    const kept: number[] = [];
    for (let i = 0; i < indices.getCount(); i += 3) {
      const t = [0, 1, 2].map(k => indices.getScalar(i + k));
      if (!t.every(v => buried[v])) kept.push(...t);
    }
    if (kept.length) indices.setArray(new Uint32Array(kept)); else primitive.dispose();
  }
}

/** Satukan bahan: tekstur kosong diberi warna wajar, tekstur polos menjadi warna biasa, kaca dibuat buram. */
export async function repairMaterials(doc: Document, scene: Scene, sample: SampleImage) {
  const samples = new Map<unknown, ImageSample>();
  for (const texture of doc.getRoot().listTextures()) {
    const image = texture.getImage();
    if (image && image.byteLength <= SAMPLE_BYTES) samples.set(texture, await sample(image, texture.getMimeType()));
  }
  const roles = new Map<Role, Material>();
  const roleMaterial = (role: Role) => {
    if (!roles.has(role)) roles.set(role, doc.createMaterial(role).setBaseColorFactor(fromHex(ROLE_COLORS[role])).setMetallicFactor(0).setRoughnessFactor(0.9));
    return roles.get(role)!;
  };
  scene.traverse(node => {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const texture = primitive.getMaterial()?.getBaseColorTexture();
      if (!texture || !samples.get(texture)?.blank) continue;
      const role = roleOf(node);
      primitive.setMaterial(roleMaterial(role === "roof" && flatness(primitive) < 0.3 ? "wall" : role));
    }
  });
  for (const material of doc.getRoot().listMaterials()) {
    const base = material.getBaseColorTexture(), plain = base && samples.get(base);
    if (plain?.flat) {
      const factor = material.getBaseColorFactor();
      material.setBaseColorTexture(null).setBaseColorFactor([...plain.color.map((v, i) => linear(v) * factor[i]), factor[3]] as [number, number, number, number]);
    }
    for (const [texture, clear] of [[material.getNormalTexture(), () => material.setNormalTexture(null)], [material.getEmissiveTexture(), () => material.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0])]] as const) {
      const info = texture && samples.get(texture); if (info && (info.blank || info.flat)) clear();
    }
    const transmission = material.getExtension<Transmission>(KHRMaterialsTransmission.EXTENSION_NAME);
    if (transmission && transmission.getTransmissionFactor() > 0.2) material.setBaseColorTexture(null).setBaseColorFactor(fromHex(GLASS)).setAlphaMode("OPAQUE").setRoughnessFactor(0.3);
    for (const extension of material.listExtensions()) if (extension.extensionName !== "KHR_materials_unlit") extension.dispose();
    // Bahan polos disamakan supaya bisa digabung menjadi satu panggilan gambar.
    if (!material.getBaseColorTexture()) {
      material.setMetallicFactor(0).setRoughnessFactor(0.9);
      const factor = material.getBaseColorFactor();
      if (material.getAlphaMode() !== "OPAQUE" && factor[3] > 0.5) material.setAlphaMode("OPAQUE").setBaseColorFactor([factor[0], factor[1], factor[2], 1]);
    }
  }
}
