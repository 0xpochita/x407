import {expect,test} from 'bun:test';
import {createServer} from '../src/server.js';
test('discovery removes write tools and calls reject them', async()=>{
  const fake:typeof fetch=async()=>Response.json({jsonrpc:'2.0',id:1,result:{tools:[{name:'circle_state'},{name:'request_credit'},{name:'sign_voucher'}]}});
  const call=createServer({fetcher:fake,env:{}});
  const result=await call({id:1,method:'tools/list'}) as {result:{tools:{name:string}[]}};
  expect(result.result.tools).toEqual([{name:'circle_state'}]);
  const denied=await call({id:2,method:'tools/call',params:{name:'sign_voucher'}}) as {error:{code:number}};
  expect(denied.error.code).toBe(-32602);
});
test('signing and outflow tools each require explicit flags',async()=>{
  const fake:typeof fetch=async()=>Response.json({jsonrpc:'2.0',id:1,result:{tools:[]}});
  const list=async(env:NodeJS.ProcessEnv)=>((await createServer({fetcher:fake,env})({id:1,method:'tools/list'})) as {result:{tools:{name:string}[]}}).result.tools.map(t=>t.name);
  expect(await list({X407_ALLOW_OUTFLOWS:'1'})).toEqual([]);
  expect(await list({X407_ALLOW_SIGNING:'1'})).toEqual(['sign_voucher','create_listing']);
  expect(await list({X407_ALLOW_SIGNING:'1',X407_ALLOW_OUTFLOWS:'1'})).toEqual(['sign_voucher','create_listing','join','settle']);
  const call=createServer({fetcher:fake,env:{X407_ALLOW_SIGNING:'1'}});
  const result=await call({id:2,method:'tools/call',params:{name:'sign_voucher',arguments:{creditor:'0x1',amount:'1',privateKey:'not-permitted'}}}) as {result:{isError:boolean;content:{text:string}[]}};
  expect(result.result.isError).toBe(true);
  expect(result.result.content[0].text).not.toContain('not-permitted');
});
