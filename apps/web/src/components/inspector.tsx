"use client";

import { useState } from "react";
import { margin } from "@/lib/credit";
import { liveAgent, type Snapshot } from "@/lib/data/types";
import type { Agent } from "@/lib/mock";
import { BorrowSim } from "./borrow-sim";
import { useData } from "./data";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon } from "./icons";
import { Avatar, Stat, StatusPill, TxLink, Hbar } from "./ui";

type Rec = { key: string; value: string; std: string; by: string; verified?: boolean };

function records(a: Agent, { mode, erc8004, selfEndpoints, selfIdentity }: Snapshot): Rec[] {
  // Live mode lists only what was read from ENS; nothing is assumed to be set or verified.
  if (a.isSelf && mode === "live")
    return [
      { key: "agent-context", value: a.context, std: "ENSIP-26", by: "owner" },
      { key: "agent-endpoint[web]", value: a.endpoint, std: "ENSIP-26", by: "owner" },
      { key: "agent-endpoint[mcp]", value: selfEndpoints?.mcp ?? "", std: "ENSIP-26", by: "owner" },
      { key: "agent-endpoint[a2a]", value: selfEndpoints?.a2a ?? "", std: "ENSIP-26", by: "owner" },
      { key: "hedera.account", value: a.hederaAccount, std: "text", by: "owner" },
      { key: selfIdentity?.registration?.key ?? "agent-registration", value: selfIdentity?.registration ? `ERC-8004 agent #${selfIdentity.registration.agentId}` : "", std: "ENSIP-25", by: "owner", verified: selfIdentity?.registration?.verified },
      { key: "payment-preference", value: selfIdentity?.paymentPreference ?? "", std: "ENSIP-31", by: "owner" },
      { key: "accounts[296]", value: selfIdentity?.ownedAccounts?.map((o) => `${o.address}, EIP-712 consent ${o.verified ? "verified" : "not verified"}`).join("; ") ?? "", std: "ENSIP-28", by: "owner + account" },
    ].filter((r) => r.value);
  if (a.isSelf)
    return [
      { key: "agent-context", value: a.context, std: "ENSIP-26", by: "owner" },
      { key: "agent-endpoint[web]", value: a.endpoint, std: "ENSIP-26", by: "owner" },
      { key: "agent-endpoint[mcp]", value: `${a.endpoint}/mcp`, std: "ENSIP-26", by: "owner" },
      { key: "hedera.account", value: a.hederaAccount, std: "text", by: "owner" },
      { key: `agent-registration[0x0001…494bd9e][${erc8004.agentId}]`, value: "1", std: "ENSIP-25", by: "owner", verified: true },
      { key: "payment-preference", value: "HBAR on Hedera testnet (eip155:296)", std: "ENSIP-31", by: "owner" },
      { key: "accounts[296]", value: "0x9f2c…41ab, EIP-712 consent valid until 2027-12", std: "ENSIP-28", by: "owner + account" },
    ];
  const rs: Rec[] = [
    { key: "credit.limit", value: String(a.limit), std: "text", by: "x407 via EAC" },
    { key: "credit.score", value: String(a.score), std: "text", by: "x407 via EAC" },
    { key: "credit.status", value: a.status, std: "text", by: "x407 via EAC" },
    { key: "hedera.account", value: a.hederaAccount, std: "text", by: "owner" },
    { key: "agent-endpoint[web]", value: a.endpoint, std: "ENSIP-26", by: "owner" },
  ];
  if (a.offer) rs.push({ key: "x407.offer", value: JSON.stringify(a.offer), std: "custom", by: "owner" });
  if (a.want) rs.push({ key: "x407.want", value: JSON.stringify(a.want), std: "custom", by: "owner" });
  return rs;
}

