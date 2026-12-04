# AlirMonitor

Dashboard monitoring debit air untuk lima sensor YF-S401. Antarmuka dibuat dengan HTML, CSS, JavaScript modules, Chart.js, dan Firebase Realtime Database.

## Menjalankan

Jalankan server statis dari folder proyek, lalu buka `http://localhost:5500`:

```powershell
python -m http.server 5500
```

Tanpa konfigurasi Firebase, dashboard menampilkan `Menunggu data dari ESP32` dan tidak mengisi angka contoh.

## Publikasi GitHub Pages

Workflow `.github/workflows/pages.yml` menerbitkan isi folder proyek sebagai situs statis setelah ada push ke branch `main` atau workflow dijalankan manual. Buat repositori GitHub publik, push proyek ke branch `main`, lalu pastikan **Settings > Pages > Build and deployment** menggunakan **GitHub Actions**. URL publik akan muncul di halaman Pages dan di hasil workflow setelah deployment berhasil.

## Menghubungkan Firebase

Isi `firebase-config.js` hanya setelah menerima konfigurasi aplikasi web Firebase dan struktur Realtime Database yang digunakan ESP32:

- `firebaseConfig`: konfigurasi aplikasi web dari Firebase Console. Jangan masukkan service-account key atau kredensial admin.
- `databasePaths.current`: path aktual untuk satu pengukuran terbaru.
- `databasePaths.history`: path aktual untuk kumpulan riwayat pengukuran.
- `fieldPaths`: nama field atau path bertitik relatif terhadap setiap data pengukuran, untuk timestamp, debit master, empat cabang, threshold, dan status ESP32.
- `statusValues`: nilai status persis seperti yang dikirim ESP32.

Contoh path/field sengaja tidak disediakan. `fieldPaths` harus menunjuk ke nilai numerik untuk pembacaan debit dan threshold. Timestamp dapat berupa epoch milliseconds atau string tanggal yang dapat dibaca browser. `history` dapat berupa objek berisi record atau array record.

Pastikan aturan keamanan Realtime Database mengizinkan akses baca yang sesuai dengan autentikasi aplikasi. Jangan membuka akses tulis publik untuk dashboard.

## Pembagian Kode

- `index.html`: struktur dan komponen dashboard.
- `styles.css`: tampilan dan tata letak responsif.
- `firebase-config.js`: konfigurasi, path, pemetaan field, dan label status yang harus disesuaikan.
- `firebase-service.js`: listener realtime dan normalisasi nilai dari Firebase. Menghitung Qc dan ΔQ untuk ditampilkan; tidak menentukan status kebocoran.
- `dashboard.js`: pembaruan tampilan, grafik, filter riwayat, dan ekspor CSV. Status hanya dicocokkan dengan nilai keputusan ESP32.