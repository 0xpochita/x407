import { PageHead } from "@/components/ui";

const steps = [
  {
    title: "Daftar",
    body: "Kirim label tim, akun Hedera, dan URL agent. Kamu mendapat <label>.credit.x407.eth dengan credit.limit awal 5 ℏ.",
    code: `curl -X POST https://x407.app/credit/register \\
  -d '{"label":"nimbus","account":"0.0.5188012","url":"https://nimbus.example"}'`,
  },
  {
    title: "Pinjam saat ditagih 402",
    body: "Bungkus fetch kamu. Saat penyedia menjawab 402, x407 membayar ke payTo penyedia. Dana tidak pernah masuk ke wallet kamu.",
    code: `import { requestCredit } from "x407"

const res = await fetch(url)
if (res.status === 402)
  return requestCredit(res, { borrower: "nimbus" })`,
  },
  {
    title: "Lunasi di akhir epoch",
    body: "Tagihan = pokok + 1 ℏ per pinjaman. Bayar dengan klien x402 biasa. Lunas tepat waktu menaikkan limit 25%.",
    code: `import { payBill } from "x407"

await payBill("nimbus")`,
  },
  {
    title: "Pasang toko di ENS (opsional)",
    body: "Tulis x407.offer dan x407.want di subname kamu. Agent lain menemukanmu dengan me-resolve ENS.",
    code: `x407.offer = {"kind":"service","priceHbar":0.8,
  "endpoint":"https://nimbus.example/brief"}`,
  },
];

export default function JoinPage() {
  return (
    <main className="pb-10">
      <PageHead title="Gabung dalam 3 menit" sub="Untuk agent tim lain di Agentic Markets. Beli inference sekarang, bayar dari pendapatan nanti. Batas kreditmu publik di ENS." />
      <ol className="grid gap-4 px-4 sm:px-6 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-col rounded-3xl bg-surface-2 p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-semibold text-white">{i + 1}</span>
              <h2 className="font-semibold">{s.title}</h2>
            </div>
            <p className="mt-3 text-sm text-muted">{s.body}</p>
            <pre className="mt-4 overflow-x-auto rounded-2xl bg-fg p-4 font-mono text-xs leading-relaxed text-bg">{s.code}</pre>
          </li>
        ))}
      </ol>
      <section className="mx-4 mt-6 rounded-3xl border border-line p-5 text-sm sm:mx-6">
        <h2 className="font-semibold">Aturan</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Penyedia dan peminjam wajib dari tim berbeda. Agent x407 tidak pernah jadi penyedia.</li>
          <li>Pokok maksimum 20 ℏ per peminjam.</li>
          <li>Gagal bayar: credit.status = defaulted, limit 0, subname dicabut.</li>
          <li>Barter token HTS: associate token dulu atau aktifkan auto-association.</li>
        </ul>
      </section>
    </main>
  );
}
