import { expect, test } from "bun:test";
import { circleAbi, decodeVoucherPayment, verifyVoucher } from "@x407/sdk/barter";
import { encodeAbiParameters, encodeEventTopics, parseAbiParameters, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createSeller } from "../src/seller.js";
import { runRing } from "../src/ring.js";

test("four agents sign a closed ring and require registration evidence", async () => {
  const circle = "0x1111111111111111111111111111111111111111";
  const token = "0x3333333333333333333333333333333333333333";
  const accounts = [1, 2, 3, 4].map((n) => privateKeyToAccount(`0x${n.toString(16).padStart(64, "0")}`));
  const urls = accounts.map((_, i) => `https://seller${i}.example/service`);
  const receipts = new Map<string, unknown>();
  const edges = new Map<string, { cumulative: bigint; cleared: bigint; paid: bigint; nonce: bigint }>();
  const client = {
    getChainId: async () => 296,
    getBlock: async () => ({ timestamp: 100n }),
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      if (functionName === "currentEpoch") return 1n;
      if (functionName === "phaseOf") return 1;
      if (functionName === "epochStart") return 100n;
      if (functionName === "epochLength") return 300n;
      if (functionName === "token") return token;
      if (functionName === "headroom") return 1000000n;
      if (functionName === "edge") return edges.get(`${args?.[1]}-${args?.[2]}`) ?? { cumulative: 0n, cleared: 0n, paid: 0n, nonce: 0n };
      throw new Error(`unexpected read ${functionName}`);
    },
    waitForTransactionReceipt: async ({ hash }: { hash: string }) => receipts.get(hash),
  } as unknown as PublicClient;
  const handlers = accounts.map((account, index) => createSeller({ circle, token, seller: account.address, amount: "100000", resource: urls[index] }, async (input, terms) => {
    const { voucher, signature } = decodeVoucherPayment(input);
    if (!await verifyVoucher(circle, voucher, signature) || voucher.creditor !== terms.seller) return { ok: false, reason: "invalid" };
    const key = `${voucher.debtor}-${voucher.creditor}`;
    const previous = edges.get(key)?.cumulative ?? 0n;
    if (voucher.cumulative - previous !== BigInt(terms.amount)) return { ok: false, reason: "amount" };
    edges.set(key, { cumulative: voucher.cumulative, cleared: 0n, paid: 0n, nonce: voucher.nonce });
    const hash = `0x${(receipts.size + 1).toString(16).padStart(64, "0")}` as Hex;
    const topics = encodeEventTopics({ abi: circleAbi, eventName: "VoucherRegistered", args: { epoch: voucher.epoch, debtor: voucher.debtor, creditor: voucher.creditor } });
    const data = encodeAbiParameters(parseAbiParameters("uint256 cumulative, uint64 nonce, uint256 increase"), [voucher.cumulative, voucher.nonce, BigInt(terms.amount)]);
    receipts.set(hash, { status: "success", logs: [{ address: circle, topics, data }] });
    return { ok: true, transactionHash: hash };
  }));
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "https://api.anthropic.com/v1/messages") return Response.json({ content: [{ type: "text", text: '{"accept":true,"reason":"within budget"}' }] });
    const index = urls.indexOf(url);
    if (index < 0) throw new Error("unexpected endpoint");
    return handlers[index](new Request(url, init));
  };
  const members = accounts.map((account, i) => ({ account, sellerUrl: urls[i], maxPrice: 100000n }));
  const done = await runRing({ client, circle, token, llmKey: "fixture", fetchImpl: fakeFetch, members: [members[0], members[1], members[2], members[3]] });
  expect(done).toHaveLength(4);
  expect(done.map((x) => x.creditor)).toEqual([accounts[1].address, accounts[2].address, accounts[3].address, accounts[0].address]);
  expect(edges.size).toBe(4);
});
