# Plan: integrasi x407 ke frontend

| | |
|---|---|
| Untuk | Seluruh tim x407 |
| Dasar | `PRD.md` v1.2 di folder ini |
| Dibuat | Sabtu 5 Des 2026 |
| Deadline | Submit sebelum **Senin 7 Des 00:00 WIB**. Penjurian async mulai 7 Des 03:00, live 8 Des 00:00. Live demo wajib tetap online sampai penjurian selesai |

---

## 0. Mulai di sini (wajib, untuk anggota tim dan agent)

Lakukan ini sebelum menulis kode apa pun:

1. `git pull` di `main`, lalu `pnpm install` (memasang hook commit).
2. Baca `AGENTS.md` di root repo. `CLAUDE.md` sudah memuatnya, tapi agent lain tetap harus membacanya.
3. Baca skill **`x407-domain`** di `.claude/skills/x407-domain/SKILL.md`: aturan kredit, key ENS, skema HCS, daftar API, dan kontrak data.
4. Baca skill untuk area yang dikerjakan (daftar lengkap ada di tabel Skills di `AGENTS.md`):
   - Hedera: `hedera-sdk-js`, `hedera-consensus-service`, `hedera-mirror-node`, `hedera-x402-payments`, `hedera-tokens-scheduled`, `hedera-agent-identity`, `hedera-agent-kit`
   - ENS: `ens-subname-lifecycle`, `ens-viem-reads`, `ens-agent-discovery`, `ens-agent-records`, `ensv2`, `ens-cli`, `ens-building-with-ai`
5. **Kalau area yang kamu kerjakan belum punya skill**, buat dulu sebelum menulis kode:
   - riset hanya dari dokumentasi atau repo resmi;
   - tulis `.claude/skills/<nama>/SKILL.md` dengan frontmatter `name` dan `description` (kapan skill dipakai), isi ringkas, dan bagian `## Sources` berisi semua URL yang dipakai;
   - tandai detail yang belum terverifikasi dengan "(verify)";
   - tambahkan barisnya ke tabel Skills di `AGENTS.md` dalam PR yang sama.
6. Kalau skill menandai sesuatu "(verify)", cek sumbernya dulu sebelum mengandalkannya.
7. Ikuti `PRD.md` untuk perilaku, dan dokumen ini untuk urutan kerja. Kalau skill bertentangan dengan PRD, PRD yang menang; perbaiki skill-nya di PR yang sama.

---

## 1. Kondisi sekarang

Frontend sudah jadi dan berjalan dengan **data mock**. Semua halaman, alur, dan logika keputusan sudah ada. Yang belum: koneksi ke Hedera testnet, ENS Sepolia, dan backend x407.

Semua halaman console ada di route group `src/app/(console)/` dengan layout sidebar bersama. Landing page di `src/app/page.tsx` tanpa sidebar.

| Route | Isi | Data sekarang |
|---|---|---|
| `/` | Landing page ASCII: maskot animasi, pemilih agent, simulasi alur kredit | `lib/mock.ts` (daftar agent) |
| `/dashboard` | Dashboard monitoring agent | `lib/mock.ts` |
| `/network`, `/agent/[label]` | Canvas subtree ENS + inspector (Details / For agents), simulasi 402, dialog detail transaksi | `lib/mock.ts` |
| `/market` | Listing `x407.offer` / `x407.want`, dialog detail listing, proposal barter | `lib/mock.ts` |
| `/ledger` | KPI, barcode per stream, tabel transaksi HCS + dialog detail | `lib/mock.ts` |
| `/operator` | Kanban proposal limit LLM, penagihan epoch, gauge adaptive pricing | `lib/mock.ts` |
| `/join` | Onboarding 4 langkah | statis |
| `/api/agents`, `/api/agents/[label]` | JSON untuk agent lain | `lib/mock.ts` |
| `/llms.txt` | Ringkasan API untuk agent | statis (`public/llms.txt`) |

Logika yang **sudah siap dipakai ulang di backend** (`lib/credit.ts`, diuji `pnpm --filter @x407/web test`):

