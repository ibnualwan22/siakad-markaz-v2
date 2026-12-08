// Pages API runs the existing print components with React DOM's server renderer.
// The phone receives inert print markup only; no website scripts or admin editor.
import fs from 'node:fs';
import path from 'node:path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { renderToStaticMarkup } from 'react-dom/server';
import prisma from '@/lib/prisma';
import { decryptSantriSession } from '@/lib/santri-token';
import { getSantriTranskrip } from '@/lib/santri-transkrip';
import { getSantriOverview } from '@/lib/santri-overview';
import { getCertificateData } from '@/lib/app-data';
import { getLayoutForRiwayat, getMusyarokahLayoutForRiwayat } from '@/lib/syahadah-layout';
import { getOfflinePrintData } from '@/lib/syahadah-offline-data';
import { OFFLINE_STAGE_H_MM, OFFLINE_STAGE_W_MM } from '@/lib/syahadah-offline';
import { STAGE_H_MM, STAGE_W_MM } from '@/lib/template-layout';
import { TranskripDocument } from '@/components/admin/transkrip-document';
import { SyahadahDocument } from '@/components/syahadah-document';
import { SyahadahTuratsDocument } from '@/components/syahadah-turats-document';
import SyahadahOfflineStage, { OFFLINE_PRINT_CSS } from '@/components/cetak/SyahadahOfflineStage';
import { TemplateStage } from '@/components/cetak/TemplateStage';
import { defaultFieldPositions, formatJuzTeks, formatPeriodeArab } from '@/lib/nadi-hufadz';
import {
  defaultFieldPositions as tadribDefaultPositions,
  resolveTadribFununMinHadir,
  templateProgramKey,
} from '@/lib/tadrib-funun';

let cachedXbTabrizCss: string | null = null;
function getXbTabrizCss(): string {
  if (cachedXbTabrizCss !== null) return cachedXbTabrizCss;
  try {
    cachedXbTabrizCss = fs.readFileSync(
      path.join(process.cwd(), 'src/components/cetak/xb-tabriz.css'),
      'utf8',
    );
  } catch {
    cachedXbTabrizCss = '';
  }
  return cachedXbTabrizCss;
}

const PRINT_UTILS_CSS = `
  @page { margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; color: #000; background: #fff; font-family: 'Inter', system-ui, -apple-system, sans-serif; }
  p { margin: 0; }
  .print-hidden, .no-print { display: none !important; }
  .container-syahadah { display: block !important; width: auto !important; margin: 0 !important; }
  .doc-syahadah { transform: none !important; margin: 0 !important; box-shadow: none !important; }
  .offline-print-reset { margin: 0 !important; padding: 0 !important; }
  .relative { position: relative; }
  .absolute { position: absolute; }
  .inset-0 { top: 0; right: 0; bottom: 0; left: 0; }
  .block { display: block; }
  .flex { display: flex; }
  .flex-col { flex-direction: column; }
  .items-center { align-items: center; }
  .justify-center { justify-content: center; }
  .justify-end { justify-content: flex-end; }
  .overflow-hidden { overflow: hidden; }
  .bg-white { background-color: #ffffff; }
  .w-full { width: 100%; }
  .h-full { height: 100%; }
  .h-auto { height: auto; }
  .object-fill { object-fit: fill; }
  .object-contain { object-fit: contain; }
  .mx-auto { margin-left: auto; margin-right: auto; }
  .text-black { color: #000000; }
  .text-center { text-align: center; }
  .text-left { text-align: left; }
  .text-right { text-align: right; }
  .font-bold { font-weight: 700; }
  .font-black { font-weight: 900; }
  .font-normal { font-weight: 400; }
  .uppercase { text-transform: uppercase; }
  .underline { text-decoration: underline; }
  .tracking-widest { letter-spacing: 0.1em; }
  .grid { display: grid; }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .gap-4 { gap: 1rem; }
  .p-2 { padding: 0.5rem; }
  .p-3 { padding: 0.75rem; }
  .p-4 { padding: 1rem; }
  .pl-5 { padding-left: 1.25rem; }
  .mb-2 { margin-bottom: 0.5rem; }
  .mb-6 { margin-bottom: 1.5rem; }
  .mb-8 { margin-bottom: 2rem; }
  .mt-2 { margin-top: 0.5rem; }
  .mt-8 { margin-top: 2rem; }
  .mt-16 { margin-top: 4rem; }
  .w-64 { width: 16rem; }
  .h-24 { height: 6rem; }
  .text-2xl { font-size: 1.5rem; line-height: 2rem; }
  .text-xl { font-size: 1.25rem; line-height: 1.75rem; }
  .text-lg { font-size: 1.125rem; line-height: 1.75rem; }
  .text-base { font-size: 1rem; line-height: 1.5rem; }
  .text-sm { font-size: 0.875rem; line-height: 1.25rem; }
  .text-xs { font-size: 0.75rem; line-height: 1rem; }
  .text-\\[9px\\] { font-size: 9px; }
  .text-slate-900 { color: #0f172a; }
  .text-slate-800 { color: #1e293b; }
  .text-slate-700 { color: #334155; }
  .text-slate-600 { color: #475569; }
  .text-emerald-700 { color: #047857; }
  .text-emerald-800 { color: #065f46; }
  .text-rose-600 { color: #e11d48; }
  .bg-slate-50 { background-color: #f8fafc; }
  .bg-slate-100 { background-color: #f1f5f9; }
  .bg-amber-50\\/50 { background-color: rgba(255, 251, 235, 0.5); }
  .bg-amber-100\\/50 { background-color: rgba(254, 243, 199, 0.5); }
  .bg-emerald-50 { background-color: #ecfdf5; }
  .bg-emerald-50\\/30 { background-color: rgba(236, 253, 245, 0.3); }
  .bg-emerald-100 { background-color: #d1fae5; }
  .border { border: 1px solid #000; }
  .border-black { border-color: #000; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 4px 6px; }
  ul.list-disc { list-style-type: disc; margin: 0; }
  .space-y-1 > * + * { margin-top: 0.25rem; }
`;

