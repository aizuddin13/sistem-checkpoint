# Sistem Checkpoint

Balas pengguna dalam Bahasa Melayu. Teks app juga dalam Bahasa Melayu.

## Konteks
- Pendakian berkumpulan besar, laluan jalan tar sahaja.
- Guru scan wristband QR di 6 titik: MULA, CP1, CP2, CP3, PUNCAK, TAMAT (muktamad).
- Anggap SEMUA checkpoint tiada internet. Scan tidak boleh bergantung pada rangkaian.
- Rekod dipindah melalui fail (Quick Share/AirDrop), dibawa jeep ke pusat, kemudian digabung dalam tab Pusat.

## Teknikal
- HTML/JS biasa tanpa build step. Hosting: GitHub Pages dari main, folder root.
- `app.js` logik, `index.html` paparan dan CSS, `sw.js` cache offline. `jsQR.js` dan `qrcode.js` ialah pustaka pihak ketiga, jangan ubah.
- Data dalam IndexedDB: students, scans (kunci `CP|ID`), meta.

## Peraturan
- Naikkan nombor versi `V` dalam `sw.js` setiap kali mana-mana fail berubah. Jika tidak, telefon kekal guna versi lama.
- Simpan ke IndexedDB dahulu, baru papar hijau.
- Gabungan rekod: masa paling awal menang; import berulang mesti selamat.
- QR mengandungi ID sahaja (BL-001). Jangan ubah format ID selepas wristband dicetak.
- "Belum tamat" mesti memasukkan sesiapa yang pernah discan tetapi tiada scan TAMAT.
- Bonus dikira MULA ke PUNCAK, bukan hingga TAMAT, supaya pelajar tidak berlumba turun.
- JANGAN commit data pelajar (acara.txt, rekod-*.txt, CSV). Repo awam.
- Uji dalam mod offline selepas setiap perubahan. Utamakan kestabilan; elak ciri baharu selepas 2 Januari.

## Status
- Lulus ujian automatik dalam Chrome desktop dengan 500 pelajar contoh.
- Belum diuji: telefon Android/iPhone sebenar, wristband bercetak, Quick Share/AirDrop.
