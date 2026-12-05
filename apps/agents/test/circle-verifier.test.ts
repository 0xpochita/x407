import { expect, test } from "bun:test";
import { privateKeyToAccount } from "viem/accounts";
import type { PublicClient } from "viem";
import { checkCircleVoucher, encodeVoucherPayment, signVoucher } from "@x407/sdk/barter";

const debtor = privateKeyToAccount(`0x${"01".repeat(32)}`);
const creditor = privateKeyToAccount(`0x${"02".repeat(32)}`);
const circle = "0x1111111111111111111111111111111111111111";
const token = "0x3333333333333333333333333333333333333333";
const voucher = { epoch: 2n, debtor: debtor.address, creditor: creditor.address, cumulative: 500n, nonce: 2n };
const terms = { circle, seller: creditor.address, token, amount: "200", resource: "https://example.org/" };
const client = { getChainId: async () => 296, readContract: async ({ functionName }: { functionName: string }) => ({ currentEpoch: 2n, token, edge: { cumulative: 300n, cleared: 0n, paid: 0n, nonce: 1n }, headroom: 500n, phaseOf: 1, isMember: true } as Record<string, unknown>)[functionName] } as unknown as PublicClient;
test("verify the signature, phase, recipient, monotonic edge and price", async () => {
  const signature = await signVoucher(circle, voucher, debtor);
  const payment = JSON.parse(Buffer.from(encodeVoucherPayment(circle, voucher, signature), "base64").toString());
  expect((await checkCircleVoucher(client, payment, terms)).ok).toBe(true);
  expect((await checkCircleVoucher(client, payment, { ...terms, amount: "201" })).ok).toBe(false);
  expect((await checkCircleVoucher(client, payment, { ...terms, seller: debtor.address })).ok).toBe(false);
});
