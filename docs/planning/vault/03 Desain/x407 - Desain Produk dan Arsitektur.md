# x407 - Desain Produk dan Arsitektur

Back to [[x407 Hub]]

Status: **draf koordinator 2026-12-03, belum disetujui pemilik.** Dasar: an internal partner note (not included), riset di `01 Riset/`. Bahasa produk (UI, API, README) Inggris; note ini Indonesia.

## 1. Satu kalimat

**x402 lets agents pay. x407 lets them owe, then clears the loops.** x407 adalah Clearing Agent di Hedera: agent membeli dari sesama anggota dengan utang, di akhir epoch utang yang melingkar saling hapus, dan tiap agent hanya membayar sisa bersihnya lewat x402. x407 memungut fee kecil dari nilai yang terhapus dan membayar sendiri inference dan datanya.

## 2. Target hadiah (maksimal 3 Partner Prize)

| Pilihan | Track | Kenapa cocok | Syarat kunci |
| --- | --- | --- | --- |
| 1 | Hedera: Most Profitable Agent + Smartest DeFi Agent (dihitung 1) | x407 earn (fee kliring + Netting API) dan spend (inference/data via x402); AI memutuskan limit dan mengeksekusi repayment/settlement | pembayar bukan pembuat; ledger HashScan; aksi DeFi di testnet; README model ekonomi; video |
| 2 | ENS: Best Integration of AI Agents with ENSv2 | ENS = biro kredit hidup: subtree lingkaran, record limit diedit Clearing Agent lewat EAC, gagal bayar = subname dipangkas | Sepolia, live demo, tanpa hard-code |
| 3 (opsional, putus Sabtu siang) | ParticleCS (Bloxchain) atau Uniswap | ParticleCS: treasury x407 sebagai governed Account, settlement besar menunggu review (aksi diizinkan + ditolak on-chain). Uniswap: hanya bila ada konversi aset residual lewat Uniswap | tiap prize butuh kerja dan form sendiri |
| — | Finalist | hanya bila track Classic | lolos ronde async, live judging 7 menit |

Tachi: tidak dikejar (Bitcoin Signet, batas 1M gas/tx, alur terpisah).

## 3. Aktor

- **Clearing Agent `x407`**: service Node/TS dengan akun Hedera ECDSA sendiri (alias EVM), nama `x407.eth` di Sepolia, identitas ERC-8004 di Hedera testnet. Menerima IOU, menutup epoch, menagih, membayar, menulis HCS, memanggil LLM credit officer.
- **Member agent**: agent mana pun (tim kita atau tim lain) yang bergabung ke lingkaran `circle.x407.eth`. Demo kita: minimal 3 agent milik tim + target minimal 1 agent tim lain.
- **Pemanggil Netting API**: agent luar yang membayar per panggilan x402 untuk hasil netting daftar utangnya sendiri, tanpa bergabung. Ini jalur pendapatan cadangan dari pihak luar.
- **Manusia (operator)**: menyetujui perubahan limit besar dan settlement di atas ambang.

## 4. Alur

### 4.1 Join
1. Agent mendaftar ke `POST /circle/join` dengan alamat EVM (Hedera alias) dan bukti kepemilikan (tanda tangan EIP-712).
2. x407 membuat subname `<agent>.circle.x407.eth` (ENSv2, Sepolia) dan mengisi record:
   - `agent-context`, `agent-endpoint[mcp|a2a|web]` (ENSIP-26);
   - `agent-registration[<registry>][<agentId>]` → entri ERC-8004 di Hedera testnet (ENSIP-25);
   - `payment-preference` (ENSIP-31): USDC Hedera testnet; format alamat Hedera di ENSIP belum ada, pakai alias EVM + chain 296 dan catat sebagai asumsi;
   - `x407.limit`, `x407.status`, `x407.debt` (key milik x407).
3. Hak edit: Clearing Agent mendapat setter role **hanya** untuk key `x407.*` (Enhanced Access Control). Karena EAC berlaku per resolver instance, tiap anggota memakai resolver sendiri. Desain ini belum diuji on-chain; uji hari pertama.
4. Limit awal kecil (usul 1 USDC). Stake opsional menaikkan limit awal (stretch).

### 4.2 Beli dengan utang
1. Penjual menjawab HTTP 402 dengan dua opsi: bayar tunai x402 `exact` di `hedera:testnet`, atau **bayar dengan kredit x407**.
2. Opsi kredit: pembeli menandatangani IOU EIP-712 (pembeli, penjual, jumlah, epoch, nonce). Penjual meneruskannya ke `POST /iou`; x407 memeriksa limit **live dari ENS** (bukan hard-code) dan sisa limit epoch, lalu mencadangkan. Penjual melayani setelah x407 menjawab `accepted`.
3. IOU bukan skema x402 baru; ini API x407. Pembayaran nyata tetap x402 standar.

### 4.3 Tutup epoch dan kliring
1. Epoch demo pendek (usul 10 menit; bisa ditutup manual saat demo).
2. x407 membangun graf utang, menghitung posisi bersih tiap anggota. Nilai terhapus = total utang − total kas yang berpindah. Daftar siklus yang terhapus ditampilkan (A→B→C→A).
3. Fee x407 = persen kecil dari nilai terhapus (usul 1%), dibebankan pro-rata ke anggota yang ikut siklus. Angka final ditulis di README model ekonomi.
4. Laporan epoch dikirim ke topic HCS lingkaran: gross, terhapus, kas, fee, posisi bersih per anggota, hash daftar IOU.

