// Live quick barter on Hedera testnet: a class A listing with discount, finder share and cashback is accepted, the bundle of
// legs is signed by every party and committed to X407Bundles, the two-party cycle is cleared and the rest is paid in cash.
// Usage (from apps/web, Bun): bun scripts/quick-barter-demo.ts setup | listing | trade
// Keys are read from <workspace>/.secrets and never printed. Everything is testnet.
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { acceptText } from "../src/lib/circle/deals";
import { listingId, signingText, type Listing } from "../src/lib/circle/listings";

const BASE = process.env.X407_BASE_URL ?? "https://x407-live.vercel.app";
const SEC = process.env.X407_SECRETS ?? "../../../../.secrets";
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8")).contracts as Record<string, { address: string }>;
const addr = (n: string) => getAddress(DEPLOY[n]!.address);
const CIRCLE = addr("X407Circle"), USD = addr("MockUSD"), ESCROW = addr("AssetEscrow"), TOKEN = addr("MockAssetToken"), BUNDLES = addr("X407Bundles");
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const pub = createPublicClient({ chain, transport: http() });
const U = BigInt(1_000_000);
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

const hedera = JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8"));
const asKey = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as Hex;
const FILE = `${SEC}/quick-barter-demo.json`;
if (!existsSync(FILE)) {
  writeFileSync(FILE, JSON.stringify({ buyer: generatePrivateKey(), finder: generatePrivateKey() }));
  chmodSync(FILE, 0o600);
}
const keys = JSON.parse(readFileSync(FILE, "utf8"));
const seller = privateKeyToAccount(asKey(JSON.parse(readFileSync(`${SEC}/erc20-demo-buyer.json`, "utf8")).privateKey)); // member since the escrow demo
const buyer = privateKeyToAccount(keys.buyer);
const finder = privateKeyToAccount(keys.finder);
const funder = privateKeyToAccount(asKey(hedera.test.privateKey)); // the TEST account
const wallet = (account: ReturnType<typeof privateKeyToAccount>) => createWalletClient({ account, chain, transport: http() });

const abi = parseAbi([
  "function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)",
  "function join(uint256 stakeAmount)", "function statusOf(address) view returns (uint8)", "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)",
  "function phaseOf(uint64) view returns (uint8)", "function clearCycle(uint64 epoch, address[] cycle) returns (uint256)", "function settle(uint64 epoch, address creditor) returns (uint256)",
  "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)",
  "function lockAsset(address buyer, address asset, uint8 kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch) returns (uint256)",
  "function completeEscrow(uint256 dealId)", "function isPaid(uint256 dealId) view returns (bool)", "function dealCount() view returns (uint256)",
  "function isCommitted(bytes32) view returns (bool)",
]);

/** Estimates gas, sends, waits for the receipt and prints the status. */
async function tx(label: string, account: ReturnType<typeof privateKeyToAccount>, req: { address: Address; functionName: string; args?: readonly unknown[]; value?: bigint }) {
  const w = wallet(account);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base: any = { address: req.address, abi, functionName: req.functionName, args: req.args ?? [], account };
  const gas = await pub.estimateContractGas(base).catch(() => null);
  const hash = await w.writeContract({ ...base, chain, gas: gas ? (gas * BigInt(12)) / BigInt(10) : undefined });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} | est.gas ${gas ?? "n/a"} | ${r.status === "success" ? "success" : "FAILED"} ${hash} gasUsed ${r.gasUsed}`);
  if (r.status !== "success") throw new Error(`${label} failed`);
  return hash;
}
async function send(label: string, to: Address, value: bigint) {
  const w = wallet(funder);
  const gas = await pub.estimateGas({ account: funder, to, value });
  const hash = await w.sendTransaction({ to, value, chain, gas: (gas * BigInt(12)) / BigInt(10) });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} | est.gas ${gas} | ${r.status === "success" ? "success" : "FAILED"} ${hash}`);
  if (r.status !== "success") throw new Error(`${label} failed`);
}
const api = async (path: string, body?: unknown, auth = false) => {
  const operator = auth ? /OPERATOR_TOKEN=(.*)/.exec(readFileSync(`${SEC}/operator.env`, "utf8"))?.[1]?.trim() : undefined;
  const res = await fetch(`${BASE}${path}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(operator && { authorization: `Bearer ${operator}` }) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path} ${res.status} ${JSON.stringify(json)}`);
  return json;
};
const bal = async (a: Address) => ((await pub.readContract({ address: USD, abi, functionName: "balanceOf", args: [a] })) as bigint);
const fmt = (v: bigint) => `${Number(v) / 1e6} mUSD`;
const STATE = "/tmp/x407-quick-barter.json";
const state = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {});

