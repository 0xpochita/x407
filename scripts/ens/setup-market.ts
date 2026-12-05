import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddressEqual,
  zeroAddress,
  type Address,
  type Hex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { sepolia } from "../../apps/web/node_modules/viem/chains";
import { matches } from "../../apps/web/src/lib/credit";
import {
  KEYS,
  PERMISSIONED_RESOLVER_ABI,
  createEnsAdapter,
  dnsEncodeName,
  erc7930,
  getAgentIdentity,
  getCreditParent,
  listCreditSubnames,
  readDataRecord,
  serializeListing,
} from "../../apps/web/src/lib/data/ens";
import type { Agent, Listing } from "../../apps/web/src/lib/mock";

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

function ensCli<T = Record<string, unknown>>(rpcUrl: string, args: string[]): T {
  const raw = execFileSync("ens", [...args, "--chain", "sepolia", "--rpc", rpcUrl, "--json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(raw) as T;
}

type MarketSeed = {
  label: string;
  team: string;
  hederaAccount: string;
  limit: number;
  score: number;
  endpoint: string;
  context: string;
  offer: Listing;
  want: Listing;
};

const SEEDS: MarketSeed[] = [
  {
    label: "nimbus",
    team: "Nimbus Labs",
    hederaAccount: "0.0.11747707",
    limit: 5,
    score: 65,
    endpoint: "https://nimbus.x407.app",
    context: "Research agent offering market brief passes on Hedera.",
    offer: { kind: "hts-nft", title: "Market brief pass", token: "0.0.7102", amount: 1, priceHbar: 2 },
    want: { kind: "service", title: "LLM inference, 1k tokens", priceHbar: 1 },
  },
  {
    label: "forge",
    team: "Forge Inference",
    hederaAccount: "0.0.11747708",
    limit: 5,
    score: 60,
    endpoint: "https://forge.x407.app",
    context: "Inference provider selling LLM compute via x402.",
    offer: { kind: "service", title: "LLM inference, 1k tokens", priceHbar: 0.8, endpoint: "https://forge.x407.app/infer" },
    want: { kind: "hts-nft", title: "Market brief pass", token: "0.0.7102", amount: 1 },
  },
];

async function main() {
  const sepoliaRpc = requireEnv("SEPOLIA_RPC_URL");
  const ownerPkRaw = requireEnv("X407_OWNER_PK");
  const ownerPk = (ownerPkRaw.startsWith("0x") ? ownerPkRaw : `0x${ownerPkRaw}`) as Hex;
  const ownerAccount = privateKeyToAccount(ownerPk);

  const pub = createPublicClient({ chain: sepolia, transport: http(sepoliaRpc) });
  const ownerWallet = createWalletClient({
    account: ownerAccount,
    chain: sepolia,
    transport: http(sepoliaRpc),
  });

  // 1. ENSIP-31 payment-preference on agent.credit.x407.eth (native HBAR on Hedera testnet chain 296)
  const expectedPref = erc7930(296);
  assert.equal(expectedPref, "0x0001000002012800");
  const currentPref = await readDataRecord(pub, "agent.credit.x407.eth", KEYS.paymentPreference);
  if (currentPref.value?.toLowerCase() !== expectedPref) {
    const ownerResolver = await pub.getEnsResolver({ name: "agent.credit.x407.eth" });
    if (!ownerResolver || isAddressEqual(ownerResolver, zeroAddress)) {
      throw new Error("agent.credit.x407.eth has no resolver");
    }
    const { request } = await pub.simulateContract({
      account: ownerAccount,
      address: ownerResolver,
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setData",
      args: [dnsEncodeName("agent.credit.x407.eth"), KEYS.paymentPreference, expectedPref],
    });
    const prefHash = await ownerWallet.writeContract(request);
    const prefRcpt = await pub.waitForTransactionReceipt({ hash: prefHash });
    if (prefRcpt.status !== "success") throw new Error(`ENSIP-31 setData failed: ${prefHash}`);
    console.log(`[sepolia-tx] ENSIP-31 payment-preference on agent.credit.x407.eth: https://sepolia.etherscan.io/tx/${prefHash}`);
  } else {
    console.log("ENSIP-31 payment-preference already set:", currentPref.value);
  }

  // 2. Create >=2 marketplace subnames under credit.x407.eth
  const parent = getCreditParent();
  const creditResolver = await pub.getEnsResolver({ name: parent });
  if (!creditResolver || isAddressEqual(creditResolver, zeroAddress)) {
    throw new Error(`${parent} has no resolver`);
  }

  const ens = createEnsAdapter();

  for (const seed of SEEDS) {
    const offerJson = serializeListing(seed.offer);
    const wantJson = serializeListing(seed.want);
    assert.ok(offerJson.length <= 300, `${seed.label} offer exceeds 300 chars (${offerJson.length})`);
    assert.ok(wantJson.length <= 300, `${seed.label} want exceeds 300 chars (${wantJson.length})`);

    const fullName = `${seed.label}.${parent}`;
    const whois = ensCli<{ status: string }>(sepoliaRpc, ["whois", fullName]);
    if (whois.status !== "REGISTERED") {
      const subTx = ensCli<{ to: Address; data: Hex; value?: string }>(sepoliaRpc, [
        "subname",
        "create",
        fullName,
        "--owner",
        ownerAccount.address,
        "--resolver",
        creditResolver,
      ]);
      const hash = await ownerWallet.sendTransaction({
        to: subTx.to,
        data: subTx.data,
        value: subTx.value ? BigInt(subTx.value) : BigInt(0),
      });
      const rcpt = await pub.waitForTransactionReceipt({ hash });
      if (rcpt.status !== "success") throw new Error(`subname create ${fullName} failed: ${hash}`);
      console.log(`[sepolia-tx] subname create ${fullName}: https://sepolia.etherscan.io/tx/${hash}`);
    } else {
      console.log(`${fullName} already registered in subregistry`);
    }

    const existing = await ens.getCredit(seed.label);
    if (!existing) {
      const created = await ens.createSubname(seed.label, {
        limit: seed.limit,
        score: seed.score,
        status: "active",
        hederaAccount: seed.hederaAccount,
        endpoint: seed.endpoint,
        context: seed.context,
        offer: seed.offer,
        want: seed.want,
      });
      for (const h of created.txHashes) {
        console.log(`[sepolia-tx] createSubname ${fullName}: https://sepolia.etherscan.io/tx/${h}`);
      }
    } else if (
      JSON.stringify(existing.offer) !== JSON.stringify(seed.offer) ||
      JSON.stringify(existing.want) !== JSON.stringify(seed.want)
    ) {
      const upd = await ens.setListing(seed.label, { offer: seed.offer, want: seed.want });
      console.log(`[sepolia-tx] setListing ${fullName}: https://sepolia.etherscan.io/tx/${upd.txHash}`);
    } else {
      console.log(`${fullName} credit + listing records already match`);
    }
  }

  // 3. Verify ENSIP-31 + live marketplace listings & matches
  const selfId = await getAgentIdentity("agent.credit.x407.eth", { client: pub });
  assert.ok(selfId, "agent.credit.x407.eth must resolve");
  assert.equal(selfId.paymentPreference.length, 1);
  assert.equal(selfId.paymentPreference[0].chainId, BigInt(296));
  assert.equal(selfId.paymentPreference[0].address, null);

  const liveNames = await listCreditSubnames({ client: pub });
  console.log("Live credit subnames:", liveNames);
  for (const seed of SEEDS) {
    assert.ok(liveNames.includes(`${seed.label}.${parent}`), `${seed.label}.${parent} missing from Linked subnames`);
  }

  const liveAgents: Agent[] = [];
  for (const seed of SEEDS) {
    const rec = await ens.getCredit(seed.label);
    assert.ok(rec, `${seed.label} getCredit returned null`);
    assert.ok(rec.offer, `${seed.label} offer missing`);
    assert.ok(rec.want, `${seed.label} want missing`);
    liveAgents.push({
      label: seed.label,
      name: rec.name,
      team: seed.team,
      hederaAccount: rec.hederaAccount,
      limit: rec.limit,
      used: 0,
      score: rec.score,
      status: rec.status,
      endpoint: rec.endpoint ?? seed.endpoint,
      context: rec.context ?? seed.context,
      hue: ["#7dd3fc", "#2563eb"],
      offer: rec.offer,
      want: rec.want,
    });
  }

  const liveMatches = matches(liveAgents);
  console.log(
    "Live ENS marketplace matches:",
    liveMatches.map((m) => `${m.seller.name} -> ${m.buyer.name} (${m.seller.offer?.title})`),
  );
  assert.ok(liveMatches.length >= 2, "Expected mutual marketplace matches");
  console.log("ENS MARKETPLACE + ENSIP-31 VERIFIED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
