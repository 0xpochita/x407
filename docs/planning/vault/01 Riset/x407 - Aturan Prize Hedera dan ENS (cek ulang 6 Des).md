---
aliases:
  - "Aturan Prize Hedera dan ENS (cek ulang 6 Des)"
tags:
  - "x407"
  - "riset"
  - "rules"
created: "2026-12-05"
updated: "2026-12-05"
---

# x407 — Aturan ETHGlobal Agentic Markets, Prize Hedera & ENS (Cek Ulang)

Back to [[x407 Hub]]

**Tanggal & waktu akses langsung:** Sabtu, 5 Desember 2026 pukul 22:36–22:42 WIB (`15:36–15:42 UTC`, diverifikasi via `date`).
**Metode akses:** Pembacaan langsung halaman publik `ethglobal.com` melalui browser (tanpa login, tanpa submit form apa pun, tanpa mengklik/membypass tantangan Cloudflare) dan `curl` ke tautan dokumentasi sponsor (`docs.ens.domains`, `blocky402.com`, `github.com/hedera-dev/hedera-skills`, `github.com/ensdomains/ens-cli`).

---

## 1. Aturan Umum ETHGlobal Agentic Markets

### 1.1 Gambaran Event, Track & Batas SDK
- **Sumber:** `https://ethglobal.com/events/agenticmarkets` (diakses 2026-12-05 22:36 WIB)
- **Kutipan:**
  - `"December 3 – 10, 2026 · Async hackathon"`
  - `"Before (classic): team_size: 1–5, starting_point: empty repo only, existing_code: not allowed, sponsor_sdks: up to three"`
  - `"After (Agentic Markets): team_size: 1–5, starting_point: any repo you bring, existing_code: welcomed, sponsor_sdks: up to three"`
  - Track 01 — **Classic / From Scratch:** `"Show up. Type git init . Ship by Sunday. The hackathon you already know. starting_point → empty"`
  - Track 02 — **Extend Open Source:** `"Bring a repo you already maintain or extend existing OSS and ship what you've been wanting. starting_point → your-oss-repo"`
  - Track 03 — **Ship a Feature:** `"Build one new feature on top of existing product it during the event — ship it as open source. starting_point → private → public"`

