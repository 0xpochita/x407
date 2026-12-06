// Live proof of encrypted license delivery on Hedera testnet (circle 0xa9bd…0f87, X407Deals 0x4d20…9032, HCS topic of the board).
//   X407_SECRETS=<dir> bun scripts/license-proof.ts            (run from apps/web; the app is https://x407-live.vercel.app unless X407_BASE_URL is set)
// Two sales of a license file go through the app's own marketplace API (signed listing, accept with a buyer X25519 key, seller delivers the
// file encrypted and the AES key sealed to the buyer, buyer verdict) plus an X407Deals bond on chain:
//   (a) the delivered file's Merkle root equals the listing's fileRoot: the buyer confirms, the bundle registers the buyer's voucher, the buyer pays
//       the remainder in cash in the Payment phase, and the seller's bond is released back to it;
//   (b) the delivered file differs from the listing's fileRoot: the buyer proves it with a Merkle chunk proof (the server checks it), bundles/prepare
//       refuses (409) so no voucher is ever registered, and on chain the buyer disputes and the arbiter rules the bond to the buyer.
// Keys come from files and are never printed. TEST only funds the two members, at most X407_PROOF_TEST_CAP_HBAR (default 3), and keeps its floor.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { bundleTermsHash, signBundleTerms, signVoucher } from "@x407/sdk/barter";
import { createPublicClient, createWalletClient, defineChain, formatEther, getAddress, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { acceptText, deliveredText, verdictText } from "../src/lib/circle/deals";
import { decryptPayload, encryptPayload, generateSealKeypair, keyCommitment, merkleTree, sealKey, unsealKey } from "../src/lib/circle/digital-delivery";
import { signingText, type Listing } from "../src/lib/circle/listings";
import { PHASE, retryEstimate, waitForPhase } from "../../../packages/demo/src/phase";

const BASE = (process.env.X407_BASE_URL || "https://x407-live.vercel.app").replace(/\/$/, "");
const RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const SEC = process.env.X407_SECRETS;
if (!SEC) throw new Error("set X407_SECRETS to the directory with the account files");
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8"));
const CIRCLE = getAddress(DEPLOY.contracts.X407Circle.address);
const BUNDLES = getAddress(DEPLOY.contracts.X407Bundles.address);
const USD = getAddress(DEPLOY.contracts.MockUSD.address);
const DEALS = getAddress(DEPLOY.parityAddons.contracts.X407Deals.address);
const TOPIC = process.env.HCS_TOPIC_ID || "0.0.11747733";
const TEST_CAP = parseEther(process.env.X407_PROOF_TEST_CAP_HBAR || "3");
const TEST_FLOOR = parseEther("15");
const U = 1_000_000n;
const OUT = process.env.X407_PROOF_OUT || "/tmp/x407-license-proof.json";

const key = (raw: string) => `0x${raw.replace(/^0x/, "").slice(-64)}` as Hex;
const json = (f: string) => JSON.parse(readFileSync(`${SEC}/${f}`, "utf8"));
const hedera = json("hedera-testnet.json");
const test = privateKeyToAccount(key(hedera.test.privateKey));
const arbiter = privateKeyToAccount(key(hedera.borrower.privateKey)); // the temporary arbiter of X407Deals; used for rule() only
const seller = privateKeyToAccount(key(json("erc20-demo-buyer.json").privateKey)); // member 0x3521
const buyer = privateKeyToAccount(key(json("quick-barter-demo.json").buyer)); // member 0x83eb
const operator = existsSync(`${SEC}/operator.env`) ? readFileSync(`${SEC}/operator.env`, "utf8").match(/^OPERATOR_TOKEN=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "") : undefined;
if (!operator) throw new Error("OPERATOR_TOKEN missing in operator.env");

const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC), pollingInterval: 400 });
const abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)", "function allowance(address owner, address spender) view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  "function open(address buyer, bytes32 termsHash, uint256 bond, uint64 deliverBy, uint64 window) returns (uint256)", "function markDelivered(uint256 dealId)", "function confirm(uint256 dealId)", "function dispute(uint256 dealId)", "function rule(uint256 dealId, uint256 toBuyer)",
  "function dealCount() view returns (uint256)", "function arbiter() view returns (address)", "function isMember(address) view returns (bool)",
  "function deals(uint256 dealId) view returns ((address seller, address buyer, uint256 bond, bytes32 termsHash, uint64 deliverBy, uint64 window, uint64 deliveredAt, uint64 disputedAt, uint8 status))",
  "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)", "function epochLength() view returns (uint64)", "function phaseOf(uint64) view returns (uint8)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns ((uint256 cumulative, uint256 cleared, uint256 paid, uint64 nonce))",
  "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)", "function settle(uint64 epoch, address creditor) returns (uint256)",
]);
const STATUS = ["None", "Open", "Delivered", "Disputed", "Released", "Ruled", "Refunded", "Cancelled"];
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hbar = (v: bigint) => Number(formatEther(v)).toFixed(4);
const mu = (v: bigint) => `${Number(v) / 1e6} mUSD`;
const link = (h: string) => `https://hashscan.io/testnet/transaction/${h}`;
const read = <T,>(address: Address, functionName: string, args: readonly unknown[] = []) => pub.readContract({ address, abi, functionName, args } as never) as Promise<T>;
const mUsd = (a: Address) => read<bigint>(USD, "balanceOf", [a]);
const log: Record<string, unknown> = { base: BASE, circle: CIRCLE, deals: DEALS, txs: [] as unknown[], hcs: [] as unknown[] };
const save = () => writeFileSync(OUT, JSON.stringify(log, (_, v) => (typeof v === "bigint" ? v.toString() : v), 1));

