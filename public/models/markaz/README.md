# Aset Jelajah Markaz

Folder `bangunan/` berisi 15 bangunan asli Markaz dari model milik pengguna (Januari 2027),
dikecilkan dengan `scripts/prepare-denah-models.ts`. Lihat `docs/denah-editor-3d.md`.

Model dan preview selain folder itu: Kenney (https://kenney.nl), CC0 1.0.
Lisensi asli masing-masing paket disertakan dalam direktori ini.

| Berkas | Paket resmi | Model asal |
| --- | --- | --- |
| house-a.glb | https://kenney.nl/assets/city-kit-suburban | building-type-a |
| house-b.glb | https://kenney.nl/assets/city-kit-suburban | building-type-h |
| house-c.glb | https://kenney.nl/assets/city-kit-suburban | building-type-r |
| hall.glb | https://kenney.nl/assets/city-kit-industrial | building-i |

Diambil 14 November 2026 melalui tautan unduh resmi Kenney.
Perubahan: tekstur PNG eksternal ditanam ke GLB; geometri dan animasi asli dipertahankan.
Reproduksi: ekstrak paket resmi ke direktori bernama seperti slug paket, lalu jalankan
`python3 scripts/prepare-markaz-assets.py /path/to/extracted-packs` dari proyek.

Warung pilihan pengguna belum dibundel:
https://sketchfab.com/3d-models/warung-3c5842cb2c1645d097ab51caee53af9d
Pembuat: alterego.visual. CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
API resmi menyatakan dapat diunduh, tetapi endpoint unduhan memerlukan autentikasi.
Menunggu berkas unduhan resmi dari pengguna; tidak memakai model pengganti.
Saat berkas tersedia: tanam tekstur, periksa ukuran/vertex, tambahkan kredit pembuat
beserta sumber dan perubahan pada tampilan peta sebelum menerbitkannya.
