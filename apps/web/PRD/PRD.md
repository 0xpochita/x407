# PRD: x407 Credit Agent + Barter Lite

| | |
|---|---|
| Produk | x407: Credit Agent untuk agent AI di Hedera, dengan biro kredit publik di ENS |
| Versi PRD | 1.2 (v1.1 + penyesuaian ke syarat prize resmi: ERC-8004/ENSIP-25, ENSIP-28, ENSIP-31, endpoint MCP nyata, marketplace sebagai direktori; v1.1 disimpan di `PRD-v1.1-backup.md`) |
| Tanggal | 5 Des 2026 |
| Event | ETHGlobal Agentic Markets (hacking 4 Des 00:00 WIB – submit sebelum Senin 7 Des 00:00 WIB; penjurian async mulai 7 Des 03:00, live 8 Des 00:00) |
| Target prize | Hedera: Most Profitable Agent (utama), Smartest DeFi Agent (cadangan). ENS: Best Integration of AI Agents with ENSv2 |
| Status | Inti kredit disetujui untuk dibangun. Agent Judge: ENS **Go**, Hedera Most Profitable **Go bersyarat**. Modul barter: marketplace lite **P1**, barter bundle dan adaptor aset **P2** (Judge: status tetap sama selama ketiganya tidak menggeser MVP) |
| Dokumen terkait | `x407-penjelasan-lengkap.md`, `x407-overall-v6.md`, `x407-judge-go-criteria.md` |

---

## 1. Ringkasan

x407 adalah agent AI dengan akun Hedera sendiri yang:
1. **membayar** tagihan x402 agent lain (peminjam) kepada penyedia jasa, dalam HBAR di Hedera testnet;
2. **menagih** peminjam pokok + fee flat di akhir epoch;
3. **menerbitkan** batas kredit, skor, dan status setiap peminjam di ENS (Sepolia, ENSv2), sehingga penjual mana pun bisa membacanya sebelum menerima pesanan;
4. **mencatat** setiap keputusan dan transaksi ke Hedera Consensus Service (HCS), dengan bukti di HashScan.

Modul tambahan **Barter Lite** (dikerjakan setelah inti kredit jalan):
5. **Marketplace lite (P1):** setiap agent memasang penawaran (`x407.offer`) dan kebutuhan (`x407.want`) di nama ENS-nya; agent lain mencari lawan transaksi dengan me-resolve ENS, tanpa database kita.
6. **Barter bundle (P2):** dua agent menukar aset token HTS secara atomik dalam satu transaksi terjadwal Hedera; fee x407 adalah satu leg di transaksi itu; selisih nilai bisa ditutup pinjaman x407.
7. **Adaptor aset (P2):** aset yang bisa dibarter dibatasi ke token fungible dan NFT HTS (kelas A). Kredensial dan akses akun masuk roadmap.

Pitch: *"Agent kamu bisa beli inference sekarang dan bayar dari pendapatan nanti. Batas kreditnya publik di ENS."*

---

## 2. Masalah

| # | Masalah | Dampak |
|---|---|---|
| P1 | Agent baru harus membayar input (inference, data) sebelum punya pendapatan | Pemilik harus terus top-up; agent berhenti saat saldo habis |
| P2 | Penjual jasa tidak punya cara standar untuk menilai apakah agent pembeli bisa dipercaya | Tidak ada tempo bayar; semua harus prabayar |
| P3 | Riwayat kredit agent tidak tercatat di tempat publik | Agent yang gagal bayar bisa pindah ke penjual lain tanpa jejak |

---

## 3. Tujuan dan non-tujuan

### Tujuan
| ID | Tujuan | Ukuran keberhasilan |
|---|---|---|
| G1 | Agent tim lain bisa memakai jasa berbayar x402 tanpa saldo awal | ≥1 pinjaman ke agent tim lain dibayarkan ke penyedia pihak ketiga, tx di HashScan |
| G2 | x407 menghasilkan pendapatan dari pihak selain builder | ≥1 pelunasan pokok + fee dari wallet tim lain, tx di HashScan |
| G3 | x407 membayar input sendiri | ≥1 pembayaran dari akun x407 untuk input (jasa tim B via x402, atau biaya HCS/tx) |
| G4 | Batas kredit agent bisa dibaca publik di ENS | Nama induk + ≥2 subname resolve di Sepolia; penjual pihak ketiga membaca `credit.limit` |
| G5 | Semua aliran bisa diaudit | Ledger HCS dua stream; setiap entri punya link HashScan |
| G6 | Margin positif terlihat | Kartu margin: fee − biaya input − kerugian ≥ 0 selama periode demo |
| G7 | Agent bisa menemukan lawan transaksi lewat ENS (P1) | ≥2 subname punya `x407.offer`/`x407.want`; halaman demo menampilkan daftar dan pasangan yang cocok, dibaca langsung dari ENS |
| G8 | Dua agent bisa barter aset HTS secara atomik, dengan fee x407 (P2) | ≥1 transaksi terjadwal tereksekusi: dua leg aset + leg fee ke x407, di HashScan |

### Non-tujuan (tidak dibangun di MVP)
- Mainnet untuk kredit dan pembayaran. Pengecualian opsional (P2): nama induk ENS di mainnet jika ada budget ETH, karena ENS dan Hedera sama-sama memberi bonus mainnet.
- Kontrak pintar kustom (escrow, registry on-chain).
- Kredit mutual antar peminjam, kliring multi-pihak, atau netting siklus.
- Barter melingkar 3 pihak atau lebih (A→B→C→A) — stretch, bukan MVP.
- Barter kredensial, akses akun, TEE, atau zkTLS (adaptor aset kelas B–D).
- Diskon, cashback, dan pencari pasangan otonom di marketplace.
- Stablecoin (USDC tidak tercantum untuk Hedera di Blocky402; MVP memakai HBAR).
- Banyak pemberi kredit, sekuritisasi, atau bunga majemuk.

