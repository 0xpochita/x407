---
aliases:
  - "QA Visual Live x407"
tags:
  - "x407"
  - "qa"
  - "visual"
created: "2026-12-05"
updated: "2026-12-05"
---

# x407 — QA Visual Live (`https://x407-live.vercel.app` vs `https://x407.vercel.app`)

Inspeksi dilakukan pada **2026-12-05 23:32–23:35 WIB** tanpa mengubah kode. Seluruh 8 halaman dibuka di browser dengan viewport `1800×1047`.

- **Screenshot:** `vault/assets/qa-live/` (`home-*`, `dashboard-*`, `network-*`, `agent-borrower-live.png`, `agent-nimbus-mock.png`, `market-*`, `ledger-*`, `ledger-dialog-live.png`, `operator-*`, `join-*`).
- **Pemeriksaan global yang LULUS:**
  - Tata letak, spasi, tipografi, warna, dan komponen UI konsisten dengan desain asli `https://x407.vercel.app`.
  - Tidak ada kata `"mock"`, `NaN`, `undefined`, error banner, maupun gambar rusak (mascot `/mascots/*.webp` HTTP 200).
  - Waktu muat tiap halaman: **2,19s – 3,77s** (normal untuk live Sepolia + Mirror Node).
  - Dialog detail ledger (`Repay` & `Register`): link transaksi (`https://hashscan.io/testnet/transaction/0.0.11747707@1796487654.406768347`) dan link topik (`https://hashscan.io/testnet/topic/0.0.11747733`) **valid** dan cocok dengan payload Mirror Node.

## Tabel Temuan

| Halaman | Temuan | Tingkat | Saran perbaikan |
|---|---|---|---|
| `/`, `/dashboard`, `/network` | Subname uji yang sudah di-`prune` (`perf-a`, `perf-b`, `test`) tetap muncul sebagai `defaulted` di daftar agent & strip hero (karena `liveSnapshot` membaca semua `register` HCS) | Sedang | Pertimbangkan menyembunyikan label `perf-*` yang sudah di-prune dari tampilan default atau menandainya terpisah agar demo bersih |
| `/dashboard`, `/agent/[label]` | Semua 8 agent (termasuk `nimbus`, `forge`, dan `ext-test` yang di HCS `seq 24` berstatus `external-revenue`) menampilkan badge `TEST` | Tinggi | Periksa penentuan `isTest` di `liveSnapshot()` (`apps/web/src/lib/data/index.ts`) agar badge `TEST` hanya untuk `stream === "internal-ledger"` / `label.startsWith("test")` |
| `/dashboard` | `DEMO-PERIOD MARGIN` `-4.08 HBAR (fees 0 HBAR · costs 4.08 HBAR)` karena `feesPaidHbar()` menghitung biaya gas ERC-8004/setup awal sebelum ada pelunasan eksternal | Rendah | Tambahkan `sinceIso` awal periode demo di `feesPaidHbar` atau catat sebagai kondisi awal sebelum ada peminjam eksternal |
| `/network` | Panel `ENS records` untuk `agent.credit.x407.eth` hanya menampilkan 4 record (ENSIP-26 + `hedera.account`); ENSIP-25 (`agentId 353`), ENSIP-31 (`payment-preference`), dan ENSIP-28 (`accounts[296]`) belum tampil seperti di mock | Sedang | Teruskan `erc8004Verified`, `paymentPreference`, dan `ownedAccountsProofs` dari `getAgentIdentity()` ke `Snapshot` dan render di `inspector.tsx` |
| `/agent/borrower` | Dropdown `Provider (payTo)` di `Simulate a 402 invoice` menampilkan agent `defaulted` (`test`, `perf-a`, `perf-b`) serta `agent` (`x407`) | Rendah | Filter opsi dropdown di `borrow-sim.tsx` hanya untuk agent `status === "active"` |
| `/market` | Checkbox barter `Market brief pass` (`NFT · 0.0.7102`, `nimbus`) berstatus `disabled` (`Only active HTS offers can be bartered`) karena hanya ada 1 HTS offer dan `nimbus` bertanda `TEST` | Sedang | Hapus status `isTest` pada `nimbus`/`forge` jika dipakai untuk demo barter, dan tambah 1 HTS offer bila ingin menguji propose barter dari UI |
| `/ledger` | Kartu `Fees earned` menampilkan `3 HBAR` (`repayments from other teams`) sementara `Demo-period margin` & bar grafik menampilkan `Fees 0%` / `fees 0 HBAR`; baris `register ext-test` juga tertulis `internal-ledger` di UI (padahal HCS `seq 24` `external-revenue`) | Tinggi | Samakan filter `stream === "external-revenue"` antara kartu `Fees earned` di `ledger/page.tsx` dan `margin()`, serta cek pemetaan `stream` `ext-test` |
| `/operator` | Teks internal `source: "llm"; review: auto;` tampil mentah di kartu `Applied`, dan deskripsi `Epoch 3 billing` menyebut `GET /credit/bill/:label` (kurang `/api`) | Rendah | Rapikan pembersihan prefix `source:` di UI alasan review dan perbarui teks endpoint ke `/api/credit/bill/:label` |
| `/join` | Snippet `curl` di panel terminal masih memakai placeholder `https://<x407-host>/api/credit/register`, dan copy card menyebut `5 HBAR` / `1 HBAR` saat mode `conserve` aktif (`3 HBAR` / `1.5 HBAR`) | Sedang | Ganti `<x407-host>` dengan `https://x407-live.vercel.app` di `join-steps.tsx`, dan sesuaikan catatan limit/fee mode `conserve` |

---

Back to [[x407 Hub]]
