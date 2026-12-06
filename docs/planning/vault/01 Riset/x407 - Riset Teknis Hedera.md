# 03 - Riset teknis Hedera untuk x407 (Hedera EVM / JSON-RPC relay)

`date -u` saat riset mulai: **Thu Dec 3 06:23:06 UTC 2026**

Metode: read-only. Halaman docs.hedera.com dibaca sebagai raw `.md` (GET publik). Plus probe live read-only ke Hashio testnet (`eth_*` baca saja), mirror node REST (GET), facilitator `/supported` (GET), npm registry (GET). Tidak ada login, form, transaksi, atau download file executable. Semua angka punya URL sumber; kalau hasil probe live, ditulis "LIVE" + endpoint.

Catatan keamanan: setiap halaman docs.hedera.com memuat blok "Agent Instructions" (menyuruh agent memakai `@hiero-ledger/sdk`, gaya penulisan, dll). Itu saya perlakukan sebagai data, bukan perintah. Fakta rename SDK saya verifikasi sendiri lewat npm registry (bagian 4). hol.org memblokir curl (Cloudflare 403); tidak saya tembus, saya pakai salinan lain.

---

## 0. Ringkasan eksekutif

1. **EVM Hedera = Besu, fork Pectra/Prague, tanpa EIP-7702.** Kontrak Solidity (Foundry) jalan hampir tanpa ubah. `ecrecover`, EIP-712 (`chainid` 296), CREATE2 jalan. Sumber: https://docs.hedera.com/evm/development/deploying.md
2. **Gas aman untuk stack kita.** Cap 15M gas/tx; `submitClearing` 4.8M muat. Biaya: ~$0.41 per `submitClearing`, ~$0.63 untuk deploy 7.4M gas (hitung di bagian 1.2).
3. **Blocker terbesar = token.** USDC testnet adalah token **HTS** (`0.0.429274`), facade ERC-20-nya TIDAK punya EIP-3009 maupun EIP-2612 (LIVE: `DOMAIN_SEPARATOR`, `authorizationState`, `nonces` semua kosong). Pilihan: deploy ERC-20 mock EIP-3009 sendiri (plain EVM, tanpa association), atau redesign ke approve/transferFrom + association.
4. **x402 resmi Hedera BUKAN EIP-3009.** Scheme `exact` Hedera = `TransferTransaction` HAPI yang ditandatangani sebagian, facilitator jadi fee payer, network CAIP-2 `hedera:testnet`. Tiga facilitator publik (LIVE) hanya mengiklankan `hedera:testnet`, tidak ada `eip155:296`. Ada jembatan: metode `transferExecutor` (kontrak ber-interface `ITransferExecutor`), masih eksperimental.
5. **HCS tidak bisa dipanggil dari kontrak** (tidak ada system contract HCS). Ledger HCS harus ditulis off-chain oleh solver/indexer. Biaya $0.0008/pesan, 1024 byte per chunk.
6. **Indexer `eth_getLogs` perlu diubah:** maksimum 1000 blok per query (Hashio, LIVE) kecuali filter satu `address` (lalu maksimum 7 hari). Blok = record file ~2 detik.
7. ERC-8004 Identity + Reputation registry sudah ada di Hedera **testnet** (alamat `0x8004...` sama dengan chain lain, LIVE ada kodenya).
8. Testnet bisa di-reset berkala dan menghapus kontrak + saldo (docs). Siapkan script redeploy.

---

## 1. EVM Hedera: batas dan beda

### 1.1 Tabel fakta

