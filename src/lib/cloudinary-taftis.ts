import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDE_NAME,
  api_key: process.env.CLOUDE_API_KEY,
  api_secret: process.env.CLOUDE_API_SECRET,
});

export async function uploadFotoTaftis(base64Image: string) {
  if (!process.env.CLOUDE_NAME || !process.env.CLOUDE_API_KEY || !process.env.CLOUDE_API_SECRET) {
    throw new Error("Konfigurasi Cloudinary belum lengkap di server");
  }

  const result = await cloudinary.uploader.upload(base64Image, {
    folder: "taftis-bukti",
    resource_type: "image",
    transformation: [{ width: 1280, crop: "limit", quality: "auto:low", fetch_format: "auto" }],
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}

export async function deleteFotoTaftis(publicId: string) {
  try {
    if (!publicId) return;
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error(`Gagal menghapus foto taftis ${publicId} dari Cloudinary:`, error);
  }
}
