import { createServer } from "node:http";
import { createPublicClient, createWalletClient, defineChain, http, isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createCircleVerifier } from "./circle-verifier.js";
import { createSeller } from "./seller.js";

const { X407_CIRCLE_ADDRESS: circle, X407_TOKEN_ADDRESS: token, SELLER_PRIVATE_KEY: raw, SELLER_RESOURCE_URL: resource, SELLER_AMOUNT: amount, SELLER_PORT: port } = process.env;
if (!circle || !isAddress(circle) || !token || !isAddress(token) || !raw || !/^0x[\da-fA-F]{64}$/.test(raw) || !resource || !amount || !port || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid seller environment");
const rpc = "https://testnet.hashio.io/api";
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpc] } }, testnet: true });
const account = privateKeyToAccount(raw as Hex);
const client = createPublicClient({ chain, transport: http(rpc) });
if (await client.getChainId() !== 296) throw new Error("RPC chain mismatch");
const wallet = createWalletClient({ account, chain, transport: http(rpc) });
const handler = createSeller({ circle, seller: account.address, token, amount, resource }, createCircleVerifier(client, wallet));
const expectedPath = new URL(resource).pathname;
createServer(async (req, res) => {
  try {
    if (req.method !== "GET" || new URL(req.url ?? "/", "http://localhost").pathname !== expectedPath) { res.writeHead(404).end(); return; }
    const headers = new Headers();
    const payment = req.headers["payment-signature"];
    if (typeof payment === "string") headers.set("payment-signature", payment);
    const result = await handler(new Request(resource, { headers }));
    res.writeHead(result.status, Object.fromEntries(result.headers.entries()));
    res.end(await result.text());
  } catch { res.writeHead(503, { "content-type": "application/json" }).end('{"error":"service unavailable; check ledger before retry"}'); }
}).listen(Number(port), "127.0.0.1");
