import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BorrowSim } from "@/components/borrow-sim";
import { Icon } from "@/components/icons";
import { Avatar, hbar, Stat, StatusPill, TxLink } from "@/components/ui";
import { margin } from "@/lib/credit";
import { agents, ERC8004, findAgent, hcsFees, ledger, x407Balance, type Agent } from "@/lib/mock";

export function generateStaticParams() {
  return agents.map((a) => ({ label: a.label }));
}

type Rec = { key: string; value: string; std: string; by: string; verified?: boolean };

function records(a: Agent): Rec[] {
  if (a.isSelf)
    return [
      { key: "agent-context", value: a.context, std: "ENSIP-26", by: "pemilik" },
      { key: "agent-endpoint[web]", value: a.endpoint, std: "ENSIP-26", by: "pemilik" },
      { key: "agent-endpoint[mcp]", value: `${a.endpoint}/mcp`, std: "ENSIP-26", by: "pemilik" },
      { key: "hedera.account", value: a.hederaAccount, std: "text", by: "pemilik" },
      { key: `agent-registration[0x0001…494bd9e][${ERC8004.agentId}]`, value: "1", std: "ENSIP-25", by: "pemilik", verified: true },
      { key: "payment-preference", value: "HBAR · Hedera testnet (eip155:296)", std: "ENSIP-31", by: "pemilik" },
      { key: "accounts[296]", value: "0x9f2c…41ab (consent EIP-712 valid s/d 2027-12)", std: "ENSIP-28", by: "pemilik + akun" },
    ];
  const rs: Rec[] = [
    { key: "credit.limit", value: String(a.limit), std: "text", by: "x407 (EAC)" },
    { key: "credit.score", value: String(a.score), std: "text", by: "x407 (EAC)" },
    { key: "credit.status", value: a.status, std: "text", by: "x407 (EAC)" },
    { key: "hedera.account", value: a.hederaAccount, std: "text", by: "pemilik" },
    { key: "agent-endpoint[web]", value: a.endpoint, std: "ENSIP-26", by: "pemilik" },
  ];
  if (a.offer) rs.push({ key: "x407.offer", value: JSON.stringify(a.offer), std: "kustom", by: "pemilik" });
  if (a.want) rs.push({ key: "x407.want", value: JSON.stringify(a.want), std: "kustom", by: "pemilik" });
  return rs;
}

export default function AgentPage({ params }: PageProps<"/agent/[label]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl px-4 py-6 text-sm text-muted sm:px-6">Resolve ENS…</main>}>
      <AgentView params={params} />
    </Suspense>
  );
}

async function AgentView({ params }: { params: Promise<{ label: string }> }) {
  const { label } = await params;
  const agent = findAgent(label);
  if (!agent) notFound();

  const history = ledger.filter((e) => e.borrower === agent.label || (agent.isSelf && e.stream === "external-revenue")).toReversed();
  const m = margin(ledger, hcsFees);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <Link href="/" className="text-sm text-muted hover:text-fg">
        ← Pasar
      </Link>

      <header className="mt-4 flex flex-wrap items-center gap-4">
        <Avatar agent={agent} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-mono text-xl font-semibold sm:text-2xl">{agent.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{agent.team}</span>
            <span>·</span>
            <span className="font-mono">{agent.hederaAccount}</span>
            {!agent.isSelf && <StatusPill status={agent.status} test={agent.isTest} />}
          </div>
        </div>
        <a href={`https://sepolia.app.ens.domains/${agent.name}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium hover:brightness-95">
          Buka di ENS <Icon name="external" className="size-4" />
        </a>
      </header>

      <p className="mt-4 max-w-2xl text-[15px]">{agent.context}</p>

      {agent.isSelf ? (
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Saldo x407" value={hbar(x407Balance)} />
          <Stat label="Margin periode demo" value={hbar(m.net)} tone={m.net >= 0 ? "ok" : "bad"} />
          <Stat label="ERC-8004 agentId" value={`#${ERC8004.agentId}`} />
          <Stat label="Peminjam aktif" value={String(agents.filter((a) => !a.isSelf && a.status === "active").length)} />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="credit.limit" value={hbar(agent.limit)} />
          <Stat label="Utang berjalan" value={hbar(agent.used)} />
          <Stat label="Sisa batas" value={hbar(Math.max(0, agent.limit - agent.used))} tone={agent.limit - agent.used > 0 ? "ok" : "bad"} />
          <Stat label="credit.score" value={String(agent.score)} tone="accent" />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section className="overflow-hidden rounded-3xl border border-line">
            <h2 className="px-5 pt-5 font-semibold">Record ENS</h2>
            <p className="px-5 text-sm text-muted">Dibaca resolver Sepolia saat halaman dibuka. Tanpa nilai hardcode.</p>
            <ul className="mt-3 divide-y divide-line">
              {records(agent).map((r) => (
                <li key={r.key} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-4">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs">{r.key}</div>
                    <div className="mt-0.5 flex gap-1.5 text-[11px] text-muted">
                      <span className="rounded bg-surface px-1.5">{r.std}</span>
                      <span>{r.by}</span>
                    </div>
                  </div>
                  <div className="min-w-0 text-sm break-words">
                    {r.value}
                    {r.verified && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-medium text-ok">
                        <Icon name="check" className="size-3" /> terverifikasi 2 arah
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {!agent.isSelf && <BorrowSim borrower={agent} />}

          {agent.isSelf && (
            <section className="rounded-3xl border border-line p-5">
              <h2 className="font-semibold">Server MCP</h2>
              <p className="mt-1 text-sm text-muted">Endpoint di agent-endpoint[mcp]. Agent lain bisa memanggil tool ini langsung.</p>
              <ul className="mt-3 space-y-2 font-mono text-sm">
                <li className="rounded-xl bg-surface-2 px-3 py-2">check_credit(name) → {"{limit, score, status, hederaAccount}"}</li>
                <li className="rounded-xl bg-surface-2 px-3 py-2">request_credit(paymentRequired, borrower) → payment | reason</li>
                <li className="rounded-xl bg-surface-2 px-3 py-2">find_offers(query) → listing[]</li>
              </ul>
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section className="rounded-3xl bg-surface-2 p-5">
            <h2 className="font-semibold">{agent.isSelf ? "Untuk penjual" : "Cek dari sisi penjual"}</h2>
            <pre className="mt-3 overflow-x-auto rounded-2xl bg-fg p-4 font-mono text-xs leading-relaxed text-bg">
              {`import { checkCredit } from "x407"

const c = await checkCredit(
  "${agent.isSelf ? "nimbus.credit.x407.eth" : agent.name}"
)
if (c.status === "active" && c.limit >= price)
  accept()`}
            </pre>
          </section>

          <section className="rounded-3xl border border-line p-5">
            <h2 className="font-semibold">Riwayat HCS</h2>
            <ul className="mt-3 space-y-3">
              {history.length === 0 && <li className="text-sm text-muted">Belum ada pesan.</li>}
              {history.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <span className="font-medium">{e.type}</span>
                    {e.amount > 0 && <span className="ml-1.5 tabular-nums">{hbar(e.amount)}</span>}
                    {e.fee ? <span className="ml-1 text-ok">+{hbar(e.fee)}</span> : null}
                    {e.reason && <div className="text-xs text-muted">{e.reason}</div>}
                    <div className="text-[11px] text-muted">
                      epoch {e.epoch} · {e.stream}
                    </div>
                  </div>
                  <TxLink tx={e.txId} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
