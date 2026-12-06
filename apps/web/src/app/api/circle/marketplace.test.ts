import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { bundleTermsHash, encodeVoucherPayment, signBundleTerms, signVoucher, verifyVoucher, type Bundle } from "@x407/sdk/barter";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { decryptPayload, encryptPayload, generateSealKeypair, keyCommitment, merkleTree, sealKey, unsealKey } from "@/lib/circle/digital-delivery";
import type { Listing } from "@/lib/circle/listings";

const bunTest = "bun:test";
const { mock } = (await import(bunTest)) as { mock: { module: (id: string, fn: () => unknown) => void } };
mock.module("next/server", () => ({ connection: async () => {} }));

const prevData = process.env.X407_DATA;
const prevCircle = process.env.X407_CIRCLE_ADDRESS;
const prevBundles = process.env.X407_BUNDLES_ADDRESS;
const prevWindow = process.env.X407_DISPUTE_WINDOW_S;
const prevOp = process.env.OPERATOR_TOKEN;

process.env.X407_DATA = "mock";
delete process.env.X407_CIRCLE_ADDRESS;
delete process.env.X407_BUNDLES_ADDRESS;
process.env.X407_DISPUTE_WINDOW_S = "900";
delete process.env.OPERATOR_TOKEN;

const { GET: getListings, POST: postListing } = await import("./listings/route");
const { DELETE: deleteListing } = await import("./listings/[id]/route");
const { POST: postAccept } = await import("./listings/[id]/accept/route");
const { GET: getOffers, POST: postOffer } = await import("./listings/[id]/offers/route");
const { POST: postAgree } = await import("./listings/[id]/agree/route");
const { GET: getDeals } = await import("./deals/route");
const { POST: postDelivered } = await import("./deals/[id]/delivered/route");
const { POST: postDispute } = await import("./deals/[id]/dispute/route");
const { POST: postConfirm } = await import("./deals/[id]/confirm/route");
const { POST: postRelease } = await import("./deals/[id]/release/route");
const { POST: postPrepare } = await import("./bundles/prepare/route");
const { POST: postRelay } = await import("./bundles/route");

const { acceptText, counterId, counterText, agreeText, deliveredText, takedownText, verdictText } = await import("@/lib/circle/deals");
const { signingText } = await import("@/lib/circle/listings");
const { getAdapters } = await import("@/lib/data/adapters");

