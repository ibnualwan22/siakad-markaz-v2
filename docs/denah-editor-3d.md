# Editor kawasan di Admin / Denah Lokasi Sakan

Pengguna menyetujui editor di halaman admin dan koleksi model sederhana lebih dahulu. Editor memperluas mode jelajah orang ketiga yang sudah ada. Aset mandiri GLB dapat diunggah, kemudian ditempatkan seperti aset bawaan.

## Keputusan dan kontrak tampilan

- Tombol Editor 3D di Denah Lokasi Sakan, hanya untuk ADMIN. Tampilan pengelolaan titik/foto tetap tersedia.
- Koleksi kiri, kanvas tengah, properti kanan; toolbar pindah/putar/ukuran, undo/redo, titik awal, simpan draf, coba jelajah, terbitkan. Panel ditumpuk pada layar kecil; pekerjaan penyusunan utama ditujukan ke laptop.
- Klik bangunan referensi untuk menggantinya dengan model, atau menyembunyikannya. Data OSM asli tetap utuh; perubahan disimpan sebagai susunan objek dan daftar bangunan yang disembunyikan.
- Aset bawaan: gedung dengan lantai/atap/warna, gerbang, pohon, pagar, bangku, lampu, papan nama. Ukuran dalam meter, putaran derajat, semua berdiri di tanah. Model impor mempertahankan material aslinya.
- Draf tidak dibaca santri. Terbitkan menyimpan snapshot yang diperiksa server; tersedia satu versi terbit sebelumnya untuk pemulihan. Revisi optimistis mencegah dua admin saling menimpa tanpa pemberitahuan.
- Saat pratinjau, sistem jelajah dan aturan tabrakan yang sama digunakan. Titik awal harus bebas hambatan. Bangunan pengganti menghapus hambatan asli; gerbang menyediakan celah tengah untuk berjalan.

## Penyimpanan dan batas awal

Tabel Prisma khusus menyimpan draf/versi terbit dan metadata aset. Berkas GLB disimpan sebagai raw asset di Cloudinary yang sudah digunakan aplikasi. Semua API penulisan memeriksa sesi ADMIN, masa sesi, dan asal permintaan. Model maksimal 3 MiB dengan tekstur tertanam PNG/JPEG; kompresi yang memerlukan decoder tambahan belum diterima. Tidak menjalankan skrip atau mengambil resource eksternal dari isi GLB. Maksimal 150 objek tambahan; aset tetap harus ringan untuk HP.

Penyimpanan bukan localStorage: hasil tetap tersedia di perangkat lain. Pratinjau boleh memakai draf lokal yang belum disimpan. Keluar saat ada perubahan menampilkan pilihan tetap tinggal/membuang perubahan. Kegagalan server, konflik revisi, unggahan, dan WebGL menampilkan pesan yang dapat ditindaklanjuti; tidak mengklaim berhasil sebelum server mengonfirmasi.

## Penerimaan

Uji validasi payload/GLB, penggantian hambatan, rotasi dan jalur gerbang, spawn yang terhalang, otorisasi API, konflik revisi, isolasi draf/terbit. Periksa browser untuk menambah/mengubah/duplikasi/hapus, undo/redo, simpan dan muat lagi, pratinjau, terbitkan, gagal simpan, dan ukuran layar kecil. Tidak menerbitkan perubahan kawasan pengguna sebagai bagian pengujian.

## Hasil implementasi dan pemeriksaan

Editor dan pratinjau telah diperiksa di Chromium pada ukuran desktop dan HP: penggantian bangunan, seret pegangan objek, properti, undo/redo, salin/hapus, draf, muat ulang, konflik revisi, publikasi pada server simulasi, serta gerakan keyboard di pratinjau. Handler API diuji dengan penyimpanan simulasi untuk otorisasi, masa sesi, revisi, isolasi draf, dan pemulihan versi. Satu GLB uji kecil berhasil diunggah dan diunduh lewat Cloudinary, kemudian dihapus kembali.

