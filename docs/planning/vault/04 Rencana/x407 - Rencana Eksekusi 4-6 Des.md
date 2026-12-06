# x407 - Rencana Eksekusi 4-6 Des

Back to [[x407 Hub]]

Status: **draf koordinator 2026-12-03, menunggu keputusan pemilik** (bagian 1). Desain: [[x407 - Desain Produk dan Arsitektur]]. Repo: [[x407 - Rencana Monorepo dan Repo]].

## 0. Jam penting

| Kejadian | WIB | UTC | Sumber |
| --- | --- | --- | --- |
| Hacking mulai (Opening Ceremonies) | Jum 4 Des 00:00 | Kam 3 Des 17:00 | jadwal halaman overview; zona tampilan diduga WIB (dibaca di Chrome pemilik), belum pasti |
| Workshop ENSv2 | Jum 4 Des 22:00 | 15:00 | jadwal (zona sama) |
| Workshop Bloxchain | Jum 4 Des 23:00 | 16:00 | jadwal |
| Project Feedback Session | Sab 5 Des 01:00 | Jum 18:00 | jadwal |
| **Batas submit** | **Sen 7 Des 00:00** | **Min 6 Des 17:00** | halaman rules: 12:00 EST, telat ditolak |
| Target submit kita | Min 6 Des 21:00 | 14:00 | cadangan 3 jam |

Kerja dimulai pemilik "4 Des subuh" (±04:00 WIB = 3 Des 21:00 UTC). Jendela efektif ±65 jam.

## 1. Keputusan pemilik sebelum mulai (wajib)

1. **Track: Classic atau Continuity.** Lihat an internal partner note (not included) bagian 4. Classic = tulis baru semua dari awal, masuk Finalist. Continuity = memperluas kode open source yang ada dengan pengungkapan jelas, tanpa Finalist. Repo baru tanpa riwayat + kode lama yang disalin diam-diam = tidak boleh di kedua track.
3. **Izin commit dan push** ke repo x407 selama event (aturan ETHGlobal: commit tersebar; aturan proyek: tanya sebelum commit pertama). Usul: izin tetap commit + push ke repo x407 saja selama 4-7 Des, setelah `scan_secrets` bersih.
4. **Izin deploy live demo** (wajib untuk ENS): Vercel untuk `apps/web`, satu host untuk `apps/clearing-agent` (Railway atau boxd). Frontend dikerjakan paralel, bukan terakhir, karena live demo syarat ENS.
5. **Prize ke-3**: ParticleCS, Uniswap, atau tidak ada. Usul: putus Sabtu 12:00 WIB berdasarkan gerbang G2.
6. **Anggota tim** (1-5 orang; hadiah Finalist per orang naik di 3-5 orang) dan siapa mengerjakan apa.
7. Arti "TII" di pesan pemilik (terjawab 2026-12-05: TEE / Trusted Execution Environment via `https://sandscale.dev/docs`, lihat Keputusan).

## 2. Alur kerja (workstream)

| ID | Workstream | Isi | Sesi |
| --- | --- | --- | --- |
| W1 | Inti + Hedera | `packages/core` (IOU, netting, limit), `packages/hedera` (x402 client/server, HCS, mirror), `apps/clearing-agent` | sesi anak sonnet, pemilik kode W1 |
| W2 | ENS | `packages/ens`: daftar `x407.eth`, subname, resolver per anggota, EAC grant/revoke, ENSIP-25/26/31, pruning | sesi anak sonnet |
| W3 | Agent + AI + luar | `apps/member-agent`, LLM credit officer, `packages/sdk`, quickstart, **outreach Discord** ke tim lain, penyedia input berbayar | sesi anak sonnet + pemilik (outreach manusia) |
| W4 | Web + docs + video | `apps/web` live demo, README, ARCHITECTURE, ECONOMICS, AI-USAGE, FEEDBACK, naskah video | sesi anak sonnet; video direkam manusia |
| K | Koordinator | gerbang, integrasi, review, vault, submission | sesi ini |

Aturan sesi: dua sesi tidak menulis file yang sama; tiap sesi menulis log progress; subagent sonnet/haiku saja.

## 3. Jadwal (WIB)

