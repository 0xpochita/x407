# ETHGlobal Agentic Markets: riset semua hadiah

Tanggal fetch: Thu Dec 3 06:22 UTC 2026 (`date -u` saat mulai; pembacaan halaman beberapa menit sesudahnya, 2026-12-03).

Cara baca: WebFetch dan browser bawaan kena Cloudflare (HTTP 403 + halaman "verify you are human"). Saya tidak mengklik/menyelesaikan CAPTCHA. Lewat ekstensi Chrome milik pengguna, tantangan Cloudflare lolos sendiri setelah menunggu ~8 detik (tanpa interaksi). Semua teks hadiah di bawah dibaca langsung dari halaman ETHGlobal itu. Tidak ada login, tidak ada submit form, tidak ada unduhan. Tautan dokumen sponsor dibaca satu level lewat WebFetch (ringkasan oleh model kecil, jadi detail teknis perlu dicek ulang di sumber sebelum dipakai).

Sumber utama: https://ethglobal.com/events/agenticmarkets/prizes
Halaman "Open page" tiap sponsor: https://ethglobal.com/events/agenticmarkets/prizes/{hedera,uniswap-foundation,ens,tachi,particlecs}. Hanya halaman Hedera yang saya buka dan bandingkan: isinya sama dengan akordeon di halaman /prizes. Empat lainnya tidak dibuka satu per satu.

## 1. Daftar hadiah (terkonfirmasi: ada 6, bukan 5)

Header halaman: "6 Prizes". Satu hadiah BARU di luar daftar yang diketahui: **ParticleCS $1,750**.

| Hadiah | Jumlah | Catatan |
|---|---|---|
| Agentic Markets Finalist | per orang, sesuai ukuran tim | top 10 tim |
| Hedera | $15,000 | 3 track: Built on Hedera $1,000 (khusus Continuity Track), Most Profitable Agent $7,000, Smartest DeFi Agent $7,000 |
| Uniswap Foundation | $5,000 | Build with Uniswap $3,000 + Build with Uniswap $2,000 (khusus Continuity Track) |
| ENS | $5,000 | 1 hadiah: Best Integration of AI Agents with ENSv2, 4 tempat |
| Tachi | $1,750 | 1 hadiah: Best Agentic App on Bitcoin with Tachi, 3 tempat |
| ParticleCS | $1,750 | 1 hadiah: Best Governed Agentic App with Bloxchain Protocol, 3 tempat |

Halaman overview event menulis "$50,000 Available in prizes" untuk sponsor Hedera+Uniswap+ENS+Tachi+ParticleCS. Jumlah sponsor itu hanya $28,500; selisih $21,500 tidak dijelaskan di halaman (belum terverifikasi dari mana angka $50,000).

## 2. Aturan event yang berlaku ke semua hadiah

Sumber: https://ethglobal.com/events/agenticmarkets/info/details , /info/start , dan /events/agenticmarkets

- Jadwal event: 3-10 Desember 2026, hackathon async (overview). Zona waktu tampilan jadwal tidak jelas (lihat bagian 10).
- **Batas submit: Minggu 6 Desember 2026 pukul 12:00 EST** (= 17:00 UTC = Senin 7 Desember 00:00 WIB; konversi saya sendiri). Telat tidak diterima.
- Submit lewat Hacker Dashboard: judul, deskripsi, link repo.
- Video demo wajib 2-4 menit (ditolak otomatis bila di luar 2-4 menit; minimal 720p; jangan dipercepat; jangan pakai musik+teks sebagai pengganti suara; jangan rekam pakai HP; jangan pakai text-to-speech/AI voiceover; intro maksimal ~20 detik). Catatan: beberapa sponsor menulis batas lain di prize-nya (Hedera: maksimal 5 menit; ParticleCS: 2-4 menit). Aman ikuti 2-4 menit.
- **Partner Prize**: di langkah terakhir form pilih **maksimal 3 Partner Prize**. Bila satu sponsor punya beberapa track, boleh ikut semua track itu dan tetap dihitung 1 Partner Prize. Untuk tiap partner prize, jelaskan cara pakai/integrasi tool mereka, beri feedback dan komentar. Pemilihan ini satu-satunya cara partner menilai proyek.
- Dua opsi submit: (1) "Finalist and Partner Prizes": presentasi ke juri sesi Finalist, partner menilai async; (2) "Partner Prizes Only".
- Track:
  - **Classic (From Scratch)**: semua kerja harus mulai SETELAH hackathon dimulai. Kode/desain/aset spesifik proyek sebelumnya dilarang (kecuali library publik/starter kit). Proyek yang dibuat sebelum event boleh ikut tetapi **tidak memenuhi syarat partner prize maupun kategori Finalist**.
  - **Continuity: Extend Open Source / Ship a Feature**: boleh pakai codebase yang sudah ada sesuai aturan track. Wajib dokumentasi jelas mana yang lama, plus fitur/fungsi baru yang dibuat selama hackathon. "Eligibility for partner prizes may vary by event and partner" (jadi kelayakan hadiah partner untuk Continuity beda per partner; Hedera "Built on Hedera" dan Uniswap $2,000 eksplisit khusus Continuity).
  - Track overview: Extend Open Source = bawa repo OSS yang kamu pegang atau perluas OSS; Ship a Feature = bangun satu fitur baru di atas produk existing (private) lalu rilis open source.
  - Link "Continuity Track participants" di prize page menuju tweet https://x.com/ETHGlobal/status/2056399209767866682 (tidak bisa dibaca: HTTP 402).
