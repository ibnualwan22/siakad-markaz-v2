// Bunyi peringatan hitung mundur, disintesis di browser tanpa berkas audio.

export type Bunyi = {
  /** Harus dipanggil dari klik pengguna; browser menolak audio tanpa itu. */
  siapkan: () => Promise<boolean>;
  detik: (sisa: number) => void;
  habis: () => void;
  aturSuara: (nyala: boolean) => void;
  dispose: () => void;
};

const AWAL = 10;

/** Pola bip untuk satu detik: makin dekat nol, makin rapat, tinggi, dan keras. */
export function polaDetik(sisa: number) {
  const tegang = Math.min(1, Math.max(0, (AWAL - sisa) / (AWAL - 1)));
  const jumlah = sisa > 5 ? 1 : sisa > 3 ? 2 : 4;
  return {
    bip: Array.from({ length: jumlah }, (_, i) => i / jumlah),
    nada: 680 + tegang * 420,
    keras: 0.16 + tegang * 0.16,
  };
}

function nada(
  ctx: BaseAudioContext, keluar: AudioNode, jenis: OscillatorType,
  dari: number, ke: number, saat: number, lama: number, keras: number,
) {
  const osilator = ctx.createOscillator();
  const volume = ctx.createGain();
  osilator.type = jenis;
  osilator.frequency.setValueAtTime(dari, saat);
  if (ke !== dari) osilator.frequency.exponentialRampToValueAtTime(ke, saat + lama * 0.6);
  volume.gain.setValueAtTime(0.0001, saat);
  volume.gain.exponentialRampToValueAtTime(keras, saat + 0.008);
  volume.gain.setValueAtTime(keras, saat + lama * 0.5);
  volume.gain.exponentialRampToValueAtTime(0.0001, saat + lama);
  osilator.connect(volume).connect(keluar);
  osilator.start(saat);
  osilator.stop(saat + lama + 0.02);
}

export function bunyikanDetik(ctx: BaseAudioContext, keluar: AudioNode, sisa: number, saat = ctx.currentTime) {
  const { bip, nada: tinggi, keras } = polaDetik(sisa);
  // Dentum seperti detak jantung di bawah bip.
  nada(ctx, keluar, "sine", 150, 52, saat, 0.28, 0.4 + keras);
  for (const geser of bip) nada(ctx, keluar, "square", tinggi, tinggi, saat + geser, 0.12, keras);
}

export function bunyikanHabis(ctx: BaseAudioContext, keluar: AudioNode, saat = ctx.currentTime) {
  nada(ctx, keluar, "sine", 170, 45, saat, 0.9, 0.7);
  for (const f of [220, 277, 330]) nada(ctx, keluar, "sawtooth", f, f, saat, 1.5, 0.16);
}

/** Saluran keluar bersama: bip dilunakkan dan puncaknya ditahan agar tidak pecah. */
export function buatSaluran(ctx: BaseAudioContext) {
  const volume = ctx.createGain();
  const lunak = ctx.createBiquadFilter();
  const penahan = ctx.createDynamicsCompressor();
  const akhir = ctx.createGain();
  akhir.gain.value = 0.8;
  lunak.type = "lowpass";
  lunak.frequency.value = 3_200;
  penahan.threshold.value = -10;
  penahan.ratio.value = 8;
  volume.connect(lunak).connect(penahan).connect(akhir).connect(ctx.destination);
  return volume;
}

export function buatBunyi(): Bunyi {
  let ctx: AudioContext | null = null;
  let saluran: GainNode | null = null;
  let nyala = true;
  const mainkan = (bunyi: (ctx: AudioContext, keluar: AudioNode) => void) => {
    if (!ctx || !saluran || !nyala) return;
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    bunyi(ctx, saluran);
  };
  return {
    async siapkan() {
      try {
        if (!ctx) {
          ctx = new AudioContext();
          saluran = buatSaluran(ctx);
          saluran.gain.value = nyala ? 1 : 0;
        }
        await ctx.resume();
        return ctx.state === "running";
      } catch {
        return false; // Tanpa Web Audio, hitung mundur tetap tampil di layar.
      }
    },
    detik: (sisa) => mainkan((c, k) => bunyikanDetik(c, k, sisa)),
    habis: () => mainkan((c, k) => bunyikanHabis(c, k)),
    aturSuara(berikutnya) {
      nyala = berikutnya;
      if (ctx && saluran) saluran.gain.setTargetAtTime(nyala ? 1 : 0, ctx.currentTime, 0.02);
    },
    dispose() {
      void ctx?.close().catch(() => {});
      ctx = saluran = null;
    },
  };
}
