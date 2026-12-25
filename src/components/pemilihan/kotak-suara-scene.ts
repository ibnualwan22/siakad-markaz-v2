import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type PaslonKotak = { id: string; nomorUrut: number; fotoUrl: string | null };

export type TampilanKotak = {
  /** Celah terbuka hanya saat memilih; setelah itu kotak disegel. */
  mode: "tunggu" | "memilih" | "segel" | "tegang" | "buka" | "juara" | "selesai";
  /** Kotak di bawah lampu utama, berdasarkan posisi pada daftar paslon. */
  fokus: number | null;
  /** Kotak yang disorot lampu tambahan tanpa memindahkan lampu utama. */
  kilas: number | null;
  /** Saat tegang, lampu berkeliling di kotak-kotak ini; kosong berarti semua. */
  calon: number[];
};

export type KotakSuaraScene = {
  tampilkan: (tampilan: TampilanKotak) => void;
  kirimSurat: (paslon: number) => void;
  /** Menetapkan isi kotak tanpa animasi, misalnya saat layar baru dibuka. */
  isi: (suara: number[]) => void;
  aturGerak: (kurangi: boolean) => void;
  dispose: () => void;
};

type Opsi = {
  paslon: PaslonKotak[];
  kurangiGerak: boolean;
  /** Elemen HTML yang mengikuti posisi kotak: nama di bawah, angka di atas. */
  nama: (HTMLElement | null)[];
  angka: (HTMLElement | null)[];
  onGagal: () => void;
};

/** Warna penanda tiap paslon, seperti warna jenis surat suara. */
export const WARNA_PASLON = ["#0d7d70", "#d1901a", "#b43a31", "#2d61a8", "#7a4d98", "#5d6a6d"];

const LEBAR = 1.5;
const TINGGI = 1.95;
const TEBAL = 1.15;
const JARAK = 2.05;
const TUTUP = 0.2;
const PUNCAK = TINGGI + TUTUP;
const LAMA_TERBANG = 1.7;
const SURAT_MAKS = 60;
const SURAT_JENDELA = 16;

const halus = (x: number) => x * x * (3 - 2 * x);