- Version control: commit tersebar. Submission dengan satu commit besar atau tanpa riwayat bisa didiskualifikasi. Sertakan repo/Figma yang membuktikan kerja dilakukan saat hackathon; bedakan jelas yang baru vs yang dipakai ulang.
- AI tools: umumnya boleh, tapi wajib dokumentasi di submission bagian mana (file/kode/aset) yang dibuat/dibantu AI. AI harus membantu, bukan membuat seluruh proyek (proyek yang sepenuhnya dari AI tanpa kontribusi tim bisa tidak layak partner prize/finalist). Spec-driven (OpenSpec, Kiro, spec-kit) boleh, tapi semua file spec, prompt, dan artefak perencanaan WAJIB masuk repo submission.
- Syarat ikut: stake sedikit ETH lewat Hacker Dashboard (dikembalikan setelah submit, dalam ~4 minggu), gabung Discord event, tim 1-5 orang, tiap anggota diterima dan stake sendiri.
- Kriteria juri (5): Technicality, Originality, Practicality (selesai/berfungsi, bisa dipakai target pengguna hari ini), Usability (UI/UX/DX), WOW Factor.

## 3. Agentic Markets Finalist (top 10 tim)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#finalist-prizes ; cara pemilihan dari https://ethglobal.com/events/agenticmarkets/info/details

**Hadiah** (per orang, tergantung ukuran tim; jika proyek jadi finalis, tiap anggota tim dapat):

| Ukuran tim | Hadiah per orang | Travel per orang |
|---|---|---|
| Solo | 250 USDC | tidak ada |
| 2 orang | 250 USDC | 250 USDC |
| 3-5 orang | 1,000 USDC | 500 USDC |

Travel reimbursement bisa dipakai untuk satu hackathon ETHGlobal in-person dalam 365 hari.

**Finalist Pack** (semua finalis, tanpa melihat ukuran tim): diskon $828 untuk ETHGlobal Plus (lewat checkout Stripe); hoodie edisi finalis (dikirim ke seluruh dunia); kredit AWS $10,000 (ikuti eg.to/how-to-aws dan pakai OrgID dari kupon; disediakan AWS).

**Cara finalis dipilih** (dari halaman Rules/Judging; tidak ada teks eksplisit "top 10 dipilih dengan cara X"):
1. Pada submit, pilih opsi "Finalist and Partner Prizes" (bukan "Partner Prizes Only").
2. Syarat kelayakan: track Classic dengan kerja dimulai setelah event (proyek buatan sebelum event tidak masuk kategori Finalist). Proyek yang hampir seluruhnya dibuat AI tanpa kontribusi tim bisa tidak dipertimbangkan.
3. Untuk event async, ada dua ronde. Ronde 1 async untuk menyaring; "typically, only the top 20% of projects" lanjut ke live judging. Kriteria kedua ronde sama (5 kriteria di atas). Hasil ronde 1 tidak memengaruhi kelayakan partner prize dan partner tidak melihatnya.
4. Ronde 2 = live judging: tiap tim presentasi 7 menit (4 menit demo + 3 menit Q&A). Info sesi muncul di Hacker Dashboard; hari-H masuk green room lalu ruang juri. Pertanyaan umum: inspirasi, tool yang dipakai dan alasannya, tantangan dan solusinya.
5. Tidak ditulis eksplisit: bagaimana 10 finalis diambil dari yang lolos live judging, dan apakah "finalis" sama dengan peserta live judging. Lihat bagian 10.
6. ETHGlobal juga menulis: di sebagian besar event async, mayoritas hadiah dibayar ke proyek yang TIDAK lanjut ke live judging (maksudnya hadiah partner).

## 4. Hedera ($15,000)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#hedera dan https://ethglobal.com/events/agenticmarkets/prizes/hedera ; situs sponsor hedera.com ; X @hedera.

Tentang: EVM chain dengan SDK JS/Java/Python/Rust/Go/Swift (dan Solidity); basis kode open source (Project Hiero) dikelola Linux Foundation Decentralized Trust; hashgraph consensus 10,000+ TPS, finality 3 detik, fee dalam USD, aBFT; dikelola council institusi.

### 4a. Built on Hedera ($1,000) (khusus Continuity Track)

- Pembagian: dibagi rata di antara semua proyek yang memenuhi syarat (tidak ada tempat 1/2/3).
- Apa yang dibangun: proyek yang sudah pernah dibangun di Hedera dan dihidupkan kembali ("move forward, not resubmitted").
- Syarat (Qualification Requirements):
  - Proyek harus pernah dibuat untuk hackathon sebelumnya atau sudah ada dalam bentuk tertentu di Hedera.
  - Tunjukkan pekerjaan baru yang substansial selama event: fitur baru, layanan Hedera baru yang diintegrasikan, atau perubahan arsitektur besar. Polish dan bug fix saja tidak memenuhi syarat.
  - Repo GitHub publik dengan README yang memisahkan jelas yang sudah ada vs yang baru, idealnya dengan riwayat commit atau diff sebagai bukti.
  - Video demo maksimal 5 menit, fokus pada pekerjaan baru.
