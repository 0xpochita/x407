#!/usr/bin/env node
// Live testnet demo: one-time encrypted code sale through https://x407-live.vercel.app + Hedera testnet (chain 296).
// Reads keys from <workspace>/.secrets (never printed). Flow:
//   1) Encrypted code listing (ciphertextHash + keyCommitment) -> accept -> voucher -> key release -> decrypt -> confirm
//   2) Bundle commit via server relayer (registers voucher on-chain + HCS)
//   3) Second code sale -> refute ("code already used") -> verify prepare=409 and re-list=409 (exclusivity)
//   4) Wait for Payment phase -> estimate gas -> buyer settles voucher in cash on X407Circle
import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const require = createRequire(resolve(repoRoot, "apps/web/package.json"));
const {
  createPublicClient, createWalletClient, defineChain, formatEther, http, keccak256, parseAbi, toBytes,
} = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { bundleTermsHash, signBundleTerms, signVoucher } = await import(resolve(repoRoot, "packages/sdk/dist/barter.js"));

const BASE = (process.env.X407_BASE_URL || "https://x407-live.vercel.app").replace(/\/$/, "");
const RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const SECDIR = process.env.X407_SECRETS || resolve(repoRoot, "../../.secrets");
const deployment = JSON.parse(readFileSync(resolve(repoRoot, "packages/contracts/deployments/hedera-testnet.json"), "utf8"));
const CIRCLE = deployment.contracts.X407Circle.address;
const BUNDLES = deployment.contracts.X407Bundles.address;

const sellerSecret = JSON.parse(readFileSync(resolve(SECDIR, "erc20-demo-buyer.json"), "utf8"));
const buyerSecret = JSON.parse(readFileSync(resolve(SECDIR, "quick-barter-demo.json"), "utf8"));
const operatorEnvPath = resolve(SECDIR, "operator.env");
const operatorToken = existsSync(operatorEnvPath)
  ? (readFileSync(operatorEnvPath, "utf8").match(/^OPERATOR_TOKEN=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "") ?? "")
  : "";
if (!operatorToken) throw new Error("OPERATOR_TOKEN missing in .secrets/operator.env");

const pk = (raw) => (raw.startsWith("0x") ? raw : `0x${raw}`);
const seller = privateKeyToAccount(pk(sellerSecret.privateKey));
const buyer = privateKeyToAccount(pk(buyerSecret.buyer));

const chain = defineChain({
  id: 296,
  name: "Hedera testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  testnet: true,
});
const pub = createPublicClient({ chain, transport: http(RPC) });
const buyerWallet = createWalletClient({ account: buyer, chain, transport: http(RPC) });

const circleAbi = parseAbi([
  "function genesis() view returns (uint64)",
  "function epochLength() view returns (uint64)",
  "function clearingWindow() view returns (uint64)",
  "function paymentWindow() view returns (uint64)",
  "function currentEpoch() view returns (uint64)",
  "function phaseOf(uint64 epoch) view returns (uint8)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns (uint256 cumulative, uint256 cleared, uint256 paid, uint64 nonce)",
  "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)",
  "function exposure(address member) view returns (uint256)",
  "function settle(uint64 epoch, address creditor)",
]);

const toHex = (b) => `0x${Buffer.from(b).toString("hex")}`;
const fromHex = (h) => Uint8Array.from(Buffer.from(h.slice(2), "hex"));

function encryptCode(plaintext, keyHex) {
  const key = fromHex(keyHex);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(Buffer.from(plaintext, "utf8")), cipher.final()]);
  const ciphertext = toHex(enc);
  return {
    ciphertext,
    iv: toHex(iv),
    tag: toHex(cipher.getAuthTag()),
    ciphertextHash: keccak256(ciphertext),
    keyCommitment: keccak256(keyHex),
  };
}

function decryptCode(sealed, keyHex) {
  const decipher = createDecipheriv("aes-256-gcm", fromHex(keyHex), fromHex(sealed.iv));
  decipher.setAuthTag(fromHex(sealed.tag));
  return Buffer.concat([decipher.update(fromHex(sealed.ciphertext)), decipher.final()]).toString("utf8");
}

function canonicalListing(l) {
  const fields = ["seller", "offer", "assetType", "assetClass", "want", "value", "terms", "expiresAt", "discountBps", "acceptPayment", "discoverable", "nonce", "keyCommitment", "ciphertextHash"];
  return JSON.stringify(Object.fromEntries(fields.filter((f) => l[f] !== undefined).map((f) => [f, l[f]])));
}

