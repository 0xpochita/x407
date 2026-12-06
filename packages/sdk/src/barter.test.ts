import { expect, test } from "bun:test";
import { hashTypedData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN_ID, PHASES, VOUCHER_TYPES, bundlePartyDigest, bundleTermsHash, circleAbi, decodeVoucherPayment, encodeVoucherPayment, leaseActive, phaseName, signBundleTerms, signVoucher, verifyVoucher, voucherDigest } from "./barter.js";
import { recoverAddress, type PublicClient } from "viem";
import { readFileSync } from "node:fs";

const a = privateKeyToAccount(`0x${"01".repeat(32)}`);
const b = privateKeyToAccount(`0x${"02".repeat(32)}`);
const circle = "0x1111111111111111111111111111111111111111";
const v = { epoch: 2n, debtor: a.address, creditor: b.address, cumulative: 1000000n, nonce: 1n };
test('shared voucher and bundle golden vector', async () => {
  const f = JSON.parse(readFileSync(new URL('../../contracts/test/fixtures/voucher-bundle.json', import.meta.url),'utf8'));
  const signature=await signVoucher(circle,v,a);
  expect(voucherDigest(circle,v)).toBe(f.voucherDigest);
  expect(bundleTermsHash({epoch:v.epoch,parties:[a.address,b.address],legs:[{debtor:a.address,creditor:b.address,cumulative:v.cumulative,nonce:v.nonce,voucherSignature:signature}],salt:f.salt})).toBe(f.termsHash);
});
test("sign and verify a cumulative testnet voucher with exact domain and struct", async () => {
  const sig = await signVoucher(circle, v, a);
  expect(CHAIN_ID).toBe(296);
  expect(voucherDigest(circle, v)).toBe(hashTypedData({ domain: { name: "X407", version: "1", chainId: 296, verifyingContract: circle }, types: VOUCHER_TYPES, primaryType: "Voucher", message: v }));
  expect(await verifyVoucher(circle, v, sig)).toBe(true);
  expect(decodeVoucherPayment(JSON.parse(Buffer.from(encodeVoucherPayment(circle, v, sig), "base64").toString("utf8")))).toEqual({ circle, voucher: v, signature: sig });
  expect(await verifyVoucher(circle, { ...v, cumulative: 2000000n }, sig)).toBe(false);
  expect(await verifyVoucher("0x2222222222222222222222222222222222222222", v, sig)).toBe(false);
  expect(await verifyVoucher(circle, v, "0x00")).toBe(false);
  await expect(signVoucher(circle, v, b)).rejects.toThrow("debtor");
});
test("reject malformed or wrong network payment envelopes", () => {
  expect(() => decodeVoucherPayment({ x402Version: 2, scheme: "x407-credit", network: "eip155:1" })).toThrow("Invalid");
});
test("phase names match the interface and reject unknown values", () => {
  expect(PHASES.map((_, i) => phaseName(i))).toEqual(["NotStarted", "Open", "Clearing", "Payment", "Final"]);
  expect(() => phaseName(5)).toThrow("Unknown");
  expect(circleAbi.some((e) => e.type === "function" && e.name === "voucherDigest")).toBe(true);
});
test("all bundle parties sign the exact hashed terms after validating leg vouchers", async () => {
  const voucherSignature = await signVoucher(circle, v, a);
  const bundleContract = "0x2222222222222222222222222222222222222222";
  const bundle = { epoch: v.epoch, parties: [a.address, b.address], legs: [{ debtor: a.address, creditor: b.address, cumulative: v.cumulative, nonce: v.nonce, voucherSignature }], salt: `0x${"ab".repeat(32)}` as const };
  const hash = bundleTermsHash(bundle);
  const sig = await signBundleTerms(bundleContract, circle, bundle, b);
  expect(await recoverAddress({ hash: bundlePartyDigest(bundleContract, hash), signature: sig })).toBe(b.address);
  expect(bundleTermsHash({ ...bundle, epoch: 3n })).not.toBe(hash);
  await expect(signBundleTerms(bundleContract, circle, { ...bundle, epoch: 3n }, b)).rejects.toThrow("voucher");
  expect(() => bundleTermsHash({ ...bundle, parties: [a.address, a.address] })).toThrow("Duplicate");
});
test("lease access checks the registry and rejects a wrong network", async () => {
  const client = { getChainId: async () => 296, readContract: async () => false } as unknown as PublicClient;
  expect(await leaseActive(client, circle, 1n, a.address)).toBe(false);
  await expect(leaseActive({ ...client, getChainId: async () => 1 } as PublicClient, circle, 1n, a.address)).rejects.toThrow("testnet");
});
