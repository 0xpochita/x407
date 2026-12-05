import { getEngine } from "@/lib/data";
import { body, borrowerKey, handle } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

export function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const res = await getEngine().register({ label: String(b.label ?? ""), team: String(b.team ?? ""), account: String(b.account ?? ""), url: String(b.url ?? "") });
    return { ...res, borrowerKey: borrowerKey(res.name.split(".")[0]) };
  });
}