- Extra points: bukti pengguna nyata, traksi, atau deployment di luar demo; layanan Hedera baru yang belum ada di build awal; roadmap jelas pasca hackathon.
- Tautan di halaman: Hedera Discord https://hedera.com/discord ; code snippets https://github.com/hedera-dev/hedera-code-snippets ; code repo https://docs.hedera.com/solutions/tools/code-repo ; developer tooling https://hedera.com/developer-tooling/ ; docs https://docs.hedera.com/ ; start building https://hedera.com/start-building/

### 4b. Most Profitable Agent ($7,000)

- Tempat: 1st $4,000, 2nd $2,000, 3rd $1,000.
- Apa yang dibangun: agent di Hedera yang "membayar dirinya sendiri". Harus menghasilkan uang dari counterparty nyata, membayar sendiri inference, data, dan compute, dan terus jalan tanpa di-top-up pembuatnya. Agent dengan pembukuan paling sehat menang.
- Ide: Service agent (jual inference/riset/data di balik x402 dan bayar biaya model dari pendapatan); Subcontracting agent (ambil job, sewa agent lain untuk sebagian, ambil margin); Market agent (market making token HTS, biaya dari spread); Adaptive agent (naikkan harga, potong pengeluaran, atau shutdown halus sesuai saldo).
- Syarat:
  - Agent punya akun Hedera sendiri yang sekaligus menerima dan membayar: minimal satu pembayaran masuk untuk pekerjaan yang dilakukan, dan membayar minimal satu input miliknya sendiri.
  - Ledger pendapatan dan biaya untuk periode demo, transaksi dapat dilihat di HashScan.
  - Pendapatan harus dari counterparty selain pembuat. Pembayaran dari wallet sendiri tidak dihitung.
  - Repo GitHub publik; README mencakup setup, arsitektur, dan model ekonomi.
  - Video demo maksimal 5 menit yang menunjukkan agent earn dan spend.
- Extra points: jalan di mainnet dengan revenue nyata (sekecil apa pun); menerima bayaran dari agent tim lain selama hackathon; ledger revenue/biaya dipublikasikan di HCS; bisa ditemukan agent lain lewat UCP atau direktori (UCP tidak dijelaskan di halaman); identitas agent on-chain pakai ERC-8004 atau HCS-14.
- Tautan: Discord https://hedera.com/discord ; Scaffold HBAR https://docs.hedera.com/solutions/tools/scaffold-hbar ; Hedera Skills https://github.com/hedera-dev/hedera-skills ; docs https://docs.hedera.com/ ; Hedera Agent Kit https://github.com/hashgraph/hedera-agent-kit-js ; Blocky402 facilitator https://blocky402.com/

### 4c. Smartest DeFi Agent ($7,000)

- Tempat: 1st $4,000, 2nd $2,000, 3rd $1,000.
- Apa yang dibangun: AI agent yang "berpikir sendiri" di Hedera, bukan sekadar ikut aturan. Boleh bangun protokol sendiri, colok ke protokol existing, atau mulai dari template. Dinilai dari seberapa cerdas dan berguna agent, bukan seberapa besar profit (itu urusan Most Profitable Agent).
- Ide: News trader (baca headline, trade posisi YES/NO di prediction market); Liquidation guardian (awasi posisi leverage, top up collateral sebelum likuidasi); Smart DCA (pembelian berkala dengan ukuran sesuai harga/volatilitas); Order manager (taruh/geser/batalkan limit order di SaucerSwap); Treasury agent (usulkan langkah untuk disetujui multisig lalu eksekusi setelah ditandatangani).
- Syarat:
  - AI agent yang memutuskan dan mengeksekusi minimal satu aksi DeFi di Hedera testnet atau mainnet (contoh: trade, order, deposit, repayment, vote).
  - Repo GitHub publik; README mencakup setup, arsitektur, dan cara agent mengambil keputusan.
  - Video demo maksimal 5 menit yang menunjukkan agent membuat keputusan dan bertindak.
- Extra points: bereaksi pada data live (harga oracle, berita, event on-chain); guardrail seperti batas pengeluaran atau persetujuan manusia untuk langkah besar; audit trail keputusan di HCS; beberapa agent berkoordinasi atau bersaing; bayar data sendiri lewat x402; identitas on-chain ERC-8004 atau HCS-14.
- Tautan: Scaffold HBAR https://docs.hedera.com/solutions/tools/scaffold-hbar ; Discord https://hedera.com/discord ; docs https://docs.hedera.com/

### 4d. Isi tautan Hedera (satu level, ringkas)

