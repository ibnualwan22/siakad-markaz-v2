import assert from "node:assert/strict";
import test from "node:test";
import { DURASI, JEDA_ANGKA, angkaTerbuka, buatSuaraSimulasi, tahapPengumuman, urutkanHasil } from "./kotak-suara-ceremony";

const prolog = DURASI.segel + DURASI.total + DURASI.tegang;

test("prolog tampil dulu, lalu peringkat dibuka dari bawah ke atas", () => {
  assert.equal(tahapPengumuman(0, 3, 10).langkah, "segel");
  assert.equal(tahapPengumuman(DURASI.segel, 3, 10).langkah, "total");
  assert.equal(tahapPengumuman(prolog - 1, 3, 10).langkah, "tegang");
  assert.deepEqual(tahapPengumuman(prolog, 3, 10), { langkah: "peringkat", peringkat: 3, t: 0 });
  assert.deepEqual(tahapPengumuman(prolog + DURASI.peringkat, 3, 10), { langkah: "peringkat", peringkat: 2, t: 0 });
  assert.equal(tahapPengumuman(prolog + 2 * DURASI.peringkat, 3, 10).langkah, "jelangJuara");
  assert.equal(tahapPengumuman(prolog + 2 * DURASI.peringkat + DURASI.jelangJuara, 3, 10).langkah, "juara");
});

test("angka tetap rahasia sampai peringkatnya dibuka", () => {
  assert.equal(angkaTerbuka(null, 3, 7), null);
  for (const ms of [0, DURASI.segel, prolog - 1, prolog, prolog + JEDA_ANGKA - 1]) {
    for (const peringkat of [1, 2, 3]) assert.equal(angkaTerbuka(tahapPengumuman(ms, 3, 10), peringkat, 7), null);
  }
  const kedua = tahapPengumuman(prolog + 2 * DURASI.peringkat - 1, 3, 10);
  assert.equal(angkaTerbuka(kedua, 3, 2), 2);
  assert.equal(angkaTerbuka(kedua, 2, 3), 3);
  assert.equal(angkaTerbuka(kedua, 1, 5), null);
  assert.equal(angkaTerbuka({ langkah: "jelangJuara", t: 0 }, 1, 5), null);
  assert.equal(angkaTerbuka({ langkah: "juara", t: 60_000 }, 1, 5), 5);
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
