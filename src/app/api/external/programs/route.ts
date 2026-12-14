import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

// Endpoint internal untuk aplikasi eksternal (CMS Materi & Game):
// daftar master Program SIAKAD agar pemetaan program dipilih langsung dari data SIAKAD.
// Dijaga API key yang sama dengan /api/external/* lainnya.

function validateApiKey(request: Request): boolean {
  const apiKey = request.headers.get('x-api-key');
  const envApiKey = process.env.EXTERNAL_API_KEY;
  return !!envApiKey && apiKey === envApiKey;
}

export async function GET(request: Request) {
  if (!validateApiKey(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const programs = await prisma.program.findMany({
      orderBy: [{ kategori: 'asc' }, { nama_indo: 'asc' }],
      select: {
        id: true,
        nama_indo: true,
        nama_arab: true,
        kategori: true,
        durasiBulan: true,
      },
    });

    const data = programs.map((p) => ({
      id: p.id,
      nama_indo: p.nama_indo,
      nama_arab: p.nama_arab,
      kategori: p.kategori,
      durasiBulan: p.durasiBulan,
      isAkbarnas:
        p.nama_indo.toLowerCase().includes('akbarnas') || p.durasiBulan > 1,
    }));

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Error fetching external program list:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan sistem' },
      { status: 500 },
    );
  }
}
