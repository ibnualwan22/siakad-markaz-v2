"use client";

import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Expand, MonitorPlay, Volume2, VolumeX } from "lucide-react";
import { DURASI, angkaTerbuka, hitungNaik, tahapPengumuman, urutkanHasil, type Tahap } from "@/lib/kotak-suara-ceremony";
import { buatBunyi, type Bunyi } from "./kotak-suara-bunyi";
import type { KotakSuaraScene, TampilanKotak } from "./kotak-suara-scene";
import styles from "./kotak-suara-panggung.module.css";

export type PaslonPanggung = {
  id: string;
  nomorUrut: number;
  fotoUrl: string | null;
  rois: string;
  wakil: string;
};

export type FasePanggung =
  | { status: "TUNGGU" }
  | { status: "BERSIAP"; detik: number }
  | { status: "MEMILIH"; sisaDetik: number | null }
  /** `t`: milidetik sejak pengumuman dimulai. */
  | { status: "SELESAI"; t: number; ditutupPanitia: boolean };

type Props = {
  judul: string;
  /** Harus objek yang sama selama daftar paslon tidak berubah; panggung 3D dibangun darinya. */
  paslon: PaslonPanggung[];
  /** Perolehan per paslon, sesuai urutan. Angkanya baru tampil saat diumumkan. */
  suara: number[];
  fase: FasePanggung;
  label?: ReactNode;
  /** Tombol sekali klik untuk panitia sebelum acara: layar penuh dan suara. */
  persiapan?: boolean;
  tautan?: ReactNode;
  children?: ReactNode;
};

const HITUNG_MUNDUR = 10;
const angkaId = (nilai: number) => nilai.toLocaleString("id-ID");

function subscribeGerak(panggil: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", panggil);
  return () => query.removeEventListener("change", panggil);
}

function subscribeLayarPenuh(panggil: () => void) {
  document.addEventListener("fullscreenchange", panggil);
  return () => document.removeEventListener("fullscreenchange", panggil);
}

