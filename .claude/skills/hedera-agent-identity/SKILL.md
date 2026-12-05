---
name: hedera-agent-identity
description: On-chain agent identity for x407 on Hedera testnet - registering in the ERC-8004 IdentityRegistry (0x8004A818...) via the JSON-RPC relay with viem (chain 296, Hashio), the agent registration file with an ENS service entry, setAgentURI, HashScan links for EVM transactions, the ENSIP-25 key that points ENS back at the registry entry, and building an HCS-14 UAID with nativeId=hedera:testnet:0.0.x and domain=<ens name>. Use when someone mentions ERC-8004, agentId, agentURI, IdentityRegistry, agent registration file, Hashio, chain 296, viem on Hedera, UAID, HCS-14, or linking the x407 agent to its ENS name.
---

# Agent identity on Hedera testnet (ERC-8004 + HCS-14)

## Constants (verified)
| What | Value |
|---|---|
| EVM chain ID | `296` (testnet). `295` is mainnet. `eth_chainId` on Hashio returned `0x128`. |
| JSON-RPC | `https://testnet.hashio.io/api`. This is Hashio: free and throttled, for development only. Use your own relay or a provider in production. |
| viem chain | `hederaTestnet` from `viem/chains` (id 296, Hashio RPC, HashScan explorer, 18 native decimals) |
| IdentityRegistry | `0x8004A818BFB912233c491871b3d84c89A494BD9e` (has code on testnet, `name()` = "AgentIdentity") |
| ReputationRegistry | `0x8004B663056A597Dffe9eCcC1965A193B7388713` |
| `agentRegistry` string | `eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| HashScan address | `https://hashscan.io/testnet/address/<0x...>` |
| HashScan EVM tx | `https://hashscan.io/testnet/transaction/<0x hash>` (verify) |

ERC-8004 is a **Draft** ERC and HCS-14 is a **Draft** standard. Re-check both before shipping.

## Signer
- Use an ECDSA secp256k1 Hedera account with an EVM address set from its public key. Fund it with testnet HBAR for gas.
- viem needs the raw 32-byte hex key (`0x` + 64 hex). A DER key from the portal converts with `PrivateKey.fromStringDer(der).toStringRaw()` (`@hiero-ledger/sdk`).
- Keep it in env (`HEDERA_EVM_PRIVATE_KEY`), server only. The minting address owns the agent NFT and is its initial `agentWallet`.

## IdentityRegistry API (ERC-721 + URIStorage, upgradeable)
```solidity
function register() returns (uint256 agentId)                       // URI set later
function register(string agentURI) returns (uint256 agentId)
function register(string agentURI, MetadataEntry[] metadata) returns (uint256 agentId) // MetadataEntry{string metadataKey; bytes metadataValue}
function setAgentURI(uint256 agentId, string newURI)
function tokenURI(uint256 agentId) view returns (string)
function getMetadata(uint256 agentId, string metadataKey) view returns (bytes)
function setMetadata(uint256 agentId, string metadataKey, bytes metadataValue)
function getAgentWallet(uint256 agentId) view returns (address)
function setAgentWallet(uint256 agentId, address newWallet, uint256 deadline, bytes signature) // EIP-712 / ERC-1271 proof
event Registered(uint256 indexed agentId, string agentURI, address indexed owner)
event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy)
```
`agentWallet` is a reserved metadata key. `setMetadata` and `register` can't set it. It is cleared when the NFT is transferred.

## Register with viem
`agentId` only exists after minting, and the file's `registrations` must contain it. So mint first, then set the URI.
```ts
import { createPublicClient, createWalletClient, http, parseAbi, parseEventLogs, type Hex } from "viem";
import { hederaTestnet } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

export const IDENTITY_REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e" as const;
const abi = parseAbi([
  "function register() returns (uint256)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
const transport = http(process.env.HEDERA_RPC_URL ?? "https://testnet.hashio.io/api");
const pub = createPublicClient({ chain: hederaTestnet, transport });
const wallet = createWalletClient({
  account: privateKeyToAccount(process.env.HEDERA_EVM_PRIVATE_KEY as Hex),
  chain: hederaTestnet,
  transport,
});

const mint = await wallet.writeContract({ address: IDENTITY_REGISTRY, abi, functionName: "register" });
const rcpt = await pub.waitForTransactionReceipt({ hash: mint });
const [{ args }] = parseEventLogs({ abi, logs: rcpt.logs, eventName: "Registered" });
const agentId = args.agentId; // bigint; persist it (env/config), registration is one-time

const set = await wallet.writeContract({
  address: IDENTITY_REGISTRY, abi, functionName: "setAgentURI",
  args: [agentId, "https://<x407-domain>/agent-registration.json"],
});
await pub.waitForTransactionReceipt({ hash: set });
```
- Run it once as a script, not in a request handler. Check `rcpt.status === "success"`.
- The `agentURI` can be `https://`, `ipfs://` or `data:application/json;base64,...` (fully on-chain).