### 1.2 Deadline, Submission, Video Demo, AI Attribution & Judging
- **Sumber:** `https://ethglobal.com/events/agenticmarkets/info/details` (diakses 2026-12-05 22:38 WIB)
- **Kutipan syarat & format wajib:**
  - **Deadline:** `"All projects must be submitted by Sunday, December 6th 2026 at 12:00 pm EST. Late submissions won't be accepted, so be sure to plan ahead!"` (12:00 PM EST = 17:00 UTC = **Senin, 7 Desember 2026 pukul 00:00 WIB**).
  - **Cara Submit:** `"Head over to your Hacker Dashboard to submit your project. You'll fill out the form with essential details like your project title, description, and a link to your repository."`
  - **Opsi Kategori Submit:**
    1. `"Finalist and Partner Prizes"` — presentasi ke juri di sesi Finalist judging; partner menilai secara async.
    2. `"Partner Prizes Only"` — hanya dinilai partner secara async.
  - **Partner Prizes (maksimal 3, multi-track = 1):**
    - `"On the last step of the submission form, you can select up to 3 Partner Prizes to apply for. If a partner has multiple tracks, you can be eligible for all of them while only counting as 1 Partner Prize. Please ensure to select these prizes carefully as it is the only way for partners to assess your project."`
    - `"For each partner prize, you'll need to explain how you've used or integrated their tools, provide feedback, and share relevant comments."`
  - **Video Demo (aturan & larangan ketat):**
    - `"You are required to submit a 2-4 minute demo video showcasing your project."`
    - `"Must be between 2 and 4 minutes: Videos under 2 minutes or over 4 minutes will be automatically rejected during upload."`
    - `"Keep introductions short: You don't need to spend more than 20 seconds on your backstory."`
    - `"Use slides to summarize key points: no more than 4 bullet points per slide."`
    - Larangan otomatis / penyebab wajib re-submit:
      - `"DO NOT export the video in any resolution less than 720p (Upload will fail if the video is less than 720p)"`
      - `"DO NOT exceed the 4-minute submission length (Upload will fail if the video is over 4 minutes)"`
      - `"DO NOT speed up the video to fit under the time limit"`
      - `"DO NOT play music with text on the video describing your project (instead of talking)"`
      - `"DO NOT use mobile phones to record the video submission"`
      - `"DO NOT use a text to speech synthesizer / AI Voiceover"`
  - **Track Classic vs Continuity & Riwayat Git:**
    - `"Start Fresh (Classic Track): If you're entering the Classic 'From Scratch' track, all work on your project must begin after the hackathon officially starts. Any prior project-specific code, designs, or assets are not allowed unless they're from public libraries or starter kits. Projects built before the event may still participate but won't qualify for partner prizes or the Finalist category."`
    - `"Continuity Tracks (Extend Open Source / Ship a Feature): If you've selected a Continuity track, you may build on an existing codebase according to that track's rules. Continuity submissions must clearly document pre-existing work and include new features or functionality developed during the hackathon; eligibility for partner prizes may vary by event and partner."`
    - `"Version Control: Use version control to track your code during the event. Submissions with large single commits or missing histories may be disqualified, as it's important to show your progress throughout the hackathon."`
    - `"Open Source Libraries & Boilerplates: You're welcome to use open-source libraries and starter kits to kickstart your project, but be transparent."`
    - `"Include Everything: Your submission should include a GitHub Repo, Figma files, or equivalent, proving the work was done during the hackathon. Clearly distinguish between what's new and what's reused."`
  - **Penggunaan Alat AI (`Use of AI Tools`):**
    - `"Attribution: Clearly document in your submission where and how AI tools were used in the project. This includes specifying which parts of the code, specific files, or assets were generated or assisted by AI."`
    - `"Involvement: AI tools should be used to assist your development process, not to create the entire project. Submissions that rely entirely on AI without meaningful contributions from team members may not be eligible for partner prizes or finalist consideration."`
    - `"Spec-Driven Development: Using spec-driven workflows (e.g., OpenSpec, Kiro, spec-kit) is permitted. If you use one, you must include all spec files, prompts, and planning artifacts in your submission repository. Judges need to see the full picture of how you directed the AI, not just the generated output."`
  - **Judging (Async + Live Finalist):**
    - Kriteria (5): `Technicality`, `Originality`, `Practicality`, `Usability (UI/UX/DX)`, `WOW Factor`.
    - `"For most async events, there are two rounds of judging. The first round is asynchronous, and the second round is live judging at the event... Typically, only the top 20% of projects advance to the live judging session."`
    - `"The first round of judging has no impact on your project's eligibility for partner prizes and partners do not have access to the results of the first round of judging."`
    - `"Each team has 7 minutes to present: 4 minutes for the demo, followed by 3 minutes for Q&A with the judges."`

### 1.3 Stake, Tim, Check-In & Rules on Pre-existing Work
- **Sumber:** `https://ethglobal.com/events/agenticmarkets/info/start` dan `https://ethglobal.com/rules` (diakses 2026-12-05 22:38–22:39 WIB)
- **Kutipan:**
  - `"Hackathon applications are considered at the individual level; as such, each team member must be accepted and stake individually to secure their spot. Teams can have up to 5 people."` (`/info/start`)
  - `"Stake to confirm your attendance, build a project and submit, and within 4 weeks after the event, your stake will be returned... double-check that your Ethereum address is correctly entered in your Hacker Dashboard."` (`/info/start`)
  - `"Project Check-Ins: your Hacker Dashboard will notify you when it's time to check in, usually earlier in the week."` (`/info/start`)
  - `"In all cases, you must disclose any pre-existing work in writing to the ETHGlobal team and include full details in your submission (repo history, video, and description). If, upon inspection (during or after the event), a submission contains undisclosed pre-existing work or materially misrepresents what was built during the hackathon, the project may be disqualified, prizes revoked, and the team may be banned from future events."` (`/rules`)
  - `"Any repositories with single commits of large files without proper history will be default assumed to be unqualified unless proven otherwise."` (`/rules`)