- Scaffold HBAR (docs.hedera.com/solutions/tools/scaffold-hbar): CLI `npx scaffold-hbar@latest` (Node 22.x). Monorepo Solidity (Hardhat/Foundry) + Next.js (RainbowKit/wagmi/viem), Hashio RPC. Template: blank, hedera-demo (HTS/HCS/Mirror), payments-scheduler (Schedule Service/DCA), cross-chain-dca (Axelar + Uniswap v3 di Sepolia), bridge, oracles (Chainlink/Supra/Pyth), tokenize-subscriptions, **x402-pay-per-use** (HashPack + MinIO). Faucet testnet: portal.hedera.com; explorer hashscan.io.
- Hedera Skills (github.com/hedera-dev/hedera-skills): marketplace plugin untuk agent coding. Install Claude Code: `/plugin marketplace add hedera-dev/hedera-skills`. Plugin: agent-kit-plugin, system-contracts (HTS/HSS), oracles, cross-chain, native-services-js (termasuk pola pembayaran x402 HBAR), hackathon-helper (PRD generator + validasi submission terhadap kriteria juri), hedera-harness, dev-intelligence.
- Hedera Agent Kit JS (github.com/hashgraph/hedera-agent-kit-js): toolkit agent Hedera (core `@hashgraph/hedera-agent-kit`, adapter LangChain, Vercel AI SDK, ElizaOS, MCP, Google ADK, scaffold `create-hedera-agent`). Tool: transfer HBAR, HCS topic/message, token fungible/NFT + airdrop, query. Hooks/policies (contoh audit trail HCS, limit penerima). Empat mode eksekusi (autonomous, return bytes untuk signing eksternal, dst). README tidak menyebut x402/ERC-8004/HCS-14.
- Blocky402 (blocky402.com): fasilitator x402 open-source MIT, self-hostable. Client Hedera pakai `@x402/fetch`, `@x402/core`, `@x402/hedera`; env `HEDERA_ACCOUNT_ID`, `HEDERA_PRIVATE_KEY`, `HEDERA_NETWORK` (default `hedera:testnet`). HBAR bukan asset default (harus di-allow eksplisit, asset `0.0.0`, dengan cap per pembayaran). Hosted testnet: Polygon Amoy, Solana Devnet, Hedera Testnet; hosted mainnet: Hedera Mainnet. Repo: github.com/blockydevs/blocky402.
- Code snippets (github.com/hedera-dev/hedera-code-snippets): contoh pendek HTS, NFT, akun/key, kontrak, system contracts, HCS, JSON-RPC relay, file service.
- Start building (hedera.com/start-building): jalur SDK vs EVM, quickstart (akun+HBAR, token HTS, topic HCS, ERC-20), Portal/Faucet, Mirror Node REST API, HashScan, kursus "Building on Hedera".
- Docs (docs.hedera.com): Learn, EVM, Native SDKs, Solutions (termasuk AI agents), Reference; Hedera AI Studio; Docs MCP Server (docs.hedera.com/learn/getting-started/mcp-setup).
- Tidak dibaca satu level: developer tooling (hedera.com/developer-tooling/), code-repo (docs.hedera.com/solutions/tools/code-repo), Discord.
- Catatan keamanan: dua halaman (Scaffold HBAR, docs.hedera.com) memuat blok "Agent Instructions" untuk agent AI; saya abaikan, bukan bagian tugas.

## 5. Uniswap Foundation ($5,000)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation ; sponsor uniswapfoundation.org ; X @uniswapfnd.

Tentang: protokol DEX; ekosistem v2/v3/v4, developer tools, API, dan infrastruktur seperti Unichain; developer membangun di atas likuiditas bersama yang permissionless.

### 5a. Build with Uniswap ($3,000)

