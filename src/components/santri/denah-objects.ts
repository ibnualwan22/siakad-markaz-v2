import * as THREE from "three";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import type { SceneAsset, SceneObject } from "@/lib/denah-scene";
import { fetchModel } from "./denah-model-loader";

export function disposeObject(root: THREE.Object3D, textures = true) {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), maps = new Set<THREE.Texture>();
  root.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) maps.add(value);
    }
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
  if (textures) maps.forEach(t => { t.dispose(); if (typeof ImageBitmap !== "undefined" && t.image instanceof ImageBitmap) t.image.close(); });
}

function signTexture(name: string) {
  const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext("2d")!; ctx.fillStyle = "#edf2df"; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#245f49"; ctx.font = "bold 38px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(name, 256, 64, 470);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; return map;
}

/** Presets are normalized to a 1×1×1 box; the root sets real metre dimensions. */
export function buildPreset(o: SceneObject): THREE.Group {
  const root = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x31564b, roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x73533a, roughness: 1 });
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const mesh = new THREE.Mesh(g, mat); mesh.position.set(x, y, z); root.add(mesh); return mesh; };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat = paint) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  switch (o.kind) {
    case "building": {
      const top = o.roof === "gable" ? 0.78 : 0.95;
      box(1, top, 1, 0, top / 2, 0);
      if (o.roof === "gable") {
        const shape = new THREE.Shape().moveTo(-0.54, 0.76).lineTo(0, 1).lineTo(0.54, 0.76).closePath();
        const g = new THREE.ExtrudeGeometry(shape, { depth: 1.08, bevelEnabled: false }); g.translate(0, 0, -0.54);
        add(g, new THREE.MeshStandardMaterial({ color: 0xa9644b, roughness: 1 }), 0, 0, 0);
      } else box(1.05, 0.05, 1.05, 0, 0.975, 0, trim);
      for (let floor = 0; floor < o.floors; floor++) for (const x of [-0.32, 0, 0.32]) {
        const y = (floor + 0.57) * top / o.floors;
        for (const side of [-1, 1]) box(0.12, top * 0.34 / o.floors, 0.012, x, y, side * 0.503, trim);
      }
      box(0.13, top * 0.65 / o.floors, 0.016, 0, top * 0.325 / o.floors, 0.51, wood);
      break;
    }
    case "gate":
      for (const x of [-0.43, 0.43]) box(0.14, 0.9, 1, x, 0.45, 0);
      box(1, 0.16, 1, 0, 0.92, 0); box(0.68, 0.065, 1.04, 0, 0.92, 0, trim); break;
    case "tree": {
      add(new THREE.CylinderGeometry(0.055, 0.075, 0.6, 7), wood, 0, 0.3, 0);
      const crown = add(new THREE.IcosahedronGeometry(0.5, 1), paint, 0, 0.66, 0); crown.scale.y = 0.68; break;
    }
    case "wall":
      box(1, 0.75, 0.6, 0, 0.375, 0);
      for (const x of [-0.47, 0, 0.47]) box(0.06, 1, 1, x, 0.5, 0);
      box(1, 0.06, 0.9, 0, 0.78, 0, trim); break;
    case "bench":
      box(1, 0.16, 1, 0, 0.52, 0); box(1, 0.38, 0.12, 0, 0.81, -0.42);
      for (const x of [-0.35, 0.35]) box(0.1, 0.5, 0.7, x, 0.25, 0, trim); break;
    case "lamp":
      add(new THREE.CylinderGeometry(0.045, 0.075, 0.86, 8), paint, 0, 0.43, 0);
      box(0.8, 0.06, 0.8, 0, 0.89, 0, new THREE.MeshStandardMaterial({ color: 0xffedb9, emissive: 0xffce6e, emissiveIntensity: 0.3 }));
      add(new THREE.ConeGeometry(0.5, 0.1, 4), paint, 0, 0.95, 0); break;
    case "sign": {
      for (const x of [-0.35, 0.35]) box(0.035, 0.85, 0.5, x, 0.425, 0, wood);
      box(1, 0.42, 1, 0, 0.79, 0);
      add(new THREE.PlaneGeometry(0.92, 0.34), new THREE.MeshBasicMaterial({ map: signTexture(o.name), side: THREE.DoubleSide }), 0, 0.79, 0.51); break;
    }
    case "model": box(1, 1, 1, 0, 0.5, 0, new THREE.MeshStandardMaterial({ color: 0xa9b8ac, wireframe: true })); break;
  }
  // Some presets do not use all three shared materials.
  for (const material of [paint, trim, wood]) {
    let used = false; root.traverse(n => { if ((n as THREE.Mesh).material === material) used = true; });
    if (!used) material.dispose();
  }
  return root;
}

