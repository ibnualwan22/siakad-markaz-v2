import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  EXPLORE_RADIUS, isWalkable, makeObstacle, movePlayer, movementVector, nearestRoad, toLocal,
  type ExploreArea, type Obstacle, type PointXZ,
} from "@/lib/markaz-explore";

import { EMPTY_SCENE, fitSize, objectObstacles, objectRect, sceneSpawn, type SceneAsset, type SceneDocument } from "@/lib/denah-scene";
import { planLandmarks } from "@/lib/denah-landmarks";
import { QOAH_ASSET } from "@/lib/denah-real-buildings";
import { rectPoints } from "@/lib/denah-layout";
import { TRUNK_WIDTH, planTrees } from "@/lib/denah-trees";
import { createSurfaces, grainTexture, metreUv } from "./denah-build-kit";
import { createCharacter } from "./denah-character";
import { createCharacterMotion, type CharacterMotion } from "./denah-character-motion";
import { createHouseLayer } from "./denah-house-layer";
import { createLandmarkLayer } from "./denah-landmark-layer";
import { createModelLoader } from "./denah-model-loader";
import { createObjectLayer } from "./denah-objects";
import { createTreeLayer } from "./denah-tree-layer";

export interface ExploreLocation {
  id: string; nama: string; latitude: number; longitude: number; sakan?: string | null; lantai?: number;
}
export interface ExploreStatus extends PointXZ {
  heading: number; yaw: number; road: string; atEdge: boolean;
  nearby: { id: string; name: string; distance: number } | null;
}
export interface ExploreController {
  motion: (right: number, forward: number) => void;
  run: (value: boolean) => void;
  pause: (value: boolean) => void;
  reset: () => void;
  locations: (items: ExploreLocation[]) => void;
  dispose: () => void;
}

function disposeTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      const map = (material as THREE.MeshBasicMaterial).map;
      if (map) textures.add(map);
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}

function addMerged(scene: THREE.Object3D, parts: THREE.BufferGeometry[], material: THREE.Material) {
  if (!parts.length) { material.dispose(); return null; }
  const geometry = mergeGeometries(parts, false)!;
  parts.forEach(part => part.dispose());
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  return mesh;
}

function label(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 96;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#103f38";
  context.beginPath(); context.roundRect(4, 4, 504, 88, 24); context.fill();
  context.fillStyle = "#ffffff"; context.font = "600 28px system-ui";
  context.textAlign = "center"; context.textBaseline = "middle";
  context.fillText(text, 256, 48, 460);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: true }));
  sprite.scale.set(7, 1.3, 1);
  return sprite;
}

/** Metres per second. */
const WALK_SPEED = 3.4, RUN_SPEED = 7;
/** The road lies 2.5 cm above the grass; feet stand on top of it. */
const FEET = 0.03;
/** Shadows cover this far around the character; the rest fades into plain daylight. */
const SHADOW_RANGE = 48, SHADOW_STEP = 6;
/** Direction towards the sun, and the two axes of its shadow map. */
const SUN = new THREE.Vector3(-55, 80, 42).normalize();
const SUN_SIDE = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), SUN_AXES = [SUN_SIDE, SUN.clone().cross(SUN_SIDE)];
/** Below about 22 fps the scene drops detail one step at a time. */
const SLOW_FRAME = 45, SLOW_SAMPLE = 45;

/** Dome that follows the camera: pale at the horizon, matching the fog. */
function createSky(horizon: number) {
  const g = new THREE.SphereGeometry(230, 24, 12), p = g.getAttribute("position"), colors = new Float32Array(p.count * 3);
  const low = new THREE.Color(horizon), high = new THREE.Color(0x5f9fd6), mix = new THREE.Color();
  for (let i = 0; i < p.count; i++) mix.copy(low).lerp(high, Math.pow(THREE.MathUtils.clamp(p.getY(i) / 230, 0, 1), 0.6)).toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  sky.renderOrder = -1; sky.frustumCulled = false; return sky;
}

