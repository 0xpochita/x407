import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeVoucherPayment, voucherDigest, bundleTermsHash } from "@x407/sdk/barter";
const fixture = JSON.parse(readFileSync(new URL('../../../../../packages/contracts/test/fixtures/voucher-bundle.json',import.meta.url),'utf8'));
const decoded = decodeVoucherPayment({x402Version:2,scheme:'x407-credit',network:'eip155:296',circle:fixture.circle,signature:`0x${'11'.repeat(65)}`,voucher:{epoch:String(fixture.epoch),debtor:fixture.debtor,creditor:fixture.creditor,cumulative:String(fixture.cumulative),nonce:String(fixture.nonce)}});
assert.equal(voucherDigest(decoded.circle,decoded.voucher),fixture.voucherDigest);
assert.equal(bundleTermsHash({epoch:decoded.voucher.epoch,parties:[decoded.voucher.debtor,decoded.voucher.creditor],legs:[{...decoded.voucher,voucherSignature:decoded.signature}],salt:fixture.salt}),fixture.termsHash);
import { checkedGasLimit } from "./barter-x402";
assert.equal(checkedGasLimit(100_000n, "500000"), 100_000n);
assert.throws(() => checkedGasLimit(500_001n, "500000"));
assert.throws(() => checkedGasLimit(100_000n, "invalid"));
import { encodeVoucherPayment, signVoucher } from "@x407/sdk/barter";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { POST as settle } from "../../app/api/x402/settle/route";
import { GET as supported } from "../../app/api/x402/supported/route";
import { settleCredit, unwrapVoucherPayload, verifyCredit } from "./barter-x402";

const legacy = {x402Version:2,scheme:'x407-credit',network:'eip155:296',voucher:{}};
assert.deepEqual(unwrapVoucherPayload(legacy), legacy);
assert.deepEqual(unwrapVoucherPayload({x402Version:2,accepted:{scheme:'x407-credit',network:'eip155:296'},payload:legacy}), legacy);
const invalidOuter = {x402Version:2,accepted:{scheme:'exact',network:'eip155:296'},payload:legacy};
assert.equal(unwrapVoucherPayload(invalidOuter), invalidOuter);

const saved = process.env.OPERATOR_TOKEN;
try {
  delete process.env.OPERATOR_TOKEN;
  const unavailable = await settle(new Request("https://example.test/api/x402/settle", { method: "POST" }));
  assert.equal(unavailable.status, 503);
  process.env.OPERATOR_TOKEN = "fixture-operator-token";
  const unauthorized = await settle(new Request("https://example.test/api/x402/settle", { method: "POST", headers: { authorization: "Bearer wrong" } }));
  assert.equal(unauthorized.status, 401);
  const invalid = await settle(new Request("https://example.test/api/x402/settle", { method: "POST", headers: { authorization: "Bearer fixture-operator-token", "content-type": "application/json" }, body: "{}" }));
  assert.equal(invalid.status, 400);
  const data = await supported().json() as { kinds: { scheme: string; network: string }[] };
  assert(data.kinds.some((x) => x.scheme === "x407-credit" && x.network === "eip155:296"));
  assert(data.kinds.some((x) => x.scheme === "exact" && x.network === "hedera:testnet"));

  // Wrapped @x402/core PaymentPayload compatibility alongside legacy top-level VoucherPayment.
  const circle = "0x0000000000000000000000000000000000000407" as Address;
  const seller = "0x0000000000000000000000000000000000000408" as Address;
  const asset = "0x0000000000000000000000000000000000000409" as Address;
  const debtor = privateKeyToAccount(generatePrivateKey());
  const voucher = { epoch: BigInt(1), debtor: debtor.address, creditor: seller, cumulative: BigInt(1000), nonce: BigInt(1) };
  const sig = await signVoucher(circle, voucher, debtor);
  const legacy = JSON.parse(Buffer.from(encodeVoucherPayment(circle, voucher, sig), "base64").toString("utf8")) as Record<string, unknown>;
  const wrapped = {
    x402Version: 2,
    accepted: { scheme: "x407-credit", network: "eip155:296" },
    payload: { circle: legacy.circle, voucher: legacy.voucher, signature: legacy.signature },
  };
  assert.deepEqual(unwrapVoucherPayload(wrapped), legacy);
  assert.deepEqual(unwrapVoucherPayload(legacy), legacy);

  const reqs = { scheme: "x407-credit", network: "eip155:296", amount: "1000", payTo: seller, asset };
  const okCheck = async () => ({ ok: true as const, circle, voucher, signature: sig });
  assert.equal((await verifyCredit({ paymentPayload: wrapped, paymentRequirements: reqs }, { circle, check: okCheck })).isValid, true);

  // Invalid verification must NOT lock the voucher id; a valid settle right after succeeds.
  const failCheck = async () => ({ ok: false as const, reason: "stale or unauthorized voucher" });
  assert.equal((await verifyCredit({ paymentPayload: wrapped, paymentRequirements: reqs }, { circle, check: failCheck })).isValid, false);
  assert.equal((await settleCredit({ paymentPayload: wrapped, paymentRequirements: reqs }, { circle, check: failCheck, register: async () => ({ hash: `0x${"1".repeat(64)}` as Hex, ok: true }) })).success, false);

  // In-flight guard per voucher id on verify/settle: concurrent settle & verify return 409 voucher_in_flight.
  let releaseSettle!: () => void;
  const hold = new Promise<void>((r) => { releaseSettle = r; });
  const firstSettle = settleCredit(
    { paymentPayload: wrapped, paymentRequirements: reqs },
    {
      circle,
      check: okCheck,
      register: async () => {
        await hold;
        return { hash: `0x${"2".repeat(64)}` as Hex, ok: true };
      },
    },
  );
  await new Promise((r) => setTimeout(r, 10));
  await assert.rejects(
    settleCredit({ paymentPayload: legacy, paymentRequirements: reqs }, { circle, check: okCheck, register: async () => ({ hash: `0x${"3".repeat(64)}` as Hex, ok: true }) }),
    (err: { status?: number; message?: string }) => err.status === 409 && err.message === "voucher_in_flight",
  );
  await assert.rejects(
    verifyCredit({ paymentPayload: wrapped, paymentRequirements: reqs }, { circle, check: okCheck }),
    (err: { status?: number; message?: string }) => err.status === 409 && err.message === "voucher_in_flight",
  );
  releaseSettle();
  const done = await firstSettle;
  assert.equal(done.success, true);

  // After completion, the in-flight guard is released.
  const after = await settleCredit(
    { paymentPayload: wrapped, paymentRequirements: reqs },
    { circle, check: okCheck, register: async () => ({ hash: `0x${"4".repeat(64)}` as Hex, ok: true }) },
  );
  assert.equal(after.success, true);

  console.log("barter x402 auth, wrapped payload, and in-flight guard ok");
} finally {
  if (saved === undefined) delete process.env.OPERATOR_TOKEN; else process.env.OPERATOR_TOKEN = saved;
}