export function applyObjectTransform(root: THREE.Object3D, object: SceneObject) {
  // Lantai model asli setipis kertas; sedikit di atas bahu jalan supaya keduanya tidak berkedip bergantian.
  root.position.set(object.x, object.kind === "model" ? 0.03 : 0, object.z); root.rotation.set(0, object.rotation * Math.PI / 180, 0);
  root.scale.set(object.width, object.height, object.depth); root.updateMatrixWorld(true);
}

/** Jarak (meter) saat model penuh mulai dimuat dan dilepas lagi. */
const NEAR_ENTER = 70, NEAR_LEAVE = 110;
/** Sebanyak ini model penuh yang hidup bersamaan, dan sebanyak ini yang diunduh serentak. */
const NEAR_LIMIT = 6, NEAR_PARALLEL = 2;
/** Model sekecil ini langsung dimuat penuh tanpa menunggu karakter mendekat. */
const LIGHT_BYTES = 300_000;

interface Source { users: Set<string>; abort: AbortController; ready: Promise<THREE.Group>; scene: THREE.Group | null }
interface Entry {
  object: SceneObject; look: string; root: THREE.Group;
  /** Isi yang tampil: bentuk bawaan, atau tiruan dari sumber `shown`. */
  content: THREE.Object3D | null; shown: string | null;
  asset: SceneAsset | null; near: boolean; loading: Map<string, Source>; failed: Set<string>;
}

/** Everything except position and size; while this is unchanged the drawn object is only moved. */
function lookOf(o: SceneObject, asset: SceneAsset | null) {
  return JSON.stringify(o.kind === "model" ? [o.kind, o.assetId, asset?.url ?? null] : [o.kind, o.floors, o.roof, o.color, o.kind === "sign" ? o.name : ""]);
}