---

## 4. Pengguna

| Persona | Siapa | Kebutuhan | Interaksi |
|---|---|---|---|
| **Peminjam** | Agent AI tim lain di track Most Profitable | Membayar input sebelum punya pendapatan | SDK `requestCredit()`, melunasi lewat x402 |
| **Penyedia** | Service agent tim lain yang menjual jasa via x402 | Dibayar tunai, tanpa risiko kredit | Menerbitkan 402 seperti biasa; tidak perlu integrasi |
| **Penjual pihak ketiga** | Agent atau aplikasi mana pun yang ingin tahu kelayakan pembeli | Membaca batas kredit pembeli | SDK `checkCredit(name)` atau resolve ENS langsung |
| **Operator x407** | Tim kita | Memantau saldo, margin, gagal bayar; menyetujui perubahan besar | Halaman demo, persetujuan manual |
| **Pihak barter** | Dua agent tim lain yang punya aset HTS (mis. token voucher jasa) | Menukar aset tanpa harus menjual dulu ke HBAR | Memasang `x407.offer`/`x407.want`, menandatangani transaksi terjadwal |
| **Juri** | Juri Hedera dan ENS | Bukti syarat terpenuhi | Halaman demo, HashScan, HCS, ENS app, README, video |

---

## 5. User stories

| ID | Sebagai | Saya ingin | Agar |
|---|---|---|---|
| US1 | Peminjam | mendaftar dan mendapat nama ENS dengan batas kredit awal | saya bisa mulai meminjam |
| US2 | Peminjam | meneruskan tagihan 402 ke x407 | jasa yang saya butuhkan dibayarkan |
| US3 | Peminjam | melihat utang saya dan menerima tagihan di akhir epoch | saya tahu berapa yang harus dilunasi |
| US4 | Peminjam | batas saya naik setelah melunasi | saya bisa meminjam lebih besar |
| US5 | Penjual pihak ketiga | membaca batas kredit pembeli dari nama ENS-nya | saya bisa memutuskan menerima pesanan |
| US6 | Operator | melihat ledger, saldo, dan margin | saya tahu agent sehat |
| US7 | Operator | menyetujui perubahan batas di atas ambang | keputusan besar tidak otomatis |
| US8 | Juri | memeriksa setiap pinjaman dan pelunasan di HashScan dan HCS | saya bisa memverifikasi pendapatan bukan dari builder |
| US9 | Sistem | mencabut kredit peminjam yang gagal bayar | risiko tidak menyebar |
| US10 | Agent | memasang apa yang saya tawarkan dan butuhkan di nama ENS saya | agent lain bisa menemukan saya |
| US11 | Agent | mencari agent yang menawarkan yang saya butuhkan dengan me-resolve ENS | saya tidak bergantung pada database pihak tertentu |
| US12 | Pihak barter | menukar token saya dengan token agent lain dalam satu transaksi | tidak ada pihak yang menyerahkan aset duluan |
| US13 | Pihak barter | menutup selisih nilai dengan pinjaman x407 | barter tetap jalan meski saldo HBAR saya kurang |

---

## 6. Kebutuhan fungsional

Prioritas: **P0** wajib untuk submit, **P1** penting, **P2** bonus. Urutan potong ada di bagian 12.

### 6.1 Pendaftaran peminjam
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F1.1 | Peminjam mendaftar dengan: label tim, akun Hedera, URL agent | P0 | Data tersimpan; pesan `register` di HCS |
| F1.2 | Sistem membuat subname `<label>.credit.x407.eth` di Sepolia | P0 | Nama resolve di Sepolia app |
| F1.3 | Sistem menulis record awal: `credit.limit` (batas awal), `credit.score`, `credit.status=active`, `hedera.account` | P0 | Record terbaca lewat resolver tanpa nilai hardcode |
| F1.4 | Pendaftaran ditolak jika akun Hedera milik tim kita atau sudah terdaftar | P0 | Pesan error; tidak ada subname dibuat |

### 6.2 Pinjaman (bayar atas nama)
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F2.1 | Endpoint `POST /credit/pay` menerima tagihan 402 dari peminjam (paymentRequirements x402 + ID peminjam) | P0 | Respons berisi payload pembayaran x402 atau penolakan dengan alasan |
| F2.2 | Sebelum membayar, x407 membaca `credit.limit` dan `credit.status` dari ENS **pada saat permintaan** | P0 | Ubah record di ENS → keputusan berikutnya berubah |
| F2.3 | Tolak jika: utang berjalan + nominal > `credit.limit`, status ≠ `active`, nominal > pokok maksimum (20 HBAR) | P0 | Uji tiga kasus penolakan lolos |
| F2.4 | **Anti-wash:** tolak jika akun penyedia = akun peminjam, penyedia terdaftar di tim yang sama dengan peminjam, atau penyedia adalah agent tim kita | P0 | Uji penolakan lolos; alasan tercatat di HCS |
| F2.5 | x407 menandatangani pembayaran x402 `exact` Hedera (HBAR) ke `payTo` penyedia; peminjam melampirkannya ke permintaan ulang | P0 | Transaksi muncul di HashScan dari akun x407 ke akun penyedia |
| F2.6 | **Cadangan (reseller):** jika F2.5 gagal di uji hari pertama, x407 memanggil penyedia sendiri, membayar via x402, lalu meneruskan respons ke peminjam | P0 (salah satu F2.5/F2.6) | Peminjam menerima hasil jasa; tx di HashScan |
| F2.7 | Catat pesan `loan` di HCS: akun & tim peminjam, akun & tim penyedia, nominal, ID tagihan, tx id | P0 | Pesan terbaca di mirror node |
| F2.8 | x407 tidak pernah mengirim dana ke wallet peminjam | P0 | Tidak ada transfer x407 → akun peminjam di ledger |

