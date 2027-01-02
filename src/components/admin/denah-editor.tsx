"use client";

import Image from "next/image";
import { BUILTIN_ASSETS } from "@/lib/denah-builtin-assets";
import { housePlacement } from "@/lib/denah-houses";
import { angleToRoad, tidyHouses } from "@/lib/denah-layout";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Armchair, Box, Building2, Copy, DoorOpen, Eraser, Fence, Flag, Lamp, MapPin, Maximize2, Minus, MousePointer2, Play, Plus, Redo2, Replace, RotateCcw, RotateCw, Save, Send, Signpost, SquareDashedMousePointer, Trash2, Trees, Undo2, Upload, X } from "lucide-react";
import { EMPTY_SCENE, MAX_SCENE_OBJECTS, PRESETS, fitSize, freeSpot, newSceneObject, parseScene, removeFromScene, scaleObject, sceneSpawn, trueSize, wrapDegrees, type SceneAsset, type SceneDocument, type SceneKind, type SceneObject } from "@/lib/denah-scene";
import { EXPLORE_RADIUS, toLocal, type ExploreArea, type PointXZ } from "@/lib/markaz-explore";
import { createEditorScene, type EditorSelection, type HandleKind, type HandleLayout } from "./denah-editor-scene";
import type { ExploreLocation } from "../santri/markaz-explore-scene";
import styles from "./denah-editor.module.css";