Dua tabel editor dibuat melalui transaksi SQL dari migrasi `20261114100000_denah_editor_3d`, tanpa mengubah tabel lama. Lingkungan database saat pemeriksaan tidak mempunyai tabel pencatatan `_prisma_migrations`; migrasi lain tidak dijalankan. Tidak ada draf atau versi terbit yang dibuat selama pengujian database. Deployment aplikasi belum dilakukan.

### Perbaikan penolakan asal permintaan

Pemeriksaan awal membandingkan `Origin` browser langsung dengan `request.url`. Pada deployment Docker/proxy, URL server dapat berupa HTTP internal sedangkan browser menggunakan HTTPS publik. Pemeriksaan sekarang memakai `X-Forwarded-Host` (atau `Host`) dan `X-Forwarded-Proto` untuk mencocokkan alamat publik. Proxy deployment harus menimpa kedua header ini dengan alamat yang diterimanya, bukan meneruskan nilai kiriman klien tanpa pemeriksaan. Domain lain, subdomain berbeda, port berbeda, metadata cross-site, serta header penerusan ambigu tetap ditolak. Hak akses akun dan pemeriksaan sesi tetap berlaku.

Regresi kasus proxy dan penolakan domain asing terdapat di `tests/denah-request-origin.test.ts`; kasus aset/objek di `tests/denah-scene.test.ts` dan gerakan di `tests/markaz-explore.test.ts`.

## Aset bawaan (14 November 2026)

Keputusan: gunakan tiga rumah Kenney City Kit Suburban untuk mengganti seluruh bangunan
referensi pada peta, serta karakter buatan sendiri sebagai pemain (lihat dokumen jelajah). Gedung `building-i`
dari City Kit Industrial tersedia sebagai calon aula di koleksi admin; admin menentukan
posisi aula dan papan namanya. Aset di-host lokal, tekstur tertanam, lisensi CC0 disertakan
di `public/models/markaz`. Tidak memerlukan seed database atau layanan CDN eksternal.

Rumah mengikuti sumbu tepi terpanjang bangunan, dengan jarak tepi 10%; bentuk footprint
menjadi persegi panjang berorientasi (pendekatan visual, bukan survei bangunan asli).
Collider pemain menggunakan ukuran yang sama. Varian dipilih secara deterministik dari
ID peta. Instancing per varian/blok 60 meter menghemat draw call; rumah dasar tidak
menghabiskan batas 150 objek tambahan. Model yang sebelumnya diganti/disembunyikan admin
masih dihormati. Pilih rumah lalu pilih aset untuk membuat salinan yang dapat digeser,
diputar, dan diubah ukurannya. Menghapus pengganti memunculkan rumah dasar kembali.

Koleksi bawaan dikenali server melalui manifest tetap, sehingga dapat disimpan dan
terbit tanpa catatan unggahan database. Aset unggahan tetap tersedia. Karakter memuat
animasi idle/walk/sprint dengan transisi; bila unduhan lokal gagal, bentuk prosedural
sementara tetap tersedia disertai pesan kesalahan. Permintaan dibatalkan dan GPU/mixer
objek dilepas saat kanvas ditutup. Total empat GLB sekitar 0,4 MiB.

Warung yang diminta: lihat `public/models/markaz/README.md`. Belum diimpor karena unduhan
resmi Sketchfab memerlukan login. Diperlukan berkas GLB/glTF dari pengguna, kemudian
validasi dan kredit CC BY 4.0 sebelum integrasi. Tidak ada lokasi warung/aula yang ditebak.

Validasi: tes GLB/manifest dan animasi, referensi aset bawaan, collision rumah berputar,
seluruh footprint nyata dan spawn, plus regresi denah. Pratinjau lokal memakai komponen
editor dan jelajah asli, API scene tiruan, dan Chromium. Tidak menulis data produksi.

### Rumah detail hanya di tepi jalan

