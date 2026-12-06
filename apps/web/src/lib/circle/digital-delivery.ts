// Pure cryptographic primitives for encrypted code delivery, X25519 key sealing, and domain-separated Merkle trees.
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";
import { concat, keccak256, toBytes, type Hex } from "viem";

export const LEAF_PREFIX = Uint8Array.of(0x00);
export const NODE_PREFIX = Uint8Array.of(0x01);

export type EncryptedPayload = {
  ciphertext: Hex;
  iv: Hex;
  tag: Hex;
  ciphertextHash: Hex;
};

export type SealedKeyEnvelope = {
  ephemeralPub: Hex;
  iv: Hex;
  tag: Hex;
  ciphertext: Hex;
};

export type MerkleStep = {
  sibling: Hex;
  side: "left" | "right";
};

const toHex = (b: Uint8Array): Hex => `0x${Buffer.from(b).toString("hex")}`;
const fromHex = (h: Hex): Uint8Array => Uint8Array.from(Buffer.from(h.slice(2), "hex"));

export const keyCommitment = (keyHex: Hex): Hex => keccak256(keyHex);

export function encryptPayload(plaintext: Uint8Array, keyHex: Hex): EncryptedPayload {
  const key = fromHex(keyHex);
  if (key.byteLength !== 32) throw new Error("key must be 32 bytes");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const ciphertext = toHex(enc);
  return { ciphertext, iv: toHex(iv), tag: toHex(tag), ciphertextHash: keccak256(ciphertext) };
}

export function decryptPayload(sealed: Pick<EncryptedPayload, "ciphertext" | "iv" | "tag">, keyHex: Hex): Uint8Array {
  const key = fromHex(keyHex);
  if (key.byteLength !== 32) throw new Error("key must be 32 bytes");
  const decipher = createDecipheriv("aes-256-gcm", key, fromHex(sealed.iv));
  decipher.setAuthTag(fromHex(sealed.tag));
  return Uint8Array.from(Buffer.concat([decipher.update(fromHex(sealed.ciphertext)), decipher.final()]));
}

// X25519 SPKI/PKCS8 DER prefixes for raw 32-byte keys (RFC 8410).
const X25519_SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");

export function generateSealKeypair(): { publicKey: Hex; privateKey: Hex } {
  const { publicKey, privateKey } = generateKeyPairSync("x25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  const pkcs8 = privateKey.export({ format: "der", type: "pkcs8" });
  return {
    publicKey: toHex(spki.subarray(spki.length - 32)),
    privateKey: toHex(pkcs8.subarray(pkcs8.length - 32)),
  };
}

export function sealPublicKeyFromPrivate(privateKeyHex: Hex): Hex {
  const priv = createPrivateKey({
    key: Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(privateKeyHex.slice(2), "hex")]),
    format: "der",
    type: "pkcs8",
  });
  const spki = createPublicKey(priv).export({ format: "der", type: "spki" });
  return toHex(spki.subarray(spki.length - 32));
}

function deriveSealKey(privateKeyHex: Hex, publicKeyHex: Hex, ephemeralPubHex: Hex): Uint8Array {
  const priv = createPrivateKey({ key: Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(privateKeyHex.slice(2), "hex")]), format: "der", type: "pkcs8" });
  const pub = createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, Buffer.from(publicKeyHex.slice(2), "hex")]), format: "der", type: "spki" });
  const shared = diffieHellman({ privateKey: priv, publicKey: pub });
  return new Uint8Array(hkdfSync("sha256", shared, fromHex(ephemeralPubHex), Buffer.from("x407-seal-v1"), 32));
}

export function sealKey(decryptionKeyHex: Hex, recipientPublicKeyHex: Hex): SealedKeyEnvelope {
  const eph = generateSealKeypair();
  const wrapKey = deriveSealKey(eph.privateKey, recipientPublicKeyHex, eph.publicKey);
  const enc = encryptPayload(fromHex(decryptionKeyHex), toHex(wrapKey));
  return { ephemeralPub: eph.publicKey, iv: enc.iv, tag: enc.tag, ciphertext: enc.ciphertext };
}

export function unsealKey(envelope: SealedKeyEnvelope, recipientPrivateKeyHex: Hex): Hex {
  const wrapKey = deriveSealKey(recipientPrivateKeyHex, envelope.ephemeralPub, envelope.ephemeralPub);
  const raw = decryptPayload({ ciphertext: envelope.ciphertext, iv: envelope.iv, tag: envelope.tag }, toHex(wrapKey));
  return toHex(raw);
}

export const leafHash = (chunk: Uint8Array): Hex => keccak256(concat([LEAF_PREFIX, chunk]));
export const nodeHash = (left: Hex, right: Hex): Hex => keccak256(concat([NODE_PREFIX, toBytes(left), toBytes(right)]));

