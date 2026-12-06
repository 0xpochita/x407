// Server-only: prepare a barter bundle from agreed deals, and relay it to X407Bundles. The contract checks every party's
// signature over the terms and registers all vouchers or none; the delivery gate is checked here, before relaying.
import { bundleTermsHash, commitBundle, type Bundle } from "@x407/sdk/barter";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { dataMode } from "../data/adapters";
import { EngineError } from "../data/engine";
import { circleAbi } from "./abi";
import { board, disputeWindow, publish } from "./board";
import { planLegs, saltOf } from "./bundle-plan";
import { currentEpoch } from "./read";

const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const transport = () => http(process.env.HEDERA_RPC_URL || undefined);

const MOCK_CIRCLE = "0x0000000000000000000000000000000000000407" as Address;
const MOCK_BUNDLES = "0x0000000000000000000000000000000000000408" as Address;

function config() {
  const circle = process.env.X407_CIRCLE_ADDRESS?.trim();
  const bundles = process.env.X407_BUNDLES_ADDRESS?.trim();
  if (!circle || !bundles) throw new EngineError("X407_CIRCLE_ADDRESS or X407_BUNDLES_ADDRESS is not set", 503);
  return { circle: getAddress(circle), bundles: getAddress(bundles), client: createPublicClient({ chain, transport: transport() }) };
}

function dealIds(v: unknown) {
  if (!Array.isArray(v) || !v.every((id) => typeof id === "string" && /^0x[0-9a-f]{64}$/.test(id))) throw new EngineError("deals must be a list of deal ids");
  return v as string[];
}

async function build(ids: string[], epoch: number) {
  const { circle, bundles, client } = dataMode() === "live"
    ? config()
    : {
        circle: getAddress(process.env.X407_CIRCLE_ADDRESS?.trim() || MOCK_CIRCLE),
        bundles: getAddress(process.env.X407_BUNDLES_ADDRESS?.trim() || MOCK_BUNDLES),
        client: null,
      };
  const state = await board();
  let plan;
  try {
    plan = planLegs(ids, state.deals, state.all, Math.floor(Date.now() / 1000), disputeWindow());
  } catch (e) {
    throw new EngineError((e as Error).message, 409);
  }
  // The next voucher on each edge: the cumulative total grows by this bundle's amount.
  const legs = await Promise.all(plan.legs.map(async (l) => {
    const edge = client
      ? await client.readContract({ address: circle, abi: circleAbi, functionName: "edge", args: [BigInt(epoch), getAddress(l.debtor), getAddress(l.creditor)] })
      : { cumulative: BigInt(0), nonce: BigInt(0) };
    return { debtor: getAddress(l.debtor), creditor: getAddress(l.creditor), amount: l.amount, cumulative: edge.cumulative + BigInt(l.amount), nonce: edge.nonce + BigInt(1) };
  }));
  const parties = plan.parties.map((p) => getAddress(p));
  return { circle, bundles, client, parties, legs, salt: saltOf(ids, epoch) };
}

const unsigned = `0x${"0".repeat(130)}` as Hex;

/** What the parties have to sign. Valid while the epoch is open and no other voucher lands on the same edges. */
export async function prepareBundle(raw: Record<string, unknown>) {
  const epoch = dataMode() === "live" ? await currentEpoch() : 1;
  const b = await build(dealIds(raw.deals), epoch);
  const termsHash = bundleTermsHash({ epoch: BigInt(epoch), parties: b.parties, salt: b.salt, legs: b.legs.map((l) => ({ ...l, voucherSignature: unsigned })) });
  const domain = { name: "X407", version: "1", chainId: 296 };
  return {
    epoch,
    parties: b.parties,
    legs: b.legs.map((l) => ({ debtor: l.debtor, creditor: l.creditor, amount: l.amount, cumulative: String(l.cumulative), nonce: String(l.nonce) })),
    salt: b.salt,
    termsHash,
    sign: {
      eachDebtor: { domain: { ...domain, verifyingContract: b.circle }, primaryType: "Voucher", fields: "epoch, debtor, creditor, cumulative, nonce" },
      eachParty: { domain: { ...domain, verifyingContract: b.bundles }, primaryType: "BundleTerms", message: { termsHash } },
    },
  };
}

/** voucherSignatures[i] belongs to legs[i], partySignatures[i] to parties[i] of the prepared bundle. */
export async function relayBundle(raw: Record<string, unknown>) {
  if (dataMode() !== "live") throw new EngineError("Bundle relay requires live mode", 503);
  const ids = dealIds(raw.deals);
  const epoch = await currentEpoch();
  if (raw.epoch !== epoch) throw new EngineError(`The bundle must be for the open epoch ${epoch}; prepare it again`, 409);
  const b = await build(ids, epoch);
  if (!b.client) throw new EngineError("Bundle relay requires live mode", 503);
  const signatures = (v: unknown, count: number, name: string) => {
    if (!Array.isArray(v) || v.length !== count || !v.every((s) => typeof s === "string" && /^0x[0-9a-fA-F]{130}$/.test(s))) throw new EngineError(`${name} must be ${count} signatures`);
    return v as Hex[];
  };
  const vouchers = signatures(raw.voucherSignatures, b.legs.length, "voucherSignatures");
  const partySignatures = signatures(raw.partySignatures, b.parties.length, "partySignatures");
  const key = (process.env.X407_RELAYER_PRIVATE_KEY || process.env.HEDERA_PRIVATE_KEY || "").replace(/^0x/, "").slice(-64);
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw new EngineError("Relayer key not configured", 503);
  const wallet = createWalletClient({ account: privateKeyToAccount(`0x${key}`), chain, transport: transport() });
  const bundle: Bundle = { epoch: BigInt(epoch), parties: b.parties as Address[], salt: b.salt, legs: b.legs.map((l, i) => ({ debtor: l.debtor, creditor: l.creditor, cumulative: l.cumulative, nonce: l.nonce, voucherSignature: vouchers[i]! })) };
  const termsHash = bundleTermsHash(bundle);
  let txHash: Hex;
  try {
    txHash = await commitBundle(b.client, wallet, b.bundles, b.circle, bundle, partySignatures);
  } catch (e) {
    throw new EngineError(`Bundle refused: ${(e as Error).message.split("\n")[0]}`, 409);
  }
  const receipt = await b.client.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") throw new EngineError(`Bundle transaction reverted: ${txHash}`, 409);
  const sequenceNumber = await publish({ kind: "bundle", deals: ids, termsHash, txHash });
  return { termsHash, txHash, sequenceNumber };
}
