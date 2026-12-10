// Deterministic exam shuffling helper for Tauzi' Fushul that keeps all
// questions sharing the same `qiraahId` grouped together and strictly ordered
// by `urutan ASC`, while still allowing standalone questions and Qiraah blocks
// to be shuffled per participant.

export function cyrb128(str: string): number {
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0, k: number; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return (h1 ^ h2 ^ h3 ^ h4) >>> 0;
}

export function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleInPlace<T>(array: T[], rng: () => number): T[] {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export type ShufflableTauziSoal<TAnswer = unknown> = {
  id: string;
  urutan: number;
  qiraahId?: string | null;
  jawabanList: TAnswer[];
};

export function orderAndShuffleTauziSoal<T extends ShufflableTauziSoal>(
  soalRawList: T[],
  pesertaId: string,
): Array<
  T & {
    qiraahGroupPos?: number;
    qiraahGroupTotal?: number;
  }
> {
  // Sort deterministically by urutan first so every Qiraah group preserves
  // ascending question order before unit-level shuffling.
  const sorted = [...soalRawList].sort((a, b) => a.urutan - b.urutan);

  const units: T[][] = [];
  const qiraahUnitsMap = new Map<string, T[]>();

  for (const soal of sorted) {
    const qId = soal.qiraahId;
    if (qId) {
      let group = qiraahUnitsMap.get(qId);
      if (!group) {
        group = [];
        qiraahUnitsMap.set(qId, group);
        units.push(group);
      }
      group.push(soal);
    } else {
      units.push([soal]);
    }
  }

  const seed = cyrb128(pesertaId);
  const rng = mulberry32(seed);

  shuffleInPlace(units, rng);

  const result: Array<
    T & {
      qiraahGroupPos?: number;
      qiraahGroupTotal?: number;
    }
  > = [];

  for (const unit of units) {
    const groupTotal = unit.length;
    unit.forEach((soal, idx) => {
      const clonedJawaban = [...soal.jawabanList];
      shuffleInPlace(clonedJawaban, rng);
      result.push({
        ...soal,
        jawabanList: clonedJawaban,
        ...(soal.qiraahId
          ? { qiraahGroupPos: idx + 1, qiraahGroupTotal: groupTotal }
          : {}),
      });
    });
  }

  return result;
}