### 1.4 Finalist Prizes
- **Sumber:** `https://ethglobal.com/events/agenticmarkets/prizes#finalist-prizes` (diakses 2026-12-05 22:41 WIB)
- **Kutipan:** `"For the top 10 teams"` — Solo: `250 USDC` (tanpa travel); 2 orang: `250 USDC` + `250 USDC travel` per orang; 3–5 orang: `1,000 USDC` + `500 USDC travel` per orang + Finalist Pack (`$828` diskon ETHGlobal Plus, Hoodie, `$10,000` kredit AWS).

---

## 2. Prize Hedera ($15,000)

- **Sumber:** `https://ethglobal.com/events/agenticmarkets/prizes/hedera` (diakses 2026-12-05 22:37 WIB)

### 2.1 Built on Hedera — $1,000 (Khusus Continuity Track)
- **Kutipan:** `"This prize is only available to Continuity Track participants"`, `"Split evenly between all qualifying projects"`.
- **Syarat wajib:** proyek sudah ada di Hedera sebelumnya; pekerjaan baru substansial selama event (bukan polish/bug fix saja); repo GitHub publik dengan README memisahkan lama vs baru + histori commit/diff; video demo ≤ 5 menit fokus pada pekerjaan baru. *(Tidak berlaku untuk proyek baru Classic.)*

### 2.2 Most Profitable Agent — $7,000 (`1st $4,000`, `2nd $2,000`, `3rd $1,000`)
- **Deskripsi:** `"Build an agent on Hedera that pays its own way. It should earn from real counterparties, pay for its own inference, data and compute, and keep running without you topping it up. The agent with the healthiest books wins."`
- **Qualification Requirements (kutipan persis):**
  1. `"An agent with its own Hedera account that both earns and spends. It must receive at least one payment for work done and pay for at least one of its own inputs."`
  2. `"A revenue and cost ledger covering the demo period, with transactions viewable on HashScan."`
  3. `"Revenue must come from counterparties other than the builder. Payments from your own wallets do not count."`
  4. `"Public GitHub repo with a README covering setup, architecture and the economic model."`
  5. `"Demo video of five minutes or less showing the agent earning and spending."` *(Catatan: tunduk pada batas unggah ETHGlobal 2–4 menit.)*
- **Extra points (kutipan persis):**
  1. `"Running on mainnet with real revenue, however small"`
  2. `"Earning from other teams' agents during the hackathon"`
  3. `"Revenue and cost ledger published on HCS"`
  4. `"Discoverable by other agents through UCP or a directory"`
  5. `"On-chain agent identity using ERC-8004 or HCS-14"`

### 2.3 Smartest DeFi Agent — $7,000 (`1st $4,000`, `2nd $2,000`, `3rd $1,000`)
- **Deskripsi:** `"Build an AI agent that thinks for itself on Hedera... We're judging how smart and useful your agent is, not how much it makes. That's what Most Profitable Agent is for."`
- **Qualification Requirements (kutipan persis):**
  1. `"An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet, such as a trade, order, deposit, repayment or vote."`
  2. `"Public GitHub repo with a README covering setup, architecture and how the agent makes its decisions."`
  3. `"Demo video of five minutes or less showing the agent making a decision and acting on it."` *(Catatan: tunduk pada batas unggah ETHGlobal 2–4 menit.)*
- **Extra points (kutipan persis):**
  1. `"Reacts to live data such as oracle prices, news or onchain events"`
  2. `"Guardrails like spending limits or human approval for large moves"`
  3. `"Useful decision audit trail on HCS"`
  4. `"Multiple agents coordinating or competing"`
  5. `"Pays for its own data via x402"`
  6. `"On-chain agent identity using ERC-8004 or HCS-14"`

