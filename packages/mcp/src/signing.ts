import {readFile} from 'node:fs/promises';
import {createPublicClient,createWalletClient,defineChain,http,isAddress,keccak256,toBytes,type Address,type Hex} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {circleAbi,joinCircle,nextVoucher,signVoucher,encodeVoucherPayment} from '@x407/sdk/barter';

const chain=defineChain({id:296,name:'Hedera testnet',nativeCurrency:{name:'HBAR',symbol:'HBAR',decimals:18},rpcUrls:{default:{http:['https://testnet.hashio.io/api']}}});
const descriptors=[
  {name:'sign_voucher',description:'Sign a cumulative voucher for an active member.',inputSchema:{type:'object',properties:{creditor:{type:'string'},amount:{type:'string'}},required:['creditor','amount'],additionalProperties:false}},
  {name:'create_listing',description:'Sign and publish a marketplace listing.',inputSchema:{type:'object',properties:{listing:{type:'object'}},required:['listing'],additionalProperties:false}},
  {name:'join',description:'Approve stake token and join the circle; spends tokens and gas.',inputSchema:{type:'object',properties:{amount:{type:'string'}},required:['amount'],additionalProperties:false}},
  {name:'settle',description:'Settle a creditor in Payment phase; spends tokens and gas.',inputSchema:{type:'object',properties:{epoch:{type:'integer'},creditor:{type:'string'}},required:['epoch','creditor'],additionalProperties:false}},
];
export function signingTools(env:NodeJS.ProcessEnv) {return env.X407_ALLOW_SIGNING==='1' ? descriptors.filter(x=>!['join','settle'].includes(x.name)||env.X407_ALLOW_OUTFLOWS==='1') : [];}
export async function signingCall(name:string,args:Record<string,unknown>,env:NodeJS.ProcessEnv,base:URL,fetcher:typeof fetch) {
  if (!signingTools(env).some(t=>t.name===name)) throw new Error('Signing tool disabled');
  if(Object.keys(args).some(k=>/key|secret|password/i.test(k))) throw new Error('Secrets are not tool arguments');
  const source=env.X407_PRIVATE_KEY_FILE ? (await readFile(env.X407_PRIVATE_KEY_FILE,'utf8')).trim() : env.X407_PRIVATE_KEY;
  if(!source||!/^(?:0x)?[0-9a-fA-F]{64}$/.test(source)) throw new Error('Signing key not configured');
  const signer=privateKeyToAccount(`0x${source.replace(/^0x/,'')}` as Hex);
  const raw=env.X407_CIRCLE_ADDRESS;
  if(!raw||!isAddress(raw)) throw new Error('Circle not configured');
  const circle=raw as Address,client=createPublicClient({chain,transport:http(env.HEDERA_RPC_URL)}),wallet=createWalletClient({account:signer,chain,transport:http(env.HEDERA_RPC_URL)});
  if(await client.getChainId()!==296)throw new Error('Unexpected network');
  const amount=()=>{if(typeof args.amount!=='string'||!/^[1-9]\d{0,77}$/.test(args.amount))throw new Error('Invalid amount');return BigInt(args.amount);};
  const creditor=()=>{if(typeof args.creditor!=='string'||!isAddress(args.creditor))throw new Error('Invalid creditor');return args.creditor as Address;};
  if(name==='sign_voucher') {const v=await nextVoucher(client,circle,signer.address,creditor(),amount());const signature=await signVoucher(circle,v,signer);return JSON.parse(Buffer.from(encodeVoucherPayment(circle,v,signature),'base64').toString());}
  if(name==='join') {const token=await client.readContract({address:circle,abi:circleAbi,functionName:'token'});return joinCircle(client,wallet,circle,token,amount());}
  if(name==='settle') {
    if(!Number.isSafeInteger(args.epoch)||Number(args.epoch)<1)throw new Error('Invalid epoch');
    const abi=[...circleAbi,{type:'function',name:'settle',stateMutability:'nonpayable',inputs:[{name:'epoch',type:'uint64'},{name:'creditor',type:'address'}],outputs:[]}] as const;
    const params=[BigInt(Number(args.epoch)),creditor()] as const;
    const gas=await client.estimateContractGas({address:circle,abi,functionName:'settle',args:params,account:signer});
    if(gas>500000n)throw new Error('Gas exceeds cap');
    const hash=await wallet.writeContract({address:circle,abi,functionName:'settle',args:params,gas});
    const receipt=await client.waitForTransactionReceipt({hash});return {hash,status:receipt.status};
  }
  if(name==='create_listing') {
    const value=args.listing;
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid listing');
    const input=value as Record<string,unknown>, fields=['seller','offer','assetType','assetClass','want','value','terms','expiresAt','discountBps','acceptPayment','discoverable','nonce'],optional=['cashbackBps','searchShareBps'];
    if(Object.keys(input).some(k=>!fields.includes(k)&&!optional.includes(k)))throw new Error('Unexpected listing field');
    if(typeof input.seller!=='string'||input.seller.toLowerCase()!==signer.address.toLowerCase())throw new Error('Seller must be signer');
    const listing=Object.fromEntries([...fields,...optional.filter(k=>input[k]!==undefined)].map(k=>[k,input[k]]));
    const id=keccak256(toBytes(JSON.stringify(listing))),signature=await signer.signMessage({message:`x407:listing:1:${id}`});
    const response=await fetcher(new URL('/api/circle/listings',base),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...listing,signature})});
    if(!response.ok)throw new Error(`Listing HTTP ${response.status}`);return response.json();
  }
  throw new Error('Unknown tool');
}
