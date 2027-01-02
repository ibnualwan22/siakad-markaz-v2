import type * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/** Semua GLB denah melewati pemuat ini; model yang sudah dikecilkan memakai kompresi Meshopt. */
export function createModelLoader() { return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); }

export async function parseModel(data: ArrayBuffer): Promise<THREE.Group> {
  const gltf = await createModelLoader().parseAsync(data, "");
  return gltf.scene;
}
export async function fetchModel(url: string, signal: AbortSignal): Promise<THREE.Group> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
  if (!response.ok) throw new Error("Model gagal dimuat");
  return parseModel(await response.arrayBuffer());
}
