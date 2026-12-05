import { afterEach, expect, test } from "bun:test";
import { parsePaymentRequired, payBill, requestCredit, verifyBill } from "./index";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const requirement = { scheme: "exact", network: "hedera-testnet", maxAmountRequired: "150000000", asset: "0.0.0", payTo: "0.0.1234", resource: "https://provider.example/inference" };
test("parse a v1 402 and forward the approved payload and header once", async () => {
  const required = await parsePaymentRequired(new Response(JSON.stringify({ x402Version: 1, invoiceId: "inv-42", accepts: [requirement] }), { status: 402 }));
  let count = 0;
  globalThis.fetch = (async (_url, init) => {
    count++;
    expect(new Headers(init?.headers).get("x-borrower-key")).toBe("borrower-secret");
    expect(JSON.parse(String(init?.body))).toEqual({ borrower: "nimbus", invoiceId: "inv-42", paymentRequirements: requirement });
    return Response.json({ ok: true, txId: "0.0.100@123.456", paymentHeader: "encoded-payment" });
  }) as typeof fetch;
  const result = await requestCredit({ baseUrl: "https://x407.example", label: "nimbus", borrowerKey: "borrower-secret", paymentRequired: required, retry: async (headers) => { expect(headers).toEqual({ "PAYMENT-SIGNATURE": "encoded-payment" }); return new Response("service"); } });
  expect(await result.response.text()).toBe("service");
  expect(count).toBe(1);
});
test("live-shaped v2 provider challenge accepts caller invoice and preserves resource", async () => {
  const body = { x402Version: 2, resource: { url: "https://x407-live.vercel.app/api/demo/provider/infer", description: "demo" }, accepts: [{ scheme: "exact", network: "hedera:testnet", amount: "10000000", asset: "0.0.0", payTo: "0.0.11747708", maxTimeoutSeconds: 120, extra: { feePayer: "0.0.7162784" } }] };
  const header = Buffer.from(JSON.stringify(body)).toString("base64");
  const parsed = await parsePaymentRequired(new Response(JSON.stringify(body), { status: 402, headers: { "PAYMENT-REQUIRED": header } }), { invoiceId: "run-1" });
  expect(parsed.invoiceId).toBe("run-1");
  expect(parsed.accepts[0].resource).toBe(body.resource.url);
  expect(parsed.accepts[0].maxAmountRequired).toBe("10000000");
});
test("parse a v2 header and require a stable invoice id", async () => {
  const header = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ scheme: "exact", network: "hedera:testnet", amount: "150000000", payTo: "0.0.1234", asset: "0.0.0" }] })).toString("base64");
  const parsed = await parsePaymentRequired(new Response(null, { status: 402, headers: { "PAYMENT-REQUIRED": header, "x-invoice-id": "invoice-1" } }));
  expect(parsed.accepts[0].maxAmountRequired).toBe("150000000");
  await expect(parsePaymentRequired(new Response(null, { status: 402, headers: { "PAYMENT-REQUIRED": header } }))).rejects.toThrow("invoiceId");
});
test("reject denial and never retry the provider", async () => {
  globalThis.fetch = (async () => Response.json({ ok: false, reason: "credit limit" }, { status: 403 })) as typeof fetch;
  let called = false;
  await expect(requestCredit({ baseUrl: "https://x407.example", label: "nimbus", borrowerKey: "secret", paymentRequired: { invoiceId: "i", accepts: [requirement] }, retry: async () => { called = true; return new Response(); } })).rejects.toThrow("credit limit");
  expect(called).toBe(false);
});
test("refuse bill with unexpected recipient or amount before any transfer", async () => {
  globalThis.fetch = (async () => Response.json({ accepts: [requirement] }, { status: 402 })) as typeof fetch;
  await expect(payBill({ baseUrl: "https://x407.example", label: "nimbus", payer: { accountId: "0.0.999", privateKey: "unused", keyType: "ECDSA", expectedPayTo: "0.0.5678", maxTinybar: 100000000n } })).rejects.toThrow("not authorized");
});
test("retry only settlement verification after mirror-node lag", async () => {
  let calls = 0;
  globalThis.fetch = (async (_url, init) => {
    expect(init?.method).toBe("POST");
    return Response.json({ ok: ++calls === 3 }, { status: calls === 3 ? 200 : 409 });
  }) as typeof fetch;
  expect((await verifyBill("https://x407.example", "borrower", 0)).status).toBe(200);
  expect(calls).toBe(3);
});