| Fungsi | Kebutuhan PRD |
|---|---|
| `decide(borrower, provider, amount)` | F2.3 batas/status/pokok maks, F2.4 anti-wash |
| `review(currentLimit, proposedLimit)` | F7.2 guardrail, F7.3 ambang persetujuan |
| `margin(entries, hcsFees)` | F9.3 kartu margin |
| `matches(agents)` | F12.3 pencocokan offer/want |
| `barter(a, b, fee)` | F13.3 leg aset + fee, F13.5 gap ditutup kredit, F13.7 anti-wash |

Tipe data di `lib/mock.ts` (`Agent`, `Listing`, `LedgerEntry`, `Decision`) adalah **kontrak** antara UI dan sumber data. Pertahankan bentuknya supaya komponen tidak perlu diubah.

---

## 2. Prinsip integrasi

1. **Satu lapisan data.** Buat `src/lib/data/` yang mengembalikan tipe yang sama dengan mock. Komponen tidak boleh tahu datanya dari mana.
2. **Server membaca, client menampilkan.** Saat ini 18 file mengimpor `@/lib/mock` langsung, termasuk komponen client (cek dengan `grep -rln "@/lib/mock" apps/web/src`). Ubah jadi: page/layout (server component) memanggil `getSnapshot()` lalu meneruskan data ke komponen client lewat props. Aksi (bayar, setujui, tutup epoch) dari client memanggil route handler.
3. **ENS dibaca saat request, tanpa hardcode** (syarat prize ENS, PRD N5). Halaman yang membaca ENS dibungkus `<Suspense>`. Kalau perlu cache, pakai masa cache pendek (detik), bukan build time.
4. **Hedera dan ENS adalah sumber kebenaran.** Database backend hanya cache dan antrean (PRD 8.3).
5. **Kunci privat hanya di env server**, tidak pernah di repo, log, atau bundle client (PRD N1).
6. **Mock tetap ada sebagai fallback.** `X407_DATA=mock` untuk demo offline, `X407_DATA=live` untuk testnet.

---

## 3. Arsitektur target

```
Browser (Next.js client components)
   │  props dari server, aksi via fetch
   ▼
Next.js server (apps/web)
   ├─ app/**/page.tsx ............ getSnapshot() → props
   ├─ app/api/credit/* ........... register, pay, bill, epoch, decision
   ├─ app/api/market/*, barter/* . listing, matches, propose, status
   ├─ app/api/agents/* ........... JSON publik (sudah ada, ganti sumber)
   └─ lib/data/
        ├─ ens.ts ......... baca/tulis record Sepolia (viem)
        ├─ hedera.ts ...... akun x407, transfer, scheduled tx (@hashgraph/sdk)
        ├─ hcs.ts ......... publish pesan + baca topik via mirror node
        ├─ x402.ts ........ bayar tagihan 402 via facilitator Blocky402
        ├─ llm.ts ......... usulan limit JSON {limit, score, reason}
        └─ index.ts ....... getSnapshot(): gabungkan semuanya ke tipe mock
```

Kalau backend dipisah dari `apps/web`, taruh di `packages/core` (nama `@x407/core`) dan konsumsi lewat `workspace:*` sesuai `AGENTS.md`. Logika di `lib/credit.ts` dipindah ke paket itu.

---

## 4. Workstream

Kolom **PIC** diisi tim. Prioritas mengikuti PRD (P0 wajib submit).

### A. ENS Sepolia (PIC: ___)

Skill: `x407-domain`, `ens-agent-records`, `ensv2`, `ens-cli`, `ens-subname-lifecycle`, `ens-viem-reads`, `ens-agent-discovery`, `ens-building-with-ai`. Penting: subtree `credit.x407.eth` wajib punya resolver sendiri, karena izin per key EAC berlaku untuk semua nama di resolver itu.

| # | Tugas | PRD | Prioritas |
|---|---|---|---|
| A1 | Daftarkan `credit.x407.eth` dan `agent.credit.x407.eth`, resolver sendiri untuk subtree | F5.1 | P0 |
| A2 | Record x407: `agent-context`, `agent-endpoint[web]`, `hedera.account` | F5.2 | P0 |
| A3 | `ens.ts`: `getCredit(name)` membaca `credit.limit`, `credit.score`, `credit.status`, `hedera.account`, `x407.offer`, `x407.want` | F6.2, F11.1 | P0 |
| A4 | Buat subname + record awal saat register | F1.2, F1.3 | P0 |
| A5 | EAC: x407 hanya boleh menulis 3 key kredit; demokan gagal menulis key lain | F5.3 | P1 |
| A6 | Pencabutan subname saat gagal bayar | F4.2 | P1 |
| A7 | ERC-8004 di Hedera testnet + record ENSIP-25 (chainId 296 terkonfirmasi; skill `hedera-agent-identity`) | F5.5, F5.6 | P1 |
| A8 | ENSIP-28, ENSIP-31, HCS-14 | F5.7–F5.9 | P2 |