## Registration file (served at agentURI)
```json
{
  "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  "name": "x407",
  "description": "Credit agent for AI agents: pays x402 invoices in HBAR on Hedera testnet for approved borrowers.",
  "image": "https://<x407-domain>/logo.png",
  "services": [
    { "name": "web", "endpoint": "https://<x407-domain>/" },
    { "name": "ENS", "endpoint": "credit.x407.eth", "version": "v1" }
  ],
  "x402Support": false,
  "active": true,
  "registrations": [
    { "agentId": 0, "agentRegistry": "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e" }
  ],
  "supportedTrust": ["reputation"]
}
```
- Replace `agentId` with the minted id. Every registration field is mandatory. `supportedTrust` is optional.
- Optional domain proof: serve the same `registrations` at `https://<endpoint-domain>/.well-known/agent-registration.json`. You can skip this if that domain already serves the agentURI file.
- The spec doesn't define what `x402Support` means. Set it to `true` only if x407's own endpoints accept x402 (verify).

## ENS points back (ENSIP-25)
On the ENS name, set the text record `agent-registration[<ERC-7930 registry>][<agentId>]` = `"1"`.
For this registry, `erc7930(296, IDENTITY_REGISTRY)` (helper in `ens-agent-records`) gives
`0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e`. That value is derived from the documented layout, not quoted from a spec. The key becomes
`agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]`.
To verify, read the ENS name from the registration file, build the key, and resolve the text record. Empty means fail.

## HCS-14 UAID
Format: `uaid:aid:<base58(sha384(canonicalJson))>;uid=..;registry=..;proto=..;nativeId=..;domain=..`
- `nativeId` uses CAIP-10: `hedera:testnet:0.0.x` (x407's Hedera account). `domain` is the ENS name. `uid` is `"0"` when nothing applies.
- Parameter order is `uid`, `registry`, `proto`, `nativeId`, `domain`. Don't use `;` inside values.
- Hash input has exactly six fields: `registry`, `name`, `version`, `protocol`, `nativeId`, `skills`. Lowercase `registry` and `protocol`, trim everything, and sort skills numerically. Endpoints are not hashed.
- **Key order gotcha:** the spec text says "sorted keys", but its test vector and the official SDK serialize in the order `skills, name, nativeId, protocol, registry, version`. Use that order. Sorting the keys alphabetically gives a different id.
- `proto` comes from the spec list (`a2a`, `mcp`, `rest`, `hcs-10`, ...). `rest` fits x407's HTTP API. `registry` is a namespace chosen and documented by the operator. The spec's ERC-8004 alignment section allows a deployment-specific label (`x407` below is our choice).
```ts
import { createHash } from "node:crypto";
import bs58 from "bs58"; // pnpm add bs58

export function uaidAid(d: { registry: string; name: string; version: string; protocol: string;
  nativeId: string; skills: number[]; uid?: string; domain?: string }): string {
  const c = { skills: [...d.skills].sort((a, b) => a - b), name: d.name.trim(), nativeId: d.nativeId.trim(),
    protocol: d.protocol.trim().toLowerCase(), registry: d.registry.trim().toLowerCase(), version: d.version.trim() };
  const id = bs58.encode(createHash("sha384").update(JSON.stringify(c), "utf8").digest());
  const params = [["uid", d.uid ?? "0"], ["registry", c.registry], ["proto", c.protocol], ["nativeId", c.nativeId], ["domain", d.domain]]
    .filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
  return `uaid:aid:${id};${params.join(";")}`;
}
// uaidAid({ registry: "x407", name: "x407", version: "1.0.0", protocol: "rest",
//   nativeId: "hedera:testnet:0.0.123456", skills: [], domain: "credit.x407.eth" }) ===
// "uaid:aid:82a8UvCv3o5u113oTt7hb61am179EHB895uYNXzS3oEmW7LzNhhAmZQr9qKtgBsxd7;uid=0;registry=x407;proto=rest;nativeId=hedera:testnet:0.0.123456;domain=credit.x407.eth"
```
- That assert was checked against `createUaid` from `@hashgraphonline/standards-sdk` 0.1.192, which gives the identical output. The SDK pulls in many dependencies (wallet libraries), so the helper above is lighter.
- Bumping `version`, `name` or `skills` changes the id. Pin them.
- Publish the UAID in the registration file (for example as an extra service entry) or in an ENS text record. HCS-14 doesn't mandate a place (verify).

## Sources
- https://github.com/erc-8004/erc-8004-contracts (README Hedera Testnet addresses, ERC8004SPEC.md, abis/IdentityRegistry.json, hardhat.config.ts)
- https://eips.ethereum.org/EIPS/eip-8004
- https://docs.hedera.com/operators/json-rpc/index.md
- https://docs.hedera.com/evm/differences/json-rpc-differences.md
- https://docs.hedera.com/llms.txt
- https://cdn.jsdelivr.net/npm/viem@latest/chains/definitions/hederaTestnet.ts
- https://testnet.hashio.io/api (live `eth_chainId`, `eth_getCode`, `name()` calls, 2026-12-05)
- https://hol.org/docs/standards/hcs-14
- https://github.com/hiero-ledger/hiero-consensus-specifications/blob/main/docs/standards/hcs-14/index.md
- https://www.npmjs.com/package/@hashgraphonline/standards-sdk (src/hcs-14/canonical.ts, did.ts)