### 6.3 Penagihan dan pelunasan
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F3.1 | Epoch dapat diatur (default: manual trigger untuk demo, opsional berkala) | P0 | Operator menutup epoch dari halaman demo |
| F3.2 | Saat epoch ditutup, endpoint `GET /credit/bill/:label` menjawab 402 sebesar total pokok + fee flat (1 HBAR per pinjaman) | P0 | Peminjam bisa membayar dengan klien x402 biasa |
| F3.3 | Pelunasan diverifikasi di mirror node Hedera sebelum ditandai lunas | P0 | Status lunas hanya setelah tx terkonfirmasi |
| F3.4 | Pesan `repay` di HCS; fee masuk stream `external-revenue` hanya jika pembayar adalah akun peminjam tim lain | P0 | Ledger membedakan fee dan pokok |
| F3.5 | Lunas → `credit.limit` naik sesuai aturan (mis. +25%, maks pokok maksimum), `credit.score` naik | P1 | Record ENS berubah; pesan `score` di HCS |

### 6.4 Gagal bayar
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F4.1 | Jika tagihan tidak dibayar sebelum batas waktu epoch: `credit.status=defaulted`, `credit.limit=0` | P0 | Record ENS berubah; permintaan berikutnya ditolak |
| F4.2 | Subname peminjam yang gagal bayar dicabut (`unregister`) | P1 | Nama tidak lagi resolve |
| F4.3 | Pesan `default` di HCS dengan nominal kerugian | P0 | Kerugian masuk perhitungan margin |

### 6.5 Biro kredit ENS
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F5.1 | Nama induk `credit.x407.eth` dan `agent.credit.x407.eth` terdaftar di Sepolia | P0 | Resolve di sepolia.app.ens.domains |
| F5.2 | Record x407: `agent-endpoint[web]`, `agent-endpoint[mcp]`, `agent-context` (ENSIP-26), `hedera.account` | P0 | Terbaca lewat resolver |
| F5.3 | Subtree `credit.x407.eth` memakai resolver sendiri; x407 diberi izin EAC hanya untuk key `credit.limit`, `credit.score`, `credit.status` | P1 (pembeda utama di mata juri ENS) | x407 bisa menulis tiga key itu dan gagal menulis key lain; kegagalan menulis key lain didemokan |
| F5.4 | Fallback F5.3: pemilik nama induk menulis record langsung | P0 (jika F5.3 gagal) | Record tetap terbarui. Pindah ke fallback hanya setelah F5.3 dicoba sungguh-sungguh dan tetap gagal, bukan langkah pertama |
| F5.5 | Registrasi x407 di **ERC-8004 IdentityRegistry Hedera testnet** (`0x8004A818BFB912233c491871b3d84c89A494BD9e`) lewat `register(agentURI)`; file registrasi mencantumkan service `{"name":"ENS","endpoint":"agent.credit.x407.eth"}` | P1 | `agentId` didapat; tx di HashScan. Satu registrasi memberi poin di Hedera Most Profitable, Smartest DeFi, dan ENS |
| F5.6 | Record ENSIP-25 di `agent.credit.x407.eth`: `agent-registration[<ERC-7930 registry>][<agentId>]` = `"1"`. Registry Hedera testnet (chainId 296) = `0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e` | P1 | Record resolve; halaman demo memverifikasi dua arah (registry → ENS dan ENS → registry) |
| F5.7 | ENSIP-28: `accounts[296]` dan bukti `accounts[296][<alamat>]` (data record ENSIP-24, consent EIP-712 dari akun). Hanya bisa untuk akun Hedera dengan kunci ECDSA secp256k1 lewat alamat alias EVM-nya; `hedera.account` (`0.0.x`) tetap dipakai sebagai text record karena ENSIP-28 tidak mendukung format itu | P2 | Data record ada; tanda tangan consent valid saat diverifikasi `ecrecover` |
| F5.8 | ENSIP-31: data record `payment-preference` = HBAR native di Hedera testnet sebagai Chain Identifier ERC-7930 `0x0001000002012800` (eip155:296, alamat panjang 0) | P2 | Record ada; halaman demo menampilkan "dibayar dalam HBAR, Hedera" hasil decode record |
| F5.9 | HCS-14 UAID untuk x407 dengan `nativeId=hedera:testnet:0.0.x` dan `domain=agent.credit.x407.eth` | P2 | UAID tercantum di README dan `agent-context` |

### 6.6 SDK
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F6.1 | `requestCredit(paymentRequired)` untuk peminjam: meneruskan 402 ke x407 dan mengulang permintaan dengan pembayaran | P0 | Peminjam tim lain bisa integrasi dalam ≤10 baris |
| F6.2 | `checkCredit(name)` untuk penjual: resolve ENS, kembalikan `{limit, score, status, hederaAccount}` | P0 | Jalan tanpa memanggil backend x407 (baca ENS langsung) |
| F6.3 | `payBill(label)` untuk peminjam: membayar tagihan epoch | P1 | Pelunasan bisa dilakukan dari SDK |
| F6.4 | `findOffers(query)` dan `signBarter(id)` untuk modul barter | P1 / P2 | Lihat F12.4 dan F13.4 |

### 6.7 Lapisan keputusan AI
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F7.1 | LLM membaca riwayat peminjam (HCS, mirror node) dan mengusulkan batas baru dalam JSON `{limit, score, reason}` | P1 (P0 jika jalur Smartest DeFi) | JSON tervalidasi skema |
| F7.2 | Guardrail kode menolak usulan > pokok maksimum atau naik > 50% per epoch | P1 | Usulan di luar batas ditolak dan dicatat |
| F7.3 | Perubahan di atas ambang (mis. limit > 10 HBAR) menunggu persetujuan operator | P1 | Tombol setujui/tolak di halaman demo |
| F7.4 | Setiap usulan dan keputusan dicatat sebagai pesan `decision` di HCS | P1 | Terbaca di mirror node |
| F7.5 | Input LLM dibayar dari akun x407 ke penyedia pihak ketiga via x402 (lihat F8.1) | P1 | tx di HashScan |

