import { optimizeModel, type ShrinkImage } from "@/lib/denah-optimize";
import { summarizePixels, type SampleImage } from "@/lib/denah-optimize-clean";

/** Pengecilan model berjalan di sini supaya editor tidak membeku. */
export interface OptimizeRequest { bytes: Uint8Array; maxBytes: number }
export type OptimizeReply = { step: string } | { error: string } | { result: Awaited<ReturnType<typeof optimizeModel>> };
const scope = self as unknown as { onmessage: ((e: MessageEvent<OptimizeRequest>) => void) | null; postMessage: (message: OptimizeReply, transfer?: Transferable[]) => void };

const shrink: ShrinkImage = async (image, mimeType, maxSize) => {
  const bitmap = await createImageBitmap(new Blob([image as BlobPart], { type: mimeType }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const context = canvas.getContext("2d")!; context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  let blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.82 });
  // Safari belum bisa menulis WebP dan diam-diam mengembalikan PNG yang besar.
  if (blob.type !== "image/webp" && mimeType === "image/jpeg") blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 });
  return { image: new Uint8Array(await blob.arrayBuffer()), mimeType: blob.type };
};

const sample: SampleImage = async (image, mimeType) => {
  const bitmap = await createImageBitmap(new Blob([image as BlobPart], { type: mimeType }), { premultiplyAlpha: "none", colorSpaceConversion: "none", resizeWidth: 16, resizeHeight: 16 });
  const context = new OffscreenCanvas(16, 16).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0); bitmap.close();
  return summarizePixels(context.getImageData(0, 0, 16, 16).data);
};

scope.onmessage = async ({ data }) => {
  try {
    const result = await optimizeModel(data.bytes, { shrink, sample }, { maxBytes: data.maxBytes, trimPaving: true, onProgress: step => scope.postMessage({ step }) });
    scope.postMessage({ result }, [result.near.buffer as ArrayBuffer, result.far.buffer as ArrayBuffer]);
  } catch (error) { scope.postMessage({ error: error instanceof Error ? error.message : "Model belum berhasil dikecilkan." }); }
};
