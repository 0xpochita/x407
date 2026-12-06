// Demonstrate an active member's insufficient-headroom exact fallback on Hedera testnet only.
// Usage: cd apps/web && node scripts/hedera/exact-headroom-proof.mjs
// Keys come from .secrets and are never printed. The proof spends 0.1 HBAR plus gas.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, defineChain, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { x402HTTPClient } from '@x402/core/client';
import { ExactHederaScheme } from '@x402/hedera/exact/client';
import { createClientHederaSigner, PrivateKey, Transaction } from '@x402/hedera';
import { X407PaymentClient } from '@x407/sdk/x402';

const SEC = process.env.X407_SECRETS ?? '../../../../.secrets';
const payer = JSON.parse(readFileSync(join(SEC, 'hedera-testnet.json'), 'utf8')).test;
if (payer.accountId !== '0.0.11747706' || !/^(?:0x)?[0-9a-fA-F]{64}$/.test(payer.privateKey)) throw new Error('Invalid TEST identity');
const raw = payer.privateKey.replace(/^0x/, '');
const signer = privateKeyToAccount(`0x${raw}`);
const hedera = createClientHederaSigner(payer.accountId, PrivateKey.fromStringECDSA(raw), { network: 'hedera:testnet' });
const chain = defineChain({ id: 296, name: 'Hedera testnet', nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 }, rpcUrls: { default: { http: ['https://testnet.hashio.io/api'] } } });
const rpc = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ chain, account: signer, transport: http() });
const circle = '0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87';
const token = '0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b';
const circleAbi = parseAbi(['function statusOf(address) view returns(uint8)', 'function stakeOf(address) view returns(uint256)', 'function exposure(address) view returns(uint256)', 'function headroom(address) view returns(uint256)', 'function withdrawStake(uint256)', 'function addStake(uint256)']);
const tokenAbi = parseAbi(['function balanceOf(address) view returns(uint256)', 'function allowance(address,address) view returns(uint256)', 'function approve(address,uint256) returns(bool)']);
async function read(functionName) {
  return rpc.readContract({ address: circle, abi: circleAbi, functionName, args: [signer.address] });
}
async function send(address, abi, functionName, args) {
  const gas = await rpc.estimateContractGas({ account: signer, address, abi, functionName, args });
  const balance = await rpc.getBalance({ address: signer.address });
  const price = await rpc.getGasPrice();
  if (balance - gas * price < 5000000000000000000n) throw new Error('TEST must retain at least 5 HBAR');
  const hash = await wallet.writeContract({ address, abi, functionName, args, gas });
  console.log(JSON.stringify({ action: functionName, hash, gas: String(gas) }));
  const receipt = await rpc.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`Transaction reverted: ${hash}`);
}

if (await rpc.getChainId() !== 296 || signer.address.toLowerCase() !== '0xec41f6c82e804bdc0fd511d7596feb7bfaed5077') throw new Error('Wrong chain or payer');
const original = await read('stakeOf');
const exposure = await read('exposure');
const headroomBefore = await read('headroom');
const status = await read('statusOf');
const initialHbar = await rpc.getBalance({ address: signer.address });
if (status !== 2 || exposure !== 0n || original <= 100000n || initialHbar < 6000000000000000000n) throw new Error('Unsafe initial member state');
const withdrawal = original - 100000n;
console.log(JSON.stringify({ member: signer.address, initialStake: String(original), exposure: String(exposure), headroomBefore: String(headroomBefore), initialHbar: String(initialHbar) }));

try {
  await send(circle, circleAbi, 'withdrawStake', [withdrawal]);
  const room = await read('headroom');
  if (await read('statusOf') !== 2 || room >= 1000000n) throw new Error('Member headroom is not below 1 mUSD');
  const url = 'https://x407-live.vercel.app/api/demo/dual';
  const first = await fetch(url);
  if (first.status !== 402) throw new Error(`Unexpected challenge HTTP ${first.status}`);
  const required = await first.json();
  const credit = required.accepts.find((item) => item.scheme === 'x407-credit');
  const exact = required.accepts.find((item) => item.scheme === 'exact');
  if (!credit || credit.network !== 'eip155:296' || credit.amount !== '1000000' || credit.extra?.circle?.toLowerCase() !== circle || !exact || exact.network !== 'hedera:testnet' || exact.asset !== '0.0.0' || exact.amount !== '10000000' || exact.payTo !== '0.0.11747708') throw new Error('Unexpected payment terms');
  const paymentClient = new X407PaymentClient({ signer, circle, client: rpc, exact: new ExactHederaScheme(hedera), exactNetwork: 'hedera:testnet' });
  paymentClient.setSpendControls({ allowedAssets: [{ network: 'hedera:testnet', asset: '0.0.0', maxAmountPerPayment: '10000000' }, { network: 'eip155:296', asset: credit.asset, maxAmountPerPayment: '1000000' }] });
  const client = new x402HTTPClient(paymentClient);
  const payload = await client.createPaymentPayload(required);
  if (payload.accepted.scheme !== 'exact') throw new Error('Fallback did not select exact');
  const signed = Transaction.fromBytes(Buffer.from(payload.payload.transaction, 'base64'));
  const txId = signed.transactionId?.toString();
  if (!txId) throw new Error('Missing payment transaction id');
  console.log(JSON.stringify({ member: true, headroom: String(room), reason: 'headroom below 1 mUSD', selected: payload.accepted.scheme, signedTransaction: txId }));
  const response = await fetch(url, { headers: client.encodePaymentSignatureHeader(payload) });
  const body = await response.text();
  console.log(JSON.stringify({ httpStatus: response.status, body, paymentResponse: response.headers.get('payment-response') }));
  if (!response.ok) throw new Error('Payment request failed; inspect signed transaction before retrying');
} finally {
  const current = await read('stakeOf');
  if (current < original) {
    const missing = original - current;
    const available = await rpc.readContract({ address: token, abi: tokenAbi, functionName: 'balanceOf', args: [signer.address] });
    if (available < missing) throw new Error('Insufficient token balance to restore stake');
    const allowance = await rpc.readContract({ address: token, abi: tokenAbi, functionName: 'allowance', args: [signer.address, circle] });
    if (allowance < missing) await send(token, tokenAbi, 'approve', [circle, missing]);
    await send(circle, circleAbi, 'addStake', [missing]);
  }
  console.log(JSON.stringify({ finalStake: String(await read('stakeOf')), finalHeadroom: String(await read('headroom')), finalStatus: await read('statusOf') }));
}