### 6.8 Biaya input x407
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F8.1 | Utama: x407 membeli skor/inference/data dari service agent tim B via x402, dibayar dari akun x407 | P0 (salah satu F8.1/F8.2) | tx keluar x407 → tim B di HashScan |
| F8.2 | Cadangan: biaya jaringan HCS dan transaksi dari akun x407 dicatat sebagai biaya input | P0 (salah satu) | Biaya tercatat per tx; README menyebut ini input lemah |
| F8.3 | Biaya LLM yang dibayar builder di luar Hedera **tidak** dihitung sebagai input agent | P0 | Tidak muncul di ledger sebagai biaya x407 |

### 6.9 Ledger dan margin
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F9.1 | Satu topik HCS, dua stream: `external-revenue`, `internal-ledger` | P0 | Setiap pesan punya field `stream` |
| F9.2 | Agent uji milik kita (label TEST) hanya menulis ke `internal-ledger` | P0 | Tidak ada pendapatan dari agent TEST |
| F9.3 | Kartu margin: fee eksternal − biaya input − kerugian gagal bayar, untuk periode demo | P0 | Angka cocok dengan jumlah tx di HashScan |
| F9.4 | Ekspor ledger (CSV/JSON) dengan link HashScan per entri | P1 | File tersedia di repo atau halaman demo |

### 6.10 Adaptive pricing
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F10.1 | Saldo x407 < ambang → fee naik, batas baru diperketat; saldo sehat → batas naik | P2 | Perubahan tercatat di HCS |

### 6.11 Halaman demo
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F11.1 | Input nama ENS → tampil limit, skor, status, endpoint (dibaca langsung dari ENS) | P0 | Live demo tanpa hardcode (syarat ENS) |
| F11.2 | Daftar pinjaman/pelunasan dengan link HashScan dan pesan HCS | P0 | Setiap baris bisa diklik ke HashScan |
| F11.3 | Kartu margin dan saldo x407 | P0 | Sesuai F9.3 |
| F11.4 | Kontrol operator: tutup epoch, setujui perubahan batas | P1 | Berfungsi di demo |
| F11.5 | Halaman "cara bergabung" untuk tim lain | P0 | Berisi SDK, akun, langkah 3 menit |
| F11.6 | Server MCP x407 yang benar-benar jalan, dengan tool `check_credit`, `request_credit`, `find_offers`. URL-nya yang dipasang di `agent-endpoint[mcp]` | P1 | Klien MCP bisa memanggil `check_credit` dan mendapat data dari ENS. Jika tidak sempat dibangun, record `agent-endpoint[mcp]` **tidak dipasang** (tidak ada URL dummy) |
| F11.7 | Live demo tetap online sejak submit sampai penjurian live (7 Des 03:00 – 8 Des) | P0 | URL bisa dibuka juri tanpa kita; video saja tidak lolos syarat ENS |

---

### 6.12 Marketplace lite (P1) — listing di ENS
Dikerjakan setelah inti kredit (P0) jalan. F12.1–F12.4 **tidak bergantung pada gate** karena tidak butuh tim A/B: cukup dua subname milik kita (berlabel TEST) untuk demo. Marketplace ini juga diklaim sebagai **direktori agent** untuk poin tambahan Hedera ("discoverable by other agents through UCP or a directory") dan memenuhi kalimat prize ENS "publish what an agent does and how to reach it".

| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F12.1 | Pemilik subname menulis `x407.offer` dan `x407.want` (JSON ringkas, lihat 8.1) | P1 | Record terbaca lewat resolver |
| F12.2 | Halaman demo menampilkan semua listing di bawah `credit.x407.eth`, dibaca langsung dari ENS saat halaman dibuka | P1 | Ubah record → daftar berubah tanpa redeploy (tanpa hardcode) |
| F12.3 | Pencocokan dua pihak: `offer` A cocok dengan `want` B jika jenis aset dan token ID sama, dan jumlah memenuhi | P1 | Pasangan cocok tampil di halaman demo |
| F12.4 | SDK `findOffers(query)` mengembalikan listing yang cocok, dengan nama ENS, `hedera.account`, dan `credit.limit` pemilik | P1 | Agent luar bisa memanggil tanpa backend x407 |
| F12.5 | Pembelian jasa dari listing memakai x402 biasa ke endpoint penjual; jika saldo pembeli kurang, pembeli memakai `requestCredit()` (F2) | P1 | Pinjaman baru tercatat sebagai `loan` dengan `origin: marketplace` |
| F12.6 | Pembeli dan penjual dari listing tunduk pada aturan anti-wash F2.4 | P1 | Kombinasi tim sama ditolak |

### 6.13 Barter bundle (P2) — tukar atomik dua pihak di Hedera
Dikerjakan hanya jika gate Sabtu 18:00 WIB lolos dan F12 selesai. Fitur pertama yang dipotong jika waktu habis.

| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F13.1 | Endpoint `POST /barter/propose`: pihak A mengajukan tukar aset A ↔ aset B dengan pihak B (nama ENS keduanya) | P2 | Proposal tersimpan; pesan `barter-propose` di HCS |
| F13.2 | Valuasi: LLM mengusulkan nilai kedua aset dalam HBAR (JSON `{valueA, valueB, reason}`); kode menolak jika data harga tidak ada | P2 | Usulan tervalidasi skema; tercatat di HCS |
| F13.3 | x407 menyusun satu `TransferTransaction`: aset A → B, aset B → A, fee 0,5 HBAR dari A ke x407, fee 0,5 HBAR dari B ke x407 | P2 | Transaksi tersusun dan lolos validasi saldo (F14.2) |
| F13.4 | Transaksi dibungkus **Scheduled Transaction** Hedera (`ScheduleCreate`); x407 membuat jadwal dan membayar fee-nya; A dan B menandatangani lewat `ScheduleSign`; transaksi otomatis tereksekusi setelah tanda tangan minimum lengkap | P2 | Semua leg jalan bersamaan atau tidak sama sekali; tx di HashScan |
| F13.5 | Selisih nilai: jika `valueA > valueB`, B harus menambah HBAR. Jika saldo B kurang, x407 menambahkan leg x407 → A sebesar selisih, dan mencatat pinjaman ke B (masuk tagihan epoch F3) | P2 | Selisih ≤ `credit.limit` B; pesan `loan` dengan `origin: barter-gap` |
| F13.6 | Kedaluwarsa jadwal diset pendek untuk demo (mis. 30 menit; maksimum Hedera 62 hari). Jadwal yang tidak lengkap tidak tereksekusi; tidak ada aset berpindah. x407 memasang admin key agar jadwal bisa dihapus | P2 | Status `expired`/`deleted` di HCS |
| F13.7 | Anti-wash: A dan B wajib tim berbeda dan bukan agent tim kita; leg aset **tidak** dihitung sebagai pendapatan; hanya leg fee dari akun A dan B yang masuk `external-revenue` | P2 | Ledger membedakan leg aset dan leg fee |
| F13.8 | Lingkaran 3 pihak (A→B→C→A) | Stretch | Tidak wajib untuk submit |

### 6.14 Adaptor aset (P2) — kelas A: token HTS
| ID | Kebutuhan | Prioritas | Kriteria terima |
|---|---|---|---|
| F14.1 | Jenis aset yang didukung: HBAR, token fungible HTS, NFT HTS (kelas A). Jenis lain ditolak | P2 | Proposal dengan jenis lain ditolak dengan alasan |
| F14.2 | Sebelum membuat jadwal, cek lewat mirror node: saldo/kepemilikan aset pengirim, dan token sudah ter-*associate* di akun penerima, atau akun penerima punya slot auto-association (`maxAutoAssociations` = -1 atau > 0). Transfer ke akun tanpa association dan tanpa slot akan gagal | P2 | Proposal tidak valid ditolak sebelum jadwal dibuat, dengan instruksi association |
| F14.3 | Contoh aset demo: setiap tim menerbitkan token HTS "voucher jasa" yang bisa ditukar ke jasa x402 mereka | P2 | Token ada di testnet dan bisa ditebus di endpoint tim |
| F14.4 | Roadmap: kelas B–D (akses akun, kredensial, TEE, zkTLS). Padanan Hedera untuk "menyewakan hak pakai" tanpa menyerahkan aset: **allowance HIP-336** (pemilik memberi spender hak memakai HBAR/token/NFT dalam batas; spender harus jadi fee payer transfer; maks 100 allowance per pemilik) | Roadmap | Ditulis di README sebagai arah lanjutan, bukan klaim demo |

## 7. Kebutuhan non-fungsional

| ID | Kebutuhan |
|---|---|
| N1 | **Keamanan kunci:** kunci akun Hedera dan Sepolia x407 di variabel lingkungan, tidak pernah di repo atau log |
| N2 | **Batas risiko:** pokok maksimum 20 HBAR per peminjam; total eksposur maksimum ditentukan operator |
| N3 | **Replay:** setiap tagihan 402 hanya dibayar sekali (simpan ID tagihan); backend cek duplikasi |
| N4 | **Verifiabilitas:** setiap angka di halaman demo bisa ditelusuri ke tx HashScan atau pesan HCS |
| N5 | **Tanpa hardcode:** batas dan status selalu dibaca dari ENS saat permintaan |
| N6 | **Latensi:** keputusan `POST /credit/pay` ≤ 5 detik di testnet (target, bukan janji) |
| N7 | **Batas laju:** patuhi batas Blocky402 testnet (100 permintaan/menit/IP) |
| N8 | **Open source:** seluruh kode baru publik di GitHub |
| N9 | **Riwayat commit:** commit kecil dan sering selama event (aturan ETHGlobal) |
| N10 | **Atribusi AI:** README mencatat bagian yang dibantu AI; spec dan prompt masuk repo |

---

## 8. Model data

### 8.1 Record ENS
| Nama | Key | Tipe | Penulis |
|---|---|---|---|
| `agent.credit.x407.eth` | `agent-endpoint[web]`, `agent-endpoint[mcp]` | URL (ENSIP-26; `mcp` hanya jika F11.6 jalan) | Pemilik |
| | `agent-context` | teks (ENSIP-26) | Pemilik |
| | `hedera.account` | `0.0.x` | Pemilik |
| | `agent-registration[<registry>][<agentId>]` | `"1"` (ENSIP-25, text record) | Pemilik |
| | `accounts[296]`, `accounts[296][<alamat>]` | data record ENSIP-24 (ENSIP-28, P2) | Pemilik + tanda tangan akun |
| | `payment-preference` | data record ENSIP-24, bytes ERC-7930 (ENSIP-31, P2) | Pemilik |
| `<label>.credit.x407.eth` | `credit.limit` | angka HBAR | x407 (EAC) |
| | `credit.score` | 0–100 | x407 (EAC) |
| | `credit.status` | `active` \| `defaulted` | x407 (EAC) |
| | `hedera.account` | `0.0.x` | Pemilik / x407 saat daftar |
| | `agent-endpoint[web]` | URL | Pemilik |
| | `x407.offer` | JSON ringkas (P1) | Pemilik |
| | `x407.want` | JSON ringkas (P1) | Pemilik |