type Acct = ReturnType<typeof privateKeyToAccount>;
async function tx(label: string, who: Acct, address: Address, functionName: string, args: readonly unknown[] = []): Promise<Hex> {
  const hash = await createWalletClient({ account: who, chain, transport: http(RPC) }).writeContract({ address, abi, functionName, args, chain } as never);
  const r = await pub.waitForTransactionReceipt({ hash });
  const cost = r.gasUsed * r.effectiveGasPrice;
  console.log(`${label}: ${r.status} ${link(hash)} (${hbar(cost)} HBAR gas)`);
  (log.txs as unknown[]).push({ label, hash, from: who.address, status: r.status, gasHbar: hbar(cost) });
  save();
  if (r.status !== "success") throw new Error(`${label} reverted`);
  return hash;
}
async function guardedFund(to: Acct, minTarget: bigint) {
  const have = await pub.getBalance({ address: to.address });
  if (have >= minTarget) return;
  const top = ((minTarget - have) / parseEther("0.05") + 1n) * parseEther("0.05");
  const start = BigInt(log.testStart as string);
  const bal = await pub.getBalance({ address: test.address });
  if (start - bal + top + parseEther("0.05") > TEST_CAP || bal - top < TEST_FLOOR) throw new Error(`TEST guard: spent ${hbar(start - bal)} of ${hbar(TEST_CAP)} HBAR, balance ${hbar(bal)}; stopped`);
  const hash = await createWalletClient({ account: test, chain, transport: http(RPC) }).sendTransaction({ to: to.address, value: top });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`TEST sends ${hbar(top)} HBAR to ${short(to.address)}: ${r.status} ${link(hash)}`);
  (log.txs as unknown[]).push({ label: `fund ${short(to.address)}`, hash, from: test.address, status: r.status });
  save();
}

