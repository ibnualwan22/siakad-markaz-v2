"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Play, RotateCcw, Square } from "lucide-react";
import { buatSuaraSimulasi, type SuaraSimulasi } from "@/lib/kotak-suara-ceremony";
import KotakSuaraPanggung, { detikBersiap, type FasePanggung, type PaslonPanggung } from "./kotak-suara-panggung";
import styles from "./kotak-suara-panggung.module.css";

export type SesiDemo = { id: string; judul: string; paslon: PaslonPanggung[] };

const NAMA_CONTOH = [
  ["Ahmad Fauzan", "Rizky Maulana"],
  ["Ilham Ramadhan", "Yusuf Hakim"],
  ["Zaki Mubarak", "Hasan Basri"],
  ["Fikri Alamsyah", "Umar Faruq"],
  ["Naufal Hidayat", "Salman Hadi"],
  ["Luthfi Anwar", "Bilal Akbar"],
];
const DURASI_PILIHAN = [[30, "30 detik"], [60, "1 menit"], [300, "5 menit"]] as const;
const BERSIAP = 5_000;

type Status = "TUNGGU" | "MEMILIH" | "SELESAI";

/**
 * Demo layar pemilihan dengan satu kotak suara per paslon. Seluruh suara di
 * sini buatan dan hanya hidup di browser; tidak ada yang dikirim ke server.
 */
export default function KotakSuaraDemo({ sesi }: { sesi: SesiDemo[] }) {
  const rencanaRef = useRef<SuaraSimulasi[]>([]);
  const fotoRef = useRef<string[]>([]);

  const [sumber, setSumber] = useState("contoh");
  const [jumlahContoh, setJumlahContoh] = useState(4);
  const [foto, setFoto] = useState<string[]>([]);
  const [durasi, setDurasi] = useState(30);
  const [pemilih, setPemilih] = useState(80);
  const [status, setStatus] = useState<Status>("TUNGGU");
  const [mulaiAt, setMulaiAt] = useState(0);
  const [tutupAt, setTutupAt] = useState(0);
  const [diakhiri, setDiakhiri] = useState(false);
  const [suara, setSuara] = useState<number[]>([]);
  const [now, setNow] = useState(0);
  const [panel, setPanel] = useState(true);

  const sesiDipilih = sesi.find((s) => s.id === sumber);
  const paslon = useMemo<PaslonPanggung[]>(() => sesiDipilih?.paslon
    ?? NAMA_CONTOH.slice(0, jumlahContoh).map(([rois, wakil], i) => ({
      id: `contoh-${i + 1}`, nomorUrut: i + 1, fotoUrl: foto[i] ?? null, rois, wakil,
    })), [sesiDipilih, jumlahContoh, foto]);

  const ulangi = useCallback(() => {
    rencanaRef.current = [];
    setSuara([]);
    setStatus("TUNGGU");
    setPanel(true);
  }, []);

  const tutup = useCallback((olehPanitia: boolean) => {
    setDiakhiri(olehPanitia);
    setTutupAt(Date.now());
    setNow(Date.now());
    setStatus("SELESAI");
  }, []);

  const masukkan = useCallback((tujuan: number[]) => {
    if (!tujuan.length) return;
    setSuara((lama) => {
      const baru = [...lama];
      for (const index of tujuan) baru[index] = (baru[index] ?? 0) + 1;
      return baru;
    });
  }, []);

  const buka = () => {
    rencanaRef.current = buatSuaraSimulasi(paslon.length, pemilih, durasi * 1000);
    setSuara(paslon.map(() => 0));
    setMulaiAt(Date.now() + BERSIAP);
    setNow(Date.now());
    setStatus("MEMILIH");
    setPanel(false);
  };

  useEffect(() => {
    if (status === "TUNGGU") return;
    const timer = setInterval(() => {
      const kini = Date.now();
      setNow(kini);
      if (status !== "MEMILIH") return;
      const lewat = kini - mulaiAt;
      const rencana = rencanaRef.current;
      const masuk: number[] = [];
      while (rencana.length && rencana[0].saat <= Math.min(lewat, durasi * 1000)) masuk.push(rencana.shift()!.paslon);
      masukkan(masuk);
      if (lewat >= durasi * 1000) tutup(false);
    }, 60);
    return () => clearInterval(timer);
  }, [status, mulaiAt, durasi, masukkan, tutup]);

  useEffect(() => () => fotoRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const bersiap = status === "MEMILIH" && now < mulaiAt;
  const fase: FasePanggung = status === "TUNGGU" ? { status }
    : status === "SELESAI" ? { status, t: now - tutupAt, ditutupPanitia: diakhiri }
      : bersiap ? { status: "BERSIAP", detik: detikBersiap(mulaiAt - now) }
        : { status, sisaDetik: Math.max(1, Math.ceil((mulaiAt + durasi * 1000 - now) / 1000)) };

  const pilihFoto = (berkas: FileList | null) => {
    if (!berkas?.length) return;
    fotoRef.current.forEach((url) => URL.revokeObjectURL(url));
    fotoRef.current = Array.from(berkas).slice(0, NAMA_CONTOH.length).map((f) => URL.createObjectURL(f));
    setFoto(fotoRef.current);
    setSumber("contoh");
    setJumlahContoh(Math.min(NAMA_CONTOH.length, Math.max(2, berkas.length)));
    ulangi();
  };

  return (
    <KotakSuaraPanggung
      judul={sesiDipilih?.judul ?? "Pemilihan Lajnah"}
      paslon={paslon}
      suara={suara}
      fase={fase}
      label={<span className={styles.demo}>DEMO · suara buatan</span>}
    >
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
          {paslon.map((p, i) => <button key={p.id} type="button" disabled={bersiap} onClick={() => masukkan([i])} aria-label={`Kirim surat ke kotak ${p.nomorUrut}`}>{p.nomorUrut}</button>)}
          <button type="button" className={styles.utama} onClick={() => tutup(true)}><Square size={14} /> Akhiri sekarang</button>
        </div>
      )}
      {panel && status === "SELESAI" && (
        <div className={styles.baris}>
          <button type="button" onClick={() => { setTutupAt(Date.now()); setNow(Date.now()); }}><Play size={16} /> Putar ulang pengumuman</button>
          <button type="button" className={styles.utama} onClick={ulangi}><RotateCcw size={16} /> Mulai lagi</button>
        </div>
      )}
    </KotakSuaraPanggung>
  );
}
