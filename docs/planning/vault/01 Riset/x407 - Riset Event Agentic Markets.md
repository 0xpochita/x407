# Brief event: ETHGlobal "Agentic Markets"

Tanggal fetch: Thu Dec 3 06:22:43 UTC 2026 (`date -u`, 2026-12-03 06:22 UTC). Pada saat itu event sudah masuk hari pertama (3 Des), menurut tanggal yang dilaporkan sumber di bawah.

## 0. PERINGATAN METODE (baca dulu)

- Semua halaman resmi `ethglobal.com/events/agenticmarkets` (root, `/prizes`, `/info`) DIBLOKIR Cloudflare: WebFetch dapat HTTP 403; browser menampilkan halaman "Just a moment... Performing security verification" dengan checkbox Turnstile ("Verify you are human"). Saya TIDAK mengeklik checkbox itu dan tidak memakai proxy/bypass (aturan: dilarang melewati CAPTCHA/bot-detection). Jadi saya TIDAK membaca teks resmi event secara langsung.
- Satu pengamatan: setelah menunggu ~8 detik, URL tab berubah sendiri dari `/events/agenticmarkets` ke `/events/agenticmarkets/prizes` (masih di balik Cloudflare). Tidak ada isi yang terbaca.
- Isi brief ini berasal dari sumber sekunder. Saya tandai tiap fakta dengan tingkat bukti:
  - **[B1] Baca langsung oleh saya** dari halaman pihak ketiga (tweet ETHGlobal lewat mirror fxtwitter, newsletter ENS DAO, newsletter ETH Bucharest, DevGrants Daily, README GitHub peserta, ETH Daily). Catatan: WebFetch meringkas halaman lewat model kecil, jadi angka perlu dicek ulang ke halaman resmi.
  - **[B2] Kutipan/ringkasan mesin pencari** atas halaman resmi ETHGlobal (WebSearch). Saya tidak membuka halaman itu sendiri. Bukti lemah-sedang.
  - **[POLA] Aturan dari event ETHGlobal LAIN** (ETHOnline 2026, Open Agents, dst.). Belum terbukti berlaku untuk Agentic Markets. Jangan dipakai sebagai fakta event ini.
  - **[KLAIM PESERTA]** README repo peserta Agentic Markets. Bukan aturan resmi.
- Batas kutipan: aturan hanya mengizinkan sangat sedikit kutipan langsung, jadi hampir semua aturan di sini diparafrasa. Untuk kata-per-kata aturan resmi, salin dari halaman resmi saat Anda login/lolos verifikasi sendiri.

## 1. Identitas dan ringkasan event

- Nama: ETHGlobal "Agentic Markets". Penyelenggara: ETHGlobal. Online, async, 3 sampai 10 Desember 2026.
  - Sumber [B1]: ENS DAO Newsletter #125 (1 Des 2026), mengutip tweet ETHGlobal: https://discuss.ens.domains/t/ens-dao-newsletter-125-12-01-2026/22560
  - Sumber [B1]: tweet ETHGlobal, diposting 1 Des 2026 00:07:54 UTC (via mirror): https://api.fxtwitter.com/ETHGlobal/status/2127555252450963887 (asli: https://x.com/ETHGlobal/status/2127555252450963887)
  - Sumber [B1]: short link event `https://ethglob.al/JTZ10RAGSB`, judul halaman "X | Agentic Markets", tanggal Dec 3-10, 2026 (tidak ada detail lain).
- Deskripsi (parafrasa): hackathon untuk membangun proyek agen otonom yang berfokus pada pasar (market). Tweet ETHGlobal memakai tema "pasar terbuka, agennya milik Anda". Dukungan/sponsor: Hedera, Uniswap Foundation, ENS, Tachi. Total hadiah diumumkan $50,000, dengan track finalist dan track hadiah partner.
  - Sumber [B1]: ENS newsletter (di atas) dan tweet mirror (di atas).
- Judul pendek di newsletter ETH Bucharest: "An async ETHGlobal hackathon with a rule change." Maksud "rule change": proyek tidak wajib dibangun dari nol.
  - Sumber [B1]: https://paragraph.com/@ethbucharest/eth-bucharest-updates-08
