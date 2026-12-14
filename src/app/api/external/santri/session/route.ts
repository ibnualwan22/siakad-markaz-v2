import { NextResponse } from 'next/server';
import {
  decryptSantriSession,
  encryptSantriSession,
} from '@/lib/santri-token';
import { getActiveSantriProgramInfo } from '@/lib/santri-active-program';

// Endpoint internal untuk Mufrodatuna (/game):
// - Mode `token`: memverifikasi cookie `santri-session` dari SIAKAD (SSO mulus)
// - Mode `nis`: memvalidasi login manual santri lewat NIS dan menerbitkan `sessionToken`
// Keduanya mengembalikan data santri beserta Program periode aktif dan status Akbarnas (Bulan 1 / 2).

function validateApiKey(request: Request): boolean {
  const apiKey = request.headers.get('x-api-key');
  const envApiKey = process.env.EXTERNAL_API_KEY;
  return !!envApiKey && apiKey === envApiKey;
}

export async function POST(request: Request) {
  if (!validateApiKey(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const nis = typeof body?.nis === 'string' ? body.nis.trim() : '';

    let santriId = '';
    let issueSessionToken = false;

    if (token) {
      const payload = await decryptSantriSession(token);
      if (!payload) {
        return NextResponse.json(
          { success: false, error: 'Sesi santri tidak valid atau kedaluwarsa' },
          { status: 401 },
        );
      }
      santriId = payload.santriId;
    } else if (nis) {
      santriId = nis;
      issueSessionToken = true;
    } else {
      return NextResponse.json(
        { error: 'Token sesi atau NIS wajib diisi' },
        { status: 400 },
      );
    }

    const info = await getActiveSantriProgramInfo(santriId);
    if (!info) {
      return NextResponse.json(
        {
          success: false,
          error:
            'NIS tidak ditemukan. Pastikan NIS yang dimasukkan sudah benar.',
        },
        { status: 404 },
      );
    }

    const sessionToken = issueSessionToken
      ? await encryptSantriSession({
          santriId: info.santriId,
          nama: info.nama,
          isAktif: info.isAktif,
        })
      : undefined;

    return NextResponse.json({
      success: true,
      data: info,
      ...(sessionToken ? { sessionToken } : {}),
    });
  } catch (error) {
    console.error('Error verifying external santri session:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan sistem' },
      { status: 500 },
    );
  }
}
