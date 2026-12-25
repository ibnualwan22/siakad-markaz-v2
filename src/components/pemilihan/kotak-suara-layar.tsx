"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Play, WifiOff } from "lucide-react";
import { durasiPengumuman } from "@/lib/kotak-suara-ceremony";
import KotakSuaraPanggung, { TAHAN_SEGEL, detikBersiap, type FasePanggung, type PaslonPanggung } from "./kotak-suara-panggung";
import styles from "./kotak-suara-panggung.module.css";

type SesiLayar = {
  id: string;
  judul: string;
  status: "DRAFT" | "BUKA" | "TUTUP";
  dibukaAt: string | null;
  rencanaTutupAt: string | null;
  ditutupAt: string | null;
  serverNow: string;
  paslonList: {
    id: string;
    nomorUrut: number;
    fotoUrl: string | null;
    santri1: { nama: string | null };
    santri2: { nama: string | null };
    _count: { suaraList: number };
  }[];
};

type Koneksi = "memuat" | "tersambung" | "terputus" | "tanpa-akses" | "tidak-ada";

const ADMIN = "/admin/lajnah/pemilihan";
const waktu = (iso: string | null) => (iso ? Date.parse(iso) : NaN);

/** Layar acara pemilihan lajnah: data asli dari server untuk panggung kotak suara. */
export default function KotakSuaraLayar({ sesiId }: { sesiId: string }) {
  const [sesi, setSesi] = useState<SesiLayar | null>(null);
  const [koneksi, setKoneksi] = useState<Koneksi>("memuat");
  const [selisih, setSelisih] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  /** Awal pengumuman menurut jam server; bisa mundur bila koneksi sempat putus. */
  const [mulaiUmum, setMulaiUmum] = useState<number | null>(null);
  const [ulangAt, setUlangAt] = useState<number | null>(null);
  const sesiRef = useRef<SesiLayar | null>(null);
  const selisihRef = useRef<number | null>(null);

  useEffect(() => {
    let selesai = false;
    let berhenti = false;
    let sibuk = false;
    let ulang = false;
    let timer: ReturnType<typeof setTimeout>;
    let permintaan: AbortController | null = null;
    let sumber: EventSource | null = null;
    let jeda = 3_000;

    const akhiri = (status: Koneksi) => {
      berhenti = true;
      sumber?.close();
      setKoneksi(status);
    };

    const terima = (data: SesiLayar, dimintaAt: number) => {
      const diterimaAt = Date.now();
      const server = Date.parse(data.serverNow);
      const terukur = Number.isFinite(server) ? server - (dimintaAt + diterimaAt) / 2 : 0;
      // Selisih kecil antarpengukuran hanya derau jaringan. Bila diikuti, hitungan
      // mundur bisa melompat balik dan bunyinya terulang.
      if (selisihRef.current === null || Math.abs(terukur - selisihRef.current) > 400) {
        selisihRef.current = terukur;
        setSelisih(terukur);
      }
      const jamServer = diterimaAt + selisihRef.current;
      if (data.status === "TUTUP") {
        const ditutup = waktu(data.ditutupAt);
        const terlambat = sesiRef.current?.status === "BUKA" && jamServer - ditutup > 2_500;
        setMulaiUmum(terlambat ? jamServer : Number.isFinite(ditutup) ? ditutup : 0);
      }
      sesiRef.current = data;
      setSesi(data);
      setNow(diterimaAt);
      const sisa = waktu(data.rencanaTutupAt) - jamServer;
      jeda = data.status === "BUKA" && sisa <= 10_000 ? 500 : 3_000;
      // Hasil akhir tidak berubah lagi, jadi pembaruan dihentikan.
      if (data.status === "TUTUP") akhiri("tersambung");
      else setKoneksi("tersambung");
    };

    const muat = async () => {
      if (selesai || berhenti) return;
      if (sibuk) {
        ulang = true;
        return;
      }
      clearTimeout(timer);
      sibuk = true;
      const kendali = new AbortController();
      permintaan = kendali;
      const batas = setTimeout(() => kendali.abort(), 10_000);
      const dimintaAt = Date.now();
      try {
        const res = await fetch(`/api/admin/pemilihan-lajnah/${encodeURIComponent(sesiId)}?untuk=layar`, { cache: "no-store", signal: kendali.signal });
        if (selesai) return;
        if (res.status === 401 || res.status === 403) return akhiri("tanpa-akses");
        if (res.status === 404) return akhiri("tidak-ada");
        if (!res.ok) throw new Error("Data belum tersedia");
        const data: SesiLayar = await res.json();
        if (selesai) return;
        if (!Array.isArray(data.paslonList)) throw new Error("Data sesi tidak lengkap");
        terima(data, dimintaAt);
      } catch {
        if (!selesai) setKoneksi((lama) => (lama === "memuat" && !sesiRef.current ? "terputus" : sesiRef.current ? "terputus" : lama));
      } finally {
        clearTimeout(batas);
        sibuk = false;
        permintaan = null;
        if (!selesai && !berhenti) {
          timer = setTimeout(muat, ulang ? 0 : jeda);
          ulang = false;
        }
      }
    };

    // Suara baru datang lewat SSE; perubahan status selalu dimuat ulang penuh.
    try {
      sumber = new EventSource(`/api/admin/pemilihan-lajnah/${encodeURIComponent(sesiId)}/stream`);
      sumber.onmessage = (event) => {
        const lama = sesiRef.current;
        if (selesai || berhenti || !lama) return;
        let data: { status?: string; rencanaTutupAt?: string | null; suara?: Record<string, number> | null };
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (data.status !== lama.status || (data.rencanaTutupAt ?? null) !== lama.rencanaTutupAt) {
          void muat();
          return;
        }
        const suara = data.suara;
        if (!suara) return;
        const baru = { ...lama, paslonList: lama.paslonList.map((p) => ({ ...p, _count: { suaraList: Math.max(p._count.suaraList, suara[p.id] ?? 0) } })) };
        sesiRef.current = baru;
        setSesi(baru);
      };
    } catch { /* pemuatan berkala tetap berjalan */ }

    // Tombol admin di tab lain pada browser yang sama membangunkan layar seketika.
    const kanal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("lajnah-election") : null;
    if (kanal) kanal.onmessage = (event) => { if (event.data?.sessionId === sesiId) void muat(); };
    const saatTampak = () => { if (!document.hidden) void muat(); };
    const saatOnline = () => void muat();
    document.addEventListener("visibilitychange", saatTampak);
    window.addEventListener("online", saatOnline);
    void muat();
    return () => {
      selesai = true;
      clearTimeout(timer);
      permintaan?.abort();
      sumber?.close();
      kanal?.close();
      document.removeEventListener("visibilitychange", saatTampak);
      window.removeEventListener("online", saatOnline);
    };
  }, [sesiId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  // Panggung 3D dibangun dari daftar ini, jadi objeknya hanya berganti bila isinya berubah.
  const kunciPaslon = JSON.stringify((sesi?.paslonList ?? []).map((p) => ({
    id: p.id, nomorUrut: p.nomorUrut, fotoUrl: p.fotoUrl, rois: p.santri1.nama ?? "—", wakil: p.santri2.nama ?? "—",
  })));
  const paslon = useMemo<PaslonPanggung[]>(() => JSON.parse(kunciPaslon), [kunciPaslon]);

  if (!sesi || koneksi === "tanpa-akses" || koneksi === "tidak-ada") {
    return (
      <main className={styles.kosong} aria-live="polite">
        {koneksi === "tanpa-akses" ? <><h1>Masuk kembali sebagai panitia</h1><p>Sesi masuk sudah berakhir atau akun ini tidak punya izin mengelola lajnah.</p><a href="/login">Masuk</a></>
          : koneksi === "tidak-ada" ? <><h1>Sesi pemilihan tidak ditemukan</h1><p>Mungkin sudah dihapus. Pilih sesi dari halaman admin.</p><a href={ADMIN}>Pilih sesi</a></>
            : koneksi === "terputus" ? <><h1>Menghubungkan layar acara</h1><p>Belum berhasil memuat data. Layar akan mencoba lagi sendiri.</p></>
              : <h1>Menyiapkan layar acara</h1>}
      </main>
    );
  }

  const suara = sesi.paslonList.map((p) => p._count.suaraList);
  const jamServer = now + selisih;
  const fase = hitungFase(sesi, jamServer, ulangAt !== null ? ulangAt : mulaiUmum);
  const usai = fase.status === "SELESAI" && sesi.status === "TUTUP"
    && fase.t >= durasiPengumuman(paslon.length, suara.reduce((a, b) => a + b, 0)) + 2_500;

  return (
    <KotakSuaraPanggung
      judul={sesi.judul}
      paslon={paslon}
      suara={suara}
      fase={fase}
      persiapan={sesi.status === "DRAFT"}
      label={koneksi === "terputus" ? <span className={styles.putus} role="status"><WifiOff size={14} /> Menghubungkan kembali</span> : null}
      tautan={<a href={ADMIN} aria-label="Kembali ke admin" title="Kembali ke admin"><ArrowLeft size={18} /></a>}
    >
      {usai && suara.some((n) => n > 0) && (
        <button type="button" className={styles.lipat} onClick={() => setUlangAt(Date.now() + selisih)}><Play size={13} /> Putar ulang pengumuman</button>
      )}
    </KotakSuaraPanggung>
  );
}

function hitungFase(sesi: SesiLayar, jamServer: number, mulaiUmum: number | null): FasePanggung {
  if (sesi.status === "DRAFT") return { status: "TUNGGU" };
  const batas = waktu(sesi.rencanaTutupAt);
  if (sesi.status === "TUTUP") {
    const ditutupPanitia = !Number.isFinite(batas) || waktu(sesi.ditutupAt) < batas;
    return { status: "SELESAI", t: Math.max(0, jamServer - (mulaiUmum ?? 0)), ditutupPanitia };
  }
  const menujuMulai = waktu(sesi.dibukaAt) - jamServer;
  if (menujuMulai > 0) return { status: "BERSIAP", detik: detikBersiap(menujuMulai) };
  if (!Number.isFinite(batas)) return { status: "MEMILIH", sisaDetik: null };
  // Waktu habis di layar, tetapi hasil menunggu penutupan resmi dari server.
  if (jamServer >= batas) return { status: "SELESAI", t: Math.min(jamServer - batas, TAHAN_SEGEL), ditutupPanitia: false };
  return { status: "MEMILIH", sisaDetik: Math.ceil((batas - jamServer) / 1000) };
}
