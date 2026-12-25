# Layar acara pemilihan lajnah

Layar proyektor untuk pemilihan rois lajnah di `/pemilihan-lajnah/[id]/layar`. Pemilihan OSIM masih memakai tampilan lama (`election-display-osim.tsx`) dan tidak mengikuti dokumen ini.

## Keputusan bersama

- Setiap paslon mempunyai kotak bergaya kotak suara pemilu dengan foto dari halaman admin. Setiap suara mengirim surat ke kotak paslon yang dipilih, tanpa angka.
- Perolehan tiap paslon dirahasiakan selama pemilihan dan baru dibuka saat pengumuman. Pengguna sadar bahwa surat yang masuk bisa dihitung penonton yang teliti; ini diterima karena pemilihannya sekitar 5 menit dan masa jabatannya sebulan.
- Admin membuka dan menutup sesi. Batas waktu, bila dipilih, menutup kotak dengan sendirinya.
- Identitas pemilih tidak ditampilkan. Layar memakai login dan izin `lajnah_manage`.
- Suara tertinggi menang; bila seri, nomor urut terkecil. Seluruh paslon menjadi anggota lajnah saat sesi ditutup.

## Alur

1. **Menunggu.** Kotak tersegel. Tombol "Siapkan layar dan suara" mengaktifkan layar penuh dan bunyi sekaligus, karena browser hanya mengizinkan keduanya setelah ada klik.
2. **Hitungan 5-4-3-2-1.** Dimulai saat admin menekan Buka. `dibukaAt` diisi waktu selesainya hitungan (`JEDA_MULAI_MS`), sehingga layar dan HP menghitung dari jam server yang sama dan server menolak suara sebelum waktunya. Lama memilih dihitung sejak hitungan selesai.
3. **Memilih.** Surat masuk ke kotak. Isi jendela kotak cepat tampak penuh sehingga hanya memberi kesan ramai atau sepi. Sepuluh detik terakhir memakai bunyi peringatan yang makin rapat dan ditutup bunyi panjang.
4. **Pengumuman.** Kotak disegel, jumlah suara disebut, lalu hasil dibuka dari peringkat terbawah sampai peringkat 3. Peringkat 1 diumumkan sebelum peringkat 2 supaya juaranya tidak tertebak lebih dulu. Angka peringkat 2 menyusul dengan lampu tambahan sebentar, sementara lampu utama tetap di juara.

Penutupan oleh admin langsung masuk ke pengumuman tanpa hitungan. Tanpa satu pun suara, layar menyatakan tidak ada pasangan yang bisa diumumkan. Layar yang dibuka di tengah pemilihan menampilkan isi kotak tanpa memutar ulang surat lama; layar yang dibuka setelah selesai langsung menampilkan hasil dan menyediakan "Putar ulang pengumuman".

## Menahan hasil

Angka ditahan di server, bukan sekadar disembunyikan di tampilan. `waktuHasilTerbuka` menghitung akhir pengumuman dari `ditutupAt` dan durasi di `kotak-suara-ceremony.ts`; tidak ada kolom basis data baru. Sebelum waktu itu:

- HP santri menerima `null` untuk total dan perolehan, baik dari API maupun SSE. Suara baru juga tidak memicu kiriman SSE ke santri.
- Halaman admin menerima total suara, tetapi perolehan per paslon `null`. Jawaban penutupan tidak menyebut pemenang.
- Hanya layar acara (`?untuk=layar` dan SSE admin) yang menerima perolehan, karena harus mengirim surat ke kotak yang benar. Panitia dengan izin `lajnah_manage` secara teknis masih bisa membacanya.

Mengubah durasi tahap di `kotak-suara-ceremony.ts` otomatis menggeser waktu hasil terbuka di HP dan admin.

## Berkas

- `src/lib/kotak-suara-ceremony.ts`: urutan dan durasi pengumuman, dipakai layar dan server.
- `src/components/pemilihan/kotak-suara-panggung.tsx`: tampilan panggung, dipakai layar asli dan demo.
- `src/components/pemilihan/kotak-suara-scene.ts`: adegan Three.js. Tanpa WebGL, kartu nama menggantikannya dan alur tetap jalan.
- `src/components/pemilihan/kotak-suara-bunyi.ts`: bunyi hitung mundur, dibuat di browser tanpa berkas audio.
- `src/components/pemilihan/kotak-suara-layar.tsx`: data asli untuk layar acara.
- `src/lib/pemilihan-lajnah.ts` dan `pemilihan-lajnah-hub.ts`: aturan waktu, penahanan hasil, dan SSE.

Demo ada di `/pemilihan-lajnah/demo-kotak`. Suaranya dibuat di browser dan tidak pernah ditulis ke database; dari sesi yang ada, demo hanya membaca nama dan foto paslon. `/pemilihan-lajnah/demo` masih menampilkan desain layar sebelumnya.

## Waktu dan konsistensi

Jam tampilan diselaraskan terhadap waktu server. Pencatatan suara dan penutupan diserialkan per sesi untuk mencegah suara terlambat mengubah hasil akhir. Penutupan otomatis dipersistenkan pada permintaan berikutnya; penerimaan suara tetap menolak batas waktu yang telah lewat. Layar mengambil data setiap tiga detik dan dua kali per detik mendekati batas waktu, di samping SSE. Bila waktu habis saat koneksi terputus, layar berhenti di "Waktu habis" sampai server memastikan hasilnya.

HP yang belum menampilkan sesi terbuka memeriksa tiap 5 detik selama halamannya terlihat, supaya sebagian besar sempat melihat hitungan pembukaan.

## Belum dikerjakan

Karakter bernama pemilih yang mengantre ke kotak.
