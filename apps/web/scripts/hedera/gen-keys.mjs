// Generate ECDSA keys for x407 testnet accounts. Writes ONLY to <workspace>/.secrets (chmod 600). Never prints private keys.
import { PrivateKey } from "@hiero-ledger/sdk";
import { writeFileSync, existsSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
const dir = resolve(process.cwd(), "../../../.secrets");
const file = resolve(dir, "hedera-testnet.json");
if (existsSync(file)) { console.log("exists, not overwriting:", file); process.exit(0); }
const out = {};
for (const role of ["x407", "test", "borrower", "provider"]) {
  const k = PrivateKey.generateECDSA();
  out[role] = { privateKey: k.toStringRaw(), evmAddress: k.publicKey.toEvmAddress(), accountId: null };
}
writeFileSync(file, JSON.stringify(out, null, 2), { mode: 0o600 });
chmodSync(file, 0o600);
for (const [r, v] of Object.entries(out)) console.log(r, "0x" + v.evmAddress);
