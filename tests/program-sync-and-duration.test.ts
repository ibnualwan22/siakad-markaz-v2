import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAkbarnasBulan2OnlyProgram,
  isAkbarnasProgramName,
  normalizeSiakadKategori,
  parseDufahNum,
  resolveAkbarnasCarryOver,
} from "../src/lib/program-sync";
import { cekBatasDurasiGantiProgram } from "../src/lib/program-change";
import { buildProgramMaps, resolveProgramSiakad } from "../src/lib/program-resolve";

test("parseDufahNum parses numeric dufah names consistently", () => {
  assert.equal(parseDufahNum("Duf'ah 95"), 95);
  assert.equal(parseDufahNum("Dufah 96"), 96);
  assert.equal(parseDufahNum("Duf'ah 100"), 100);
  assert.equal(parseDufahNum("Bootcamp Batch 2"), 2);
});

test("resolveAkbarnasCarryOver respects non-Akbarnas choice from PPDB even after Bulan 1", () => {
  const akbarnasIds = new Set(["prog-akb"]);
  const result = resolveAkbarnasCarryOver({
    previousRiwayats: [
      {
        dufahNama: "Duf'ah 95",
        programId: "prog-akb",
        kelasId: "kls-akb-1",
        program: { nama_indo: "Akbarnas" },
        kelas: { is_akbarnas_b2: false },
        dufah: { akbarnasBulan: 1 },
      },
    ],
    targetDufahNama: "Duf'ah 96",
    mappedProgramId: "prog-idad",
    akbarnasProgramIds: akbarnasIds,
  });
  assert.equal(result, null);
});

test("resolveAkbarnasCarryOver carries over Akbarnas Bulan 1 -> Bulan 2 only when PPDB is Akbarnas", () => {
  const akbarnasIds = new Set(["prog-akb"]);
  const result = resolveAkbarnasCarryOver({
    previousRiwayats: [
      {
        dufahNama: "Duf'ah 95",
        programId: "prog-akb",
        kelasId: "kls-akb-1",
        program: { nama_indo: "Akbarnas" },
        kelas: { is_akbarnas_b2: false },
        dufah: { akbarnasBulan: 1 },
      },
    ],
    targetDufahNama: "Duf'ah 96",
    mappedProgramId: "prog-akb",
    akbarnasProgramIds: akbarnasIds,
  });
  assert.deepEqual(result, { programId: "prog-akb", kelasId: "kls-akb-1" });
});

test("resolveAkbarnasCarryOver stops after Akbarnas Bulan 2", () => {
  const akbarnasIds = new Set(["prog-akb"]);
  const result = resolveAkbarnasCarryOver({
    previousRiwayats: [
      {
        dufahNama: "Duf'ah 95",
        programId: "prog-akb",
        kelasId: "kls-akb-1",
        program: { nama_indo: "Akbarnas" },
        kelas: { is_akbarnas_b2: false },
        dufah: { akbarnasBulan: 1 },
      },
      {
        dufahNama: "Duf'ah 96",
        programId: "prog-akb",
        kelasId: "kls-akb-1",
        program: { nama_indo: "Akbarnas" },
        kelas: { is_akbarnas_b2: true },
        dufah: { akbarnasBulan: 2 },
      },
    ],
    targetDufahNama: "Duf'ah 97",
    mappedProgramId: null,
    akbarnasProgramIds: akbarnasIds,
  });
  assert.equal(result, null);
});

test("resolveAkbarnasCarryOver only checks the immediately preceding dufah, not distant history", () => {
  const akbarnasIds = new Set(["prog-akb"]);
  const result = resolveAkbarnasCarryOver({
    previousRiwayats: [
      {
        dufahNama: "Duf'ah 90",
        programId: "prog-akb",
        kelasId: "kls-akb-1",
        program: { nama_indo: "Akbarnas" },
        kelas: { is_akbarnas_b2: false },
        dufah: { akbarnasBulan: 1 },
      },
      {
        dufahNama: "Duf'ah 95",
        programId: "prog-idad",
        kelasId: "kls-idad-1",
        program: { nama_indo: "I'dad Awal" },
        kelas: { is_akbarnas_b2: false },
        dufah: { akbarnasBulan: 1 },
      },
    ],
    targetDufahNama: "Duf'ah 96",
    mappedProgramId: null,
    akbarnasProgramIds: akbarnasIds,
  });
  assert.equal(result, null);
});

test("cekBatasDurasiGantiProgram blocks switching from 1 month to > 1 month", () => {
  const blocked = cekBatasDurasiGantiProgram({
    durasiAsal: 1,
    durasiTujuan: 2,
    namaProgramTujuan: "Akbarnas",
  });
  assert.equal(blocked.ok, false);

  const allowedSame = cekBatasDurasiGantiProgram({
    durasiAsal: 1,
    durasiTujuan: 1,
    namaProgramTujuan: "I'dad Awal",
  });
  assert.equal(allowedSame.ok, true);

  const allowedMulti = cekBatasDurasiGantiProgram({
    durasiAsal: 2,
    durasiTujuan: 2,
    namaProgramTujuan: "Akbarnas",
  });
  assert.equal(allowedMulti.ok, true);
});

test("helpers detect Akbarnas names, categories, and program resolution", () => {
  assert.equal(isAkbarnasProgramName("Akbarnas"), true);
  assert.equal(isAkbarnasBulan2OnlyProgram("Akbarnas Bulan Ke 2"), true);
  assert.equal(isAkbarnasBulan2OnlyProgram("Akbarnas"), false);
  assert.equal(normalizeSiakadKategori("TUROTS"), "TURATS");
  assert.equal(normalizeSiakadKategori("HUFADZ"), "HUFADZ");
  assert.equal(normalizeSiakadKategori("REGULER"), "REGULER");

  const maps = buildProgramMaps([
    { id: "1", nama_indo: "Akbarnas", kategori: "REGULER" },
    { id: "2", nama_indo: "Hufadz", kategori: "HUFADZ" },
    { id: "3", nama_indo: "Syarqi Tsani", kategori: "REGULER" },
  ]);
  assert.equal(resolveProgramSiakad(maps, "Markaz Huffadz", "HUFADZ", null), "2");
  assert.equal(resolveProgramSiakad(maps, "Syarqi Tsany", "REGULER", null), "3");
  assert.equal(resolveProgramSiakad(maps, "Akbarnas Bulan Ke 2", "REGULER", null), "1");
});
