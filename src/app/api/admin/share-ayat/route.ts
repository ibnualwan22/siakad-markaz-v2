import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { cloudinary } from "@/lib/cloudinary";
import {
  normalizeShareAyatLayout,
  resolveGoogleFontFamily,
} from "@/lib/share-ayat";

export const dynamic = "force-dynamic";

function parseFontSize(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number.parseInt(String(value ?? fallback), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function parseLayoutJson(raw: unknown): unknown {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") return raw;
  return null;
}

function parseOverlay(value: unknown, fallback = 0.35): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(0.9, Math.max(0, num));
}

function parseUrutan(value: unknown, fallback = 0): number {
  const num = Number.parseInt(String(value ?? fallback), 10);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(trimmed) ? trimmed : fallback;
}

async function uploadPortraitToCloudinary(file: File) {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Ukuran gambar maksimal 10MB");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const base64 = `data:${file.type || "image/jpeg"};base64,${buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(base64, {
    folder: "share-ayat-templates",
    resource_type: "image",
  });
  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}

export async function GET() {
  const session = await getSession();
  const hasPerm = await hasAnyPermission("konten_share_ayat", "konten_share_ayat_edit");
  if (!session || !hasPerm) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const items = await prisma.shareAyatTemplate.findMany({
      orderBy: [{ urutan: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json(items);
  } catch {
    return NextResponse.json({ error: "Gagal memuat template Share Ayat" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  const hasPerm = await checkPermission("konten_share_ayat_edit");
  if (!session || !hasPerm) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let nama = "";
    let backgroundUrl = "";
    let backgroundPublicId: string | null = null;
    let fontArab = "Amiri";
    let fontTerjemah = "Plus Jakarta Sans";
    let ukuranArab = 26;
    let ukuranTerjemah = 14;
    let ukuranReferensi = 12;
    let warnaTeks = "#FFFFFF";
    let warnaTerjemah = "#E5E7EB";
    let overlayGelap = 0.35;
    let posisiDefault = "center";
    let rawLayout: unknown = null;
    let isActive = true;
    let urutan = 0;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      nama = String(form.get("nama") ?? "").trim();
      fontArab = resolveGoogleFontFamily(String(form.get("fontArab") ?? "Amiri"), "Amiri");
      fontTerjemah = resolveGoogleFontFamily(
        String(form.get("fontTerjemah") ?? "Plus Jakarta Sans"),
        "Plus Jakarta Sans",
      );
      ukuranArab = parseFontSize(form.get("ukuranArab"), 26, 12, 64);
      ukuranTerjemah = parseFontSize(form.get("ukuranTerjemah"), 14, 8, 36);
      ukuranReferensi = parseFontSize(form.get("ukuranReferensi"), 12, 8, 28);
      warnaTeks = sanitizeColor(form.get("warnaTeks"), "#FFFFFF");
      warnaTerjemah = sanitizeColor(form.get("warnaTerjemah"), "#E5E7EB");
      overlayGelap = parseOverlay(form.get("overlayGelap"), 0.35);
      const rawPosisi = String(form.get("posisiDefault") ?? "center");
      posisiDefault = ["top", "center", "bottom"].includes(rawPosisi) ? rawPosisi : "center";
      rawLayout = parseLayoutJson(form.get("layoutConfig"));
      isActive = String(form.get("isActive") ?? "true") !== "false";
      urutan = parseUrutan(form.get("urutan"), 0);

      const file = form.get("file") as File | null;
      if (file && file.size > 0) {
        const uploaded = await uploadPortraitToCloudinary(file);
        backgroundUrl = uploaded.url;
        backgroundPublicId = uploaded.publicId;
      } else {
        backgroundUrl = String(form.get("backgroundUrl") ?? "").trim();
        const pid = String(form.get("backgroundPublicId") ?? "").trim();
        backgroundPublicId = pid || null;
      }
    } else {
      const body = await req.json();
      nama = String(body.nama ?? "").trim();
      backgroundUrl = String(body.backgroundUrl ?? "").trim();
      backgroundPublicId = body.backgroundPublicId ? String(body.backgroundPublicId) : null;
      fontArab = resolveGoogleFontFamily(body.fontArab, "Amiri");
      fontTerjemah = resolveGoogleFontFamily(body.fontTerjemah, "Plus Jakarta Sans");
      ukuranArab = parseFontSize(body.ukuranArab, 26, 12, 64);
      ukuranTerjemah = parseFontSize(body.ukuranTerjemah, 14, 8, 36);
      ukuranReferensi = parseFontSize(body.ukuranReferensi, 12, 8, 28);
      warnaTeks = sanitizeColor(body.warnaTeks, "#FFFFFF");
      warnaTerjemah = sanitizeColor(body.warnaTerjemah, "#E5E7EB");
      overlayGelap = parseOverlay(body.overlayGelap, 0.35);
      posisiDefault = ["top", "center", "bottom"].includes(body.posisiDefault)
        ? body.posisiDefault
        : "center";
      rawLayout = parseLayoutJson(body.layoutConfig);
      isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
      urutan = parseUrutan(body.urutan, 0);
    }

    if (!nama) {
      return NextResponse.json({ error: "Nama desain wajib diisi" }, { status: 400 });
    }
    if (!backgroundUrl) {
      return NextResponse.json({ error: "Gambar background wajib diunggah" }, { status: 400 });
    }

    const normalizedLayout = normalizeShareAyatLayout(rawLayout, posisiDefault, {
      ukuranArab,
      ukuranTerjemah,
      ukuranReferensi,
    });
    ukuranArab = normalizedLayout.arab.fontSize;
    ukuranTerjemah = normalizedLayout.terjemah.fontSize;
    ukuranReferensi = normalizedLayout.referensi.fontSize;

    const created = await prisma.shareAyatTemplate.create({
      data: {
        nama,
        backgroundUrl,
        backgroundPublicId,
        fontArab,
        fontTerjemah,
        ukuranArab,
        ukuranTerjemah,
        ukuranReferensi,
        warnaTeks,
        warnaTerjemah,
        overlayGelap,
        posisiDefault,
        layoutConfig: normalizedLayout,
        isActive,
        urutan,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan desain Share Ayat";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  const hasPerm = await checkPermission("konten_share_ayat_edit");
  if (!session || !hasPerm) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let id = "";
    const updateData: Record<string, unknown> = {};
    let newFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      id = String(form.get("id") ?? "").trim();
      if (form.has("nama")) updateData.nama = String(form.get("nama")).trim();
      if (form.has("fontArab")) {
        updateData.fontArab = resolveGoogleFontFamily(String(form.get("fontArab")), "Amiri");
      }
      if (form.has("fontTerjemah")) {
        updateData.fontTerjemah = resolveGoogleFontFamily(
          String(form.get("fontTerjemah")),
          "Plus Jakarta Sans",
        );
      }
      if (form.has("ukuranArab")) updateData.ukuranArab = parseFontSize(form.get("ukuranArab"), 26, 12, 64);
      if (form.has("ukuranTerjemah")) updateData.ukuranTerjemah = parseFontSize(form.get("ukuranTerjemah"), 14, 8, 36);
      if (form.has("ukuranReferensi")) updateData.ukuranReferensi = parseFontSize(form.get("ukuranReferensi"), 12, 8, 28);
      if (form.has("warnaTeks")) updateData.warnaTeks = sanitizeColor(form.get("warnaTeks"), "#FFFFFF");
      if (form.has("warnaTerjemah")) updateData.warnaTerjemah = sanitizeColor(form.get("warnaTerjemah"), "#E5E7EB");
      if (form.has("overlayGelap")) updateData.overlayGelap = parseOverlay(form.get("overlayGelap"), 0.35);
      if (form.has("posisiDefault")) {
        const raw = String(form.get("posisiDefault"));
        updateData.posisiDefault = ["top", "center", "bottom"].includes(raw) ? raw : "center";
      }
      if (form.has("layoutConfig")) {
        const parsed = parseLayoutJson(form.get("layoutConfig"));
        if (parsed) {
          const norm = normalizeShareAyatLayout(
            parsed,
            (updateData.posisiDefault as string) ?? "center",
            {
              ukuranArab: updateData.ukuranArab as number | undefined,
              ukuranTerjemah: updateData.ukuranTerjemah as number | undefined,
              ukuranReferensi: updateData.ukuranReferensi as number | undefined,
            },
          );
          updateData.layoutConfig = norm;
          updateData.ukuranArab = norm.arab.fontSize;
          updateData.ukuranTerjemah = norm.terjemah.fontSize;
          updateData.ukuranReferensi = norm.referensi.fontSize;
        }
      }
      if (form.has("isActive")) updateData.isActive = String(form.get("isActive")) !== "false";
      if (form.has("urutan")) updateData.urutan = parseUrutan(form.get("urutan"), 0);
      const maybeFile = form.get("file") as File | null;
      if (maybeFile && maybeFile.size > 0) newFile = maybeFile;
    } else {
      const body = await req.json();
      id = String(body.id ?? "").trim();
      if (body.nama !== undefined) updateData.nama = String(body.nama).trim();
      if (body.fontArab !== undefined) updateData.fontArab = resolveGoogleFontFamily(body.fontArab, "Amiri");
      if (body.fontTerjemah !== undefined) {
        updateData.fontTerjemah = resolveGoogleFontFamily(body.fontTerjemah, "Plus Jakarta Sans");
      }
      if (body.ukuranArab !== undefined) updateData.ukuranArab = parseFontSize(body.ukuranArab, 26, 12, 64);
      if (body.ukuranTerjemah !== undefined) updateData.ukuranTerjemah = parseFontSize(body.ukuranTerjemah, 14, 8, 36);
      if (body.ukuranReferensi !== undefined) updateData.ukuranReferensi = parseFontSize(body.ukuranReferensi, 12, 8, 28);
      if (body.warnaTeks !== undefined) updateData.warnaTeks = sanitizeColor(body.warnaTeks, "#FFFFFF");
      if (body.warnaTerjemah !== undefined) updateData.warnaTerjemah = sanitizeColor(body.warnaTerjemah, "#E5E7EB");
      if (body.overlayGelap !== undefined) updateData.overlayGelap = parseOverlay(body.overlayGelap, 0.35);
      if (body.posisiDefault !== undefined) {
        updateData.posisiDefault = ["top", "center", "bottom"].includes(body.posisiDefault)
          ? body.posisiDefault
          : "center";
      }
      if (body.layoutConfig !== undefined) {
        const parsed = parseLayoutJson(body.layoutConfig);
        if (parsed) {
          const norm = normalizeShareAyatLayout(
            parsed,
            (updateData.posisiDefault as string) ?? "center",
            {
              ukuranArab: updateData.ukuranArab as number | undefined,
              ukuranTerjemah: updateData.ukuranTerjemah as number | undefined,
              ukuranReferensi: updateData.ukuranReferensi as number | undefined,
            },
          );
          updateData.layoutConfig = norm;
          updateData.ukuranArab = norm.arab.fontSize;
          updateData.ukuranTerjemah = norm.terjemah.fontSize;
          updateData.ukuranReferensi = norm.referensi.fontSize;
        }
      }
      if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
      if (body.urutan !== undefined) updateData.urutan = parseUrutan(body.urutan, 0);
    }

    if (!id) {
      return NextResponse.json({ error: "ID template wajib diisi" }, { status: 400 });
    }

    const existing = await prisma.shareAyatTemplate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
    }

    if (newFile) {
      const uploaded = await uploadPortraitToCloudinary(newFile);
      updateData.backgroundUrl = uploaded.url;
      updateData.backgroundPublicId = uploaded.publicId;
      if (existing.backgroundPublicId) {
        await cloudinary.uploader.destroy(existing.backgroundPublicId).catch(() => {});
      }
    }

    const updated = await prisma.shareAyatTemplate.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui template";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  const hasPerm = await checkPermission("konten_share_ayat_edit");
  if (!session || !hasPerm) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    let id = url.searchParams.get("id") || "";
    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = String((body as { id?: string }).id ?? "");
    }
    if (!id) {
      return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });
    }

    const existing = await prisma.shareAyatTemplate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
    }

    if (existing.backgroundPublicId) {
      await cloudinary.uploader.destroy(existing.backgroundPublicId).catch(() => {});
    }

    await prisma.shareAyatTemplate.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Gagal menghapus template" }, { status: 500 });
  }
}
