import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { keccak256, type Hex } from "viem";
import {
  LEAF_PREFIX, NODE_PREFIX, decryptPayload, encryptPayload, generateSealKeypair, keyCommitment, leafHash,
  merkleTree, nodeHash, sealKey, sealPublicKeyFromPrivate, unsealKey, verifyFileCheatingProof, verifyMerkleProof,
} from "./digital-delivery";

const keyA = `0x${randomBytes(32).toString("hex")}` as Hex;
const keyB = `0x${randomBytes(32).toString("hex")}` as Hex;

// 1) Symmetric AES-256-GCM encryption + key commitment.
const secretCode = Buffer.from("GIFT-X407-9988-BETA", "utf8");
const sealedCode = encryptPayload(secretCode, keyA);
assert.equal(sealedCode.ciphertextHash, keccak256(sealedCode.ciphertext));
assert.equal(Buffer.from(decryptPayload(sealedCode, keyA)).toString("utf8"), "GIFT-X407-9988-BETA");
assert.throws(() => decryptPayload(sealedCode, keyB));

// 2) X25519 key sealing + public key derivation.
const buyerSeal = generateSealKeypair();
assert.equal(sealPublicKeyFromPrivate(buyerSeal.privateKey), buyerSeal.publicKey);
const envelope = sealKey(keyA, buyerSeal.publicKey);
assert.equal(unsealKey(envelope, buyerSeal.privateKey), keyA);

// 3) Domain-separated Merkle tree (leaf 0x00 / node 0x01) + proofs on odd/multi-chunk data.
const fileBytes = Uint8Array.from(Buffer.from("A".repeat(256) + "B".repeat(256) + "C".repeat(100), "utf8"));
const tree = merkleTree(fileBytes, 256);
assert.equal(tree.chunks.length, 3);
assert.equal(tree.size, 612);
assert.equal(leafHash(tree.chunks[0]!), keccak256(Uint8Array.from([LEAF_PREFIX[0]!, ...tree.chunks[0]!])));
assert.notEqual(leafHash(new Uint8Array(64)), nodeHash(`0x${"00".repeat(32)}`, `0x${"00".repeat(32)}`));
assert.equal(NODE_PREFIX[0], 0x01);
for (let i = 0; i < tree.chunks.length; i++) {
  assert.equal(verifyMerkleProof(tree.root, tree.chunks[i]!, tree.proof(i)), true);
}
assert.equal(verifyMerkleProof(tree.root, Uint8Array.from([1, 2, 3]), tree.proof(0)), false);

// 4) Cheating proof verification: valid delivery rejects dispute; bad key and bad file succeed.
const encFile = encryptPayload(fileBytes, keyA);
assert.equal(
  verifyFileCheatingProof({
    buyerSealPub: buyerSeal.publicKey,
    sealedKey: envelope,
    expectedKeyCommitment: keyCommitment(keyA),
    fileRoot: tree.root,
    fileSize: tree.size,
    chunkSize: 256,
    storedEncrypted: encFile,
    expectedCiphertextHash: encFile.ciphertextHash,
    proof: { kind: "key-mismatch", buyerSealPriv: buyerSeal.privateKey },
  }).ok,
  false,
);
assert.equal(
  verifyFileCheatingProof({
    buyerSealPub: buyerSeal.publicKey,
    sealedKey: envelope,
    expectedKeyCommitment: keyCommitment(keyA),
    fileRoot: tree.root,
    fileSize: tree.size,
    chunkSize: 256,
    storedEncrypted: encFile,
    expectedCiphertextHash: encFile.ciphertextHash,
    proof: { kind: "merkle-mismatch", buyerSealPriv: buyerSeal.privateKey, chunkIndex: 1, merkleProof: tree.proof(1) },
  }).ok,
  false,
);

// Bad sealed key -> proven.
const wrongEnvelope = sealKey(keyB, buyerSeal.publicKey);
const badKeyRes = verifyFileCheatingProof({
  buyerSealPub: buyerSeal.publicKey,
  sealedKey: wrongEnvelope,
  expectedKeyCommitment: keyCommitment(keyA),
  proof: { kind: "key-mismatch", buyerSealPriv: buyerSeal.privateKey },
});
assert.equal(badKeyRes.ok, true);
assert.equal(badKeyRes.reason, "key_commitment_mismatch");

// Tampered delivered file -> proven via Merkle proof.
const badBytes = Uint8Array.from(fileBytes);
badBytes[300] ^= 0xff;
const badEnc = encryptPayload(badBytes, keyA);
const badTree = merkleTree(badBytes, 256);
const badFileRes = verifyFileCheatingProof({
  buyerSealPub: buyerSeal.publicKey,
  sealedKey: envelope,
  expectedKeyCommitment: keyCommitment(keyA),
  fileRoot: tree.root,
  fileSize: tree.size,
  chunkSize: 256,
  storedEncrypted: badEnc,
  expectedCiphertextHash: badEnc.ciphertextHash,
  proof: { kind: "merkle-mismatch", buyerSealPriv: buyerSeal.privateKey, chunkIndex: 1, merkleProof: badTree.proof(1) },
});
assert.equal(badFileRes.ok, true);
assert.equal(badFileRes.reason, "merkle_root_mismatch");

console.log("digital delivery ok");