const Explorer = dynamic(() => import("../santri/denah-lokasi-3d"), { ssr: false });
type History = { past: SceneDocument[]; present: SceneDocument; future: SceneDocument[] };
type Loaded = { scene: SceneDocument; assets: SceneAsset[]; revision: number; publishedAt: string | null; canRestore: boolean };
type Tab = "bangunan" | "pelengkap" | "terpasang";
type Notice = { text: string; undo?: boolean };
const metres = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const megabytes = (v: number) => `${(v / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
const thumbOf = (asset: SceneAsset) => asset.thumb ?? (asset.id.startsWith("builtin-") ? asset.url.replace(".glb", ".png") : null);
const presetIcons = { building: Building2, tree: Trees, gate: DoorOpen, wall: Fence, bench: Armchair, lamp: Lamp, sign: Signpost };

const isSimple = (a: SceneAsset) => a.id === "builtin-hall" || a.id.startsWith("builtin-house-");

/** Gambar model; unggahan lama yang belum punya gambar memakai ikon. */
function AssetThumb({ asset }: { asset: SceneAsset }) {
  const [broken, setBroken] = useState(false), src = thumbOf(asset);
  return src && !broken ? <Image src={src} alt="" width={160} height={120} unoptimized draggable={false} onError={() => setBroken(true)} /> : <Box size={30} aria-hidden="true" />;
}

export default function DenahEditor({ locations, onClose }: { locations: ExploreLocation[]; onClose: () => void }) {
  const [area, setArea] = useState<ExploreArea | null>(null);
  const [assets, setAssets] = useState<SceneAsset[]>([]);
  const [history, setHistory] = useState<History>({ past: [], present: EMPTY_SCENE, future: [] });
  const doc = history.present;
  const [saved, setSaved] = useState(JSON.stringify(EMPTY_SCENE));
  const [revision, setRevision] = useState(0);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [canRestore, setCanRestore] = useState(false);
  const [selection, setSelection] = useState<EditorSelection>(null);
  const [tab, setTab] = useState<Tab>("bangunan");
  const [deleting, setDeleting] = useState(false);
  const [topView, setTopView] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [keepRatio, setKeepRatio] = useState(true);
  const [reading, setReading] = useState<{ text: string; warning: boolean } | null>(null);
  const [progress, setProgress] = useState("");
  const [spawnPicking, setSpawnPicking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<Notice | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<{ scene: SceneDocument; assets: SceneAsset[] } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const rotateKnob = useRef<HTMLButtonElement>(null);
  const scaleKnob = useRef<HTMLButtonElement>(null);
  const controller = useRef<ReturnType<typeof createEditorScene> | null>(null);
  const callbacks = useRef<{ commit: (doc: SceneDocument) => void; erase: (target: NonNullable<EditorSelection>) => void; doc: SceneDocument }>({ commit: () => {}, erase: () => {}, doc });
  const dirty = JSON.stringify(doc) !== saved;
  const object = selection?.type === "object" ? doc.objects.find(o => o.id === selection.id) : undefined;
  const building = selection?.type === "building" ? area?.buildings.find(b => b.id === selection.id) : undefined;

  function commit(next: SceneDocument) {
    setHistory(h => JSON.stringify(h.present) === JSON.stringify(next) ? h : { past: [...h.past, h.present].slice(-100), present: next, future: [] });
    setMessage(null);
  }
  function undo() { setHistory(h => h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h); }
  function redo() { setHistory(h => h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h); }
  function accept(data: Loaded) {
    const scene = parseScene(data.scene);
    setHistory({ past: [], present: scene, future: [] }); setSaved(JSON.stringify(scene));
    setRevision(data.revision); setPublishedAt(data.publishedAt); setCanRestore(data.canRestore);
    if (data.assets) setAssets(data.assets);
  }
  useEffect(() => { callbacks.current = { commit, erase, doc }; });
  useEffect(() => {
    const abort = new AbortController();
    let cancelled = false;
    const timeout = setTimeout(() => abort.abort(), 20000);
    async function load() {
      try {
        const [mapResponse, sceneResponse] = await Promise.all([fetch("/maps/markaz-area.json", { signal: abort.signal }), fetch("/api/admin/denah-lokasi/scene", { signal: abort.signal })]);
        const data = await sceneResponse.json();
        if (!sceneResponse.ok) throw new Error(data.error ?? "Editor belum dapat dimuat.");
        if (!mapResponse.ok) throw new Error("Peta kawasan belum dapat dimuat.");
        const map: ExploreArea = await mapResponse.json();
        if (abort.signal.aborted) return;
        accept(data); setArea(map); setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error && e.name !== "AbortError" ? e.message : "Permintaan terlalu lama. Coba muat ulang."); setLoading(false);
      } finally { clearTimeout(timeout); }
    }
    void load();
    return () => { cancelled = true; clearTimeout(timeout); abort.abort(); };
  }, [attempt]);

  useEffect(() => {
    if (!area || !host.current) return;
    let scene: ReturnType<typeof createEditorScene> | null = null;
    try {
      scene = createEditorScene(host.current, area, {
        select: setSelection,
        transform: (id, patch) => { const { doc, commit } = callbacks.current; commit({ ...doc, objects: doc.objects.map(o => o.id === id ? { ...o, ...patch } : o) }); },
        remove: target => callbacks.current.erase(target),
        handles: placeHandles,
        reading: (text, warning) => setReading(text ? { text, warning: Boolean(warning) } : null),
        spawn: point => { const { doc, commit } = callbacks.current; commit({ ...doc, spawn: { ...point, heading: 0 } }); setSpawnPicking(false); },
        error: setError,
      });
      controller.current = scene;
    } catch { setTimeout(() => setError("WebGL belum dapat digunakan. Muat ulang atau gunakan browser yang mendukung 3D."), 0); }
    return () => { scene?.dispose(); controller.current = null; };
  }, [area]);
  useEffect(() => { controller.current?.sync(doc, assets, locations); }, [doc, assets, area, locations]);
  useEffect(() => { controller.current?.select(selection); }, [selection, doc]);
  useEffect(() => { controller.current?.deleting(deleting); }, [deleting, area]);
  useEffect(() => { controller.current?.topView(topView); }, [topView, area]);
  useEffect(() => { controller.current?.spawnPicking(spawnPicking); }, [spawnPicking, area]);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        const container = preview ? dialog.current?.querySelector("[data-preview-panel]") : dialog.current;
        const controls = Array.from(container?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not([hidden]),select,canvas,[href]") ?? []).filter(el => el.offsetParent !== null && !el.closest("[inert]"));
        const first = controls[0], last = controls[controls.length - 1];
        if (!container?.contains(document.activeElement) || (e.shiftKey && document.activeElement === first)) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
      if (e.key === "Escape" && !busy) { e.preventDefault(); if (preview) setPreview(null); else if (swapping || deleting || spawnPicking) { setSwapping(false); setDeleting(false); setSpawnPicking(false); } else if (selection) setSelection(null); else if (!dirty || window.confirm("Keluar dan buang perubahan yang belum disimpan?")) onClose(); return; }
      if (busy || preview || (e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyD" && object) { e.preventDefault(); duplicate(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selection) { e.preventDefault(); erase(selection); return; }
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (arrow) {
        e.preventDefault();
        if (object) { const step = e.shiftKey ? 2 : 0.5, d = controller.current?.screenDirection(arrow[0] * step, arrow[1] * step); if (d) moveBy(d); }
        else controller.current?.pan(arrow[0] * 4, arrow[1] * 4);
      } else if (object && e.code === "KeyQ") turn(15);
      else if (object && e.code === "KeyE") turn(-15);
      else if (object && (e.key === "+" || e.key === "=")) resize(1.05);
      else if (object && e.key === "-") resize(1 / 1.05);
    };
    window.addEventListener("beforeunload", unload); window.addEventListener("keydown", keys);
    return () => { window.removeEventListener("beforeunload", unload); window.removeEventListener("keydown", keys); };
  });

  function close() { if (!dirty || window.confirm("Ada perubahan yang belum disimpan. Keluar dan buang perubahan tersebut?")) onClose(); }
  function reload() {
    if (dirty && !window.confirm("Muat draf dari server dan buang perubahan yang belum disimpan?")) return;
    setLoading(true); setArea(null); setError(""); setSelection(null); setAttempt(a => a + 1);
  }
  async function sizeOf(asset: SceneAsset) {
    if (asset.size) return asset.size;
    if (asset.id === "builtin-hall") return [18, 7, 14] as [number, number, number];
    if (asset.id.startsWith("builtin-house-")) return [9, 4.4, 8] as [number, number, number];
    return await controller.current?.measure(asset) ?? [12, 8, 10] as [number, number, number];
  }
  /** Rumah bawaan hanya ilustrasi, jadi ukurannya mengikuti tapak. Model lain memakai meter sungguhan. */
  const metric = (asset: SceneAsset, size: [number, number, number]) => isSimple(asset) ? null : trueSize(size);
  /** Pasang aset: mengganti yang sedang dipilih, di titik yang dituju, atau di tengah pandangan. */
  async function add(kind: SceneKind, asset?: SceneAsset, at?: PointXZ) {
    if (!area) return;
    const swap = !at && swapping && object ? object : null;
    if (!swap && doc.objects.length >= MAX_SCENE_OBJECTS) { setError("Maksimal 150 objek tambahan dalam kawasan."); return; }
    let natural: [number, number, number] | null = null;
    if (asset) try { natural = await sizeOf(asset); } catch { setError(`Model ${asset.name} belum berhasil dimuat. Coba lagi.`); return; }
    setSwapping(false); setDeleting(false); setError("");
    if (swap) {
      // Model berukuran asli tetap seukuran aslinya; yang lain mengikuti tapak lama.
      const size = natural ? metric(asset!, natural) ?? fitSize(natural, Math.max(swap.width, swap.depth), Math.max(swap.width, swap.depth)) : {};
      const named = swap.name === assets.find(a => a.id === swap.assetId)?.name || PRESETS.some(p => p.name === swap.name);
      commit({ ...doc, objects: doc.objects.map(o => o.id === swap.id ? { ...o, kind, assetId: asset?.id ?? null, ...size, ...(named ? { name: asset?.name ?? PRESETS.find(p => p.kind === kind)!.name } : {}) } : o) });
      return;
    }
    const next = newSceneObject(kind, { x: 0, z: 0 }, asset?.id ?? null);
    if (asset && natural) Object.assign(next, { name: asset.name }, metric(asset, natural) ?? fitSize(natural, 14, 14));
    const house = !at && building ? tidyHouses(area).byId.get(building.id) ?? housePlacement(building) : null;
    if (house && building) {
      Object.assign(next, { x: house.x, z: house.z, rotation: wrapDegrees(house.rotation * 180 / Math.PI), replacesBuildingId: building.id });
      if (asset && natural) Object.assign(next, metric(asset, natural) ?? fitSize(natural, Math.min(80, Math.max(8, house.width)), Math.min(80, Math.max(7, house.depth))));
      else Object.assign(next, { width: Math.min(80, house.width), depth: Math.min(80, house.depth), height: Math.min(40, building.height + 1.2) });
    } else Object.assign(next, at ?? freeSpot(doc, next, controller.current?.center() ?? { x: 0, z: 0 }));
    commit({ ...doc, objects: [...doc.objects, next] }); setSelection({ type: "object", id: next.id });
  }
  function patch(values: Partial<SceneObject>) { if (object) commit({ ...doc, objects: doc.objects.map(o => o.id === object.id ? { ...o, ...values } : o) }); }
  function turn(degrees: number) { if (object) patch({ rotation: wrapDegrees(Math.round(object.rotation + degrees)) }); }
  function resize(factor: number) { if (object) patch(scaleObject(object, factor)); }
  function moveBy(d: PointXZ) {
    if (!object) return;
    const x = object.x + d.x, z = object.z + d.z;
    if (Math.hypot(x, z) < EXPLORE_RADIUS) patch({ x, z });
  }
  function faceNearestRoad() {
    if (!object || !area) return;
    patch({ rotation: wrapDegrees(Math.round(angleToRoad(object, area) * 180 / Math.PI)) });
  }
  function erase(target: NonNullable<EditorSelection>) {
    const placed = target.type === "object" ? doc.objects.find(o => o.id === target.id) : null;
    const place = controller.current?.nameAt(target);
    commit(removeFromScene(doc, target)); setSelection(null); setSwapping(false);
    setMessage({ text: `${placed?.name ?? "Bangunan"} dihapus dari denah.${place ? ` Penanda ${place} pindah ke bangunan terdekat.` : ""}`, undo: true });
  }
  function restoreOriginal() {
    if (!object) return;
    commit({ ...doc, objects: doc.objects.filter(o => o.id !== object.id) }); setSelection(null);
  }
  function duplicate() {
    if (!object || doc.objects.length >= MAX_SCENE_OBJECTS) return;
    const copy = { ...object, id: crypto.randomUUID(), name: `${object.name.slice(0, 70)} salinan`, ...freeSpot(doc, object, object), replacesBuildingId: null };
    commit({ ...doc, objects: [...doc.objects, copy] }); setSelection({ type: "object", id: copy.id });
  }
  /** Dipanggil tiap kanvas digambar ulang, jadi langsung ke elemen tanpa render React. */
  function placeHandles(layout: HandleLayout | null) {
    const put = (el: HTMLElement | null, p: { x: number; y: number } | null, lift = 0) => {
      if (!el) return;
      el.style.visibility = p ? "visible" : "hidden";
      if (p) el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - lift)}px) translate(-50%, ${lift ? "-100%" : "-50%"})`;
    };
    const view = host.current, width = bar.current?.offsetWidth ?? 0;
    const at = layout && view ? { x: Math.max(width / 2 + 8, Math.min(view.clientWidth - width / 2 - 8, layout.bar.x)), y: Math.max(66, Math.min(view.clientHeight - 20, layout.bar.y)) } : null;
    put(bar.current, at, 14); put(rotateKnob.current, layout?.rotate ?? null); put(scaleKnob.current, layout?.scale ?? null);
  }
  function grab(kind: HandleKind) {
    return (e: ReactPointerEvent) => { if (e.pointerType === "mouse" && e.button !== 0) return; e.preventDefault(); controller.current?.startHandle(kind, e.nativeEvent); };
  }
  function goTo(place: ExploreLocation) {
    setDeleting(false); setSwapping(false);
    controller.current?.focus(toLocal(place.latitude, place.longitude));
    const found = controller.current?.placeAt(place.id) ?? null;
    setSelection(found); setTab("bangunan");
    setMessage({ text: found?.type === "object" ? `${place.nama} sudah memakai bangunan pilihan Anda.` : found ? `${place.nama} ditandai. Pilih bangunan di koleksi untuk memasangnya di sini.` : `${place.nama} belum punya bangunan di dekat titiknya. Seret bangunan dari koleksi ke sini.` });
  }
  async function save(action: "save" | "publish" | "restore") {
    if (action === "restore" && !window.confirm("Kembalikan kawasan dan draf ke versi terbit sebelumnya?")) return;
    setBusy(true); setError(""); setMessage(null);
    try {
      const response = await fetch("/api/admin/denah-lokasi/scene", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, revision, scene: doc }), signal: AbortSignal.timeout(20000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Perubahan belum berhasil disimpan.");
      accept(data); setMessage({ text: action === "save" ? "Draf tersimpan. Tampilan santri belum berubah." : action === "publish" ? "Kawasan diterbitkan. Santri akan melihatnya saat membuka Jelajah 3D." : "Versi sebelumnya dipulihkan." });
    } catch (e) { setError(e instanceof Error && !["TimeoutError", "AbortError"].includes(e.name) ? e.message : "Server belum mengonfirmasi penyimpanan. Muat ulang untuk memeriksa status sebelum mencoba lagi."); }
    finally { setBusy(false); }
  }
  async function upload(file: File) {
    setBusy(true); setError(""); setMessage(null); setProgress("Membaca model");
    try {
      const { prepareUpload } = await import("./denah-model-tools");
      const { form, before, after } = await prepareUpload(file, setProgress);
      setProgress("Mengunggah");
      const response = await fetch("/api/admin/denah-lokasi/assets", { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unggahan belum berhasil.");
      setAssets(a => [data.asset, ...a]); setTab("bangunan");
      setMessage({ text: `${data.asset.name} masuk koleksi, dari ${megabytes(before)} menjadi ${megabytes(after)}.` });
    } catch (e) { setError(e instanceof Error && !["TimeoutError", "AbortError"].includes(e.name) ? e.message : "Unggahan belum berhasil. Periksa koneksi, lalu coba lagi."); }
    finally { setBusy(false); setProgress(""); if (uploadInput.current) uploadInput.current.value = ""; }
  }
  function startPreview() {
    if (!area) return;
    if (!sceneSpawn(area, doc)) { setError("Titik awal terhalang. Pilih titik awal di tempat kosong terlebih dahulu."); return; }
    setPreview({ scene: doc, assets });
  }
  function numeric(field: "x" | "z" | "rotation" | "width" | "height" | "depth" | "floors", label: string, min: number, max: number) {
    if (!object) return null;
    return <label>{label}<input key={`${object.id}:${field}:${object[field]}`} type="number" defaultValue={Math.round(object[field] * 100) / 100} min={min} max={max} step={field === "floors" ? 1 : 0.1} onBlur={e => {
      const value = e.currentTarget.valueAsNumber;
      if (!Number.isFinite(value) || value < min || value > max || (field === "floors" && !Number.isInteger(value))) { e.currentTarget.value = String(object[field]); setError(`${label}: masukkan nilai ${min}–${max}.`); return; }
      if (keepRatio && object.kind === "model" && (field === "width" || field === "height" || field === "depth")) { patch(scaleObject(object, value / object[field])); return; }
      patch({ [field]: value, ...(field === "floors" ? { height: value * 3.2 + (object.roof === "gable" ? 1.2 : 0) } : {}) });
    }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>;
  }

  /** Peta ikut bergerak selama digeser; baru dicatat saat dilepas, jadi satu geseran satu langkah Urungkan. */
  function slider(key: string, label: string, value: number, min: number, max: number, step: number, change: (value: number) => Partial<SceneObject>) {
    return <input key={key} type="range" aria-label={label} defaultValue={value} min={min} max={max} step={step} onChange={e => controller.current?.preview(change(e.currentTarget.valueAsNumber))} onPointerUp={e => patch(change(e.currentTarget.valueAsNumber))} onKeyUp={e => { if (e.key.startsWith("Arrow") || ["Home", "End", "PageUp", "PageDown"].includes(e.key)) patch(change(e.currentTarget.valueAsNumber)); }} />;
  }
  function tool(label: string, run: () => void, icon: ReactNode, className?: string) {
    return <button type="button" className={className} onClick={run} aria-label={label} title={label}>{icon}</button>;
  }
  function card(asset: SceneAsset) {
    return <button type="button" className={styles.card} key={asset.id} disabled={loading || !area} draggable onDragStart={e => { e.dataTransfer.setData("text/plain", `denah-asset:${asset.id}`); e.dataTransfer.effectAllowed = "copy"; }} onClick={() => void add("model", asset)} aria-pressed={object?.assetId === asset.id}><AssetThumb asset={asset} /><span>{asset.name}</span></button>;
  }
  const ownAssets = assets.filter(a => !isSimple(a)), simpleAssets = BUILTIN_ASSETS.filter(isSimple);
  const realSizeOf = (a?: SceneAsset) => a?.size ? metric(a, a.size) : null;
  const objectAsset = object?.kind === "model" ? assets.find(a => a.id === object.assetId) : undefined, realSize = realSizeOf(objectAsset);

  return <div ref={dialog} className={styles.editor} role="dialog" aria-modal="true" aria-label="Editor kawasan 3D">
    <header className={styles.header}>
      <div><span className={styles.eyebrow}>DENAH LOKASI SAKAN</span><h1>Editor kawasan <span>3D</span></h1></div>
      <div className={styles.headerActions}>
        <span className={styles.draftState}>{loading ? "Memuat…" : dirty ? "Perubahan belum disimpan" : revision ? "Draf tersimpan" : "Kawasan awal"}</span>
        <button type="button" onClick={startPreview} disabled={loading || busy || !area}><Play size={16} /> Coba jelajah</button>
        <button type="button" onClick={() => save("save")} disabled={loading || busy || !area}><Save size={16} /> Simpan draf</button>
        <button type="button" className={styles.primary} onClick={() => save("publish")} disabled={loading || busy || !area}><Send size={16} /> Terbitkan</button>
        <button type="button" onClick={close} aria-label="Tutup editor" disabled={busy}><X size={20} /></button>
      </div>
    </header>
    <div className={styles.toolbar}>
      <div className={styles.toolGroup}>
        <button type="button" aria-pressed={!deleting && !spawnPicking} onClick={() => { setDeleting(false); setSpawnPicking(false); }} disabled={busy}><MousePointer2 size={16} /> Pilih & geser</button>
        <button type="button" className={styles.eraser} aria-pressed={deleting} onClick={() => { setDeleting(v => !v); setSpawnPicking(false); setSwapping(false); setSelection(null); }} disabled={busy} title="Klik bangunan satu per satu untuk menghapusnya"><Eraser size={16} /> Hapus bangunan</button>
        <span className={styles.separator} />
        <button type="button" aria-label="Urungkan" title="Urungkan (Ctrl+Z)" onClick={undo} disabled={!history.past.length || busy}><Undo2 size={17} /></button>
        <button type="button" aria-label="Ulangi" title="Ulangi (Ctrl+Shift+Z)" onClick={redo} disabled={!history.future.length || busy}><Redo2 size={17} /></button>
      </div>
      <div className={styles.toolGroup}>
        <select aria-label="Pergi ke lokasi" value="" onChange={e => { const p = locations.find(p => p.id === e.target.value); if (p) goTo(p); }}><option value="">Pergi ke sakan…</option>{locations.map(p => <option key={p.id} value={p.id}>{p.nama}</option>)}</select>
        <button type="button" aria-pressed={topView} onClick={() => setTopView(v => !v)} disabled={busy || !area}><SquareDashedMousePointer size={16} /> Lihat dari atas</button>
        <button type="button" aria-pressed={spawnPicking} onClick={() => { setSpawnPicking(v => !v); setDeleting(false); }} disabled={busy}><Flag size={16} /> Titik awal</button>
        <button type="button" onClick={reload} disabled={busy}><RotateCcw size={15} /> Muat ulang</button>
      </div>
    </div>
    {error && <div className={styles.error} role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Tutup pesan"><X size={16} /></button></div>}
    <div className={styles.body} inert={busy || Boolean(preview) || undefined}>
      <aside className={styles.library}>
        <div className={styles.tabs} role="tablist" aria-label="Koleksi">
          {([["bangunan", "Bangunan"], ["pelengkap", "Pelengkap"], ["terpasang", `Terpasang ${doc.objects.length}`]] as const).map(([value, label]) => <button type="button" role="tab" key={value} aria-selected={tab === value} onClick={() => setTab(value)}>{label}</button>)}
        </div>
        {tab !== "terpasang" && <p className={styles.guide} data-active={Boolean(building || swapping)}>{swapping && object ? `Pilih pengganti untuk ${object.name}.` : building ? "Pilih bangunan untuk dipasang di tempat yang ditandai." : "Klik untuk menaruh di tengah pandangan, atau seret ke peta."}</p>}
        {tab === "bangunan" && <>
          {ownAssets.length > 0 && <div className={styles.cards}>{ownAssets.map(card)}</div>}
          <button type="button" className={styles.wideButton} onClick={() => uploadInput.current?.click()} disabled={loading}><Upload size={15} /> Tambah model .glb</button>
          <p className={styles.hint}>Berkas sampai 120 MB dikecilkan otomatis di browser ini sebelum diunggah.</p>
          <input ref={uploadInput} type="file" accept=".glb,model/gltf-binary" hidden onChange={e => { const file = e.currentTarget.files?.[0]; if (file) void upload(file); }} />
          <h2 className={styles.sectionHeading}>Rumah & aula sederhana</h2>
          <div className={styles.cards}>{simpleAssets.map(card)}</div>
        </>}
        {tab === "pelengkap" && <div className={styles.presets}>{PRESETS.map(p => { const Icon = presetIcons[p.kind]; return <button type="button" key={p.kind} draggable onDragStart={e => { e.dataTransfer.setData("text/plain", `denah-preset:${p.kind}`); e.dataTransfer.effectAllowed = "copy"; }} onClick={() => void add(p.kind)} disabled={loading || !area}><span className={styles.assetIcon} data-kind={p.kind}><Icon size={23} /></span><span><strong>{p.name}</strong><small>{p.description}</small></span></button>; })}</div>}
        {tab === "terpasang" && <>
          {!doc.objects.length && <p className={styles.empty}>Belum ada yang dipasang. Pilih sakan di atas peta, lalu pilih bangunannya.</p>}
          {doc.objects.map(o => <button type="button" className={styles.objectRow} aria-pressed={object?.id === o.id} key={o.id} onClick={() => { setDeleting(false); setSelection({ type: "object", id: o.id }); controller.current?.focus(o); }}><Box size={15} /><span>{o.name}</span></button>)}
          {doc.hiddenBuildingIds.length > 0 && <button type="button" className={styles.wideButton} onClick={() => commit({ ...doc, hiddenBuildingIds: [] })}><Undo2 size={15} /> Munculkan lagi {doc.hiddenBuildingIds.length} bangunan yang dihapus</button>}
        </>}
      </aside>
      <div className={styles.viewport}
        onDragOver={e => { if (area && !busy) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
        onDrop={e => {
          const [type, id] = e.dataTransfer.getData("text/plain").split(":"), at = controller.current?.drop(e.nativeEvent);
          if (type !== "denah-asset" && type !== "denah-preset") return;
          e.preventDefault(); if (!at) { setError("Taruh di dalam batas kawasan Markaz."); return; }
          const asset = type === "denah-asset" ? assets.find(a => a.id === id) : undefined;
          if (asset) void add("model", asset, at); else if (type === "denah-preset") void add(id as SceneKind, undefined, at);
        }}>
        <div ref={host} className={styles.canvas} />
        {!loading && area && <div className={styles.handles} data-dragging={Boolean(reading)}>
          <div ref={bar} className={styles.bar} role="toolbar" aria-label="Atur pilihan">
            {object ? <>
              {tool("Putar ke kiri (Q)", () => turn(15), <RotateCcw size={18} />)}
              {tool("Putar ke kanan (E)", () => turn(-15), <RotateCw size={18} />)}
              <i />
              {tool("Perkecil (-)", () => resize(1 / 1.1), <Minus size={18} />)}
              {tool("Perbesar (+)", () => resize(1.1), <Plus size={18} />)}
              <i />
              {tool("Ganti bangunan", () => { setSwapping(true); setTab(object.kind === "model" || object.kind === "building" ? "bangunan" : "pelengkap"); }, <Replace size={18} />)}
              {tool("Salin (Ctrl+D)", duplicate, <Copy size={18} />)}
              {tool("Hapus (Delete)", () => erase({ type: "object", id: object.id }), <Trash2 size={18} />, styles.danger)}
            </> : building ? <>
              <span>Pilih penggantinya di koleksi, atau</span>
              <button type="button" className={styles.danger} onClick={() => erase({ type: "building", id: building.id })}><Trash2 size={17} /> Hapus</button>
            </> : null}
          </div>
          <button ref={rotateKnob} type="button" className={styles.knob} data-knob="rotate" onPointerDown={grab("rotate")} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); turn(15); } }} aria-label="Putar: seret melingkar" title="Seret melingkar untuk memutar"><RotateCw size={17} /></button>
          <button ref={scaleKnob} type="button" className={styles.knob} data-knob="scale" onPointerDown={grab("scale")} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); resize(1.1); } }} aria-label="Ukuran: seret keluar atau ke dalam" title="Seret keluar untuk memperbesar"><Maximize2 size={16} /></button>
        </div>}
        {reading && <div className={styles.reading} data-warning={reading.warning} role="status">{reading.text}</div>}
        {message && !reading && <div className={styles.toast} role="status"><span>{message.text}</span>{message.undo && <button type="button" onClick={undo}><Undo2 size={15} /> Urungkan</button>}<button type="button" onClick={() => setMessage(null)} aria-label="Tutup pesan"><X size={15} /></button></div>}
        {loading && <div className={styles.loading} role="status">Menyiapkan editor kawasan…</div>}
        {progress && <div className={styles.loading} role="status"><strong>{progress}…</strong><span>Model besar bisa butuh beberapa detik.</span></div>}
        {!loading && !area && <div className={styles.loading}><p>Editor belum dapat dimuat.</p><button type="button" onClick={reload}>Coba lagi</button></div>}
        <div className={styles.canvasHint}>{spawnPicking ? "Klik tempat kosong untuk menentukan titik awal karakter." : deleting ? "Klik bangunan yang ingin dihapus. Tekan Esc bila selesai." : object ? "Seret bangunannya untuk menggeser. Seret peta untuk memutar pandangan." : topView ? "Klik bangunan untuk memilih. Seret peta untuk bergeser, gulir untuk zoom." : "Klik bangunan untuk memilih. Seret peta untuk memutar pandangan, klik kanan untuk bergeser, gulir untuk zoom."}</div>
        <div className={styles.zoom}><button type="button" onClick={() => controller.current?.zoom(0.75)} aria-label="Perbesar peta"><Plus size={17} /></button><button type="button" onClick={() => controller.current?.zoom(1.33)} aria-label="Perkecil peta"><Minus size={17} /></button></div>
        <a className={styles.attribution} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </div>
      <aside className={styles.properties}>
        {object ? <>
          <h2>{object.name}</h2>
          {objectAsset && <div className={styles.current}><AssetThumb key={objectAsset.id} asset={objectAsset} /><button type="button" onClick={() => { setSwapping(true); setTab("bangunan"); }}><Replace size={15} /> Ganti bangunan</button></div>}
          <div className={styles.control}>
            <div><strong>Ukuran</strong><span>{metres(object.width)} × {metres(object.depth)} m · tinggi {metres(object.height)} m</span></div>
            <div className={styles.slide}>
              <button type="button" onClick={() => resize(1 / 1.1)} aria-label="Perkecil"><Minus size={16} /></button>
              {slider(`ukuran:${object.id}:${object.width}`, "Ukuran", Math.log(Math.max(0.5, object.width)), Math.log(0.5), Math.log(80), 0.01, v => scaleObject(object, Math.exp(v) / object.width))}
              <button type="button" onClick={() => resize(1.1)} aria-label="Perbesar"><Plus size={16} /></button>
            </div>
            {realSize && Math.abs(realSize.width - object.width) + Math.abs(realSize.depth - object.depth) + Math.abs(realSize.height - object.height) > 0.1 && <button type="button" className={styles.wideButton} onClick={() => patch(realSize)}><Undo2 size={15} /> Kembali ke ukuran asli</button>}
          </div>
          <div className={styles.control}>
            <div><strong>Arah</strong><span>{Math.round(object.rotation)}°</span></div>
            <div className={styles.slide}>
              <button type="button" onClick={() => turn(15)} aria-label="Putar ke kiri"><RotateCcw size={16} /></button>
              {slider(`arah:${object.id}:${object.rotation}`, "Arah", object.rotation, -180, 180, 5, v => ({ rotation: v }))}
              <button type="button" onClick={() => turn(-15)} aria-label="Putar ke kanan"><RotateCw size={16} /></button>
            </div>
            <button type="button" className={styles.wideButton} onClick={faceNearestRoad}><Signpost size={15} /> Hadapkan ke jalan</button>
          </div>
          <label>Nama<input key={`${object.id}:${object.name}`} defaultValue={object.name} maxLength={80} onBlur={e => { if (e.currentTarget.value.trim()) patch({ name: e.currentTarget.value.trim() }); else e.currentTarget.value = object.name; }} /></label>
          {object.kind === "building" && <div className={styles.fields}>{numeric("floors", "Jumlah lantai", 1, 8)}<label>Atap<select value={object.roof} onChange={e => patch({ roof: e.target.value as "flat" | "gable" })}><option value="gable">Pelana</option><option value="flat">Datar</option></select></label></div>}
          {object.kind !== "model" && <label className={styles.color}>Warna utama<input type="color" value={object.color} onChange={e => patch({ color: e.target.value })} /></label>}
          <label className={styles.check}><input type="checkbox" checked={object.solid} onChange={e => patch({ solid: e.target.checked })} /> Karakter tidak bisa menembus</label>
          <details className={styles.details}>
            <summary>Atur dengan angka</summary>
            <div className={styles.fields}>{numeric("width", "Lebar (m)", 0.1, 80)}{numeric("depth", "Panjang (m)", 0.1, 80)}{numeric("height", "Tinggi (m)", 0.1, 40)}{numeric("rotation", "Arah (derajat)", -360, 360)}{numeric("x", "Timur / barat (m)", -300, 300)}{numeric("z", "Selatan / utara (m)", -300, 300)}</div>
            {object.kind === "model" && <label className={styles.check}><input type="checkbox" checked={keepRatio} onChange={e => setKeepRatio(e.target.checked)} /> Jaga proporsi bangunan</label>}
          </details>
          <div className={styles.row}><button type="button" onClick={duplicate}><Copy size={15} /> Salin</button><button type="button" className={styles.danger} onClick={() => erase({ type: "object", id: object.id })}><Trash2 size={15} /> Hapus</button></div>
          {object.replacesBuildingId && <button type="button" className={styles.wideButton} onClick={restoreOriginal}><Undo2 size={15} /> Kembalikan bangunan semula</button>}
        </> : building ? <>
          <h2>Bangunan dari peta</h2>
          <p>Pilih bangunan di koleksi sebelah kiri untuk menggantinya. Letak dan arahnya mengikuti bangunan ini.</p>
          <button type="button" className={`${styles.wideButton} ${styles.danger}`} onClick={() => erase({ type: "building", id: building.id })}><Trash2 size={15} /> Hapus bangunan ini</button>
        </> : <>
          <h2>Cara memasang bangunan</h2>
          <ol className={styles.steps}><li>Pilih sakan di menu <b>Pergi ke sakan</b>, atau klik bangunan di peta.</li><li>Pilih bangunan di koleksi sebelah kiri.</li><li>Seret untuk menggeser, lalu atur arah dan ukurannya.</li></ol>
        </>}
        <div className={styles.publishInfo}><h3>Titik awal karakter</h3><p>{doc.spawn ? `${doc.spawn.x.toFixed(1)}, ${doc.spawn.z.toFixed(1)} meter dari Maktab` : "Otomatis di jalan dekat Maktab"}</p>{doc.spawn && <button type="button" onClick={() => commit({ ...doc, spawn: null })}>Gunakan titik otomatis</button>}</div>
        <div className={styles.publishInfo}><h3>Versi santri</h3><p>{publishedAt ? `Terakhir terbit ${new Date(publishedAt).toLocaleString("id-ID")}` : "Masih memakai kawasan awal."}</p><p>Draf baru terlihat oleh santri setelah diterbitkan.</p>{canRestore && <button type="button" onClick={() => save("restore")}>Pulihkan versi terbit sebelumnya</button>}</div>
      </aside>
    </div>
    <footer className={styles.footer}><span><MapPin size={13} /> Markaz Arabiyah · radius 300 m</span><span>{busy ? "Memproses…" : dirty ? "Ada perubahan lokal" : `Revisi ${revision}`}</span></footer>
    {preview && <div className={styles.preview} data-preview-panel><Explorer destinations={locations} paused={false} onSelect={() => {}} onShowList={() => {}} onExit={() => setPreview(null)} preview={preview} /><button type="button" className={styles.backEditor} onClick={() => setPreview(null)}><X size={17} /> Kembali ke editor</button></div>}
  </div>;
}
