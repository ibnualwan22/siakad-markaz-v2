"use client";

import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Expand, ImagePlus, Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import { buatBunyi, type Bunyi } from "./kotak-suara-bunyi";
import {
  angkaTerbuka, buatSuaraSimulasi, hitungNaik, tahapPengumuman, urutkanHasil,
  type SuaraSimulasi, type Tahap,
} from "./kotak-suara-ceremony";
import type { KotakSuaraScene, TampilanKotak } from "./kotak-suara-scene";
import styles from "./kotak-suara-demo.module.css";

export type PaslonDemo = {
  id: string;
  nomorUrut: number;
  fotoUrl: string | null;
  rois: string;
  wakil: string;
};

export type SesiDemo = { id: string; judul: string; paslon: PaslonDemo[] };

const NAMA_CONTOH = [
  ["Ahmad Fauzan", "Rizky Maulana"],
  ["Ilham Ramadhan", "Yusuf Hakim"],
  ["Zaki Mubarak", "Hasan Basri"],
  ["Fikri Alamsyah", "Umar Faruq"],
  ["Naufal Hidayat", "Salman Hadi"],
  ["Luthfi Anwar", "Bilal Akbar"],
];
const DURASI_PILIHAN = [[30, "30 detik"], [60, "1 menit"], [300, "5 menit"]] as const;
const HITUNG_MUNDUR = 10;
const angkaId = (nilai: number) => nilai.toLocaleString("id-ID");

function subscribeGerak(panggil: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", panggil);
  return () => query.removeEventListener("change", panggil);
}

type Status = "TUNGGU" | "MEMILIH" | "SELESAI";

/**
 * Demo layar pemilihan dengan satu kotak suara per paslon. Seluruh suara di
 * sini buatan dan hanya hidup di browser; tidak ada yang dikirim ke server.
 */