export function createObjectLayer(onChange: () => void, onAssetError: (name: string) => void, waiting: "outline" | "building" = "outline") {
  const group = new THREE.Group();
  const entries = new Map<string, Entry>();
  const sources = new Map<string, Source>();
  // Model dipilih dan ditabrak lewat kotak sederhana: memeriksa puluhan ribu segitiga tiap frame terlalu berat untuk HP.
  const proxyGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), proxyMaterial = new THREE.MeshBasicMaterial({ visible: false });
  let disposed = false, viewer: { x: number; z: number } | null = null;

  function acquire(url: string, user: string): Source {
    let source = sources.get(url);
    if (!source) {
      const abort = new AbortController();
      const created: Source = { users: new Set(), abort, scene: null, ready: Promise.resolve(null as never) };
      created.ready = fetchModel(url, abort.signal).then(scene => {
        if (abort.signal.aborted) { disposeObject(scene); throw new Error("Batal"); }
        scene.traverse(node => { node.raycast = () => {}; });
        return created.scene = scene;
      });
      created.ready.catch(() => { if (sources.get(url) === created) sources.delete(url); });
      sources.set(url, source = created);
    }
    source.users.add(user); return source;
  }
  function release(url: string, user: string) {
    const source = sources.get(url);
    if (!source?.users.delete(user) || source.users.size) return;
    sources.delete(url); source.abort.abort();
    if (source.scene) disposeObject(source.scene);
  }
  function setContent(entry: Entry, content: THREE.Object3D | null, shown: string | null) {
    if (entry.content) { entry.root.remove(entry.content); if (entry.shown === null) disposeObject(entry.content); }
    entry.content = content; entry.shown = shown;
    if (content) entry.root.add(content);
    entry.root.updateMatrixWorld(true);
  }
  function placeholder(o: SceneObject): THREE.Object3D | null {
    if (waiting === "outline") return buildPreset(o);
    if (o.width < 5 || o.height < 2.5) return null;
    return buildPreset({ ...o, kind: "building", roof: "flat", floors: Math.max(1, Math.min(8, Math.round(o.height / 3.2))), color: "#ddd3bf" });
  }
  function show(entry: Entry, url: string) {
    if (entry.shown === url || entry.loading.has(url) || entry.failed.has(url)) return;
    const user = entry.object.id, request = acquire(url, user);
    entry.loading.set(url, request);
    // Permintaan yang sudah dibatalkan atau diganti tidak boleh mengubah objek lagi.
    const settle = () => entry.loading.get(url) === request && entry.loading.delete(url);
    const fail = () => {
      if (disposed || entries.get(user) !== entry) return;
      entry.failed.add(url);
      if (entry.shown === null) onAssetError(entry.object.name);
      stream();
    };
    request.ready.then(source => {
      if (!settle()) return;
      const stale = disposed || entries.get(user) !== entry || (url === entry.asset?.far ? entry.near && entry.shown !== null : !entry.near);
      if (stale) { if (entries.get(user) === entry && entry.shown !== url) release(url, user); return; }
      const model = cloneSkeleton(source);
      const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      if (!Number.isFinite(size.length()) || size.length() === 0) { fail(); return; }
      const normalizer = new THREE.Group(); normalizer.add(model);
      model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
      normalizer.scale.set(1 / Math.max(0.01, size.x), 1 / Math.max(0.01, size.y), 1 / Math.max(0.01, size.z));
      const previous = entry.shown;
      setContent(entry, normalizer, url);
      // Versi jauh tetap disimpan: kecil, dan langsung tersedia saat karakter pergi lagi.
      if (previous && previous !== entry.asset?.far) release(previous, user);
      onChange(); stream();
    }, () => { if (settle()) fail(); });
  }
  const distance = (o: SceneObject) => viewer ? Math.max(0, Math.hypot(o.x - viewer.x, o.z - viewer.z) - Math.hypot(o.width, o.depth) / 2) : 0;
  function stream() {
    if (disposed) return;
    const models = [...entries.values()].filter(e => e.asset).map(e => ({ e, d: distance(e.object), light: !e.asset!.far && e.asset!.bytes <= LIGHT_BYTES })).sort((a, b) => a.d - b.d);
    let near = 0;
    for (const { e, d, light } of models) {
      const asset = e.asset!, inside = light || !viewer || (d < (e.near ? NEAR_LEAVE : NEAR_ENTER) && near < NEAR_LIMIT);
      if (inside && !light) near++;
      if (!inside && e.near) {
        // Jauh lagi: kembali ke bentuk ringan dan lepaskan memori model penuh.
        e.near = false; e.failed.clear();
        if (e.shown === asset.url) setContent(e, asset.far ? null : placeholder(e.object), null);
        release(asset.url, e.object.id); e.loading.delete(asset.url);
      }
      e.near = inside;
      if (asset.far && e.shown !== asset.url) show(e, asset.far);
    }
    let active = models.filter(({ e }) => e.loading.has(e.asset!.url)).length;
    for (const { e } of models) if (e.near && e.shown !== e.asset!.url && !e.loading.has(e.asset!.url) && !e.failed.has(e.asset!.url)) {
      if (viewer && active >= NEAR_PARALLEL) break;
      active++; show(e, e.asset!.url);
    }
  }
  function remove(entry: Entry) {
    group.remove(entry.root); setContent(entry, null, null); entries.delete(entry.object.id);
    for (const [url, source] of [...sources]) if (source.users.has(entry.object.id)) release(url, entry.object.id);
  }
  return {
    group,
    get: (id: string) => entries.get(id)?.root ?? null,
    /** Posisi penonton. Tanpa ini (di editor) semua model langsung dimuat penuh. */
    viewFrom(point: { x: number; z: number }) { viewer = { x: point.x, z: point.z }; stream(); },
    /** Ukuran asli model yang tidak mencatat ukurannya sendiri. */
    async measure(asset: SceneAsset): Promise<[number, number, number]> {
      if (asset.size) return asset.size;
      const user = `ukur-${crypto.randomUUID()}`;
      try { return new THREE.Box3().setFromObject(await acquire(asset.url, user).ready).getSize(new THREE.Vector3()).toArray(); }
      finally { release(asset.url, user); }
    },
    sync(objects: SceneObject[], assets: SceneAsset[]) {
      const ids = new Set(objects.map(o => o.id));
      for (const entry of [...entries.values()]) if (!ids.has(entry.object.id)) remove(entry);
      for (const object of objects) {
        const asset = object.kind === "model" ? assets.find(a => a.id === object.assetId) ?? null : null;
        const look = lookOf(object, asset), previous = entries.get(object.id);
        if (previous?.look === look) { previous.object = object; applyObjectTransform(previous.root, object); continue; }
        if (previous) remove(previous);
        const root = new THREE.Group(); root.userData.objectId = object.id;
        const entry: Entry = { object, look, root, content: null, shown: null, asset, near: false, loading: new Map(), failed: new Set() };
        if (object.kind === "model") root.add(new THREE.Mesh(proxyGeometry, proxyMaterial));
        setContent(entry, object.kind === "model" ? placeholder(object) : buildPreset(object), null);
        if (object.kind === "model") entry.content?.traverse(node => { node.raycast = () => {}; });
        applyObjectTransform(root, object); group.add(root); entries.set(object.id, entry);
        if (object.kind === "model" && !asset) onAssetError(object.name);
      }
      stream(); onChange();
    },
    dispose() {
      disposed = true;
      for (const entry of [...entries.values()]) remove(entry);
      for (const source of sources.values()) { source.abort.abort(); if (source.scene) disposeObject(source.scene); }
      sources.clear(); group.clear(); proxyGeometry.dispose(); proxyMaterial.dispose();
    },
  };
}
