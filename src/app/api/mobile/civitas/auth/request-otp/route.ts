export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { generateOtp, hashOtp, maskWa, normalizeWa } from "@/lib/no-wa";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

const OTP_TTL_MIN = 5;
const RESEND_COOLDOWN_SEC = 60;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_TIME_MS = 5 * 60 * 1000;

const rateLimitMap = new Map<string, { count: number; expiresAt: number }>();

function recordFailedAttempt(ip: string, now: number) {
  if (ip === "unknown") return;
  const data = rateLimitMap.get(ip);
  if (data) {
    data.count += 1;
    data.expiresAt = now + LOCKOUT_TIME_MS;
    rateLimitMap.set(ip, data);
  } else {
    rateLimitMap.set(ip, { count: 1, expiresAt: now + LOCKOUT_TIME_MS });
  }
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for") || "unknown";
    const now = Date.now();

    const rateData = rateLimitMap.get(ip);
    if (rateData) {
      if (now > rateData.expiresAt) {
        rateLimitMap.delete(ip);
      } else if (rateData.count >= MAX_FAILED_ATTEMPTS) {
        const remainingMinutes = Math.ceil((rateData.expiresAt - now) / 60000);
        return NextResponse.json(
          { error: `Terlalu banyak percobaan. Silakan coba lagi dalam ${remainingMinutes} menit.` },
          { status: 429 }
        );
      }
    }

    const body = await request.json().catch(() => ({}));
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        nama: true,
        username: true,
        passwordHash: true,
        role: true,
        noHp: true,
        isActive: true,
      },
    });

    if (!user) {
      recordFailedAttempt(ip, now);
      return NextResponse.json({ error: "Username tidak ditemukan." }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Akun civitas dinonaktifkan. Silakan hubungi admin." },
        { status: 403 }
      );
    }

    const isMatch = await verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      recordFailedAttempt(ip, now);
      return NextResponse.json({ error: "Password salah." }, { status: 401 });
    }

    rateLimitMap.delete(ip);

    const normalizedHp = normalizeWa(user.noHp || "");
    if (!normalizedHp) {
      return NextResponse.json(
        {
          error:
            "Nomor WhatsApp belum terdaftar atau tidak valid pada akun SIAKAD Anda. Silakan hubungi Admin untuk melengkapi nomor HP.",
        },
        { status: 400 }
      );
    }

    // Cooldown pengiriman ulang OTP
    const latestOtp = await prisma.civitasOtp.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    if (latestOtp) {
      const elapsedSec = Math.floor((now - latestOtp.createdAt.getTime()) / 1000);
      if (elapsedSec < RESEND_COOLDOWN_SEC) {
        const waitSec = RESEND_COOLDOWN_SEC - elapsedSec;
        return NextResponse.json(
          {
            error: `Tunggu ${waitSec} detik sebelum meminta kode OTP baru.`,
            retryAfterSeconds: waitSec,
          },
          { status: 429 }
        );
      }
    }

    const otp = generateOtp();
    const expiresAt = new Date(now + OTP_TTL_MIN * 60 * 1000);

    await prisma.civitasOtp.deleteMany({ where: { userId: user.id } });
    await prisma.civitasOtp.create({
      data: {
        userId: user.id,
        noHp: normalizedHp,
        otpHash: hashOtp(otp),
        expiresAt,
      },
    });

    const sessionId2 = process.env.WA_SESSION_ID2;
    const message =
      `Kode OTP Login Civitas *SIAKAD Markaz Arabiyah*:\n\n` +
      `*${otp}*\n\n` +
      `Berlaku ${OTP_TTL_MIN} menit. Jangan berikan kode ini kepada siapapun.`;

    const sendRes = await sendWhatsAppMessage(normalizedHp, message, sessionId2 || null);
    if (!sendRes.success) {
      await prisma.civitasOtp.deleteMany({ where: { userId: user.id } });
      return NextResponse.json(
        {
          error: `Gagal mengirim OTP WhatsApp (${sendRes.detail || "gangguan layanan WA"}). Coba lagi beberapa saat.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      maskedPhone: maskWa(normalizedHp),
      expiresInMinutes: OTP_TTL_MIN,
      cooldownSeconds: RESEND_COOLDOWN_SEC,
      message: `Kode OTP telah dikirim ke WhatsApp ${maskWa(normalizedHp)}.`,
    });
  } catch (error) {
    console.error("Civitas request-otp error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan sistem saat mengirim OTP." },
      { status: 500 }
    );
  }
}