### 2.4 Tautan Resmi Hedera & Rubrik Pendukung
- Link di halaman prize Hedera:
  - Scaffold HBAR: `https://docs.hedera.com/solutions/tools/scaffold-hbar`
  - Hedera Skills: `https://github.com/hedera-dev/hedera-skills` (HTTP 200; skill `validate-submission` merujuk rubrik 7 kriteria Hedera: *Execution* 20%, *Success* 20%, *Integration* 15%, *Validation* 15%, *Innovation* 10%, *Feasibility* 10%, *Pitch* 10% — menekankan kedalaman multi-layanan Hedera, GTM/roadmap, dan validasi pengguna eksternal)
  - Hedera Agent Kit JS: `https://github.com/hashgraph/hedera-agent-kit-js`
  - Blocky402 facilitator: `https://blocky402.com/` (HTTP 200; open x402 facilitator HTTP 402 dengan `PAYMENT-SIGNATURE`)
  - Hedera Docs & Snippets: `https://docs.hedera.com/`, `https://github.com/hedera-dev/hedera-code-snippets`, `https://hedera.com/start-building/`, `https://hedera.com/discord`

---

## 3. Prize ENS ($5,000)

- **Sumber:** `https://ethglobal.com/events/agenticmarkets/prizes/ens` (diakses 2026-12-05 22:37 WIB)
- **Hadiah:** **Best Integration of AI Agents with ENSv2 — $5,000** (`1st $2,000`, `2nd $1,500`, `3rd $1,000`, `4th $500`).
- **Arah integrasi yang diminta di deskripsi prize (kutipan persis):**
  - `"Build a functional project where ENSv2 gives your agents a name others can find, verify, and pay."`
  - `"Manage your agent fleet as a subtree of your namespace: spawn new agents under it, or let an evolutionary loop prune the weak ones and regrow the fleet."`
  - `"Use Enhanced Access Control to delegate the rights to edit specific records of your name to an agent, or let agents share them with each other."`
  - `"Publish what an agent does and how to reach it over MCP or A2A, link its name to its entry in an onchain agent registry, list the accounts it operates with each account’s signed consent, and declare which assets and chains it prefers to be paid in."`
- **Qualification Requirements (kutipan persis):**
  1. `"It should be obvious how ENS improves your agent's identity or discoverability, not just a cosmetic add-on."`
  2. `"Your agents' names must be registered on Sepolia or Mainnet and resolve, with bonus points for Mainnet."`
  3. `"Demo must be functional (no hard-coded values)."`
  4. `"Submit with a link to a working live demo, as a video alone won't qualify."`
- **Tautan resmi yang ditautkan halaman prize ENS (seluruhnya HTTP 200 saat dicek 2026-12-05):**
  - ENSIP-25 (AI Agent Registry ENS Name Verification): `https://docs.ens.domains/ensip/25`
  - ENSIP-26 (Agent Text Records): `https://docs.ens.domains/ensip/26`
  - ENSIP-28 (ENS Name Owned Accounts): `https://docs.ens.domains/ensip/28`
  - ENSIP-31 (Payment Preferences): `https://docs.ens.domains/ensip/31`
  - ENSv2 Docs Overview: `https://docs.ens.domains/ensv2/overview`
  - Agent-native CLI (`ens-cli`, preview/not production-ready, mengeluarkan calldata JSON untuk write): `https://github.com/ensdomains/ens-cli`
  - Building with AI: `https://docs.ens.domains/building-with-ai/`
  - Video Workshop ENS: `https://www.youtube.com/watch?v=sCr12VXB-Ek`

---

## 4. Perbandingan dengan PRD (Bagian 10 & 13) dan Backlog Hub

Status di bawah mencerminkan kondisi the internal backlog (not included) per **2026-12-05 22:37 WIB**.

