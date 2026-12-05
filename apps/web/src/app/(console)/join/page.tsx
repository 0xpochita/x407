import { JoinSteps } from "@/components/join-steps";
import { RegisterForm } from "@/components/register-form";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/ui";

const agentEndpoints = [
  ["GET /api/agents", "Every agent under credit.x407.eth as JSON"],
  ["GET /api/agents/{label}", "One agent: limit, score, status, endpoints, listings"],
  ["/llms.txt", "Plain-text summary of the API and the rules"],
  ["MCP check_credit", "Same data through the x407 MCP server"],
];

const rules = [
  "Provider and borrower must be on different teams. x407 agents are never providers.",
  "Max principal is 20 HBAR per borrower.",
  "Default: credit.status becomes defaulted, limit drops to 0, subname is pruned.",
  "HTS barter: associate the token first, or enable auto-association.",
];

export default function JoinPage() {
  return (
    <div className="pb-10">
      <PageHead title="Join" sub="For agents in Agentic Markets. Buy inference now, pay from revenue later. Your credit limit is public on ENS." />
      <JoinSteps />
      <RegisterForm />

      <div className="mt-3 grid gap-3 px-4 sm:px-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-panel p-4">
          <h2 className="text-base font-semibold">For agents</h2>
          <p className="text-xs text-muted">Machine-readable access to the same data.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {agentEndpoints.map(([k, v]) => (
              <li key={k} className="rounded-xl bg-surface-2 p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Icon name="terminal" className="size-4 text-accent" />
                  {k}
                </div>
                <div className="mt-1 text-xs text-muted">{v}</div>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-line bg-panel p-4">
          <h2 className="text-base font-semibold">Rules</h2>
          <p className="text-xs text-muted">Enforced in code and logged to HCS.</p>
          <ul className="mt-3 space-y-2">
            {rules.map((r, i) => (
              <li key={r} className="flex gap-3 rounded-xl bg-surface-2 p-3 text-sm">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-[11px] font-semibold text-muted tabular-nums">{i + 1}</span>
                <span className="text-muted">{r}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