export function buatKotakSuaraScene(host: HTMLElement, opsi: Opsi): KotakSuaraScene | null {
  const buang: { dispose: () => void }[] = [];
  const simpan = <T extends { dispose: () => void }>(benda: T): T => {
    buang.push(benda);
    return benda;
  };
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch {
    opsi.onGagal();
    return null;
  }
  /** Ada yang berubah sehingga layar perlu digambar ulang. */
  let perlu = true;
  const jumlah = opsi.paslon.length;
  const posisiX = (i: number) => (i - (jumlah - 1) / 2) * JARAK;
  const lebarMeja = jumlah * JARAK + 0.9;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  Object.assign(renderer.domElement.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06302e);
  const kabut = new THREE.Fog(0x06302e, 18, 46);
  scene.fog = kabut;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);

  const langit = new THREE.HemisphereLight(0xffffff, 0x1c4a44, 1.7);
  const utama = new THREE.DirectionalLight(0xfffaf2, 2.7);
  utama.position.set(-3.5, 8, 7);
  utama.castShadow = true;
  utama.shadow.mapSize.set(2048, 2048);
  const jangkauan = lebarMeja / 2 + 1.5;
  Object.assign(utama.shadow.camera, { left: -jangkauan, right: jangkauan, top: 6, bottom: -4, near: 1, far: 24 });
  utama.shadow.normalBias = 0.03;
  const sorot = new THREE.SpotLight(0xffedc4, 0, 18, 0.125, 0.5, 1.2);
  sorot.position.set(0, 8.5, 5.5);
  const sorotKilas = new THREE.SpotLight(0xf4f8ff, 0, 18, 0.115, 0.5, 1.2);
  sorotKilas.position.set(0, 8.5, 5.5);
  scene.add(langit, utama, sorot, sorot.target, sorotKilas, sorotKilas.target);
  buang.push(utama.shadow);

  // ---- Panggung: tirai, meja bertaplak, dan umbul-umbul merah putih ----
  const tirai = new THREE.Mesh(
    simpan(new THREE.PlaneGeometry(60, 40)),
    simpan(new THREE.MeshStandardMaterial({ map: simpan(teksturTirai()), roughness: 0.95 })),
  );
  tirai.position.set(0, 18.2, -4.5);
  tirai.receiveShadow = true;
  const lantai = new THREE.Mesh(
    simpan(new THREE.PlaneGeometry(60, 90)),
    simpan(new THREE.MeshStandardMaterial({ color: 0x0b3a37, roughness: 0.9 })),
  );
  lantai.rotation.x = -Math.PI / 2;
  lantai.position.y = -1.7;
  const taplak = new THREE.Mesh(
    simpan(new RoundedBoxGeometry(lebarMeja, 1.7, 2.3, 3, 0.05)),
    simpan(new THREE.MeshStandardMaterial({ color: 0x0c5a53, roughness: 0.92 })),
  );
  taplak.position.y = -0.85;
  taplak.receiveShadow = true;
  const emas = simpan(new THREE.MeshStandardMaterial({ color: 0xcaa95c, roughness: 0.45, metalness: 0.4 }));
  const pita = new THREE.Mesh(simpan(new THREE.BoxGeometry(lebarMeja + 0.01, 0.05, 2.31)), emas);
  pita.position.y = -0.13;
  const umbul = umbulUmbul(simpan);
  scene.add(tirai, lantai, taplak, pita, umbul);

  // ---- Kotak suara ----
  const kardus = simpan(new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.86 }));
  const lipatan = simpan(new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9 }));
  const gelap = simpan(new THREE.MeshBasicMaterial({ color: 0x14100c }));
  const kaca = simpan(new THREE.MeshPhysicalMaterial({ color: 0xdff3f2, transparent: true, opacity: 0.22, roughness: 0.12, clearcoat: 1 }));
  const kertas = simpan(new THREE.MeshStandardMaterial({ color: 0xffffff, map: simpan(teksturSurat()), roughness: 0.8, side: THREE.DoubleSide }));
  const badanGeo = simpan(new RoundedBoxGeometry(LEBAR, TINGGI, TEBAL, 2, 0.02));
  const tutupGeo = simpan(new RoundedBoxGeometry(LEBAR + 0.08, TUTUP, TEBAL + 0.08, 2, 0.02));
  const mukaGeo = simpan(new THREE.PlaneGeometry(LEBAR - 0.04, TINGGI - 0.04));
  const celahGeo = simpan(new THREE.PlaneGeometry(0.92, 0.1));
  const bibirGeo = simpan(new THREE.PlaneGeometry(1.06, 0.24));
  const jendelaGeo = simpan(new THREE.PlaneGeometry(1.2, 0.3));
  const lembarGeo = simpan(new THREE.PlaneGeometry(0.2, 0.13));
  const peganganGeo = simpan(new THREE.CircleGeometry(0.1, 20));
  const segelGeo = simpan(new THREE.BoxGeometry(0.44, 0.02, TEBAL * 0.72));
  const segelMat = simpan(new THREE.MeshStandardMaterial({ map: simpan(teksturSegel()), roughness: 0.6 }));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const skala = new THREE.Vector3();
  const kotak = opsi.paslon.map((paslon, i) => {
    const grup = new THREE.Group();
    grup.position.x = posisiX(i);
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, induk: THREE.Object3D = grup) => {
      const hasil = new THREE.Mesh(geo, mat);
      hasil.position.set(x, y, z);
      induk.add(hasil);
      return hasil;
    };
    const badan = mesh(badanGeo, kardus, 0, TINGGI / 2, 0);
    badan.castShadow = badan.receiveShadow = true;
    const muka = simpan(teksturMuka(paslon, () => { perlu = true; }));
    muka.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mukaMesh = mesh(mukaGeo, simpan(new THREE.MeshStandardMaterial({ map: muka, roughness: 0.8 })), 0, TINGGI / 2, TEBAL / 2 + 0.004);
    mukaMesh.receiveShadow = true;
    for (const sisi of [-1, 1]) {
      mesh(peganganGeo, gelap, sisi * (LEBAR / 2 + 0.003), 1.45, 0).rotation.y = (sisi * Math.PI) / 2;
    }
    // Jendela mika khas kotak suara. Isinya cepat tampak penuh sehingga hanya
    // memberi kesan, bukan alat menghitung.
    mesh(jendelaGeo, gelap, 0, 0.24, TEBAL / 2 + 0.008);
    const isi = new THREE.InstancedMesh(lembarGeo, kertas, SURAT_JENDELA);
    simpan(isi);
    for (let k = 0; k < SURAT_JENDELA; k++) {
      const kolom = k % 8, baris = Math.floor(k / 8), geser = ((k * 7 + i * 3) % 5) / 5 - 0.4;
      v.set(-0.49 + kolom * 0.14 + geser * 0.05, 0.155 + baris * 0.1 + geser * 0.02, TEBAL / 2 + 0.012 + k * 0.0012);
      isi.setMatrixAt(k, m.compose(v, q.setFromEuler(e.set(0, 0, geser * 1.3)), skala.setScalar(1)));
    }
    isi.count = 0;
    isi.frustumCulled = false;
    grup.add(isi);
    mesh(jendelaGeo, kaca, 0, 0.24, TEBAL / 2 + 0.04);

    const tutup = new THREE.Group();
    tutup.position.y = TINGGI + TUTUP / 2;
    grup.add(tutup);
    const tutupMesh = mesh(tutupGeo, kardus, 0, 0, 0, tutup);
    tutupMesh.castShadow = tutupMesh.receiveShadow = true;
    const bibir = mesh(bibirGeo, lipatan, 0, TUTUP / 2 + 0.002, 0, tutup);
    const celah = mesh(celahGeo, gelap, 0, TUTUP / 2 + 0.004, 0, tutup);
    bibir.rotation.x = celah.rotation.x = -Math.PI / 2;
    const segel = mesh(segelGeo, segelMat, 0, TUTUP / 2 + 0.012, 0, tutup);
    segel.castShadow = true;
    scene.add(grup);
    return { grup, isi, segel, suara: 0, pantul: 0, angkat: 0 };
  });

  // ---- Surat terbang ----
  const suratGeo = simpan(new THREE.PlaneGeometry(0.52, 0.68));
  const suratMesh = simpan(new THREE.InstancedMesh(suratGeo, kertas, SURAT_MAKS));
  suratMesh.frustumCulled = false;
  suratMesh.count = 0;
  scene.add(suratMesh);
  const surat: { paslon: number; umur: number; asalX: number; asalZ: number; putar: number }[] = [];
  const antre: number[] = [];

  let tampilan: TampilanKotak = { mode: "tunggu", fokus: null, kilas: null, calon: [] };
  let kurangiGerak = opsi.kurangiGerak;
  let segel = 1;
  let redup = 0;
  let dekat = 0;
  let terangKilas = 0;
  let fokusX = 0;
  let waktu = 0;
  let sebelumnya = 0;
  let bingkai = 0;
  let selesai = false;
  let lebar = 1;
  let tinggi = 1;
  let jauh = 12;

  /** Lampu singgah di tiap kotak bergantian, bolak-balik dari kiri ke kanan. */
  function giliranSorot(calon: number[]) {
    const daftar = calon.length ? calon : kotak.map((_, i) => i);
    const putaran = Math.max(1, 2 * (daftar.length - 1));
    const k = Math.floor(waktu / 0.55) % putaran;
    return daftar[k < daftar.length ? k : putaran - k];
  }

  function mendarat(paslon: number) {
    const target = kotak[paslon];
    target.suara++;
    target.pantul = 1;
    target.isi.count = isiJendela(target.suara);
  }

  const isiJendela = (suara: number) => Math.round(SURAT_JENDELA * (1 - Math.exp(-suara / 9)));

  function ukuran() {
    lebar = Math.max(1, host.clientWidth);
    tinggi = Math.max(1, host.clientHeight);
    renderer.setSize(lebar, tinggi, false);
    camera.aspect = lebar / tinggi;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    jauh = Math.max(3.05 / tan, (lebarMeja / 2 - 0.1) / (tan * camera.aspect)) + 0.6;
    // Umbul-umbul selalu di tepi atas layar, tidak turun menimpa judul.
    umbul.position.y = (jauh - 0.6) * tan - 3.05;
    kabut.near = jauh + 5;
    kabut.far = jauh + 34;
    camera.updateProjectionMatrix();
    perlu = true;
  }

  function gambar(sekarang: number) {
    if (selesai) return;
    bingkai = requestAnimationFrame(gambar);
    const dt = sebelumnya ? Math.min((sekarang - sebelumnya) / 1000, 0.06) : 0;
    sebelumnya = sekarang;
    waktu += dt;
    // Pergerakan halus menuju nilai tujuan, tidak bergantung pada fps.
    const menuju = (nilai: number, tujuan: number, laju: number) => {
      const hasil = kurangiGerak ? tujuan : nilai + (tujuan - nilai) * (1 - Math.exp(-dt * laju));
      if (Math.abs(hasil - nilai) > 0.0002) perlu = true;
      return Math.abs(tujuan - hasil) < 0.0002 ? tujuan : hasil;
    };

    while (antre.length && surat.length < SURAT_MAKS) {
      const paslon = antre.shift()!;
      // Tiap surat datang dari arah penonton dengan jalur sedikit berbeda.
      surat.push({ paslon, umur: 0, asalX: posisiX(paslon) * 0.35 + (Math.random() - 0.5) * 3, asalZ: 4.6 + Math.random(), putar: (Math.random() - 0.5) * 3 });
    }
    for (let i = surat.length - 1; i >= 0; i--) {
      surat[i].umur += dt;
      if (surat[i].umur >= LAMA_TERBANG) {
        mendarat(surat[i].paslon);
        surat.splice(i, 1);
      }
      perlu = true;
    }
    surat.forEach((lembar, i) => {
      const maju = lembar.umur / LAMA_TERBANG;
      const terbang = halus(Math.min(1, maju / 0.66));
      const masuk = halus(Math.max(0, (maju - 0.66) / 0.34));
      const x = posisiX(lembar.paslon);
      v.set(
        THREE.MathUtils.lerp(lembar.asalX, x, terbang),
        THREE.MathUtils.lerp(-0.9, PUNCAK + 0.5, terbang) + Math.sin(terbang * Math.PI) * 0.75 - masuk * 0.95,
        THREE.MathUtils.lerp(lembar.asalZ, 0, terbang),
      );
      const sisa = 1 - terbang;
      e.set(-0.5 * sisa, lembar.putar * sisa, lembar.putar * 0.35 * sisa);
      suratMesh.setMatrixAt(i, m.compose(v, q.setFromEuler(e), skala.setScalar(0.75 + 0.25 * terbang)));
    });
    suratMesh.count = surat.length;
    suratMesh.instanceMatrix.needsUpdate = true;

    const { mode, fokus, kilas, calon } = tampilan;
    segel = menuju(segel, mode === "memilih" ? 0 : 1, mode === "memilih" ? 5 : 3.5);
    const tegang = mode === "tegang" && !kurangiGerak;
    if (tegang) perlu = true;
    redup = menuju(redup, mode === "tegang" || mode === "buka" ? 1 : mode === "segel" ? 0.45 : mode === "juara" ? 0.8 : mode === "selesai" ? 0.5 : 0, 2.5);
    dekat = menuju(dekat, fokus !== null && mode === "buka" ? 1 : 0, 2);
    const tujuanX = tegang ? posisiX(giliranSorot(calon)) : fokus !== null ? posisiX(fokus) : 0;
    fokusX = menuju(fokusX, tujuanX, tegang ? 7 : 4.5);
    langit.intensity = 1.7 - redup * 1.25;
    utama.intensity = 2.7 - redup * 2.05;
    sorot.intensity = redup * (tegang || fokus !== null ? 62 : 0) * (1 + (mode === "juara" ? 0.5 : 0) * redup);
    sorot.position.x = fokusX * 0.7;
    sorot.target.position.set(fokusX, 1.1, 0.2);
    terangKilas = menuju(terangKilas, kilas !== null ? 1 : 0, 4);
    sorotKilas.intensity = terangKilas * 38;
    if (kilas !== null) {
      sorotKilas.position.x = posisiX(kilas) * 0.7;
      sorotKilas.target.position.set(posisiX(kilas), 1.1, 0);
    }

    kotak.forEach((satu, i) => {
      satu.angkat = menuju(satu.angkat, (mode === "juara" || mode === "selesai") && fokus === i ? 1 : 0, 2.2);
      if (satu.pantul > 0) {
        satu.pantul = Math.max(0, satu.pantul - dt * 3.2);
        perlu = true;
      }
      const pantul = kurangiGerak ? 0 : Math.sin(satu.pantul * Math.PI) * 0.035;
      satu.grup.scale.set(1 + pantul * 0.6, 1 - pantul, 1 + pantul * 0.6);
      satu.grup.position.set(posisiX(i), satu.angkat * 0.16, satu.angkat * 0.55);
      satu.segel.visible = segel > 0.02;
      satu.segel.position.y = TUTUP / 2 + 0.012 + (1 - segel) * 1.6;
      satu.segel.scale.setScalar(Math.min(1, segel * 1.4));
    });

    if (!perlu) return;
    perlu = false;
    // Saat satu kotak dibuka, kamera mendekat sedikit; kotak lain tetap terlihat.
    const jarak = jauh * (1 - dekat * 0.04);
    camera.position.set(fokusX * dekat * 0.12, 2.7 + jarak * 0.09, jarak);
    camera.lookAt(fokusX * dekat * 0.08, 1.4, 0);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    kotak.forEach((satu, i) => {
      const { x, y, z } = satu.grup.position;
      tempel(opsi.nama[i], x, -0.24, 1.2);
      tempel(opsi.angka[i], x, y + PUNCAK + 0.12, z);
    });
  }

  function tempel(elemen: HTMLElement | null, x: number, y: number, z: number) {
    if (!elemen) return;
    v.set(x + JARAK * 0.46, y, z).project(camera);
    const kanan = v.x;
    v.set(x, y, z).project(camera);
    elemen.style.setProperty("--x", `${((v.x + 1) / 2) * lebar}px`);
    elemen.style.setProperty("--y", `${((1 - v.y) / 2) * tinggi}px`);
    elemen.style.setProperty("--w", `${(kanan - v.x) * lebar}px`);
  }

  const pengamat = new ResizeObserver(ukuran);
  pengamat.observe(host);
  ukuran();
  const saatTampak = () => {
    cancelAnimationFrame(bingkai);
    sebelumnya = 0;
    perlu = true;
    if (!document.hidden) bingkai = requestAnimationFrame(gambar);
  };
  const saatHilang = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(bingkai);
    renderer.domElement.style.visibility = "hidden";
    opsi.onGagal();
  };
  document.addEventListener("visibilitychange", saatTampak);
  renderer.domElement.addEventListener("webglcontextlost", saatHilang);
  bingkai = requestAnimationFrame(gambar);

  return {
    tampilkan(berikutnya) {
      tampilan = berikutnya;
      // Surat yang masih mengantre tidak boleh terbang di tengah pengumuman.
      if (berikutnya.mode !== "memilih" && berikutnya.mode !== "segel") antre.splice(0).forEach(mendarat);
      perlu = true;
    },
    kirimSurat(paslon) {
      if (!kotak[paslon]) return;
      // Tanpa animasi (gerak dikurangi atau tab tersembunyi) surat langsung masuk.
      if (kurangiGerak || document.hidden) mendarat(paslon);
      else antre.push(paslon);
      perlu = true;
    },
    isi(suara) {
      surat.length = antre.length = 0;
      kotak.forEach((satu, i) => {
        satu.suara = suara[i] ?? 0;
        satu.isi.count = isiJendela(satu.suara);
        satu.pantul = 0;
      });
      perlu = true;
    },
    aturGerak(kurangi) {
      kurangiGerak = kurangi;
      perlu = true;
    },
    dispose() {
      selesai = true;
      cancelAnimationFrame(bingkai);
      pengamat.disconnect();
      document.removeEventListener("visibilitychange", saatTampak);
      renderer.domElement.removeEventListener("webglcontextlost", saatHilang);
      buang.forEach((benda) => benda.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

function kanvas(lebar: number, tinggi: number) {
  const elemen = document.createElement("canvas");
  elemen.width = lebar;
  elemen.height = tinggi;
  return { elemen, c: elemen.getContext("2d")! };
}

function tekstur(elemen: HTMLCanvasElement) {
  const hasil = new THREE.CanvasTexture(elemen);
  hasil.colorSpace = THREE.SRGBColorSpace;
  return hasil;
}

/** Muka kotak: kop, nomor, foto paslon, lalu ruang jendela mika di bawah. */
function teksturMuka(paslon: PaslonKotak, onUbah: () => void): THREE.CanvasTexture {
  const { elemen, c } = kanvas(768, 1004);
  const warna = WARNA_PASLON[(paslon.nomorUrut - 1 + WARNA_PASLON.length) % WARNA_PASLON.length];
  const hasil = tekstur(elemen);
  const FX = 72, FY = 214, FL = 624, FT = 556;

  const lukis = (foto?: HTMLImageElement) => {
    c.fillStyle = "#f8f6f0";
    c.fillRect(0, 0, 768, 1004);
    c.fillStyle = warna;
    c.fillRect(0, 0, 768, 176);
    c.fillStyle = "#fff";
    c.beginPath();
    c.arc(118, 88, 62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = warna;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "800 92px Inter, Arial, sans-serif";
    c.fillText(String(paslon.nomorUrut), 118, 94);
    c.fillStyle = "#fff";
    c.textAlign = "left";
    c.font = "800 68px Inter, Arial, sans-serif";
    c.fillText("KOTAK SUARA", 206, 72, 520);
    c.font = "600 30px Inter, Arial, sans-serif";
    c.fillText("PEMILIHAN LAJNAH", 210, 128, 510);
    c.fillStyle = "#fff";
    c.fillRect(FX - 12, FY - 12, FL + 24, FT + 24);
    c.strokeStyle = warna;
    c.lineWidth = 6;
    c.strokeRect(FX - 12, FY - 12, FL + 24, FT + 24);
    c.save();
    c.beginPath();
    c.rect(FX, FY, FL, FT);
    c.clip();
    if (foto) {
      const skala = Math.max(FL / foto.naturalWidth, FT / foto.naturalHeight);
      const w = foto.naturalWidth * skala, h = foto.naturalHeight * skala;
      // Potongan condong ke atas agar wajah tidak terpotong.
      c.drawImage(foto, FX + (FL - w) / 2, FY + (FT - h) * 0.2, w, h);
    } else {
      siluet(c, FX, FY, FL, FT, warna);
    }
    c.restore();
    hasil.needsUpdate = true;
    onUbah();
  };

  lukis();
  if (paslon.fotoUrl) {
    const foto = new Image();
    foto.crossOrigin = "anonymous";
    foto.onload = () => { if (foto.naturalWidth) lukis(foto); };
    // WebGL menolak gambar lintas situs tanpa izin CORS. Bila itu terjadi, foto
    // diambil lewat pengoptimal gambar di server sendiri.
    const url = paslon.fotoUrl;
    foto.onerror = () => {
      foto.onerror = null;
      if (url.startsWith("https://")) foto.src = `/_next/image?url=${encodeURIComponent(url)}&w=1080&q=75`;
    };
    foto.src = url;
  }
  return hasil;
}

/** Pengganti foto: dua sosok berpeci. */
function siluet(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, warna: string) {
  c.fillStyle = warna;
  c.globalAlpha = 0.22;
  c.fillRect(x, y, w, h);
  c.globalAlpha = 1;
  for (const [dx, kulit] of [[0.31, "#c98f64"], [0.69, "#d9a67c"]] as const) {
    const cx = x + w * dx;
    c.fillStyle = "#fbfaf5";
    c.beginPath();
    c.ellipse(cx, y + h * 1.02, w * 0.2, h * 0.42, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = kulit;
    c.fillRect(cx - 26, y + h * 0.52, 52, 74);
    c.beginPath();
    c.ellipse(cx, y + h * 0.42, 72, 90, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#1c1c1f";
    c.beginPath();
    c.moveTo(cx - 76, y + h * 0.36);
    c.lineTo(cx - 66, y + h * 0.2);
    c.lineTo(cx + 66, y + h * 0.2);
    c.lineTo(cx + 76, y + h * 0.36);
    c.closePath();
    c.fill();
  }
}

function teksturSurat() {
  const { elemen, c } = kanvas(128, 168);
  c.fillStyle = "#fffdf6";
  c.fillRect(0, 0, 128, 168);
  c.strokeStyle = "#b9b3a2";
  c.lineWidth = 3;
  c.strokeRect(3, 3, 122, 162);
  c.fillStyle = "#0d6b61";
  c.fillRect(14, 14, 100, 16);
  c.fillStyle = "#d8d2c2";
  for (const y of [120, 134, 148]) c.fillRect(22, y, 84, 5);
  c.strokeStyle = "#0d6b61";
  c.lineWidth = 9;
  c.beginPath();
  c.moveTo(42, 74);
  c.lineTo(58, 92);
  c.lineTo(88, 52);
  c.stroke();
  return tekstur(elemen);
}

function teksturSegel() {
  const { elemen, c } = kanvas(256, 384);
  c.fillStyle = "#c0392b";
  c.fillRect(0, 0, 256, 384);
  c.fillStyle = "#fff";
  c.fillRect(0, 26, 256, 8);
  c.fillRect(0, 350, 256, 8);
  c.font = "800 66px Inter, Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("SEGEL", 128, 192);
  return tekstur(elemen);
}

function teksturTirai() {
  const { elemen, c } = kanvas(1024, 64);
  for (let x = 0; x < 1024; x++) {
    const lipat = 0.5 + 0.5 * Math.sin((x / 1024) * Math.PI * 2 * 16);
    c.fillStyle = `hsl(174 72% ${11 + lipat * 9}%)`;
    c.fillRect(x, 0, 1, 64);
  }
  const hasil = tekstur(elemen);
  hasil.wrapS = THREE.RepeatWrapping;
  hasil.repeat.x = 3;
  return hasil;
}

function umbulUmbul(simpan: <T extends { dispose: () => void }>(benda: T) => T) {
  const jumlah = 64;
  const bentuk = new THREE.Shape([new THREE.Vector2(-0.2, 0), new THREE.Vector2(0.2, 0), new THREE.Vector2(0, -0.46)]);
  const mesh = simpan(new THREE.InstancedMesh(
    simpan(new THREE.ShapeGeometry(bentuk)),
    simpan(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide })),
    jumlah,
  ));
  const benda = new THREE.Object3D();
  const merah = new THREE.Color(0xc62f2a), putih = new THREE.Color(0xf5f1e6);
  for (let i = 0; i < jumlah; i++) {
    const x = (i - (jumlah - 1) / 2) * 0.46;
    const fase = (((x / 7.4) % 1) + 1) % 1;
    benda.position.set(x, 4.75 - Math.sin(fase * Math.PI) * 0.55, -3.9);
    benda.rotation.z = -Math.cos(fase * Math.PI) * 0.22;
    benda.updateMatrix();
    mesh.setMatrixAt(i, benda.matrix);
    mesh.setColorAt(i, i % 2 ? putih : merah);
  }
  mesh.frustumCulled = false;
  return mesh;
}
