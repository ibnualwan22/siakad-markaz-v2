import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lembagaPeriodeLabel,
  lembagaPeriodeNumber,
  santriPeriodeLabel,
} from "../src/lib/lembaga";

test("lembagaPeriodeLabel computes Marhalah, Nukhbah, and Dufah dynamically from Duf'ah name", () => {
  assert.equal(lembagaPeriodeNumber("ARABIYAH", "Duf'ah 96"), 96);
  assert.equal(lembagaPeriodeNumber("TURATS", "Duf'ah 96"), 7);
  assert.equal(lembagaPeriodeNumber("HUFADZ", "Duf'ah 96"), 3);

  assert.equal(lembagaPeriodeLabel("ARABIYAH", "Duf'ah 96"), "Duf'ah 96");
  assert.equal(lembagaPeriodeLabel("TURATS", "Duf'ah 96"), "Marhalah 7");
  assert.equal(lembagaPeriodeLabel("HUFADZ", "Duf'ah 96"), "Nukhbah 3");

  assert.equal(lembagaPeriodeLabel("TURATS", "Duf'ah 95"), "Marhalah 6");
  assert.equal(lembagaPeriodeLabel("TURATS", "Duf'ah 94"), "Marhalah 5");
});

test("santriPeriodeLabel uses dynamic active period label only for active dufah", () => {
  assert.equal(santriPeriodeLabel("TURATS", "Duf'ah 96", "Duf'ah 96"), "Marhalah 7");
  assert.equal(santriPeriodeLabel("HUFADZ", "Duf'ah 96", "Duf'ah 96"), "Nukhbah 3");
  assert.equal(santriPeriodeLabel("TURATS", "Duf'ah 95", "Duf'ah 96"), "Duf'ah 95");
});