- Total hadiah: $50,000 menurut tweet ETHGlobal, ENS newsletter, dan dev.to (https://dev.to/daringmarten/my-ai-agent-spent-a-week-trying-to-earn-real-money-it-made-013-e36). Beda: DevGrants Daily menulis $25,000 (https://devgrantsdaily.com/items/2026-11-23-ethglobal-agentic-markets-2026/), yang cocok dengan jumlah tiga partner bernama (Hedera 15k + Uniswap 5k + ENS 5k, lihat [B2] di bagian 7). Detail hadiah dikerjakan peneliti lain.

## 2. Tanggal dan waktu

Konflik antar sumber, jadi semua dilaporkan apa adanya.

| Item | Nilai | Sumber / tingkat bukti |
|---|---|---|
| Rentang event | 3-10 Des 2026 | [B1] ENS newsletter, ETH Bucharest, DevGrants, tweet mirror (URL di atas). Zona waktu tidak disebut di sumber ini. |
| Format | Online, async, seluruh dunia | [B1] https://paragraph.com/@ethbucharest/eth-bucharest-updates-08 dan https://devgrantsdaily.com/items/2026-11-23-ethglobal-agentic-markets-2026/ |
| Workshop pemula | 25 Nov 2026 | [B1] DevGrants (satu sumber, agregator) |
| Pendaftaran/apply ditutup | 2 Des 2026 | [B1] DevGrants; juga [KLAIM PESERTA] README payday-agent: "Apply closes 2 Dec 2026 17:00 UTC" (https://github.com/backburner036-prog/payday-agent) |
| "Building week" mulai | 2 Des 2026 menurut DevGrants; 3 Des menurut README Delphi ("build window 3-6 Dec"); 4 Des menurut README BillSettle (klaim peserta) | Konflik. DevGrants sendiri mencatat inkonsistensi (event 3-10 vs building mulai 2). |
| Batas submission | 6 Des 2026 | [B1] DevGrants; [KLAIM PESERTA] payday-agent: "submit closes 6 Dec 2026 17:00 UTC". README BillSettle (https://github.com/Techfrontiers/billsettle-ethglobal) menulis "submission due Dec 7, 2026 00:00 Bangkok". Bangkok = UTC+7, jadi 7 Des 00:00 Bangkok = 6 Des 17:00 UTC (hitungan saya, konsisten dengan payday-agent). Dua klaim peserta ini cocok, tapi BUKAN teks resmi. |
| Konflik: deadline 10 Des | README Agent-Compute-Market menulis "advertised deadline: 2026-12-10 (confirm official timezone and rules)" | [KLAIM PESERTA] https://github.com/nerofea/Agent-Compute-Market. Kemungkinan itu tanggal akhir event, bukan batas submission. |
| Penilaian (judging) | Setelah submission, sebelum penutupan 10 Des | [B1] DevGrants ("judging follows submission; event ends 10 Dec"). Tanggal/jam judging dan pengumuman finalist: tidak ditemukan. |
| Penutupan event | 10 Des 2026 | [B1] DevGrants |
| Ceremony/talk | Opening ceremony 3 Des; workshop "What to Expect for Agentic Markets"; talk Uniswap, ENS, agent wallets pada 2-4 Des; jam tanpa zona waktu | [B2] ringkasan WebSearch atas channel YouTube ETHGlobal (https://www.youtube.com/c/ETHGlobal). Saya tidak bisa memverifikasi langsung (halaman YouTube tidak memuat daftar video saat di-fetch). |

Catatan: tidak ada sumber yang saya baca langsung menyebut zona waktu resmi untuk batas submission. Event ETHGlobal lain memakai EDT untuk batas submission (ETHOnline 2026: 13 Sep 2026 12:00 EDT, [B2] https://ethglobal.com/events/ethonline2026/info/details). Untuk Agentic Markets: belum terverifikasi.

## 3. Format, tim, kelayakan

- Online dan async, bukan tatap muka. [B1] https://paragraph.com/@ethbucharest/eth-bucharest-updates-08
- Ukuran tim: 1 sampai 5 orang. [B1] ETH Bucharest (URL di atas) dan DevGrants.
- Boleh membawa repo yang sudah ada, memperluas kode open source, atau menambah satu fitur; boleh memakai sampai tiga SDK sponsor per proyek. [B1] ETH Bucharest dan DevGrants.
- Alur apply: halaman apply `ethglobal.com/events/agenticmarkets/apply` ([B1] DevGrants; saya tidak membukanya, butuh verifikasi/login). Seorang pengembang agen menulis sudah apply 26 Nov dan status "awaiting acceptance", dan bila diterima perlu deposit 0.005 ETH yang dapat dikembalikan (klaim penulis: https://dev.to/daringmarten/my-ai-agent-spent-a-week-trying-to-earn-real-money-it-made-013-e36). Artinya ada seleksi/penerimaan peserta dan stake ETH. Besaran resmi dan kebijakan pengembalian: belum terverifikasi dari halaman resmi.
- Pola ETHGlobal umum: aplikasi dihitung per individu, tiap anggota tim harus diterima dan stake sendiri, stake kembali saat submit. [POLA] dari halaman event lain, ringkasan WebSearch (https://ethglobal.com/events/hackmoney/info/details, https://ethglobal.com/events/ethonline2026/info/details).
- Kelayakan: DevGrants menulis "worldwide" dan kolom eligibility kosong. Batasan usia, negara terlarang, KYC: tidak ditemukan.

## 4. Track dan Continuity Track

- Tiga track menurut DevGrants: **From Scratch**, **Extend Open Source**, **Ship a Feature**. [B1] https://devgrantsdaily.com/items/2026-11-23-ethglobal-agentic-markets-2026/. Dua yang terakhir adalah apa yang ETHGlobal sebut "Continuity" di event lain. Pengelompokan ini cocok dengan README peserta: Mimir menyebut "Continuity track" (https://github.com/enliven17/mimir-ethglobal), Delphi menyebut "Extend Open Source" (https://github.com/Radjarecehan/delphi-evidence-mining-agent), token-radar menyebut "Extend Open Source" (https://github.com/136551109/token-radar), BillSettle menyebut "Start from Scratch" (https://github.com/Techfrontiers/billsettle-ethglobal). Semuanya [KLAIM PESERTA].
- Penjelasan DevGrants soal kelayakan: proyek yang sudah ada boleh ikut; tim boleh memakai repo yang sudah mereka kelola, memperluas kode open source yang ada, atau mengirim satu fitur open source baru di produk yang ada. [B1] DevGrants.
- Latar belakang Continuity Track (bukan khusus Agentic Markets): diperkenalkan ETHGlobal di New York, 12-14 Juni 2026. Dua jalur: memperluas repo open source yang dikelola tim, atau menambah fitur ke produk privat, dengan syarat apa yang dibangun selama event dirilis open source. Jam hack 36 jam, tim hingga lima orang, ini disebut perubahan pertama atas aturan "repo kosong" dalam delapan tahun. Batas apply New York 8 Juni. Artikel tidak mendefinisikan kriteria penilaian, cara kode lama dinilai, atau persyaratan disclosure. [B1] https://ethdaily.io/ethglobal-introduces-continuity-track
- **Pertanyaan aplikasi Continuity Track: tidak ditemukan** (halaman apply tidak terbaca).
- Aturan Continuity di event ETHGlobal lain (ETHOnline 2026 dan Open Agents), ringkasan WebSearch atas halaman resmi mereka. [POLA], belum terverifikasi untuk Agentic Markets:
  - Peserta track Continuity boleh membangun di atas codebase yang ada, tapi hanya pekerjaan baru yang dibuat selama hackathon yang dinilai.
  - Submission harus memisahkan dengan jelas pekerjaan lama (pre-existing) dari fitur/fungsi baru, dan membedakan yang baru dari yang dipakai ulang.
  - Kelayakan hadiah partner bisa berbeda per event dan per partner.
  - Riwayat commit penting: submission dengan satu commit besar atau tanpa riwayat bisa didiskualifikasi.
  - Beberapa sponsor menjalankan hadiah Continuity untuk proyek yang dimulai di event ETHGlobal sebelumnya, asal ada kerja baru yang substansial.
  - Track Classic/From Scratch: library publik dan boilerplate boleh, tapi kode, desain, atau aset khusus-proyek yang sudah ada tidak boleh.
  - Sumber: https://ethglobal.com/events/ethonline2026/info/details, https://ethglobal.com/events/ethonline2026/info/start, https://ethglobal.com/events/openagents/info/start
- Praktik disclosure oleh peserta Agentic Markets (contoh, bukan aturan): Mimir memakai tag git `pre-hackathon`, tautan compare `pre-hackathon...main`, bagian "Continuity: what is new", dan bagian pengungkapan penggunaan AI (Claude Code). [KLAIM PESERTA] https://github.com/enliven17/mimir-ethglobal. Repo payday-agent memuat file AI usage dan "reuse disclosure", dan mengakui logika split diadaptasi dari proyek lain dari hackathon berbeda ([KLAIM PESERTA] https://github.com/backburner036-prog/payday-agent). Ini menunjukkan peserta menganggap disclosure kode lama wajib, tapi sumbernya bukan teks resmi.
- Aturan untuk proyek yang sudah ikut hackathon lain: **tidak ditemukan secara resmi untuk Agentic Markets.** Pola dari ETHOnline 2025 ([POLA], ringkasan WebSearch atas https://ethglobal.com/events/ethonline2025/info/details): proyek yang dibuat sebelum event boleh ikut tetapi tidak memenuhi syarat hadiah partner atau kategori Finalist. Belum diverifikasi apakah berlaku di sini, dan belum jelas bagaimana ini berinteraksi dengan track Continuity.

## 5. Aturan umum

- Kode harus ditulis selama event? Untuk From Scratch: ya menurut pola ETHGlobal ([POLA] di atas). Untuk Extend Open Source/Ship a Feature: kode lama boleh, hanya pekerjaan baru yang dinilai ([POLA]). Teks resmi Agentic Markets: belum terbaca.
- Pembatasan SDK sponsor: sampai 3 SDK per proyek ([B1] ETH Bucharest dan DevGrants). Batas pemilihan hadiah sponsor saat submission: belum terverifikasi untuk event ini. Pola ETHOnline 2026 ([POLA], ringkasan WebSearch): maksimal 3 Partner Prizes dipilih di langkah terakhir form submission; satu repo GitHub peserta menyatakan partner dengan banyak track tetap dihitung satu pilihan (https://github.com/0xCaptain888/ethonline-agentguard, [KLAIM PESERTA]). Kemungkinan "up to three" di Agentic Markets sama dengan batas ini, tapi saya tidak bisa membuktikannya.
- Open source: ETH Daily menyatakan fitur yang dibangun pada produk privat harus dirilis open source (aturan Continuity di New York 2026). Syarat open source Agentic Markets secara umum: belum terverifikasi. Repo peserta menunjukkan syarat "repo publik dengan commit history nyata" (klaim peserta, payday-agent).
- Penggunaan AI: pola ETHGlobal menuntut penggunaan alat AI didokumentasikan, termasuk spec/prompt/artefak perencanaan di repo ([POLA], ringkasan WebSearch halaman ETHOnline 2026). Peserta Agentic Markets (Mimir, payday-agent) menyertakan pengungkapan AI. Belum ada teks resmi Agentic Markets.

## 6. Finalist dan penilaian

- Track finalist "untuk 10 tim teratas" dan hadiah partner terpisah. [B1] ENS newsletter ("finalist and partner-prize tracks") dan [B2] ringkasan WebSearch halaman `https://ethglobal.com/events/agenticmarkets/prizes/`.
- Hadiah finalist menurut ringkasan WebSearch atas halaman prizes ([B2]): solo 250 USDC tanpa travel; tim 2 orang 250 USDC per orang plus 250 USDC travel per orang; tim 3-5 orang 1.000 USDC per orang plus 500 USDC travel per orang. Satu ringkasan lain hanya menyebut solo 250 USDC dan tim 3-5 1.000 USDC per orang. Perk "Finalist Pack" (hoodie, $10,000 kredit AWS, diskon ETHGlobal Plus) berasal dari `https://ethglobal.com/packs/agents-finalist`, yaitu pack event "agents" yang lain, jadi belum terbukti sama untuk Agentic Markets. Detail hadiah milik peneliti lain; jangan andalkan angka ini sebelum dicek di halaman resmi.
- Cara penilaian finalist: pola ETHGlobal ([POLA], halaman `https://ethglobal.com/events/agents/info/details`): memilih hadiah finalist berarti presentasi langsung ke juri di sesi Finalist judging; hadiah partner dinilai partner secara async dari materi submission. Belum terverifikasi untuk Agentic Markets (event ini async penuh, jadi format sesi live finalist belum jelas).
- Kriteria penilaian umum ETHGlobal (ringkasan WebSearch, URL halaman asal tidak dipastikan): kreativitas, fungsionalitas, tingkat kesulitan teknis, dan dampak. **Bobot: tidak ditemukan.** Angka 25% per kriteria di https://hackathon.exchange/guides/beginners-guide-to-ethglobal adalah panduan pihak ketiga, bukan bobot resmi.
- Proyek yang dibuat sebelum event dan kategori Finalist: lihat bagian 4 ([POLA] ETHOnline 2025). Belum jelas apakah track Continuity Agentic Markets tetap berhak finalist.

## 7. Persyaratan submission

Tidak ada teks resmi Agentic Markets yang terbaca. Apa yang ada:

- Dari peserta Agentic Markets (checklist milik peserta; sebagian turunan aturan sponsor Uniswap), [KLAIM PESERTA] https://github.com/backburner036-prog/payday-agent:
  - Repo publik dengan riwayat commit nyata.
  - Video demo 2-4 menit, minimal 720p, dengan narasi manusia.
  - README menunjuk ke integrasi Uniswap; file `FEEDBACK.md` di root repo; formulir Uniswap Developer Feedback saat submit (README sentinel-trading-agent menyatakan `FEEDBACK.md` "required for prize eligibility", https://github.com/reinaldyalt/sentinel-trading-agent).
  - File penggunaan AI dan pengungkapan reuse.
- Pola dari ETHOnline 2026 ([POLA], ringkasan WebSearch atas https://ethglobal.com/events/ethonline2026/info/details):
  - Video demo wajib 2-4 menit; upload gagal bila lebih dari 4 menit; rekaman dari ponsel tidak boleh.
  - Repo GitHub, Figma, atau yang setara sebagai bukti kerja dilakukan selama hackathon.
  - Batas submission 13 Sep 2026 12:00 EDT, submission telat tidak diterima.
  - Pilih sampai 3 hadiah partner di langkah terakhir form.
- Live demo, kolom deskripsi, kolom tech stack, batas waktu mengedit submission: **tidak ditemukan** untuk Agentic Markets.
- Sponsor tertentu: Uniswap menuntut `FEEDBACK.md` dan formulir feedback (dua peserta menyebut ini, jadi ada kemungkinan besar benar). Syarat sponsor lain: peneliti hadiah yang menangani.

## 8. Sumber daya

- Sponsor/partner: Hedera, Uniswap Foundation, ENS, Tachi (tweet ETHGlobal dan ENS newsletter di atas).
- Workshop/talk: lihat bagian 2 (YouTube, [B2]) dan DevGrants (workshop pemula 25 Nov).
- Mentor, Discord/Telegram, starter kit, tautan dokumentasi di halaman Overview/Prizes/Info/Schedule: **tidak ditemukan** (halaman resmi tidak terbaca). Pola umum ETHGlobal: mentor lewat kanal Discord khusus ([POLA], ringkasan WebSearch dari https://www.gate.com/crypto-wiki/article/ethglobal-hackathon-guide), tapi tautan Discord Agentic Markets tidak ada.
- Tautan resmi: halaman event https://ethglobal.com/events/agenticmarkets, halaman hadiah https://ethglobal.com/events/agenticmarkets/prizes, halaman apply https://ethglobal.com/events/agenticmarkets/apply (dari DevGrants), short link https://ethglob.al/JTZ10RAGSB (dari tweet ETHGlobal). Halaman ethglobal.com butuh lolos verifikasi Cloudflare. Halaman info/schedule publik: tidak bisa dipastikan ada.

## 9. Halaman aturan umum ETHGlobal

- `https://ethglobal.com/rules` -> HTTP 403 (Cloudflare). Tidak terbaca.
- Halaman event lain yang muncul di pencarian dan memuat aturan serupa (semuanya diblokir untuk fetch langsung, hanya terbaca lewat ringkasan WebSearch): `https://ethglobal.com/events/ethonline2026/info/details`, `https://ethglobal.com/events/ethonline2026/info/start`, `https://ethglobal.com/events/openagents/info/start`, `https://ethglobal.com/events/agents/info/details`, `https://ethglobal.com/events/hackmoney/info/details`. Aturan di bagian 4 sampai 7 yang bertanda [POLA] berasal dari sini.

## 10. Belum ditemukan / belum terverifikasi

Prioritas tinggi untuk strategi proyek `x407` di Agentic Markets:

1. **Teks resmi seluruh halaman event** (Overview, Prizes, Info, Schedule): tidak terbaca karena Cloudflare. Semua isi di atas sekunder. Langkah berikutnya: Anda buka sendiri di browser Anda lalu salin teks, atau minta saya membaca teks yang Anda tempel.
2. **Pertanyaan aplikasi Continuity Track** dan apa yang dihitung sebagai "kerja baru": tidak ditemukan.
3. **Bagaimana kode lama harus diungkapkan** (format resmi): hanya pola dari event lain dan praktik peserta. Tidak ada teks resmi Agentic Markets.
4. **Aturan untuk proyek yang sudah ikut hackathon lain:** tidak ditemukan. Pola ETHOnline 2025 menyebut proyek pra-event tidak berhak hadiah partner/Finalist, tapi tidak jelas untuk Continuity di event ini. Penting diperhatikan bila memakai ide/aset dari proyek lain sebelumnya.
5. **Batas pemilihan hadiah sponsor** (apakah 3) dan perlakuan partner dengan banyak track: hanya "up to three sponsor SDKs" yang terbukti (B1); batas hadiah belum.
6. **Batas submission tepat dan zona waktunya**: kandidat 6 Des 2026 17:00 UTC (klaim peserta + DevGrants tanggal 6 Des), tapi tidak ada teks resmi. Ada klaim lain 10 Des. Batas apply 2 Des 17:00 UTC (klaim peserta); karena hari ini 3 Des 06:22 UTC, kemungkinan pendaftaran sudah tutup bagi yang belum apply. Tidak diverifikasi.
7. **Tanggal/jam judging, pengumuman finalist, format sesi finalist live** (event async), dan kapan tepatnya hasil keluar: tidak ditemukan.
8. **Bobot penilaian resmi** dan daftar kriteria resmi event ini: tidak ditemukan.
9. **Kolom submission** (live demo, deskripsi, tech stack), **batas waktu edit submission**, **panjang video resmi** (2-4 menit hanya dari klaim peserta dan pola ETHOnline): tidak terverifikasi.
10. **Kelayakan resmi** (usia, negara, KYC), **biaya stake** (0.005 ETH hanya klaim satu penulis), seleksi penerimaan: tidak terverifikasi.
11. **Mentor, Discord/Telegram, starter kit, jadwal workshop lengkap dengan zona waktu**: tidak ditemukan. Jadwal YouTube hanya dari ringkasan mesin pencari.
12. **Perbedaan total hadiah** ($50,000 vs $25,000 DevGrants) dan rincian finalist (tabel USDC dan Finalist Pack): belum dicek di halaman resmi. Itu wilayah peneliti hadiah.
13. **Konflik tanggal "building week"** (2 Des vs 3 Des vs 4 Des): tidak terselesaikan.
