import { expect, test } from 'bun:test';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { privateKeyToAccount } from 'viem/accounts';
import type { PublicClient } from 'viem';
import { X407PaymentClient, X407SchemeClient } from './x402.js';

const signer = privateKeyToAccount(`0x${'11'.repeat(32)}`);
const circle = `0x${'22'.repeat(20)}` as const, token = `0x${'33'.repeat(20)}` as const, seller = `0x${'44'.repeat(20)}` as const;
function reader(member = true, room = 100n): PublicClient {
  return {getChainId:async()=>296,readContract:async ({functionName}:{functionName:string}) => ({token,isMember:member,headroom:room,currentEpoch:1n,phaseOf:1,edge:{cumulative:0n,nonce:0n}}[functionName])} as unknown as PublicClient;
}
const credit = {scheme:'x407-credit',network:'eip155:296',amount:'5',asset:token,payTo:seller,maxTimeoutSeconds:60,extra:{circle}} as const;
const exact = {scheme:'exact',network:'eip155:296',amount:'5',asset:token,payTo:seller,maxTimeoutSeconds:60,extra:{}} as const;
function server(accepts: readonly unknown[]) {
  let seen = '';
  const fetcher: typeof fetch = async (input, init) => {
    const signature = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('payment-signature');
    if (!signature) return new Response(null,{status:402,headers:{'payment-required':Buffer.from(JSON.stringify({x402Version:2,accepts})).toString('base64')}});
    const payload = JSON.parse(Buffer.from(signature,'base64').toString());
    seen = payload.accepted.scheme;
    return Response.json({ok:true});
  };
  return {fetcher,seen:()=>seen};
}
test('402 voucher payment retries and returns 200', async () => {
  const mock=server([credit]);
  const client=new x402Client().register('eip155:296',new X407SchemeClient({signer,circle,client:reader()}));
  client.setSpendControls(false);
  expect((await wrapFetchWithPayment(mock.fetcher,client)('https://service.test')).status).toBe(200);
  expect(mock.seen()).toBe('x407-credit');
});
test.each([[false,100n],[true,2n]])('unavailable credit falls back to exact', async (member,room) => {
  const mock=server([credit,exact]);
  const exactClient={scheme:'exact',createPaymentPayload:async()=>({x402Version:2,payload:{proof:'fixture'}})};
  const client=new X407PaymentClient({signer,circle,client:reader(member,room),exact:exactClient,exactNetwork:'eip155:296'});
  client.setSpendControls(false);
  expect((await wrapFetchWithPayment(mock.fetcher,client)('https://service.test')).status).toBe(200);
  expect(mock.seen()).toBe('exact');
});
