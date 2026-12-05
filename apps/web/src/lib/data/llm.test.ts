import assert from "node:assert/strict";
import { CreditOfficer } from "./llm";
import type { HcsRecord } from "./contracts";

const record = (type: HcsRecord["type"], sequenceNumber: number, label = "nimbus"): HcsRecord => ({ v: 1, type, sequenceNumber, consensusTimestamp: `${sequenceNumber}.0`, stream: "internal-ledger", epoch: 1, borrower: { label, account: "0.0.1234" }, amountTinybar: 500000000, ts: "2026-12-05T10:00:00Z" });
const originalKey = process.env.LLM_API_KEY;
const originalFetch = globalThis.fetch;
try {
  delete process.env.LLM_API_KEY;
  const officer = new CreditOfficer();
  const result = await officer.proposeLimit({ label: "nimbus", currentLimit: 5, history: [record("repay", 2), record("loan", 1), record("default", 3, "other")] });
  assert.equal(result.limit, 6.25);
  assert.match(result.reason, /source: "rule"; review: auto/);
  assert.equal((await officer.proposeLimit({ label: "nimbus", currentLimit: 5, history: [record("default", 1)] })).limit, 0);
  process.env.LLM_API_KEY = "test-key";
  globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ limit: 11, score: 70, reason: "history" }) }] }), { status: 200 })) as typeof fetch;
  assert.match((await officer.proposeLimit({ label: "nimbus", currentLimit: 8, history: [] })).reason, /source: "llm"; review: needs-approval/);
  globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"limit":21,"score":80,"reason":"test"}' }] }), { status: 200 })) as typeof fetch;
  assert.match((await officer.proposeLimit({ label: "nimbus", currentLimit: 10, history: [] })).reason, /review: rejected/);
  globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"limit":5,"score":101,"reason":"test"}' }] }), { status: 200 })) as typeof fetch;
  // Invalid model output falls back to the rule and says so.
  const bad = await officer.proposeLimit({ label: "nimbus", currentLimit: 5, history: [] });
  assert.match(bad.reason, /source: "rule"; review: auto; LLM unavailable \(Invalid proposal schema\)/);
  globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: '```json\n{"limit":6,"score":60,"reason":"fenced"}\n```' }] }), { status: 200 })) as typeof fetch;
  assert.match((await officer.proposeLimit({ label: "nimbus", currentLimit: 5, history: [] })).reason, /source: "llm"; review: auto; fenced/);
  globalThis.fetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
  assert.match((await officer.proposeLimit({ label: "nimbus", currentLimit: 5, history: [] })).reason, /source: "rule".*LLM request failed \(503\)/);
  console.log("llm ok");
} finally {
  if (originalKey === undefined) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = originalKey;
  globalThis.fetch = originalFetch;
}
