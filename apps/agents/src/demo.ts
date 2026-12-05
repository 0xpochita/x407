import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { createPublicClient, createWalletClient, defineChain, http, isAddressEqual, parseAbi, type Hex, type LocalAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { circleAbi, joinCircle, tokenAbi } from "@x407/sdk/barter";
import { createCircleVerifier } from "./circle-verifier.js";
import { runRing } from "./ring.js";
import { createSeller } from "./seller.js";

const { X407_CIRCLE_ADDRESS: circleRaw, X407_TOKEN_ADDRESS: tokenRaw, X407_ACCOUNTS_FILE: accountsFile, LLM_API_KEY: llmKey } = process.env;
if (!circleRaw || !tokenRaw || !accountsFile || !llmKey || !/^0x[\da-fA-F]{40}$/.test(circleRaw) || !/^0x[\da-fA-F]{40}$/.test(tokenRaw)) throw new Error("Missing or invalid demo configuration");
const circle = circleRaw as `0x${string}`, token = tokenRaw as `0x${string}`;
const json = JSON.parse(await readFile(accountsFile, "utf8")) as Record<string, { privateKey: string; evmAddress: string }>;
const identities = ["x407", "test", "borrower", "provider"].map((name) => {
  const value = json[name];
  if (!value || !/^(?:0x)?[\da-fA-F]{64}$/.test(value.privateKey) || !/^(?:0x)?[\da-fA-F]{40}$/.test(value.evmAddress)) throw new Error(`Invalid ${name} identity`);
  const account = privateKeyToAccount(`0x${value.privateKey.replace(/^0x/, "")}` as Hex);
  if (!isAddressEqual(account.address, `0x${value.evmAddress.replace(/^0x/, "")}`)) throw new Error(`Key mismatch for ${name}`);
  return account;
});
const secrets = [llmKey, ...["x407", "test", "borrower", "provider"].map((name) => json[name].privateKey)].filter(Boolean);
const safeError = (error: unknown) => {
  let message = error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error";
  for (const secret of secrets) message = message.replaceAll(secret, "[redacted]");
  return message;
};
if (new Set(identities.map((a) => a.address.toLowerCase())).size !== 4) throw new Error("Four distinct identities are required");
const rpc = "https://testnet.hashio.io/api";
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpc] } }, testnet: true });
const client = createPublicClient({ chain, transport: http(rpc) });
// A shared relayer pays faucet and voucher-registration gas to conserve the smaller member balances.
const relayer = createWalletClient({ chain, account: identities[0], transport: http(rpc) });
const stake = 1_000_000n, price = 100_000n;
const faucetAbi = parseAbi(["function faucet(address to, uint256 amount)", "function owner() view returns (address)"]);
const servers: Server[] = [];

async function startSeller(account: LocalAccount) {
  let handler: ReturnType<typeof createSeller>;
  let resource = "";
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "GET" || req.url !== "/service") { res.writeHead(404).end(); return; }
      const headers = new Headers();
      if (typeof req.headers["payment-signature"] === "string") headers.set("payment-signature", req.headers["payment-signature"]);
      const response = await handler(new Request(resource, { headers }));
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      res.end(await response.text());
    } catch (error) { console.error(`Seller error: ${safeError(error)}`); res.writeHead(503).end(); }
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", () => resolve()); });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Seller listener unavailable");
  resource = `http://127.0.0.1:${address.port}/service`;
  handler = createSeller({ circle, token, seller: account.address, amount: price.toString(), resource }, createCircleVerifier(client, relayer));
  return { account, sellerUrl: resource, maxPrice: price };
}

try {
  if (await client.getChainId() !== 296 || !isAddressEqual(await client.readContract({ address: circle, abi: circleAbi, functionName: "token" }), token)) throw new Error("Circle chain or token mismatch");
  const owner = await client.readContract({ address: circle, abi: faucetAbi, functionName: "owner" });
  if (owner !== "0x0000000000000000000000000000000000000000") throw new Error("Circle requires owner admission; configure members separately");
  // Conservative gas budget from local contract measurements plus transaction overhead and 20% margin.
  const pricePerGas = await client.getGasPrice();
  const memberBudget = 235_000n * pricePerGas * 12n / 10n;
  const preflight = await Promise.all(identities.map(async (account) => ({
    account,
    hbar: await client.getBalance({ address: account.address }),
    member: await client.readContract({ address: circle, abi: circleAbi, functionName: "isMember", args: [account.address] }),
    tokenBalance: await client.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [account.address] }),
  })));
  if (preflight.some((row) => !row.member) && process.env.X407_DEMO_SETUP !== "1") throw new Error("Members are not ready; explicitly set X407_DEMO_SETUP=1 to mint and join");
  for (const row of preflight) if (!row.member && row.hbar < memberBudget) throw new Error(`Insufficient testnet gas budget for ${row.account.address}`);
  const faucets = BigInt(preflight.filter((row) => !row.member && row.tokenBalance < stake).length);
  const relayerBudget = (faucets * 80_000n + 4n * 200_000n + (preflight[0].member ? 0n : 235_000n)) * pricePerGas * 12n / 10n;
  if (preflight[0].hbar < relayerBudget) throw new Error("Insufficient relayer gas budget for a complete ring");
  for (const { account, member, tokenBalance } of preflight) {
    if (member) continue;
    const wallet = createWalletClient({ chain, account, transport: http(rpc) });
    if (tokenBalance < stake) {
      const hash = await relayer.writeContract({ address: token, abi: faucetAbi, functionName: "faucet", args: [account.address, stake - tokenBalance] });
      console.log(JSON.stringify({ action: "faucet", member: account.address, transactionHash: hash }));
      if ((await client.waitForTransactionReceipt({ hash })).status !== "success") throw new Error("Faucet reverted");
    }
    const joined = await joinCircle(client, wallet, circle, token, stake);
    console.log(JSON.stringify({ action: "join", member: account.address, ...joined }));
  }
  const members = await Promise.all(identities.map(startSeller));
  const result = await runRing({ client, circle, token, llmKey, members: [members[0], members[1], members[2], members[3]], onLeg: (leg) => console.log(JSON.stringify({ action: "voucher", debtor: leg.debtor, creditor: leg.creditor, transactionHash: leg.transactionHash })) });
  console.log(JSON.stringify({ status: "registered", legs: result.length, epoch: result[0]?.voucher.epoch.toString() }));
} catch (error) {
  console.error(`Demo stopped: ${safeError(error)}. Inspect public transaction receipts and current edges before retrying.`);
  process.exitCode = 1;
} finally {
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
}