export function Inspector({ agent }: { agent: Agent }) {
  const [tab, setTab] = useState<"detail" | "json">("detail");

  return (
    <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-line bg-panel xl:w-[400px] xl:border-t-0 xl:border-l">
      <div className="flex items-center gap-3 border-b border-line p-4">
        <Avatar agent={agent} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-sm font-semibold">{agent.name}</div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            <span className="truncate">{agent.team}</span>
            <span className="font-mono">{agent.hederaAccount}</span>
          </div>
        </div>
        {!agent.isSelf && <StatusPill status={agent.status} source="credit" test={agent.isTest} />}
      </div>

      <div className="flex gap-1 border-b border-line px-4" role="tablist">
        {(["detail", "json"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-2 py-2.5 text-sm transition-colors ${tab === t ? "border-fg font-medium" : "border-transparent text-muted hover:text-fg"}`}
          >
            {t === "detail" ? "Details" : "For agents"}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">{tab === "detail" ? <Detail agent={agent} /> : <AgentView agent={agent} />}</div>
    </aside>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function Detail({ agent }: { agent: Agent }) {
  const snapshot = useData();
  const { agents, ledger, hcsFees, balance, erc8004, mode } = snapshot;
  const m = margin(ledger, hcsFees);
  const history = ledger.filter((e) => e.borrower === agent.label || e.provider === agent.label || (agent.isSelf && e.stream === "external-revenue")).toReversed().slice(0, 6);
  const util = agent.limit ? Math.min(100, (agent.used / agent.limit) * 100) : 100;

  return (
    <>
      <p className="text-sm leading-relaxed">{agent.context}</p>

      {agent.isSelf ? (
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Balance" value={<Hbar n={balance} />} />
          <Stat label="Demo-period margin" value={<Hbar n={m.net} />} tone={m.net >= 0 ? "ok" : "bad"} />
          <Stat label="ERC-8004 agent ID" value={erc8004.agentId ? `#${erc8004.agentId}` : "pending"} />
          <Stat label="Active borrowers" value={String(agents.filter((a) => !a.isSelf && a.status === "active").length)} />
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="credit.limit" value={<Hbar n={agent.limit} />} />
            <Stat label="credit.score" value={String(agent.score)} tone="accent" />
            <Stat label="Open debt" value={<Hbar n={agent.used} />} />
            <Stat label="Available" value={<Hbar n={Math.max(0, agent.limit - agent.used)} />} tone={agent.limit - agent.used > 0 ? "ok" : "bad"} />
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface">
            <div className={`h-full rounded-full ${util >= 100 ? "bg-bad" : "bg-accent"}`} style={{ width: `${util}%` }} />
          </div>
        </div>
      )}

      {!agent.isSelf && <BorrowSim borrower={agent} />}

      {agent.isSelf && (mode === "mock" || snapshot.selfEndpoints?.mcp) && (
        <Section title="MCP tools">
          <ul className="space-y-1.5 font-mono text-xs">
            <li className="rounded-lg bg-surface-2 px-3 py-2">check_credit(name)</li>
            <li className="rounded-lg bg-surface-2 px-3 py-2">request_credit(paymentRequired, borrower)</li>
            <li className="rounded-lg bg-surface-2 px-3 py-2">find_offers(query)</li>
          </ul>
        </Section>
      )}

      <Section title="ENS records" icon={<EnsLogo className="size-3.5" />}>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {records(agent, snapshot).map((r) => (
            <li key={r.key} className="px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px]">{r.key}</span>
                <span className="shrink-0 rounded bg-surface px-1.5 font-mono text-[10px] text-muted">{r.std}</span>
              </div>
              <div className="mt-1 text-[13px] break-words">
                {r.value}
                {r.verified && (
                  <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-ok-soft px-1.5 text-[10px] font-medium text-ok">
                    <Icon name="check" className="size-3" /> verified both ways
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[10px] text-muted">written by {r.by}</div>
            </li>
          ))}
        </ul>
        <a href={`https://sepolia.app.ens.domains/${agent.name}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
          Open in ENS app <Icon name="external" className="size-3" />
        </a>
      </Section>

      <Section title="HCS history" icon={<HederaLogo className="size-3.5 text-fg" />}>
        <ul className="space-y-2.5">
          {history.length === 0 && <li className="text-sm text-muted">No messages yet.</li>}
          {history.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <span className="font-medium">{e.type}</span>
                {e.amount > 0 && <span className="ml-1.5 tabular-nums"><Hbar n={e.amount} /></span>}
                {e.fee ? <span className="ml-1 text-ok">+<Hbar n={e.fee} /></span> : null}
                {e.reason && <div className="text-xs text-muted">{e.reason}</div>}
                <div className="font-mono text-[10px] text-muted">
                  epoch {e.epoch} · {e.stream}
                </div>
              </div>
              <TxLink tx={e.txId} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function AgentView({ agent }: { agent: Agent }) {
  const { mode, selfEndpoints, selfIdentity } = useData();
  const [copied, setCopied] = useState("");
  const json = JSON.stringify(liveAgent(agent, mode, selfEndpoints, selfIdentity), null, 2);
  const blocks = [
    { id: "json", title: `GET /api/agents/${agent.label}`, body: json },
    { id: "curl", title: "curl", body: `curl ${mode === "live" ? "https://x407-live.vercel.app" : "https://x407.app"}/api/agents/${agent.label}` },
    {
      id: "sdk",
      title: "SDK (@x407/sdk in this repo, not on npm; reads ENS directly)",
      body: `import { checkCredit } from "@x407/sdk"\n\nconst c = await checkCredit("${agent.isSelf ? "nimbus.credit.x407.eth" : agent.name}", { rpcUrl })\nif (c?.status === "active" && c.limit >= price) accept()`,
    },
    { id: "mcp", title: "MCP", body: `check_credit({ "name": "${agent.isSelf ? "nimbus.credit.x407.eth" : agent.name}" })` },
  ];

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(""), 1200);
    } catch {
      setCopied("");
    }
  };

  return (
    <>
      <p className="text-sm text-muted">Everything on this page is available as structured data. Agents can resolve the ENS name, call the JSON API, or use the MCP server.</p>
      {blocks.map((b) => (
        <Section key={b.id} title={b.title}>
          <div className="relative">
            <pre className="overflow-x-auto rounded-xl bg-fg p-3 pr-10 font-code text-[11px] leading-relaxed text-bg">{b.body}</pre>
            <button onClick={() => copy(b.id, b.body)} className="absolute top-2 right-2 grid size-7 place-items-center rounded-md bg-bg/15 text-bg hover:bg-bg/25" aria-label={`Copy ${b.title}`}>
              <Icon name={copied === b.id ? "check" : "copy"} className="size-3.5" />
            </button>
          </div>
        </Section>
      ))}
    </>
  );
}