const json = async <T>(res: Response): Promise<{ status: number; data: T }> => ({
  status: res.status,
  data: (await res.json()) as T,
});
const post = (url: string, body: unknown) =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const del = (url: string, body: unknown) =>
  new Request(url, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const seller = privateKeyToAccount(generatePrivateKey());
const buyer = privateKeyToAccount(generatePrivateKey());
const finder = privateKeyToAccount(generatePrivateKey());
const accounts = new Map(
  [seller, buyer, finder].map((a) => [a.address.toLowerCase(), a]),
);

let nonce = 1;
const makeListing = async (overrides: Partial<Listing> = {}, extraBody: Record<string, unknown> = {}) => {
  const now = Math.floor(Date.now() / 1000);
  const listing: Listing = {
    seller: seller.address,
    offer: "GPU inference batch",
    assetType: "model-inference",
    assetClass: "D",
    want: "data-feed-oracle",
    value: "1000000",
    terms: "mock e2e test",
    expiresAt: now + 3600,
    discountBps: 0,
    acceptPayment: "barter",
    discoverable: true,
    nonce: nonce++,
    ...overrides,
  };
  const signature = await seller.signMessage({ message: signingText(listing) });
  const res = await json<{ id: string; sequenceNumber: number }>(
    await postListing(post("http://localhost/api/circle/listings", { ...listing, signature, ...extraBody })),
  );
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return { id: res.data.id, listing };
};

type DealView = {
  id: string;
  seller: string;
  buyer: string;
  price: string;
  finder?: string;
  handedOver: boolean;
  deliveredAt?: number;
  disputed: boolean;
  waitingFor: string | null;
};

type PrepareView = {
  epoch: number;
  parties: Address[];
  legs: { debtor: Address; creditor: Address; amount: string; cumulative: string; nonce: string }[];
  salt: Hex;
  termsHash: Hex;
  sign: {
    eachDebtor: { domain: { verifyingContract: Address } };
    eachParty: { domain: { verifyingContract: Address }; message: { termsHash: Hex } };
  };
};

const findDeal = async (id: string): Promise<DealView | undefined> => {
  const res = await json<{ deals: DealView[] }>(await getDeals());
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.deals.find((d) => d.id === id);
};

try {
  // 1) Quick barter with discount (10%) + finder share (3%) + cashback (2%)
  {
    const { id } = await makeListing({
      assetType: "circle-credit",
      assetClass: "E",
      value: "1000000",
      discountBps: 1000,
      searchShareBps: 300,
      cashbackBps: 200,
      discoverable: true,
    });
    const listRes = await json<{ listings: { id: string }[] }>(
      await getListings(new Request("http://localhost/api/circle/listings")),
    );
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.listings.some((l) => l.id === id));

    const acceptSig = await buyer.signMessage({ message: acceptText(id, buyer.address, finder.address) });
    const accRes = await json<{ deal: string }>(
      await postAccept(
        post(`http://localhost/api/circle/listings/${id}/accept`, {
          buyer: buyer.address,
          finder: finder.address,
          signature: acceptSig,
        }),
        ctx(id),
      ),
    );
    assert.equal(accRes.status, 200);
    assert.equal(accRes.data.deal, id);

    const deal = await findDeal(id);
    assert.ok(deal);
    assert.equal(deal.price, "900000");
    assert.equal(deal.finder?.toLowerCase(), finder.address.toLowerCase());
    assert.equal(deal.waitingFor, null);

    const prepRes = await json<PrepareView>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(prepRes.status, 200);
    const prep = prepRes.data;
    assert.deepEqual(
      prep.legs.map((l) => [l.debtor.toLowerCase(), l.creditor.toLowerCase(), l.amount, l.cumulative, l.nonce]),
      [
        [buyer.address.toLowerCase(), seller.address.toLowerCase(), "930000", "930000", "1"],
        [seller.address.toLowerCase(), finder.address.toLowerCase(), "30000", "30000", "1"],
        [seller.address.toLowerCase(), buyer.address.toLowerCase(), "18000", "18000", "1"],
      ],
    );
    assert.equal(prep.parties.length, 3);

    // Verify off-chain EIP-712 voucher & bundle signing matches prepared termsHash (no on-chain tx).
    const circleAddr = prep.sign.eachDebtor.domain.verifyingContract;
    const bundleAddr = prep.sign.eachParty.domain.verifyingContract;
    const signedLegs = await Promise.all(
      prep.legs.map(async (l) => {
        const signer = accounts.get(l.debtor.toLowerCase())!;
        const v = {
          epoch: BigInt(prep.epoch),
          debtor: l.debtor,
          creditor: l.creditor,
          cumulative: BigInt(l.cumulative),
          nonce: BigInt(l.nonce),
        };
        const voucherSignature = await signVoucher(circleAddr, v, signer);
        assert.equal(await verifyVoucher(circleAddr, v, voucherSignature), true);
        return { ...v, voucherSignature };
      }),
    );
    const bundle: Bundle = { epoch: BigInt(prep.epoch), parties: prep.parties, legs: signedLegs, salt: prep.salt };
    assert.equal(bundleTermsHash(bundle), prep.termsHash);
    for (const p of prep.parties) {
      const partySig = await signBundleTerms(bundleAddr, circleAddr, bundle, accounts.get(p.toLowerCase())!);
      assert.match(partySig, /^0x[0-9a-fA-F]{130}$/);
    }
  }

  // 2) Counter-offer -> agree after expiresAt (must be rejected)
  {
    const { id } = await makeListing({ value: "1000000" });
    const expiresAt = Math.floor(Date.now() / 1000) + 2;
    const counter = {
      deal: id,
      buyer: buyer.address,
      value: "700000",
      amount: "3",
      schedule: "immediate",
      expiresAt,
    };
    const counterSig = await buyer.signMessage({ message: counterText(counter) });
    const offerRes = await json<{ id: string }>(
      await postOffer(
        post(`http://localhost/api/circle/listings/${id}/offers`, { ...counter, signature: counterSig }),
        ctx(id),
      ),
    );
    assert.equal(offerRes.status, 200);
    const offerId = counterId(counter);
    assert.equal(offerRes.data.id, offerId);

    const beforeExpiry = await json<{ offers: { id: string }[] }>(
      await getOffers(new Request(`http://localhost/api/circle/listings/${id}/offers`), ctx(id)),
    );
    assert.equal(beforeExpiry.status, 200);
    assert.equal(beforeExpiry.data.offers.length, 1);

    // Wait until the real second clock strictly passes expiresAt.
    const waitMs = (expiresAt + 1) * 1000 - Date.now() + 50;
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));

    const afterExpiry = await json<{ offers: { id: string }[] }>(
      await getOffers(new Request(`http://localhost/api/circle/listings/${id}/offers`), ctx(id)),
    );
    assert.equal(afterExpiry.status, 200);
    assert.equal(afterExpiry.data.offers.length, 0);

    const agreeSig = await seller.signMessage({ message: agreeText(offerId) });
    const agreeRes = await json<{ error: string }>(
      await postAgree(
        post(`http://localhost/api/circle/listings/${id}/agree`, { offer: offerId, signature: agreeSig }),
        ctx(id),
      ),
    );
    assert.equal(agreeRes.status, 404);
    assert.match(agreeRes.data.error, /expired/i);
    assert.equal(await findDeal(id), undefined);
  }

  // 3) Class D delivered -> dispute -> confirm (confirm withdraws the dispute)
  // 4) bundles/prepare refuses a deal that is notReady across every unready state
  {
    const { id } = await makeListing({ assetType: "model-inference", assetClass: "D", value: "500000" });
    const acceptSig = await buyer.signMessage({ message: acceptText(id, buyer.address) });
    assert.equal(
      (await postAccept(
        post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, signature: acceptSig }),
        ctx(id),
      )).status,
      200,
    );

    // 4a) Accepted Class D deal not yet marked delivered -> bundles/prepare refuses (409)
    const notDeliveredPrep = await json<{ error: string }>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(notDeliveredPrep.status, 409);
    assert.match(notDeliveredPrep.data.error, /not marked it delivered/);

    // Seller marks delivered
    const evidence = "https://example.test/delivery/receipt-1";
    const delivSig = await seller.signMessage({ message: deliveredText(id, evidence) });
    const delivRes = await json<{ deal: string; disputeUntil: number }>(
      await postDelivered(post(`http://localhost/api/circle/deals/${id}/delivered`, { evidence, signature: delivSig }), ctx(id)),
    );
    assert.equal(delivRes.status, 200);

    const afterDelivered = await findDeal(id);
    assert.ok(afterDelivered && typeof afterDelivered.deliveredAt === "number");
    assert.equal(afterDelivered.disputed, false);
    assert.equal(afterDelivered.handedOver, false);

    // 4b) Delivered, inside dispute window, not confirmed -> bundles/prepare refuses (409)
    const waitingPrep = await json<{ error: string }>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(waitingPrep.status, 409);
    assert.match(waitingPrep.data.error, /waiting for the buyer to confirm/);

    // Buyer disputes
    const disputeSig = await buyer.signMessage({ message: verdictText("dispute", id) });
    const disputeRes = await json<{ deal: string }>(
      await postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, { signature: disputeSig }), ctx(id)),
    );
    assert.equal(disputeRes.status, 200);

    const afterDispute = await findDeal(id);
    assert.ok(afterDispute);
    assert.equal(afterDispute.disputed, true);
    assert.equal(afterDispute.handedOver, false);
    assert.equal(afterDispute.waitingFor, "disputed by the buyer");

    // 4c) Disputed deal -> bundles/prepare refuses (409)
    const disputedPrep = await json<{ error: string }>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(disputedPrep.status, 409);
    assert.match(disputedPrep.data.error, /disputed by the buyer/);

    // Buyer confirms -> withdraws the dispute
    const confirmSig = await buyer.signMessage({ message: verdictText("confirm", id) });
    const confirmRes = await json<{ deal: string }>(
      await postConfirm(post(`http://localhost/api/circle/deals/${id}/confirm`, { signature: confirmSig }), ctx(id)),
    );
    assert.equal(confirmRes.status, 200);

    const afterConfirm = await findDeal(id);
    assert.ok(afterConfirm);
    assert.equal(afterConfirm.disputed, false);
    assert.equal(afterConfirm.handedOver, true);
    assert.equal(afterConfirm.waitingFor, null);

    // Disputing after confirmation is rejected
    const lateDispute = await json<{ error: string }>(
      await postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, { signature: disputeSig }), ctx(id)),
    );
    assert.equal(lateDispute.status, 409);

    // Confirmed deal can now be prepared into a bundle
    const readyPrep = await json<PrepareView>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(readyPrep.status, 200);
    assert.equal(readyPrep.data.legs.length, 1);
    assert.equal(readyPrep.data.legs[0]!.amount, "500000");

    // 4d) Already bundled deal -> bundles/prepare refuses (409)
    await getAdapters().hcs.publish({
      v: 1,
      type: "offer",
      stream: "internal-ledger",
      epoch: 1,
      reason: JSON.stringify({ kind: "bundle", deals: [id], termsHash: readyPrep.data.termsHash, txHash: "stub-bundle-1" }),
      ts: new Date().toISOString(),
    });
    const bundledPrep = await json<{ error: string }>(
      await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] })),
    );
    assert.equal(bundledPrep.status, 409);
    assert.match(bundledPrep.data.error, /already bundled/);

    // Relay in mock mode fails closed (no on-chain tx)
    const relayRes = await json<{ error: string }>(
      await postRelay(post("http://localhost/api/circle/bundles", { deals: [id], epoch: 1 })),
    );
    assert.equal(relayRes.status, 503);
  }

  // 5) One-time code sale: upload encrypted code + key commitment -> voucher validation -> key release -> takedown blocked
  const mockCircle = "0x0000000000000000000000000000000000000407" as Address;
  const signPayment = async (amount: bigint, voucherNonce: bigint) => {
    const v = { epoch: BigInt(1), debtor: buyer.address, creditor: seller.address, cumulative: amount, nonce: voucherNonce };
    const vsig = await signVoucher(mockCircle, v, buyer);
    return JSON.parse(Buffer.from(encodeVoucherPayment(mockCircle, v, vsig), "base64").toString("utf8")) as Record<string, unknown>;
  };

  {
    const key = `0x${randomBytes(32).toString("hex")}` as Hex;
    const codeText = "BETA-INVITE-X407-1001";
    const enc = encryptPayload(Buffer.from(codeText, "utf8"), key);
    const kComm = keyCommitment(key);

    // Takedown before acceptance succeeds and removes listing from GET /listings.
    const td = await makeListing(
      { offer: "Spare beta code", assetType: "beta-invite", assetClass: "C", value: "200000", keyCommitment: kComm, ciphertextHash: enc.ciphertextHash },
      { encryptedCode: { ciphertext: enc.ciphertext, iv: enc.iv, tag: enc.tag }, key },
    );
    const tdSig = await seller.signMessage({ message: takedownText(td.id) });
    assert.equal((await deleteListing(del(`http://localhost/api/circle/listings/${td.id}`, { signature: tdSig }), ctx(td.id))).status, 200);
    const afterTd = await json<{ listings: { id: string }[] }>(await getListings(new Request("http://localhost/api/circle/listings")));
    assert.equal(afterTd.data.listings.some((l) => l.id === td.id), false);

    // Re-listing cleanly after pre-sale takedown works.
    const { id } = await makeListing(
      { offer: "Beta invite code", assetType: "beta-invite", assetClass: "C", value: "300000", keyCommitment: kComm, ciphertextHash: enc.ciphertextHash },
      { encryptedCode: { ciphertext: enc.ciphertext, iv: enc.iv, tag: enc.tag }, key },
    );
    const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address) });
    assert.equal((await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, signature: accSig }), ctx(id))).status, 200);

    // Underpaid voucher is refused (402).
    const lowPayment = await signPayment(BigInt(100_000), BigInt(1));
    assert.equal((await postRelease(post(`http://localhost/api/circle/deals/${id}/release`, lowPayment), ctx(id))).status, 402);

    // Valid voucher checks ciphertext and releases decryption key.
    const validPayment = await signPayment(BigInt(300_000), BigInt(2));
    const relRes = await json<{ deal: string; key: Hex; ciphertext: Hex; iv: Hex; tag: Hex }>(
      await postRelease(post(`http://localhost/api/circle/deals/${id}/release`, validPayment), ctx(id)),
    );
    assert.equal(relRes.status, 200, JSON.stringify(relRes.data));
    assert.equal(relRes.data.key, key);
    assert.equal(Buffer.from(decryptPayload(relRes.data, relRes.data.key)).toString("utf8"), codeText);

    // Takedown after key release MUST fail (409) and never cancel the deal.
    const postReleaseTdSig = await seller.signMessage({ message: takedownText(id) });
    assert.equal((await deleteListing(del(`http://localhost/api/circle/listings/${id}`, { signature: postReleaseTdSig }), ctx(id))).status, 409);

    // Same code (or re-encrypted identical plaintext) cannot be sold twice.
    const now = Math.floor(Date.now() / 1000);
    const dupListing: Listing = {
      seller: seller.address, offer: "Dup code", assetType: "beta-invite", assetClass: "C", want: "data-feed-oracle",
      value: "300000", terms: "dup", expiresAt: now + 3600, discountBps: 0, acceptPayment: "barter", discoverable: true,
      nonce: nonce++, keyCommitment: kComm, ciphertextHash: enc.ciphertextHash,
    };
    const dupSig = await seller.signMessage({ message: signingText(dupListing) });
    assert.equal((await postListing(post("http://localhost/api/circle/listings", { ...dupListing, signature: dupSig }))).status, 409);

    const key2 = `0x${randomBytes(32).toString("hex")}` as Hex;
    const enc2 = encryptPayload(Buffer.from(codeText, "utf8"), key2);
    const dupPlain: Listing = { ...dupListing, nonce: nonce++, keyCommitment: keyCommitment(key2), ciphertextHash: enc2.ciphertextHash };
    const dupPlainSig = await seller.signMessage({ message: signingText(dupPlain) });
    assert.equal(
      (await postListing(post("http://localhost/api/circle/listings", { ...dupPlain, signature: dupPlainSig, encryptedCode: enc2, key: key2 }))).status,
      409,
    );

    // Buyer confirms -> bundle prepare succeeds.
    const confirmSig = await buyer.signMessage({ message: verdictText("confirm", id) });
    assert.equal((await postConfirm(post(`http://localhost/api/circle/deals/${id}/confirm`, { signature: confirmSig }), ctx(id))).status, 200);
    assert.equal((await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] }))).status, 200);
  }

  // 6) One-time code: missing ciphertext refuses key release; exclusive parallel refute ("code already used") blocks payment & reuse.
  {
    const keyMissing = `0x${randomBytes(32).toString("hex")}` as Hex;
    const encMissing = encryptPayload(Buffer.from("GIFT-MISSING-CT", "utf8"), keyMissing);
    const noCt = await makeListing({
      offer: "Gift card without ciphertext upload", assetType: "gift-card-code", assetClass: "C",
      value: "250000", keyCommitment: keyCommitment(keyMissing), ciphertextHash: encMissing.ciphertextHash,
    });
    const accNoCt = await buyer.signMessage({ message: acceptText(noCt.id, buyer.address) });
    assert.equal((await postAccept(post(`http://localhost/api/circle/listings/${noCt.id}/accept`, { buyer: buyer.address, signature: accNoCt }), ctx(noCt.id))).status, 200);
    const relNoCt = await postRelease(post(`http://localhost/api/circle/deals/${noCt.id}/release`, await signPayment(BigInt(250_000), BigInt(3))), ctx(noCt.id));
    assert.equal(relNoCt.status, 409);

    const key = `0x${randomBytes(32).toString("hex")}` as Hex;
    const enc = encryptPayload(Buffer.from("GIFT-ALREADY-USED-99", "utf8"), key);
    const { id } = await makeListing(
      { offer: "Gift card code", assetType: "gift-card-code", assetClass: "C", value: "400000", keyCommitment: keyCommitment(key), ciphertextHash: enc.ciphertextHash },
      { encryptedCode: { ciphertext: enc.ciphertext, iv: enc.iv, tag: enc.tag }, key },
    );
    const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address) });
    assert.equal((await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, signature: accSig }), ctx(id))).status, 200);
    assert.equal((await postRelease(post(`http://localhost/api/circle/deals/${id}/release`, await signPayment(BigInt(400_000), BigInt(4))), ctx(id))).status, 200);

    // Parallel refute race: two simultaneous refutes -> exactly one 200 and one 409.
    const refuteSig = await buyer.signMessage({ message: verdictText("dispute", id) });
    const [r1, r2] = await Promise.all([
      postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, { signature: refuteSig, reason: "code already used" }), ctx(id)),
      postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, { signature: refuteSig, reason: "code already used" }), ctx(id)),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);

    // Confirm cannot withdraw a refuted code; bundles/prepare refuses (409).
    const confirmSig = await buyer.signMessage({ message: verdictText("confirm", id) });
    assert.equal((await postConfirm(post(`http://localhost/api/circle/deals/${id}/confirm`, { signature: confirmSig }), ctx(id))).status, 409);
    assert.equal((await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] }))).status, 409);
  }

  // 7) License / file sale with Merkle root + sealed key + cheating proofs (bad file Merkle proof & bad sealed key).
  {
    const fileData = Uint8Array.from(Buffer.from("L0".repeat(128) + "L1".repeat(128) + "L2".repeat(64), "utf8"));
    const tree = merkleTree(fileData, 256);

    // 7a) Happy path: valid sealed key + matching file -> false cheating proof rejected -> confirm -> bundle prepared.
    {
      const key = `0x${randomBytes(32).toString("hex")}` as Hex;
      const enc = encryptPayload(fileData, key);
      const { id } = await makeListing({
        offer: "Dataset license v1", assetType: "dataset", assetClass: "D", value: "600000",
        fileRoot: tree.root, fileSize: tree.size, chunkSize: 256, keyCommitment: keyCommitment(key), ciphertextHash: enc.ciphertextHash,
      });
      const sealPair = generateSealKeypair();
      const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address, undefined, sealPair.publicKey) });
      assert.equal(
        (await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, buyerSealPub: sealPair.publicKey, signature: accSig }), ctx(id))).status,
        200,
      );
      const sealedKey = sealKey(key, sealPair.publicKey);
      const delivSig = await seller.signMessage({ message: deliveredText(id, "vault://dataset-v1", sealedKey, enc.ciphertextHash) });
      assert.equal(
        (await postDelivered(post(`http://localhost/api/circle/deals/${id}/delivered`, {
          evidence: "vault://dataset-v1", sealedKey, ciphertextHash: enc.ciphertextHash,
          encryptedFile: { ciphertext: enc.ciphertext, iv: enc.iv, tag: enc.tag }, signature: delivSig,
        }), ctx(id))).status,
        200,
      );

      // Buyer unseals key, decrypts file, and verifies Merkle root; false dispute is rejected (409).
      const gotKey = unsealKey(sealedKey, sealPair.privateKey);
      assert.equal(merkleTree(decryptPayload(enc, gotKey), 256).root, tree.root);
      const dispSig = await buyer.signMessage({ message: verdictText("dispute", id) });
      assert.equal(
        (await postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, {
          signature: dispSig,
          proof: { kind: "merkle-mismatch", buyerSealPriv: sealPair.privateKey, chunkIndex: 1, merkleProof: tree.proof(1) },
        }), ctx(id))).status,
        409,
      );
      const confSig = await buyer.signMessage({ message: verdictText("confirm", id) });
      assert.equal((await postConfirm(post(`http://localhost/api/circle/deals/${id}/confirm`, { signature: confSig }), ctx(id))).status, 200);
      assert.equal((await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] }))).status, 200);
    }

    // 7b) Tampered delivered file -> buyer produces Merkle proof of cheating -> deal disputed -> bundles/prepare refuses (nothing paid).
    {
      const key = `0x${randomBytes(32).toString("hex")}` as Hex;
      const tampered = Uint8Array.from(fileData);
      tampered[300] ^= 0x55;
      const encBad = encryptPayload(tampered, key);
      const badTree = merkleTree(tampered, 256);
      const { id } = await makeListing({
        offer: "Tampered dataset", assetType: "dataset", assetClass: "D", value: "600000",
        fileRoot: tree.root, fileSize: tree.size, chunkSize: 256, keyCommitment: keyCommitment(key), ciphertextHash: encBad.ciphertextHash,
      });
      const sealPair = generateSealKeypair();
      const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address, undefined, sealPair.publicKey) });
      assert.equal(
        (await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, buyerSealPub: sealPair.publicKey, signature: accSig }), ctx(id))).status,
        200,
      );
      const sealedKey = sealKey(key, sealPair.publicKey);
      const delivSig = await seller.signMessage({ message: deliveredText(id, "vault://bad-dataset", sealedKey, encBad.ciphertextHash) });
      assert.equal(
        (await postDelivered(post(`http://localhost/api/circle/deals/${id}/delivered`, {
          evidence: "vault://bad-dataset", sealedKey, ciphertextHash: encBad.ciphertextHash,
          encryptedFile: { ciphertext: encBad.ciphertext, iv: encBad.iv, tag: encBad.tag }, signature: delivSig,
        }), ctx(id))).status,
        200,
      );

      const dispSig = await buyer.signMessage({ message: verdictText("dispute", id) });
      const dispRes = await json<{ cheatingProved: boolean; reason: string }>(
        await postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, {
          signature: dispSig,
          proof: {
            kind: "merkle-mismatch",
            buyerSealPriv: sealPair.privateKey,
            chunkIndex: 1,
            chunk: `0x${Buffer.from(badTree.chunks[1]!).toString("hex")}`,
            merkleProof: badTree.proof(1),
          },
        }), ctx(id)),
      );
      assert.equal(dispRes.status, 200);
      assert.equal(dispRes.data.cheatingProved, true);
      assert.equal(dispRes.data.reason, "merkle_root_mismatch");
      assert.equal((await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] }))).status, 409);
    }

    // 7c) Seller seals a different key than keyCommitment -> key-mismatch cheating proof -> deal disputed -> nothing paid.
    {
      const key = `0x${randomBytes(32).toString("hex")}` as Hex;
      const wrongKey = `0x${randomBytes(32).toString("hex")}` as Hex;
      const enc = encryptPayload(fileData, key);
      const { id } = await makeListing({
        offer: "Wrong-key dataset", assetType: "dataset", assetClass: "D", value: "600000",
        fileRoot: tree.root, fileSize: tree.size, chunkSize: 256, keyCommitment: keyCommitment(key), ciphertextHash: enc.ciphertextHash,
      });
      const sealPair = generateSealKeypair();
      const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address, undefined, sealPair.publicKey) });
      assert.equal(
        (await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, buyerSealPub: sealPair.publicKey, signature: accSig }), ctx(id))).status,
        200,
      );
      const wrongSealed = sealKey(wrongKey, sealPair.publicKey);
      const delivSig = await seller.signMessage({ message: deliveredText(id, "vault://wrong-key", wrongSealed, enc.ciphertextHash) });
      assert.equal(
        (await postDelivered(post(`http://localhost/api/circle/deals/${id}/delivered`, {
          evidence: "vault://wrong-key", sealedKey: wrongSealed, ciphertextHash: enc.ciphertextHash, signature: delivSig,
        }), ctx(id))).status,
        200,
      );

      const dispSig = await buyer.signMessage({ message: verdictText("dispute", id) });
      const dispRes = await json<{ cheatingProved: boolean; reason: string }>(
        await postDispute(post(`http://localhost/api/circle/deals/${id}/dispute`, {
          signature: dispSig,
          proof: { kind: "key-mismatch", buyerSealPriv: sealPair.privateKey },
        }), ctx(id)),
      );
      assert.equal(dispRes.status, 200);
      assert.equal(dispRes.data.cheatingProved, true);
      assert.equal(dispRes.data.reason, "key_commitment_mismatch");
      assert.equal((await postPrepare(post("http://localhost/api/circle/bundles/prepare", { deals: [id] }))).status, 409);
    }
  }

  // 8) Stateless code-vault recovery from HCS when in-memory deliveryVault is cold (e.g., secondary serverless instance)
  {
    process.env.OPERATOR_TOKEN = "mock-vault-secret";
    const { keccak256: k256, toBytes: tb } = await import("viem");
    const key = `0x${randomBytes(32).toString("hex")}` as Hex;
    const codeText = "COLD-INSTANCE-RECOVERED-CODE";
    const enc = encryptPayload(Buffer.from(codeText, "utf8"), key);
    const { id } = await makeListing({
      offer: "Cold vault code", assetType: "beta-invite", assetClass: "C", value: "150000",
      keyCommitment: keyCommitment(key), ciphertextHash: enc.ciphertextHash,
    });
    const accSig = await buyer.signMessage({ message: acceptText(id, buyer.address) });
    assert.equal((await postAccept(post(`http://localhost/api/circle/listings/${id}/accept`, { buyer: buyer.address, signature: accSig }), ctx(id))).status, 200);

    // Seed a server-wrapped code-vault entry directly onto HCS (without touching in-memory deliveryVault).
    const vKey = k256(tb(`x407:code-vault:1:${process.env.OPERATOR_TOKEN}`));
    const wrapped = encryptPayload(tb(key), vKey);
    await getAdapters().hcs.publish({
      v: 1,
      type: "offer",
      stream: "internal-ledger",
      epoch: 1,
      reason: JSON.stringify({
        kind: "code-vault",
        deal: id,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        tag: enc.tag,
        wrappedKey: { ciphertext: wrapped.ciphertext, iv: wrapped.iv, tag: wrapped.tag },
      }),
      ts: new Date().toISOString(),
    });
    const relRes = await json<{ key: Hex; ciphertext: Hex; iv: Hex; tag: Hex }>(
      await postRelease(post(`http://localhost/api/circle/deals/${id}/release`, await signPayment(BigInt(150_000), BigInt(5))), ctx(id)),
    );
    assert.equal(relRes.status, 200, JSON.stringify(relRes.data));
    assert.equal(Buffer.from(decryptPayload(relRes.data, relRes.data.key)).toString("utf8"), codeText);
  }

  console.log("marketplace e2e ok");
} finally {
  if (prevData === undefined) delete process.env.X407_DATA;
  else process.env.X407_DATA = prevData;
  if (prevCircle === undefined) delete process.env.X407_CIRCLE_ADDRESS;
  else process.env.X407_CIRCLE_ADDRESS = prevCircle;
  if (prevBundles === undefined) delete process.env.X407_BUNDLES_ADDRESS;
  else process.env.X407_BUNDLES_ADDRESS = prevBundles;
  if (prevWindow === undefined) delete process.env.X407_DISPUTE_WINDOW_S;
  else process.env.X407_DISPUTE_WINDOW_S = prevWindow;
  if (prevOp === undefined) delete process.env.OPERATOR_TOKEN;
  else process.env.OPERATOR_TOKEN = prevOp;
}