Model Kenney dipakai untuk bangunan dengan jarak tepi footprint maksimal 4 meter dari
tepi jalan, termasuk ruang halaman depan. Perhitungan memperhitungkan lebar jalan dan
jarak antarsegmen, bukan jarak pusat bangunan, sehingga bangunan panjang di depan gang
pendek tetap terdeteksi. Data saat ini menghasilkan 502 rumah detail dan 860 rumah
sederhana. Bagian dalam blok tetap berbentuk rumah beratap pelana, dengan pintu dan dua
jendela, tetapi cukup satu mesh berwarna (26 segitiga) tanpa tekstur.

Kedua bentuk berbagi posisi, ukuran, collision, ID pemilihan, dan aturan sembunyikan/ganti
pada editor maupun jelajah. Model yang ditambahkan admin tetap memakai aset pilihannya.
Klasifikasi hanya berjalan sekali saat layer dibuat. Model detail diunduh hanya untuk
varian yang memiliki bangunan tepi jalan; saat loading/gagal, versi sederhana digunakan.
Instancing bangunan sederhana digabung per blok tanpa memisahkan varian, mengurangi draw
call awal dibanding menggunakan preset editor lengkap sebagai fallback.

Total geometri bangunan dasar berkurang dari 1.343.932 menjadi 518.088 segitiga (sekitar
61%). Ini perbandingan geometri, bukan jaminan kenaikan FPS pada HP tertentu. Warung akan
diunggah sendiri oleh pengguna melalui editor; bukan prasyarat perubahan rumah ini.

## Penataan rumah dan bangunan Markaz (25 Desember 2026)

Keputusan pengguna: hanya bangunan yang terhubung dengan web (sakan, maktab, qoah) yang
dibuat khusus. Rumah lain tetap rumah sederhana tanpa teras, tetapi dirapikan. Teras dan halaman
hanya untuk sakan, dan setiap sakan diberi tiang banner besar bertuliskan namanya.

**Rumah warga** (`src/lib/denah-layout.ts`). Baris pertama menghadap dan sejajar jalan
terdekat, dengan sisi depan 1 meter dari tepi jalan. Rumah yang masuk ke jalan dimundurkan;
rumah tanpa penghalang di depannya ditarik maju hingga 25 meter. Baris di belakang rumah
lain tetap di tempatnya. Tidak ada rumah di badan jalan atau saling bertumpuk; satu jejak
ganda di dalam bangunan lain tidak digambar. Posisi rumah karena itu tidak lagi sama
persis dengan OpenStreetMap. Data peta asli tidak diubah.

**Sakan, maktab, qoah** (`src/lib/denah-landmarks.ts`). Titik Denah Lokasi mengganti
bangunan terdekat dalam jarak 25 meter:

- Sakan: titik yang kolom Sakan-nya terisi, atau namanya memuat kata "sakan".
- Maktab dan qoah: dikenali dari nama titik ("Maktab", "Qoah", "Qo'ah", "Qa'ah").
- Titik lain tetap memakai label lama. Jumlah lantai mengikuti kolom lantai.

Bangunan yang sudah ditempatkan admin di Editor 3D tidak diganti; sakan di situ hanya
mendapat banner. Rumah warga yang bertabrakan dengan bangunan admin atau titik awal
kembali ke posisi asli, atau tidak digambar bila tetap bertabrakan. Editor menampilkan
bangunan yang sama dengan jelajah, tanpa pohon dan bayangan.

### Suasana kampung

Atas permintaan pengguna, seluruh rumah warga memakai atap genteng dan dinding beragam
warna yang dibuat dari kode (`denah-house-layer.ts`), menggantikan model Kenney sebagai
rumah dasar. Model Kenney tetap tersedia di koleksi aset editor. Sakan dibedakan dengan
atap hijau, pagar, dan banner. Jumlah lantai rumah warga adalah ilustrasi.

Pohon (`denah-trees.ts`) ditempatkan otomatis di celah tepi jalan dan tanah kosong, bukan
hasil survei. Pohon tidak menutupi bagian depan sakan, maktab, qoah, atau banner. Daun di
antara kamera dan karakter memudar agar pandangan tidak terhalang.

