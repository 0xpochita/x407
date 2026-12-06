#!/usr/bin/env node
import {createInterface} from 'node:readline';
import {createServer} from './server.js';
const server=createServer({baseUrl:process.env.X407_BASE_URL});
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
for await (const line of lines) {
  try { const reply=await server(JSON.parse(line)); if(reply!==null) process.stdout.write(JSON.stringify(reply)+'\n'); }
  catch { process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})+'\n'); }
}
