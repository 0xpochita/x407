import {isAddressEqual} from 'viem';
import {b64json,buildRequirements,fromB64json,verifyAndSettle} from './demo-provider';
import {circleAddress,publicClient,settleCredit,verifyCredit} from './barter-x402';
import {circleAbi} from '@x407/sdk/barter';

type Offer={scheme:string;network:string;amount:string;asset:string;payTo:string;maxTimeoutSeconds:number;extra:Record<string,unknown>};
type Deps={offers:(resource:string)=>Promise<{credit:Offer;exact:Offer}>; exact:(header:string,offer:Offer,resource:string)=>Promise<{ok:boolean;txId?:string;reason?:string}>; credit:(payload:unknown,offer:Offer)=>Promise<{success:boolean;transaction?:string;errorReason?:string}>};
const provider='0x40fbdc26e97887019ee408a8aeda571572814cfb';
const defaults:Deps={
  async offers(resource){
    const exact=(await buildRequirements(resource)).accepted;
    const circle=circleAddress();
    const token=await publicClient().readContract({address:circle,abi:circleAbi,functionName:'token'});
    return {exact,credit:{scheme:'x407-credit',network:'eip155:296',amount:'1000000',asset:token,payTo:provider,maxTimeoutSeconds:120,extra:{circle}}};
  },
  exact:(header,offer,resource)=>verifyAndSettle(header,offer as Awaited<ReturnType<typeof buildRequirements>>['accepted'],resource),
  async credit(payload,offer){const body={paymentPayload:payload,paymentRequirements:offer};const result=await verifyCredit(body);if(!result.isValid)return {success:false,errorReason:result.invalidReason};return settleCredit(body);},
};
/** Team-owned testnet resource; each offered scheme must settle against these server-owned terms. */
export async function dualDemo(req:Request,deps:Deps=defaults):Promise<Response>{
  const resource=new URL(req.url);resource.search='';
  const {credit,exact}=await deps.offers(resource.toString());
  const required={x402Version:2,error:'Payment required',resource:{url:resource.toString(),description:'x407 testnet payment demonstration',mimeType:'application/json'},accepts:[credit,exact]};
  const challenge=(message?:string)=>Response.json({...required,...(message?{error:message}:{})},{status:402,headers:{'PAYMENT-REQUIRED':b64json(required),'cache-control':'no-store'}});
  const header=req.headers.get('payment-signature')??req.headers.get('x-payment');if(!header)return challenge();
  let payload:{accepted?:Offer};try{payload=fromB64json(header);}catch{return challenge('invalid payment');}
  const a=payload.accepted;
  const matches=(o:Offer)=>!!a&&a.scheme===o.scheme&&a.network===o.network&&a.amount===o.amount&&typeof a.asset==='string'&&typeof a.payTo==='string'&&a.asset.toLowerCase()===o.asset.toLowerCase()&&a.payTo.toLowerCase()===o.payTo.toLowerCase();
  let tx:string|undefined;
  if(matches(exact)){const result=await deps.exact(header,exact,resource.toString());if(!result.ok||!result.txId)return challenge(result.reason??'settlement failed');tx=result.txId;}
  else if(matches(credit)){if(!a?.extra?.circle||typeof a.extra.circle!=='string'||!isAddressEqual(a.extra.circle as `0x${string}`,credit.extra.circle as `0x${string}`))return challenge('circle mismatch');const result=await deps.credit(payload,credit);if(!result.success||!result.transaction)return challenge(result.errorReason??'settlement failed');tx=result.transaction;}
  else return challenge('payment terms mismatch');
  return Response.json({result:'testnet demo delivered',transaction:tx},{headers:{'PAYMENT-RESPONSE':b64json({success:true,transaction:tx,network:a!.network}),'cache-control':'no-store'}});
}