/** Panggung kotak suara: dipakai layar acara asli dan halaman demo. */
export default function KotakSuaraPanggung({ judul, paslon, suara, fase, label, persiapan, tautan, children }: Props) {
  const layarRef = useRef<HTMLDivElement>(null);
  const panggungRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<KotakSuaraScene | null>(null);
  const namaRef = useRef<(HTMLElement | null)[]>([]);
  const angkaRef = useRef<(HTMLElement | null)[]>([]);
  const bunyiRef = useRef<Bunyi | null>(null);
  const terakhirRef = useRef<{ suara: number[]; tampilan: TampilanKotak; kurangiGerak: boolean }>({
    suara: [], tampilan: { mode: "tunggu", fokus: null, kilas: null, calon: [] }, kurangiGerak: false,
  });
  const statusLamaRef = useRef<FasePanggung["status"] | null>(null);

  const [tanpa3D, setTanpa3D] = useState(false);
  const [bersuara, setBersuara] = useState(true);
  const [suaraSiap, setSuaraSiap] = useState(false);
  const layarPenuh = useSyncExternalStore(subscribeLayarPenuh, () => Boolean(document.fullscreenElement), () => false);
  const kurangiGerak = useSyncExternalStore(
    subscribeGerak,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  // Browser hanya mengizinkan suara setelah ada klik, jadi klik apa pun di
  // halaman ini ikut mengaktifkannya.
  const siapkanSuara = useCallback(() => {
    bunyiRef.current ??= buatBunyi();
    void bunyiRef.current.siapkan().then(setSuaraSiap);
  }, []);

  const gantiSuara = () => {
    const nyala = suaraSiap ? !bersuara : true;
    siapkanSuara();
    bunyiRef.current?.aturSuara(nyala);
    setBersuara(nyala);
  };

  const gantiLayarPenuh = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void layarRef.current?.requestFullscreen?.().catch(() => {});
  };

  const urutan = urutkanHasil(paslon.map((p, index) => ({ ...p, index, suara: suara[index] ?? 0 })));
  const total = urutan.reduce((jumlah, p) => jumlah + p.suara, 0);
  const tahap: Tahap | null = fase.status === "SELESAI" ? tahapPengumuman(fase.t, paslon.length, total) : null;
  const sisaDetik = fase.status === "MEMILIH" ? fase.sisaDetik : null;
  const dibuka = tahap?.langkah === "peringkat" ? urutan[tahap.peringkat - 1] : null;
  const juara = urutan[0];
  const juaraDiumumkan = tahap?.langkah === "juara" || tahap?.langkah === "kedua" || tahap?.langkah === "selesai";

  let mode: TampilanKotak["mode"] = "tunggu";
  let fokus: number | null = null;
  let kilas: number | null = null;
  let calon = "";
  if (fase.status === "MEMILIH") mode = "memilih";
  else if (tahap?.langkah === "segel" || tahap?.langkah === "total" || tahap?.langkah === "kosong") mode = "segel";
  else if (tahap?.langkah === "tegang") mode = "tegang";
  else if (dibuka) { mode = "buka"; fokus = dibuka.index; }
  else if (tahap?.langkah === "jelangJuara") {
    // Lampu bolak-balik di dua kotak tersisa, urut posisi agar tidak memberi bocoran.
    mode = "tegang";
    calon = urutan.slice(0, 2).map((p) => p.index).sort((a, b) => a - b).join(",");
  } else if (juaraDiumumkan) {
    mode = tahap?.langkah === "selesai" ? "selesai" : "juara";
    fokus = juara.index;
    if (tahap?.langkah === "kedua") kilas = urutan[1].index;
  }

  // Suara baru menjadi surat. Suara yang sudah ada saat layar dibuka tidak
  // diputar ulang; isinya langsung tampak di jendela kotak.
  const kunciSuara = paslon.map((_, i) => suara[i] ?? 0).join(",");
  useEffect(() => {
    const kini = kunciSuara ? kunciSuara.split(",").map(Number) : [];
    const lama = terakhirRef.current.suara;
    terakhirRef.current.suara = kini;
    const scene = sceneRef.current;
    if (!scene) return;
    if (lama.length !== kini.length || kini.some((n, i) => n < lama[i])) {
      scene.isi(kini);
      return;
    }
    kini.forEach((n, i) => {
      for (let k = lama[i]; k < n; k++) scene.kirimSurat(i);
    });
  }, [kunciSuara]);

  useEffect(() => {
    const tampilan = { mode, fokus, kilas, calon: calon ? calon.split(",").map(Number) : [] };
    terakhirRef.current.tampilan = tampilan;
    sceneRef.current?.tampilkan(tampilan);
  }, [mode, fokus, kilas, calon]);

  useEffect(() => {
    terakhirRef.current.kurangiGerak = kurangiGerak;
    sceneRef.current?.aturGerak(kurangiGerak);
  }, [kurangiGerak]);

  // Panggung 3D dibuat ulang hanya bila daftar paslon berubah.
  useEffect(() => {
    let batal = false;
    const host = panggungRef.current;
    if (!host || paslon.length === 0) return;
    void import("./kotak-suara-scene").then(({ buatKotakSuaraScene }) => {
      if (batal) return;
      const scene = buatKotakSuaraScene(host, {
        paslon,
        kurangiGerak: terakhirRef.current.kurangiGerak,
        nama: namaRef.current,
        angka: angkaRef.current,
        onGagal: () => setTanpa3D(true),
      });
      scene?.isi(terakhirRef.current.suara);
      scene?.tampilkan(terakhirRef.current.tampilan);
      sceneRef.current = scene;
    }).catch((error) => {
      console.error("Panggung kotak suara gagal dimuat", error);
      setTanpa3D(true);
    });
    return () => {
      batal = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [paslon]);

  useEffect(() => {
    if (sisaDetik !== null && sisaDetik > 0 && sisaDetik <= HITUNG_MUNDUR) bunyiRef.current?.detik(sisaDetik);
  }, [sisaDetik]);

  const waktuHabis = fase.status === "SELESAI" && !fase.ditutupPanitia;
  useEffect(() => {
    if (statusLamaRef.current === "MEMILIH" && waktuHabis) bunyiRef.current?.habis();
    statusLamaRef.current = fase.status;
  }, [fase.status, waktuHabis]);

  useEffect(() => () => {
    bunyiRef.current?.dispose();
    bunyiRef.current = null;
  }, []);

  const namaPanjang = (p: { rois: string; wakil: string }) => p.rois.length + p.wakil.length > 44;

  return (
    <div
      ref={layarRef}
      className={styles.layar}
      data-mode={mode}
      data-tanpa3d={tanpa3D}
      style={{ "--jumlah": Math.max(2, paslon.length) } as CSSProperties}
      onPointerDown={siapkanSuara}
      onKeyDown={siapkanSuara}
    >
      <div ref={panggungRef} className={styles.panggung} aria-hidden="true" />

      <header className={styles.kop}>
        <p className={styles.acara}>{judul}</p>
        {label}
        {tautan}
        <button type="button" onClick={gantiSuara} data-perlu={!suaraSiap} aria-label={!suaraSiap ? "Aktifkan suara" : bersuara ? "Matikan suara" : "Nyalakan suara"} title={!suaraSiap ? "Aktifkan suara" : bersuara ? "Matikan suara" : "Nyalakan suara"}>
          {suaraSiap && bersuara ? <Volume2 size={18} /> : <VolumeX size={18} />}
          {!suaraSiap && <span>Aktifkan suara</span>}
        </button>
        <button type="button" onClick={gantiLayarPenuh} aria-label="Layar penuh" title="Layar penuh"><Expand size={18} /></button>
      </header>

      <main className={styles.pesan} aria-live="polite">
        {fase.status === "TUNGGU" && <div key="tunggu"><h1>Kotak suara sudah siap.</h1><p>Menunggu panitia membuka pemilihan.</p></div>}
        {fase.status === "MEMILIH" && (
          <div key="memilih" aria-live="off">
            {sisaDetik === null
              ? <><h1>Pemilihan dibuka.</h1><p>Silakan memilih lewat akun santri masing-masing.</p></>
              : sisaDetik <= HITUNG_MUNDUR
                ? <><p>Detik terakhir</p><strong key={sisaDetik} className={styles.mundur}>{sisaDetik}</strong></>
                : <><p>Sisa waktu memilih</p><strong className={styles.waktu}>{formatWaktu(sisaDetik)}</strong></>}
          </div>
        )}
        {tahap?.langkah === "segel" && <div key="segel"><h1>{waktuHabis ? "Waktu habis." : "Pemilihan ditutup."}</h1><p>Semua kotak suara disegel.</p></div>}
        {tahap?.langkah === "kosong" && <div key="kosong"><h1>Belum ada suara masuk.</h1><p>Tidak ada pasangan yang bisa diumumkan.</p></div>}
        {tahap?.langkah === "total" && <div key="total"><strong className={styles.waktu} aria-hidden="true">{angkaId(hitungNaik(tahap.t, total))}</strong><p>{angkaId(total)} santri telah menitipkan amanahnya</p></div>}
        {tahap?.langkah === "tegang" && <div key="tegang"><h1>Mari kita lihat hasil pemilihan suara.</h1></div>}
        {dibuka && tahap?.langkah === "peringkat" && <div key={dibuka.id} data-panjang={namaPanjang(dibuka)}><p>Peringkat {tahap.peringkat}</p><h1>{dibuka.rois} <span>&amp;</span> {dibuka.wakil}</h1></div>}
        {tahap?.langkah === "jelangJuara" && <div key="jelang"><h1>Dan yang terpilih adalah…</h1></div>}
        {juaraDiumumkan && (
          <div key="juara" className={styles.juara} data-panjang={namaPanjang(juara)}>
            <p>Pasangan terpilih nomor {juara.nomorUrut}</p>
            <h1>{juara.rois} <span>&amp;</span> {juara.wakil}</h1>
            {tahap?.langkah === "selesai" && urutan[1]?.suara === juara.suara && <p className={styles.seri}>Suara seri, ditentukan oleh nomor urut terkecil.</p>}
          </div>
        )}
      </main>

      {fase.status === "BERSIAP" && (
        <div className={styles.bersiap} role="status">
          <p>Pemilihan dimulai dalam</p>
          <div className={styles.lingkar}>
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <circle cx="120" cy="120" r="112" />
              <circle cx="120" cy="120" r="112" pathLength="5" strokeDasharray={`${fase.detik} 5`} />
            </svg>
            <strong key={fase.detik}>{fase.detik}</strong>
          </div>
          <p>Siapkan pilihanmu.</p>
        </div>
      )}

      {juaraDiumumkan && fase.status === "SELESAI" && !kurangiGerak && (
        <div className={styles.konfeti} aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => <i key={i} style={{ "--kiri": `${(i * 37 + 5) % 100}%`, "--tunda": `${(i % 12) * 0.16}s`, "--geser": `${((i % 7) - 3) * 40}px` } as CSSProperties} />)}
        </div>
      )}

      <ol className={styles.kotak}>
        {paslon.map((p, index) => {
          const peringkat = urutan.findIndex((u) => u.id === p.id) + 1;
          const nilai = angkaTerbuka(tahap, peringkat, suara[index] ?? 0);
          return (
            <li key={p.id} data-fokus={fokus === index} data-juara={juaraDiumumkan && peringkat === 1}>
              <div ref={(el) => { angkaRef.current[index] = el; }} className={styles.angka}>
                {nilai !== null && <><strong>{angkaId(nilai)}</strong><span>suara</span></>}
              </div>
              <div ref={(el) => { namaRef.current[index] = el; }} className={styles.nama}>
                <strong>{p.rois}</strong><span>{p.wakil}</span>
              </div>
            </li>
          );
        })}
      </ol>

      <div className={styles.kendali}>
        {persiapan && !(layarPenuh && suaraSiap) && (
          <div className={styles.baris}>
            <button type="button" className={styles.utama} onClick={() => { siapkanSuara(); if (!layarPenuh) gantiLayarPenuh(); }}><MonitorPlay size={17} /> Siapkan layar dan suara</button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function formatWaktu(detik: number) {
  const jam = Math.floor(detik / 3600), menit = Math.floor((detik % 3600) / 60);
  const dua = (n: number) => String(n).padStart(2, "0");
  return jam ? `${jam}:${dua(menit)}:${dua(detik % 60)}` : `${menit}:${dua(detik % 60)}`;
}

/** Selama menunggu server memastikan penutupan, layar berhenti di tahap segel. */
export const TAHAN_SEGEL = DURASI.segel - 1;
/** Label hitungan pembukaan; jeda jaringan tidak boleh menampilkan angka 6. */
export const detikBersiap = (sisaMs: number) => Math.min(5, Math.max(1, Math.ceil(sisaMs / 1000)));
