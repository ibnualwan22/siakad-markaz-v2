"use client";

export const SYAHADAH_F4_WIDTH_MM = 330;
export const SYAHADAH_F4_HEIGHT_MM = 215;

// 330mm x 215mm @ 96dpi (exact sub-pixel CSS dimensions)
const EXACT_F4_WIDTH_PX = (SYAHADAH_F4_WIDTH_MM * 96) / 25.4; // 1247.244...
const EXACT_F4_HEIGHT_PX = (SYAHADAH_F4_HEIGHT_MM * 96) / 25.4; // 812.598...
const FALLBACK_F4_WIDTH_PX = Math.round(EXACT_F4_WIDTH_PX); // 1247
const FALLBACK_F4_HEIGHT_PX = Math.round(EXACT_F4_HEIGHT_PX); // 813

const dataUrlCache = new Map<string, string>();
let embeddedFontsCssPromise: Promise<string> | null = null;

export function sanitizeFileName(raw: string, fallback = "syahadah"): string {
  const cleaned = raw
    .normalize("NFKD")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 90);
  return cleaned || fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Gagal membaca blob gambar"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Gagal membaca blob"));
    reader.readAsDataURL(blob);
  });
}

async function resolveAssetToDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;

  const cached = dataUrlCache.get(url);
  if (cached) return cached;

  try {
    const absUrl = new URL(url, window.location.href).href;
    const absCached = dataUrlCache.get(absUrl);
    if (absCached) {
      dataUrlCache.set(url, absCached);
      return absCached;
    }
    const res = await fetch(absUrl, { mode: "cors", credentials: "same-origin" });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    dataUrlCache.set(url, dataUrl);
    dataUrlCache.set(absUrl, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Ambil & inline Google Fonts (Amiri, Scheherazade New) sebagai data URI agar
 * rendering SVG <foreignObject> tetap memakai font Arab yang sama di OS non-Windows
 * (di Windows, font sistem "Traditional Arabic" otomatis terbaca langsung).
 */
async function getEmbeddedGoogleFontsCss(): Promise<string> {
  if (embeddedFontsCssPromise) return embeddedFontsCssPromise;

  embeddedFontsCssPromise = (async () => {
    try {
      const fontLinks = Array.from(
        document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]')
      ) as HTMLLinkElement[];

      const cssChunks: string[] = [];
      for (const link of fontLinks) {
        if (!link.href) continue;
        // Hanya inline stylesheet yang memuat font Arab syahadah
        if (!/Amiri|Scheherazade/i.test(link.href)) continue;
        const res = await fetch(link.href, { mode: "cors" });
        if (!res.ok) continue;
        let cssText = await res.text();

        const urlMatches = Array.from(cssText.matchAll(/url\((['"]?)(https?:\/\/[^)'"]+)\1\)/g));
        const uniqueFontUrls = Array.from(new Set(urlMatches.map((m) => m[2])));
        const fontMap = new Map<string, string>();

        await Promise.all(
          uniqueFontUrls.map(async (fontUrl) => {
            const dataUrl = await resolveAssetToDataUrl(fontUrl);
            if (dataUrl) fontMap.set(fontUrl, dataUrl);
          })
        );

        for (const [fontUrl, dataUrl] of fontMap.entries()) {
          cssText = cssText.split(fontUrl).join(dataUrl);
        }
        cssChunks.push(cssText);
      }
      return cssChunks.join("\n");
    } catch {
      return "";
    }
  })();

  return embeddedFontsCssPromise;
}

async function waitForImagesInElement(el: HTMLElement): Promise<void> {
  const imgs = Array.from(el.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        setTimeout(done, 4000);
      });
    })
  );
}

async function preloadElementAssets(el: HTMLElement): Promise<{
  resolved: Map<string, string>;
  allResolved: boolean;
}> {
  const urls = new Set<string>();
  el.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src");
    if (src) urls.add(src);
  });
  el.querySelectorAll("svg image").forEach((svgImg) => {
    const href =
      svgImg.getAttribute("href") ||
      svgImg.getAttribute("xlink:href") ||
      svgImg.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (href) urls.add(href);
  });

  const resolved = new Map<string, string>();
  let allResolved = true;

  await Promise.all(
    Array.from(urls).map(async (u) => {
      const dataUrl = await resolveAssetToDataUrl(u);
      if (dataUrl) {
        resolved.set(u, dataUrl);
      } else {
        allResolved = false;
      }
    })
  );

  return { resolved, allResolved };
}

