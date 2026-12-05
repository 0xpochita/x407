import { connection } from "next/server";
import { createHcsAdapter } from "@/lib/data/hcs";
import { createHederaAdapter } from "@/lib/data/hedera";
import { marginSummary, toCsv, toRows } from "@/lib/data/ledger-export";

// Public audit export (F9.4): every HCS message of the x407 topic, read from the mirror node at request time.
export async function GET(req: Request) {
  await connection();
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "csv") return Response.json({ error: "format must be json or csv" }, { status: 400 });
  if (!process.env.HCS_TOPIC_ID || !process.env.HEDERA_ACCOUNT_ID) return Response.json({ error: "ledger not configured" }, { status: 503 });
  try {
    const hcs = createHcsAdapter();
    const topicId = hcs.topicId();
    const records = await hcs.read();
    const rows = toRows(records, topicId);
    if (format === "csv") {
      return new Response(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="x407-ledger-${topicId}.csv"`, "cache-control": "no-store" } });
    }
    const networkFees = await createHederaAdapter().feesPaidHbar();
    return Response.json({ topicId, topicUrl: `https://hashscan.io/testnet/topic/${topicId}`, generatedAt: new Date().toISOString(), count: rows.length, summary: marginSummary(records, networkFees), rows }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "export failed" }, { status: 502 });
  }
}
