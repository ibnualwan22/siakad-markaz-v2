import * as THREE from "three";
import { ASSET_MAX_BYTES } from "@/lib/denah-scene";
import { disposeObject } from "@/components/santri/denah-objects";
import { parseModel } from "@/components/santri/denah-model-loader";
import type { OptimizeReply, OptimizeRequest } from "./denah-optimize.worker";

/** Berkas asli dari aplikasi 3D; di atas ini browser mudah kehabisan memori. */
export const SOURCE_MAX_BYTES = 120 * 1024 * 1024;
type Optimized = Extract<OptimizeReply, { result: unknown }>["result"];

/** Foto model dari sudut depan kanan, latar tembus pandang. */
export async function renderModelThumb(model: Uint8Array, width = 320, height = 240): Promise<Blob> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene(), root = await parseModel(model.slice().buffer as ArrayBuffer);
  try {
    renderer.setSize(width, height, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
    scene.add(root, new THREE.HemisphereLight(0xffffff, 0xa8a488, 2.4));
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.8); sun.position.set(6, 9, 10); scene.add(sun);
    const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(30, width / height, sphere.radius / 50, sphere.radius * 20);
    camera.position.copy(sphere.center).add(new THREE.Vector3(0.62, 0.42, 1).setLength(sphere.radius / Math.sin(Math.PI / 12) * 0.95)); camera.lookAt(sphere.center);
    renderer.render(scene, camera);
    return await new Promise((resolve, reject) => renderer.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error("Gambar model belum berhasil dibuat.")), "image/png"));
  } finally { disposeObject(scene); renderer.dispose(); renderer.forceContextLoss(); }
}

function optimize(request: OptimizeRequest, onProgress: (step: string) => void) {
  return new Promise<Optimized>((resolve, reject) => {
    const worker = new Worker(new URL("./denah-optimize.worker.ts", import.meta.url), { type: "module" });
    const finish = () => worker.terminate();
    worker.onmessage = ({ data }: MessageEvent<OptimizeReply>) => {
      if ("step" in data) { onProgress(data.step); return; }
      finish();
      if ("error" in data) reject(new Error(data.error)); else resolve(data.result);
    };
    worker.onerror = () => { finish(); reject(new Error("Model terlalu besar untuk memori browser ini. Coba dari laptop, atau kecilkan dulu di aplikasi 3D.")); };
    worker.postMessage(request, [request.bytes.buffer as ArrayBuffer]);
  });
}

/** Ubah GLB asli menjadi formulir unggahan: model ringan, versi jarak jauh, gambar, dan ukuran. */
export async function prepareUpload(file: File, onProgress: (step: string) => void): Promise<{ form: FormData; before: number; after: number }> {
  if (!/\.glb$/i.test(file.name)) throw new Error("Pilih berkas .glb.");
  if (file.size > SOURCE_MAX_BYTES) throw new Error("Berkas maksimal 120 MB.");
  const result = await optimize({ bytes: new Uint8Array(await file.arrayBuffer()), maxBytes: ASSET_MAX_BYTES }, onProgress);
  onProgress("Membuat gambar");
  const thumb = await renderModelThumb(result.near), form = new FormData();
  form.append("file", new File([result.near as BlobPart], file.name, { type: "model/gltf-binary" }));
  form.append("far", new File([result.far as BlobPart], "far.glb", { type: "model/gltf-binary" }));
  form.append("thumb", new File([thumb], "thumb.png", { type: "image/png" }));
  form.append("size", result.size.join("x"));
  return { form, before: file.size, after: result.near.byteLength };
}