/**
 * Preflight minimal yang menyamai Tailwind CSS v4 (khususnya line-height: 1.5,
 * margin/padding reset, table border-collapse, dan display: block pada img/svg)
 * agar posisi teks, tabel, stempel, dan tanda tangan 100% identik dengan preview browser.
 */
function buildExportBaseCss(embeddedFontsCss = ""): string {
  return `
    ${embeddedFontsCss}
    *, ::after, ::before {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 0 solid;
    }
    html, body, .syahadah-export-host {
      margin: 0 !important;
      padding: 0 !important;
      width: ${SYAHADAH_F4_WIDTH_MM}mm !important;
      height: ${SYAHADAH_F4_HEIGHT_MM}mm !important;
      overflow: hidden !important;
      background: #ffffff !important;
      color: #1E2938;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    b, strong { font-weight: bolder; }
    table { text-indent: 0; border-color: inherit; border-collapse: collapse; }
    img, svg { display: block; vertical-align: middle; max-width: none; }
    .editor-crosshair { display: none !important; }
    .syahadah-element,
    .syahadah-element:hover,
    .syahadah-element.selected {
      outline: none !important;
      outline-offset: 0 !important;
      cursor: default !important;
    }
    .syahadah-element.selected::after { display: none !important; }
  `;
}

function sanitizeClonedDocNode(
  clonedEl: HTMLElement,
  assetMap: Map<string, string>
) {
  clonedEl.style.position = "relative";
  clonedEl.style.top = "0";
  clonedEl.style.left = "0";
  clonedEl.style.width = `${SYAHADAH_F4_WIDTH_MM}mm`;
  clonedEl.style.height = `${SYAHADAH_F4_HEIGHT_MM}mm`;
  clonedEl.style.margin = "0";
  clonedEl.style.padding = "0";
  clonedEl.style.transform = "none";
  clonedEl.style.boxShadow = "none";
  clonedEl.style.overflow = "hidden";

  clonedEl.querySelectorAll(".editor-crosshair").forEach((node) => node.remove());
  clonedEl.querySelectorAll(".selected").forEach((node) => node.classList.remove("selected"));

  clonedEl.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src") || "";
    const dataUrl = assetMap.get(src);
    if (dataUrl) {
      img.setAttribute("src", dataUrl);
    } else if (src.startsWith("http://") || src.startsWith("https://")) {
      img.setAttribute("crossorigin", "anonymous");
    }
  });

  clonedEl.querySelectorAll("svg").forEach((svg) => {
    if (!svg.getAttribute("xmlns")) {
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    }
    if (!svg.getAttribute("xmlns:xlink")) {
      svg.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    }
  });

  clonedEl.querySelectorAll("svg image").forEach((svgImg) => {
    const href =
      svgImg.getAttribute("href") ||
      svgImg.getAttribute("xlink:href") ||
      svgImg.getAttributeNS("http://www.w3.org/1999/xlink", "href") ||
      "";
    const dataUrl = assetMap.get(href);
    if (dataUrl) {
      svgImg.setAttribute("href", dataUrl);
      svgImg.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", dataUrl);
    }
  });
}

/**
 * Render primer menggunakan SVG <foreignObject> bawaan browser (Blink/HarfBuzz).
 * Menghindari bug pergeseran baseline teks Arab & isi sel tabel milik html2canvas,
 * sehingga hasil PNG/PDF 100% persis seperti tampilan di halaman Atur Layout.
 */