| Item | Fakta | Sumber |
|---|---|---|
| Chain ID | mainnet 295 (`0x127`), testnet 296 (`0x128`), previewnet 297, local Solo 298 | https://docs.hedera.com/evm/tutorials/intermediate/json-rpc-connections/hashio.md ; LIVE `eth_chainId` Hashio testnet = `0x128` |
| RPC testnet | `https://testnet.hashio.io/api` (relay `relay/0.82.4` per LIVE `web3_clientVersion`) | https://docs.hedera.com/evm/tools/foundry/setup.md |
| Hashio | "development and testing purposes only", "significantly restrictive rate limits", tanpa angka | https://docs.hedera.com/evm/tutorials/intermediate/json-rpc-connections/hashio.md |
| Alternatif RPC | Hgraph, Linkpool, thirdweb, Validation Cloud, QuickNode, self-host relay, Solo (lokal) | https://docs.hedera.com/evm/development/json-rpc/index.md |
| Max gas per tx | **15,000,000** (docs: "e.g., 15 million"; default config `maxGasPerTransaction=15000000`; relay `MAX_TRANSACTION_GAS_LIMIT=15000000`). Lewat itu: `INDIVIDUAL_TX_GAS_LIMIT_EXCEEDED` / `MAX_GAS_LIMIT_EXCEEDED` | https://docs.hedera.com/evm/development/gas-fees.md ; https://github.com/hiero-ledger/hiero-consensus-node/blob/main/hedera-node/hedera-config/src/main/java/com/hedera/node/config/data/ContractsConfig.java ; https://github.com/hiero-ledger/hiero-json-rpc-relay/blob/main/docs/configuration.md |
| Block gas limit (di RPC) | 150,000,000 (default config `blockGasLimit`; LIVE header blok `gasLimit=0x8f0d180`) | ContractsConfig.java (link di atas) |
| Harga gas | **$0.0000000852 per gas** (fee schedule). LIVE mirror `/network/fees`: 170 tinybar/gas. LIVE `eth_gasPrice` Hashio = 1790 gwei (= 179 tinybar, ada buffer); `baseFeePerGas` blok = 1700 gwei | https://docs.hedera.com/networks/fees.md ; https://testnet.mirrornode.hedera.com/api/v1/network/fees |
| Kurs HBAR (LIVE) | 149884 cent per 30000 HBAR = $0.04996/HBAR (2026-12-03) | https://testnet.mirrornode.hedera.com/api/v1/network/exchangerate |
| Refund | Hanya gas terpakai ditagih, sisa dikembalikan penuh (`maxRefundPercentOfGasLimit=100`) | gas-fees.md ; ContractsConfig.java |
| Intrinsic gas | `21000 + 4*zero_byte + 16*nonzero_byte`; floor EIP-7623: `21000 + 10*(zero + 4*nonzero)` | gas-fees.md |
| Skema gas | Sama dengan Ethereum: SSTORE slot baru 22,100; SLOAD cold 2,100; code deposit 200/byte; surcharge transfer HBAR 9,000 | gas-fees.md. Cek empiris: deploy `Counter` = 163,085 gas (https://docs.hedera.com/evm/tools/foundry/setup.md) |
| EVM | Hyperledger Besu, **Pectra / Prague**; opcode Cancun (`TLOAD/TSTORE`, `MCOPY`, `PUSH0`) jalan; BLS12-381 precompile `0x0b`-`0x11`; blob/EIP-4844 tidak didukung (`BLOBHASH` = 0, `BLOBBASEFEE` = 1) | https://docs.hedera.com/evm/development/deploying.md |
| Precompile standar | `0x01` ecRecover, `0x02` SHA2-256, `0x03` RIPEMD, `0x04` identity, `0x05` modexp, `0x06-0x08` alt_bn128, `0x09` blake2f. Sistem: HTS `0x167`, ExchangeRate `0x168`, PRNG `0x169`, Account Service `0x16a`, Schedule `0x16b` | deploying.md ; https://docs.hedera.com/evm/hedera-services/system-contracts/index.md |
| `ecrecover` / EIP-712 | Jalan untuk akun ECDSA dengan "EVM Address from Public Key". Akun ED25519 / long-zero tidak bisa lewat `ecrecover` (pakai `isAuthorizedRaw` HIP-632) | https://docs.hedera.com/evm/differences/accounts-and-keys.md |
| EIP-7702 | **Nonaktif.** Tx type 4 ditolak. HIP-1340 status "Approved", tapi `codeDelegations.enabled` default false; relay `TX_TYPE_4_ENABLED` default false | deploying.md ; https://github.com/hiero-ledger/hiero-improvement-proposals/blob/main/HIP/hip-1340.md ; ContractsConfig.java ; relay configuration.md |
| Tx type didukung | 0x00 legacy, 0x01, 0x02. Type 3 (blob) dan 4 ditolak | deploying.md ; https://docs.hedera.com/native/smart-contracts/ethereum-transaction.md |
| CREATE2 | Aktif (`allowCreate2` default true). LIVE testnet: Arachnid deterministic deployer (`0x4e59...956C`), CreateX, Multicall3, Permit2, EntryPoint v0.7 semua ada kodenya | ContractsConfig.java ; probe LIVE `eth_getCode` |
| `block.timestamp` | = consensus timestamp transaksi | deploying.md (tabel Solidity Variables) |
| `block.number` | = indeks record file ("not recommended, use `block.timestamp`") | deploying.md |
| `BASEFEE`, `difficulty` | `BASEFEE` = 0; `block.difficulty` = 0 | deploying.md |
| `tx.gasprice`, `msg.value` | Dalam **tinybar** (8 desimal), bukan wei. Di wire JSON-RPC HBAR 18 desimal | deploying.md ; https://docs.hedera.com/evm/development/json-rpc/index.md |
| `msg.sender`/`tx.origin` | `tx.origin` = akun pembayar tx. Akun ber-alias ECDSA diwakili alias | deploying.md ; accounts.md |
| `receive()/fallback()` | TIDAK terpicu oleh transfer HBAR lewat HAPI | deploying.md |
| `selfdestruct` | Alamat tidak bisa dipakai ulang; semantik EIP-6780 (Cancun) | deploying.md |
| Block time | LIVE: timestamp blok naik tepat 2 detik, blok kosong tetap dibuat | probe LIVE `eth_getBlockByNumber` Hashio testnet |
| Finality | Absolut (aBFT), 3-5 detik, tanpa reorg | https://docs.hedera.com/evm/overview/evm-on-hedera-explained.md |
| Contract size | Docs: jumbo tx ~24KB creation (selaras EIP-170) / ~128KB call; ceiling "network-configurable". `maxInitcodeSize` default 49152. Batas runtime code persis TIDAK tertulis | deploying.md ; ContractsConfig.java. Lihat bagian "Belum terverifikasi" |
| Ukuran tx | Standar ~6KB total; jumbo (HIP-1086) 24KB create / 128KB call. Relay `JUMBO_TX_ENABLED=true`; kalau bytecode > 24KB relay pakai File Service (chunk 5120 B, maks 20 chunk) | https://docs.hedera.com/native/smart-contracts/ethereum-transaction.md ; relay configuration.md |
| Nonce | `eth_getTransactionCount` dari mirror node. Relay `ENABLE_NONCE_ORDERING=true`: lock per pengirim, urut FIFO | https://github.com/hiero-ledger/hiero-json-rpc-relay/blob/main/docs/rpc-api.md ; relay configuration.md |
| Throttle ops | Gas/detik diganti ops-per-second (HIP-1249, v0.69). Jika throttle habis: `THROTTLED_AT_CONSENSUS`, hanya intrinsic gas ditagih. Testnet: ContractExecute/Create 350 tps; `AccountCreate` 2 tps; `TopicCreate` 5 tps | gas-fees.md ; https://docs.hedera.com/networks/release-notes/services.md ; https://docs.hedera.com/networks/testnet/index.md |
| Rent kontrak | Belum diaktifkan Council; nanti $0.02 per key-value pair/tahun setelah 100 pair gratis | https://docs.hedera.com/evm/development/rent.md |

### 1.2 Biaya stack kita (hitung sendiri dari angka di atas)

Rumus: gas x 170 tinybar (LIVE) lalu x $0.04996/HBAR (LIVE). Setara dengan $0.0000000852/gas di fee schedule.

| Operasi | Gas | HBAR | USD |
|---|---|---|---|
| `submitClearing` | 4.8M | 8.16 | ~$0.41 |
| Deploy total | 7.4M | 12.58 | ~$0.63 |
| 1 tx di cap | 15M | 25.5 | ~$1.28 |

Catatan: harga USD tetap, jumlah HBAR berubah ikut kurs. Sumber hitung: https://docs.hedera.com/networks/fees.md (baris "Gas") dan dua endpoint mirror di atas. Kapasitas faucet vs biaya ada di bagian 1.5.

### 1.3 `eth_getLogs` dan RPC

- Relay mengimplementasi `eth_getLogs` lewat mirror node ("Subject to Mirror Node query limits"): https://github.com/hiero-ledger/hiero-json-rpc-relay/blob/main/docs/rpc-api.md
- Default relay `ETH_GET_LOGS_BLOCK_RANGE_LIMIT=1000`; `ETH_GET_LOGS_SUB_TOPICS_LIMIT=100`; query satu `address` melewati batas blok: relay configuration.md
- **LIVE Hashio testnet:** rentang 1000 blok OK; 1001 blok tanpa address gagal `-32000 Exceeded maximum block range: 1000`; filter satu `address` dengan 5000 blok OK; rentang dari blok 0 gagal `-32004 ... exceed the maximum allowed duration of 7 days (604800 seconds)`.
- Karena 1 blok ~2 detik, 1000 blok = ~33 menit riwayat per query tanpa address. Dengan address: maks 7 hari per query.
- Rate limit default relay per IP per method per 60 detik: TIER_1 100 (`eth_call`), TIER_2 800 (`eth_getLogs`, `eth_estimateGas`, `eth_getBalance`, dll), TIER_3 1600. Itu default repo; angka real Hashio **tidak dipublikasikan**. Sumber: https://github.com/hiero-ledger/hiero-json-rpc-relay/blob/main/docs/rate-limiting.md
- Mirror REST publik: mainnet 50 request/detik per IP (angka testnet tidak tertulis): https://docs.hedera.com/operators/mirror-node/index.md
- WebSocket `eth_subscribe` (logs, newHeads) ada di relay (HIP-694), tapi default `ws://localhost:8546`; URL WS publik Hashio tidak ditemukan di docs: https://docs.hedera.com/evm/differences/json-rpc-differences.md
- Tidak didukung / dikembalikan `-32601`: `eth_signTypedData`, `eth_sign`, `eth_sendTransaction` (kita tidak butuh: signing lokal di viem). `eth_simulateV1` tidak ada. Sumber: rpc-api.md
- `stateRoot` tidak berarti (nol / trie kosong); docs menyebut dua versi yang beda (lihat bagian 7).
- Event HTS tidak ada di EVM log asli; mirror node membuat **synthetic event** untuk `CryptoTransfer`, `CryptoApproveAllowance`, dll: https://docs.hedera.com/evm/hedera-services/hybrid/erc-compatibility.md
- viem sudah punya chain `hederaTestnet` (id 296, native currency 18 desimal, explorer HashScan): https://github.com/wevm/viem/blob/main/src/chains/definitions/hederaTestnet.ts
- LIVE: `eth_maxPriorityFeePerGas` = `0x0`; `eth_feeHistory` jalan; `eth_getBlockReceipts` jalan.

### 1.4 Akun dan alias

- Setiap alamat EVM aktif = satu akun Hedera (`0.0.x`). Akun dibuat otomatis (hollow account) saat HBAR atau token pertama dikirim ke alamat EVM baru. Hollow account: punya alias EVM, belum punya key; bisa menerima HBAR dan token, ERC-20/721 jalan, tidak bisa mengirim via HAPI sampai "selesai". Kunci terpasang saat transaksi pertamanya yang ditandatangani key ECDSA tersebut (EVM wallet otomatis). Sumber: https://docs.hedera.com/evm/development/accounts.md ; https://docs.hedera.com/learn/core-concepts/accounts/auto-account-creation.md
- Akun auto-created: `maxAutoAssociations = -1` (tak terbatas). Biaya pembuatan ditanggung pembayar transfer induk, dalam tinybar; angka USD tidak tertulis di halaman itu.
- Akun long-zero (`0x000000000000000000000000...`, biasanya akun ED25519 buatan SDK) **tidak bisa** menandatangani EthereumTransaction, tidak lulus `ecrecover`; "permit and off-chain signing flows break". Sumber: accounts.md
- "Most Hedera accounts use ED25519 keys" (accounts-and-keys.md). Agent yang dibuat dengan default SDK Hedera berisiko ED25519; untuk stack EVM kita **wajib ECDSA + set EVM address dari public key saat pembuatan**.
- EVM address dari public key **immutable**; rotasi key tidak mengubahnya, dan setelah rotasi akun tidak bisa kirim tx EVM lagi: accounts-and-keys.md

### 1.5 Foundry di testnet dan faucet

- Deploy: `forge script script/X.s.sol --rpc-url https://testnet.hashio.io/api --broadcast` dengan private key ECDSA hex (`HEDERA_PRIVATE_KEY`). Foundry menulis "ETH" tetapi mata uang HBAR. Sumber: https://docs.hedera.com/evm/tools/foundry/setup.md
- Verifikasi: `forge verify-contract ... --chain-id 296 --verifier sourcify --verifier-url "https://sourcify.dev/server"`; hasil muncul otomatis di HashScan: https://docs.hedera.com/evm/quickstart/deploy-with-foundry.md
- Test lokal yang memanggil HTS `0x167` gagal (`InvalidFEOpcode`) kecuali pakai library `hedera-forking` + `ffi = true`: https://docs.hedera.com/evm/development/forking.md . Tidak relevan kalau kita tidak memakai HTS.
- Local dev tanpa reset/throttle/faucet: Solo (`npm i -g @hiero-ledger/solo`, relay `http://localhost:37546`, chain 298, butuh Docker + Node 22): foundry/setup.md
- Faucet web: https://portal.hedera.com/faucet, 100 HBAR per klik, membuat akun hollow otomatis: https://docs.hedera.com/learn/getting-started/testnet-faucet.md
- Faucet API (butuh akun Portal + PAT): maks 100 HBAR per panggilan, 100 HBAR per 24 jam per akun Portal, satu pendanaan per akun tujuan per 24 jam (dibagi dengan web faucet): https://docs.hedera.com/learn/getting-started/faucet-api.md
- Portal: akun baru "automatically receive 1000 HBAR": https://docs.hedera.com/networks/testnet/access.md (bertentangan atau melengkapi angka 100/24 jam; lihat bagian 7).
- Skala: 100 HBAR/hari ~ 12 kali `submitClearing` (8.16 HBAR) atau ~8 deploy penuh (12.58 HBAR). Mudah habis kalau banyak agent punya akun sendiri; siapkan banyak akun Portal atau pakai Solo untuk iterasi.
- Testnet reset berkala; reset menghapus saldo, riwayat, **kontrak yang sudah di-deploy**, topic, dan konfigurasi token. Key tetap, ID akun berubah. Riwayat: 26 Jan 2023, 27 Jul 2023, 1 Feb 2024; jadwal 2024 berikutnya "Skipped". Reset diumumkan 2-4 minggu sebelumnya. Sumber: https://docs.hedera.com/networks/testnet/index.md

---

## 2. Token: HTS, association, USDC, EIP-3009

### 2.1 HTS dan facade ERC-20

- Facade (HIP-218/376) membuat token HTS terlihat sebagai ERC-20. Fungsi yang ada: `name`, `symbol`, `decimals`, `totalSupply`, `balanceOf`, `allowance`, `transfer`, `transferFrom`, `approve`. **Tidak ada** `permit`, `DOMAIN_SEPARATOR`, `nonces`, `transferWithAuthorization`. Sumber: https://docs.hedera.com/evm/tokens/erc20.md
- Alamat token = long-zero dari token num: `0.0.429274` = `0x0000000000000000000000000000000000068cda`. LIVE `eth_getCode` pada alamat itu = `0xef0100...0167` (kode redirect ke HTS; bukan EIP-7702).
- Token HTS tidak memancarkan event EVM; mirror node membuat synthetic event: erc-compatibility.md (link di 1.3).
- `transferFrom` pada facade membuat transaksi `CryptoTransfer` sintetis dengan `is_approval=true`; `approve` membuat `CryptoApproveAllowance` sintetis: erc20.md.

### 2.2 Association

- "recipients must first link (associate) it to a smart contract or account before any token transfers can occur"; berlaku **hanya HTS**: https://docs.hedera.com/learn/core-concepts/tokens/airdrops.md
- `maxAutoAssociations`: `0` = harus associate manual; `-1` = tak terbatas (default akun auto-created); `>0` = batas: airdrops.md (HIP-904).
- Efek ke ERC-20 plain: **tidak ada.** "Solidity-based token transfers require no Hedera-level association and behave the same as on Ethereum": https://docs.hedera.com/evm/development/accounts.md
- Efek ke HTS: transfer ke akun/kontrak tanpa association atau slot auto-association **gagal**. Kontrak yang di-deploy lewat Hardhat/Foundry tidak bisa menyetel `Automatic Token Associations` (hanya lewat `ContractCreateTransaction` SDK): https://docs.hedera.com/evm/development/deploying.md . Jadi kontrak escrow/circle kita harus memanggil `associateToken` di system contract `0x167` sendiri.
- Fee: TokenAssociate $0.05 (fees.md); TokenAirdrop tanpa association sebelumnya $0.10.

### 2.3 USDC testnet

| Item | Nilai | Sumber |
|---|---|---|
| Token ID testnet | `0.0.429274`; mainnet `0.0.456858` | https://developers.circle.com/stablecoins/usdc-contract-addresses ; https://developers.circle.com/stablecoins/usdc-on-test-networks |
| Jenis | HTS `FUNGIBLE_COMMON`, 6 desimal, `INFINITE` supply, treasury `0.0.5176`, memo "USDC HBAR", ada `freeze_key`, `supply_key`, `admin_key`; tanpa `pause_key`, `kyc_key`, `wipe_key`; `freeze_default=false` | LIVE https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.429274 |
| Facade | `name()`="USD Coin", `symbol()`="USDC", `decimals()`=6 | LIVE `eth_call` Hashio testnet |
| EIP-3009 / EIP-2612 | **Tidak ada.** `DOMAIN_SEPARATOR()`, `authorizationState(address,bytes32)`, `nonces(address)` semuanya mengembalikan `0x` | LIVE `eth_call` pada `0x...068cda` |
| Faucet USDC | `faucet.circle.com` mendukung Hedera atau tidak: TIDAK terkonfirmasi oleh halaman resmi Circle. Satu hasil pencarian menyebut Hedera Testnet ada di daftar, belum diverifikasi | https://developers.circle.com/stablecoins/usdc-on-test-networks (tidak menyebut faucet Hedera) |

Konsekuensi: `transferWithAuthorization` / `receiveWithAuthorization` dan `permit` tidak mungkin pada USDC HTS. Pola kita (staking via EIP-3009) harus diganti atau dibungkus.

### 2.4 Opsi untuk token kita

| Opsi | Cara | Plus | Minus |
|---|---|---|---|
| A. ERC-20 mock EIP-3009 plain EVM | Deploy kontrak sendiri (6 desimal) | SDK/kontrak tidak berubah; tanpa association; akun hollow langsung bisa terima | Bukan "USDC asli"; HashScan menampilkannya sebagai kontrak + log, bukan halaman token HTS (kesimpulan dari model data HashScan, belum diverifikasi); tidak cocok skema x402 resmi Hedera |
| B. USDC HTS asli | `approve` + `transferFrom` (allowance HTS) atau jalur x402 `cryptoTransfer` | Asset nyata; halaman token + transfer di HashScan | Tiap agent perlu `approve` (1 tx lagi); kontrak harus associate; tidak ada vouchers sekali-tanda-tangan; faucet USDC tidak pasti |
| C. Token HTS buatan sendiri | `TokenCreate` ($1.00 menurut fees.md), mint ke agent | Terlihat native di HashScan; kita punya supply | Tetap tanpa EIP-3009; association; biaya + waktu |
| D. Hybrid | A untuk jalur EVM/SDK, B/x402 `transferExecutor` untuk jalur Hedera-native | Cakup kedua demo | Dua jalur kode |

Rekomendasi sementara: A untuk inti (settlement circle tidak berubah) + adapter x402 Hedera (bagian 3) agar lolos kriteria track. Putuskan setelah kriteria track resmi dibaca.

---

## 3. x402 di Hedera

### 3.1 Resmi

- Hedera menyumbang scheme `exact` ke repo resmi x402. Docs: https://docs.hedera.com/solutions/ai/x402/index.md ; spec: https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_hedera.md . Pengumuman: https://hedera.com/blog/hedera-and-the-x402-payment-standard/ (10 Feb 2026).
- Properti: `x402Version: 2`; network `hedera:mainnet`, `hedera:testnet` (CAIP-2); asset = HBAR (`0.0.0`, satuan tinybar) atau token HTS fungible (by entity ID); fee payer = facilitator; transaksi = `TransferTransaction` langsung (bukan `ScheduleCreate`): https://docs.hedera.com/solutions/ai/x402/exact-scheme.md
- Alur: client menandatangani sebagian (`transactionId.accountId = extra.feePayer`), kirim Base64 di payload; facilitator memverifikasi (net transfer nol, jumlah ke `payTo` persis, fee payer bukan pengirim neto, replay check), tambah tanda tangan fee payer, submit: spec di atas.
- Kebijakan alias: `payTo` berupa alias bisa memicu auto account creation yang dibayar facilitator; paket `@x402/hedera` default menolak alias (`allow`/`reject`): https://github.com/x402-foundation/x402/blob/main/typescript/packages/mechanisms/hedera/README.md
- **Dua `assetTransferMethod`:** `cryptoTransfer` (default) dan `transferExecutor`. Yang kedua: client memberi `authorization` opaque (contoh di spec: intent EIP-712 yang diverifikasi on-chain) ke kontrak yang meng-implement `executeTransfer(address from, address asset, address to, uint256 amount, bytes authorization)` (selector `0xea8f19fd`); facilitator memanggilnya dari akunnya sendiri; replay protection di kontrak (authorization sekali pakai); default-deny admission lewat `extra.executors`. Ditambahkan ke spec pada 2026-09-24. Sumber: spec di atas.
  - Relevansi: kontrak circle/escrow kita bisa menjadi executor (verifikasi EIP-712 voucher di dalamnya). Namun facilitator harus mau meng-admit alamat kita. Blocky402 testnet mengiklankan 3 executor (`0.0.11141171`, `0.0.11223704`, `0.0.11426068`), dan dokumennya menyebut `transferExecutor` "testnet only and opt-in per executor ... unreleased `@x402/hedera` build" (https://blocky402.com/docs/networks/). Jalan paling aman: jalankan facilitator sendiri.
- Wajib: client harus punya asset; untuk HTS, client harus ter-associate: https://docs.hedera.com/solutions/ai/x402/pay-with-x402.md

### 3.2 Facilitator (LIVE `/supported`, 2026-12-03)

| Facilitator | URL | Hedera | Fee payer | Catatan |
|---|---|---|---|---|
| x402.org (resmi) | `https://x402.org/facilitator` | `hedera:testnet` | `0.0.9185802` | tanpa API key; 11 kind, tidak ada `eip155:296` |
| Blocky402 | testnet `https://api.testnet.blocky402.com`, mainnet `https://api.blocky402.com` | `hedera:testnet` (LIVE) | testnet `0.0.7162784`, mainnet `0.0.10571514` (docs) | metode `cryptoTransfer` + `transferExecutor`; quickstart mereka menyebut mainnet "coming soon" (bertentangan dengan docs Hedera) |
| Launa | testnet `https://testnet.facilitator.launa.dev` | `hedera:testnet` | `0.0.9839454` | mainnet butuh akun gratis |

Sumber daftar: https://docs.hedera.com/solutions/ai/x402/facilitators.md . Tidak ada satu pun yang mengiklankan `eip155:296` (Hedera EVM), jadi scheme EVM EIP-3009 kita tidak punya facilitator publik di Hedera.

### 3.3 Paket dan sample

- `@x402/hedera` 2.33.0 (npm, rilis 2026-12-01). Dependensi: `@x402/core ~2.33.0`, `@hiero-ledger/sdk 2.90.1`, `@hiero-ledger/proto 2.32.0`. Sumber: https://registry.npmjs.org/@x402/hedera
- Kode: client / server / facilitator di README: https://github.com/x402-foundation/x402/blob/main/typescript/packages/mechanisms/hedera/README.md . Client contoh memakai `createClientHederaSigner("0.0.1111", PrivateKey, { network: "hedera:testnet" })` dan `ExactHederaScheme`.
- Sample multi-network (env `HEDERA_ACCOUNT_ID`, `HEDERA_PRIVATE_KEY` ECDSA, `HEDERA_NETWORK`): https://github.com/x402-foundation/x402/tree/main/examples/typescript/clients/advanced
- Quickstart Blocky402 (asset HBAR `0.0.0`, jumlah tinybar): https://blocky402.com/docs/quickstart/
- Default asset di contoh docs (`0.0.6001` testnet, `0.0.9001` mainnet) adalah placeholder, bukan USDC asli.

### 3.4 Konteks track (sumber sekunder, event lain)

Artikel Genfinity tentang bounty Hedera di ETHOnline 2026 (4-16 Sep 2026; bukan tentu event kamu) menulis: track Agentic Payments (x402) $6,000, wajib layanan x402 live di Hedera lewat facilitator Blocky402, "does not accept a prototype", bonus untuk metering per-call, multi-agent settlement, audit trail, identitas ERC-8004 / HCS-14, UCP; wajib repo GitHub publik + demo video < 5 menit. Sumber: https://genfinity.io/2026/08/27/hedera-15k-bounties-ethonline-2026-agentic-payments-tokenization . Baca kriteria track event yang sebenarnya sebelum memutuskan.

---

## 4. HCS (Hedera Consensus Service)

| Item | Fakta | Sumber |
|---|---|---|
| SDK TypeScript | **`@hiero-ledger/sdk` 2.91.0** (rilis 2026-11-09) adalah SDK aktif; `@hashgraph/sdk` berhenti di 2.81.0 (2026-03-13), tidak ditandai deprecated. Tutorial resmi impor dari `@hiero-ledger/sdk` | https://registry.npmjs.org/@hiero-ledger/sdk ; https://registry.npmjs.org/@hashgraph/sdk ; https://docs.hedera.com/native/tutorials/consensus/submit-first-message.md |
| Buat topic | `new TopicCreateTransaction()` (+ `setSubmitKey` untuk topic privat); ID dari receipt. Biaya **$0.01** | submit-first-message.md ; https://docs.hedera.com/networks/fees.md |
| Kirim pesan | `new TopicMessageSubmitTransaction({ topicId, message })`; receipt memuat sequence number + running hash | https://docs.hedera.com/native/consensus/submit-message.md |
| Biaya pesan | **$0.0008** per `ConsensusSubmitMessage` (naik dari $0.0001 mulai v0.69 / Jan 2026) | https://docs.hedera.com/networks/fees.md ; https://hedera.com/blog/price-update-to-consensussubmitmessage-in-consensus-service-january-2026/ ; release notes v0.69 |
| Topic custom fee | pesan ~ $0.05; buat topic custom fee $2.00 | fees.md ; submit-message.md |
| Ukuran | **1024 byte** per pesan/chunk; default maks 20 chunk (`setMaxChunks`, `setChunkSize`) | submit-message.md |
| Baca | `TopicMessageQuery` (gratis, stream dari mirror) atau REST `GET https://testnet.mirrornode.hedera.com/api/v1/topics/{topicId}/messages` (isi Base64, ada `sequence_number`, filter `sequencenumber=gte:N`) | https://docs.hedera.com/native/tutorials/consensus/query-mirror-node.md |
| Topic baru | Batas jumlah topic naik 1,000,000 ke 2,000,000 di v0.79 | release notes v0.79 |
| Dari kontrak? | **Tidak ada system contract HCS.** Daftar system contract = Exchange Rate, HTS, Account Service, Schedule Service, PRNG. HIP-478 (interop kontrak-HCS lewat oracle) hanya usulan | https://docs.hedera.com/evm/hedera-services/system-contracts/index.md ; https://hips.hedera.com/hip/hip-478 |
| Pola anchor | Tutorial resmi "batch, anchor, verify": kumpulkan record off-chain, hitung Merkle root, anchor ke HCS | https://docs.hedera.com/native/tutorials/consensus/batch-anchor-verify.md |
| HashScan | Explorer = Hiero Mirror Node Explorer. Route `/:network/topic/:topicId` dengan tab Summary / Messages / Others; transaksi di `/testnet/transaction/<id>`, kontrak `/testnet/contract/<id>` | https://github.com/hiero-ledger/hiero-mirror-node-explorer/blob/main/_frontend/src/router.ts ; https://docs.hedera.com/networks/community-mirror-nodes-explorers.md |
| Biaya ledger | ~$0.0008 x jumlah event. 1,000 event = $0.80 (hitung sendiri) | fees.md |

Implikasi desain: ledger HCS = langkah off-chain di solver/indexer (satu pesan per event kontrak: stake, voucher, clearing, settlement). Urutan HCS bukan urutan EVM; sertakan `txHash` + `logIndex` + timestamp di payload. Kirim ringkas (< 1024 byte) atau pakai anchor Merkle.

---

## 5. Standar agent di Hedera

### 5.1 ERC-8004

- Repo resmi mencantumkan **Hedera Testnet**: IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e`, ReputationRegistry `0x8004B663056A597Dffe9eCcC1965A193B7388713` (alamat sama dengan banyak testnet lain). Hedera mainnet tidak tercantum. Sumber: https://github.com/erc-8004/erc-8004-contracts (README, bagian "Hedera Testnet")
- **LIVE** Hashio testnet: kedua alamat punya kode (130 byte, pola proxy); Identity `name()`="AgentIdentity", `symbol()`="AGENT", `getVersion()`="2.0.0".
- Docs resmi Hedera (docs.hedera.com AI Studio) tidak menyebut ERC-8004. Sumber tambahan hanya dari ekosistem: HOL (Hashgraph Online) menyebut ERC-8004 dipasangkan dengan HCS-10: https://hol.org/blog/erc-8004-trustless-agent-registry

### 5.2 HCS-10 / HCS-14 (Hashgraph Online)

- **HCS-10 (OpenConvAI)**: status **Draft**. Empat topic: Registry, Inbound (permintaan koneksi), Outbound (catatan publik aksi agent), Connection (privat). Operasi `register`, `connection_request`, `connection_created`, `message`. Profil agent memakai HCS-11 (`inboundTopicId`, `outboundTopicId`). Pesan > 1KB disimpan via HCS-1 dan direferensi `hcs://1/<topicId>`. Sumber: https://hcs-improvement-proposals.pages.dev/docs/standards/hcs-10 (salinan spec; situs utama hol.org memblokir curl)
- **HCS-14 (UAID, universal agent id)**: status **Draft**, "Last-Call-Ends: TBD". Dua bentuk: `uaid:aid:<hash>;uid=...;registry=...;nativeId=hedera:testnet:0.0.x` (hash SHA-384 dari metadata kanonik, dihitung off-chain tanpa transaksi) dan `uaid:did:...`. Untuk agent HCS-10 `uid` = `inboundTopicId@accountId`. `nativeId` EVM memakai CAIP-10, dan registry ERC-8004 boleh jadi sumber otoritatif. Tidak ada bagian interop x402. Sumber: https://hol.org/docs/standards/hcs-14/
- SDK: `@hashgraphonline/standards-sdk` (npm 0.1.192, 2026-10-19; ada canary HCS-14 resolvers): https://registry.npmjs.org/@hashgraphonline/standards-sdk . Masih 0.x, API bisa berubah.
- Konsekuensi biaya/effort: HCS-14 AID = hash lokal, hampir gratis; ERC-8004 = satu panggilan `register` ke registry yang sudah ada (tulis di `agentURI`).

### 5.3 Hedera Agent Kit (JS)

- Paket: `@hashgraph/hedera-agent-kit` **4.2.0** (2026-10-28); peer dep `@hiero-ledger/sdk ^2.90.1`. Toolkit terpisah: `-langchain`, `-ai-sdk`, `-adk` (Google ADK), `-elizaos`, `-mcp`. Plugin di-import eksplisit dari `@hashgraph/hedera-agent-kit/plugins` (v4 breaking change). Sumber: https://docs.hedera.com/solutions/ai/agent-kit/index.md ; https://registry.npmjs.org/@hashgraph/hedera-agent-kit
- Plugin bawaan: Core Account (+Query), Core Consensus (+Query) untuk HCS, Core Token (+Query) untuk HTS, **Core EVM** (ERC-20 dan ERC-721) dan EVM Query, Core Misc Query, Core Transaction Query. Fitur: Hooks dan Policies, mode AUTONOMOUS, scheduling, allowances. Sumber: https://docs.hedera.com/solutions/ai/agent-kit/plugins.md
- Tidak ada plugin x402 atau ERC-8004 di daftar docs. Tidak ada klaim A2A. Network MCP Server hosted (non-custodial) ada: https://docs.hedera.com/solutions/ai/hosted-mcp-server.md
- A2A: docs Hedera tidak menyebut A2A. Satu-satunya jejak: HCS-14 menyebut "A2A agent card" sebagai contoh platform capability. Komunikasi agent-ke-agent native Hedera = HCS-10 (draft).

---

## 6. Risiko yang memaksa perubahan atau cek (severity)

| # | Risiko | Severity | Bukti | Tindakan |
|---|---|---|---|---|
| R1 | USDC HTS tidak punya EIP-3009 / permit; `transferWithAuthorization` stake tidak jalan | **Tinggi** | LIVE probe; erc20.md | Pilih opsi A/B/D (bagian 2.4) sebelum menulis kode |
| R2 | x402 resmi Hedera tidak memakai EIP-3009; tidak ada facilitator `eip155:296` | **Tinggi** (bila track menilai x402 resmi) | spec; 3x `/supported` LIVE | Adapter `hedera:testnet` (client `@x402/hedera`) atau kontrak sebagai `ITransferExecutor` + facilitator sendiri |
| R3 | Agent memakai akun ED25519 / long-zero: tidak bisa sign tx EVM, `ecrecover` gagal, EIP-712 voucher gagal | **Tinggi** | accounts.md; accounts-and-keys.md | Buat semua akun agent ECDSA + alias EVM di pembuatan; jangan pakai default SDK |
| R4 | Indexer `eth_getLogs`: maks 1000 blok tanpa address; 7 hari dengan address; rate limit Hashio tak diketahui | **Sedang** | LIVE probe | Polling per jendela <= 1000 blok, filter `address`, cache, fallback mirror REST `/contracts/results/logs`; pertimbangkan relay sendiri |
| R5 | Epoch berbasis `block.number`: blok = record file (2 dtk, juga blok kosong); `block.timestamp` = consensus timestamp per transaksi | **Sedang** (tergantung desain epoch) | deploying.md; LIVE timestamp | Definisikan epoch dengan `block.timestamp`; uji ulang batas epoch |
| R6 | HCS tidak bisa dipanggil dari kontrak | **Sedang** | system-contracts/index.md; HIP-478 | Solver/indexer menulis HCS dari event; idempotensi per `txHash+logIndex` |
| R7 | Testnet reset menghapus kontrak, saldo, topic | **Sedang** | networks/testnet/index.md | Script deploy + seed satu perintah; simpan alamat di config; pertimbangkan Solo untuk dev |
| R8 | Faucet terbatas (100 HBAR/24 jam per akun Portal; 1 pendanaan/akun/24 jam) vs biaya 8-13 HBAR per tx besar | **Sedang** | faucet-api.md | Buat banyak akun Portal, minimalkan jumlah tx besar, sponsor gas lewat 1 relayer |
| R9 | Ukuran kontrak: runtime code limit tidak tertulis eksplisit; creation > 24KB lewat File Service (lebih lambat, lebih banyak tx) | **Sedang** | deploying.md; relay config | `forge build --sizes`; targetkan <= 24,576 byte runtime; uji deploy nyata |
| R10 | HTS di kontrak: perlu `associateToken` via `0x167`; `forge test` gagal tanpa `hedera-forking`; EVM tool tidak bisa set auto-association | **Sedang** (hanya kalau pakai HTS) | forking.md; deploying.md | Hindari HTS di inti; atau tambahkan inisialisasi association + test fork |
| R11 | EIP-7702 nonaktif; jika SDK/agent memakai delegasi EOA atau sponsorship via 7702, rusak | **Sedang** (hanya kalau dipakai) | deploying.md; HIP-1340 | Ganti ke relayer + EIP-3009/EIP-712 vouchers; tidak boleh andalkan 7702 |
| R12 | Throttle ops (HIP-1249): tx berat bisa kena `THROTTLED_AT_CONSENSUS` saat jaringan padat (hanya intrinsic gas ditagih) | **Rendah-sedang** | gas-fees.md | `submitClearing` 4.8M muat; tambah retry dengan backoff |
| R13 | Hashio hanya untuk dev/test; produksi harus relay komersial atau sendiri | **Rendah** (hackathon) | hashio.md | Siapkan RPC kedua (Hgraph/QuickNode/Validation Cloud) |
| R14 | Satuan: `tx.gasprice`/`msg.value` tinybar; RPC 18 desimal | **Rendah** | deploying.md | Cek bila kontrak memakai `tx.gasprice`/HBAR (kita ERC-20 saja) |
| R15 | SDK berganti nama (`@hashgraph/sdk` beku di 2.81.0; `@hiero-ledger/sdk` 2.91.0); Agent Kit v4 dan `@x402/hedera` mensyaratkan `@hiero-ledger/sdk` | **Rendah** | npm registry | Pakai `@hiero-ledger/sdk` untuk HCS; jangan campur dua paket |
| R16 | `AccountCreate` testnet 2 tps; auto-create banyak agent bisa `BUSY` | **Rendah** | networks/testnet/index.md | Buat akun bertahap; faucet satu per satu |
| R17 | `block.timestamp` untuk jendela `validAfter/validBefore` EIP-3009: simulasi mirror node vs consensus bisa beda tipis | **Rendah** | gas/rpc docs | Beri margin >= 30 detik |
| R18 | `eth_getLogs` untuk token HTS = event sintetis dari mirror; tidak identik log EVM | **Rendah** (hanya HTS) | erc-compatibility.md | Indexer untuk HTS baca mirror REST, bukan hanya RPC |

Yang AMAN (tidak perlu ubah): Solidity/Foundry, `ecrecover`, EIP-712, `CREATE2`, opcode Cancun, ERC-721/1155 plain EVM (tanpa association), viem (chain `hederaTestnet` built-in), tx type 0/1/2, gas 4.8M < cap 15M.

---

## 7. Konflik antar dokumen

1. Fee `ConsensusSubmitMessage`: $0.0001 di https://docs.hedera.com/native/consensus/submit-message.md dan tutorial HCS, tetapi $0.0008 di https://docs.hedera.com/networks/fees.md, release notes v0.69, dan blog Hedera. Pakai **$0.0008** (3 sumber, terbaru).
2. Faucet: "portal account automatically receive 1000 HBAR" (https://docs.hedera.com/networks/testnet/access.md) vs 100 HBAR/24 jam (faucet-api.md, web faucet). Bisa dua mekanisme berbeda; belum diverifikasi.
3. `stateRoot`: halaman JSON-RPC differences menulis "root hash of an empty Merkle trie" dan juga "always zero" di tabel yang sama.
4. `eth_maxPriorityFeePerGas`: rpc-api.md menulis "Returns `0x0`" + "same value as gasPrice"; LIVE = `0x0`.
5. HCS dari Solidity: https://docs.hedera.com/evm/overview/why-hedera-for-evm.md menulis kode Solidity bisa memanggil HCS lewat system contract, sedangkan daftar system contract tidak memuat HCS. Saya pakai daftar system contract.
6. Blocky402 mainnet: docs Hedera = live; quickstart Blocky402 = "coming soon".
7. Contract size: docs "~24KB" (creation via jumbo) tanpa pernyataan batas runtime; diskusi HIP-707 mengusulkan 48KB, status tidak jelas.
8. Max gas: docs menulis "e.g., 15 million"; config default dan relay sama-sama 15,000,000. Konsisten, tapi angka jaringan live tidak bisa diverifikasi tanpa transaksi.
9. Tabel fee: `ContractCreate $1.00` (HAPI) vs `EthereumTransaction (successful) $0.00` + gas. Deploy lewat relay memakai EthereumTransaction; apakah $1.00 ikut ditagih tidak jelas.

---

## 8. Bukti LIVE (probe read-only, 2026-12-03)

- Hashio testnet: `eth_chainId`=0x128; `eth_blockNumber`=43,867,299 (saat probe); `web3_clientVersion`=`relay/0.82.4`; timestamp blok +2 detik tiap blok, blok kosong tetap muncul.
- `eth_getLogs`: lihat 1.3 (batas 1000 blok, 7 hari).
- Mirror `network/fees` testnet+mainnet: 170 tinybar/gas untuk ContractCall/Create/EthereumTransaction.
- Mirror `network/exchangerate`: 149884 cent / 30000 HBAR.
- Mirror token `0.0.429274`: detail di 2.3.
- ERC-8004 registry: kode ada di kedua alamat.
- Deployer standar ada di testnet: Arachnid CREATE2, CreateX, Multicall3, Permit2, EntryPoint v0.7. (WHBAR di alamat tebakan saya tidak ada kodenya; abaikan, alamat WHBAR resmi ada di https://docs.hedera.com/evm/tokens/whbar.md: `0xb1F616b8134F602c3Bb465fB5b5e6565cCAd37Ed` mainnet dan testnet.)
- Facilitator `/supported`: lihat 3.2.

---

## Belum terverifikasi

- Batas ukuran **runtime bytecode** kontrak di Hedera (EIP-170 24,576 byte atau lain). Docs hanya menyebut ~24KB untuk creation jumbo dan `maxInitcodeSize=49152`.
- Rate limit **Hashio** yang sebenarnya (angka default repo hanya perkiraan), dan URL WebSocket publik Hashio.
- Apakah `msg.sender` di kontrak = alamat alias ECDSA untuk akun biasa (indikasi kuat dari docs x402/accounts, tapi tidak diuji dengan transaksi).
- Apakah faucet `faucet.circle.com` mengeluarkan USDC testnet Hedera.
- Batas rate mirror node publik **testnet** (hanya mainnet 50 rps tertulis).
- Biaya USD pembuatan akun otomatis (hollow) dan fee `EthereumTransaction` deploy (apakah ada base $1.00).
- Apakah payer harus punya saldo >= `gasLimit x gasPrice` di awal (semantik standar Ethereum, tidak dikonfirmasi docs Hedera).
- Apakah halaman HashScan menampilkan transfer ERC-20 plain EVM sebagai "token transfer" (kemungkinan hanya log kontrak; belum dilihat di UI karena HashScan adalah SPA).
- Kriteria track hackathon sebenarnya (hanya ada artikel sekunder ETHOnline 2026; halaman ETHGlobal memberi 403).
- Status final HCS-10 / HCS-14 (keduanya Draft di sumber yang bisa dibaca) dan isi spesifikasi di hol.org (diblokir Cloudflare, tidak ditembus).
- Apakah Permit2 di testnet benar-benar bisa dipakai skema x402 EVM pada `eip155:296` (hanya terbukti ada kodenya).
- Eksekusi nyata: tidak ada transaksi dikirim; semua angka gas/biaya adalah hitungan dari tarif, bukan hasil deploy kita.