| Syarat | Sumber | Sudah dicakup PRD? | Item backlog | Status |
|---|---|---|---|---|
| Batas submit Minggu 6 Des 12:00 EST (= Sen 7 Des 00:00 WIB) | ETHGlobal `/info/details` | Ya (PRD header & §12) | — (jadwal) | berlaku |
| Video demo **2–4 menit** (otomatis ditolak jika `<2m` atau `>4m`), ≥720p, suara manusia (tanpa TTS/AI voiceover, tanpa musik+teks, tanpa rekam HP, tanpa speed-up, intro ≤20 dtk, slide ≤4 poin) | ETHGlobal `/info/details` | **BERBEDA / KELEWAT SEBAGIAN** — PRD §13 menulis `≤5 menit (target 3–4)` dan belum mencantumkan larangan TTS/musik+teks/HP/intro/slide | `SUB-07`, baru `SUB-11` | `belum` |
| Video demo Hedera wajib memperlihatkan: (a) agent **earning and spending** dan (b) agent **making a decision and acting on it** | Hedera Prizes | **KELEWAT SEBAGIAN** — PRD §13 hanya menyebut video demo umum | `SUB-07`, baru `SUB-11` | `belum` |
| Repo GitHub publik, open source, commit tersebar (bukan 1 commit besar), pemisahan pra-event + **written disclosure** | ETHGlobal `/rules`, `/info/details` | **KELEWAT SEBAGIAN** — PRD §13 menyebut pemisahan pra-event & commit sering (N9), belum menuntut *written disclosure* di form/deskripsi/video | `SUB-01`, `SUB-03`, baru `SUB-15` | `belum` |
| `Use of AI Tools`: dokumentasi rinci file/kode/aset dibantu AI, kontribusi manusia bermakna, + **semua file spec, prompt, dan artefak perencanaan** wajib masuk repo | ETHGlobal `/info/details` | Ya di N10/§13 (ringkas), belum rinci sebagai item verifikasi artefak lengkap di Backlog | `SUB-02`, baru `SUB-13` | `sebagian` / `belum` |
| Form submission: pilih opsi (`Finalist and Partner Prizes` vs `Partner Prizes Only`), maks 3 Partner Prize (multi-track Hedera = 1), penjelasan integrasi + feedback + komentar per partner; maks 3 SDK sponsor | ETHGlobal `/info/details`, `/events/agenticmarkets` | **KELEWAT SEBAGIAN** — PRD §15 Q10 belum ditutup; PRD §13 belum mencakup naskah integrasi & feedback per partner serta verifikasi ≤3 SDK | `SUB-10`, baru `SUB-14` | `belum` |
| Administratif ETHGlobal: semua anggota tim stake ETH individual, alamat ETH benar di dashboard, Check-In hackathon | ETHGlobal `/info/start`, `/rules` | **KELEWAT** dari PRD §13 | Baru `SUB-15` | `belum` |
| **Most Profitable:** Akun Hedera sendiri yang earn (≥1 bayar kerja) dan spend (≥1 input) | Hedera `Most Profitable` | Ya (PRD §10: F2.5, F3.2, F8.1) | `B1`, `B3`, `B7` | `sebagian` / `belum` |
| **Most Profitable:** Ledger revenue & cost periode demo, tx tampil di HashScan | Hedera `Most Profitable` | Ya (PRD §10, §13: F9.1, F9.3, F11.2) | `B4`, `B5`, `SUB-04` | `sebagian` / `belum` |
| **Most Profitable:** Pendapatan dari counterparty **selain builder** (wallet sendiri tidak dihitung) | Hedera `Most Profitable` | Ya (PRD §10, §13: F2.4, F3.4, F9.2) | `SUB-09` | `belum` |
| **Most Profitable:** README mencakup setup, arsitektur, dan **economic model** | Hedera `Most Profitable` | Ya (PRD §13) | `SUB-02` | `sebagian` |
| **Most Profitable (Extra):** HCS ledger, earning from other teams' agents, discoverable via UCP/directory, ERC-8004/HCS-14 | Hedera `Most Profitable` | Ya (PRD §10: F9.1, G2, F12.1–F12.4, F5.5, F5.9) | `B4`, `C6`, `A7`, `A8`, `SUB-08`, `SUB-09` | `sebagian` / `belum` |
| **Most Profitable (Extra):** Mainnet dengan real revenue | Hedera `Most Profitable` | Ya, sengaja masuk Non-tujuan (PRD §3) | — | dikecualikan |
| **Smartest DeFi:** AI agent memutuskan & mengeksekusi ≥1 aksi DeFi di Hedera testnet/mainnet | Hedera `Smartest DeFi` | **BERBEDA PRIORITAS** — PRD §10 & Plan §4 menaruh `F7`/`D1`–`D2` sebagai **P1** (kecuali Gate gagal); wajib **P0** bila klaim track ini | `D1`, `D2`, `C2`, `B3` | `sebagian` |
| **Smartest DeFi:** README mencakup setup, arsitektur, dan **how the agent makes its decisions** | Hedera `Smartest DeFi` | **KELEWAT** di PRD §13 & `SUB-02` | Baru `SUB-12` | `belum` |
| **Smartest DeFi (Extra):** Bereaksi pada **live data** (oracle prices, news, onchain events) | Hedera `Smartest DeFi` | **KELEWAT** di PRD (F7.1 hanya baca riwayat HCS/mirror node) | Baru `D4` | `belum` |
| **Smartest DeFi (Extra):** Guardrails (spending limit/human approval), HCS decision trail, multi-agent, bayar data x402, ERC-8004/HCS-14 | Hedera `Smartest DeFi` | Ya (PRD §10: F7.2–F7.4, F8.1, F5.5) | `D2`, `C5`, `B4`, `B7`, `A7`, `A8` | `sebagian` / `belum` |
| **ENS:** Manfaat nyata (bukan kosmetik), nama resolve di Sepolia/Mainnet (bonus Mainnet) | ENS Prize | Ya (PRD §10, §13: F2.2, F6.2, F5.1, F1.2) | `A1`, `A3`, `A4`, `SUB-05` | `sebagian` / `belum` |
| **ENS:** Demo fungsional **tanpa hard-coded values** | ENS Prize | Ya (PRD §10: F2.2, F11.1, N5) | `A3`, `F2`, `F6`, `F11` | `sebagian` |
| **ENS:** Link **working live demo** (video saja gugur) | ENS Prize | Ya (PRD §10, §13: F11.1, F11.7) | `SUB-06` | `belum` |
| **ENS (fitur di deskripsi):** Subtree & pruning, EAC delegasi edit key, MCP/A2A (ENSIP-26), registry ERC-8004 (ENSIP-25), signed consent accounts (ENSIP-28), payment pref (ENSIP-31) | ENS Prize | Ya (PRD §10: F4.2, F5.2–F5.8, F11.6) — sebagian berstatus **P1/P2** | `A2`, `A5`–`A8`, `E1`, `E2`, `SUB-08` | `sebagian` / `belum` |

