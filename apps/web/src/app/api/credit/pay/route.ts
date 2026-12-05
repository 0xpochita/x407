import { getEngine } from "@/lib/data";
import type { PaymentRequirements } from "@/lib/data/contracts";
import { body, handle, requireBorrower } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// Body: { borrower, invoiceId, paymentRequirements, origin? }
export function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const label = String(b.borrower ?? "");
    requireBorrower(req, label);
    const res = await getEngine().pay({
      label,
      invoiceId: String(b.invoiceId ?? ""),
      requirements: b.paymentRequirements as PaymentRequirements,
      origin: b.origin === "marketplace" ? "marketplace" : "direct",
    });
    return res.ok ? res : Response.json(res, { status: 403 });
  });
}
