import { readFile } from 'node:fs/promises';
import { wrapFetchWithPayment } from '@x402/fetch';
import { X407PaymentClient } from '@x407/sdk/x402';
import { createPublicClient, defineChain, http, isAddressEqual, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const circle = '0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87';
const expectedPayer = '0x69bf54879b613db93A7A0234272f0A01C54527Fd';
const expectedSeller = '0x40fbdc26e97887019ee408a8aeda571572814cfb';
const asset = '0x6d23a2735EE17db79b5b0e0a6ed9Df0292E8724B';
const url = 'https://x407-live.vercel.app/api/broker/grants/1/proxy/premium/vol';
const file = process.env.X407_ACCOUNTS_FILE;
if (!file) throw new Error('X407_ACCOUNTS_FILE required');
const input = JSON.parse(await readFile(file,'utf8')) as {finder:string};
if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(input.finder)) throw new Error('Invalid finder key');
const signer = privateKeyToAccount(`0x${input.finder.replace(/^0x/,'')}` as Hex);
if (!isAddressEqual(signer.address,expectedPayer)) throw new Error('Unexpected payer');
const chain=defineChain({id:296,name:'Hedera testnet',nativeCurrency:{name:'HBAR',symbol:'HBAR',decimals:18},rpcUrls:{default:{http:['https://testnet.hashio.io/api']}}});
const reader=createPublicClient({chain,transport:http()});
// No exact option is configured for this demonstration; fail closed if credit is unavailable.
const exact={scheme:'exact',async createPaymentPayload():Promise<never>{throw new Error('Exact payment not configured');}};
const client=new X407PaymentClient({signer,circle,client:reader,exact,exactNetwork:'eip155:296'});
client.setSpendControls(false); // A stricter explicit check is applied to the sole offer below.
const guardedFetch: typeof fetch = async (request,init) => {
  const response=await fetch(request,init);
  if(response.status===402){
    const body=await response.clone().json() as {accepts?:{scheme:string;network:string;amount:string;payTo:string;asset:string;extra?:{circle?:string}}[]};
    const offers=body.accepts ?? [];
    if(offers.length!==1)throw new Error('Unexpected payment options');
    const offer=offers[0];
    if(offer.scheme!=='x407-credit'||offer.network!=='eip155:296'||offer.amount!=='1000000'||!isAddressEqual(offer.payTo as Hex,expectedSeller)||!isAddressEqual(offer.asset as Hex,asset)||!offer.extra?.circle||!isAddressEqual(offer.extra.circle as Hex,circle))throw new Error('Unexpected payment terms');
  }
  return response;
};
const response=await wrapFetchWithPayment(guardedFetch,client)(url);
if(!response.ok)throw new Error(`Broker HTTP ${response.status}`);
const header=response.headers.get('payment-response');
if(!header)throw new Error('Missing PAYMENT-RESPONSE');
const payment=JSON.parse(Buffer.from(header,'base64').toString()) as {transaction?:string};
if(!payment.transaction||!/^0x[0-9a-fA-F]{64}$/.test(payment.transaction))throw new Error('Missing transaction hash');
const receipt=await reader.waitForTransactionReceipt({hash:payment.transaction as Hex});
if(receipt.status!=='success')throw new Error('Voucher transaction reverted');
console.log(JSON.stringify({status:response.status,body:await response.text(),transaction:payment.transaction,receipt:receipt.status,hcsSeq:response.headers.get('x-x407-hcs-seq'),runId:response.headers.get('x-x407-sandbox-run')}));