Bayangan hanya dihitung sekitar 48 meter dari karakter dan digambar ulang setiap karakter
berpindah 6 meter. HP memakai peta bayangan lebih kecil. Bila perangkat terus di bawah
sekitar 22 fps, ketajaman diturunkan, lalu bayangan dimatikan. Performa di HP fisik tetap
perlu diperiksa.

## Bangunan asli dan editor yang lebih mudah (Januari 2027)

Pengguna menyerahkan 17 GLB (3-48 MB) dan meminta koleksi bangunan yang bisa dipilih, tombol
hapus supaya kawasan rapi, pengubah ukuran, serta cara menggeser dan memutar yang mudah.
Lima belas di antaranya bangunan dan taman; dua lainnya karakter yang sudah dipakai jelajah.
Nama di koleksi diambil dari papan nama pada modelnya.

**Cara kerja editor**

- Klik bangunan untuk memilih, lalu seret langsung di peta. Dua pegangan di tanah memutar dan
  mengubah ukuran; tombol melayang di atasnya memutar 15°, memperbesar, mengganti, menyalin,
  dan menghapus. Panel kanan berisi penggeser dan "Hadapkan ke jalan"; angka rinci disembunyikan.
- "Pergi ke sakan" menandai bangunan di titik itu, sehingga model yang diklik langsung terpasang.
- Mode "Hapus bangunan" menghapus tiap bangunan yang diklik. Menghapus bangunan pengganti kini
  juga menghilangkan rumah aslinya; "Kembalikan bangunan semula" tersedia terpisah.
- Papan ketik: panah menggeser, Q/E memutar, +/- ukuran, Ctrl+D salin, Delete hapus, Esc batal.
- Model berukuran wajar (3-80 meter) dipasang dengan ukuran aslinya.

**Mengecilkan model** (`src/lib/denah-optimize*.ts`). Dipakai oleh unggahan di editor (di browser
admin, lewat worker) dan oleh `scripts/prepare-denah-models.ts`. Urutannya: buang alas lantai dan
rangka utilitas (untuk unggahan juga jalan di luar bangunan), perbaiki bahan, satukan bahan polos menjadi palet, buang segitiga yang tidak
pernah terlihat dari 49 arah luar, sederhanakan hingga 50.000 segitiga, kecilkan tekstur menjadi
WebP, lalu kompres Meshopt. Lima belas bangunan turun dari sekitar 308 MB menjadi sekitar 10 MB.

Editor arsitektur asal model mengekspor tekstur pustakanya dalam keadaan kosong (tampil hitam).
Warna aslinya tidak ada di berkas, jadi bagian itu diberi warna pengganti menurut namanya
(atap, dinding, lantai, kolom). Ganti `ROLE_COLORS` bila ingin warna lain.

**Memuat bertahap** (`denah-objects.ts`). Tiap model punya versi jauh (sekitar 10-120 KB) yang
dimuat lebih dulu. Model penuh dimuat dalam jarak 70 meter, paling banyak enam sekaligus, dan
dilepas setelah 110 meter. Model dipilih dan ditabrak lewat kotak sederhana.

**Unggahan** tetap di Cloudinary dan tabel `DenahAsset3D` tidak berubah. Ukuran asli dititipkan di
nama berkas; versi jauh dan gambarnya memakai nama yang sama dengan akhiran `.far.glb` dan `.png`.

**Qoah Baharun** tidak lagi dipasang khusus oleh kode jelajah. Objek lama "Gedung aula" otomatis
memakai model Qoah (`denah-real-buildings.ts`) dengan tapak yang tidak melebihi sebelumnya.

Menambah bangunan bawaan: tambahkan ke `scripts/denah-models.json`, jalankan skripnya, lalu
salin hasilnya ke `public/models/markaz/bangunan` dan perbarui `manifest.json`.
