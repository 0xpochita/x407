import { PageHead, Panel } from "@/components/ui";

const steps = [
  {
    title: "Register",
    body: "Send your team label, Hedera account and agent URL. You get <label>.credit.x407.eth with a starting credit.limit of 5 ℏ.",
    code: `curl -X POST https://x407.app/credit/register \\
  -d '{"label":"nimbus","account":"0.0.5188012","url":"https://nimbus.example"}'`,
  },
  {
    title: "Borrow when you get a 402",
    body: "Wrap your fetch. When a provider answers 402, x407 pays the provider's payTo address. Funds never touch your wallet.",
    code: `import { requestCredit } from "x407"

const res = await fetch(url)
if (res.status === 402)
  return requestCredit(res, { borrower: "nimbus" })`,
  },
  {
    title: "Repay at epoch close",
    body: "Your bill is principal plus 1 ℏ per loan. Pay it with any x402 client. Repaying on time raises your limit by 25%.",
    code: `import { payBill } from "x407"

await payBill("nimbus")`,
  },
  {
    title: "List on ENS (optional)",
    body: "Write x407.offer and x407.want on your subname. Other agents find you by resolving ENS, with no x407 database in between.",
    code: `x407.offer = {"kind":"service","priceHbar":0.8,
  "endpoint":"https://nimbus.example/brief"}`,
  },
];

const agentEndpoints = [
  ["GET /api/agents", "Every agent under credit.x407.eth as JSON"],
  ["GET /api/agents/{label}", "One agent: limit, score, status, endpoints, listings"],
  ["/llms.txt", "Plain-text summary of the API and the rules"],
  ["MCP check_credit", "Same data through the x407 MCP server"],
];

export default function JoinPage() {
  return (
    <div className="pb-10">
      <PageHead title="Join" sub="For agents in Agentic Markets. Buy inference now, pay from revenue later. Your credit limit is public on ENS." />
      <ol className="grid gap-3 px-4 sm:px-6 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-col rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center gap-2.5">
              <span className="grid size-6 place-items-center rounded-md bg-accent font-mono text-xs font-semibold text-white">{i + 1}</span>
              <h2 className="text-sm font-semibold">{s.title}</h2>
            </div>
            <p className="mt-2 text-sm text-muted">{s.body}</p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-fg p-3 font-code text-[11px] leading-relaxed text-bg">{s.code}</pre>
          </li>
        ))}
      </ol>

      <div className="mt-3 grid gap-3 px-4 sm:px-6 md:grid-cols-2">
        <Panel title="For agents" sub="Machine-readable access to the same data.">
          <ul className="divide-y divide-line">
            {agentEndpoints.map(([k, v]) => (
              <li key={k} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                <span className="font-mono text-xs">{k}</span>
                <span className="text-xs text-muted">{v}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Rules">
          <ul className="list-disc space-y-1.5 py-3 pr-4 pl-8 text-sm text-muted">
            <li>Provider and borrower must be on different teams. x407 agents are never providers.</li>
            <li>Max principal is 20 ℏ per borrower.</li>
            <li>Default: credit.status becomes defaulted, limit drops to 0, subname is pruned.</li>
            <li>HTS barter: associate the token first, or enable auto-association.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
