import { createPublicClient, defineChain, http, isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { runRing } from "./ring.js";

const { X407_CIRCLE_ADDRESS: circle, X407_TOKEN_ADDRESS: token, LLM_API_KEY: llmKey, MAX_PRICE_TINY: cap } = process.env;
if (!circle || !isAddress(circle) || !token || !isAddress(token) || !llmKey || !cap || !/^[1-9]\d{0,77}$/.test(cap)) throw new Error("Invalid circle, token, LLM key or price cap configuration");
const members = ["A", "B", "C", "D"].map((id) => {
  const key = process.env[`AGENT_${id}_PRIVATE_KEY`];
  const sellerUrl = process.env[`AGENT_${id}_SELLER_URL`];
  if (!key || !/^0x[\da-fA-F]{64}$/.test(key) || !sellerUrl) throw new Error(`Missing agent ${id} key or seller URL`);
  return { account: privateKeyToAccount(key as Hex), sellerUrl, maxPrice: BigInt(cap) };
});
const rpc = "https://testnet.hashio.io/api";
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpc] } }, testnet: true });
try {
  const result = await runRing({ client: createPublicClient({ chain, transport: http(rpc) }), circle, token, llmKey, members: [members[0], members[1], members[2], members[3]], onLeg: (leg) => console.log(JSON.stringify({ registered: leg.transactionHash })) });
  console.log(JSON.stringify(result, (_key, value) => typeof value === "bigint" ? value.toString() : value));
} catch {
  // Provider and model errors may contain private request data. Never dump them or retry blindly.
  console.error("Ring stopped; inspect registered vouchers and transaction receipts before any retry.");
  process.exitCode = 1;
}