async function captureViaForeignObject(
  docEl: HTMLElement,
  assetMap: Map<string, string>,
  scale: number
): Promise<HTMLCanvasElement> {
  const cssW = EXACT_F4_WIDTH_PX;
  const cssH = EXACT_F4_HEIGHT_PX;
  const outW = Math.round(cssW * scale);
  const outH = Math.round(cssH * scale);

  const embeddedFontsCss = await getEmbeddedGoogleFontsCss();

  const host = document.createElement("div");
  host.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  host.className = "syahadah-export-host";

  const styleEl = document.createElement("style");
  styleEl.textContent = buildExportBaseCss(embeddedFontsCss);
  host.appendChild(styleEl);

  const clonedEl = docEl.cloneNode(true) as HTMLElement;
  sanitizeClonedDocNode(clonedEl, assetMap);
  host.appendChild(clonedEl);

  const serializedXhtml = new XMLSerializer().serializeToString(host);
  const svgMarkup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${cssW.toFixed(3)} ${cssH.toFixed(3)}">` +
    `<foreignObject x="0" y="0" width="${cssW.toFixed(3)}" height="${cssH.toFixed(3)}">${serializedXhtml}</foreignObject>` +
    `</svg>`;

  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const svgDataUrl = await blobToDataUrl(svgBlob);

  const img = new Image();
  img.decoding = "sync";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("SVG foreignObject gagal dimuat"));
    img.src = svgDataUrl;
  });

  if (typeof img.decode === "function") {
    try {
      await img.decode();
    } catch {
      // lanjutkan dengan onload
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context tidak tersedia");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  // Pastikan canvas tidak tainted sebelum dikembalikan
  canvas.toDataURL("image/jpeg", 0.1);
  return canvas;
}

/** Fallback html2canvas bila ada gambar remote tanpa header CORS. */
async function captureViaHtml2Canvas(
  docEl: HTMLElement,
  assetMap: Map<string, string>,
  scale: number
): Promise<HTMLCanvasElement> {
  const targetW = docEl.offsetWidth || FALLBACK_F4_WIDTH_PX;
  const targetH = docEl.offsetHeight || FALLBACK_F4_HEIGHT_PX;
  const { default: html2canvas } = await import("html2canvas");

  return html2canvas(docEl, {
    scale,
    useCORS: true,
    allowTaint: false,
    backgroundColor: "#ffffff",
    logging: false,
    width: targetW,
    height: targetH,
    windowWidth: targetW,
    windowHeight: targetH,
    x: 0,
    y: 0,
    scrollX: 0,
    scrollY: 0,
    onclone: (clonedDoc: Document, clonedEl: HTMLElement) => {
      clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
        const href = link.getAttribute("href") || "";
        if (!href.includes("fonts.googleapis.com")) {
          link.remove();
        }
      });
      clonedDoc.querySelectorAll("style").forEach((s) => s.remove());

      const resetStyle = clonedDoc.createElement("style");
      resetStyle.textContent = buildExportBaseCss();
      clonedDoc.head.appendChild(resetStyle);

      sanitizeClonedDocNode(clonedEl, assetMap);
      clonedDoc.body.replaceChildren(clonedEl);
    },
  });
}

/**
 * Tangkap satu elemen `.doc-syahadah` (330mm x 215mm) menjadi Canvas tajam
 * persis sesuai layout editor tanpa terpengaruh scroll, scale layar, atau pergeseran baseline font Arab.
 */
export async function captureSyahadahCanvas(
  docEl: HTMLElement,
  scale = 3
): Promise<HTMLCanvasElement> {
  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {
    // abaikan
  }

  await waitForImagesInElement(docEl);
  const { resolved: assetMap, allResolved } = await preloadElementAssets(docEl);

  if (allResolved) {
    try {
      return await captureViaForeignObject(docEl, assetMap, scale);
    } catch (err) {
      console.warn("SVG foreignObject capture fallback to html2canvas:", err);
    }
  }

  return captureViaHtml2Canvas(docEl, assetMap, scale);
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error("Gagal mengonversi syahadah ke PNG."));
        return;
      }
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, "image/png");
  });
}

// ─── Minimal zero-dependency ZIP (STORE method) untuk paket batch PNG ─────────
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE — PNG already compressed)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number
    cv.setUint16(36, 0, true); // Internal attrs
    cv.setUint32(38, 0, true); // External attrs
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((p) => p.buffer as ArrayBuffer),
    ...centralParts.map((p) => p.buffer as ArrayBuffer),
    eocd.buffer as ArrayBuffer,
  ];
  return new Blob(blobParts, { type: "application/zip" });
}