---

## 5. Ringkasan Syarat yang Kelewat atau Berbeda

1. **Durasi & larangan video (`SUB-11`):** ETHGlobal menolak otomatis video `<2 menit` atau `>4 menit` (PRD §13 menulis `≤5 menit`), serta melarang TTS/AI voiceover, musik+teks, rekaman HP, dan speed-up. Video juga wajib memperlihatkan agent **earning & spending** serta **making a decision & acting on it**.
2. **README `Smartest DeFi Agent` (`SUB-12`):** Wajib menjelaskan **how the agent makes its decisions** (belum ada di PRD §13 / `SUB-02`).
3. **Prioritas AI Officer (`D1`–`D2`):** Di PRD berstatus P1, padahal wajib **P0** bila ikut `Smartest DeFi Agent`.
4. **Live data reaction untuk `Smartest DeFi` (`D4`):** Extra point bereaksi terhadap *oracle prices / news / onchain events* belum ada di PRD.
5. **Paket lengkap `Use of AI Tools` (`SUB-13`):** Wajib merinci file/kode/aset dibantu AI, kontribusi tim manusia, serta menaruh seluruh spec, prompt, dan artefak perencanaan di repo submission.
6. **Naskah form Partner Prize & opsi submit (`SUB-14`):** Wajib menyiapkan penjelasan integrasi + feedback + komentar untuk Hedera dan ENS, memilih opsi submit, serta memastikan ≤3 SDK sponsor. Pertanyaan terbuka **Q10 PRD** terjawab: multi-track satu sponsor (`Most Profitable` + `Smartest DeFi`) boleh dipilih sekaligus dan tetap dihitung **1 Partner Prize**.
7. **Kepatuhan commit, disclosure pra-event, stake & check-in (`SUB-15`):** Audit commit tersebar, *written disclosure* bila ada pekerjaan pra-event, check-in Hacker Dashboard, dan status stake ETH individual.