const AUTOFIT_SCRIPT = `<script>
(function(){
  function fit() {
    document.querySelectorAll('.doc-syahadah span[style*="white-space:nowrap"]').forEach(function(el){
      var p = el.parentElement;
      if (!p || !p.clientWidth || !el.scrollWidth) return;
      if (el.scrollWidth > p.clientWidth) {
        var cur = parseFloat(getComputedStyle(el).fontSize) || 32;
        var ratio = Math.max(0.5, p.clientWidth / el.scrollWidth);
        el.style.fontSize = (cur * ratio) + 'px';
      }
    });
    document.querySelectorAll('.template-stage div[style*="white-space:nowrap"]').forEach(function(el){
      if (!el.clientWidth || !el.scrollWidth) return;
      if (el.scrollWidth > el.clientWidth) {
        var cur = parseFloat(getComputedStyle(el).fontSize) || 28;
        var ratio = Math.max(0.4, el.clientWidth / el.scrollWidth);
        el.style.fontSize = (cur * ratio) + 'px';
      }
    });
  }
  fit();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fit);
  }
})();
</script>`;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).end();

  const s = await decryptSantriSession(req.cookies['santri-session'] || '');
  if (!s) return res.status(401).json({ error: 'Silakan masuk.' });

  const { jenis, id } = req.query;
  if (typeof id !== 'string' || typeof jenis !== 'string') return res.status(400).end();

  const missing = () => res.status(404).json({ error: 'Dokumen belum tersedia.' });
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers.host || 'siakad.markazarabiyah.site');
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || `${proto}://${host}`;

  let content: React.ReactElement;
  let width = 210;
  let height = 297;
  let extraCss = '';

  if (jenis === 'transkrip') {
    const d = await getSantriTranskrip(id, s.santriId);
    if (!d) return missing();
    content = <TranskripDocument {...d} staticPrint />;
    width = 210;
    height = 297;
    extraCss = '@page { size: A4 portrait; margin: 10mm; }';
  } else if (jenis === 'syahadah') {
    const me = await (await getSantriOverview(s.santriId)).json();
    if (
      !me.riwayat?.some(
        (r: { id: string; canDownloadSyahadah: boolean }) =>
          r.id === id && r.canDownloadSyahadah,
      )
    ) {
      return missing();
    }
    const d = await getCertificateData(id);
    if (!d || d.status === 'TIDAK_LULUS' || !d.program) return missing();
    const layout = await (
      d.status === 'MUSYAROKAH' ? getMusyarokahLayoutForRiwayat : getLayoutForRiwayat
    )(id, d.program.id);
    const Doc = d.program.kategori === 'TURATS' ? SyahadahTuratsDocument : SyahadahDocument;
    content = (
      <Doc
        data={d as Parameters<typeof Doc>[0]['data']}
        layout={layout}
        qrUrl={`${origin}/ijazah/${encodeURIComponent(id)}`}
      />
    );
    width = 330;
    height = 215;
    extraCss = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
  } else if (jenis === 'syahadah-offline') {
    const me = await (await getSantriOverview(s.santriId)).json();
    if (
      !me.riwayat?.some(
        (r: { id: string; canDownloadSyahadahOffline?: boolean }) =>
          r.id === id && r.canDownloadSyahadahOffline,
      )
    ) {
      return missing();
    }
    const hufadzType = req.query.jenis === 'tahfidz' ? 'tahfidz' : 'program';
    const data = await getOfflinePrintData(id, { hufadzType });
    if (!data) return missing();
    width = OFFLINE_STAGE_W_MM;
    height = OFFLINE_STAGE_H_MM;
    extraCss = `${getXbTabrizCss()}\n${OFFLINE_PRINT_CSS}\n@page { size: ${width}mm ${height}mm; margin: 0; }`;
    content = (
      <SyahadahOfflineStage
        texts={data.texts}
        qrDataUrl={data.qrDataUrl}
        qrUrl={data.qrUrl}
        template={data.template}
        signatureUrl={data.signatureUrl}
        isMusyarokah={data.isMusyarokah}
        isHufadz={data.isHufadz}
        showBackground
        hideBackgroundOnPrint={false}
        applyOffset={false}
        showQrPlaceholder={false}
        slotCount={data.slotCount ?? 12}
      />
    );
  } else if (jenis === 'nadi') {
    const p = await prisma.nadiHufadzPeserta.findFirst({
      where: { id, santriId: s.santriId },
      include: {
        santri: { select: { nama: true } },
        setoran: { orderBy: { pertemuanKe: 'asc' }, select: { tanggal: true } },
        tasmi: true,
      },
    });
    if (!p?.tasmi) return missing();
    const t = await prisma.templateCetak.findUnique({ where: { programKey: 'nadi-hufadz' } });
    const tglDari = p.setoran[0]?.tanggal.toISOString().slice(0, 10) ?? p.tasmi.tanggal.toISOString().slice(0, 10);
    const tglSampai = p.tasmi.tanggal.toISOString().slice(0, 10);
    width = STAGE_W_MM;
    height = STAGE_H_MM;
    extraCss = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
    content = (
      <TemplateStage
        programKey="nadi-hufadz"
        backgroundUrl={t?.backgroundUrl || null}
        fieldPositions={(t?.fieldPositions as Record<string, unknown>) || defaultFieldPositions()}
        texts={{
          nama: p.santri.nama || '-',
          juz: formatJuzTeks(p.tasmi.juzTeks),
          predikat: p.tasmi.predikat,
          periode: formatPeriodeArab(tglDari, tglSampai),
        }}
      />
    );
  } else if (jenis === 'tadrib-funun') {
    const p = await prisma.tadribFununPeserta.findUnique({
      where: { id },
      include: {
        santri: { select: { nama: true } },
        jenis: { select: { id: true, nama: true, minHadir: true } },
        hadir: { orderBy: { pertemuanKe: 'asc' }, select: { tanggal: true } },
      },
    });
    if (
      !p ||
      p.santriId !== s.santriId ||
      !p.syahadahDiterbitkanAt ||
      p.hadir.length < resolveTadribFununMinHadir(p.jenis.minHadir)
    ) {
      return missing();
    }
    const programKey = templateProgramKey(p.jenis.id);
    const t = await prisma.templateCetak.findUnique({ where: { programKey } });
    const tglDari = p.hadir.length
      ? p.hadir[0].tanggal.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const tglSampai = p.hadir.length
      ? p.hadir[p.hadir.length - 1].tanggal.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    width = STAGE_W_MM;
    height = STAGE_H_MM;
    extraCss = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
    content = (
      <TemplateStage
        programKey={programKey}
        backgroundUrl={t?.backgroundUrl || null}
        fieldPositions={(t?.fieldPositions as Record<string, unknown>) || tadribDefaultPositions()}
        texts={{
          nama: p.santri.nama || '-',
          periode: formatPeriodeArab(tglDari, tglSampai),
        }}
      />
    );
  } else {
    return missing();
  }

  const markup = renderToStaticMarkup(content);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<base href="${origin}/">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Inter:wght@400;500;600;700;800;900&family=Poppins:wght@400;500;600;700;800&family=Scheherazade+New:wght@400;700&display=swap" rel="stylesheet">
<style>${PRINT_UTILS_CSS}\n${extraCss}</style>
</head>
<body>${markup}${AUTOFIT_SCRIPT}</body>
</html>`;

  return res.json({ html, width, height });
}