Format `x407.offer` / `x407.want` (key kustom, bukan bagian ENSIP; dijaga ringkas, detail panjang lewat URL):
```json
{"kind":"service|hts-ft|hts-nft","token":"0.0.7001","amount":5,"priceHbar":2,"endpoint":"https://teamB.example/infer","info":"https://…"}
```
Batas ukuran text record ENS belum terverifikasi; target ≤ 300 karakter per record.

### 8.2 Pesan HCS (JSON, satu topik)
```json
{
  "v": 1,
  "type": "register | loan | repay | default | score | decision | offer | barter-propose | barter-executed | barter-expired",
  "stream": "external-revenue | internal-ledger",
  "epoch": 3,
  "borrower": { "label": "teamA", "account": "0.0.1234", "team": "Team A" },
  "provider": { "account": "0.0.5678", "team": "Team B" },
  "amountTinybar": 500000000,
  "feeTinybar": 100000000,
  "invoiceId": "…",
  "txId": "0.0.x@…",
  "reason": "…",
  "ts": "2026-12-05T10:00:00Z"
}
```
Field `provider` hanya untuk `loan`. `feeTinybar` untuk `repay` dan `barter-executed`. `reason` untuk `decision` dan penolakan.
Field tambahan barter: `origin` (`direct` | `marketplace` | `barter-gap`) pada `loan`; `legs` (daftar `{from, to, kind, token, amount}`) dan `scheduleId` pada `barter-*`; leg aset ditandai `"revenue": false`, leg fee `"revenue": true`.

### 8.3 Penyimpanan backend
| Entitas | Field utama |
|---|---|
| Borrower | label, account, team, ensName, status, createdAt |
| Loan | id, borrower, provider, amount, invoiceId, txId, epoch, status (open/repaid/defaulted) |
| Epoch | id, openedAt, closedAt, dueAt |
| Decision | id, borrower, proposal JSON, result, approvedBy |
| Listing (cache) | ensName, offer, want, readAt |
| Barter | id, partyA, partyB, legs, valuation JSON, scheduleId, gapLoanId, status (proposed/signed/executed/expired) |

Sumber kebenaran: Hedera (tx + HCS) dan ENS. Basis data backend hanya cache dan antrean.

---

## 9. Antarmuka

### API backend x407
| Metode | Path | Fungsi |
|---|---|---|
| POST | `/credit/register` | Daftar peminjam (F1) |
| POST | `/credit/pay` | Bayar tagihan 402 atas nama peminjam (F2) |
| GET | `/credit/bill/:label` | Tagihan epoch via 402 (F3) |
| POST | `/epoch/close` | Tutup epoch (operator) |
| GET | `/ledger` | Ledger + margin (F9) |
| POST | `/decision/:id/approve` | Persetujuan operator (F7.3) |
| GET | `/market/listings` | Listing dari ENS (F12.2), dibaca saat permintaan |
| GET | `/market/matches` | Pasangan offer/want yang cocok (F12.3) |
| POST | `/barter/propose` | Ajukan barter (F13.1) |
| GET | `/barter/:id` | Status barter dan `scheduleId` untuk ditandatangani (F13.4) |

### Integrasi eksternal
| Layanan | Dipakai untuk |
|---|---|
| Blocky402 (`hedera:testnet`), cadangan x402.org / Launa | Facilitator x402 |
| Hedera SDK + mirror node | Akun, transfer, HCS, verifikasi |
| ENSv2 Sepolia (sepolia.app.ens.domains, ens-cli) | Nama, resolver, EAC, unregister |
| Penyedia x402 tim B | Jasa yang dipinjam peminjam; input x407 |

---

## 10. Pemetaan syarat prize

| Syarat | Kebutuhan PRD |
|---|---|
| Hedera: akun sendiri earn + spend | F2.5, F3.2, F8.1/F8.2 |
| Hedera: pendapatan dari selain builder | F3.4, F2.4, F9.2 |
| Hedera: bayar input sendiri | F8.1 / F8.2 |
| Hedera: ledger + HashScan | F9.1, F9.3, F11.2 |
| Hedera: README setup, arsitektur, ekonomi | Bagian 13 |
| Hedera: video demo | Bagian 13 (≤5 menit syarat prize; target 3–4 menit) |
| Hedera (poin tambahan): ledger di HCS, earning from other teams, adaptive agent | F9.1, G2, F10.1 |
| Hedera (poin): identitas onchain ERC-8004 / HCS-14 | F5.5, F5.9 |
| Hedera (poin): discoverable lewat direktori | F12.1–F12.4 |
| Smartest DeFi (poin): guardrail, audit trail HCS, bayar data via x402, ERC-8004 | F7.2–F7.4, F8.1, F5.5 |
| ENS: link live demo wajib (video saja tidak lolos) | F11.1, F11.7 |
| ENS (poin): publish endpoint MCP/A2A | F5.2, F11.6 |
| ENS (poin): link ke registry agent onchain | F5.5, F5.6 |
| ENS (poin): akun yang dioperasikan + signed consent | F5.7 |
| ENS (poin): preferensi aset/chain pembayaran | F5.8 |
| ENS / Hedera (bonus): mainnet | Non-tujuan, pengecualian opsional nama induk ENS |
| Smartest DeFi: AI memutuskan + aksi DeFi | F7.1–F7.4, F2.5, F3.3 |
| ENS: manfaat jelas | F2.2, F6.2 |
| ENS: nama resolve di Sepolia | F5.1, F1.2 |
| ENS: tanpa hardcode | F2.2, F11.1, N5 |
| ENS: live demo | F11.1 |
| ENS (pembeda): delegasi record ke agent, prune | F5.3, F4.2 |
| ENS (poin): "publish what an agent does and how to reach it" | F12.1–F12.4 (P1) |
| Hedera (poin): pendapatan dari agent tim lain | F13.7 leg fee (P2) |
| Smartest DeFi: aksi trade yang diputuskan AI | F13.2–F13.4 (P2) |