- Tempat: 1st $1,500, 2nd $1,000, 3rd $500.
- Apa yang dibangun: bangun di atas atau integrasikan bagian mana pun dari stack Uniswap: Uniswap API, AMM (v2, v3, atau v4), CCA (singkatan tidak dijelaskan di halaman), atau protokol Uniswap lain. Termasuk v4 hooks baru, ekstensi atau perbaikan untuk repo resmi Uniswap, serta tooling atau solusi untuk ekosistem yang lebih luas.
- Syarat: repo GitHub publik dengan kode open-source, file `FEEDBACK.md`, dan submission lengkap ke **Uniswap Developer Feedback Form** (https://developers.uniswap.org/hackathon-feedback) yang menyertakan link ke FEEDBACK.md. Submission tanpa itu akan ditinjau dan diaudit sebelum pemenang ditetapkan. README harus jelas menunjuk kontrak dan baris kode yang relevan agar integrasi bisa diverifikasi.
- Extra points / ide: tidak ada di halaman.

### 5b. Build with Uniswap ($2,000) (khusus Continuity Track)

- Tempat: 1st $1,000, 2nd $1,000.
- Deskripsi dan syarat identik dengan 5a (teks sama persis di halaman).
- Hadiah ini baru dibanding daftar yang kamu beri (kamu hanya menyebut Uniswap $5,000 total).

### 5c. Isi tautan Uniswap

- Feedback form (developers.uniswap.org/hackathon-feedback): form 20 kolom: nama, email*, Telegram handle*, hackathon mana, apakah proyek selesai, apa yang dibangun, apakah proyek AI/agentic, apakah integrasi Uniswap berhasil, berapa lama integrasi pertama, blocker terbesar, bagian tersulit membangun agentic app di Uniswap, rating dokumentasi (1-5), rating support (1-5), rencana lanjut, jenis support yang dipakai, saran, izin follow-up, persetujuan Terms/Privacy Uniswap Labs. Halaman ini tidak menyebut FEEDBACK.md atau kelayakan hadiah. Tidak saya isi.
- Portal developer (developers.uniswap.org): Uniswap API (Trading API), dokumen v4 (hooks)/v3/v2, Permit2, Universal Router, Liquidity Launchpad, UniswapX filler, SDK TypeScript v4, Uniswap AI skills (`npx skills add uniswap/uniswap-ai`), Unichain, deployments. Halaman utama tidak menyebut CCA maupun halaman hackathon.
- Tidak ada link docs khusus lain di halaman prize; tidak ada link workshop di halaman prize (workshop ada di jadwal, bagian 9).

## 6. ENS ($5,000)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#ens ; sponsor ens.domains ; X @ensdomains.

Tentang: ENS = penunjuk universal (nama seperti yourname.eth ke alamat, profil on-chain, lintas app/chain/wallet). Dipakai untuk identitas, situs terdesentralisasi, dan ekosistem subname. Untuk AI agent: nama, reputasi, dan tempat untuk ditemukan.

### 6a. Best Integration of AI Agents with ENSv2 ($5,000)

- Tempat: 1st $2,000, 2nd $1,500, 3rd $1,000, 4th $500.
- Apa yang dibangun: proyek fungsional di mana ENSv2 memberi agent sebuah nama yang bisa ditemukan, diverifikasi, dan dibayar orang lain. Fokus pada agent yang membayar dirinya sendiri, trading on-chain, dan saling bicara. Arah yang disebut di halaman:
  - Kelola armada agent sebagai subtree namespace (spawn agent baru di bawahnya, atau evolutionary loop yang memangkas agent lemah lalu menumbuhkan armada lagi).
  - Enhanced Access Control: delegasikan hak edit record tertentu pada nama ke agent, atau biarkan agent saling berbagi hak.
  - Publikasikan apa yang dilakukan agent dan cara menjangkaunya lewat MCP atau A2A.
  - Tautkan nama agent ke entri di onchain agent registry.
  - Daftar akun yang dioperasikan agent beserta consent bertanda tangan tiap akun.
  - Nyatakan aset dan chain yang diutamakan untuk pembayaran.
- Syarat (Qualification Requirements):
  - Harus jelas bagaimana ENS memperbaiki identitas atau discoverability agent, bukan sekadar hiasan kosmetik.
  - Nama agent harus terdaftar di **Sepolia atau Mainnet** dan bisa di-resolve; Mainnet mendapat bonus poin.
  - Demo harus fungsional: tidak boleh ada nilai yang di-hard-code.
  - Submit dengan link **live demo yang berfungsi**; video saja tidak memenuhi syarat.
- Extra points: Mainnet (disebut bonus). Tidak ada daftar "extra points" lain.
- Tautan di halaman:
  - AI Agent Registry ENS Name Verification (ENSIP-25) https://docs.ens.domains/ensip/25
  - Agent Text Records (ENSIP-26) https://docs.ens.domains/ensip/26
  - ENS Name Owned Accounts (ENSIP-28) https://docs.ens.domains/ensip/28
  - Payment Preferences (ENSIP-31) https://docs.ens.domains/ensip/31
  - ENSv2 docs https://docs.ens.domains/ensv2/overview
  - Agent-native CLI https://github.com/ensdomains/ens-cli
  - Building with AI https://docs.ens.domains/building-with-ai/

### 6b. Isi tautan ENS (satu level)

- ENSIP-25 (draft): key text record `agent-registration[<registry>][<agentId>]`, registry dalam format ERC-7930 interoperable address; nilai non-kosong = atestasi pemilik nama bahwa nama itu ditautkan ke entri registry (mis. ERC-8004). Verifikasi tanpa upgrade resolver.
- ENSIP-26 (draft): dua key text record: `agent-context` (titik masuk: deskripsi + cara interaksi, format bebas) dan `agent-endpoint[<protocol>]` (URL; protokol standar `mcp`, `a2a`, `web`).
- ENSIP-28 (draft): `accounts[<chain-id>]` pada node nama (alamat sebagai kata 32-byte berurutan), opsional `accounts-chains`; bukti per akun di `accounts[<chain-id>][<account>]` = `abi.encode(uint256 expiresAt, bytes signature)`; consent EIP-712 ("ENS Name Owned Accounts" v1), kedaluwarsa maksimal 2 tahun; verifikasi ERC-1271 untuk akun berkode atau `ecrecover`. Akun terverifikasi bukan alamat pembayaran.
- ENSIP-31 (draft): key `payment-preference` (data record ENSIP-24), berisi entri ERC-7930 (token+chain, atau native dengan target kosong); urutan entri aset yang sama = preferensi chain; entri cacat membuat seluruh record diabaikan.
- ENSv2 overview: registry hierarkis (subregistry per nama), Enhanced Access Control (berbasis peran, menggantikan fuse ENSv1), resolver per akun dengan izin per record, grace period 28 hari (dulu 90). Alamat kontrak ENSv2 untuk Mainnet dan Sepolia ada di halaman Deployments (docs.ens.domains/learn/deployments). Panduan lanjutan: registry-hierarchy, enhanced-access-control, permissioned-registry, permissioned-resolver, eth-registrar, tutorial-contract-developers, subnames, migration.
- ens-cli (github.com/ensdomains/ens-cli): CLI "agent-native", **not production-ready**/preview. Install: `npm install -g "https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main"` (tidak di npm). Perintah: `ens get ...`, `ens register commit/reveal`, `ens set address|text|contenthash|batch|name`, `ens subname create`, renew, resolver, migrasi v1 ke v2. Operasi tulis tidak mengirim transaksi; mengeluarkan calldata JSON untuk ditandatangani. Default mainnet; Sepolia dengan `--chain sepolia`. Fitur agent: `ens --llms`, mode MCP (`ens --mcp`), `ens skills add`.
- Building with AI (docs.ens.domains/building-with-ai/): `/llms.txt` dan `/llms-full.txt`, Context7 MCP, dua MCP komunitas (gskril/ethereum-mcp, thenamespace/ens-mcp), grup Telegram ENS Developers.

## 7. Tachi ($1,750)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#tachi ; sponsor tachibtc.com ; X @tachi_btc.

Tentang: "agentic execution layer" untuk Bitcoin; programmability smart contract pada BTC native self-custodial tanpa bridge/wrapper/sidechain. Ditenagai TAURUS (vault Bitcoin-native), SatVM (eksekusi EVM), dan primitif verifikasi kriptografis (HATs dan RIPs). Builder bisa pakai Remix IDE di Tachi untuk Solidity, EVM SDK untuk DeFi dan aplikasi AI, dan MCP server untuk pengembangan dibantu AI serta agent otonom.

### 7a. Best Agentic App on Bitcoin with Tachi ($1,750)

- Tempat: 1st $1,000, 2nd $500, 3rd $250.
- Apa yang dibangun: aplikasi EVM di Bitcoin dengan Tachi di mana AI agent menemukan layanan, bertransaksi, dan bertindak dengan safeguard yang bisa diverifikasi. **Deploy smart contract memakai Tachi di Bitcoin Signet dan tunjukkan alur E2E yang berfungsi.** Boleh pakai ide di bawah atau irisan AI + DeFi + Bitcoin lain yang menarik.
- Syarat: halaman prize tidak punya bagian "Qualification Requirements" terpisah. Syarat tertulis hanya: deploy smart contract lewat Tachi di Bitcoin **Signet** dan demonstrasikan alur E2E yang berfungsi.
- Inspirasi (ditulis di halaman):
  1. **A2A payments: x402 di Tachi.** Agent membayar agent/API lain untuk layanan seperti data pasar, analisis risiko, atau rekomendasi eksekusi. Contoh: agent meminta sinyal risiko BTC, menerima HTTP 402 payment request, membayar dengan ERC-20 tes, lalu menerima respons. Stretch: batas pengeluaran, kwitansi pembayaran, penagihan berbasis penggunaan.
  2. **Discover & hire agents: ERC-8004.** Marketplace untuk menemukan, menilai, dan menyewa agent (riset, monitoring portofolio, analisis risiko). Contoh: daftarkan dua agent, temukan satu lewat kapabilitas, panggil layanannya, catat feedback. Stretch: escrow test-token ala ERC-8183 dengan evaluator yang ditunjuk untuk menyetujui/menolak pekerjaan.
  3. **Guarded agentic DeFi.** Agent mengusulkan atau mengeksekusi aksi DeFi dalam batasan user. Contoh: agent memantau vault/lending mock dan mengusulkan rebalance; kontrak Tachi menolak aksi di luar batas pengeluaran atau target yang diizinkan. Tunjukkan satu aksi yang diizinkan dan satu yang ditolak. Stretch: bukti independen untuk output/keputusan model (zkML opsional).
- Extra points: tidak ada daftar bernama; hanya "stretch goals" di atas.
- Tautan di halaman: Tachi Docs https://docs.tachibtc.com/evm ; Telegram https://t.me/+hyoDQk1mUxxjMTgy ; Remix IDE https://remix.tachibtc.com/ ; Tachi MCP https://mcp-signet.tachibtc.com/ ; Signet Faucet https://faucet.tachibtc.com/signet ; npm https://www.npmjs.com/org/tachibtc ; Signet Explorer https://signet.tachibtcscan.com/ ; TAURUS Vault https://vault.tachibtc.com/ ; ekstensi browser TAURUS Vault (Chrome Web Store).

### 7b. Isi tautan Tachi (satu level)

- Docs EVM (docs.tachibtc.com/evm): RPC Signet `https://rpc-signet.tachibtc.com`; chain ID `0x54434849`; aturan EVM Cancun (compile Solidity dengan `evmVersion: "cancun"`, belum Prague); gas dalam sats dari VTXO, gas price dalam millisats/gas, minimum 1, batas 1,000,000 gas per transaksi; contoh kontrak Counter; paket `@tachibtc/tachi-sdk-ts` (TypeScript) dan `github.com/tachibtc/tachi-sdk-go`. Sub-halaman: Getting Started, First VTXO in 30 Minutes, Tutorial: Build Your First App (juga alur deposit sats di signet), API/RPC Reference, Taurus Vault Core. Docs EVM tidak menjelaskan faucet (tautan faucet ada di halaman prize).
- Tachi MCP (mcp-signet.tachibtc.com): server MCP hosted, 52 tool (query akun/jaringan, finality/proof, vault/watchtower, SatVM/token, tool tulis untuk pembayaran/kontrak/transfer token/vault/jadwal). Endpoint Streamable HTTP dengan bearer token: Signet `https://mcp-signet.tachibtc.com/mcp`, Regtest `https://mcp-regtest.tachibtc.com/mcp`. Token diminta lewat situs dan disetujui operator. Setiap aksi tulis butuh persetujuan di ekstensi Taurus Vault. Batas default: 120 tool call/menit/token, 100,000 sats per pembayaran, 1,000,000 sats per akun per 24 jam. Hanya jaringan tes (mainnet belum ada).
- Remix IDE (remix.tachibtc.com), Faucet (faucet.tachibtc.com/signet), npm org, explorer, TAURUS Vault: halaman berbasis JS, fetch hanya mengembalikan judul; isi tidak terverifikasi (apakah faucet butuh login/batas berapa tidak diketahui).

## 8. ParticleCS ($1,750) (hadiah baru, tidak ada di daftar awal)

Sumber: https://ethglobal.com/events/agenticmarkets/prizes#particlecs ; sponsor particlecs.com ; X @particle_cs.

Tentang: Bloxchain Protocol (Particle CS) = akun terkelola yang dapat diprogram dengan guardrail on-chain untuk agent dan tim: siapa boleh bertindak, kontrak/aksi apa yang diizinkan, dan apa yang harus menunggu review sebelum settlement. Memakai kontrak open source (`@bloxchain/contracts`) dan SDK TypeScript (`@bloxchain/sdk`), akun smart non-custodial, aturan eksekusi runtime on-chain, kompatibel dengan wallet atau stack agent apa pun.

### 8a. Best Governed Agentic App with Bloxchain Protocol ($1,750)

- Tempat: 1st $1,000, 2nd $500, 3rd $250.
- Apa yang dibangun: aplikasi agentic di Bloxchain Protocol di mana agent, sistem otomatis, atau manusia berbagi otoritas di bawah guardrail on-chain. Lebih dari satu bot dengan satu key atau cek off-chain yang bisa dilewati. Motto halaman: "Several actors. One or many Accounts. Rules enforced on-chain."
- Arah yang dieksplorasi: Multi-actor Accounts (pecah izin antar agent/cek otomatis/manusia); Coordinated Account fleets (beberapa Account terkelola bekerja sama untuk treasury, market, layanan otonom); Review-before-settle flows (operasi rutin jalan di aturan pra-setuju, aksi sensitif menunggu ditinjau, disetujui, atau dibatalkan); Composable stacks (padukan guardrail Bloxchain dengan protokol DeFi, identitas agent, rail pembayaran). Memperluas kontrak Account bersifat opsional dan tidak wajib untuk menang.
- Syarat (Qualification Requirements):
  - Bangun dengan `@bloxchain/contracts` dan `@bloxchain/sdk` publik terbaru, memakai alamat deployment resmi saat ini.
  - Deploy di jaringan yang didukung resmi dengan minimal satu governed Account.
  - Repo GitHub publik (setup, arsitektur, dan link explorer/tx) dan video demo 2-4 menit yang menunjukkan aksi yang diizinkan DAN aksi yang ditolak, ditegakkan on-chain.
  - Lengkapi Bloxchain Builder Feedback Form dengan URL repo, dan catat bahwa sudah selesai di write-up submission.
- Extra points: tidak ada.
- Tautan: Feedback Form https://forms.gle/DKkTisEkeEeh7nay7 (Google Form, tidak diisi, tidak dibuka); docs https://docs.bloxchain.app/developers ; GitHub https://github.com/PracticalParticle/Bloxchain-Protocol ; alamat resmi https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json ; npm sdk https://www.npmjs.com/package/@bloxchain/sdk ; app https://bloxchain.app ; npm contracts https://www.npmjs.com/package/@bloxchain/contracts

### 8b. Isi tautan ParticleCS (satu level)

- Repo Bloxchain-Protocol: MPL-2.0; inti EngineBlox (state operasi: request, hold, review, approve/cancel); modul SecureOwnable, RuntimeRBAC, GuardController; inti `contracts/core/` diaudit (Nethermind NM_0828); `contracts/account/` BasicAccount, `contracts/factory/` BasicFactory (time-lock 1-90 hari, default 1 hari). Contoh di `contracts/examples/` hanya untuk belajar/lab. Buat Account: hosted di bloxchain.app, atau `npm run create-account` dengan `DEPLOY_PRIVATE_KEY` di `.env.deployment`. Install: `npm install @bloxchain/sdk @bloxchain/contracts viem` (Node >=18.20.5).
- Alamat resmi: 16 jaringan, katalog CreateX `createx-v1.1.0` (alamat sama di semua). Testnet: sepolia (11155111), base-sepolia, optimism-sepolia, arbitrum-sepolia, arc-testnet, robinhood-testnet. Mainnet: mainnet, base, arbitrum, optimism, polygon, bsc, avalanche, arc, robinhood, monad. Kontrak: EngineBlox, SecureOwnableDefinitions, RuntimeRBACDefinitions, GuardControllerDefinitions, BasicAccount, BasicFactory.
- Docs developer: halaman indeks; sub-halaman: developers.md, integration-surfaces.md, sdk-setup.md (+ sdk-core-patterns, configure-programmatically), deployment.md (+ production-readiness), for-ai-agents.md. SDK setup: viem PublicClient/WalletClient, tanpa API key Bloxchain, pin SDK dan contracts ke rilis Protocol yang sama; kelas `SecureOwnable`, `RuntimeRBAC`, `GuardController`, `BaseStateMachine`. For-ai-agents: llms.txt, endpoint MCP GitBook `/~gitbook/mcp`, agent menyiapkan meta-transaction bertanda tangan sebagai file `.bloxmeta.json` untuk diimpor dan disiarkan manusia; Account punya peran Owner, Broadcaster (1-3), Recovery; tiga jalur eksekusi (Delayed release, Signed approval, One signature; hanya Delayed release yang menegakkan time-lock); status "Beta".
- bloxchain.app dan npm sdk: tidak terbaca (403 / hanya judul).

## 9. Workshop dan jadwal (dari halaman overview)

Sumber: https://ethglobal.com/events/agenticmarkets . Zona waktu tampilan tidak terverifikasi (lihat bagian 10), jam di bawah mengikuti tampilan halaman.

- Rabu 2 Des 08:00pm (30 menit): Hedera x Claude Code: AI Skills for Hackathon Builders (Hedera, Jake Hall)
- Kamis 3 Des 12:00am: Deadline to Apply; 02:30am (30 mnt): 402 Reasons Your AI Agent Needs a Wallet (BuidlGuidl, Kevin Jones); 09:00pm (30 mnt): How to Navigate the Uniswap Stack (Uniswap, Angela Ocando); 10:00pm (1.5 jam): Idea Brainstorming & Team Formation (ETHGlobal)
- Jumat 4 Des 12:00am: Opening Ceremonies dan Hacking Begins; 01:30am (1.5 jam): Brainstorming & Team Formation; 10:00pm (30 mnt): ENSv2 - Identity for Apps, Agents & Beyond (ENS, Prem Makeig, Kevin Krone); 11:00pm (30 mnt): Don't Hand Agents the Master Key - Governed Accounts with Bloxchain (ParticleCS, Jacob Hanouna)
- Sabtu 5 Des 01:00am (2 jam): Project Feedback Session (ETHGlobal)
- Tab Schedule: Pre-Event Kam 26 Nov; Week 1 Rab 2 - Min 6 Des; Week 2 Sen 7 - Sel 8 Des; Post-Event Jum 11 Des.
- Tidak ada workshop Tachi di jadwal. Daftar juri/speaker/mentor di halaman: BuidlGuidl (Kevin Jones), Hedera (Jake Hall), Uniswap (Angela Ocando), ETHGlobal (Pascal Rüger, Kartik Talwar), ENS (Kevin Krone), Prem Makeig (Unruggable), ParticleCS (Jacob Hanouna), Göksu Alçınkaya (Poliviz), Julio Cruz (PerkOS). Tachi tidak muncul sebagai nama di daftar itu.

## 10. Belum ditemukan / belum terverifikasi

- Cara persis 10 finalis dipilih dari peserta live judging: tidak ditulis. Hanya ada: ronde 1 async menyaring, "typically, only the top 20%" lanjut ke live judging, lalu live judging 7 menit. Tidak ada kuota resmi (apakah live judging = 10 tim atau 10 tim dipilih dari kumpulan yang lebih besar) dan tidak ada tanggal live judging. Tanya mentor/ETHGlobal bila perlu.
- Asal angka "$50,000 Available in prizes" (jumlah sponsor $28,500): tidak dijelaskan.
- Zona waktu pada jadwal halaman overview: tidak diketahui (selector zona tidak menunjukkan pilihan aktif; kemungkinan zona lokal browser). Batas submit tertulis eksplisit 12:00 EST 6 Des, jadi pakai itu. Tanggal live judging/pengumuman pemenang tidak ditemukan.
- Isi tweet Continuity Track (x.com/ETHGlobal/status/2056399209767866682): HTTP 402, tidak terbaca. Aturan Continuity di atas hanya dari halaman Rules/Start.
- Singkatan "CCA" (Uniswap) dan "UCP" (Hedera): tidak didefinisikan di halaman prize, tidak ditebak.
- Uniswap: tidak ada daftar extra points atau ide di prize page; Tachi dan ParticleCS tidak ada daftar extra points; Tachi tidak punya bagian "Qualification Requirements" terpisah (hanya deskripsi + syarat deploy Signet).
- Halaman "Open page" untuk Uniswap, ENS, Tachi, ParticleCS tidak dibuka satu per satu (Hedera dicek: isi identik dengan akordeon /prizes).
- Tidak terbaca atau hanya judul: remix.tachibtc.com, faucet.tachibtc.com, bloxchain.app, npm @bloxchain/sdk (403), npm org tachibtc (403), vault.tachibtc.com, explorer, Chrome Web Store, Google Form ParticleCS, Hedera Discord, Telegram. Isi docs yang dirangkum bagian 4d, 5c, 6b, 7b, 8b berasal dari ringkasan WebFetch (model kecil); verifikasi ulang detail teknis (nama paket, versi, alamat) sebelum dipakai.
- Hedera: `developer-tooling` dan `code-repo` dan Hedera Docs MCP tidak dibaca lebih dalam.
- Aturan "up to 3 Partner Prizes": menurut halaman rules. Belum terverifikasi apakah dua prize Uniswap ($3,000 + $2,000) dihitung sebagai 1 Partner Prize (aturan umum: track berbeda dari satu partner = 1 pilihan; tidak ada penjelasan khusus untuk Uniswap).
- Apakah syarat "Qualification Requirements" yang tertulis sudah lengkap (misalnya aturan pembagian rata Built on Hedera): sesuai halaman saat fetch; halaman bisa berubah sebelum 6 Des.