export default function KotakSuaraDemo({ sesi }: { sesi: SesiDemo[] }) {
  const layarRef = useRef<HTMLDivElement>(null);
  const panggungRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<KotakSuaraScene | null>(null);
  const namaRef = useRef<(HTMLElement | null)[]>([]);
  const angkaRef = useRef<(HTMLElement | null)[]>([]);
  const rencanaRef = useRef<SuaraSimulasi[]>([]);
  const suaraRef = useRef<number[]>([]);
  const fotoRef = useRef<string[]>([]);
  const bunyiRef = useRef<Bunyi | null>(null);

  const [sumber, setSumber] = useState("contoh");
  const [jumlahContoh, setJumlahContoh] = useState(4);
  const [foto, setFoto] = useState<string[]>([]);
  const [durasi, setDurasi] = useState(30);
  const [pemilih, setPemilih] = useState(80);
  const [status, setStatus] = useState<Status>("TUNGGU");
  const [mulaiAt, setMulaiAt] = useState(0);
  const [tutupAt, setTutupAt] = useState(0);
  const [hasil, setHasil] = useState<number[]>([]);
  const [now, setNow] = useState(0);
  const [panel, setPanel] = useState(true);
  const [tanpa3D, setTanpa3D] = useState(false);
  const [bersuara, setBersuara] = useState(true);
  const kurangiGerak = useSyncExternalStore(
    subscribeGerak,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const gerakAwal = useRef(kurangiGerak);

  const sesiDipilih = sesi.find((s) => s.id === sumber);
  const paslon = useMemo<PaslonDemo[]>(() => sesiDipilih?.paslon
    ?? NAMA_CONTOH.slice(0, jumlahContoh).map(([rois, wakil], i) => ({
      id: `contoh-${i + 1}`, nomorUrut: i + 1, fotoUrl: foto[i] ?? null, rois, wakil,
    })), [sesiDipilih, jumlahContoh, foto]);

  const ulangi = useCallback(() => {
    rencanaRef.current = [];
    suaraRef.current = [];
    sceneRef.current?.kosongkan();
    setHasil([]);
    setStatus("TUNGGU");
    setPanel(true);
  }, []);

  const tutup = useCallback(() => {
    setHasil([...suaraRef.current]);
    setTutupAt(Date.now());
    setNow(Date.now());
    setStatus("SELESAI");
  }, []);

  const masukkan = useCallback((index: number) => {
    suaraRef.current[index] = (suaraRef.current[index] ?? 0) + 1;
    sceneRef.current?.kirimSurat(index);
  }, []);

  const buka = () => {
    bunyiRef.current ??= buatBunyi();
    bunyiRef.current.aturSuara(bersuara);
    bunyiRef.current.siapkan();
    suaraRef.current = paslon.map(() => 0);
    rencanaRef.current = buatSuaraSimulasi(paslon.length, pemilih, durasi * 1000);
    sceneRef.current?.kosongkan();
    setMulaiAt(Date.now());
    setNow(Date.now());
    setStatus("MEMILIH");
    setPanel(false);
  };

  // Panggung 3D dibuat ulang hanya bila daftar paslon berubah.
  useEffect(() => {
    let batal = false;
    const host = panggungRef.current;
    if (!host) return;
    void import("./kotak-suara-scene").then(({ buatKotakSuaraScene }) => {
      if (batal) return;
      sceneRef.current = buatKotakSuaraScene(host, {
        paslon,
        kurangiGerak: gerakAwal.current,
        nama: namaRef.current,
        angka: angkaRef.current,
        onGagal: () => setTanpa3D(true),
      });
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
    gerakAwal.current = kurangiGerak;
    sceneRef.current?.aturGerak(kurangiGerak);
  }, [kurangiGerak]);

  useEffect(() => {
    if (status === "TUNGGU") return;
    const timer = setInterval(() => {
      const kini = Date.now();
      setNow(kini);
      if (status !== "MEMILIH") return;
      const lewat = kini - mulaiAt;
      const rencana = rencanaRef.current;
      while (rencana.length && rencana[0].saat <= Math.min(lewat, durasi * 1000)) masukkan(rencana.shift()!.paslon);
      if (lewat >= durasi * 1000) {
        bunyiRef.current?.habis();
        tutup();
      }
    }, 60);
    return () => clearInterval(timer);
  }, [status, mulaiAt, durasi, masukkan, tutup]);

  useEffect(() => () => {
    fotoRef.current.forEach((url) => URL.revokeObjectURL(url));
    bunyiRef.current?.dispose();
    bunyiRef.current = null;
  }, []);

  const urutan = urutkanHasil(paslon.map((p, index) => ({ ...p, index, suara: hasil[index] ?? 0 })));
  const total = urutan.reduce((jumlah, p) => jumlah + p.suara, 0);
  const tahap: Tahap | null = status === "SELESAI" ? tahapPengumuman(now - tutupAt, paslon.length, total) : null;
  const sisaDetik = status === "MEMILIH" ? Math.max(0, Math.ceil((mulaiAt + durasi * 1000 - now) / 1000)) : durasi;
  const dibuka = tahap?.langkah === "peringkat" ? urutan[tahap.peringkat - 1] : null;
  const juara = urutan[0];
  const juaraDiumumkan = tahap?.langkah === "juara" || tahap?.langkah === "kedua" || tahap?.langkah === "selesai";

  let mode: TampilanKotak["mode"] = "tunggu";
  let fokus: number | null = null;
  let kilas: number | null = null;
  let calon = "";
  if (status === "MEMILIH") mode = "memilih";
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

  useEffect(() => {
    sceneRef.current?.tampilkan({ mode, fokus, kilas, calon: calon ? calon.split(",").map(Number) : [] });
  }, [mode, fokus, kilas, calon]);

  useEffect(() => {
    if (status === "MEMILIH" && sisaDetik > 0 && sisaDetik <= HITUNG_MUNDUR) bunyiRef.current?.detik(sisaDetik);
  }, [status, sisaDetik]);

  const gantiSuara = () => {
    bunyiRef.current?.aturSuara(!bersuara);
    setBersuara(!bersuara);
  };

  const pilihFoto = (berkas: FileList | null) => {
    if (!berkas?.length) return;
    fotoRef.current.forEach((url) => URL.revokeObjectURL(url));
    fotoRef.current = Array.from(berkas).slice(0, NAMA_CONTOH.length).map((f) => URL.createObjectURL(f));
    setFoto(fotoRef.current);
    setSumber("contoh");
    setJumlahContoh(Math.min(NAMA_CONTOH.length, Math.max(2, berkas.length)));
    ulangi();
  };

  const layarPenuh = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void layarRef.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div ref={layarRef} className={styles.layar} data-mode={mode} data-tanpa3d={tanpa3D} style={{ "--jumlah": paslon.length } as CSSProperties}>
      <div ref={panggungRef} className={styles.panggung} aria-hidden="true" />

      <header className={styles.kop}>
        <p className={styles.acara}>{sesiDipilih?.judul ?? "Pemilihan Lajnah"}</p>
        <span className={styles.demo}>DEMO · suara buatan</span>
        <button type="button" onClick={gantiSuara} aria-pressed={!bersuara} aria-label={bersuara ? "Matikan suara" : "Nyalakan suara"} title={bersuara ? "Matikan suara" : "Nyalakan suara"}>{bersuara ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
        <button type="button" onClick={layarPenuh} aria-label="Layar penuh" title="Layar penuh"><Expand size={18} /></button>
      </header>

      <main className={styles.pesan} aria-live="polite">
        {status === "TUNGGU" && <div key="tunggu"><h1>Kotak suara sudah siap.</h1><p>Menunggu panitia membuka pemilihan.</p></div>}
        {status === "MEMILIH" && (
          <div key="memilih" aria-live="off">
            {sisaDetik <= HITUNG_MUNDUR
              ? <><p>Detik terakhir</p><strong key={sisaDetik} className={styles.mundur}>{sisaDetik}</strong></>
              : <><p>Sisa waktu memilih</p><strong className={styles.waktu}>{Math.floor(sisaDetik / 60)}:{String(sisaDetik % 60).padStart(2, "0")}</strong></>}
          </div>
        )}
        {tahap?.langkah === "segel" && <div key="segel"><h1>Waktu habis.</h1><p>Semua kotak suara disegel.</p></div>}
        {tahap?.langkah === "kosong" && <div key="kosong"><h1>Belum ada suara masuk.</h1><p>Tidak ada pasangan yang bisa diumumkan.</p></div>}
        {tahap?.langkah === "total" && <div key="total"><strong className={styles.waktu} aria-hidden="true">{angkaId(hitungNaik(tahap.t, total))}</strong><p>{angkaId(total)} santri telah menitipkan amanahnya</p></div>}
        {tahap?.langkah === "tegang" && <div key="tegang"><h1>Mari kita lihat hasil pemilihan suara.</h1></div>}
        {dibuka && tahap?.langkah === "peringkat" && <div key={dibuka.id}><p>Peringkat {tahap.peringkat}</p><h1>{dibuka.rois} <span>&amp;</span> {dibuka.wakil}</h1></div>}
        {tahap?.langkah === "jelangJuara" && <div key="jelang"><h1>Dan yang terpilih adalah…</h1></div>}
        {juaraDiumumkan && (
          <div key="juara" className={styles.juara}>
            <p>Pasangan terpilih nomor {juara.nomorUrut}</p>
            <h1>{juara.rois} <span>&amp;</span> {juara.wakil}</h1>
            {tahap?.langkah === "selesai" && urutan[1]?.suara === juara.suara && <p className={styles.seri}>Suara seri, ditentukan oleh nomor urut terkecil.</p>}
          </div>
        )}
      </main>

      {juaraDiumumkan && !kurangiGerak && (
        <div className={styles.konfeti} aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => <i key={i} style={{ "--kiri": `${(i * 37 + 5) % 100}%`, "--tunda": `${(i % 12) * 0.16}s`, "--geser": `${((i % 7) - 3) * 40}px` } as CSSProperties} />)}
        </div>
      )}

      <ol className={styles.kotak}>
        {paslon.map((p, index) => {
          const peringkat = urutan.findIndex((u) => u.id === p.id) + 1;
          const nilai = angkaTerbuka(tahap, peringkat, hasil[index] ?? 0);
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

      <div className={styles.kendali} data-buka={panel}>
        {status !== "TUNGGU" && (
          <button type="button" className={styles.lipat} onClick={() => setPanel((v) => !v)} aria-expanded={panel}>
            {panel ? "Sembunyikan kendali" : "Kendali demo"}
          </button>
        )}
        {panel && status === "TUNGGU" && (
          <div className={styles.baris}>
            {sesi.length > 0 && (
              <label>Paslon
                <select value={sumber} onChange={(e) => { setSumber(e.target.value); ulangi(); }}>
                  <option value="contoh">Contoh</option>
                  {sesi.map((s) => <option key={s.id} value={s.id}>{s.judul}</option>)}
                </select>
              </label>
            )}
            {!sesiDipilih && (
              <>
                <label>Jumlah paslon
                  <select value={jumlahContoh} onChange={(e) => { setJumlahContoh(Number(e.target.value)); ulangi(); }}>
                    {[2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </label>
                <label className={styles.unggah}><ImagePlus size={16} /> Coba foto sendiri
                  <input type="file" accept="image/*" multiple onChange={(e) => pilihFoto(e.target.files)} />
                </label>
              </>
            )}
            <label>Waktu
              <select value={durasi} onChange={(e) => setDurasi(Number(e.target.value))}>
                {DURASI_PILIHAN.map(([detik, label]) => <option key={detik} value={detik}>{label}</option>)}
              </select>
            </label>
            <label>Pemilih
              <select value={pemilih} onChange={(e) => setPemilih(Number(e.target.value))}>
                {[0, 30, 80, 200].map((n) => <option key={n} value={n}>{n === 0 ? "Manual saja" : `${n} santri`}</option>)}
              </select>
            </label>
            <button type="button" className={styles.utama} onClick={buka}><Play size={16} /> Buka pemilihan</button>
          </div>
        )}
        {panel && status === "MEMILIH" && (
          <div className={styles.baris}>
            <span>Kirim surat ke</span>
            {paslon.map((p, i) => <button key={p.id} type="button" onClick={() => masukkan(i)} aria-label={`Kirim surat ke kotak ${p.nomorUrut}`}>{p.nomorUrut}</button>)}
            <button type="button" className={styles.utama} onClick={tutup}><Square size={14} /> Akhiri sekarang</button>
          </div>
        )}
        {panel && status === "SELESAI" && (
          <div className={styles.baris}>
            <button type="button" onClick={() => { setTutupAt(Date.now()); setNow(Date.now()); }}><Play size={16} /> Putar ulang pengumuman</button>
            <button type="button" className={styles.utama} onClick={ulangi}><RotateCcw size={16} /> Mulai lagi</button>
          </div>
        )}
      </div>
    </div>
  );
}