/** No location API, per-frame React updates, remote textures, or continuous hidden-tab rendering. */
export function createExploreScene(
  host: HTMLDivElement,
  area: ExploreArea,
  onStatus: (status: ExploreStatus) => void,
  onError: () => void,
  layout: SceneDocument = EMPTY_SCENE,
  assets: SceneAsset[] = [],
  onAssetError: (name: string) => void = () => {},
  gender: string | null = null,
): ExploreController {
  const placedObstacles = layout.objects.flatMap(objectObstacles);
  let obstacles: Obstacle[] = [];
  const spawn = sceneSpawn(area, layout);
  if (!spawn) throw new Error("Titik awal jalan tidak tersedia.");
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  const scene = new THREE.Scene();
  const horizon = 0xd3e4ec;
  scene.fog = new THREE.Fog(horizon, 90, 225);
  const sky = createSky(horizon); scene.add(sky);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  // The neighbourhood stands still, so its shadow map is only redrawn when the character has moved on.
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0; canvas.setAttribute("aria-label", "Jelajah Markaz 3D. WASD atau panah untuk berjalan, Shift untuk berlari, R kembali ke awal. Geser untuk memutar kamera.");
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline-offset:-4px";
  host.appendChild(canvas);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 260); // A nearer plane makes grass and road flicker in the distance.
  const collisionMeshes: THREE.Object3D[] = [];
  const markers = new THREE.Group();
  const sun = new THREE.DirectionalLight(0xfff0d6, 3.1), shadowAt = { x: Infinity, z: Infinity };
  const custom = createObjectLayer(() => {
    custom.group.traverse(node => { node.castShadow = node.receiveShadow = true; });
    shadowAt.x = Infinity;
  }, onAssetError, "building");
  let houses: ReturnType<typeof createHouseLayer> | undefined;
  const surfaces = createSurfaces(), landmarks = createLandmarkLayer(surfaces), trees = createTreeLayer();
  let slowFrames = 0, sampled = 0, detail = 2;
  let pois: (ExploreLocation & PointXZ & { marker: THREE.Group })[] = [];
  let disposed = false, failed = false, paused = false, running = false;
  let position = { ...spawn.point }, heading = spawn.heading, yaw = spawn.heading + Math.PI;
  let pitch = 0.27, distance = 7.5, motion = { x: 0, z: 0 }, gait = 0;
  let frame = 0, lastFrame = 0, lastStatus = 0;
  let drag: { id: number; x: number; y: number } | null = null;
  const keys = new Set<string>();
  const raycaster = new THREE.Raycaster();
  const target = new THREE.Vector3(), desired = new THREE.Vector3(), direction = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3(position.x, 1.3, position.z);
  let snapCamera = true;

  // Install the cleanup path before building so failures also release partial GPU resources.
  const cleanup = () => {
    if (disposed) return;
    disposed = true; cancelAnimationFrame(frame); observer.disconnect(); motionOf?.stop();
    window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp);
    window.removeEventListener("blur", clearInput); document.removeEventListener("visibilitychange", visibility);
    canvas.removeEventListener("pointerdown", pointerDown); canvas.removeEventListener("pointermove", pointerMove);
    canvas.removeEventListener("pointerup", pointerEnd); canvas.removeEventListener("pointercancel", pointerEnd);
    canvas.removeEventListener("lostpointercapture", pointerEnd); canvas.removeEventListener("wheel", wheel);
    canvas.removeEventListener("webglcontextlost", contextLost);
    if (houses) { scene.remove(houses.group); houses.dispose(); }
    scene.remove(landmarks.group, landmarks.signs); landmarks.dispose();
    scene.remove(trees.group); trees.dispose(); surfaces.dispose(); sun.dispose();
    scene.remove(custom.group); custom.dispose();
    disposeTree(scene); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
  };
  function clearInput() { keys.clear(); motion = { x: 0, z: 0 }; drag = null; }
  function editable(event: KeyboardEvent) {
    const el = event.target as HTMLElement | null;
    return el?.isContentEditable || Boolean(el?.closest("input,textarea,select"));
  }
  const moveKeys = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"];
  function keyDown(e: KeyboardEvent) {
    if (paused || editable(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (moveKeys.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    if (e.code === "KeyR" && !e.repeat) reset();
  }
  function keyUp(e: KeyboardEvent) { keys.delete(e.code); }
  function pointerDown(e: PointerEvent) {
    if (paused || drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    canvas.focus({ preventScroll: true });
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId);
  }
  function pointerMove(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    yaw -= (e.clientX - drag.x) * 0.006;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag.y) * 0.004, 0.15, 0.9);
    drag.x = e.clientX; drag.y = e.clientY;
  }
  function pointerEnd(e: PointerEvent) { if (drag?.id === e.pointerId) drag = null; }
  function wheel(e: WheelEvent) {
    if (paused) return;
    e.preventDefault(); distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.01, 4, 13);
  }
  function contextLost(e: Event) { e.preventDefault(); failed = true; clearInput(); cancelAnimationFrame(frame); onError(); }
  function visibility() {
    clearInput(); cancelAnimationFrame(frame); lastFrame = 0;
    if (!document.hidden && !disposed && !failed) frame = requestAnimationFrame(tick);
  }
  function reset() {
    clearInput(); position = { ...spawn!.point }; heading = spawn!.heading; yaw = heading + Math.PI;
    pitch = 0.27; distance = 7.5; snapCamera = true; lastStatus = 0;
  }
  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  let character: ReturnType<typeof createCharacter>;
  const glbMixers: THREE.AnimationMixer[] = [];
  let motionOf: CharacterMotion | null = null;
  let qoahPlaced = false;

  /** Swap pinned houses for landmarks; drawing and collision always change together. */
  function arrange(items: ExploreLocation[]) {
    const plan = planLandmarks(area, layout, items);
    houses!.sync(plan.houses); landmarks.sync(plan.landmarks);
    const solid = plan.landmarks.flatMap(l => l.obstacles);
    const planted = planTrees(area, plan.houses, plan.landmarks, [...layout.objects.map(objectRect), { ...spawn!.point, width: 4, depth: 4, rotation: 0 }]);
    trees.sync(planted); shadowAt.x = Infinity;
    const trunks = planted.map(t => makeObstacle(rectPoints({ x: t.x, z: t.z, width: TRUNK_WIDTH, depth: TRUNK_WIDTH, rotation: 0 })));
    // A fence or pole must never trap a character that is already standing there.
    obstacles = [...plan.houses.map(h => h.obstacle), ...placedObstacles, ...trunks, ...solid.filter(o => isWalkable(spawn!.point, [o]))];
    if (!isWalkable(position, obstacles)) reset();
    placeQoah(plan.landmarks);
    return new Set(plan.landmarks.filter(l => l.banner).map(l => l.id));
  }

  const MASCOT_URL = "/models/markaz/karakter/maskot-elang.glb";
  const CHARACTER_URL = "/models/markaz/karakter/santri-peci.glb";
  const CHARACTER_BANAT_URL = "/models/markaz/karakter/santri-hijab.glb";
  function fitHeight(obj: THREE.Object3D, height: number) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const s = height / (size.y || 1);
    obj.scale.multiplyScalar(s);
    const c = box.getCenter(new THREE.Vector3());
    obj.position.x -= c.x * s; obj.position.z -= c.z * s; obj.position.y -= box.min.y * s;
    return size.multiplyScalar(s);
  }
  function playClip(gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }, names: string[]) {
    const clip = gltf.animations.find(a => names.some(n => a.name.toLowerCase().includes(n))) ?? gltf.animations[0];
    if (!clip) return null;
    const mixer = new THREE.AnimationMixer(gltf.scene); glbMixers.push(mixer);
    const action = mixer.clipAction(clip);
    action.play();
    return action;
  }
  /** Titik Qoah Baharun tanpa bangunan dari admin memakai model aslinya; maskot elang menyambut di depannya. */
  function placeQoah(items: ReturnType<typeof planLandmarks>["landmarks"]) {
    if (qoahPlaced) return;
    const qoah = items.find(l => /baharun/i.test(l.name) && l.kind === "qoah"), own = qoah?.objectId ? layout.objects.find(o => o.id === qoah.objectId) : null;
    const body = own ? objectRect(own) : qoah?.body; if (!qoah || !body) return;
    qoahPlaced = true;
    const dir = { x: Math.sin(body.rotation), z: Math.cos(body.rotation) }, loader = createModelLoader();
    const root = qoah.buildingId !== null ? landmarks.get(qoah.buildingId) : null;
    if (!own) {
      if (root) root.visible = false;
      loader.loadAsync(QOAH_ASSET.url).then(gltf => {
        if (disposed) return;
        const wrap = new THREE.Group(), size = fitSize(QOAH_ASSET.size!, body.width, body.depth + 6);
        gltf.scene.scale.setScalar(size.width / QOAH_ASSET.size![0]); wrap.add(gltf.scene);
        wrap.position.set(body.x, 0, body.z); wrap.rotation.y = body.rotation;
        wrap.traverse(n => { n.castShadow = n.receiveShadow = true; });
        scene.add(wrap); shadowAt.x = Infinity;
      }).catch(() => { if (root) root.visible = true; qoahPlaced = false; });
    }
    loader.loadAsync(MASCOT_URL).then(gltf => {
      if (disposed) return;
      const obj = gltf.scene;
      fitHeight(obj, 2.6);
      const wrap = new THREE.Group();
      wrap.add(obj);
      wrap.position.set(body.x + dir.x * (body.depth / 2 + 2.2), 0, body.z + dir.z * (body.depth / 2 + 2.2));
      wrap.rotation.y = Math.atan2(dir.x, dir.z);
      
      scene.add(wrap);
      playClip(gltf, ["lambaikan", "bicara"]);
      shadowAt.x = Infinity;
    }).catch(() => {});
  }
  /** Karakter santri: banat memakai model hijab kuning, banin anak peci; karakter bawaan jadi cadangan sampai model termuat. */
  function loadCharacterModel() {
    const banat = gender === "BANAT";
    createModelLoader().loadAsync(banat ? CHARACTER_BANAT_URL : CHARACTER_URL).then(gltf => {
      if (disposed) return;
      const obj = gltf.scene;
      fitHeight(obj, 1.65);
      
      const lean = new THREE.Group(); lean.add(obj);
      obj.traverse(node => { node.receiveShadow = true; node.frustumCulled = false; });
      character.body.visible = false; character.avatar.add(lean);
      motionOf = createCharacterMotion(obj, gltf.animations, lean);
    }).catch(() => {});
  }
  function moveSun() {
    if (Math.hypot(position.x - shadowAt.x, position.z - shadowAt.z) < SHADOW_STEP) return;
    shadowAt.x = position.x; shadowAt.z = position.z;
    // Moving the sun in whole shadow pixels keeps shadow edges on grass and road from crawling.
    const texel = SHADOW_RANGE * 2 / sun.shadow.mapSize.x, at = new THREE.Vector3(position.x, 0, position.z);
    sun.target.position.copy(SUN).multiplyScalar(at.dot(SUN));
    for (const axis of SUN_AXES) sun.target.position.addScaledVector(axis, Math.round(at.dot(axis) / texel) * texel);
    sun.position.copy(sun.target.position).addScaledVector(SUN, 105);
    renderer.shadowMap.needsUpdate = true;
  }
  /** Slow devices first lose sharpness, then shadows; movement stays usable. */
  function adapt(elapsed: number) {
    if (!detail || elapsed > 500) return;
    sampled++; if (elapsed > SLOW_FRAME) slowFrames++;
    if (sampled < SLOW_SAMPLE) return;
    if (slowFrames > sampled * 0.6) {
      detail--;
      if (detail === 1) { renderer.setPixelRatio(1); resize(); } else sun.castShadow = false;
    }
    sampled = slowFrames = 0;
  }

  const sprinting = () => running || keys.has("ShiftLeft") || keys.has("ShiftRight");
  function tick(now: number) {
    if (disposed || failed || document.hidden) return;
    frame = requestAnimationFrame(tick);
    if (lastFrame && now - lastFrame < 32) return;
    if (lastFrame) adapt(now - lastFrame);
    const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 1 / 30); lastFrame = now;
    let moved = 0;
    if (!paused) {
      const right = motion.x + Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
      const forward = motion.z + Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown"));
      const v = movementVector(right, forward, yaw);
      const speed = sprinting() ? RUN_SPEED : WALK_SPEED;
      const next = movePlayer(position, { x: v.x * speed * dt, z: v.z * speed * dt }, obstacles);
      moved = Math.hypot(next.x - position.x, next.z - position.z);
      if (moved > 0.001) {
        const angle = Math.atan2(next.x - position.x, next.z - position.z);
        heading += Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading)) * (1 - Math.exp(-14 * dt));
      }
      position = next; gait += moved * 4.5;
    }
    character.avatar.position.set(position.x, FEET, position.z); character.avatar.rotation.y = heading;
    if (!motionOf) character.animate(gait, moved > 0.001, paused ? 0 : dt, sprinting());
    if (!paused) {
      motionOf?.update(dt, moved > 0.001, sprinting());
      glbMixers.forEach(m => m.update(dt));
    }
    // A slightly wider view makes running feel faster.
    const view = THREE.MathUtils.lerp(camera.fov, moved > 0.001 && sprinting() ? 62 : 55, 1 - Math.exp(-5 * dt));
    if (Math.abs(view - camera.fov) > 0.01) { camera.fov = view; camera.updateProjectionMatrix(); }
    target.set(position.x, 1.3, position.z);
    cameraTarget.lerp(target, snapCamera ? 1 : 1 - Math.exp(-12 * dt));
    desired.set(Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance + 0.5, Math.cos(yaw) * Math.cos(pitch) * distance).add(cameraTarget);
    direction.copy(desired).sub(cameraTarget);
    const cameraDistance = direction.length();
    raycaster.set(cameraTarget, direction.normalize()); raycaster.far = cameraDistance;
    const hit = raycaster.intersectObjects(collisionMeshes, true)[0];
    if (hit) desired.copy(cameraTarget).addScaledVector(direction, Math.max(0.6, hit.distance - 0.3));
    // Snap inward immediately so smoothing cannot let the camera pass through a wall.
    camera.position.lerp(desired, snapCamera || hit ? 1 : 1 - Math.exp(-14 * dt));
    camera.lookAt(cameraTarget); snapCamera = false;
    if (now - lastStatus > 120 || !lastStatus) {
      lastStatus = now; custom.viewFrom(position);
      const near = [...pois].sort((a, b) => Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z));
      pois.forEach(p => { p.marker.visible = near.slice(0, 2).includes(p) && Math.hypot(p.x - position.x, p.z - position.z) < 65; });
      const first = near[0], d = first ? Math.hypot(first.x - position.x, first.z - position.z) : Infinity;
      onStatus({ ...position, heading, yaw, road: nearestRoad(position, area.roads)?.road.name ?? "Area Markaz", atEdge: Math.hypot(position.x, position.z) > EXPLORE_RADIUS - 4, nearby: first && d < 65 ? { id: first.id, name: first.nama, distance: Math.round(d) } : null });
    }
    sky.position.copy(camera.position); moveSun();
    renderer.render(scene, camera);
  }

  try {
    scene.add(new THREE.HemisphereLight(0xdcebf7, 0x9a9274, 1.9));
    // Phones get a smaller shadow map; both cover the same area.
    const mapSize = window.matchMedia("(pointer: coarse)").matches ? 1024 : 2048;
    sun.castShadow = true; sun.shadow.mapSize.set(mapSize, mapSize); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.08;
    Object.assign(sun.shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 220 });
    scene.add(sun, sun.target);
    const grass = grainTexture(205, 110, 512, 26); grass.repeat.set(120, 120);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x93a565, roughness: 1, map: grass }));
    ground.receiveShadow = true;
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);

    // Flat segment strips and round joins preserve road intersections without Catmull-Rom shortcuts.
    for (const shoulder of [true, false]) {
      const parts: THREE.BufferGeometry[] = [];
      for (const road of area.roads) {
        const width = road.width + (shoulder ? 1 : 0);
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1], b = road.points[i];
          const length = Math.hypot(b.x - a.x, b.z - a.z);
          if (length < 0.01) continue;
          const g = new THREE.PlaneGeometry(width, length);
          g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(b.x - a.x, b.z - a.z));
          g.translate((a.x + b.x) / 2, shoulder ? 0 : 0.025, (a.z + b.z) / 2); parts.push(g);
        }
        for (const p of road.points) {
          const g = new THREE.CircleGeometry(width / 2, 12); g.rotateX(-Math.PI / 2);
          g.translate(p.x, shoulder ? 0.001 : 0.026, p.z); parts.push(g);
        }
      }
      const surface = new THREE.MeshStandardMaterial({ color: shoulder ? 0xb9aa8a : 0x71747a, roughness: 1, map: grainTexture(215, shoulder ? 90 : 70) });
      const mesh = addMerged(scene, parts, surface);
      if (mesh) { metreUv(mesh.geometry, 0.3); mesh.receiveShadow = true; } else surface.map!.dispose();
    }

    houses = createHouseLayer(surfaces);
    scene.add(trees.group, houses.group, landmarks.group, landmarks.signs); collisionMeshes.push(houses.group, landmarks.group);
    arrange([]);

    const boundary = new THREE.Mesh(new THREE.RingGeometry(EXPLORE_RADIUS - 0.5, EXPLORE_RADIUS + 0.5, 128), new THREE.MeshBasicMaterial({ color: 0xc7a765, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
    boundary.rotation.x = -Math.PI / 2; boundary.position.y = 0.05; scene.add(boundary);
    custom.viewFrom(position);
    custom.sync(layout.objects, assets); scene.add(custom.group); collisionMeshes.push(custom.group);
    character = createCharacter(); scene.add(character.avatar, markers); loadCharacterModel();
    resize(); observer.observe(host);
    window.addEventListener("keydown", keyDown); window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", clearInput); document.addEventListener("visibilitychange", visibility);
    canvas.addEventListener("pointerdown", pointerDown); canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerEnd); canvas.addEventListener("pointercancel", pointerEnd);
    canvas.addEventListener("lostpointercapture", pointerEnd); canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("webglcontextlost", contextLost);
    if (!document.hidden) frame = requestAnimationFrame(tick);
  } catch (error) { cleanup(); throw error; }

  return {
    motion: (right, forward) => { motion = { x: right, z: forward }; },
    run: value => { running = value; },
    pause: value => { paused = value; clearInput(); },
    reset,
    locations: items => {
      disposeTree(markers); markers.clear();
      const bannered = arrange(items);
      pois = items.filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
      .map(item => ({ ...item, ...toLocal(item.latitude, item.longitude) }))
      .filter(p => Math.hypot(p.x, p.z) < EXPLORE_RADIUS).map(item => {
        const p = item;
        const marker = new THREE.Group(); marker.position.set(p.x, 0, p.z);
        // Sakan already carry their name on a banner.
        if (bannered.has(item.id)) { markers.add(marker); return { ...item, ...p, marker }; }
        const sign = label(item.nama); sign.position.y = 6; marker.add(sign);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.5, 6), new THREE.MeshBasicMaterial({ color: 0x236953 }));
        pole.position.y = 2.25; marker.add(pole);
        marker.visible = false; markers.add(marker);
        return { ...item, ...p, marker };
      });
      lastStatus = 0;
    },
    dispose: cleanup,
  };
}
