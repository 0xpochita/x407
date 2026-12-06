// Demonstrate a non-member paying with the exact fallback; Hedera testnet only.
// Usage: cd apps/web && node scripts/hedera/exact-fallback-proof.mjs
// Keys come from .secrets and are never printed. Each successful run spends 0.1 HBAR.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPublicClient, defineChain, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { x402HTTPClient } from '@x402/core/client';
import { ExactHederaScheme } from '@x402/hedera/exact/client';
import { createClientHederaSigner, PrivateKey, Transaction } from '@x402/hedera';
import { X407PaymentClient } from '@x407/sdk/x402';

const SEC = process.env.X407_SECRETS ?? '../../../../.secrets';
const payer = JSON.parse(readFileSync(join(SEC, 'exact-fallback-proof.json'), 'utf8'));
if (!/^0\.0\.\d+$/.test(payer.accountId) || !/^[0-9a-fA-F]{64}$/.test(payer.privateKey)) {
  throw new Error('Invalid payer configuration');
}
const signer = privateKeyToAccount(`0x${payer.privateKey}`);
const hedera = createClientHederaSigner(payer.accountId, PrivateKey.fromStringECDSA(payer.privateKey), { network: 'hedera:testnet' });
const chain = defineChain({
  id: 296,
  name: 'Hedera testnet',
  nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet.hashio.io/api'] } },
});
const rpc = createPublicClient({ chain, transport: http() });
const circle = '0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87';
const abi = parseAbi(['function isMember(address) view returns(bool)', 'function headroom(address) view returns(uint256)']);
const [member, room] = await Promise.all(['isMember', 'headroom'].map((functionName) =>
  rpc.readContract({ address: circle, abi, functionName, args: [signer.address] }),
));
if (member || room !== 0n) throw new Error('Payer is not an eligible non-member');

const url = 'https://x407-live.vercel.app/api/demo/dual';
const first = await fetch(url);
if (first.status !== 402) throw new Error(`Unexpected challenge HTTP ${first.status}`);
const required = await first.json();
const credit = required.accepts.find((item) => item.scheme === 'x407-credit');
const exact = required.accepts.find((item) => item.scheme === 'exact');
if (!credit || credit.network !== 'eip155:296' || credit.extra?.circle?.toLowerCase() !== circle ||
    !exact || exact.network !== 'hedera:testnet' || exact.asset !== '0.0.0' ||
    exact.amount !== '10000000' || exact.payTo !== '0.0.11747708') {
  throw new Error('Unexpected payment terms');
}
const paymentClient = new X407PaymentClient({
  signer,
  circle,
  client: rpc,
  exact: new ExactHederaScheme(hedera),
  exactNetwork: 'hedera:testnet',
});
paymentClient.setSpendControls({ allowedAssets: [
  { network: 'hedera:testnet', asset: '0.0.0', maxAmountPerPayment: '10000000' },
  { network: 'eip155:296', asset: credit.asset, maxAmountPerPayment: '1000000' },
] });
const client = new x402HTTPClient(paymentClient);
const payload = await client.createPaymentPayload(required);
if (payload.accepted.scheme !== 'exact' || payload.accepted.network !== 'hedera:testnet') {
  throw new Error('Fallback did not choose exact');
}
const tx = Transaction.fromBytes(Buffer.from(payload.payload.transaction, 'base64'));
const txId = tx.transactionId?.toString();
if (!txId) throw new Error('Missing signed transaction id');
console.log(JSON.stringify({ payer: payer.accountId, member, headroom: room.toString(), reason: 'payer is not a circle member', selected: payload.accepted.scheme, amountTinybar: payload.accepted.amount, signedTransaction: txId }));

const headers = client.encodePaymentSignatureHeader(payload);
const result = await fetch(url, { headers });
const text = await result.text();
const raw = result.headers.get('payment-response');
let settlement = null;
if (raw) {
  try { settlement = JSON.parse(Buffer.from(raw, 'base64').toString()); } catch { /* invalid response */ }
}
console.log(JSON.stringify({ httpStatus: result.status, body: text, settlement }));
if (!result.ok) process.exitCode = 1;
