import assert from "node:assert/strict";
import { POST as settle } from "../../app/api/x402/settle/route";
import { GET as supported } from "../../app/api/x402/supported/route";
import { unwrapVoucherPayload } from "./barter-x402";

const legacy = {x402Version:2,scheme:'x407-credit',network:'eip155:296',voucher:{}};
assert.equal(unwrapVoucherPayload(legacy), legacy);
assert.equal(unwrapVoucherPayload({x402Version:2,accepted:{scheme:'x407-credit',network:'eip155:296'},payload:legacy}), legacy);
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
  console.log("barter x402 auth and supported ok");
} finally {
  if (saved === undefined) delete process.env.OPERATOR_TOKEN; else process.env.OPERATOR_TOKEN = saved;
}
