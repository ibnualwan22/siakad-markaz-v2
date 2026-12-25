import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Tree } from "@/lib/denah-trees";
import { grainTexture, metreUv, noise } from "./denah-build-kit";

const BLOCK = 60, BARK = 0x6d5239;

function painted(geometry: THREE.BufferGeometry, color: (y: number) => THREE.Color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const p = g.getAttribute("position"), colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) color(p.getY(i)).toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3)); return metreUv(g, 0.5);
}
/** Mango-like shade tree, about 5 m tall: lumpy crown, darker underneath. */
function shadeTree() {
  const bark = new THREE.Color(BARK), dark = new THREE.Color(0x5a8a44), light = new THREE.Color(0x9cc566), mix = new THREE.Color();
  const parts = [painted(new THREE.CylinderGeometry(0.11, 0.2, 3, 6, 1, true).translate(0, 1.5, 0), () => bark)];
  for (const [x, y, z, r] of [[0, 4, 0, 1.55], [1, 3.6, 0.45, 1.05], [-0.85, 3.65, -0.55, 1.1]]) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute("position"), n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), length = Math.hypot(vx, vy, vz);
      // Shared corners get the same bump and a round normal, so the crown shades softly.
      const bump = 0.88 + noise(Math.round(vx * 50) + Math.round(vy * 50) * 3.7 + Math.round(vz * 50) * 7.3) * 0.28;
      n.setXYZ(i, vx / length, vy / length, vz / length); p.setXYZ(i, vx * bump, vy * bump * 0.82, vz * bump);
    }
    parts.push(painted(g.translate(x, y, z), h => mix.copy(dark).lerp(light, THREE.MathUtils.clamp((h - 2.7) / 2.6, 0, 1))));
  }
  const merged = mergeGeometries(parts, false)!; parts.forEach(g => g.dispose()); return merged;
}
/** Coconut palm, about 7 m tall. */
function palmTree() {
  const bark = new THREE.Color(0x8a7558), leaf = new THREE.Color(0x4f8238);
  const parts = [painted(new THREE.CylinderGeometry(0.1, 0.18, 6.4, 6, 1, true).translate(0, 3.2, 0), () => bark)];
  for (let i = 0; i < 9; i++) {
    const blade = new THREE.PlaneGeometry(0.62, 2.7, 2, 4), p = blade.getAttribute("position");
    for (let k = 0; k < p.count; k++) {
      const t = (p.getY(k) + 1.35) / 2.7, x = p.getX(k) * Math.sin(Math.PI * Math.min(0.97, t * 0.85 + 0.12));
      p.setXYZ(k, x, 6.4 + 0.75 * t - 2.1 * t * t - Math.abs(x) * 0.5, t * 2.5);
    }
    blade.computeVertexNormals(); parts.push(painted(blade.rotateY(i * Math.PI * 2 / 9 + 0.2 * (i % 2)), () => leaf));
  }
  const merged = mergeGeometries(parts, false)!; parts.forEach(g => g.dispose()); return merged;
}

export function createTreeLayer() {
  const group = new THREE.Group();
  const templates = { shade: shadeTree(), palm: palmTree() };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: grainTexture(205, 120, 128), side: THREE.DoubleSide });
  // Leaves between the camera and the character dissolve instead of blocking the view.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
      float seen = smoothstep(4.5, 8.5, length(vViewPosition));
      if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > seen) discard;`);
  };
  function clear() { group.children.forEach(child => (child as THREE.InstancedMesh).dispose()); group.clear(); }
  return {
    group,
    sync(trees: Tree[]) {
      clear();
      const blocks = new Map<string, Tree[]>();
      for (const t of trees) {
        const key = `${t.kind}:${Math.floor(t.x / BLOCK)}:${Math.floor(t.z / BLOCK)}`, block = blocks.get(key);
        if (block) block.push(t); else blocks.set(key, [t]);
      }
      const place = new THREE.Object3D(), tint = new THREE.Color();
      for (const block of blocks.values()) {
        const mesh = new THREE.InstancedMesh(templates[block[0].kind], material, block.length);
        block.forEach((t, i) => {
          place.position.set(t.x, 0, t.z); place.rotation.y = t.turn; place.scale.set(t.size, t.size * (0.92 + noise(t.x) * 0.2), t.size); place.updateMatrix();
          mesh.setMatrixAt(i, place.matrix); mesh.setColorAt(i, tint.setHSL(0.2 + noise(t.z) * 0.12, 0.25, 0.8 + noise(t.x + t.z) * 0.15));
        });
        mesh.computeBoundingSphere(); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
      }
    },
    dispose() { clear(); templates.shade.dispose(); templates.palm.dispose(); material.map!.dispose(); material.dispose(); },
  };
}
