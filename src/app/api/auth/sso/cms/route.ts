import { NextResponse } from 'next/server';
import { createHmac, randomUUID } from 'crypto';
import { getSession } from '@/lib/auth';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

// SSO SIAKAD → CMS Pusat Materi (cms.markazarabiyah.site)
// Hanya untuk akun Super Admin SIAKAD (role === "ADMIN").
// Pola identik dengan SSO Bawwabah/E-Maliyah: payload base64url + HMAC-SHA256 hex,
// berlaku 120 detik dan sekali pakai (anti-replay jti di sisi CMS).

function htmlError(title: string, message: string, status: number) {
  return new NextResponse(
    `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;background:#F3F4F6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0"><div style="background:#fff;border:1px solid #E5E7EB;border-radius:14px;padding:24px;max-width:420px"><h2 style="color:#B91C1C;margin:0 0 8px">${title}</h2><p style="color:#374151;font-size:14px;line-height:1.6;margin:0">${message}</p><p style="margin:16px 0 0;font-size:14px"><a href="/admin/dashboard">Kembali ke Dashboard SIAKAD</a></p></div></body></html>`,
    {
      status,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    },
  );
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return new NextResponse(
      `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><script>location.href="/login";</script></head><body>Mengalihkan ke halaman login…</body></html>`,
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }

  // Cek ulang ke DB agar akun yang baru dinonaktifkan atau berubah role tidak lolos
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, username: true, nama: true, role: true, isActive: true },
  });

  if (!user || !user.isActive || user.role !== 'ADMIN') {
    return htmlError(
      'Akses Ditolak',
      'CMS Pusat Materi & Game hanya dapat diakses oleh akun Super Admin (ADMIN) SIAKAD.',
      403,
    );
  }

  const secret = process.env.CMS_SSO_SECRET;
  if (!secret) {
    return htmlError(
      'SSO Belum Dikonfigurasi',
      'Variabel CMS_SSO_SECRET belum diatur di server SIAKAD.',
      500,
    );
  }

  const cmsBaseUrl = (
    process.env.CMS_URL || 'https://cms.markazarabiyah.site'
  ).replace(/\/+$/, '');

  const payload = {
    userId: user.id,
    username: user.username,
    nama: user.nama,
    role: user.role,
    aud: 'cms',
    exp: Math.floor(Date.now() / 1000) + 120,
    jti: randomUUID(),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sigHex = createHmac('sha256', secret).update(payloadB64).digest('hex');
  const targetUrl = `${cmsBaseUrl}/api/auth/sso?token=${encodeURIComponent(`${payloadB64}.${sigHex}`)}`;

  return NextResponse.redirect(targetUrl, { status: 302 });
}
