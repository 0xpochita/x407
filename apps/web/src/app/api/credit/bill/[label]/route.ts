import { connection } from "next/server";
import { getEngine } from "@/lib/data";
import { handle } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// F3.2: an unpaid bill answers 402 with x402 payment requirements.
export async function GET(_req: Request, ctx: RouteContext<"/api/credit/bill/[label]">) {
  await connection();
  const { label } = await ctx.params;
  return handle(async () => {
    const due = await getEngine().bill(label);
    if (!due) return { label, owed: 0 };
    return Response.json(
      {
        x402Version: 1,
        accepts: [
          {
            scheme: "exact",
            network: "hedera-testnet",
            maxAmountRequired: String(due.totalTinybar),
            payTo: due.payTo,
            asset: "0.0.0",
            resource: `/api/credit/bill/${label}`,
            description: `x407 epoch ${due.epoch} bill for ${label}`,
            extra: { principalTinybar: due.principalTinybar, feeTinybar: due.feeTinybar, loans: due.loans, dueAt: due.dueAt },
          },
        ],
      },
      { status: 402 },
    );
  });
}

// After paying from the registered account, ask x407 to verify it on the mirror node (F3.3).
export async function POST(_req: Request, ctx: RouteContext<"/api/credit/bill/[label]">) {
  const { label } = await ctx.params;
  return handle(async () => {
    const res = await getEngine().settle(label);
    return res.ok ? res : Response.json(res, { status: 409 });
  });
}