### 4.4 Settlement residual
1. x407 menagih tiap debitur bersih lewat x402 `exact` di `hedera:testnet` (USDC testnet `0.0.429274`, token HTS; akun agent perlu association/auto-association).
2. x407 membayar kreditur bersih (`TransferTransaction`). x407 menjadi counterparty tengah: hub-and-spoke, tanpa kontrak kustom.
3. Lewat tenggat: status `defaulted`, limit 0, subname dicabut (pruning), laporan HCS. Lunas tepat waktu: limit boleh naik.

### 4.5 AI credit officer (lapisan keputusan)
- LLM menerima ringkasan epoch per anggota (volume, ketepatan bayar, umur) dan **hanya mengusulkan** limit baru dalam JSON.
- Kode menolak di luar batas (naik maksimal 50% per epoch, plafon global), dan perubahan di atas ambang menunggu persetujuan manusia.
- Setiap usulan + hasil (diterapkan/ditolak/menunggu) ditulis ke HCS sebagai audit trail.
- Terapkan policy LLM (batas kenaikan, cost cap); seluruh kode ditulis baru dari awal.

### 4.6 x407 sebagai bisnis (Most Profitable)
- **Pendapatan**: fee kliring per epoch + Netting API x402 (usul 0,01 USDC per panggilan).
- **Biaya**: inference/data dibayar lewat x402 di `hedera:testnet` dari akun x407 sendiri; fee jaringan Hedera.
- **Ledger**: setiap pendapatan/biaya ditulis ke HCS dan ditautkan ke HashScan di README dan dashboard.
- **Adaptive**: saldo turun → fee naik atau model LLM lebih murah; saldo sehat → limit lebih longgar. Aturan di kode, LLM hanya menjelaskan.

## 5. Komponen (monorepo, lihat [[x407 - Rencana Monorepo dan Repo]])

| Paket | Isi |
| --- | --- |
| `apps/clearing-agent` | service x407: `/circle/join`, `/iou`, `/epochs`, Netting API x402, penutupan epoch, penagihan, pembayaran, penulis HCS, LLM credit officer |
| `apps/member-agent` | agent demo (penjual dan pembeli), memakai SDK; strategi + LLM opsional |
| `apps/web` | live demo: lingkaran, graf utang, siklus terhapus, ledger x407, link HashScan/HCS/ENS (dibaca live) |
| `packages/core` | tipe, IOU EIP-712, netting (posisi bersih + deteksi siklus), aturan limit |
| `packages/hedera` | wrapper `@x402/hedera` (client dan server), HCS (`@hiero-ledger/sdk`), mirror node |
| `packages/ens` | baca/tulis ENSv2 Sepolia (viem ≥ 2.35), EAC grant/revoke, key ENSIP-25/26/31 |
| `packages/sdk` | SDK anggota: join, bayar dengan kredit, bayar tagihan; quickstart 5 menit untuk tim lain |
| `docs/` | README, ARCHITECTURE, ECONOMICS, AI-USAGE, FEEDBACK (per sponsor), spec dan prompt perencanaan |

Tanpa kontrak kustom di MVP. Stretch: verifier netting Solidity di Hedera EVM (posisi bersih dihitung ulang on-chain, O(n)); treasury Bloxchain (bila prize ke-3 = ParticleCS).

## 6. Keputusan teknis (dari riset)

1. Semua akun agent **ECDSA dengan alias EVM** (akun ED25519 tidak bisa `ecrecover`/EIP-712).
2. Pembayaran pakai x402 resmi Hedera (`hedera:testnet`, `@x402/hedera`, facilitator Blocky402 hosted atau self-host). Bukan EIP-3009.
3. Settlement dalam USDC testnet HTS; association diurus saat akun dibuat. Bila association bermasalah, HBAR sebagai cadangan (harus di-allow eksplisit di Blocky402).
4. HCS ditulis service, idempoten per id event; satu topic per lingkaran.
5. Epoch memakai waktu wall-clock service, bukan `block.number` Hedera.
6. ENS di Sepolia; alamat kontrak ENSv2 dibaca dari halaman Deployments saat setup, tidak di-hard-code di logika.
7. Testnet Hedera bisa reset: satu skrip setup membuat ulang akun, topic, dan registrasi.

## 7. Yang tidak dibangun (roadmap di README)

Barter aset dan escrow NFT, stake + slashing on-chain, DAO, adaptor aset akses, marketplace, residual lintas chain, verifier on-chain, mainnet.

## 8. Pertanyaan teknis yang harus dijawab Jumat pagi (gerbang G1)

1. Satu pembayaran x402 `hedera:testnet` USDC antar dua akun kita lewat Blocky402 berhasil dan terlihat di HashScan.
2. Satu pesan HCS terkirim dan terbaca di mirror/HashScan.
3. `x407.eth` + satu subname terdaftar di Sepolia ENSv2; satu `grantSetterRoles` untuk satu key berhasil dan dicabut.
4. Penyedia **input berbayar** x402 di Hedera ditemukan (atau layanan agent tim lain).
5. Registrasi ERC-8004 di Hedera testnet berhasil.
