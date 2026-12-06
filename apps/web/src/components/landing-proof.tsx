import type { LandingProof } from "@/lib/circle/landing";
import { hashscan } from "@/lib/mock";
import { Icon } from "./icons";
import { shortTx } from "./ui";

const label = "text-[11px] tracking-[0.2em] text-[#555]";
const link = "inline-flex items-center gap-1 underline underline-offset-2 hover:bg-white";

function Cell({ title, value, sub }: { title: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="bg-[#ededed] p-5">
      <div className={label}>{title}</div>
      <div className="mt-3 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-[#555]">{sub}</div>}
    </div>
  );
}

/** Live numbers of the circle, read when the page is rendered. Falls back to links to the public API when nothing could be read. */
export function LandingProofPanel({ proof, mode }: { proof: LandingProof | null; mode?: "mock" | "live" }) {
  if (!proof) {
    return (
      <div className="border border-dashed border-[#111]/40 p-6 text-sm leading-relaxed text-[#333]">
        Live circle data is not available right now{mode === "mock" ? " (this deployment runs on demo data)" : " (the read failed)"}. The same numbers are public JSON:{" "}
        <a href="/api/circle" className={link}>
          /api/circle
        </a>
        ,{" "}
        <a href="/api/circle/members" className={link}>
          /api/circle/members
        </a>{" "}
        and <code>/api/circle/epochs/&lt;epoch&gt;</code>.
      </div>
    );
  }
  const r = proof.report;
  const cycle = r?.cycles[0];
  const circleUrl = `https://hashscan.io/testnet/contract/${proof.circle}`;
  return (
    <div>
      {r ? (
        <div className="grid gap-px bg-[#111]/15 sm:grid-cols-2 lg:grid-cols-4">
          <Cell title={`EPOCH ${r.epoch} · ${r.phase.toUpperCase()}`} value={`${r.gross} mUSD`} sub="debt signed on vouchers (gross)" />
          <Cell title="CLEARED BY THE SOLVER" value={`${r.cleared} mUSD`} sub={r.ratioPct === null ? "no signed debt" : `${r.ratioPct}% of the gross never needed cash`} />
          <Cell title="PAID IN CASH" value={`${r.paid} mUSD`} sub="the net remainder, settled per edge" />
          <Cell title="CYCLES CLEARED" value={r.cycles.length} sub={cycle ? `${cycle.size} members in the first one, ${cycle.amount} mUSD per edge` : "none in this epoch"} />
        </div>
      ) : (
        <div className="border border-dashed border-[#111]/40 p-6 text-sm text-[#333]">The circle has no signed debt yet, so there is no epoch to report.</div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="border border-[#111]/20 bg-white/50 p-5">
          <div className={label}>ON-CHAIN CLEARING</div>
          {cycle && r ? (
            <p className="mt-3 text-sm leading-relaxed text-[#333]">
              An open solver ({cycle.solver}) submitted the cycle in{" "}
              <a href={hashscan(cycle.tx)} target="_blank" rel="noreferrer" className={link}>
                {shortTx(cycle.tx)} <Icon name="external" className="size-3" />
              </a>
              ; the contract verified it and removed {cycle.amount} mUSD from every edge of the loop.
            </p>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-[#333]">No cycle was cleared in the epoch that is shown.</p>
          )}
          <ul className="mt-4 space-y-1.5 text-xs text-[#333]">
            {r && (
              <li>
                Epoch report as JSON:{" "}
                <a href={`/api/circle/epochs/${r.epoch}`} className={link}>
                  /api/circle/epochs/{r.epoch}
                </a>
              </li>
            )}
            <li>
              Circle contract:{" "}
              <a href={circleUrl} target="_blank" rel="noreferrer" className={link}>
                {proof.circle.slice(0, 6)}…{proof.circle.slice(-4)} <Icon name="external" className="size-3" />
              </a>{" "}
              (Hedera testnet)
            </li>
            <li>
              Now: circle epoch {proof.now.epoch}, phase {proof.now.phase}. An epoch lasts {proof.windows.open} s open, {proof.windows.clearing} s clearing, {proof.windows.payment} s payment.
            </li>
          </ul>
        </div>

        <div className="border border-[#111]/20 bg-white/50 p-5">
          <div className={label}>
            MEMBERS · {proof.members.total} TOTAL · {proof.members.active} ACTIVE · {proof.members.suspended} SUSPENDED
          </div>
          <table className="mt-3 w-full text-xs">
            <thead className="text-left text-[#555]">
              <tr>
                <th className="pb-1.5 font-normal">member</th>
                <th className="pb-1.5 font-normal">status</th>
                <th className="pb-1.5 text-right font-normal">stake</th>
                <th className="pb-1.5 text-right font-normal">limit</th>
              </tr>
            </thead>
            <tbody>
              {proof.members.rows.map((m) => (
                <tr key={m.address} className="border-t border-[#111]/10">
                  <td className="py-1.5">{m.short}</td>
                  <td className="py-1.5">{m.status}</td>
                  <td className="py-1.5 text-right tabular-nums">{m.stake}</td>
                  <td className="py-1.5 text-right tabular-nums">{m.limit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs leading-relaxed text-[#555]">
            Credit limit = {proof.limitPct}% of the stake + {proof.growthPct}% of the cash settled so far. A member that defaulted is Suspended and its limit is 0. Reserve fund: {proof.reserve} mUSD. Amounts in mUSD, a test token.
          </p>
        </div>
      </div>
    </div>
  );
}