// ─── Public Export Functions ──────────────────────────────────────────────────

/** Unduh 1 syahadah sebagai PNG resolusi tinggi proporsi F4 (330mm x 215mm). */
export async function downloadSyahadahPng(
  docEl: HTMLElement,
  filenameBase: string,
  scale = 3
): Promise<void> {
  const canvas = await captureSyahadahCanvas(docEl, scale);
  const bytes = await canvasToPngBytes(canvas);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "image/png" });
  triggerBlobDownload(blob, `${sanitizeFileName(filenameBase)}.png`);
}

/** Unduh 1 syahadah sebagai PDF ukuran tepat F4 Landscape (330mm x 215mm). */
export async function downloadSyahadahPdf(
  docEl: HTMLElement,
  filenameBase: string,
  scale = 3
): Promise<void> {
  const [canvas, { jsPDF }] = await Promise.all([
    captureSyahadahCanvas(docEl, scale),
    import("jspdf"),
  ]);

  const imgData = canvas.toDataURL("image/jpeg", 0.98);
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: [SYAHADAH_F4_WIDTH_MM, SYAHADAH_F4_HEIGHT_MM],
    compress: true,
  });

  pdf.addImage(imgData, "JPEG", 0, 0, SYAHADAH_F4_WIDTH_MM, SYAHADAH_F4_HEIGHT_MM);
  pdf.save(`${sanitizeFileName(filenameBase)}.pdf`);
}

/** Unduh banyak syahadah ke dalam 1 file PDF multi-halaman F4 Landscape (330mm x 215mm). */
export async function downloadBatchSyahadahPdf(
  items: Array<{ el: HTMLElement; label: string }>,
  filenameBase: string,
  onProgress?: (current: number, total: number, label: string) => void
): Promise<void> {
  if (items.length === 0) return;

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: [SYAHADAH_F4_WIDTH_MM, SYAHADAH_F4_HEIGHT_MM],
    compress: true,
  });

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    onProgress?.(i + 1, items.length, item.label);
    // Beri jeda 1 tick agar UI progress tetap responsif
    await new Promise((r) => setTimeout(r, 20));

    const canvas = await captureSyahadahCanvas(item.el, 2);
    const imgData = canvas.toDataURL("image/jpeg", 0.96);

    if (i > 0) {
      pdf.addPage([SYAHADAH_F4_WIDTH_MM, SYAHADAH_F4_HEIGHT_MM], "landscape");
    }
    pdf.addImage(imgData, "JPEG", 0, 0, SYAHADAH_F4_WIDTH_MM, SYAHADAH_F4_HEIGHT_MM);
  }

  pdf.save(`${sanitizeFileName(filenameBase)}.pdf`);
}

/** Unduh banyak syahadah sebagai PNG resolusi tinggi yang dikemas ke 1 file ZIP. */
export async function downloadBatchSyahadahPngZip(
  items: Array<{ el: HTMLElement; filenameBase: string; label: string }>,
  zipFilenameBase: string,
  onProgress?: (current: number, total: number, label: string) => void
): Promise<void> {
  if (items.length === 0) return;

  const usedNames = new Set<string>();
  const zipEntries: Array<{ name: string; data: Uint8Array }> = [];
  const padWidth = Math.max(2, String(items.length).length);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    onProgress?.(i + 1, items.length, item.label);
    await new Promise((r) => setTimeout(r, 20));

    const canvas = await captureSyahadahCanvas(item.el, 2);
    const bytes = await canvasToPngBytes(canvas);

    const prefix = String(i + 1).padStart(padWidth, "0");
    const base = `${prefix}-${sanitizeFileName(item.filenameBase)}`;
    let candidate = `${base}.png`;
    let dup = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}-${dup}.png`;
      dup++;
    }
    usedNames.add(candidate);

    zipEntries.push({ name: candidate, data: bytes });
  }

  const zipBlob = buildZipBlob(zipEntries);
  triggerBlobDownload(zipBlob, `${sanitizeFileName(zipFilenameBase)}-PNG.zip`);
}
