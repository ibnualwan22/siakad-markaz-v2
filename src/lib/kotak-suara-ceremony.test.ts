import assert from "node:assert/strict";
import test from "node:test";
import { DURASI, JEDA_ANGKA, angkaTerbuka, buatSuaraSimulasi, durasiPengumuman, tahapPengumuman, urutkanHasil } from "./kotak-suara-ceremony";
import { polaDetik } from "../components/pemilihan/kotak-suara-bunyi";

const prolog = DURASI.segel + DURASI.total + DURASI.tegang;

const jelang = prolog + 2 * DURASI.peringkat; // 4 paslon: peringkat 4 dan 3 dibuka dulu
const juara = jelang + DURASI.jelangJuara;
const kedua = juara + DURASI.juara;

test("peringkat bawah dibuka dulu, lalu juara 1, baru juara 2", () => {
  assert.equal(tahapPengumuman(0, 4, 10).langkah, "segel");
  assert.equal(tahapPengumuman(DURASI.segel, 4, 10).langkah, "total");
  assert.equal(tahapPengumuman(prolog - 1, 4, 10).langkah, "tegang");
  assert.deepEqual(tahapPengumuman(prolog, 4, 10), { langkah: "peringkat", peringkat: 4, t: 0 });
  assert.deepEqual(tahapPengumuman(prolog + DURASI.peringkat, 4, 10), { langkah: "peringkat", peringkat: 3, t: 0 });
  assert.equal(tahapPengumuman(jelang, 4, 10).langkah, "jelangJuara");
  assert.equal(tahapPengumuman(juara, 4, 10).langkah, "juara");
  assert.equal(tahapPengumuman(kedua, 4, 10).langkah, "kedua");
  assert.equal(tahapPengumuman(kedua + DURASI.kedua, 4, 10).langkah, "selesai");
});

test("dua paslon langsung ke juara 1, dan paslon tunggal tidak punya juara 2", () => {
  assert.equal(tahapPengumuman(prolog, 2, 10).langkah, "jelangJuara");
  assert.equal(tahapPengumuman(prolog + DURASI.jelangJuara + DURASI.juara, 2, 10).langkah, "kedua");
  assert.equal(tahapPengumuman(prolog + DURASI.jelangJuara + DURASI.juara, 1, 10).langkah, "selesai");
});

test("durasi pengumuman tepat berakhir saat semua angka terbuka", () => {
  for (const jumlah of [1, 2, 3, 6]) {
    const lama = durasiPengumuman(jumlah, 10);
    assert.notEqual(tahapPengumuman(lama - 1, jumlah, 10).langkah, "selesai");
    assert.equal(tahapPengumuman(lama, jumlah, 10).langkah, "selesai");
  }
  assert.equal(tahapPengumuman(durasiPengumuman(3, 0), 3, 0).langkah, "kosong");
});

test("angka tetap rahasia sampai gilirannya", () => {
  const terlihat = (ms: number) => [1, 2, 3, 4].map((p) => angkaTerbuka(tahapPengumuman(ms, 4, 10), p, 5 - p));
  assert.equal(angkaTerbuka(null, 3, 7), null);
  for (const ms of [0, DURASI.segel, prolog - 1, prolog, prolog + JEDA_ANGKA - 1]) assert.deepEqual(terlihat(ms), [null, null, null, null]);
  assert.deepEqual(terlihat(jelang - 1), [null, null, 2, 1]);
  assert.deepEqual(terlihat(juara - 1), [null, null, 2, 1]);
  assert.deepEqual(terlihat(kedua - 1), [4, null, 2, 1]);
  assert.deepEqual(terlihat(kedua + JEDA_ANGKA - 1), [4, null, 2, 1]);
  assert.deepEqual(terlihat(kedua + DURASI.kedua), [4, 3, 2, 1]);
});

test("bip hitung mundur makin rapat, tinggi, dan keras", () => {
  for (let sisa = 9; sisa >= 1; sisa--) {
    const kini = polaDetik(sisa), tadi = polaDetik(sisa + 1);
    assert.ok(kini.bip.length >= tadi.bip.length && kini.nada > tadi.nada && kini.keras > tadi.keras);
    assert.ok(kini.bip.every((geser) => geser >= 0 && geser < 1));
  }
});

test("tanpa suara tidak ada pemenang yang diumumkan", () => {
  assert.equal(tahapPengumuman(60_000, 3, 0).langkah, "kosong");
});

test("urutan sama dengan aturan server, termasuk saat seri", () => {
  const hasil = urutkanHasil([
    { id: "c", nomorUrut: 3, suara: 4 },
    { id: "b", nomorUrut: 2, suara: 4 },
    { id: "a", nomorUrut: 1, suara: 1 },
  ]);
  assert.deepEqual(hasil.map((p) => p.id), ["b", "c", "a"]);
});

test("suara simulasi lengkap, berurutan, dan di dalam waktu pemilihan", () => {
  const suara = buatSuaraSimulasi(4, 200, 30_000);
  assert.equal(suara.length, 200);
  suara.forEach((s, i) => {
    assert.ok(s.saat >= 0 && s.saat <= 30_000);
    assert.ok(s.paslon >= 0 && s.paslon < 4);
    if (i) assert.ok(s.saat >= suara[i - 1].saat);
  });
});