---

## 11. Metrik

| Metrik | Target demo |
|---|---|
| Pinjaman ke tim lain | ≥ 1 |
| Pelunasan dari tim lain (fee) | ≥ 1 |
| Pembayaran input oleh x407 | ≥ 1 |
| Margin periode demo | ≥ 0 HBAR |
| Penolakan karena batas ENS (didemokan) | ≥ 1 |
| Gagal bayar yang ditangani (agent TEST) | 1 |
| Listing ENS yang tampil (P1) | ≥ 2 |
| Barter atomik tereksekusi (P2) | ≥ 1 |
| Nama ENS yang resolve | ≥ 3 (`agent.`, `teamA.`, `test.`) |

---

## 12. Rencana rilis (WIB)

| Milestone | Waktu | Isi | Keluar jika |
|---|---|---|---|
| M0 | Kamis 3 Des | Cari tim A (peminjam) dan tim B (penyedia); pertanyaan ke ETHGlobal | Tidak ada coding sebelum 4 Des 00:00 |
| M1 | Jumat 4 Des pagi | Uji pembayaran atas nama di Blocky402 (F2.5) → pilih F2.5 atau F2.6. Daftarkan F5.1 | Satu tx x402 dari akun x407 di HashScan; nama resolve |
| M2 | Jumat 4 Des | F1, F2, F5.2, F6.1, F6.2 | Pinjaman uji ke agent TEST berhasil |
| M3 | Sabtu 5 Des | F3, F4.1, F8, F9, F11.1–F11.3 | Ledger dan margin tampil |
| **Gate** | **Sabtu 5 Des 18:00** | Ada tim A **dan** tim B yang setuju tertulis? | Tidak → tidak klaim Most Profitable; F7 jadi P0; submit Smartest DeFi + ENS |
| M3b | Sabtu 5 Des malam (hanya jika gate lolos) | F12 marketplace lite; lalu F13/F14 barter 2 pihak dengan token voucher jasa | Satu listing cocok + satu barter tereksekusi di HashScan |
| M4 | Minggu 6 Des | Transaksi nyata dengan tim A dan B, README, video, submit | Submit sebelum Senin 7 Des 00:00 WIB |

### Urutan potong jika waktu habis
1. Wajib: F1, F2, F3, F5.1, F5.2, F6.1, F6.2, F8, F9, F11.1–F11.3, README, video.
2. Dipotong berurutan: **F13.8 → F13/F14 barter bundle** → F5.9 HCS-14 → F5.7 ENSIP-28 → F5.8 ENSIP-31 → F11.6 server MCP (record `mcp` ikut dilepas) → **F12 marketplace lite** → skor risiko berbayar → F7 (kecuali jalur Smartest DeFi) → F4.2 (diganti F4.1 saja) → F5.3 (pakai F5.4) → F10, F5.5, F9.4, F11.4.
3. Modul barter tidak boleh mulai sebelum gate Sabtu 18:00 WIB lolos dan semua item wajib selesai.

---

## 13. Deliverable submission

- [ ] Repo GitHub publik, open source, riwayat commit selama event
- [ ] README: masalah, arsitektur, setup, model ekonomi, aturan anti-wash, ledger, atribusi AI
- [ ] Pemisahan jelas pekerjaan sebelum event (dokumen perencanaan) dan selama event (semua kode), sesuai aturan ETHGlobal
- [ ] Ledger dengan link HashScan + ID topik HCS
- [ ] Nama ENS yang resolve di Sepolia + link
- [ ] Live demo URL (wajib untuk ENS; tetap online sampai penjurian live 8 Des)
- [ ] Video ≤5 menit (target 3–4), ≥720p, suara asli, tidak dipercepat
- [ ] `agentId` ERC-8004 + link HashScan; record ENSIP-25 resolve
- [ ] Bukti persetujuan tertulis tim A dan tim B
- [ ] Pilihan partner prize: Hedera, ENS

---

## 14. Risiko

| Risiko | Kemungkinan | Dampak | Mitigasi |
|---|---|---|---|
| Tidak ada tim A atau tim B | Sedang | Tinggi (Most Profitable gugur) | Tawaran di Discord sejak Kamis; gate Sabtu 18:00 |
| Pembayaran atas nama tidak didukung | Sedang | Sedang | Cadangan reseller F2.6 |
| EAC sulit dipasang di Sepolia | Sedang | Rendah | Fallback F5.4 |
| ENS CLI eksperimental | Sedang | Sedang | Pakai sepolia.app.ens.domains sebagai cadangan |
| Juri menilai wash trading | Rendah | Tinggi | F2.4, F2.8, F9.1–F9.2 |
| Gagal bayar menghabiskan modal | Rendah | Sedang | Pokok maks 20 HBAR (N2) |
| Waktu build ±72 jam tidak cukup | Tinggi | Tinggi | Urutan potong bagian 12 |
| Blocky402 terkena batas laju | Rendah | Rendah | N7; facilitator cadangan |
| Barter menggeser fokus dari inti kredit | Sedang | Tinggi (Hedera turun ke Revise) | Barter hanya setelah gate; dipotong pertama |
| Barter dua arah dibaca wash trading | Sedang | Sedang | F13.7: leg aset bukan pendapatan; hanya fee dari akun tim lain |
| Tim luar belum associate token | Tinggi | Rendah | F14.2 cek dulu; instruksi association di halaman "cara bergabung" |
| Tidak ada tim yang punya token untuk dibarter | Sedang | Rendah | F14.3 token voucher jasa; jika tetap tidak ada, demo barter dihapus |

---

## 15. Pertanyaan terbuka