### Hari 1 - Jumat 4 Des
- **04:00-06:00** Setup: repo, workspace pnpm + TS + vitest, CI lokal, `docs/planning/` berisi spec ini (wajib masuk repo). Akun: 4-6 akun Hedera testnet ECDSA (faucet portal.hedera.com, 100 HBAR/24 jam per akun Portal), dompet Sepolia untuk ENS (MockUSDC). Kunci hanya di `.env`/`.secrets/`.
- **06:00-12:00** Spike semua pertanyaan G1 secara paralel (W1: x402 + HCS; W2: ENS + EAC; W3: cari input berbayar + ERC-8004; W4: kerangka web).
- **Gerbang G1 (12:00):** lima pertanyaan di Desain bagian 8 terjawab, dengan link HashScan/Etherscan. Gagal satu → koordinator memutuskan cadangan (mis. HBAR ganti USDC; key resolver bersama ganti per anggota).
- **12:00-24:00** W1: IOU + netting + penutupan epoch + penagihan + pembayaran. W2: alur join lengkap. W3: 3 agent demo dalam siklus A→B→C→A + LLM credit officer dengan batas. W4: halaman lingkaran + epoch (data live). Outreach Discord dimulai (post singkat + quickstart).
- 22:00-23:30 ikuti workshop ENSv2 dan Bloxchain bila sempat (atau tonton ulang).

### Hari 2 - Sabtu 5 Des
- **00:00-12:00** Integrasi end-to-end di testnet: join → beli dengan kredit → tutup epoch → laporan HCS → tagih/bayar x402 → limit diperbarui → record ENS berubah.
- **Gerbang G2 (12:00):** satu epoch penuh dengan 3 agent kita di Hedera testnet + Sepolia, semua link terbuka. Putuskan prize ke-3.
- **12:00-24:00** Pihak luar: minimal satu agent tim lain bergabung atau memanggil Netting API berbayar; x407 membayar input berbayar. Default + pruning demo. ERC-8004 + ENSIP-25. Ledger pendapatan/biaya di HCS. Deploy live demo. Prize ke-3 bila dipilih.

### Hari 3 - Minggu 6 Des
- **00:00-12:00** Perbaikan, test, README (setup, arsitektur, model ekonomi, cara AI memutuskan, lama vs baru bila Continuity), FEEDBACK.md (Uniswap bila dipilih), AI-USAGE, spec dan prompt.
- **Gerbang G3 (12:00):** freeze fitur. Hanya bug fix.
- **12:00-18:00** Rekam video 2-4 menit (suara manusia, 720p+, tanpa TTS, tanpa dipercepat, intro ≤ 20 detik). Isi form feedback sponsor.
- **18:00-21:00** Isi submission: deskripsi, link repo, live demo, video, 3 partner prize + penjelasan integrasi per sponsor, catatan AI.
- **21:00** Submit. Cadangan sampai Sen 00:00.

## 4. Demo (naskah kasar, 3:30)

1. 0:00-0:20 masalah: agent membayar tiap panggilan tunai; banyak pembayaran saling melingkar.
2. 0:20-1:30 tiga agent + satu agent tim lain saling membeli dengan kredit; ENS menunjukkan limit tiap anggota (live).
3. 1:30-2:20 tutup epoch: siklus terhapus, hanya sisa bersih dibayar via x402 di Hedera (HashScan), laporan HCS.
4. 2:20-3:00 AI credit officer: satu usulan diterima, satu ditolak oleh batas, satu agent gagal bayar dan subname-nya dipangkas.
5. 3:00-3:30 buku x407: pendapatan fee dari pihak luar vs biaya inference, semua link.

## 5. Kriteria selesai (jujur)

- Most Profitable: ≥ 1 pembayaran masuk dari counterparty bukan pembuat **dan** ≥ 1 pembayaran input oleh x407, keduanya di HashScan. Tanpa ini, jangan klaim layak track.
- ENS: nama resolve di Sepolia, live demo membaca record live, EAC terbukti (grant + revoke tx).
- Smartest DeFi: ≥ 1 aksi DeFi (repayment/settlement) diputuskan dan dieksekusi agent, dengan guardrail terlihat.
- Semua angka di README dari run nyata dengan hash; yang belum jalan ditulis "belum".

## 6. Risiko dan cadangan

| Risiko | Cadangan |
| --- | --- |
| Tidak ada tim luar yang ikut | Netting API x402 berbayar; minta di Discord/Feedback Session; tawarkan limit gratis |
| Tidak ada input berbayar x402 di Hedera | beli layanan agent tim lain (subcontract); sebut terang bila hanya fee jaringan |
| x402 USDC gagal (association, Blocky402) | HBAR di-allow eksplisit; self-host Blocky402 |
| EAC per resolver rumit | resolver per anggota; bila gagal, record ditulis pemilik nama (x407) dan EAC hanya didemokan untuk satu key |
| Testnet Hedera reset / faucet habis | skrip setup satu perintah; banyak akun Portal |
| Waktu habis | potong prize ke-3, lalu Smartest DeFi detail; inti kliring + ENS + Most Profitable dipertahankan |
