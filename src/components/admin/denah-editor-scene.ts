import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EXPLORE_RADIUS, type ExploreArea, type PointXZ } from "@/lib/markaz-explore";
import { objectRect, scaleObject, wrapDegrees, type SceneAsset, type SceneDocument, type SceneObject } from "@/lib/denah-scene";
import { roadClearance, toWorld, type Rect } from "@/lib/denah-layout";
import { planLandmarks, type Landmark, type LandmarkSource } from "@/lib/denah-landmarks";
import { createSurfaces } from "@/components/santri/denah-build-kit";
import { createHouseLayer } from "@/components/santri/denah-house-layer";
import { createLandmarkLayer } from "@/components/santri/denah-landmark-layer";
import { applyObjectTransform, createObjectLayer, disposeObject } from "@/components/santri/denah-objects";

export type EditorSelection = { type: "object"; id: string } | { type: "building"; id: number } | null;
export type HandleKind = "rotate" | "scale";
interface ScreenPoint { x: number; y: number }
/** Posisi tombol di layar untuk pilihan saat ini, dalam piksel kanvas. */
export interface HandleLayout { bar: ScreenPoint; rotate: ScreenPoint | null; scale: ScreenPoint | null }
export interface EditorSceneCallbacks {
  select: (selection: EditorSelection) => void;
  transform: (id: string, patch: Partial<SceneObject>) => void;
  /** Mode hapus: bangunan atau objek yang diklik. */
  remove: (selection: NonNullable<EditorSelection>) => void;
  spawn: (point: PointXZ) => void;
  /** Dipanggil tiap gambar ulang; jangan memicu render React dari sini. */
  handles: (layout: HandleLayout | null) => void;
  /** Keterangan selama objek digeser, diputar, atau diubah ukurannya. */
  reading: (text: string | null, warning?: boolean) => void;
  error: (message: string) => void;
}

const metres = (v: number) => `${v.toLocaleString("id-ID", { maximumFractionDigits: 1 })} m`;
/** Satu gerakan seret yang sedang berlangsung, dihitung dari keadaan awalnya. */
interface Outline { lines: THREE.LineSegments; material: THREE.LineBasicMaterial; update: () => void }
interface Drag { kind: "move" | HandleKind; id: number; start: SceneObject; height: number; offset: number; grabX: number; grabZ: number }
const ACCENT = 0x08766a, WARNING = 0xd9822b, DANGER = 0xcc3d2a;

