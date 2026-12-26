# CreditDiff — design spec (implemented)

> **Status: implemented.** This is the original product and architecture brief (Indonesian), trimmed to the
> CreditDiff sections; the RefundRoute alternative was not built. What shipped, and where it deviates from this
> brief, is documented in the [README](../../README.md#status-and-limitations).


**Stellar Hacks: Full Orbit · Panduan produk dan arsitektur · v1.0 · 24 Desember 2026**

Dua rancangan untuk tim pengembang Stellar. CreditDiff memeriksa penerima setoran dan RefundRoute mengatur pengembalian dana pesanan.

Versi ini berisi 12 diagram Mermaid yang bisa diedit. Buka dalam penampil Markdown yang mendukung Mermaid, misalnya GitHub. Nomor bagian mengikuti PDF.

## Daftar isi

**Panduan keputusan**
- [01 · Pilih satu produk untuk dibuktikan](#hal-2)
- [02 · Apa yang akan dinilai juri?](#hal-3)
- [03 · Bagaimana Stellar membedakan tujuan?](#hal-4)
- [04 · Di bagian mana idenya berbeda?](#hal-5)

**CreditDiff**
- [A1 · CreditDiff](#hal-6)
- [A2 · Dari impor sampai kasus ditutup](#hal-7)
- [A3 · Tiga sumber yang saling memeriksa](#hal-8)
- [A4 · Mengunci rentang audit](#hal-9)
- [A5 · Riwayat penerima dan jejak bukti](#hal-10)
- [A6 · Format impor yang bisa diimplementasi](#hal-11)
- [A7 · Urutan keputusan per setoran](#hal-12)
- [A8 · Hasil yang bisa dihitung ulang](#hal-13)
- [A9 · Bukti yang bisa dipakai tim keuangan](#hal-14)
- [A10 · Saat hasil audit belum bisa dipercaya](#hal-15)
- [A11 · Cara membuktikan deteksi bekerja](#hal-16)
- [A12 · Siapa yang bersedia menggunakannya?](#hal-17)

**Eksekusi tim**
- [C1 · Pembagian kerja untuk satu tim](#hal-31)
- [C2 · Bangun bukti milik tim sendiri](#hal-32)
- [C3 · Apa yang perlu ada di repositori?](#hal-33)

**Rujukan**
- [R1 · Lomba, protokol dan pembacaan data](#hal-34)
- [R2 · Transaksi, standar dan katalog](#hal-35)
- [R3 · Proyek pembanding dan bukti uji](#hal-36)

---

<a id="hal-2"></a>

## 01 · Pilih satu produk untuk dibuktikan

**Panduan keputusan / Peta keputusan**

Kedua ide menyasar kesalahan berbeda dalam alur pembayaran. Pilih berdasarkan bukti yang bisa dibuat dan pengguna yang bisa diwawancarai.

> **Rekomendasi utama**  
> Pilih CreditDiff bila tim sudah bisa membaca transaksi Stellar dan mengolah CSV. Pilih RefundRoute bila ada pengembang Soroban dan akses ke pengelola tiket yang bisa menjelaskan kebijakan refund mereka.

| Pertimbangan | A  /  CreditDiff | B  /  RefundRoute |
| --- | --- | --- |
| Pertanyaan | Dana masuk ke kontrak yang benar. Siapa yang dikreditkan? | Pesanan batal. Ke mana sisa dana boleh dikirim? |
| Pembeli awal | Pemimpin operasi atau keuangan platform dengan satu vault untuk banyak pengguna. | Pengelola tiket atau penyedia checkout yang menerima pembayaran Stellar. |
| Aksi pengguna | Cocokkan event dengan daftar penerima dan jurnal kredit. Buka kasus yang berbeda. | Tetapkan jalur saat bayar. Tahan kasus meragukan. Kembalikan dana sesuai batas per pesanan. |
| Bukti terkuat | Dua kredit tertukar bisa terdeteksi meski total dan saldo per orang tampak benar. | Pembayaran 100. Refund 70 sukses, 50 ditolak, 30 sukses. Alamat bersama masuk pemeriksaan. |
| Risiko utama | Kualitas data dan independensi daftar penerima. | Keamanan kontrak, dana terkunci, identitas penerima dan kebutuhan mitra. |

### Cara memakai dokumen
- [Dasar keputusan](#hal-3) · Rubrik, mekanisme Stellar dan pembanding (PDF 3–5)
- [CreditDiff · desain](#hal-6) · Kasus, alur, arsitektur dan data (PDF 6–11)
- [CreditDiff · verifikasi](#hal-12) · Aturan, risiko, pengujian dan pilot (PDF 12–17)
- [Eksekusi tim](#hal-31) · Pembagian tugas, Testnet dan pengiriman (PDF 31–33)
- [Rujukan](#hal-34) · Dokumen teknis dan proyek pembanding (PDF 34–36)

> **Batas dokumen**  
> Spesifikasi produk dan rencana verifikasi per 24 Desember 2026. Semua layar, API, target, contoh ID pendek dan perintah proyek adalah usulan. Kedua aplikasi masih perlu dibangun dan diuji.

---

<a id="hal-3"></a>

## 02 · Apa yang akan dinilai juri?

**Panduan keputusan / Full Orbit**

Full Orbit terbuka untuk berbagai penggunaan Stellar. Bukti yang bisa dijalankan juri mendapat prioritas saat tim harus mengurangi lingkup. [01](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) [02](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) [03](https://stellarlight.xyz/api/hackathons/stellar-hacks-full-orbit)

| Rubrik | Bukti untuk CreditDiff | Bukti untuk RefundRoute |
| --- | --- | --- |
| Working product · 30 | Baca transaksi Testnet tim, muat dua CSV, temukan salah penerima, ekspor bukti dan jalankan ulang. | Kontrak Testnet, pembayaran sah, refund parsial, penolakan kelebihan dan tampilan status akhir. |
| Innovation · 25 | Periksa setiap event terhadap registri historis independen. Perlihatkan kesalahan yang lolos dua jenis cek saldo. | Gabungkan jalur yang disetujui pembayar, batas kumulatif dalam kontrak dan penahanan kasus dengan sumber bersama. |
| Market fit · 25 | Tunjukkan satu alur rekonsiliasi nyata, contoh format data anonim dan perbandingan waktu investigasi. | Tunjukkan alur pembatalan tiket, alasan kasus ditahan dan tanggapan staf ketika memeriksa instruksi pengembalian. |
| Code quality · 20 | Pisahkan pembaca RPC dari aturan murni. Uji nilai besar, duplikasi, cakupan dan ekspor deterministik. | Uji otorisasi negatif, konservasi saldo, permintaan ganda, kegagalan transfer dan pemulihan worker. |

### Syarat kirim yang perlu disiapkan
- Repositori publik berlisensi sumber terbuka di GitHub, GitLab atau Bitbucket. Sertakan seluruh kode, tujuan, pengguna sasaran, bagian simulasi dan hal yang belum selesai.
- Cantumkan bagian How to run. Tuliskan prasyarat, variabel lingkungan tanpa rahasia, satu perintah demo atau tautan aplikasi aktif. Video bersifat opsional.
- Gunakan Testnet atau Mainnet dengan ID kontrak atau beberapa hash transaksi milik proyek yang bisa diperiksa. Tunjukkan perubahan yang dikerjakan selama lomba. [03](https://stellarlight.xyz/api/hackathons/stellar-hacks-full-orbit)

> **Prioritas saat waktu sempit**  
> Untuk CreditDiff, pertahankan pembacaan event W, dua impor dan laporan satu kasus. Untuk RefundRoute, pertahankan satu alur bayar dan refund yang lengkap dengan uji batas saldo. Notifikasi otomatis, CLI tambahan dan dukungan banyak aset bisa menyusul.

> **Periode yang tercantum di salinan ketentuan**  
> 14–29 Desember 2026. Skor seri mengutamakan Working product. Pastikan jam penutupan, persyaratan peserta dan aturan terbaru di DoraHacks. Bobot di atas merupakan rubrik, sedangkan bukti untuk tiap produk adalah saran tim.

---

<a id="hal-4"></a>

## 03 · Bagaimana Stellar membedakan tujuan?

**Panduan keputusan / Dasar teknis**

Satu kontrak bisa menampung dana banyak pelanggan. Identitas pada transfer, hak atas saldo internal dan kontrol kunci perlu diuji secara terpisah.

**Diagram 01 · Dari alamat W ke bukti setoran**

```mermaid
flowchart TB
    N0["Akun pengirim<br/>G milik pembayar"]
    N1["SAC · transfer<br/>Tujuan W = C + 1001"]
    N2["Saldo kontrak C<br/>Menerima 500 token"]
    N3["Audit penerima<br/>Cari pemilik ID 1001"]
    N4["Event transfer<br/>to C · to_muxed_id 1001"]
    N5["Bukti nominal<br/>5.000.000.000 unit"]
    N0 --> N1
    N1 --> N2
    N1 --> N4
    N4 --> N3
    N4 --> N5
    classDef style14 fill:#E1F3EC,stroke:#01685C,color:#102A3C
    class N1,N4 style14
```

Contoh 500 TUSD7. Identitas aset ditentukan oleh jaringan dan kontrak token yang dipilih.

| Istilah | Konsekuensi untuk desain |
| --- | --- |
| Vault dan ledger | Vault adalah kontrak penampung dana bersama. Ledger adalah catatan keadaan jaringan pada satu urutan penutupan. RPC adalah antarmuka untuk membaca data atau mengirim transaksi. |
| G dan M | G mewakili akun klasik. M menambahkan ID multiplexing ke akun dasar. Alamat G dapat dipakai banyak pengguna oleh layanan kustodian. [06](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos) |
| C dan W | C mewakili kontrak. W menyandikan C dan ID tanpa tanda 64 bit. Protokol 30 mendukung tujuan W pada pemanggilan yang menerima MuxedAddress, misalnya transfer SAC. [04](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md) [05](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide) |
| SAC | Stellar Asset Contract menghubungkan aset Stellar dengan Soroban. Untuk aset uji tujuh desimal, simpan 1 token sebagai 10.000.000 unit dasar. [07](https://developers.stellar.org/docs/tokens/stellar-asset-contract) |
| Event | Periksa contractId milik SAC, simbol transfer, tujuan C, amount dan to_muxed_id. Cocokkan terhadap konfigurasi secara eksplisit. Transfer dari issuer bisa muncul sebagai mint. [04](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md) |
| Soroban | Lingkungan kontrak pintar Stellar. Penerimaan transfer ke W tidak otomatis memanggil fungsi kontrak tujuan. Fungsi pay perlu dipanggil langsung untuk membuat catatan escrow. |

> **Makna bukti**  
> Event memberi tahu di mana token dipindahkan. Registri menjelaskan siapa yang seharusnya dikreditkan. Bukti kontrol wallet menjelaskan siapa yang bisa mengotorisasi tindakan. Masing-masing memiliki batas.

---

<a id="hal-5"></a>

## 04 · Di bagian mana idenya berbeda?

**Panduan keputusan / Peta produk pembanding**

Pencarian melalui katalog ekosistem dan repositori publik menemukan beberapa produk dekat. Kebaruan yang masih perlu diuji berada pada alur spesifik di bawah. [18](https://raven.stellar.org/) [19](https://stellarlight.xyz/hackathons/stellar-hacks-full-orbit)

| Produk terkait | Kemiripan yang terlihat | Cara menunjukkan pembeda |
| --- | --- | --- |
| MuxPort [20](https://github.com/Ajengayukusu/muxport) | Menghitung ulang jurnal dari event dan membandingkan dengan keadaan operator. Ini pembanding terdekat CreditDiff. | Terima CSV operator lain tanpa instalasi vault baru. Pakai riwayat pemilik ID dari proses terpisah dan periksa setiap kredit meski saldo per orang sama. |
| Wharf [21](https://github.com/gillardlogan/wharf-stellar) dan MuxPay [22](https://github.com/memekt511-a11y/muxpay) | Setoran ditandai ID. Komponen yang membukukan kredit menjadi titik kepercayaan. | Uji kegagalan sesudah transfer yang sah dengan mengganti penerima pada ekspor jurnal sintetis. |
| W-Flow [23](https://github.com/habtesh-dev/w-flow) dan OrbitRecon [24](https://github.com/RicardoMing888/orbitrecon-stellar) | Pemantauan event dan rekonsiliasi data pembayaran sudah punya contoh. | Bandingkan hasil untuk setoran masuk saat ID berpindah pengguna pada batas ledger. |
| Waypoint [25](https://github.com/0xChintan/waypoint-stellar) | Memiliki refund, termasuk dukungan pengiriman ke W. Dokumentasinya menjelaskan risiko refund ke hot wallet bersama. | Tunjukkan bahwa jalur yang meragukan dihentikan sebelum transfer, lalu batasi nilai refund berdasarkan pembayaran pesanan di kontrak. |
| Portico [26](https://github.com/Techkeyy/portico), Orphanless [27](https://github.com/ScriptedBro/Orphanless), OrbitPay [28](https://github.com/GPOLNFT/orbitpay) | Pengikatan tujuan lebih awal, tinjauan manual dan refund ke sumber masing-masing punya preseden. | Uji proses lengkap pembatalan, batas kumulatif, permintaan ulang dan bukti terpisah untuk kredit penerima. |
| SEP-6 dan SEP-24 [14](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0006.md) [15](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0024.md) | Instruksi refund_memo dan tipe memo sudah tersedia untuk alur penarikan melalui anchor. | Fokus pada alur pesanan merchant. Perlakukan instruksi dari penyedia sebagai masukan yang harus diverifikasi. |

> **Uji pembeda yang praktis**  
> Unduh skema dari calon pengguna dan periksa apakah produk pembanding bisa langsung mengerjakan kasus yang sama. Bila bisa, perbarui klaim dan fokus pada manfaat yang dapat diukur, seperti waktu menemukan baris salah atau jumlah refund berisiko yang tertahan.

> **Klaim yang bisa dipertanggungjawabkan**  
> Katalog dapat memuat duplikat dan melewatkan proyek privat atau kiriman baru. Hindari klaim “pertama di Stellar”. Saat pitch, tampilkan satu contoh input, perilaku pembanding yang terdokumentasi dan keluaran unik yang bisa diuji.

---

<a id="hal-6"></a>

## A1 · CreditDiff

**CreditDiff / Masalah pengguna**

Pemeriksa setoran untuk tim operasi yang harus menjawab satu pertanyaan. Apakah setiap transfer sudah dibukukan kepada pelanggan yang tepat?

> **Contoh insiden · data ilustratif**  
> Pelanggan A membayar 500 TUSD7 ke alamat W miliknya. B membayar 200 dan C membayar 100. Sistem berhasil menerima 800, tetapi proses impor menukar tujuan kredit A dan B. Pemeriksaan total harian tetap hijau.

| Event | ID mux | Hak menurut registri | Jurnal operator | Temuan |
| --- | --- | --- | --- | --- |
| E01 | 1001 | A · 500 | B · 500 | Salah penerima |
| E02 | 1002 | B · 200 | A · 200 | Salah penerima |
| E03 | 1003 | C · 100 | C · 100 | Sesuai |
| Total | 3 ID | 800 | 800 | 2 dari 3 berbeda |

### Cara membaca dampak
- Nilai transaksi yang masuk ke penerima keliru adalah 500 + 200 = 700. Angka ini mengukur setoran terdampak. Kerugian nyata bergantung pada penarikan, pemulihan dan proses operator.
- Selisih per pelanggan dihitung dari hak dikurangi kredit aktual. A kekurangan 300, B kelebihan 300 dan C seimbang. Jumlah seluruh selisih adalah nol.
- Untuk aset yang sama dengan total seimbang, jumlah selisih positif sebesar 300 adalah nilai koreksi bersih secara matematis. Pembukuan resmi tetap perlu persetujuan serta jejak pembalikan per transaksi.

### Siapa yang memakai hasilnya?

| Peran | Pekerjaan | Keputusan |
| --- | --- | --- |
| Operator deposit | Jalankan audit setelah impor atau perubahan layanan pengindeks. | Teruskan kasus prioritas ke tim keuangan. |
| Keuangan | Baca bukti per event, cek jurnal dan status penarikan. | Setujui prosedur koreksi di sistem asal. |
| Teknisi integrasi | Putar ulang data tersamarkan dengan versi aturan yang sama. | Perbaiki adapter dan tambahkan uji regresi. |

> **Batas kewenangan**  
> CreditDiff hanya membaca. Aplikasi tidak menyimpan kunci penandatangan, memindahkan dana, membekukan akun atau memperbaiki jurnal secara otomatis.

---

<a id="hal-7"></a>

## A2 · Dari impor sampai kasus ditutup

**CreditDiff / Pengalaman pengguna**

Alur utama ditujukan kepada staf operasi yang memiliki akses ke ekspor jurnal. Mereka cukup memilih berkas dan rentang ledger tanpa menulis kueri.

**Diagram 02 · Alur operator saat melakukan audit**

```mermaid
flowchart TB
    N0["01   Buat audit<br/>Vault, SAC dan periode"]
    N1["02   Muat dua CSV<br/>Registri dan jurnal"]
    N2["03   Baca Stellar<br/>Event dan rentang"]
    N3["05   Buka kasus<br/>Bandingkan tiga bukti"]
    N4["04   Jalankan aturan<br/>Temuan per referensi"]
    N5["Periksa cakupan<br/>Adakah data hilang?"]
    N6["06   Ekspor laporan<br/>JSON atau CSV"]
    N7["07   Audit ulang<br/>Setelah koreksi"]
    N8["Belum lengkap<br/>Perbaiki sumber"]
    N0 --> N1
    N1 --> N2
    N2 --> N5
    N5 --> N4
    N5 --> N8
    N4 --> N3
    N3 --> N6
    N6 --> N7
    classDef style47 fill:#E1F3EC,stroke:#01685C,color:#102A3C
    class N4,N7 style47
    classDef style8 fill:#FFF0DE,stroke:#A4431A,color:#102A3C
    class N8 style8
```

Panah menuju blok pemeriksaan menandakan ada data yang perlu ditinjau sebelum laporan bisa dinyatakan lengkap.

| Layar | Informasi dan tindakan | Perilaku jika bermasalah |
| --- | --- | --- |
| 01 · Audit baru | Pilih Testnet, alamat vault C, SAC, ledger awal dan akhir. Tampilkan alamat lengkap saat diklik. | Cegah pilihan jaringan yang tidak cocok dengan konfigurasi. |
| 02 · Impor | Tarik CSV registri dan CSV kredit. Pilih adapter kolom. Pratinjau lima baris dan format angka. | Tandai baris, kolom serta alasan kesalahan. Tidak ada konversi angka diam-diam. |
| 03 · Cakupan | Tampilkan rentang RPC dan jurnal, jumlah event, tahap dan tombol batal. | Izinkan menyimpan diagnostik jika halaman gagal. Matikan status bersih. |
| 04 · Temuan | Pisahkan salah penerima, nominal berbeda, duplikat, tertunda dan belum terverifikasi. | Prioritaskan kasus material per aset. Gunakan teks dan ikon selain warna. |
| 05 · Detail | Tampilkan bukti jaringan, pemetaan historis dan baris aktual berdampingan. | Sediakan salin referensi, alasan serta instruksi verifikasi lanjutan. |
| 06 · Ekspor | Pilih laporan anonim. Setelah operator membetulkan jurnal, jalankan ulang pada snapshot jaringan yang sama. | Pertahankan laporan awal. Tautkan hasil baru lewat ID audit terdahulu. |

---

<a id="hal-8"></a>

## A3 · Tiga sumber yang saling memeriksa

**CreditDiff / Arsitektur**

Arsitektur utama berjalan lokal di browser. Pemisahan berkas privat dari aliran RPC menyederhanakan uji coba pada data operasional.

**Diagram 03 · Arsitektur CreditDiff**

```mermaid
flowchart TB
    N0["Stellar RPC<br/>Event SAC dan ledger"]
    N1["Registri historis<br/>Penerbit alamat W"]
    N2["Jurnal kredit<br/>Operator pembukuan"]
    N3["Pembaca Stellar<br/>XDR ke deposit"]
    N4["Adapter registri<br/>Interval kepemilikan"]
    N5["Adapter jurnal<br/>Posting final"]
    N6["Laporan lokal<br/>Bukti dan manifest"]
    N7["Mesin audit<br/>Web Worker"]
    N8["Panel operator<br/>Temuan per event"]
    N0 --> N3
    N1 --> N4
    N2 --> N5
    N4 --> N7
    N3 --> N7
    N5 --> N7
    N7 --> N6
    N7 --> N8
    classDef style7 fill:#E1F3EC,stroke:#01685C,color:#102A3C
    class N7 style7
```

Kotak teratas adalah tiga sumber data. Pengolahan di bawahnya berlangsung di perangkat operator. Hanya pembaca jaringan yang memerlukan koneksi.

### Antarmuka antarkomponen

| Modul usulan | Masukan dan keluaran | Alasan pemisahan |
| --- | --- | --- |
| web · React + TS | Form konfigurasi, File API dan tabel temuan. Kirim data ke Web Worker. | Antarmuka tetap responsif. Sediakan pembatalan dan pelaporan progres. |
| stellar-reader | Stellar SDK, health, ledger dan event mentah menjadi daftar deposit terverifikasi. | Tangani XDR dan perbedaan versi penyedia di satu tempat. |
| csv-adapters | Pemetaan nama kolom dan validasi dua sumber terpisah menjadi record baku. | Bisa menambah format mitra tanpa mengubah aturan pemeriksaan. |
| reconcile-core | Fungsi murni yang menghasilkan satu keputusan utama dan daftar alasan per referensi. | Hasil browser dan CLI konsisten. Waktu pemeriksaan selalu bagian dari input. |
| reporter | Susun ringkasan, bukti minimal, checksum dan ekspor JSON atau CSV. | Standar penyamaran dan urutan keluaran sama untuk semua tampilan. |

> **Batas jaringan**  
> Bila CORS menghalangi RPC langsung, gunakan proksi dengan daftar host dan metode baca tetap. Jangan kirim registri, jurnal, nama file, atau isi kasus ke proksi.

---

<a id="hal-9"></a>

## A4 · Mengunci rentang audit

**CreditDiff / Akuisisi data**

Tanggal impor yang sama belum tentu berarti periode data yang sama. Audit mengikat semua masukan ke jaringan, rentang ledger dan waktu tutup jurnal. [08](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents) [09](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth)

**Diagram 04 · Urutan pembacaan jaringan**

```mermaid
sequenceDiagram
    participant N0 as Operator
    participant N1 as Aplikasi
    participant N2 as Stellar RPC
    participant N3 as Mesin audit
    N0->>N1: Pilih vault, aset, L dan H
    N1->>N2: getNetwork, getHealth dan getLatestLedger
    N2->>N1: Jaringan, ledger tertua, ledger terbaru
    N1->>N2: getEvents untuk potongan rentang
    N2->>N1: Event XDR, ID, ledger, cursor
    N1->>N3: Deposit terpilih dan catatan cakupan
    N0->>N3: Registri dan jurnal lokal
    N3->>N1: Hasil audit serta status kelengkapan
    N1->>N0: Tampilkan temuan dan ekspor
```

### Aturan pembaca RPC
- Bekukan rentang inklusif [L,H] sekali. Periksa passphrase, oldestLedger dan latestLedger. Jika awal sudah terpangkas atau akhir belum tersedia, tandai rentang yang hilang. Jangan menggeser batas secara diam-diam.
- Kirim startLedger = L dan endLedger = H + 1 karena batas akhir RPC eksklusif. Pecah periode menjadi potongan kecil, misalnya 500 ledger, sesuai batas penyedia. Filter type contract dan contractIds berisi SAC yang ditetapkan.
- Pada halaman lanjutan gunakan pagination.cursor dari respons, pertahankan filter, hilangkan startLedger dan endLedger. Batasi hasil secara lokal sampai H. Simpan daftar potongan, jumlah halaman dan status akhir tiap potongan.
- Alternatif sederhana untuk demo adalah membagi dua potongan yang mencapai limit sampai semua respons lengkap. Jika satu ledger saja memenuhi limit, lanjutkan dengan cursor atau tandai belum lengkap. Jangan simpulkan cakupan dari event terakhir saja.

> **Jika koneksi terputus**  
> Ulangi potongan dengan jeda bertambah dan batas tiga percobaan. Hilangkan pengulangan event identik berdasarkan jaringan dan ID. Jika isi berbeda untuk ID sama, hentikan potongan dan laporkan konflik.

---

<a id="hal-10"></a>

## A5 · Riwayat penerima dan jejak bukti

**CreditDiff / Skema data**

Simpan alamat serta ID lengkap di data kerja. Label pendek seperti E01, C_V dan C_T digunakan di dokumen ini agar hubungan antartabel mudah diikuti.

**Diagram 05 · Hubungan data dalam satu audit**

```mermaid
flowchart TB
    N0["Deposit<br/>0 atau 1 per referensi"]
    N1["Assignment<br/>0 atau 1 versi sah"]
    N2["Credit<br/>0 sampai n posting"]
    N3["Penerima harapan<br/>Pemilik pada ledger"]
    N4["Grup referensi<br/>Event dan kredit"]
    N5["Penerima aktual<br/>Seluruh posting"]
    N6["Run<br/>Parameter terkunci"]
    N7["Finding<br/>Satu hasil per grup"]
    N8["Report<br/>Ringkasan per aset"]
    N0 --> N3
    N1 --> N3
    N2 --> N5
    N3 --> N4
    N5 --> N4
    N4 --> N7
    N6 --> N7
    N7 --> N8
    classDef style47 fill:#E1F3EC,stroke:#01685C,color:#102A3C
    class N4,N7 style47
```

Satu run memakai banyak event, versi mapping dan baris kredit. Mesin membuat satu grup per referensi, termasuk grup tanpa pasangan.

| Entitas logis | Kolom minimal | Aturan integritas |
| --- | --- | --- |
| Run | run_id, network, vault, sac, L, H, cutoff, grace_s, engine_version, input_digests, coverage | Satu jaringan dan pasangan vault–SAC per audit MVP. |
| Deposit | event_id, tx_hash, ledger, closed_at, op_index, to_c, mux_id, asset_id, amount_raw | Unik per jaringan dan event. Simpan referensi ke bukti XDR. |
| Assignment | vault, mux_id, valid_from, valid_until, customer_ref, revision | Interval [from,until). Dua interval aktif untuk ID sama menjadi konflik. |
| Credit | row_id, event_ref, customer_ref, asset_id, amount_raw, booked_at, status | row_id unik di ekspor. event_ref boleh berulang agar duplikasi terlihat. |
| Finding | run_id, ref, expected, actual_rows, primary_code, flags, evidence_refs | Unik per audit dan grup. Simpan semua baris penyebab. |

### Cara mencegah validasi melingkar

Ambil Assignment dari arsip saat alamat diterbitkan, misalnya ekspor layanan onboarding sebelum batch pembukuan. Catat versi, pemilik sumber dan waktu ekspor. Jika jurnal dan daftar pelanggan berasal dari tabel rusak yang sama, keduanya bisa tetap terlihat cocok.

> **Contoh batas kepemilikan**  
> ID 1001 milik A pada [400,650) dan D pada [650,900). Event ledger 649 milik A, event 650 milik D. Jika pergantian terjadi dalam satu ledger dan urutannya tidak diketahui, minta bukti lebih rinci.

---

<a id="hal-11"></a>

## A6 · Format impor yang bisa diimplementasi

**CreditDiff / Antarmuka data**

Gunakan UTF-8, pemisah koma, header wajib, waktu UTC ISO 8601 dan angka desimal dalam teks. Contoh pendek di sini harus diperluas ke ID Stellar lengkap saat pengujian.

### Registri · assignments.csv

```csv
vault,mux_id,valid_from,valid_until,customer_ref,revision
C_V,1001,400,900,acct_A,reg7
C_V,1002,400,900,acct_B,reg7
C_V,1003,400,900,acct_C,reg7
```

### Jurnal · credits.csv

```csv
row_id,event_ref,customer_ref,asset_id,amount_raw,booked_at,status
r1,E01,acct_B,C_T,5000000000,2026-12-24T02:01:00Z,posted
r2,E02,acct_A,C_T,2000000000,2026-12-24T02:01:02Z,posted
r3,E03,acct_C,C_T,1000000000,2026-12-24T02:01:04Z,posted
```

### Bentuk event setelah decoding · contoh E01

```json
{
  "network": "testnet", "event_id": "E01", "ledger": 601,
  "tx_hash": "HASH_1", "op_index": 0, "closed_at": "2026-12-24T02:00:00Z",
  "asset_id": "C_T", "to_c": "C_V", "mux_id": "1001",
  "amount_raw": "5000000000", "kind": "transfer"
}
```

| Pemeriksaan | Perilaku adapter |
| --- | --- |
| Referensi utama | Terima ID event RPC apa adanya sebagai teks. Gabungkan dengan identitas jaringan. Jangan mengekstrak makna dari susunan digit ID. |
| Adapter lain | Gunakan tx_hash, operation_index dan event_index hanya jika sumber menjelaskan basis indeks dan ruang lingkup urutan event yang sama. Susun tabel silang satu-ke-satu dari metadata transaksi. |
| ID ambigu | Jika hanya ada hash dan banyak event, tampilkan AMBIGUOUS_REF. Jangan memilih berdasarkan nilai, alamat, waktu terdekat atau urutan baris. |
| Kredit final | Batasi MVP pada satu posting final untuk satu setoran. Pisahkan pending, reversal, kredit terpecah dan biaya dari pembandingan. Tampilkan jumlah dan alasan pengecualian. |

> **Presisi**  
> Simpan ID dan nominal sebagai string di JSON dan BigInt di TypeScript. Tolak notasi eksponensial, ID negatif, ID di atas 18446744073709551615, atau nominal di luar batas token yang digunakan.

---

<a id="hal-12"></a>

## A7 · Urutan keputusan per setoran

**CreditDiff / Mesin rekonsiliasi**

Klasifikasi selalu menyimpan alasan tambahan. Prioritas berikut mencegah satu event menambah angka insiden berkali-kali.

| Urutan dan hasil | Kondisi | Tindakan |
| --- | --- | --- |
| 01 · UNVERIFIED | Cakupan sumber relevan berlubang, ekstrak tidak konsisten atau decoding gagal. | Perbaiki sumber dahulu. Blokir kesimpulan yang bergantung pada data kosong. |
| 02 · OUT_OF_SCOPE | Event selain transfer yang didukung, aset atau vault asing. Tujuan C tanpa ID dicatat terpisah. | Laporkan hitungan dan alasannya. Tinjau setoran tanpa ID secara manual. |
| 03 · AMBIGUOUS_REF | Referensi jurnal tidak mengarah ke satu event unik. | Karantina kandidat terkait agar tidak menghasilkan tuduhan kredit hilang. |
| 04 · UNMAPPED / CONFLICT | Tidak ada atau ada lebih dari satu pemilik aktif saat ledger ditutup. | Minta versi registri yang benar. Jangan menebak penerima. |
| 05 · DUPLICATE | Beberapa row_id posted menunjuk satu event yang seharusnya satu kredit. | Tampilkan semua baris. Periksa apakah ini pembayaran terpecah. |
| 06 · PENDING / MISSING | Belum ada kredit final. Bedakan dengan batas waktu posting yang disepakati. | Hitung sejak closed_at sampai cutoff. Tampilkan ulang setelah tenggat. |
| 07 · WRONG_CUSTOMER | Satu posting ke pengguna berbeda dari hasil lookup historis. | Prioritas tinggi. Tampilkan dua sisi pembukuan dan ID pemetaan. |
| 08 · WRONG_ASSET / WRONG_AMOUNT | Identitas aset berbeda atau unit dasar tidak sama. | Pisahkan nominal beda aset. Periksa konversi desimal serta biaya. |
| 09 · MATCH | Tepat satu kredit, pemilik, aset dan jumlah cocok. | Sertakan dalam kontrol total untuk cakupan terverifikasi. |
| 10 · ORPHAN_CREDIT | Baris posted tanpa event dalam cakupan yang terbukti lengkap dan sejenis. | Periksa asal kredit dan filter ekspor. Tanpa kepastian periode, gunakan UNVERIFIED. |

> **Contoh batas waktu tunggu**  
> Contoh kebijakan 15 menit. Pada 14 menit 59 detik pilih PENDING. Mulai 15 menit pilih MISSING jika jurnal sudah lengkap sampai cutoff. Jika ada status pending yang melewati SLA, minta pemeriksaan operator.

---

<a id="hal-13"></a>

## A8 · Hasil yang bisa dihitung ulang

**CreditDiff / Implementasi inti**

Pisahkan normalisasi, pengelompokan bukti dan klasifikasi. Jam sistem, koneksi jaringan dan urutan pembacaan file tidak boleh mengubah hasil untuk input yang dibekukan.

### Pseudocode · inti rekonsiliasi

```text
run(snapshot, assignments, credits, policy):
  verifyNetworkAndCoverage(snapshot, policy)
  events = decodeAndDeduplicate(snapshot, key = network + event_id)
  owners = indexIntervals(assignments, key = vault + mux_id)
  posted, blocked = normalizeAndGroup(credits, policy.cutoff)
  for ref in sortedUnion(events.keys, posted.keys, blocked.keys):
    event = events.get(ref)
    candidates = resolveAtLedger(owners, event) if event else []
    reasons = evaluateAll(event, candidates, posted[ref], blocked, policy)
    yield finding(ref, firstByPriority(reasons), reasons)
```

### Cara menghitung metrik

| Metrik | Definisi yang ditampilkan ke pengguna |
| --- | --- |
| Coverage | Rentang ledger jaringan berhasil dibaca, versi registri, cakupan jurnal, baris tertolak dan event di luar lingkup. Satu indikator persentase saja dapat menyesatkan. |
| Event bermasalah | Hitung referensi unik dengan temuan terkonfirmasi. Pisahkan MISSING, PENDING dan UNVERIFIED. |
| Nilai terdampak | Jumlah nominal event unik dengan salah penerima terkonfirmasi per SAC. Pisahkan nilai nominal tidak cocok dan kelebihan duplikat. |
| Delta pelanggan | Jumlah hak dari event terpetakan dikurangi posting aktual pada pelanggan dan aset yang sama. Beri label parsial bila ada data yang belum valid. |
| Status run | INCOMPLETE jika ada bukti penting hilang. Jika lengkap, tampilkan ISSUES, WAITING atau CLEAN sesuai prioritas. CLEAN hanya untuk data yang seluruhnya dapat dinilai. |

> **Biaya komputasi**  
> Gunakan Map untuk event dan jurnal, urutkan interval per ID lalu lakukan pencarian biner. Untuk n record, batas kerja umum O(n log n) dengan penyimpanan O(n). Tetapkan batas ukuran sebelum membuka berkas besar.

### Kasus yang sengaja melampaui cek saldo

Dua setoran masing-masing 100, E11 milik A dan E12 milik B. Jurnal membalik referensinya. Masing-masing tetap menerima 100. Nilai koreksi bersih nol, tetapi kedua jejak transaksi salah. Ini kasus terbaik untuk menunjukkan alasan audit dilakukan per event.

---

<a id="hal-14"></a>

## A9 · Bukti yang bisa dipakai tim keuangan

**CreditDiff / Hasil dan integrasi**

Keputusan penting berada di satu layar. Staf bisa memeriksa sumber, mengekspor kasus dan membandingkan hasil setelah perbaikan tanpa memodifikasi jurnal asli.

### Contoh panel investigasi · kasus E01

| Bidang | Yang seharusnya | Yang tercatat |
| --- | --- | --- |
| Asal bukti | SAC C_T, vault C_V, ledger 601, mux 1001 | credits.csv, baris r1, posted |
| Penerima | acct_A dari registri reg7 | acct_B |
| Jumlah | 5000000000 unit | 5000000000 unit |
| Kesimpulan | WRONG_CUSTOMER | Periksa r2 sebelum koreksi |

### Contoh laporan JSON tersamarkan

```json
{
  "schema": "creditdiff/1", "run_id": "run_27",
  "coverage": "complete", "status": "ISSUES",
  "totals": [{"sac":"C_T","chain":"8000000000","posted":"8000000000"}],
  "findings": [
    {"ref":"E01","code":"WRONG_CUSTOMER","expected":"A","actual":"B"},
    {"ref":"E02","code":"WRONG_CUSTOMER","expected":"B","actual":"A"}
  ],
  "affected_raw":"7000000000", "matched_count":1
}
```

### Antarmuka untuk pengembang integrasi

```text
readDeposits(rpc, scope, signal) -> Snapshot
audit(snapshot, registry, journal, policy) -> AuditResult
exportReport(result, redactionMode) -> JSON | CSV
creditdiff audit --scope scope.json --registry a.csv --journal b.csv
```
- Usulan CLI memakai kode keluar 0 untuk lengkap dan sesuai, 1 untuk temuan, 2 untuk input tidak sah atau cakupan kurang, 3 untuk hasil masih menunggu. CLI dapat ditunda sampai alur browser stabil.
- Manifest terpisah menyertakan SHA-256 berkas asli, versi adapter, parameter, rentang ledger, sumber snapshot dan waktu tetap. Urutkan temuan secara konsisten. Bandingkan isi kanonis tanpa ID acak atau waktu pembuatan laporan.

> **Batas penggunaan bukti**  
> Checksum menunjukkan apakah file berubah sejak dicatat. Keaslian sumber dan hak pemilik tetap perlu diperiksa melalui prosedur operator. Berikan akses ke bukti lengkap hanya kepada petugas yang berwenang.

---

<a id="hal-15"></a>

## A10 · Saat hasil audit belum bisa dipercaya

**CreditDiff / Operasi dan keamanan**

Perlakukan data pelanggan dan file impor sebagai data sensitif. Laporan yang tidak lengkap harus mudah dibedakan dari hasil tanpa temuan.

| Situasi | Pengendalian | Cara memverifikasi |
| --- | --- | --- |
| Registri berubah | Gunakan versi baca-saja dari sistem penerbit alamat. Catat rentang berlaku, waktu dan persetujuan sumber. | Ganti revision setelah audit. Hasil replay lama tetap sama. |
| Event meniru SAC | Validasi jaringan, alamat SAC yang diizinkan, tujuan C dan tipe data XDR. Gunakan event kontrak dari transaksi sukses. | Event bernama transfer dari kontrak lain tidak dihitung. |
| ID besar dan tipe | Parse sebagai u64 atau BigInt, termasuk ID nol jika valid. Cek keberadaan field secara eksplisit. | ID 9007199254741007 tetap sama sampai ekspor dan impor kembali. |
| CSV berbahaya | Validasi header unik, encoding, jumlah kolom dan panjang sel. Escape di UI. Netralisasi formula pada ekspor untuk spreadsheet. | Nilai berawalan =, +, -, @ atau kontrol tidak dieksekusi. Simpan JSON mentah secara terpisah. |
| Kebocoran data | Matikan analitik dan log payload. Gunakan alias pelanggan acak, penyimpanan memori dan hapus state saat sesi selesai. | Periksa trafik browser. Berkas serta ID internal tidak boleh menuju RPC. |
| Beban berlebih | Usulan batas awal 10 MB dan 50.000 baris per CSV. Parse bertahap di worker dan dukung pembatalan. | Tolak input di atas batas dengan pesan yang menyebut baris dan solusi. |
| Akses RPC putus | Snapshot baca-saja diberi sumber, usia dan cakupan. Pisahkan mode live dan replay dengan label tetap. | Saat offline, status live hilang. Jika snapshot tidak lengkap, hasil tetap INCOMPLETE. |

### Prosedur ketika ada selisih
- Petugas mencatat nomor kasus dan menyimpan bukti dalam penyimpanan internal yang diizinkan. Periksa jurnal, histori penarikan dan perubahan registri bersama orang kedua.
- Tim keuangan menerapkan kebijakan mereka untuk pembalikan dan posting korektif. Untuk MVP, ekspor ulang jurnal final yang sudah dinormalisasi lalu bandingkan dengan snapshot awal.

> **Indikator operasional**  
> Catat durasi tiap tahap, jumlah halaman, record ditolak, run tidak lengkap dan klasifikasi per aset secara lokal. Hindari nama pelanggan dan hash transaksi di telemetri publik.

---

<a id="hal-16"></a>

## A11 · Cara membuktikan deteksi bekerja

**CreditDiff / Pengujian dan demo**

Gunakan fixture sintetis untuk kegagalan terarah dan transaksi Testnet milik tim untuk membuktikan integrasi sebenarnya.

| Uji | Masukan atau tindakan | Hasil yang wajib terlihat |
| --- | --- | --- |
| CD01 | Tiga transfer 500, 200, 100 dan jurnal benar. | 3 MATCH, cakupan lengkap, total 800. |
| CD02 | Tukar A dan B di jurnal saja. | 2 WRONG_CUSTOMER, 1 MATCH, nilai terdampak 700, delta total 0. |
| CD03 | Tukar dua setoran senilai 100. | 2 salah referensi penerima, delta masing-masing akun 0. |
| CD04 | Baca event yang sama dua kali. Lalu tambahkan kredit posted kedua. | Ulangan RPC dihitung satu kali. Dua posting tetap terlihat sebagai DUPLICATE. |
| CD05 | Satu hash memiliki dua transfer dan jurnal hanya menyimpan hash. | AMBIGUOUS_REF, tanpa pilihan otomatis. |
| CD06 | Jalankan ledger 649 dan 650 dengan aturan A5. Tambah versi tumpang tindih. | A lalu D. Tumpang tindih menghasilkan CONFLICT. |
| CD07 | Uji ID nol, ID besar, nilai maksimum u64 dan maksimum + 1. | Tiga ID pertama utuh. Yang terakhir ditolak. |
| CD08 | Putuskan satu potongan RPC, hilangkan posting, tunggu melewati SLA. | INCOMPLETE dahulu. MISSING hanya jika cakupan dipulihkan. |
| CD09 | Ganti aset dengan simbol sama, ubah satu unit dan hapus ID mux pada tiga kasus terpisah. | WRONG_ASSET, WRONG_AMOUNT dan pemeriksaan manual tanpa ID. |
| CD10 | Acak urutan input dan jalankan ulang dari snapshot identik. | Daftar temuan kanonis sama. Digest berkas berubah bila byte file berubah. |

### Demo 120 detik · naskah singkat
- 0–25 detik. Perlihatkan vault Testnet, tiga hash dan saldo agregat 800. Buka satu event agar juri melihat ID mux dari SAC.
- 25–70 detik. Impor dua file, buka E01 dan E02. Tampilkan alasan A kekurangan 300. Beralih ke kasus dua setoran sama besar untuk menunjukkan kelemahan cek saldo.
- 70–100 detik. Perlihatkan hasil audit setelah mengimpor jurnal yang diperbaiki. Simulasikan rentang hilang dan tunjukkan perubahan status.
- 100–120 detik. Ekspor JSON, buka instruksi replay dan sebutkan sumber data sintetis serta batas produk.

---

<a id="hal-17"></a>

## A12 · Siapa yang bersedia menggunakannya?

**CreditDiff / Pasar dan validasi**

Pengguna awal yang paling berguna adalah operator dengan satu vault bersama, daftar ID yang diterbitkan dan jurnal transaksi yang bisa diekspor terpisah.

### Uji kelayakan teknis yang sudah dilakukan

Sampel publik Wharf memuat tiga setoran dan tiga kredit Testnet dengan ID 1001, 1002 dan 1003. Pemeriksaan lokal membaca event dari sampel, menghubungkan referensi deposit lalu membandingkan ID penerima. Penukaran dua ID dilakukan pada salinan lokal. [21](https://github.com/gillardlogan/wharf-stellar) [29](https://github.com/gillardlogan/wharf-stellar/blob/main/docs/TESTNET_EVIDENCE.md)

| Percobaan | Total setoran | Total kredit | ID berbeda |
| --- | --- | --- | --- |
| Data publik awal | 82,5 TESTUSD | 82,5 TESTUSD | 0 dari 3 |
| Salinan dengan dua ID ditukar | 82,5 TESTUSD | 82,5 TESTUSD | 2 dari 3 |

> **Makna eksperimen**  
> Nominalnya 50, 20 dan 12,5. Eksperimen ini hanya menguji ide perbandingan ID. Belum ada bukti kesalahan di proyek Wharf, registri pelanggan independen, produk jadi, atau transaksi buatan tim. Sampel publik tidak boleh dipakai sebagai bukti submission tim.

### Rencana pilot dengan operator

| Langkah | Kegiatan | Sinyal keputusan |
| --- | --- | --- |
| Temukan pengguna | Hubungi 3–5 pembuat wallet, mesin deposit atau platform pembayaran yang menggunakan W. Minta contoh investigasi terakhir. | Mereka bisa menjelaskan selisih aktual dan siapa yang menanganinya. |
| Uji kompatibilitas | Minta skema tersamarkan. Cari ID event atau pasangan indeks, versi registri dan waktu tutup batch. | Dua sumber independen tersedia. Jika hanya ada hash, prioritaskan adapter. |
| Uji berpasangan | Berikan batch yang sama dengan kasus tersembunyi kepada operator secara manual dan dengan alat. Catat waktu dan kesalahan. | Target pilot berupa seluruh kasus sisipan ditemukan, tanpa tuduhan pada kontrol bersih. |
| Uji pembelian | Tawarkan pemeriksaan lokal gratis. Tanyakan nilai audit berkala, integrasi dan dukungan untuk beberapa vault. | Komitmen uji ulang pada batch berikutnya lebih kuat daripada pujian. |

> **Kapan mengubah arah**  
> Jika mayoritas operator tidak menyimpan referensi unik, bangun adapter pencatatan referensi lebih dahulu. Jika volume W masih sangat rendah, uji perluasan ke setoran M dengan adapter terpisah setelah demo inti selesai.

---

<a id="hal-18"></a>


## C1 · Pembagian kerja untuk satu tim

**Eksekusi tim / Rencana pengerjaan**

Asumsi perencanaan empat orang dengan waktu efektif lima hari. Pilih salah satu kolom produk. Jika tim lebih kecil, gabungkan peran antarmuka dan produk.

| Pemilik | Jika memilih CreditDiff | Jika memilih RefundRoute |
| --- | --- | --- |
| 01 · Stellar | Bangun skrip seeding Testnet, baca event SAC dengan SDK, cek cakupan dan simpan fixture. | Bangun kontrak Rust, deploy Testnet, uji otorisasi asli dan batas saldo. |
| 02 · Data dan API | Kerjakan kedua adapter, aturan keputusan, manifest dan laporan yang dapat diputar ulang. | Kerjakan API, akses merchant, tabel request, worker dan pemulihan transaksi. |
| 03 · Produk web | Bangun impor, indikator cakupan, panel detail per event dan ekspor. | Bangun checkout, konfirmasi wallet, daftar order, persetujuan dan status refund. |
| 04 · Validasi dan QA | Wawancara operator, buat data pembanding, uji dari clone bersih, siapkan README dan demo. | Validasi proses pembatalan, uji dua peran, beri label simulasi, siapkan README dan demo. |

### Jadwal usulan jika mulai 24 Desember 2026

| Hari | Hasil yang harus bisa dilihat | Keputusan bila tertinggal |
| --- | --- | --- |
| 24 Des | Tentukan pengguna, gambar satu alur, pastikan SDK dan Testnet berfungsi. Tetapkan format data atau ABI. | Kunci satu aset, satu vault atau satu merchant. Mulai wawancara sekarang. |
| 25 Des | Tampilkan satu setoran W yang terbaca atau satu order berbayar lewat pay. Simpan bukti milik tim. | Utamakan jalur jaringan sebelum kosmetik dan integrasi tambahan. |
| 26 Des | Jalankan alur penuh dengan satu kasus sukses dan satu kasus gagal. | Bekukan fitur baru. Hapus CLI tambahan atau simulasi mitra yang kompleks. |
| 27 Des | Jalankan uji negatif, perbaiki pesan kesalahan, validasi dengan calon pengguna. | Jangan menghapus pemeriksaan saldo, otorisasi atau cakupan. |
| 28 Des | Uji dari perangkat lain, publikasikan repo, rekam demo jika perlu dan kirim lebih awal. | Sisakan waktu memperbaiki tautan dan akses juri. |

> **Cadangan 29 Desember**  
> Ikuti hitung mundur DoraHacks. Jangan mengandalkan jam lokal atau tanggal ini sebagai satu hari kerja penuh. Verifikasi kembali status kiriman sebelum penutupan.

---

<a id="hal-32"></a>

## C2 · Bangun bukti milik tim sendiri

**Eksekusi tim / Persiapan Testnet**

TUSD7 adalah nama ilustratif untuk aset terbitan tim di Testnet dengan tujuh desimal. Gunakan issuer dan SAC nyata yang konsisten dengan konfigurasi aplikasi.

### Fondasi bersama
- Siapkan Node.js yang didukung SDK, lockfile, versi Stellar CLI, serta Rust dan Soroban SDK bila menggunakan kontrak. Catat versi yang benar-benar lolos CI. Periksa dukungan alamat W pada versi SDK sebelum mengembangkan UI.
- Buat akun Testnet terpisah untuk penerbit, pembayar dan operator. Danai kebutuhan biaya melalui Friendbot. Buat trustline aset uji pada akun G yang menerima token. Terbitkan ke pembayar. Tentukan atau deploy SAC untuk aset yang sama. [07](https://developers.stellar.org/docs/tokens/stellar-asset-contract)
- Gunakan pemisahan konfigurasi jaringan. Kunci hanya berada di wallet atau penyimpanan lokal pengembang yang sesuai. Publikasikan alamat dan hash yang aman. Jangan memasukkan seed ke browser bundle, log atau repository.

| Langkah | CreditDiff | RefundRoute |
| --- | --- | --- |
| Inisialisasi | Deploy vault uji milik tim yang memiliki penarikan terbatas ke operator sah. Terbitkan ID 1001–1003 dan arsipkan registri sebelum transaksi. | Deploy escrow dengan alamat merchant dan SAC yang dipilih. Pastikan akun merchant dan pembayar dapat menerima aset. |
| Transaksi | Kirim dari akun non-issuer memakai fungsi SAC transfer ke tiap W. Catat hash, ledger dan event ID. Buat batch kedua bernominal sama. | Buka O7, bayar lewat pay, refund 70, uji penolakan 50 dan kembalikan sisa 30. Buka order lain untuk hold dan release. |
| Verifikasi | Baca event dari RPC dengan aplikasi. Siapkan ekspor jurnal sintetis benar dan tertukar. Bandingkan hasil audit keduanya. | Baca transaksi final, state, receipt serta saldo SAC. Simpan penolakan simulasi sebagai log uji jika transaksi tidak dikirim. |
| Arsip | Simpan snapshot event mentah yang aman, scope dan manifest. Tunjukkan cara menyegarkan ketika retensi RPC berakhir. | Simpan deployment, ID kontrak, hash pembayaran dan refund, log pengujian, serta cara menjalankan ulang pada Testnet baru. |

> **Pembedaan bukti**  
> Labeli data dengan jelas sebagai Testnet langsung, rekaman historis milik tim, data sintetis atau simulasi mitra. Jangan memakai hash proyek lain sebagai bukti implementasi. Jika RPC tidak lagi menyimpan transaksi, jelaskan cara membuat transaksi baru.

---

<a id="hal-33"></a>

## C3 · Apa yang perlu ada di repositori?

**Eksekusi tim / Kriteria selesai**

Contoh di bawah menunjukkan struktur yang bisa ditiru setelah tim memilih produk. Semua perintah dan nama variabel adalah rancangan yang perlu diimplementasikan.

### Struktur kerja usulan

```text
apps/web/                    UI dan alur demo
packages/stellar/            adaptor SDK, jaringan dan decoding
packages/core/               aturan domain dan pengujian
contracts/                   vault uji A atau escrow B
apps/api/                    khusus B, API dan worker
fixtures/                    data sintetis dan hasil yang diharapkan
evidence/testnet/            manifest, ID, hash dan cara verifikasi
scripts/                     setup, seeding dan pemeriksaan bukti
README.md    LICENSE    .env.example
```

### Contoh blok How to run

```text
npm ci
npm run demo
# Perintah terpisah untuk pemeriksa
npm test
npm run verify:testnet
```

Sediakan konfigurasi aman untuk STELLAR_NETWORK, RPC_URL, TOKEN_SAC_ID dan VAULT_ID atau ESCROW_ID. Untuk B, jelaskan cara menyiapkan database dan akun Testnet. Bila memakai data rekaman agar demo cepat dibuka, sediakan jalur live yang jelas bagi juri.

### Daftar periksa sebelum mengirim
- README menjelaskan masalah, pengguna, pilihan Stellar, diagram, cara menjalankan, status fitur, lisensi, keterbatasan dan kontak tim.
- Orang yang tidak menulis kode berhasil menjalankan demo dari clone bersih. CI menjalankan format, pemeriksaan tipe, unit test, integrasi dan build. Pisahkan tes live yang memerlukan jaringan.
- Bukti menyebut jaringan, tanggal, commit, ID kontrak, hash, urutan verifikasi dan hasil yang seharusnya dibaca. Catat alasan penolakan simulasi secara terpisah dari transaksi final.
- Dokumentasikan hasil wawancara yang diizinkan secara anonim. Jika belum tersedia, tandai target dan hipotesis secara jujur. Uji semua tautan dalam sesi tanpa login.

> **Keputusan akhir**  
> Pilih CreditDiff untuk menunjukkan kesalahan yang tetap lolos saat semua saldo tampak benar. Ambil RefundRoute jika tim dapat membuktikan otorisasi, pengembalian parsial dan kebutuhan nyata pengelola tiket sekaligus.

---

<a id="hal-34"></a>

## R1 · Lomba, protokol dan pembacaan data

**Rujukan / Rujukan**

Pilih judul sumber untuk membuka dokumen aslinya. Pada PDF, nomor referensi dalam teks juga dapat diklik.

**[01 · DoraHacks · Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail)**  
Halaman acara untuk status, jadwal, pendaftaran dan pengiriman resmi.

**[02 · DoraHacks · Official Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules)**  
Periksa versi terkini, batas waktu dan kelayakan peserta sebelum mengirim.

**[03 · Stellar Light · Salinan deskripsi dan rubrik](https://stellarlight.xyz/api/hackathons/stellar-hacks-full-orbit)**  
Acuan yang terbaca untuk poin, syarat repo, bukti Stellar dan tanggal. Kolom rules menyebut 13 Desember 2026 sebagai waktu pembacaan.

**[04 · Stellar · CAP-0084, muxed contract addresses](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)**  
Struktur alamat, semantik tujuan dan event transfer serta mint.

**[05 · Stellar · Bell, Protocol 30 upgrade guide](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)**  
Konteks dukungan protokol dan perangkat pengembangan untuk alamat kontrak bermultipleks.

**[06 · Stellar Docs · Pooled accounts, muxed accounts and memos](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos)**  
Perbedaan akun bersama, alamat ber-ID dan instruksi memo.

**[07 · Stellar Docs · Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract)**  
Hubungan aset klasik dan kontrak token di Soroban.

**[08 · Stellar RPC · getEvents](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents)**  
Batas ledger, bentuk filter, aturan cursor dan identitas event.

**[09 · Stellar RPC · getHealth](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth)**  
Informasi keadaan node dan rentang ledger yang tersedia.

**[10 · Stellar RPC · simulateTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/simulateTransaction)**  
Persiapan otorisasi dan kebutuhan sumber daya transaksi kontrak.

> **Catatan verifikasi**  
> Halaman DoraHacks membatasi pembacaan otomatis saat riset. Pembobotan dan tanggal pada dokumen ini memakai salinan di [03](https://stellarlight.xyz/api/hackathons/stellar-hacks-full-orbit). Halaman acara dan aturan resmi tetap menjadi rujukan utama saat ada perbedaan.

---

<a id="hal-35"></a>

## R2 · Transaksi, standar dan katalog

**Rujukan / Rujukan**

Dokumentasi API dan proposal standar dapat berubah. Catat versi yang benar-benar dipakai oleh tim pada saat membangun demo.

**[11 · Stellar RPC · sendTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction)**  
Respons pengiriman awal dan status yang perlu ditindaklanjuti.

**[12 · Stellar RPC · getTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction)**  
Pemeriksaan hasil akhir transaksi dari hash pada jaringan yang dipilih.

**[13 · Stellar Docs · Authorization](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization)**  
Pemeriksaan otorisasi akun dan kontrak pada invokasi Soroban.

**[14 · Stellar · SEP-0006](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0006.md)**  
Parameter instruksi memo pengembalian pada layanan anchor.

**[15 · Stellar · SEP-0024](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0024.md)**  
Standar interaktif deposit dan penarikan, termasuk refund_memo dan refund_memo_type.

**[16 · Stellar · SEP-0029](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0029.md)**  
Penanda memo wajib pada akun penerima. Cakupannya terbatas pada kebutuhan memo.

**[17 · Stellar Docs · State archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival)**  
Masa hidup dan pemulihan state kontrak. Perhatikan umur instance serta data persisten.

**[18 · Stellar Raven](https://raven.stellar.org/)**  
Titik awal pencarian proyek, dokumentasi serta konteks ekosistem Stellar.

**[19 · Stellar Light · Full Orbit](https://stellarlight.xyz/hackathons/stellar-hacks-full-orbit)**  
Katalog proyek publik untuk penelusuran pembanding. Cakupan dan status kiriman dapat berubah.

**[20 · GitHub · MuxPort](https://github.com/Ajengayukusu/muxport)**  
Verifikasi jurnal dengan menghitung ulang event. Periksa deskripsi npm run verify dan cakupan model data.

> **Cara memperbarui perbandingan**  
> Sebelum pitch, cari kembali istilah deposit reconciliation, wrong attribution, muxed address, refund policy dan pooled wallet. Baca README serta uji yang benar-benar tersedia, kemudian catat commit pembanding.

---

<a id="hal-36"></a>

## R3 · Proyek pembanding dan bukti uji

**Rujukan / Rujukan**

Deskripsi produk pembanding mengacu pada dokumentasi publik masing-masing. Fitur dan status proyek tersebut dapat berubah setelah peninjauan ini.

**[21 · GitHub · Wharf](https://github.com/gillardlogan/wharf-stellar)**  
Model atribusi oleh attester, kewajiban saldo dan risiko salah penerima.

**[22 · GitHub · MuxPay](https://github.com/memekt511-a11y/muxpay)**  
Contoh atribusi setoran dan saldo per pelanggan untuk satu vault.

**[23 · GitHub · W-Flow](https://github.com/habtesh-dev/w-flow)**  
Pengindeksan event, identifikasi deposit dan pemantauan alamat W.

**[24 · GitHub · OrbitRecon](https://github.com/RicardoMing888/orbitrecon-stellar)**  
Rekonsiliasi spreadsheet dengan transaksi pembayaran keluar.

**[25 · GitHub · Waypoint](https://github.com/0xChintan/waypoint-stellar)**  
Periksa bagian keterbatasan refund ke hot wallet exchange dan dukungan tujuan W.

**[26 · GitHub · Portico](https://github.com/Techkeyy/portico)**  
Pengikatan tujuan refund dalam pesan pembayaran lintas jaringan.

**[27 · GitHub · Orphanless](https://github.com/ScriptedBro/Orphanless)**  
Penanganan deposit tanpa identitas serta tinjauan risiko sumber dana bersama.

**[28 · GitHub · OrbitPay](https://github.com/GPOLNFT/orbitpay)**  
Contoh perlindungan refund ke pengirim asal untuk deposit langsung.

**[29 · Wharf · TESTNET_EVIDENCE.md](https://github.com/gillardlogan/wharf-stellar/blob/main/docs/TESTNET_EVIDENCE.md)**  
Sumber transaksi publik untuk eksperimen terbatas di A12. Seluruh transaksi di sumber ini milik proyek Wharf.

**[30 · Stellar · SEP-0053](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md)**  
Standar penandatanganan dan verifikasi pesan untuk opsi bukti kontrol wallet.

> **Status dokumen**  
> Versi 1.0 per 24 Desember 2026. Penjelasan arsitektur, alur, data dan pengujian adalah usulan implementasi. Tidak ada klaim keunikan mutlak, audit keamanan, penyelesaian komersial atau kepastian menang lomba.
