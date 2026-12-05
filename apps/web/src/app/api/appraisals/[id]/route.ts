import { handle } from "@/lib/data/http";
import { getAppraisal } from "@/lib/sandbox/appraiser";

// The appraisal as recorded on HCS; `id` is the HCS sequence number.
export async function GET(_req: Request, ctx: RouteContext<"/api/appraisals/[id]">) {
  const { id } = await ctx.params;
  return handle(() => getAppraisal(Number(id)));
}
