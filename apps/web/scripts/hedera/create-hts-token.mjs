// Creates a small HTS fungible token (6 decimals) with the TEST account as treasury, no admin key, no supply key, and prints
// its id and its EVM (ERC-20 facade) address. Fee on testnet is about 20 HBAR (the fixed TokenCreate fee), so the max fee is capped.
// Usage (from apps/web): node scripts/hedera/create-hts-token.mjs   (keys come from <workspace>/.secrets, never printed)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AccountId, Client, Hbar, PrivateKey, TokenCreateTransaction, TokenSupplyType, TokenType } from "@hiero-ledger/sdk";

const SEC = process.env.X407_SECRETS ?? resolve(process.cwd(), "../../../.secrets");
const t = JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8")).test;
const key = PrivateKey.fromStringECDSA(t.privateKey);
const client = Client.forTestnet().setOperator(AccountId.fromString(t.accountId), key);
const supply = BigInt(process.env.SUPPLY ?? 1_000_000_000); // 1000 tokens
const res = await new TokenCreateTransaction()
  .setTokenName("x407 demo HTS token").setTokenSymbol("X407H").setTokenType(TokenType.FungibleCommon).setDecimals(6)
  .setInitialSupply(supply.toString()).setSupplyType(TokenSupplyType.Infinite)
  .setTreasuryAccountId(AccountId.fromString(t.accountId)).setTokenMemo("x407 escrow demo")
  .setMaxTransactionFee(new Hbar(24)).freezeWith(client).sign(key).then((s) => s.execute(client));
const rc = await res.getReceipt(client);
const rec = await res.getRecord(client);
const id = rc.tokenId.toString();
console.log("token", id, "evm 0x" + BigInt(rc.tokenId.num.toString()).toString(16).padStart(40, "0"), "tx", res.transactionId.toString(), "fee HBAR", rec.transactionFee.toString());
console.log(`https://hashscan.io/testnet/token/${id}`);
client.close(); process.exit(0);
