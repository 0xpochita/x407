// Create and fund a fresh payer for the exact fallback demonstration; Hedera testnet only.
// Usage: cd apps/web && node scripts/hedera/exact-fallback-create.mjs
// Keys come from .secrets and are never printed. Account creation also incurs a network fee.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AccountCreateTransaction, Client, Hbar, PrivateKey, TransactionId } from '@hiero-ledger/sdk';

const SEC = process.env.X407_SECRETS ?? '../../../../.secrets';
const borrower = JSON.parse(readFileSync(join(SEC, 'hedera-testnet.json'), 'utf8')).borrower;
if (borrower.accountId !== '0.0.11747707') throw new Error('Unexpected funding account');
const path = join(SEC, 'exact-fallback-proof.json');
const key = PrivateKey.generateECDSA();
writeFileSync(path, JSON.stringify({ privateKey: key.toStringRaw() }), { mode: 0o600, flag: 'wx' });
const client = Client.forTestnet().setOperator(borrower.accountId, PrivateKey.fromStringECDSA(borrower.privateKey));

try {
  const txId = TransactionId.generate(borrower.accountId);
  const tx = await new AccountCreateTransaction()
    .setKeyWithoutAlias(key.publicKey)
    .setInitialBalance(new Hbar(0.5))
    .setTransactionId(txId)
    .freezeWith(client);
  console.log(JSON.stringify({ action: 'create-funded-account', txId: txId.toString(), fundingHbar: '0.5' }));
  const sent = await tx.execute(client);
  const receipt = await sent.getReceipt(client);
  if (!receipt.accountId) throw new Error('Receipt missing account id');
  writeFileSync(path, JSON.stringify({ privateKey: key.toStringRaw(), accountId: receipt.accountId.toString() }), { mode: 0o600 });
  console.log(JSON.stringify({ status: receipt.status.toString(), accountId: receipt.accountId.toString(), evmAddress: `0x${key.publicKey.toEvmAddress()}` }));
} finally {
  client.close();
}