export function merkleTree(data: Uint8Array, chunkSize = 1024) {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new Error("chunkSize must be a positive integer");
  const chunks: Uint8Array[] = [];
  if (data.byteLength === 0) {
    chunks.push(new Uint8Array(0));
  } else {
    for (let i = 0; i < data.byteLength; i += chunkSize) chunks.push(data.subarray(i, Math.min(i + chunkSize, data.byteLength)));
  }
  const leaves = chunks.map(leafHash);
  const levels: Hex[][] = [leaves];
  while (levels[levels.length - 1]!.length > 1) {
    const cur = levels[levels.length - 1]!;
    const next: Hex[] = [];
    for (let i = 0; i < cur.length; i += 2) {
      if (i + 1 < cur.length) next.push(nodeHash(cur[i]!, cur[i + 1]!));
      else next.push(cur[i]!);
    }
    levels.push(next);
  }
  const root = levels[levels.length - 1]![0]!;
  const proof = (index: number): MerkleStep[] => {
    if (!Number.isInteger(index) || index < 0 || index >= chunks.length) throw new Error("chunk index out of bounds");
    const steps: MerkleStep[] = [];
    let idx = index;
    for (let lvl = 0; lvl < levels.length - 1; lvl++) {
      const nodes = levels[lvl]!;
      const isRight = idx % 2 === 1;
      const sibIdx = isRight ? idx - 1 : idx + 1;
      if (sibIdx < nodes.length) steps.push({ sibling: nodes[sibIdx]!, side: isRight ? "left" : "right" });
      idx = Math.floor(idx / 2);
    }
    return steps;
  };
  return { root, size: data.byteLength, chunkSize, leaves, chunks, proof };
}

export function verifyMerkleProof(root: Hex, chunk: Uint8Array, proof: MerkleStep[]): boolean {
  let acc = leafHash(chunk);
  for (const step of proof) {
    acc = step.side === "left" ? nodeHash(step.sibling, acc) : nodeHash(acc, step.sibling);
  }
  return acc.toLowerCase() === root.toLowerCase();
}

export type CheatingProofInput =
  | { kind: "key-mismatch"; buyerSealPriv: Hex }
  | {
      kind: "merkle-mismatch";
      buyerSealPriv: Hex;
      chunkIndex: number;
      chunk?: Hex;
      merkleProof: MerkleStep[];
      encryptedPayload?: Pick<EncryptedPayload, "ciphertext" | "iv" | "tag">;
    };

export function verifyFileCheatingProof(params: {
  buyerSealPub: Hex;
  sealedKey: SealedKeyEnvelope;
  expectedKeyCommitment: Hex;
  fileRoot?: Hex;
  fileSize?: number;
  chunkSize?: number;
  storedEncrypted?: Pick<EncryptedPayload, "ciphertext" | "iv" | "tag"> & { ciphertextHash?: Hex };
  expectedCiphertextHash?: Hex;
  proof: CheatingProofInput;
}): { ok: true; reason: string; chunkIndex?: number } | { ok: false; reason: string } {
  let derivedPub: Hex;
  try {
    derivedPub = sealPublicKeyFromPrivate(params.proof.buyerSealPriv);
  } catch {
    return { ok: false, reason: "invalid buyerSealPriv" };
  }
  if (derivedPub.toLowerCase() !== params.buyerSealPub.toLowerCase()) {
    return { ok: false, reason: "buyerSealPriv does not match deal buyerSealPub" };
  }

  let unsealedKey: Hex | null = null;
  try {
    unsealedKey = unsealKey(params.sealedKey, params.proof.buyerSealPriv);
  } catch {
    return { ok: true, reason: "sealed_key_unseal_failed" };
  }
  if (fromHex(unsealedKey).byteLength !== 32 || keyCommitment(unsealedKey).toLowerCase() !== params.expectedKeyCommitment.toLowerCase()) {
    return { ok: true, reason: "key_commitment_mismatch" };
  }
  if (params.proof.kind === "key-mismatch") {
    return { ok: false, reason: "sealed key matches keyCommitment" };
  }

  const encrypted = params.proof.encryptedPayload ?? params.storedEncrypted;
  if (!encrypted) {
    return { ok: false, reason: "encrypted payload is required to verify merkle-mismatch proof" };
  }
  if (params.expectedCiphertextHash && keccak256(encrypted.ciphertext).toLowerCase() !== params.expectedCiphertextHash.toLowerCase()) {
    return { ok: false, reason: "encryptedPayload does not match committed ciphertextHash" };
  }

  let decrypted: Uint8Array;
  try {
    decrypted = decryptPayload(encrypted, unsealedKey);
  } catch {
    return { ok: true, reason: "ciphertext_decryption_failed" };
  }

  if (params.fileSize !== undefined && decrypted.byteLength !== params.fileSize) {
    return { ok: true, reason: "file_size_mismatch", chunkIndex: params.proof.chunkIndex };
  }
  if (!params.fileRoot) {
    return { ok: false, reason: "listing has no signed fileRoot" };
  }

  const tree = merkleTree(decrypted, params.chunkSize ?? 1024);
  const idx = params.proof.chunkIndex;
  if (!Number.isInteger(idx) || idx < 0 || idx >= tree.chunks.length) {
    return { ok: false, reason: "chunkIndex out of bounds for delivered file" };
  }
  const actualChunk = tree.chunks[idx]!;
  if (params.proof.chunk && toHex(actualChunk).toLowerCase() !== params.proof.chunk.toLowerCase()) {
    return { ok: false, reason: "submitted chunk does not match delivered file chunk" };
  }
  if (!verifyMerkleProof(tree.root, actualChunk, params.proof.merkleProof)) {
    return { ok: false, reason: "merkleProof is not a valid inclusion proof for the delivered chunk" };
  }
  if (verifyMerkleProof(params.fileRoot, actualChunk, params.proof.merkleProof)) {
    return { ok: false, reason: "delivered file chunk matches signed fileRoot" };
  }
  return { ok: true, reason: "merkle_root_mismatch", chunkIndex: idx };
}