async function setup() {
  console.log(`seller ${seller.address}\nbuyer  ${buyer.address}\nfinder ${finder.address}`);
  for (const [name, who] of [["buyer", buyer], ["finder", finder]] as const) {
    if ((await pub.getBalance({ address: who.address })) < BigInt(1_000_000_000_000_000_000)) await send(`TEST sends 3 HBAR to ${name}`, who.address, BigInt(3_000_000_000_000_000_000));
    if ((await pub.readContract({ address: CIRCLE, abi, functionName: "statusOf", args: [who.address] })) === 0) {
      await tx(`${name} mUSD faucet`, who, { address: USD, functionName: "faucet", args: [who.address, BigInt(200) * U] });
      await tx(`${name} approves circle`, who, { address: USD, functionName: "approve", args: [CIRCLE, BigInt(1000) * U] });
      await tx(`${name} joins circle (stake ${name === "buyer" ? 100 : 50} mUSD)`, who, { address: CIRCLE, functionName: "join", args: [(name === "buyer" ? BigInt(100) : BigInt(50)) * U] });
    }
  }
  // the seller pays the finder in cash, and needs gas for the lock
  if ((await pub.getBalance({ address: seller.address })) < BigInt(1_500_000_000_000_000_000)) await send("TEST tops up the seller with 2 HBAR", seller.address, BigInt(2_000_000_000_000_000_000));
  await tx("seller approves escrow for the tokens", seller, { address: TOKEN, functionName: "approve", args: [ESCROW, BigInt(300) * BigInt(10) ** BigInt(18)] });
  await tx("buyer approves circle for payment", buyer, { address: USD, functionName: "approve", args: [CIRCLE, BigInt(1000) * U] });
  await tx("seller approves circle for payment", seller, { address: USD, functionName: "approve", args: [CIRCLE, BigInt(1000) * U] });
  await tx("seller mUSD faucet (to pay the finder)", seller, { address: USD, functionName: "faucet", args: [seller.address, BigInt(20) * U] });
}

async function listing() {
  const now = Math.floor(Date.now() / 1000);
  const l: Listing = {
    seller: seller.address, offer: "300 demo tokens (ERC-20) held in escrow", assetType: "fungible-token", assetClass: "A", want: "credit", value: String(BigInt(20) * U),
    terms: "Quick barter demo: 10% discount, 5% of the value to the finder, 5% cashback", expiresAt: now + 3600, discountBps: 1000, acceptPayment: "credit", discoverable: true,
    nonce: now, cashbackBps: 500, searchShareBps: 500,
  };
  const id = listingId(l);
  const signature = await seller.signMessage({ message: signingText(l) });
  const posted = await api("/api/circle/listings", { ...l, signature });
  console.log("listing posted", id, "hcs seq", posted.sequenceNumber);
  for (let i = 0; i < 20 && !(await api("/api/circle/listings")).listings.some((x: { id: string }) => x.id === id); i++) await sleep(3);
  console.log("discoverable in GET /api/circle/listings: yes");
  const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address, finder.address) });
  const acc = await api(`/api/circle/listings/${id}/accept`, { buyer: buyer.address, signature: accSig, finder: finder.address });
  console.log("accepted by the buyer with the finder", finder.address, "hcs seq", acc.sequenceNumber);
  writeFileSync(STATE, JSON.stringify({ id }));
}

