import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HouseSlot } from "@/lib/denah-layout";
import { PLINTH, createBuilder, gableRoof, hipRoof, noise, type Builder, type Surfaces } from "./denah-build-kit";

const FLOOR = 3.1, BLOCK = 60;
const WALLS = [0xf3ead6, 0xf7f3e8, 0xe9dcc0, 0xdde6da, 0xeed9c2, 0xd6e2e6, 0xf2e2ae, 0xecd2c4, 0xcfdccb];
const ROOFS = [0xb0583c, 0x9f4c35, 0xbd6b4d, 0x934a34, 0xa9654d, 0x84503f];
const DOORS = [0x5b3a26, 0x74492c, 0x3f5a4a, 0x4a3428, 0x35586a];
const TRIM = 0xf5f0e4, GLASS = 0x3b5661, STONE = 0x99917f;

/** Ordinary home: no terrace or yard, those are reserved for the sakan. Front towards +z. */
function buildHouse(b: Builder, p: HouseSlot) {
  const pick = (list: number[], salt: number) => list[Math.floor(noise(p.id % 9973 + salt) * list.length)];
  const w = p.width, d = p.depth, eaves = PLINTH + p.floors * FLOOR, wall = pick(WALLS, 0.1), roof = pick(ROOFS, 0.2);
  b.box(w, eaves, d, 0, 0, 0, wall);
  if (noise(p.id % 9973 + 0.3) < 0.55) hipRoof(b, w, d, 0, eaves, roof, TRIM, 0.45);
  else gableRoof(b, w, d, 0, eaves, roof, wall, TRIM, d > w, 0.4);
  if (p.roadside) b.box(w + 0.06, PLINTH, d + 0.06, 0, 0, 0, STONE);

  /** Flat rectangle just off a wall: 0 front, 1 right, 2 back, 3 left. */
  function pane(side: number, u: number, y: number, pw: number, ph: number, out: number, color: number) {
    const angle = side * Math.PI / 2;
    b.add(new THREE.PlaneGeometry(pw, ph).translate(u, y + ph / 2, (side % 2 ? w : d) / 2 + out).rotateY(angle), color);
  }
  function opening(side: number, u: number, y: number, pw: number) {
    pane(side, u, y - 0.1, pw + 0.2, 1.45, 0.02, TRIM);
    for (const s of p.roadside ? [-1, 1] : [0]) pane(side, u + s * pw * 0.26, y, s ? pw * 0.46 : pw, 1.25, 0.05, GLASS);
  }
  const bays = Math.max(1, Math.round(w / 3.1)), step = w / bays, entrance = (Math.floor(bays / 2) + 0.5) * step - w / 2;
  for (let f = 0; f < p.floors; f++) for (const side of p.roadside ? [0, 1, 3] : [0]) {
    const length = side ? d : w, count = side ? Math.max(1, Math.round(d / 4)) : bays;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) * length / count - length / 2;
      if (side === 0 && f === 0 && Math.abs(u - entrance) < 0.1) continue;
      if (length / count > 1.7) opening(side, u, PLINTH + f * FLOOR + 1, Math.min(1.3, length / count - 0.6));
    }
  }
  pane(0, entrance, 0.1, 1.24, 2.5, 0.05, TRIM); pane(0, entrance, 0.1, 1, 2.38, 0.08, pick(DOORS, 0.4));
}

/** Homes merged per 60 m block and material; `ranges` maps a hit triangle back to its map ID. */
export function createHouseLayer(surfaces: Surfaces, changed: () => void = () => {}) {
  const group = new THREE.Group();
  const blocks = new Map<string, { houses: HouseSlot[]; meshes: THREE.Mesh[] }>();
  let byId = new Map<number, HouseSlot>();
  // Selection bounds are independent of the merged meshes and never rendered.
  const selection = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial());

  function build(houses: HouseSlot[]) {
    const matrix = new THREE.Matrix4();
    const built = { body: { pieces: [] as THREE.BufferGeometry[], ranges: [] as { end: number; id: number }[], end: 0 }, roof: { pieces: [] as THREE.BufferGeometry[], ranges: [] as { end: number; id: number }[], end: 0 } };
    for (const p of houses) {
      const b = createBuilder(); buildHouse(b, p);
      matrix.makeRotationY(p.rotation).setPosition(p.x, 0, p.z);
      for (const kind of ["body", "roof"] as const) {
        const g = b[kind](), out = built[kind]; if (!g) continue;
        out.pieces.push(g.applyMatrix4(matrix)); out.end += g.getAttribute("position").count / 3;
        out.ranges.push({ end: out.end, id: p.id });
      }
    }
    return (["body", "roof"] as const).map(kind => {
      const mesh = new THREE.Mesh(mergeGeometries(built[kind].pieces, false)!, surfaces[kind]);
      built[kind].pieces.forEach(g => g.dispose());
      mesh.userData.ranges = built[kind].ranges; mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh); return mesh;
    });
  }
  function release(key: string) {
    for (const mesh of blocks.get(key)?.meshes ?? []) { group.remove(mesh); mesh.geometry.dispose(); }
    blocks.delete(key);
  }
  return {
    group,
    get(id: number) {
      const p = byId.get(id); if (!p) return null;
      selection.position.set(p.x, 0, p.z); selection.rotation.set(0, p.rotation, 0);
      selection.scale.set(p.width, PLINTH + p.floors * FLOOR + 1.5, p.depth); selection.updateMatrixWorld(true);
      return selection;
    },
    pick(hit: THREE.Intersection) {
      const ranges = hit.object.userData.ranges as { end: number; id: number }[] | undefined;
      return hit.faceIndex == null ? undefined : ranges?.find(r => hit.faceIndex! < r.end)?.id;
    },
    /** Only blocks whose houses changed are rebuilt, so editing stays responsive. */
    sync(next: HouseSlot[]) {
      const wanted = new Map<string, HouseSlot[]>();
      for (const p of next) {
        const key = `${Math.floor(p.x / BLOCK)}:${Math.floor(p.z / BLOCK)}`, block = wanted.get(key);
        if (block) block.push(p); else wanted.set(key, [p]);
      }
      byId = new Map(next.map(p => [p.id, p]));
      let dirty = false;
      for (const key of [...blocks.keys()]) if (!wanted.has(key)) { release(key); dirty = true; }
      for (const [key, houses] of wanted) {
        const old = blocks.get(key)?.houses;
        if (old?.length === houses.length && houses.every((p, i) => p === old[i])) continue;
        release(key); blocks.set(key, { houses, meshes: build(houses) }); dirty = true;
      }
      if (dirty) changed();
    },
    dispose() {
      for (const key of [...blocks.keys()]) release(key);
      selection.geometry.dispose(); selection.material.dispose();
    },
  };
}
