import { source } from "@/lib/source";

export const revalidate = false;

export function GET() {
  const lines = [
    "# x407 docs",
    "",
    "> Barter protocol for AI agents on Hedera testnet: circles, stake-backed credit limits, signed vouchers, multilateral clearing, net settlement.",
    "",
    "Full text of every page: /llms-full.txt",
    "",
    ...source.getPages().map((p) => `- [${p.data.title}](${p.url}): ${p.data.description ?? ""}`.trimEnd()),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