async function trade() {
  const { id } = state();
  const EL = 300;
  let epoch = Number(await pub.readContract({ address: CIRCLE, abi, functionName: "currentEpoch" }));
  const startOf = async (e: number) => Number(await pub.readContract({ address: CIRCLE, abi, functionName: "epochStart", args: [BigInt(e)] }));
  if (Number((await startOf(epoch)) + EL) - Math.floor(Date.now() / 1000) < 200) {
    const wait = (await startOf(epoch)) + EL - Math.floor(Date.now() / 1000) + 3;
    console.log(`waiting ${wait}s for the next epoch`);
    await sleep(wait);
    epoch += 1;
  }
  const start = await startOf(epoch);
  console.log("epoch", epoch);
  await tx("seller locks 300 tokens for the buyer at 19 mUSD (ERC-20 escrow)", seller, { address: ESCROW, functionName: "lockAsset", args: [buyer.address, TOKEN, 2, BigInt(0), BigInt(300) * BigInt(10) ** BigInt(18), BigInt(19) * U, BigInt(epoch)] });
  const dealId = await pub.readContract({ address: ESCROW, abi, functionName: "dealCount" });
  const prep = await api("/api/circle/bundles/prepare", { deals: [id] });
  if (prep.epoch !== epoch) throw new Error(`prepared for epoch ${prep.epoch}, expected ${epoch}`);
  console.log("legs:", prep.legs.map((l: { debtor: string; creditor: string; amount: string }) => `${l.debtor.slice(0, 8)}→${l.creditor.slice(0, 8)} ${fmt(BigInt(l.amount))}`).join("; "));
  const accounts = [seller, buyer, finder];
  const by = (a: string) => accounts.find((x) => x.address.toLowerCase() === a.toLowerCase())!;
  const voucherSignatures: Hex[] = [];
  for (const l of prep.legs) {
    voucherSignatures.push(await by(l.debtor).signTypedData({
      domain: { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE },
      types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] },
      primaryType: "Voucher", message: { epoch: BigInt(epoch), debtor: l.debtor, creditor: l.creditor, cumulative: BigInt(l.cumulative), nonce: BigInt(l.nonce) },
    }));
  }
  const partySignatures: Hex[] = [];
  for (const p of prep.parties) {
    partySignatures.push(await by(p).signTypedData({
      domain: { name: "X407", version: "1", chainId: 296, verifyingContract: BUNDLES }, types: { BundleTerms: [{ name: "termsHash", type: "bytes32" }] }, primaryType: "BundleTerms", message: { termsHash: prep.termsHash },
    }));
  }
  const relayed = await api("/api/circle/bundles", { deals: [id], epoch, voucherSignatures, partySignatures }, true);
  console.log("commitBundle", relayed.txHash, "termsHash", relayed.termsHash, "hcs seq", relayed.sequenceNumber, "committed:", await pub.readContract({ address: BUNDLES, abi, functionName: "isCommitted", args: [relayed.termsHash] }));
  const rem = async (d: Address, c: Address) => (await pub.readContract({ address: CIRCLE, abi, functionName: "remaining", args: [BigInt(epoch), d, c] })) as bigint;
  console.log(`remaining: buyer→seller ${fmt(await rem(buyer.address, seller.address))}, seller→finder ${fmt(await rem(seller.address, finder.address))}, seller→buyer ${fmt(await rem(seller.address, buyer.address))}`);
  const wake = async (offset: number) => { const w = start + offset - Math.floor(Date.now() / 1000) + 3; if (w > 0) { console.log(`waiting ${w}s`); await sleep(w); } };
  await wake(EL);
  await tx("clearCycle [buyer, seller] (two-party cycle)", buyer, { address: CIRCLE, functionName: "clearCycle", args: [BigInt(epoch), [buyer.address, seller.address]] });
  console.log(`remaining after clearing: buyer→seller ${fmt(await rem(buyer.address, seller.address))}, seller→buyer ${fmt(await rem(seller.address, buyer.address))}`);
  await wake(EL + 180);
  const before = { finder: await bal(finder.address) };
  await tx("buyer settles the rest to the seller", buyer, { address: CIRCLE, functionName: "settle", args: [BigInt(epoch), seller.address] });
  await tx("seller settles the finder share", seller, { address: CIRCLE, functionName: "settle", args: [BigInt(epoch), finder.address] });
  console.log("isPaid:", await pub.readContract({ address: ESCROW, abi, functionName: "isPaid", args: [dealId] }));
  await tx("completeEscrow releases the tokens to the buyer", seller, { address: ESCROW, functionName: "completeEscrow", args: [dealId] });
  console.log("finder received", fmt((await bal(finder.address)) - before.finder), "; buyer tokens", (await pub.readContract({ address: TOKEN, abi, functionName: "balanceOf", args: [buyer.address] })).toString());
  console.log("done");
}

const stage = process.argv[2];
await (stage === "setup" ? setup() : stage === "listing" ? listing() : stage === "trade" ? trade() : Promise.reject(new Error("usage: setup | listing | trade")));