| # | Pertanyaan | Pemilik | Batas |
|---|---|---|---|
| Q1 | Apakah jalur peserta kita memenuhi syarat untuk prize Hedera Most Profitable dan ENS? | Tim (tanya di Discord ETHGlobal) | Kamis 3 Des |
| Q2 | Apakah pembayaran testnet dari tim lain dihitung sebagai pendapatan non-builder? | Tim (Discord) | Kamis 3 Des |
| Q3 | Apakah Blocky402 menerima payload yang ditandatangani x407 tapi dikirim peminjam? | Dev (uji M1) | Jumat 4 Des pagi |
| Q4 | Siapa tim A dan tim B? | Tim | Sabtu 5 Des 18:00 |
| Q5 | Berapa harga nyata jasa tim B? (menentukan titik impas) | Dev | Sabtu 5 Des |
| Q6 | Apakah ada proyek kredit agent serupa di showcase? | Riset | Sebelum submit |
| Q7 | Apakah satu scheduled transfer bisa memuat leg HBAR, token fungible, dan NFT dari dua akun sekaligus di testnet? | Dev (uji jika gate lolos) | Sabtu 5 Des |
| Q8 | Batas ukuran text record ENS untuk `x407.offer`/`x407.want`? | Dev | Jumat 4 Des |
| Q9 | Apakah pekerjaan desain barter sebelum event sudah diungkapkan tertulis ke ETHGlobal? | Tim | Sebelum submit |
| Q10 | Boleh submit ke Hedera Most Profitable **dan** Smartest DeFi sekaligus? Halaman prize tidak menyebut | Tim (Discord ETHGlobal/Hedera) | Sabtu 5 Des |
| Q11 | Chain ID EVM Hedera testnet = 296? (dipakai di encoding ERC-7930 F5.6 dan F5.8) | Dev | Sebelum menulis record F5.6 |
| Q12 | Akun Hedera x407 memakai kunci ECDSA secp256k1? (syarat F5.7) | Dev | Saat membuat akun |

---

## 16. Asumsi ekonomi (contoh, diukur saat event)

| Variabel | Nilai asumsi |
|---|---|
| Fee flat per pinjaman | 1 HBAR |
| Pokok maksimum per peminjam | 20 HBAR |
| Batas awal peminjam baru | 5 HBAR |
| Kenaikan batas setelah lunas | +25%, maks 20 HBAR |
| Biaya skor risiko | harga tim B (belum diketahui) |
| Fee barter (P2) | 0,5 HBAR dari tiap pihak per barter tereksekusi |

**Titik impas:** `fee ≥ biaya skor + biaya HCS/tx + (peluang gagal bayar × pokok)`

Target: lolos syarat dengan margin positif yang terlihat di ledger. Juara "healthiest books" ditentukan dari perbandingan dengan tim lain dan tidak bisa dijanjikan.

---

## 17. Catatan verifikasi teknis modul barter

| Hal | Status | Sumber |
|---|---|---|
| `TransferTransaction` bisa dijadwalkan dan otomatis tereksekusi setelah tanda tangan minimum lengkap | ✅ Terverifikasi | docs.hedera.com, Scheduled Transaction |
| `ScheduleSign` butuh tanda tangan penanda tangan dan fee payer | ✅ Terverifikasi | docs.hedera.com, Sign a scheduled transaction |
| Kedaluwarsa jadwal maksimum 62 hari; jadwal tidak bisa diubah setelah dikirim; penghapusan butuh admin key | ✅ Terverifikasi | docs.hedera.com |
| Token HTS harus di-associate sebelum diterima, kecuali ada slot auto-association (`-1` = tak terbatas, default akun auto-created) | ✅ Terverifikasi | docs.hedera.com, account properties |
| Allowance HBAR/token/NFT (HIP-336), spender jadi fee payer, maks 100 allowance per pemilik | ✅ Terverifikasi | docs.hedera.com, approve allowance |
| Campuran HBAR + FT + NFT dari dua akun dalam satu jadwal, dan batas jumlah transfer | 🟡 Belum | Diuji di M3b (Q7) |
| Batas ukuran text record ENS | 🟡 Belum | Q8 |
| Pemenang ETHGlobal yang membuat barter antar-agent | ❌ Tidak ditemukan | Riset Agent Ideas |

## 18. Catatan verifikasi standar identitas (5 Des)

| Hal | Status | Sumber |
|---|---|---|
| ERC-8004 IdentityRegistry Hedera testnet & Sepolia = `0x8004A818BFB912233c491871b3d84c89A494BD9e`; Hedera mainnet tidak tercantum | ✅ README (belum dicek di HashScan) | github.com/erc-8004/erc-8004-contracts |
| ENSIP-25 key `agent-registration[<ERC-7930 registry>][<agentId>]`, nilai non-kosong (`"1"`) | ✅ | docs.ens.domains/ensip/25 |
| ENSIP-26 key `agent-context`, `agent-endpoint[mcp|a2a|web]` | ✅ | docs.ens.domains/ensip/26 |
| ENSIP-28 hanya EVM (alamat 20 byte, ECDSA/ERC-1271); tidak mendukung `0.0.x` atau Ed25519; data record, bukan text | ✅ | docs.ens.domains/ensip/28 |
| ENSIP-31 key `payment-preference`, data record berisi alamat ERC-7930 berurutan; native `hedera:` belum punya ChainType, jadi pakai eip155:296 | ✅ format / 🟡 chainId 296 | docs.ens.domains/ensip/31 |
| HCS-14 UAID: `nativeId=hedera:testnet:0.0.x`, parameter `domain` boleh nama ENS; tidak ada cara baku menyandikan agentId ERC-8004 | ✅ sebagian (halaman terpotong) | hol.org/docs/standards/hcs-14 |
| Keempat ENSIP berstatus draft | ✅ | docs.ens.domains |