Catatan: ENS tidak bisa mendaftar semua subname secara onchain dengan murah. Daftar label diambil dari pesan HCS `register`, lalu record tiap label dibaca dari ENS.

### B. Hedera + x402 (PIC: ___)

Skill: `x407-domain`, `hedera-sdk-js`, `hedera-consensus-service`, `hedera-mirror-node`, `hedera-tokens-scheduled`, `hedera-x402-payments` (facilitator Blocky402 testnet `https://api.testnet.blocky402.com`), `hedera-agent-kit`, `hedera-agent-identity`.

| # | Tugas | PRD | Prioritas |
|---|---|---|---|
| B1 | Akun x407 di testnet (pakai kunci ECDSA supaya ENSIP-28 bisa, Q12) | — | P0 |
| B2 | Uji pembayaran atas nama di Blocky402 (Q3). Gagal → jalur reseller | F2.5 / F2.6 | P0 |
| B3 | `x402.ts`: bayar `payTo` penyedia, simpan invoice ID (anti replay) | F2.5, N3 | P0 |
| B4 | `hcs.ts`: buat topik, publish pesan sesuai skema PRD 8.2 dengan field `stream` | F2.7, F9.1 | P0 |
| B5 | Baca topik dan transaksi dari mirror node untuk halaman Ledger | F9.3, F11.2 | P0 |
| B6 | Verifikasi pelunasan di mirror node sebelum ditandai lunas | F3.3 | P0 |
| B7 | Biaya input: x407 membeli skor/inference dari tim B via x402 | F8.1 | P0 |
| B8 | Scheduled transaction barter (`ScheduleCreate` + `ScheduleSign`) | F13.4 | P2 |

### C. Endpoint backend (PIC: ___)

Semua sebagai route handler Next di `app/api/`. Path PRD diberi prefix `/api`.

| Endpoint | Fungsi | Komponen yang memakai | PRD |
|---|---|---|---|
| `POST /api/credit/register` | Daftar peminjam | halaman Join (form baru) | F1.1–F1.4 |
| `POST /api/credit/pay` | Bayar tagihan 402 atas nama peminjam | `borrow-sim.tsx` | F2.1–F2.8 |
| `GET /api/credit/bill/[label]` | Tagihan epoch, jawab 402 | `operator-panel.tsx` | F3.2 |
| `POST /api/epoch/close` | Tutup epoch | `operator-panel.tsx` | F3.1 |
| `POST /api/decision/[id]/approve` | Persetujuan operator | `operator-panel.tsx` | F7.3 |
| `GET /api/market/listings`, `/matches` | Listing dari ENS | `market-grid.tsx`, canvas layer Market | F12.2, F12.3 |
| `POST /api/barter/propose`, `GET /api/barter/[id]` | Proposal dan status barter | `market-grid.tsx` | F13.1, F13.4 |
| `GET /api/agents`, `/api/agents/[label]` | Sudah ada; ganti sumber ke ENS | inspector tab For agents | F6.2 |

Endpoint operator wajib diproteksi (token operator di header atau session). Jangan biarkan terbuka di live demo.

### D. Lapisan AI (PIC: ___)

| # | Tugas | PRD | Prioritas |
|---|---|---|---|
| D1 | `llm.ts`: baca riwayat dari HCS, keluarkan JSON `{limit, score, reason}`, validasi skema | F7.1 | P1 (P0 jika jalur Smartest DeFi) |
| D2 | Jalankan `review()` sebelum menulis ENS; catat pesan `decision` ke HCS | F7.2, F7.4 | P1 |
| D3 | Biaya LLM yang dibayar builder **tidak** dicatat sebagai input agent | F8.3 | P0 |

### E. MCP server (PIC: ___)

| # | Tugas | PRD | Prioritas |
|---|---|---|---|
| E1 | Tool `check_credit`, `request_credit`, `find_offers` memakai `lib/data` | F11.6 | P1 |
| E2 | Pasang URL di `agent-endpoint[mcp]` hanya setelah E1 jalan | F5.2 | P1 |

