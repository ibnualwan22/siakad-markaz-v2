import assert from "node:assert/strict";
import test from "node:test";
import { cekBatasDurasiGantiProgram, getDurasiAsalRiwayat } from "./program-change";

test("cekBatasDurasiGantiProgram blocks moving 1-month student to >1-month program", () => {
  const res = cekBatasDurasiGantiProgram({
    durasiAsal: 1,
    durasiTujuan: 2,
    namaProgramTujuan: "Akbarnas",
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.error, /1 bulan/);
    assert.match(res.error, /Akbarnas \(2 bulan\)/);
  }
});

test("cekBatasDurasiGantiProgram allows moving 1-month student to another 1-month program", () => {
  const res = cekBatasDurasiGantiProgram({
    durasiAsal: 1,
    durasiTujuan: 1,
    namaProgramTujuan: "Turats",
  });
  assert.deepEqual(res, { ok: true });
});

test("cekBatasDurasiGantiProgram allows moving >1-month student to 1-month or 2-month program", () => {
  assert.deepEqual(
    cekBatasDurasiGantiProgram({
      durasiAsal: 2,
      durasiTujuan: 1,
      namaProgramTujuan: "Bahasa Arab",
    }),
    { ok: true }
  );
  assert.deepEqual(
    cekBatasDurasiGantiProgram({
      durasiAsal: 2,
      durasiTujuan: 2,
      namaProgramTujuan: "Akbarnas",
    }),
    { ok: true }
  );
});

test("getDurasiAsalRiwayat prioritizes ppdbProgramDurasi over current program duration", () => {
  assert.equal(
    getDurasiAsalRiwayat({ ppdbProgramDurasi: 2, program: { durasiBulan: 1 } }),
    2
  );
  assert.equal(
    getDurasiAsalRiwayat({ ppdbProgramDurasi: null, program: { durasiBulan: 2 } }),
    2
  );
  assert.equal(getDurasiAsalRiwayat(null), 1);
});