export function createEditorScene(host: HTMLDivElement, area: ExploreArea, callbacks: EditorSceneCallbacks) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe8eee6);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.2, 1500); camera.position.set(60, 85, 90);
  const canvas = renderer.domElement; canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
  canvas.tabIndex = 0; canvas.setAttribute("aria-label", "Kanvas editor kawasan. Klik bangunan untuk memilih, lalu seret untuk menggesernya. Tombol panah menggeser pilihan, Q dan E memutar, Delete menghapus."); host.appendChild(canvas);
  const orbit = new OrbitControls(camera, canvas); orbit.target.set(0, 0, 0); orbit.minDistance = 5; orbit.maxDistance = 700; orbit.maxPolarAngle = Math.PI / 2 - 0.06;
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();

  let selection: EditorSelection = null, document: SceneDocument | null = null, plan: Landmark[] = [], plots = new Map<number, Rect>(), pickingSpawn = false, deleting = false;
  let disposed = false, frame = 0, down: { x: number; y: number } | null = null, manipulated = false;
  let box: Outline | null = null, danger: Outline | null = null, hover = 0;
  let drag: Drag | null = null;
  const custom = createObjectLayer(render, name => callbacks.error(`Model ${name} belum berhasil dimuat. Coba muat ulang atau pilih aset lain.`));
  const surfaces = createSurfaces(), houses = createHouseLayer(surfaces, render), landmarks = createLandmarkLayer(surfaces, render);
  scene.add(houses.group, landmarks.group, landmarks.signs);
  const spawnMarker = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.2, 4), new THREE.MeshBasicMaterial({ color: 0xca9031 }));
  scene.add(custom.group, spawnMarker); spawnMarker.visible = false;
  function render() {
    if (disposed || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; if (disposed) return; box?.update(); showFront(); renderer.render(scene, camera); layoutHandles(); });
  }
  function rootOf(value: EditorSelection) {
    return value?.type === "object" ? custom.get(value.id) : value?.type === "building" ? landmarks.get(value.id) ?? houses.get(value.id) : null;
  }
  const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  function outline(previous: Outline | null, value: EditorSelection, color: number): Outline | null {
    if (previous) { scene.remove(previous.lines); previous.material.dispose(); }
    const root = rootOf(value); if (!root) return null;
    const material = new THREE.LineBasicMaterial({ color }), lines = new THREE.LineSegments(boxEdges, material);
    // Kotak selalu sejajar dengan bangunannya, termasuk rumah peta yang miring.
    const plot = value?.type === "building" ? plots.get(value.id) : undefined, height = new THREE.Box3().setFromObject(root).max.y;
    const update = () => {
      if (plot) { lines.position.set(plot.x, 0, plot.z); lines.rotation.y = plot.rotation; lines.scale.set(plot.width, height, plot.depth); }
      else { lines.position.copy(root.position); lines.rotation.copy(root.rotation); lines.scale.copy(root.scale); }
    };
    update(); scene.add(lines); return { lines, material, update };
  }
  function setSelection(value: EditorSelection) {
    selection = value; box = outline(box, value, ACCENT); showFront(); render();
  }
  const selected = () => selection?.type === "object" ? document?.objects.find(o => o.id === (selection as { id: string }).id) ?? null : null;

  /** Panah di tanah menunjukkan sisi depan. */
  const front = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.85, depthTest: false }));
  front.geometry.rotateX(Math.PI / 2); front.renderOrder = 2; front.visible = false; scene.add(front);
  const reach = () => Math.max(2, camera.position.distanceTo(orbit.target) * 0.06);
  function pose(): SceneObject | null {
    const object = selected(), root = object && custom.get(object.id);
    return root ? { ...object, x: root.position.x, z: root.position.z, rotation: THREE.MathUtils.radToDeg(root.rotation.y), width: root.scale.x, height: root.scale.y, depth: root.scale.z } : null;
  }
  function showFront() {
    const o = pose(); front.visible = Boolean(o); if (!o) return;
    const size = reach() * 0.5, at = toWorld(objectRect(o), 0, o.depth / 2 + size * 0.3);
    front.position.set(at.x, 0.08, at.z); front.rotation.y = o.rotation * Math.PI / 180; front.scale.set(size, 1, size);
  }
  const projected = new THREE.Vector3();
  function toScreen(x: number, y: number, z: number): ScreenPoint | null {
    projected.set(x, y, z).project(camera);
    if (projected.z > 1) return null;
    return { x: (projected.x + 1) / 2 * canvas.clientWidth, y: (1 - projected.y) / 2 * canvas.clientHeight };
  }
  const bounds = new THREE.Box3();
  function layoutHandles() {
    const root = rootOf(selection);
    if (!root || pickingSpawn || deleting) { callbacks.handles(null); return; }
    bounds.setFromObject(root); const centre = bounds.getCenter(projected.clone());
    const bar = toScreen(centre.x, bounds.max.y, centre.z), o = pose();
    if (!bar) { callbacks.handles(null); return; }
    if (!o) { callbacks.handles({ bar, rotate: null, scale: null }); return; }
    const rect = objectRect(o), gap = reach();
    // Pegangan ukuran selalu di sudut yang paling dekat dengan pengguna.
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => { const p = toWorld(rect, x * o.width / 2, z * o.depth / 2); return toScreen(p.x, 0, p.z); });
    const scale = corners.reduce((best, p) => p && (!best || p.y > best.y) ? p : best, null);
    // Pegangan putar di tengah sisi terdekat, di luar gedung dan tidak menimpa pegangan ukuran.
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, z]) => { const p = toWorld(rect, x * (o.width / 2 + gap), z * (o.depth / 2 + gap)); return toScreen(p.x, 0, p.z); });
    const rotate = sides.reduce((best, p) => p && (!scale || Math.hypot(p.x - scale.x, p.y - scale.y) > 46) && (!best || p.y > best.y) ? p : best, null);
    callbacks.handles({ bar, rotate, scale });
  }
  function resize() { const rect = host.getBoundingClientRect(); if (!rect.width || !rect.height) return; renderer.setSize(rect.width, rect.height, false); camera.aspect = rect.width / rect.height; camera.updateProjectionMatrix(); render(); }
  const observer = new ResizeObserver(resize);
  function aim(e: { clientX: number; clientY: number }) {
    const rect = canvas.getBoundingClientRect(); pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundPoint(e: { clientX: number; clientY: number }, height = 0) {
    aim(e); plane.constant = -height; return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }
  function pick(e: { clientX: number; clientY: number }): { value: EditorSelection; point: THREE.Vector3 | null } {
    aim(e);
    const hit = raycaster.intersectObjects([houses.group, landmarks.group, custom.group], true)[0];
    if (!hit) return { value: null, point: null };
    const buildingId = houses.pick(hit);
    if (buildingId) return { value: { type: "building", id: buildingId }, point: hit.point };
    for (let object: THREE.Object3D | null = hit.object; object; object = object.parent) {
      if (object.userData.objectId) return { value: { type: "object", id: object.userData.objectId }, point: hit.point };
      if (object.userData.buildingId) return { value: { type: "building", id: object.userData.buildingId }, point: hit.point };
    }
    return { value: null, point: null };
  }

  function begin(next: Drag) {
    drag = next; manipulated = false; orbit.enabled = false; down = null;
    window.addEventListener("pointermove", dragMove); window.addEventListener("pointerup", dragEnd); window.addEventListener("pointercancel", dragCancel);
  }
  function startHandle(kind: HandleKind, e: PointerEvent) {
    const o = pose(), point = groundPoint(e);
    if (!o || !point || drag) return;
    const dx = point.x - o.x, dz = point.z - o.z;
    begin({ kind, id: e.pointerId, start: o, height: 0, offset: kind === "rotate" ? o.rotation - THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) : Math.max(0.5, Math.hypot(dx, dz)), grabX: 0, grabZ: 0 });
  }
  function dragMove(e: PointerEvent) {
    const root = drag && custom.get(drag.start.id);
    if (!drag || !root || e.pointerId !== drag.id) return;
    const point = groundPoint(e, drag.height), o = drag.start; if (!point) return;
    manipulated = true;
    if (drag.kind === "move") {
      let x = Math.round((point.x - drag.grabX) * 10) / 10, z = Math.round((point.z - drag.grabZ) * 10) / 10;
      const length = Math.hypot(x, z), limit = EXPLORE_RADIUS - 0.5;
      if (length > limit) { x *= limit / length; z *= limit / length; }
      root.position.set(x, 0, z);
    } else if (drag.kind === "rotate") {
      const raw = THREE.MathUtils.radToDeg(Math.atan2(point.x - o.x, point.z - o.z)) + drag.offset;
      // Menempel di kelipatan 15°, tetap bebas di antaranya.
      const snapped = Math.round(raw / 15) * 15, angle = Math.abs(raw - snapped) < 3 && !e.shiftKey ? snapped : Math.round(raw);
      root.rotation.y = THREE.MathUtils.degToRad(wrapDegrees(angle));
    } else {
      const next = scaleObject(o, Math.hypot(point.x - o.x, point.z - o.z) / drag.offset);
      root.scale.set(next.width, next.height, next.depth);
    }
    root.updateMatrixWorld(true); report(); render();
  }
  function report() {
    const o = pose(); if (!o || !drag) return;
    const onRoad = roadClearance(area, objectRect(o)) < 0;
    box?.material.color.setHex(onRoad ? WARNING : ACCENT);
    const text = drag.kind === "rotate" ? `Putar ${Math.round(wrapDegrees(o.rotation))}°` : drag.kind === "scale" ? `${metres(o.width)} × ${metres(o.depth)} · tinggi ${metres(o.height)}` : "Lepas untuk menaruh di sini";
    callbacks.reading(onRoad ? `${text} · menutupi jalan` : text, onRoad);
  }
  function dragEnd(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const o = pose(), { start } = drag; stopDrag();
    if (o && manipulated) callbacks.transform(start.id, { x: o.x, z: o.z, rotation: wrapDegrees(o.rotation), width: o.width, height: o.height, depth: o.depth });
  }
  function dragCancel(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const root = custom.get(drag.start.id); if (root) applyObjectTransform(root, drag.start);
    stopDrag(); render();
  }
  function stopDrag() {
    drag = null; orbit.enabled = true; callbacks.reading(null);
    box?.material.color.setHex(ACCENT);
    window.removeEventListener("pointermove", dragMove); window.removeEventListener("pointerup", dragEnd); window.removeEventListener("pointercancel", dragCancel);
  }

  function pointerDown(e: PointerEvent) {
    canvas.focus({ preventScroll: true });
    if (drag || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    down = { x: e.clientX, y: e.clientY };
    if (pickingSpawn || deleting || selection?.type !== "object") return;
    // Objek yang sudah dipilih langsung ikut jari atau kursor; bagian peta lain tetap memutar pandangan.
    const { value, point } = pick(e), o = pose();
    if (value?.type !== "object" || value.id !== selection.id || !point || !o) return;
    begin({ kind: "move", id: e.pointerId, start: o, height: point.y, offset: 0, grabX: point.x - o.x, grabZ: point.z - o.z });
  }
  function pointerMove(e: PointerEvent) {
    if (drag || e.buttons || e.pointerType !== "mouse") return;
    cancelAnimationFrame(hover);
    hover = requestAnimationFrame(() => {
      if (disposed || pickingSpawn) return;
      const { value } = pick(e);
      if (deleting) { danger = outline(danger, value, DANGER); render(); }
      canvas.style.cursor = !value ? "grab" : !deleting && value.type === "object" && selection?.type === "object" && value.id === selection.id ? "move" : "pointer";
    });
  }
  function pointerUp(e: PointerEvent) {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }
    down = null;
    if (pickingSpawn) {
      const point = groundPoint(e);
      if (point && Math.hypot(point.x, point.z) < EXPLORE_RADIUS) callbacks.spawn({ x: Math.round(point.x * 10) / 10, z: Math.round(point.z * 10) / 10 });
      else callbacks.error("Pilih titik di dalam batas kawasan Markaz.");
      return;
    }
    const { value } = pick(e);
    if (deleting) { if (value) { danger = outline(danger, null, DANGER); callbacks.remove(value); } return; }
    callbacks.select(value); setSelection(value);
  }
  function contextLost(event: Event) { event.preventDefault(); callbacks.error("Kanvas 3D terhenti. Simpan draf bila perlu, lalu muat ulang editor."); }
  /** Arah layar (kanan, atas) menjadi arah peta terdekat menurut kamera. */
  function screenDirection(right: number, up: number): PointXZ {
    const quarter = Math.round(orbit.getAzimuthalAngle() / (Math.PI / 2)) * Math.PI / 2, c = Math.round(Math.cos(quarter)), sn = Math.round(Math.sin(quarter));
    return { x: right * c - up * sn, z: -right * sn - up * c };
  }
  function moveCamera(x: number, z: number) { camera.position.x += x; camera.position.z += z; orbit.target.x += x; orbit.target.z += z; orbit.update(); render(); }
  scene.add(new THREE.HemisphereLight(0xffffff, 0x829573, 2.7));
  const sun = new THREE.DirectionalLight(0xfff0db, 2); sun.position.set(-60, 100, 40); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(750, 750), new THREE.MeshLambertMaterial({ color: 0xb6c2a5 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);
  const grid = new THREE.GridHelper(700, 70, 0x99ad92, 0xadbca1); grid.position.y = -0.03; scene.add(grid);
  const roadMaterial = new THREE.MeshLambertMaterial({ color: 0x78877c });
  for (const road of area.roads) for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    const geometry = new THREE.PlaneGeometry(road.width, length);
    geometry.rotateX(-Math.PI / 2); geometry.rotateY(Math.atan2(b.x - a.x, b.z - a.z));
    const mesh = new THREE.Mesh(geometry, roadMaterial);
    mesh.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); scene.add(mesh);
  }
  const boundary = new THREE.Mesh(new THREE.RingGeometry(EXPLORE_RADIUS - 0.6, EXPLORE_RADIUS + 0.6, 128), new THREE.MeshBasicMaterial({ color: 0xbe914b, side: THREE.DoubleSide })); boundary.rotation.x = -Math.PI / 2; boundary.position.y = 0.04; scene.add(boundary);
  orbit.addEventListener("change", render);
  canvas.addEventListener("pointerdown", pointerDown, true); canvas.addEventListener("pointermove", pointerMove); canvas.addEventListener("pointerup", pointerUp); canvas.addEventListener("webglcontextlost", contextLost);
  observer.observe(host); orbit.update(); resize();
  return {
    select: setSelection,
    startHandle,
    /** Tampilkan perubahan pilihan tanpa mencatatnya. */
    preview(patch: Partial<SceneObject>) { const o = selected(), root = o && custom.get(o.id); if (o && root) { applyObjectTransform(root, { ...o, ...patch }); render(); } },
    spawnPicking(value: boolean) { pickingSpawn = value; canvas.style.cursor = value ? "crosshair" : "grab"; render(); },
    deleting(value: boolean) { deleting = value; danger = outline(danger, null, DANGER); render(); },
    topView(value: boolean) {
      const distance = camera.position.distanceTo(orbit.target);
      if (value) camera.position.set(orbit.target.x, distance, orbit.target.z + 0.01);
      else camera.position.set(orbit.target.x + distance * 0.42, distance * 0.66, orbit.target.z + distance * 0.62);
      // Dari atas, menyeret peta berarti menggeser, bukan memutar.
      orbit.enableRotate = !value; orbit.mouseButtons.LEFT = value ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; orbit.touches.ONE = value ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      orbit.update(); render();
    },
    zoom(factor: number) { camera.position.sub(orbit.target).multiplyScalar(factor).clampLength(orbit.minDistance, orbit.maxDistance).add(orbit.target); orbit.update(); render(); },
    pan(right: number, up: number) { const d = screenDirection(right, up); moveCamera(d.x, d.z); },
    screenDirection,
    measure: custom.measure,
    /** Titik tanah di bawah kursor, untuk model yang diseret dari koleksi. */
    drop(e: { clientX: number; clientY: number }): PointXZ | null { const p = groundPoint(e); return p && Math.hypot(p.x, p.z) < EXPLORE_RADIUS - 1 ? { x: p.x, z: p.z } : null; },
    /** Nama sakan, maktab, atau qoah yang memakai pilihan ini. */
    nameAt(value: NonNullable<EditorSelection>) { return plan.find(l => value.type === "object" ? l.objectId === value.id : l.buildingId === value.id)?.name ?? null; },
    /** Bangunan atau objek yang mewakili satu titik Denah Lokasi. */
    placeAt(id: string): EditorSelection {
      const landmark = plan.find(l => l.id === id);
      return landmark?.objectId ? { type: "object", id: landmark.objectId } : landmark?.buildingId ? { type: "building", id: landmark.buildingId } : null;
    },
    sync(doc: SceneDocument, assets: SceneAsset[], places: LandmarkSource[]) {
      document = doc; const planned = planLandmarks(area, doc, places); plan = planned.landmarks;
      plots = new Map<number, Rect>([...planned.houses.map(h => [h.id, h] as const), ...plan.flatMap(l => l.buildingId !== null && l.body ? [[l.buildingId, l.body] as const] : [])]);
      houses.sync(planned.houses); landmarks.sync(planned.landmarks);
      custom.sync(doc.objects, assets); spawnMarker.visible = Boolean(doc.spawn);
      if (doc.spawn) spawnMarker.position.set(doc.spawn.x, 2, doc.spawn.z);
      setSelection(selection); render();
    },
    center(): PointXZ { return { x: Math.max(-290, Math.min(290, orbit.target.x)), z: Math.max(-290, Math.min(290, orbit.target.z)) }; },
    focus(point: PointXZ, distance = 48) {
      const view = camera.position.clone().sub(orbit.target);
      if (view.length() > distance) view.setLength(distance);
      orbit.target.set(point.x, 0, point.z); camera.position.copy(orbit.target).add(view); orbit.update(); render();
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); cancelAnimationFrame(hover); observer.disconnect(); if (drag) stopDrag();
      canvas.removeEventListener("pointerdown", pointerDown, true); canvas.removeEventListener("pointermove", pointerMove); canvas.removeEventListener("pointerup", pointerUp); canvas.removeEventListener("webglcontextlost", contextLost);
      orbit.removeEventListener("change", render);
      orbit.dispose(); scene.remove(houses.group, landmarks.group, landmarks.signs); houses.dispose(); landmarks.dispose(); surfaces.dispose(); scene.remove(custom.group); custom.dispose(); disposeObject(scene); boxEdges.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