### F. Frontend wiring (PIC: ___)

| # | Tugas |
|---|---|
| F1 | Buat `lib/data/index.ts` dengan `getSnapshot()` yang mengembalikan `{ agents, ledger, decisions, epoch, balance }` |
| F2 | Page dan layout memanggil `getSnapshot()`; komponen client menerima data lewat props, hapus impor `@/lib/mock` dari komponen |
| F3 | `borrow-sim.tsx` memanggil `POST /api/credit/pay` dan menampilkan tx ID asli dari HashScan |
| F4 | `operator-panel.tsx` memanggil endpoint epoch, bill, decision |
| F5 | `market-grid.tsx` memanggil endpoint barter; tombol Sign membuka instruksi `ScheduleSign` untuk tiap pihak |
| F6 | Hapus banner/label `mock` saat `X407_DATA=live`; tampilkan status koneksi (testnet, ENS) yang sebenarnya |
| F7 | Update `public/llms.txt` dengan URL produksi |
| F8 | Form register di halaman Join |
| F9 | `entry-dialog.tsx`: ganti pembentukan pesan HCS contoh dengan pesan asli dari mirror node; link HashScan dan topik HCS memakai ID asli |
| F10 | `landing-hero.tsx` dan `how-it-works.tsx`: daftar agent dan angka di landing diambil dari `getSnapshot()` (atau tetap mock khusus landing, tapi beri label "demo") |
| F11 | Pencarian ENS di sidebar dan Dashboard (`resolve-box.tsx`) memanggil resolver ENS asli, bukan `findAgent()` |
| F12 | Semua angka HBAR tetap ditampilkan lewat komponen `Hbar` / fungsi `hbar()` di `components/ui.tsx`; jangan menulis simbol mata uang manual |

---

## 5. Peta data: mock → sumber nyata

| Field di UI | Sekarang (`mock.ts`) | Sumber nyata |
|---|---|---|
| `agent.limit`, `score`, `status` | konstanta | ENS text record `credit.*` |
| `agent.hederaAccount` | konstanta | ENS `hedera.account` |
| `agent.offer`, `want` | konstanta | ENS `x407.offer`, `x407.want` |
| `agent.used` (utang berjalan) | konstanta | jumlah `loan` epoch berjalan − `repay` dari HCS |
| `ledger[]` | array | pesan HCS via mirror node |
| `txId` | string contoh | ID transaksi asli dari SDK / mirror node |
| `decisions[]` | array | output `llm.ts` yang belum diputuskan |
| `x407Balance` | 54.2 | saldo akun x407 dari mirror node |
| `hcsFees` | 0.05 | jumlah biaya transaksi akun x407 dari mirror node |
| `epoch` | konstanta | state backend (cache), dicatat ke HCS |
| `ERC8004.agentId` | 412 | hasil `register()` di IdentityRegistry |
| `avgScoreHistory` | array | rata-rata skor per epoch dari pesan `score` di HCS |

---

## 6. Environment variable

Template ada di `apps/web/.env.example`. Salin ke `apps/web/.env.local` (tidak di-commit) dan isi nilainya. Isi yang sama di Vercel (Project Settings → Environment Variables).

```
X407_DATA=mock
HEDERA_NETWORK=testnet
HEDERA_ACCOUNT_ID=
HEDERA_PRIVATE_KEY=
HEDERA_KEY_TYPE=ECDSA
HCS_TOPIC_ID=
MIRROR_NODE_URL=https://testnet.mirrornode.hedera.com
HEDERA_RPC_URL=https://testnet.hashio.io/api
X402_FACILITATOR_URL=https://api.testnet.blocky402.com
SEPOLIA_RPC_URL=
X407_CREDIT_PARENT=credit.x407.eth
X407_OWNER_PK=
X407_AGENT_PK=
X407_CREDIT_FROM_BLOCK=
OPERATOR_TOKEN=
LLM_API_KEY=
```

Tambah dependensi ke workspace web: `pnpm --filter @x407/web add @hiero-ledger/sdk viem`. `@hiero-ledger/sdk` adalah penerus `@hashgraph/sdk` (nama kelas sama). Saldo akun dibaca dari mirror node karena `AccountBalanceQuery` sudah tidak berlaku (lihat skill `hedera-sdk-js`). Paket klien x402 untuk Hedera dicek dulu di dokumentasi Blocky402.

