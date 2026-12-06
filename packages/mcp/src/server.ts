import {signingCall,signingTools} from './signing.js';
const READS = new Set(['check_credit','find_offers','circle_state','epoch_report','list_listings','list_matches','get_appraisal','list_escrow_deals']);
type Rpc = {jsonrpc?:string;id?:string|number|null;method?:string;params?:{name?:string;arguments?:unknown}};
export function createServer(options: {baseUrl?:string; fetcher?:typeof fetch; env?:NodeJS.ProcessEnv} = {}) {
  const base = new URL(options.baseUrl ?? 'https://x407-live.vercel.app');
  if (!['http:','https:'].includes(base.protocol)) throw new Error('Invalid base URL');
  const endpoint = new URL('/api/mcp',base);
  const fetcher=options.fetcher ?? fetch;
  const env=options.env ?? process.env;
  const ok=(id:Rpc['id'],result:unknown)=>({jsonrpc:'2.0',id:id??null,result});
  const error=(id:Rpc['id'],code:number,message:string)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
  return async (msg:Rpc):Promise<unknown> => {
    if (!msg || typeof msg.method !== 'string') return error(msg?.id,-32600,'Invalid Request');
    if (msg.method==='notifications/initialized') return null;
    if (msg.method==='initialize') return ok(msg.id,{protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'x407-mcp',version:'0.1.0'}});
    if (msg.method==='ping') return ok(msg.id,{});
    if (msg.method!=='tools/list' && msg.method!=='tools/call') return error(msg.id,-32601,'Method not found');
    if (msg.method==='tools/call' && !READS.has(msg.params?.name ?? '')) {
      const name=msg.params?.name ?? '';
      if(!signingTools(env).some(t=>t.name===name))return error(msg.id,-32602,'Unknown or disabled tool');
      if(!msg.params?.arguments || typeof msg.params.arguments!=='object' || Array.isArray(msg.params.arguments))return error(msg.id,-32602,'Invalid arguments');
      try {const value=await signingCall(name,msg.params.arguments as Record<string,unknown>,env,base,fetcher);return ok(msg.id,{content:[{type:'text',text:JSON.stringify(value)}],isError:false});}
      catch {return ok(msg.id,{content:[{type:'text',text:'Signing operation failed; check local configuration and ledger.'}],isError:true});}
    }
    try {
      const res=await fetcher(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(msg),signal:AbortSignal.timeout(15000)});
      if(!res.ok) return error(msg.id,-32000,`Upstream HTTP ${res.status}`);
      const data=await res.json() as {result?:{tools?:{name:string}[]};error?:unknown};
      if(msg.method==='tools/list' && data.result?.tools) data.result.tools=[...data.result.tools.filter(t=>READS.has(t.name)),...signingTools(env)];
      return data;
    } catch { return error(msg.id,-32000,'Upstream unavailable'); }
  };
}
