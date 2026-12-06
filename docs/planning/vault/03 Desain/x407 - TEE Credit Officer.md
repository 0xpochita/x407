# Credit officer terisolasi — spike

Sandscale mendokumentasikan Firecracker microVM, Vault untuk injeksi rahasia, kebijakan egress dan audit log berantai hash ([docs](https://sandscale.dev/docs), [Vault](https://sandscale.dev/docs/concepts/vault), [CLI](https://sandscale.dev/docs/reference/cli), [harga](https://sandscale.dev/pricing)). Halaman yang diperiksa tidak memberikan bukti attestation hardware; ini belum membuktikan fitur tersebut tidak ada. Sebut desain ini sandbox terisolasi, bukan TEE terverifikasi.

## Rancangan belum diimplementasikan

1. Buat sandbox sekali pakai dengan image terpin, egress minimal, dan kunci LLM lewat Vault.
2. Kirim input kanonis berisi versi skema, label, limit dan riwayat relevan. Sandbox mengembalikan proposal, hash SHA-256 input dan output, dan versi image.
3. Server memvalidasi output dan menjalankan `review()` secara independen. Catat hasil dan hash dalam `decision` HCS tanpa rahasia; penulisan ENS tetap mengikuti approval dan guardrail.
4. Simpan audit log dan hapus sandbox. Hash membuktikan konsistensi data yang dicatat, bukan bahwa kode tertentu berjalan dalam hardware tepercaya. Format hash HCS memerlukan kesepakatan skema.

Pada saat rancangan awal ditulis belum ada uji sandbox atau bukti eksekusi. Verifikasi keamanan dan biaya tetap diperlukan sebelum penerapan.

## Spike aktual — 5 Des 2026

Sandbox berhasil dibuat dengan SDK `@sandscale/sdk` 1.0.0 dan template `builtin:node`; Node melaporkan v22.23.5. Pada worktree `wt/feat-sandbox-officer`, jalankan `pnpm --dir scripts/tee install --ignore-workspace`, lalu `node scripts/tee/run.mjs scripts/tee/fixture.json` dengan `SANDSCALE_API_KEY` tersedia di environment dan Bun di PATH. Input adalah fixture sintetis, bukan record on-chain. Kunci LLM tidak dikirim; `CreditOfficer.proposeLimit` asli berjalan dengan rule fallback dan `review()`.

Hasil: limit 6.25, score 55, `source: "rule"`, review `auto`; SHA-256 input `357cdcc5e886cd7c8490854d1d6f53b36cf5ec97806035456e34452c5fc484e4`, output `f3dcf3d4cb8a26bc3ddba93b04372ea7b228f72e9d51f8e9e835c2ff55305c59`; sandbox `9caee9dd-e896-4fec-bc24-4b3e64875fc8`, run `2a5a1411-dc0c-4e4c-856e-8c13cfeac28f`. Sandbox dihentikan oleh script. Hash input adalah byte UTF-8 hasil `JSON.stringify`; hash output adalah byte stdout persis.

[Vault](https://sandscale.dev/docs/guides/vault-secrets) mendokumentasikan injeksi `vaultEnv`; belum diuji. [Audit log](https://sandscale.dev/security/audit-log) berantai hash dan ekspor disebut tersedia pada paket Team/Enterprise; [referensi API](https://sandscale.dev/docs/reference/api/audit) menyebut bundle segmen tertandatangani untuk verifikasi offline. Belum diperoleh atau diverifikasi bundle untuk run ini dan belum ada bukti attestation hardware. Deskripsi tepat: **isolated sandbox with hashed I/O, not hardware attestation**.

Belum layak disambung ke engine produksi sebelum ada validasi menyeluruh, review dan approval independen, image terpin, kebijakan egress, penanganan kegagalan dan kesepakatan skema HCS untuk hash/run ID. Data input dikirim ke Sandscale; gunakan hanya data yang boleh dibagikan. Integrasi HCS/ENS serta pengujian provider LLM di sandbox belum dilakukan.