---

## 7. Jadwal (WIB)

| Waktu | Target | Keluar jika |
|---|---|---|
| Sabtu 5 Des, sore | A1–A3, B1–B2, F1 | Nama resolve di Sepolia; satu tx x402 dari akun x407 di HashScan |
| **Sabtu 5 Des 18:00** | **Gate PRD:** ada tim A (peminjam) dan tim B (penyedia) setuju tertulis? | Tidak → jalur Smartest DeFi + ENS; D1 jadi P0 |
| Sabtu 5 Des, malam | B3–B6, C (register, pay, bill, epoch), F2–F4 | Satu pinjaman uji ke agent TEST tampil di Ledger dari HCS |
| Minggu 6 Des, pagi | A4–A5, B7, D1–D2, E1 | Pelunasan dari tim A terverifikasi; margin dari data nyata |
| Minggu 6 Des, siang | P1 sisa: A6, A7, C market, F5 | Hanya jika semua P0 selesai |
| Minggu 6 Des, sore | Freeze fitur. README, video ≤5 menit, deploy production | Live demo dibuka dari jaringan lain tanpa error |
| **Minggu 6 Des, sebelum 23:00** | Submit di ETHGlobal (beri jarak 1 jam dari deadline) | — |

Urutan potong jika waktu habis mengikuti PRD bagian 12: barter (F13/F14) → HCS-14/ENSIP-28/ENSIP-31 → MCP → marketplace → skor berbayar.

---

## 8. Definition of done (siap submit)

- [ ] Nama `credit.x407.eth`, `agent.credit.x407.eth`, dan ≥2 subname resolve di Sepolia
- [ ] Halaman membaca `credit.limit` langsung dari ENS (ubah record → UI dan keputusan berubah)
- [ ] ≥1 pinjaman ke agent tim lain dibayarkan ke penyedia pihak ketiga, tx di HashScan
- [ ] ≥1 pelunasan pokok + fee dari wallet tim lain, terverifikasi di mirror node
- [ ] ≥1 pembayaran input dari akun x407
- [ ] Ledger HCS dua stream; tiap baris di halaman Ledger bisa diklik ke HashScan
- [ ] Margin ≥ 0 dihitung dari data nyata
- [ ] Penolakan karena batas ENS dan gagal bayar agent TEST bisa didemokan
- [ ] Live demo URL online sampai 8 Des
- [ ] README: masalah, arsitektur, setup, model ekonomi, anti-wash, ledger, atribusi AI
- [ ] Video ≤5 menit, ≥720p
- [ ] Bukti persetujuan tertulis tim A dan tim B

---

## 9. Pertanyaan terbuka yang memblokir

| # | Pertanyaan | Memblokir |
|---|---|---|
| Q3 | Apakah Blocky402 menerima payload yang ditandatangani x407 tapi dikirim peminjam? | B2, C `pay` |
| Q4 | Siapa tim A dan tim B? | Gate 18:00 |
| Q10 | Boleh submit ke Most Profitable dan Smartest DeFi sekaligus? | Prioritas D1 |
| Q11 | ~~Chain ID EVM Hedera testnet = 296?~~ Terjawab: 296, RPC `https://testnet.hashio.io/api` | — |
| Q12 | Akun x407 pakai kunci ECDSA? | A8 (ENSIP-28) |

---

## 10. Aturan kerja

- Sebelum menulis kode Hedera atau ENS, buka skill yang sesuai di `.claude/skills/` (daftar lengkap di `AGENTS.md`).

- Branch per workstream: `feat/ens-*`, `feat/hedera-*`, `feat/api-*`, `feat/wiring-*`. PR ke `main`, merge setelah CI hijau.
- Conventional Commits, commit kecil. Hook dan CI menolak pesan yang menyebut alat AI.
- `pnpm lint`, `pnpm build`, dan `pnpm --filter @x407/web test` sebelum push.
- Jangan ubah bentuk tipe di `lib/mock.ts` tanpa memberi tahu tim frontend.
- Setiap angka yang tampil di UI harus bisa ditelusuri ke tx HashScan atau pesan HCS (PRD N4).
