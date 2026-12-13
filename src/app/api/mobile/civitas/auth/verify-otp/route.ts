export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { encrypt, SESSION_DURATION_HOURS } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permission";
import { verifyOtpHash } from "@/lib/no-wa";

const MAX_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const username = String(body.username || "").trim();
    const otp = String(body.otp || "").trim();

    if (!username || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: "Username dan kode OTP 6 digit wajib diisi." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: {
        kelas: {
          select: {
            id: true,
            nama: true,
            program: { select: { id: true, nama_indo: true } },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Akun tidak ditemukan atau dinonaktifkan." },
        { status: 401 }
      );
    }

    const record = await prisma.civitasOtp.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    if (!record) {
      return NextResponse.json(
        { error: "Tidak ada permintaan OTP aktif. Silakan minta kode baru." },
        { status: 404 }
      );
    }

    if (record.attempts >= MAX_ATTEMPTS) {
      await prisma.civitasOtp.delete({ where: { id: record.id } });
      return NextResponse.json(
        { error: "Terlalu banyak percobaan OTP salah. Silakan minta kode baru." },
        { status: 429 }
      );
    }

    if (record.expiresAt.getTime() < Date.now()) {
      await prisma.civitasOtp.delete({ where: { id: record.id } });
      return NextResponse.json(
        { error: "Kode OTP sudah kedaluwarsa. Silakan minta kode baru." },
        { status: 410 }
      );
    }

    if (!verifyOtpHash(otp, record.otpHash)) {
      const updated = await prisma.civitasOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = Math.max(0, MAX_ATTEMPTS - updated.attempts);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Kode OTP salah. Sisa percobaan: ${remaining} kali.`
              : "Kode OTP salah. Silakan minta kode baru.",
        },
        { status: 401 }
      );
    }

    await prisma.civitasOtp.deleteMany({ where: { userId: user.id } });

    const payload = {
      userId: user.id,
      username: user.username,
      role: user.role,
      nama: user.nama,
      kelasId: user.kelasId,
      sakan: user.sakan,
      loginAt: Math.floor(Date.now() / 1000),
    };
    const token = await encrypt(payload);
    const permissions = await getEffectivePermissions(user.id, user.role);

    const response = NextResponse.json({
      success: true,
      token,
      user: {
        id: user.id,
        nama: user.nama,
        username: user.username,
        role: user.role,
        kelasId: user.kelasId,
        kelasNama: user.kelas?.nama || null,
        programNama: user.kelas?.program?.nama_indo || null,
        sakan: user.sakan || null,
        noHp: user.noHp || null,
        isAdmin: user.role === "ADMIN",
        permissions,
      },
    });

    response.cookies.set("session", token, {
      expires: new Date(Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000),
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Civitas verify-otp error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan sistem saat verifikasi OTP." },
      { status: 500 }
    );
  }
}
