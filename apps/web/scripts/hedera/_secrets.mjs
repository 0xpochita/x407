// Shared helper: load role keys from <workspace>/.secrets/hedera-testnet.json. Never prints keys.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
export const file = resolve(process.cwd(), "../../../.secrets/hedera-testnet.json");
export const load = () => JSON.parse(readFileSync(file, "utf8"));
export const save = (o) => writeFileSync(file, JSON.stringify(o, null, 2), { mode: 0o600 });
export const key = (role) => PrivateKey.fromStringECDSA(load()[role].privateKey);
export const clientFor = (role) => Client.forTestnet().setOperator(AccountId.fromString(load()[role].accountId), key(role));
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export async function resolveAccount(role) {
  const o = load();
  const r = await fetch(`${MIRROR}/api/v1/accounts/0x${o[role].evmAddress}`);
  if (!r.ok) return null;
  const j = await r.json();
  o[role].accountId = j.account; save(o);
  return { id: j.account, hbar: j.balance.balance / 1e8 };
}