async function api(path, body, headers = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOPIC_ID = process.env.HCS_TOPIC_ID || "0.0.11747733";

async function waitHcs(seq) {
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/topics/${TOPIC_ID}/messages/${seq}`);
    if (r.ok) return;
    await sleep(1500);
  }
  throw new Error(`HCS seq ${seq} not visible on mirror node after 30s`);
}

async function ensureOpenEpoch(minSecondsLeft = 90) {
  const [genesis, epochLength, clearingWindow, paymentWindow] = await Promise.all([
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "genesis" }),
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "epochLength" }),
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "clearingWindow" }),
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "paymentWindow" }),
  ]);
  let ep = Number(await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "currentEpoch" }));
  const block = await pub.getBlock({ blockTag: "latest" });
  const nowSec = Number(block.timestamp);
  let start = Number(genesis) + (ep - 1) * Number(epochLength);
  let left = start + Number(epochLength) - nowSec;
  if (left < minSecondsLeft) {
    const waitSec = Math.max(2, left + 3);
    console.log(`Waiting ${waitSec}s for next Open epoch...`);
    await sleep(waitSec * 1000);
    ep = Number(await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "currentEpoch" }));
    start = Number(genesis) + (ep - 1) * Number(epochLength);
  }
  const phase = Number(await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "phaseOf", args: [BigInt(ep)] }));
  assert.equal(phase, 1, `Expected Open phase (1), got ${phase}`);
  return { ep, start, epochLength: Number(epochLength), clearingWindow: Number(clearingWindow), paymentWindow: Number(paymentWindow) };
}

async function main() {
  console.log(`Target: ${BASE} | circle: ${CIRCLE} | seller: ${seller.address} | buyer: ${buyer.address}`);
  const [sellerHbar, buyerHbar] = await Promise.all([
    pub.getBalance({ address: seller.address }),
    pub.getBalance({ address: buyer.address }),
  ]);
  console.log(`Balances before: seller=${formatEther(sellerHbar)} HBAR, buyer=${formatEther(buyerHbar)} HBAR`);

  const { ep, start, epochLength, clearingWindow } = await ensureOpenEpoch(90);
  const now = Math.floor(Date.now() / 1000);
  console.log(`Using epoch ${ep} (Open until ${start + epochLength})`);

  // 1) Primary live one-time demo code sale
  const demoCode = `X407-DEMO-BETA-${ep}-${Date.now()}`;
  const key1 = toHex(randomBytes(32));
  const enc1 = encryptCode(demoCode, key1);
  const price1 = "1000000"; // 1 mUSD

  const listing1 = {
    seller: seller.address,
    offer: `Demo beta invite code (ep ${ep})`,
    assetType: "beta-invite",
    assetClass: "C",
    want: "circle-credit",
    value: price1,
    terms: "Live testnet one-time code demo",
    expiresAt: now + 3600,
    discountBps: 0,
    acceptPayment: "both",
    discoverable: false,
    nonce: now,
    keyCommitment: enc1.keyCommitment,
    ciphertextHash: enc1.ciphertextHash,
  };
  const listId1 = keccak256(toBytes(canonicalListing(listing1)));
  const listSig1 = await seller.signMessage({ message: `x407:listing:1:${listId1}` });
  const listRes1 = await api("/api/circle/listings", {
    ...listing1,
    signature: listSig1,
    encryptedCode: { ciphertext: enc1.ciphertext, iv: enc1.iv, tag: enc1.tag },
    key: key1,
  });
  assert.equal(listRes1.status, 200, `listing1 failed: ${JSON.stringify(listRes1)}`);
  const id1 = listRes1.data.id;
  console.log(`1) Listed code ${id1} | HCS seq ${listRes1.data.sequenceNumber}`);
  await waitHcs(listRes1.data.sequenceNumber);

  const accMsg1 = `x407:accept:1:${id1}:${buyer.address.toLowerCase()}`;
  const accSig1 = await buyer.signMessage({ message: accMsg1 });
  const accRes1 = await api(`/api/circle/listings/${id1}/accept`, { buyer: buyer.address, signature: accSig1 });
  assert.equal(accRes1.status, 200, `accept1 failed: ${JSON.stringify(accRes1)}`);
  console.log(`2) Accepted deal ${id1} | HCS seq ${accRes1.data.sequenceNumber}`);
  await waitHcs(accRes1.data.sequenceNumber);

  const edgeBefore = await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "edge", args: [BigInt(ep), buyer.address, seller.address] });
  const voucher1 = {
    epoch: BigInt(ep),
    debtor: buyer.address,
    creditor: seller.address,
    cumulative: edgeBefore[0] + BigInt(price1),
    nonce: edgeBefore[3] + BigInt(1),
  };
  const vSig1 = await signVoucher(CIRCLE, voucher1, buyer);
  const voucherPayload1 = {
    x402Version: 2,
    scheme: "x407-credit",
    network: "eip155:296",
    circle: CIRCLE,
    voucher: { ...voucher1, epoch: String(voucher1.epoch), cumulative: String(voucher1.cumulative), nonce: String(voucher1.nonce) },
    signature: vSig1,
  };

  let relRes1 = await api(`/api/circle/deals/${id1}/release`, voucherPayload1);
  if (relRes1.status === 409 && String(relRes1.data.error || "").includes("ciphertext is missing")) {
    // Vercel serverless cold/secondary instance fallback: seller re-uploads ciphertext+key via delivered on this instance.
    const ev = "live-code-vault";
    const dHash = keccak256(toBytes(JSON.stringify({ evidence: ev, ciphertextHash: enc1.ciphertextHash })));
    const dSig = await seller.signMessage({ message: `x407:delivered:1:${id1}:${dHash}` });
    const dRes = await api(`/api/circle/deals/${id1}/delivered`, {
      evidence: ev,
      ciphertextHash: enc1.ciphertextHash,
      encryptedCode: { ciphertext: enc1.ciphertext, iv: enc1.iv, tag: enc1.tag },
      key: key1,
      signature: dSig,
    });
    assert.equal(dRes.status, 200, `delivered fallback failed: ${JSON.stringify(dRes)}`);
    console.log(`   (delivered fallback seeded warm instance, HCS seq ${dRes.data.sequenceNumber})`);
    await waitHcs(dRes.data.sequenceNumber);
    relRes1 = await api(`/api/circle/deals/${id1}/release`, voucherPayload1);
  }
  assert.equal(relRes1.status, 200, `release1 failed: ${JSON.stringify(relRes1)}`);
  const decrypted1 = decryptCode(relRes1.data, relRes1.data.key);
  assert.equal(decrypted1, demoCode);
  console.log(`3) Key released | HCS seq ${relRes1.data.sequenceNumber} | decrypted="${decrypted1}"`);
  await waitHcs(relRes1.data.sequenceNumber);

  const confSig1 = await buyer.signMessage({ message: `x407:confirm:1:${id1}` });
  const confRes1 = await api(`/api/circle/deals/${id1}/confirm`, { signature: confSig1 });
  assert.equal(confRes1.status, 200, `confirm1 failed: ${JSON.stringify(confRes1)}`);
  console.log(`4) Buyer confirmed | HCS seq ${confRes1.data.sequenceNumber}`);
  await waitHcs(confRes1.data.sequenceNumber);

  const prepRes1 = await api("/api/circle/bundles/prepare", { deals: [id1] });
  assert.equal(prepRes1.status, 200, `prepare1 failed: ${JSON.stringify(prepRes1)}`);
  const prep1 = prepRes1.data;
  const voucherSigs1 = await Promise.all(
    prep1.legs.map((l) =>
      signVoucher(CIRCLE, { epoch: BigInt(prep1.epoch), debtor: l.debtor, creditor: l.creditor, cumulative: BigInt(l.cumulative), nonce: BigInt(l.nonce) }, buyer),
    ),
  );
  const partyMap = new Map([
    [seller.address.toLowerCase(), seller],
    [buyer.address.toLowerCase(), buyer],
  ]);
  const bundleObj = {
    epoch: BigInt(prep1.epoch),
    parties: prep1.parties,
    salt: prep1.salt,
    legs: prep1.legs.map((l, i) => ({ epoch: BigInt(prep1.epoch), debtor: l.debtor, creditor: l.creditor, cumulative: BigInt(l.cumulative), nonce: BigInt(l.nonce), voucherSignature: voucherSigs1[i] })),
  };
  assert.equal(bundleTermsHash(bundleObj), prep1.termsHash);
  const partySigs1 = await Promise.all(
    prep1.parties.map((p) => signBundleTerms(BUNDLES, CIRCLE, bundleObj, partyMap.get(p.toLowerCase()))),
  );
  const relayRes1 = await api(
    "/api/circle/bundles",
    { deals: [id1], epoch: prep1.epoch, voucherSignatures: voucherSigs1, partySignatures: partySigs1 },
    { authorization: `Bearer ${operatorToken}` },
  );
  assert.equal(relayRes1.status, 200, `relay1 failed: ${JSON.stringify(relayRes1)}`);
  const relayReceipt = await pub.getTransactionReceipt({ hash: relayRes1.data.txHash });
  assert.equal(relayReceipt.status, "success");
  console.log(`5) Bundle registered on-chain | tx=${relayRes1.data.txHash} status=0x1 | HCS seq ${relayRes1.data.sequenceNumber}`);

  // 2) Second code: refute ("code already used") + exclusivity check (while still in Open phase)
  const blockNow = Number((await pub.getBlock({ blockTag: "latest" })).timestamp);
  if (start + epochLength - blockNow > 30) {
    const demoCode2 = `X407-DEMO-USED-${ep}-${Date.now()}`;
    const key2 = toHex(randomBytes(32));
    const enc2 = encryptCode(demoCode2, key2);
    const price2 = "500000";
    const listing2 = {
      seller: seller.address,
      offer: `Demo gift card code (refute test ep ${ep})`,
      assetType: "gift-card-code",
      assetClass: "C",
      want: "circle-credit",
      value: price2,
      terms: "Live testnet refute exclusivity demo",
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      discountBps: 0,
      acceptPayment: "both",
      discoverable: false,
      nonce: Math.floor(Date.now() / 1000) + 1,
      keyCommitment: enc2.keyCommitment,
      ciphertextHash: enc2.ciphertextHash,
    };
    const listId2 = keccak256(toBytes(canonicalListing(listing2)));
    const listSig2 = await seller.signMessage({ message: `x407:listing:1:${listId2}` });
    const listRes2 = await api("/api/circle/listings", {
      ...listing2,
      signature: listSig2,
      encryptedCode: { ciphertext: enc2.ciphertext, iv: enc2.iv, tag: enc2.tag },
      key: key2,
    });
    assert.equal(listRes2.status, 200, `listing2 failed: ${JSON.stringify(listRes2)}`);
    const id2 = listRes2.data.id;
    await waitHcs(listRes2.data.sequenceNumber);

    const accSig2 = await buyer.signMessage({ message: `x407:accept:1:${id2}:${buyer.address.toLowerCase()}` });
    const accRes2 = await api(`/api/circle/listings/${id2}/accept`, { buyer: buyer.address, signature: accSig2 });
    assert.equal(accRes2.status, 200, `accept2 failed: ${JSON.stringify(accRes2)}`);
    await waitHcs(accRes2.data.sequenceNumber);

    const edge2 = await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "edge", args: [BigInt(ep), buyer.address, seller.address] });
    const voucher2 = {
      epoch: BigInt(ep),
      debtor: buyer.address,
      creditor: seller.address,
      cumulative: edge2[0] + BigInt(price2),
      nonce: edge2[3] + BigInt(1),
    };
    const vSig2 = await signVoucher(CIRCLE, voucher2, buyer);
    const vp2 = {
      x402Version: 2,
      scheme: "x407-credit",
      network: "eip155:296",
      circle: CIRCLE,
      voucher: { ...voucher2, epoch: String(voucher2.epoch), cumulative: String(voucher2.cumulative), nonce: String(voucher2.nonce) },
      signature: vSig2,
    };
    let relRes2 = await api(`/api/circle/deals/${id2}/release`, vp2);
    if (relRes2.status === 409 && String(relRes2.data.error || "").includes("ciphertext is missing")) {
      const ev = "live-code-vault-2";
      const dHash = keccak256(toBytes(JSON.stringify({ evidence: ev, ciphertextHash: enc2.ciphertextHash })));
      const dSig = await seller.signMessage({ message: `x407:delivered:1:${id2}:${dHash}` });
      const dRes2 = await api(`/api/circle/deals/${id2}/delivered`, {
        evidence: ev, ciphertextHash: enc2.ciphertextHash,
        encryptedCode: { ciphertext: enc2.ciphertext, iv: enc2.iv, tag: enc2.tag }, key: key2, signature: dSig,
      });
      if (dRes2.data?.sequenceNumber) await waitHcs(dRes2.data.sequenceNumber);
      relRes2 = await api(`/api/circle/deals/${id2}/release`, vp2);
    }
    assert.equal(relRes2.status, 200, `release2 failed: ${JSON.stringify(relRes2)}`);
    await waitHcs(relRes2.data.sequenceNumber);

    const refSig2 = await buyer.signMessage({ message: `x407:dispute:1:${id2}` });
    const refRes2 = await api(`/api/circle/deals/${id2}/dispute`, { signature: refSig2, reason: "code already used" });
    assert.equal(refRes2.status, 200, `refute2 failed: ${JSON.stringify(refRes2)}`);
    await waitHcs(refRes2.data.sequenceNumber);

    const prepRefuted = await api("/api/circle/bundles/prepare", { deals: [id2] });
    assert.equal(prepRefuted.status, 409, `expected 409 on refuted bundle prepare, got ${JSON.stringify(prepRefuted)}`);

    const dupListing = { ...listing2, nonce: listing2.nonce + 10 };
    const dupId = keccak256(toBytes(canonicalListing(dupListing)));
    const dupSig = await seller.signMessage({ message: `x407:listing:1:${dupId}` });
    const dupRes = await api("/api/circle/listings", { ...dupListing, signature: dupSig });
    assert.equal(dupRes.status, 409, `expected 409 on duplicate code re-list, got ${JSON.stringify(dupRes)}`);
    console.log(`6) Refute exclusivity verified | id=${id2} listSeq=${listRes2.data.sequenceNumber} accSeq=${accRes2.data.sequenceNumber} relSeq=${relRes2.data.sequenceNumber} disputeSeq=${refRes2.data.sequenceNumber} | prepare=409 relist=409`);
  } else {
    console.log("6) Skipped second refute test (too close to end of Open window)");
  }

  // 3) Wait for Payment phase of epoch `ep` and settle in cash
  const payAt = start + epochLength + clearingWindow;
  while (true) {
    const b = await pub.getBlock({ blockTag: "latest" });
    const p = Number(await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "phaseOf", args: [BigInt(ep)] }));
    if (p === 3) break;
    if (p > 3) throw new Error(`Epoch ${ep} already past Payment phase (${p})`);
    const waitSec = Math.max(5, Math.min(30, payAt - Number(b.timestamp) + 2));
    console.log(`Waiting ${waitSec}s for epoch ${ep} Payment phase (current phase=${p})...`);
    await sleep(waitSec * 1000);
  }

  const remBefore = await pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "remaining", args: [BigInt(ep), buyer.address, seller.address] });
  console.log(`Remaining on edge (${ep}, buyer->seller) before settle: ${remBefore}`);
  assert.ok(remBefore > 0n, "Expected non-zero remaining edge to settle");

  const [estGas, gasPrice] = await Promise.all([
    pub.estimateContractGas({ address: CIRCLE, abi: circleAbi, functionName: "settle", args: [BigInt(ep), seller.address], account: buyer.address }),
    pub.getGasPrice(),
  ]);
  const estCost = estGas * gasPrice;
  const curBuyerBal = await pub.getBalance({ address: buyer.address });
  console.log(`settle gas estimate: ${estGas} units @ ${gasPrice} wei = ${formatEther(estCost)} HBAR (buyer has ${formatEther(curBuyerBal)} HBAR)`);
  assert.ok(curBuyerBal > estCost, "Buyer HBAR balance too low for settle gas estimate");

  const settleHash = await buyerWallet.writeContract({
    address: CIRCLE,
    abi: circleAbi,
    functionName: "settle",
    args: [BigInt(ep), seller.address],
    gasPrice,
  });
  const settleReceipt = await pub.waitForTransactionReceipt({ hash: settleHash });
  assert.equal(settleReceipt.status, "success");

  const [remAfter, expAfter, buyerAfter] = await Promise.all([
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "remaining", args: [BigInt(ep), buyer.address, seller.address] }),
    pub.readContract({ address: CIRCLE, abi: circleAbi, functionName: "exposure", args: [buyer.address] }),
    pub.getBalance({ address: buyer.address }),
  ]);
  console.log(`7) Cash settled | tx=${settleHash} status=0x1 gasUsed=${settleReceipt.gasUsed} | remaining=${remAfter} exposure=${expAfter} buyerHbar=${formatEther(buyerAfter)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