async function api(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${path}`, { method: body === undefined ? "GET" : "POST", headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }), cache: "no-store" });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function waitHcs(label: string, seq: number) {
  for (let i = 0; i < 24; i++) {
    const r = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/topics/${TOPIC}/messages/${seq}`);
    if (r.ok) { console.log(`  HCS ${TOPIC} #${seq} (${label}) visible on the mirror node`); (log.hcs as unknown[]).push({ label, seq }); save(); return; }
    await sleep(1.5);
  }
  throw new Error(`HCS #${seq} (${label}) not visible after 36 s`);
}
async function mirror(hash: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/contracts/results/${hash}`);
    if (r.ok) return ((await r.json()) as { result?: string }).result ?? "?";
    await sleep(3);
  }
  return "not found";
}

// ------------------------------------------------------------------------------------------------ the license file
const FILE_SIZE_CHUNK = 256;
const goodFile = Uint8Array.from(Buffer.from(["L0", "L1", "L2", "L3"].map((s) => s.repeat(128)).join(""), "utf8")); // 4 chunks of 256 bytes
const goodTree = merkleTree(goodFile, FILE_SIZE_CHUNK);
const badFile = Uint8Array.from(goodFile);
badFile[300] ^= 0x55; // the seller delivers a file that is not the one the listing commits to
const badTree = merkleTree(badFile, FILE_SIZE_CHUNK);
assert.notEqual(badTree.root, goodTree.root);

type Sale = { name: string; id: string; listing: Listing; key: Hex; enc: ReturnType<typeof encryptPayload>; seal: ReturnType<typeof generateSealKeypair>; sealed: ReturnType<typeof sealKey>; dealId?: bigint };
let nonce = Math.floor(Date.now() / 1000);
async function list(name: string, delivered: Uint8Array, price: string): Promise<Sale> {
  const k = `0x${randomBytes(32).toString("hex")}` as Hex;
  const enc = encryptPayload(delivered, k);
  const now = Math.floor(Date.now() / 1000);
  const listing: Listing = {
    seller: seller.address, offer: `Dataset license (${name})`, assetType: "dataset", assetClass: "D", want: "circle-credit", value: price, terms: "Live testnet license delivery proof", expiresAt: now + 7200,
    discountBps: 0, acceptPayment: "both", discoverable: false, nonce: nonce++,
    fileRoot: goodTree.root, fileSize: goodTree.size, chunkSize: FILE_SIZE_CHUNK, keyCommitment: keyCommitment(k), ciphertextHash: enc.ciphertextHash, // the listing always commits to the GOOD file's root
  };
  const signature = await seller.signMessage({ message: signingText(listing) });
  const r = await api("/api/circle/listings", { ...listing, signature });
  assert.equal(r.status, 200, `listing ${name}: ${JSON.stringify(r)}`);
  console.log(`${name}: listed ${r.data.id} with fileRoot ${goodTree.root.slice(0, 14)}… (HCS #${r.data.sequenceNumber})`);
  await waitHcs(`${name} listing`, r.data.sequenceNumber);
  const seal = generateSealKeypair();
  const sig = await buyer.signMessage({ message: acceptText(r.data.id, buyer.address, undefined, seal.publicKey) });
  const acc = await api(`/api/circle/listings/${r.data.id}/accept`, { buyer: buyer.address, buyerSealPub: seal.publicKey, signature: sig });
  assert.equal(acc.status, 200, `accept ${name}: ${JSON.stringify(acc)}`);
  await waitHcs(`${name} accept`, acc.data.sequenceNumber);
  return { name, id: r.data.id, listing, key: k, enc, seal, sealed: sealKey(k, seal.publicKey) };
}
async function deliver(s: Sale) {
  const evidence = `vault://license-${s.name}`;
  const signature = await seller.signMessage({ message: deliveredText(s.id, evidence, s.sealed, s.enc.ciphertextHash) });
  const r = await api(`/api/circle/deals/${s.id}/delivered`, { evidence, sealedKey: s.sealed, ciphertextHash: s.enc.ciphertextHash, encryptedFile: { ciphertext: s.enc.ciphertext, iv: s.enc.iv, tag: s.enc.tag }, signature });
  assert.equal(r.status, 200, `delivered ${s.name}: ${JSON.stringify(r)}`);
  await waitHcs(`${s.name} delivered`, r.data.sequenceNumber);
}
/** What the buyer does with what it received: unseal the key, decrypt, hash the chunks and compare with the listing's root. */
function buyerCheck(s: Sale) {
  const got = unsealKey(s.sealed, s.seal.privateKey);
  const file = decryptPayload(s.enc, got);
  const tree = merkleTree(file, FILE_SIZE_CHUNK);
  return { tree, matches: tree.root.toLowerCase() === (s.listing.fileRoot as string).toLowerCase() };
}
async function openBond(s: Sale, bond: bigint) {
  const termsHash = s.id as Hex; // the listing id is the keccak256 of the signed listing, which includes the fileRoot
  const deliverBy = BigInt(Math.floor(Date.now() / 1000) + 3600);
  await tx(`${s.name}: seller opens the bond (${mu(bond)}) for listing ${short(s.id)}`, seller, DEALS, "open", [buyer.address, termsHash, bond, deliverBy, 300n]);
  s.dealId = await read<bigint>(DEALS, "dealCount");
  await tx(`${s.name}: seller marks deal #${s.dealId} delivered`, seller, DEALS, "markDelivered", [s.dealId]);
}

// ------------------------------------------------------------------------------------------------ main
async function main() {
  console.log(`seller ${seller.address} (member), buyer ${buyer.address} (member), arbiter ${arbiter.address} (borrower), app ${BASE}`);
  assert.equal(getAddress(await read<Address>(DEALS, "arbiter")), arbiter.address, "the arbiter of X407Deals is not the borrower account");
  assert.ok(await read<boolean>(CIRCLE, "isMember", [seller.address]) && (await read<boolean>(CIRCLE, "isMember", [buyer.address])), "seller and buyer must be circle members");
  log.testStart = String(await pub.getBalance({ address: test.address }));
  const snap = async () => ({ sellerMusd: await mUsd(seller.address), buyerMusd: await mUsd(buyer.address), dealsMusd: await mUsd(DEALS), sellerHbar: await pub.getBalance({ address: seller.address }), buyerHbar: await pub.getBalance({ address: buyer.address }), testHbar: await pub.getBalance({ address: test.address }), arbiterHbar: await pub.getBalance({ address: arbiter.address }) });
  const before = await snap();
  console.log(`before: seller ${mu(before.sellerMusd)} ${hbar(before.sellerHbar)} HBAR, buyer ${mu(before.buyerMusd)} ${hbar(before.buyerHbar)} HBAR, Deals holds ${mu(before.dealsMusd)}, TEST ${hbar(before.testHbar)} HBAR, arbiter ${hbar(before.arbiterHbar)} HBAR`);
  assert.ok(before.arbiterHbar > parseEther("0.3"), "the arbiter needs about 0.3 HBAR for rule()");
  await guardedFund(seller, parseEther("1.3"));
  await guardedFund(buyer, parseEther("1.1"));
  if ((await read<bigint>(USD, "allowance", [seller.address, DEALS])) < 20n * U) await tx("seller approves X407Deals for the bonds", seller, USD, "approve", [DEALS, 100n * U]);

  const PRICE_A = 1_000_000n, PRICE_B = 600_000n, BOND = 2n * U;
  // ---- (a) the delivered file matches the listing
  console.log("\n=== (a) matching file ===");
  const a = await list("matching", goodFile, String(PRICE_A));
  await openBond(a, BOND);
  await deliver(a);
  const checkA = buyerCheck(a);
  console.log(`(a) listing fileRoot ${goodTree.root}\n(a) delivered file root ${checkA.tree.root}\n(a) buyer check: ${checkA.matches ? "MATCH" : "DIFFERENT"}`);
  assert.ok(checkA.matches);
  const falseProof = await buyer.signMessage({ message: verdictText("dispute", a.id) });
  const rejected = await api(`/api/circle/deals/${a.id}/dispute`, { signature: falseProof, proof: { kind: "merkle-mismatch", buyerSealPriv: a.seal.privateKey, chunkIndex: 1, merkleProof: checkA.tree.proof(1), encryptedPayload: { ciphertext: a.enc.ciphertext, iv: a.enc.iv, tag: a.enc.tag } } });
  assert.equal(rejected.status, 409, `a false cheating claim must be rejected: ${JSON.stringify(rejected)}`);
  console.log(`(a) a false cheating proof against the matching file is rejected by the server: HTTP ${rejected.status} (${rejected.data.error})`);
  const conf = await api(`/api/circle/deals/${a.id}/confirm`, { signature: await buyer.signMessage({ message: verdictText("confirm", a.id) }) });
  assert.equal(conf.status, 200, `confirm: ${JSON.stringify(conf)}`);
  await waitHcs("matching confirm", conf.data.sequenceNumber);
  const sellerBeforeBond = await mUsd(seller.address);
  await tx(`(a) buyer confirms deal #${a.dealId} on chain: the bond goes back to the seller`, buyer, DEALS, "confirm", [a.dealId]);
  console.log(`(a) seller got ${mu((await mUsd(seller.address)) - sellerBeforeBond)} back from the bond; deal status ${STATUS[(await read<{ status: number }>(DEALS, "deals", [a.dealId])).status]}`);

  // ---- (b) the delivered file differs from the listing
  console.log("\n=== (b) file that differs from the listing ===");
  const b = await list("differing", badFile, String(PRICE_B));
  await openBond(b, BOND);
  await deliver(b);
  const checkB = buyerCheck(b);
  console.log(`(b) listing fileRoot ${goodTree.root}\n(b) delivered file root ${checkB.tree.root}\n(b) buyer check: ${checkB.matches ? "MATCH" : "DIFFERENT"}`);
  assert.ok(!checkB.matches);
  const dispute = await api(`/api/circle/deals/${b.id}/dispute`, {
    signature: await buyer.signMessage({ message: verdictText("dispute", b.id) }),
    proof: { kind: "merkle-mismatch", buyerSealPriv: b.seal.privateKey, chunkIndex: 1, chunk: `0x${Buffer.from(checkB.tree.chunks[1]!).toString("hex")}`, merkleProof: checkB.tree.proof(1), encryptedPayload: { ciphertext: b.enc.ciphertext, iv: b.enc.iv, tag: b.enc.tag } },
  });
  assert.equal(dispute.status, 200, `dispute: ${JSON.stringify(dispute)}`);
  assert.equal(dispute.data.cheatingProved, true);
  console.log(`(b) the server verified the Merkle proof: cheatingProved=${dispute.data.cheatingProved}, reason ${dispute.data.reason}`);
  await waitHcs("differing dispute", dispute.data.sequenceNumber);
  const prepB = await api("/api/circle/bundles/prepare", { deals: [b.id] });
  assert.equal(prepB.status, 409, `bundles/prepare must refuse the disputed deal: ${JSON.stringify(prepB)}`);
  console.log(`(b) bundles/prepare for the disputed deal: HTTP ${prepB.status} (${prepB.data.error}); no voucher can be registered for it`);
  const buyerBeforeRule = await mUsd(buyer.address), sellerBeforeRule = await mUsd(seller.address);
  await tx(`(b) buyer disputes deal #${b.dealId} on chain`, buyer, DEALS, "dispute", [b.dealId]);
  await tx(`(b) arbiter rules the whole bond (${mu(BOND)}) to the buyer`, arbiter, DEALS, "rule", [b.dealId, BOND]);
  const dealB = await read<{ status: number }>(DEALS, "deals", [b.dealId]);
  console.log(`(b) deal #${b.dealId} status ${STATUS[dealB.status]}; buyer +${mu((await mUsd(buyer.address)) - buyerBeforeRule)}, seller +${mu((await mUsd(seller.address)) - sellerBeforeRule)} (nothing paid to the seller)`);
  log.caseB = { status: STATUS[dealB.status], dealId: String(b.dealId), buyerGot: String((await mUsd(buyer.address)) - buyerBeforeRule), sellerGot: String((await mUsd(seller.address)) - sellerBeforeRule) };

  // ---- (a) payment: the bundle registers the buyer's voucher in a fresh Open epoch, then cash in Payment
  console.log("\n=== (a) payment through the circle ===");
  let ep = await read<bigint>(CIRCLE, "currentEpoch");
  const [genesis, length] = await Promise.all([read<bigint>(CIRCLE, "epochStart", [1n]), read<bigint>(CIRCLE, "epochLength")]);
  const lastBlock = async () => Number((await pub.getBlock({ blockTag: "latest" })).timestamp);
  if (genesis + ep * length - BigInt(await lastBlock()) < 100n) { const old = ep; console.log("waiting for the next epoch (chain time)"); while ((ep = await read<bigint>(CIRCLE, "currentEpoch")) === old) await sleep(2); }
  console.log(`epoch ${ep} is Open for about ${Number(genesis + ep * length) - (await lastBlock())} s more`);
  const prep = await api("/api/circle/bundles/prepare", { deals: [a.id] });
  assert.equal(prep.status, 200, `prepare (a): ${JSON.stringify(prep)}`);
  const p = prep.data as { epoch: number; parties: Address[]; salt: Hex; termsHash: Hex; legs: { debtor: Address; creditor: Address; cumulative: string; nonce: string }[] };
  assert.equal(p.legs.length, 1);
  assert.equal(p.legs[0]!.debtor.toLowerCase(), buyer.address.toLowerCase());
  assert.equal(p.legs[0]!.creditor.toLowerCase(), seller.address.toLowerCase());
  assert.equal(BigInt(p.legs[0]!.cumulative), PRICE_A, "only the matching deal is billed");
  const vSigs = await Promise.all(p.legs.map((l) => signVoucher(CIRCLE, { epoch: BigInt(p.epoch), debtor: l.debtor, creditor: l.creditor, cumulative: BigInt(l.cumulative), nonce: BigInt(l.nonce) }, buyer)));
  const bundle = { epoch: BigInt(p.epoch), parties: p.parties, salt: p.salt, legs: p.legs.map((l, i) => ({ epoch: BigInt(p.epoch), debtor: l.debtor, creditor: l.creditor, cumulative: BigInt(l.cumulative), nonce: BigInt(l.nonce), voucherSignature: vSigs[i]! })) };
  assert.equal(bundleTermsHash(bundle), p.termsHash);
  const signer = (x: Address) => (x.toLowerCase() === seller.address.toLowerCase() ? seller : buyer);
  const partySigs = await Promise.all(p.parties.map((x) => signBundleTerms(BUNDLES, CIRCLE, bundle, signer(x))));
  const relay = await api("/api/circle/bundles", { deals: [a.id], epoch: p.epoch, voucherSignatures: vSigs, partySignatures: partySigs }, { authorization: `Bearer ${operator}` });
  assert.equal(relay.status, 200, `bundle: ${JSON.stringify(relay)}`);
  const rc = await pub.getTransactionReceipt({ hash: relay.data.txHash });
  assert.equal(rc.status, "success");
  console.log(`(a) bundle with the buyer's voucher (${mu(PRICE_A)}) registered on chain: ${link(relay.data.txHash)} (HCS #${relay.data.sequenceNumber})`);
  (log.txs as unknown[]).push({ label: "bundle (voucher for the matching deal)", hash: relay.data.txHash, from: "server relayer", status: rc.status });
  await waitHcs("bundle", relay.data.sequenceNumber);
  const prepB2 = await api("/api/circle/bundles/prepare", { deals: [b.id] });
  assert.equal(prepB2.status, 409);
  const e = await read<{ cumulative: bigint; cleared: bigint; paid: bigint }>(CIRCLE, "edge", [ep, buyer.address, seller.address]);
  console.log(`edge ${short(buyer.address)} -> ${short(seller.address)} in epoch ${ep}: cumulative ${mu(e.cumulative)} (only the matching sale)`);
  assert.equal(e.cumulative, PRICE_A);

  const phaseNow = async () => Number(await read<bigint>(CIRCLE, "phaseOf", [ep]));
  console.log("waiting for the Payment phase on chain");
  await waitForPhase({ read: phaseNow, atLeast: PHASE.Payment, sleep, pollSeconds: 3, maxPolls: 300 });
  const sellerBeforeCash = await mUsd(seller.address);
  const left = await read<bigint>(CIRCLE, "remaining", [ep, buyer.address, seller.address]);
  await retryEstimate(() => tx(`(a) buyer pays the seller ${mu(left)} in cash (settle)`, buyer, CIRCLE, "settle", [ep, seller.address]), { sleep, tries: 3, backoffSeconds: 1, stillOpen: async () => (await phaseNow()) < PHASE.Final });
  const sellerGotCash = (await mUsd(seller.address)) - sellerBeforeCash;
  console.log(`(a) seller received ${mu(sellerGotCash)} in cash; remaining on the edge now ${mu(await read<bigint>(CIRCLE, "remaining", [ep, buyer.address, seller.address]))}`);

  // ---- the end state and the mirror node
  const after = await snap();
  console.log(`\nafter: seller ${mu(after.sellerMusd)} (was ${mu(before.sellerMusd)}), buyer ${mu(after.buyerMusd)} (was ${mu(before.buyerMusd)}), Deals holds ${mu(after.dealsMusd)} (was ${mu(before.dealsMusd)})`);
  console.log(`HBAR: TEST ${hbar(before.testHbar)} -> ${hbar(after.testHbar)} (used ${hbar(before.testHbar - after.testHbar)}), seller ${hbar(before.sellerHbar)} -> ${hbar(after.sellerHbar)}, buyer ${hbar(before.buyerHbar)} -> ${hbar(after.buyerHbar)}, arbiter ${hbar(before.arbiterHbar)} -> ${hbar(after.arbiterHbar)}`);
  // seller: -2 bond (a) -2 bond (b) +2 bond back (a) +1 cash; so net -1 mUSD against its start; the buyer: +2 from the bond of (b), -1 cash
  assert.equal(after.sellerMusd - before.sellerMusd, -BOND + PRICE_A, "seller: lost the bond of the cheating sale, got the price of the honest one");
  assert.equal(after.buyerMusd - before.buyerMusd, BOND - PRICE_A, "buyer: got the bond of the cheating sale, paid for the honest one");
  log.before = before; log.after = after; log.epoch = String(ep); log.fileRoots = { listing: goodTree.root, matching: checkA.tree.root, differing: checkB.tree.root };
  let bad = 0;
  for (const t of log.txs as { hash: string; label: string }[]) { const r = await mirror(t.hash); (t as Record<string, unknown>).mirror = r; if (r !== "SUCCESS") { bad++; console.log(`mirror: ${t.label} ${t.hash} -> ${r}`); } }
  console.log(`mirror node: ${(log.txs as unknown[]).length - bad} of ${(log.txs as unknown[]).length} transactions SUCCESS`);
  save();
  console.log(`details saved to ${OUT}`);
}
main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message.split("\n")[0] : e); save(); process.exit(1); });
