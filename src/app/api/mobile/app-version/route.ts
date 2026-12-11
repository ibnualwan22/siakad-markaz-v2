import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Endpoint publik pengecekan versi minimum aplikasi mobile (Android Play Store).
 *
 * Pasang di repo SIAKAD pada:
 *   src/app/api/mobile/app-version/route.ts
 *
 * Atur melalui environment variable (agar bisa diubah tanpa deploy ulang):
 *   MOBILE_MIN_VERSION_CODE=12
 *   MOBILE_LATEST_VERSION_CODE=12
 *   MOBILE_FORCE_UPDATE=true
 *   MOBILE_UPDATE_MESSAGE=Silakan perbarui aplikasi di Play Store.
 *   MOBILE_STORE_URL=https://play.google.com/store/apps/details?id=site.markazarabiyah.siakad
 */
export async function GET() {
  const minVersionCode = Number.parseInt(
    process.env.MOBILE_MIN_VERSION_CODE ?? '11',
    10,
  );
  const latestVersionCode = Number.parseInt(
    process.env.MOBILE_LATEST_VERSION_CODE ?? String(minVersionCode),
    10,
  );
  const forceUpdate =
    (process.env.MOBILE_FORCE_UPDATE ?? 'true').toLowerCase() !== 'false';
  const message =
    process.env.MOBILE_UPDATE_MESSAGE?.trim() ||
    'Versi baru aplikasi Markaz Arabiyah Tech tersedia di Play Store. Mohon perbarui aplikasi terlebih dahulu.';
  const storeUrl =
    process.env.MOBILE_STORE_URL?.trim() ||
    'https://play.google.com/store/apps/details?id=site.markazarabiyah.siakad';

  return NextResponse.json(
    {
      minVersionCode: Number.isFinite(minVersionCode) ? minVersionCode : 11,
      latestVersionCode: Number.isFinite(latestVersionCode)
          ? latestVersionCode
          : 11,
      forceUpdate,
      message,
      storeUrl,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    },
  );
}
