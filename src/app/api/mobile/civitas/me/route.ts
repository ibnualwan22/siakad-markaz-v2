export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import {
  encrypt,
  getSession,
  isMaxAgeExceeded,
  SESSION_DURATION_HOURS,
  shouldRefreshToken,
} from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permission";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (isMaxAgeExceeded(session)) {
      return NextResponse.json(
        { error: "Sesi login telah habis (maksimal 7 hari). Silakan login ulang." },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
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

    const permissions = await getEffectivePermissions(user.id, user.role);

    let refreshedToken: string | null = null;
    const cookieStore = await cookies();
    const currentToken = cookieStore.get("session")?.value;
    if (currentToken && (await shouldRefreshToken(currentToken))) {
      refreshedToken = await encrypt({
        userId: user.id,
        username: user.username,
        role: user.role,
        nama: user.nama,
        kelasId: user.kelasId,
        sakan: user.sakan,
        loginAt: session.loginAt,
      });
    }

    const response = NextResponse.json({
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
      refreshedToken,
    });

    if (refreshedToken) {
      response.cookies.set("session", refreshedToken, {
        expires: new Date(Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000),
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      });
    }

    return response;
  } catch (error) {
    console.error("Civitas /me error:", error);
    return NextResponse.json({ error: "Gagal memuat profil civitas" }, { status: 500 });
  }
}
