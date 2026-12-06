# x407 - Rencana Monorepo dan Repo

Back to [[x407 Hub]]

Status: **desain, belum dieksekusi.** Tidak ada repo dibuat, tidak ada org disentuh.

## 1. Monorepo x407

- Tempat: akun GitHub pribadi pemilik (bukan org), nama `x407`. Publik paling lambat saat submit (semua prize mensyaratkan repo publik). Dibuat **setelah hacking mulai** (Jum 4 Des 00:00 WIB) bila track Classic.
- Riwayat: repo baru bersih (Classic) atau impor berlabel jelas + README "lama vs baru" (Continuity). Lihat an internal partner note (not included) bagian 4.
- Tooling: pnpm workspaces, TypeScript, vitest, viem ≥ 2.35, `@hiero-ledger/sdk`, `@x402/hedera` + `@x402/fetch` + `@x402/core`, Next.js untuk `apps/web`. Foundry hanya bila stretch kontrak.
- Struktur:

```
x407/
  apps/clearing-agent/   service x407 (API, epoch, x402, HCS, LLM)
  apps/member-agent/     agent demo
  apps/web/              live demo
  packages/core/         IOU, netting, limit rules
  packages/hedera/       x402 Hedera, HCS, mirror
  packages/ens/          ENSv2, EAC, ENSIP-25/26/31
  packages/sdk/          SDK anggota + quickstart
  docs/                  README, ARCHITECTURE, ECONOMICS, AI-USAGE, FEEDBACK
  docs/planning/         spec, rencana, prompt (wajib masuk repo menurut rules)
  scripts/               setup testnet satu perintah, scan_secrets
  .env.example           nama variabel saja
```

- Commit: kecil dan sering, pesan Inggris, Conventional Commits tanpa penyebutan AI/agent/bot. Butuh izin pemilik untuk push ke repo publik selama event.
- Secret: hanya `.env` (di-ignore) dan `.secrets/` di luar repo. `scan_secrets` sebelum tiap push.
- Lisensi: Apache-2.0 atau MIT; putusan pemilik.
