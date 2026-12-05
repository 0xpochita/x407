import { expect, test } from "bun:test";
import { createSeller } from "../src/seller.js";

const terms = { circle: "0x1111111111111111111111111111111111111111", seller: "0x2222222222222222222222222222222222222222", token: "0x3333333333333333333333333333333333333333", amount: "100000", resource: "https://example.org/service" } as const;
test("seller advertises credit and does not serve before verified registration", async () => {
  let calls = 0;
  const server = createSeller(terms, async () => { calls++; return { ok: false, reason: "unverified" }; });
  const first = await server(new Request(terms.resource));
  expect(first.status).toBe(402);
  expect((await first.json()).accepts[0].scheme).toBe("x407-credit");
  const reply = await server(new Request(terms.resource, { headers: { "PAYMENT-SIGNATURE": Buffer.from('{"voucher":"fixture"}').toString("base64") } }));
  expect(reply.status).toBe(402);
  expect(calls).toBe(1);
});
test("a successful verifier is required before service", async () => {
  const server = createSeller(terms, async () => ({ ok: true, transactionHash: `0x${"1".repeat(64)}` }));
  const reply = await server(new Request(terms.resource, { headers: { "PAYMENT-SIGNATURE": Buffer.from("{}").toString("base64") } }));
  expect(reply.status).toBe(200);
});
