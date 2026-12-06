import { x402Client } from '@x402/core/client';
import type { PaymentPayload, PaymentPayloadResult, PaymentRequired, PaymentRequirements, SchemeNetworkClient } from '@x402/core/types';
import { createPublicClient, defineChain, http, isAddress, isAddressEqual, type Address, type PublicClient } from 'viem';
import type { LocalAccount } from 'viem/accounts';
import { circleAbi, encodeVoucherPayment, nextVoucher, signVoucher } from './barter.js';

const chain = defineChain({id:296,name:'Hedera testnet',nativeCurrency:{name:'HBAR',symbol:'HBAR',decimals:18},rpcUrls:{default:{http:['https://testnet.hashio.io/api']}}});

/** Signs one cumulative circle voucher; the recipient must register it before providing service. */
export class X407SchemeClient implements SchemeNetworkClient {
  readonly scheme = 'x407-credit';
  private readonly client: PublicClient;
  constructor(private readonly options: { signer: LocalAccount; circle: Address; client?: PublicClient }) {
    if (!isAddress(options.circle)) throw new Error('Invalid circle');
    this.client = options.client ?? createPublicClient({chain,transport:http()});
  }
  async createPaymentPayload(version: number, requirements: PaymentRequirements): Promise<PaymentPayloadResult> {
    if (version !== 2 || requirements.scheme !== this.scheme || requirements.network !== 'eip155:296' || !isAddress(requirements.payTo) || !isAddress(requirements.asset) || !/^[1-9]\d*$/.test(requirements.amount)) throw new Error('Invalid credit requirements');
    const expectedCircle = requirements.extra?.circle;
    if (typeof expectedCircle !== 'string' || !isAddress(expectedCircle) || !isAddressEqual(expectedCircle, this.options.circle)) throw new Error('Circle mismatch');
    const token = await this.client.readContract({address:this.options.circle,abi:circleAbi,functionName:'token'});
    if (!isAddressEqual(token, requirements.asset)) throw new Error('Asset mismatch');
    if (!await this.client.readContract({address:this.options.circle,abi:circleAbi,functionName:'isMember',args:[this.options.signer.address]})) throw new Error('Payer is not a member');
    const voucher = await nextVoucher(this.client,this.options.circle,this.options.signer.address,requirements.payTo,BigInt(requirements.amount));
    const signature = await signVoucher(this.options.circle,voucher,this.options.signer);
    const payload = JSON.parse(Buffer.from(encodeVoucherPayment(this.options.circle,voucher,signature),'base64').toString('utf8')) as Record<string, unknown>;
    return {x402Version:2,payload};
  }
}

/** Fallback is opt-in: supply and register a compatible exact scheme for the offered network. */
export class X407PaymentClient extends x402Client {
  private readonly reader: PublicClient;
  constructor(private readonly options: { signer: LocalAccount; circle: Address; client?: PublicClient; exact: SchemeNetworkClient; exactNetwork: `${string}:${string}` }) {
    super((_version, available) => available.find(r => r.scheme === 'x407-credit') ?? available[0]);
    if (options.exact.scheme !== 'exact') throw new Error('Expected exact scheme');
    this.reader = options.client ?? createPublicClient({chain,transport:http()});
    this.register('eip155:296',new X407SchemeClient({...options,client:this.reader}));
    this.register(options.exactNetwork, options.exact);
  }
  override async createPaymentPayload(required: PaymentRequired): Promise<PaymentPayload> {
    const credit = required.accepts.find(r => r.scheme === 'x407-credit' && r.network === 'eip155:296');
    if (!credit) return super.createPaymentPayload(required);
    if (!/^[1-9]\d*$/.test(credit.amount)) throw new Error('Invalid credit amount');
    if (await this.reader.getChainId() !== 296) throw new Error('Unexpected RPC chain');
    const [member,room] = await Promise.all([
      this.reader.readContract({address:this.options.circle,abi:circleAbi,functionName:'isMember',args:[this.options.signer.address]}),
      this.reader.readContract({address:this.options.circle,abi:circleAbi,functionName:'headroom',args:[this.options.signer.address]}),
    ]);
    if (member && room >= BigInt(credit.amount)) return super.createPaymentPayload(required);
    const exact = required.accepts.filter(r => r.scheme === 'exact' && r.network === this.options.exactNetwork);
    if (!exact.length) throw new Error('Credit unavailable and no compatible exact option');
    return super.createPaymentPayload({...required,accepts:exact});
  }
}
