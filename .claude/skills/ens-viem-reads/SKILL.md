---
name: ens-viem-reads
description: Reading ENS correctly from TypeScript with viem on Sepolia (ENSv2) and mainnet - clients built from RPC env vars, getEnsText / getEnsAddress / getEnsResolver / getEnsName, the Universal Resolver and its multicall, the minimum viem version for ENSv2, ENSIP-15 normalization, batching record reads for list pages, request-time caching in Next.js, and null-vs-error handling for names that do not resolve. Use whenever code calls getEnsText, getEnsAddress, getEnsResolver, normalize, readContract on the Universal Resolver, or renders ENS data in a server component or route handler.
---

# Reading ENS with viem

## Version
- ENSv2 needs **viem >= 2.35.0** (ENS readiness page). npm `latest` was 2.58.10 at the time of writing. Install with `pnpm --filter @x407/web add viem`. It is not installed yet.
- A supported viem resolves through the Universal Resolver (UR) proxy on its own. viem's `mainnet` and `sepolia` chain definitions set `contracts.ensUniversalResolver` to `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`. Do not hardcode it and do not pass `universalResolverAddress` (ENS docs). When calling the UR by hand, read `client.chain.contracts.ensUniversalResolver.address`.
- Smoke tests from the readiness page: `ur.integration-tests.eth` must resolve to `0x2222…2222`. `0x1111…1111` means the library is too old. `test.offchaindemo.eth` must resolve to `0x779981590E7Ccc0CFAe8040Ce7151324747cDb97`, which proves CCIP-Read works. Run both on mainnet; the `0x2222…` result was confirmed live on mainnet.

## Clients (server-side module)
```ts
import { createPublicClient, http } from 'viem'
import { mainnet, sepolia } from 'viem/chains'
const rpc = (k: string) => { const u = process.env[k]; if (!u) throw new Error(`${k} is not set`); return u }
export const sepoliaClient = createPublicClient({ chain: sepolia, transport: http(rpc('SEPOLIA_RPC_URL'), { batch: true }) })
export const mainnetClient = createPublicClient({ chain: mainnet, transport: http(rpc('MAINNET_RPC_URL'), { batch: true }) })
```
- With no URL, `http()` falls back to `chain.rpcUrls.default.http[0]`, a shared public RPC. Fail loudly instead. Never prefix the RPC URL with `NEXT_PUBLIC_`, because it usually contains an API key.
- x407 credit records live on Sepolia. Agents' own names may be on mainnet, so pick the client by network, never by `.eth` suffix.
- To get an address for an L2, stay on the L1 client and pass a coin type: `getEnsAddress({ name, coinType: toCoinType(base.id) })`.

## Normalize first (ENSIP-15)
- `normalize(input.trim())` from `viem/ens` (uses `@adraffy/ens-normalize`). It **throws** on an invalid name: answer 400 and never resolve the raw input. It is idempotent and lowercases (`NaMe.EtH` becomes `name.eth`). Do not add your own `toLowerCase` or other transforms.
- Normalize before `namehash` or `packetToBytes` too. Treat any dot-separated string as a possible ENS name, not only `*.eth`.

## Core reads
```ts
const name = normalize('alice.credit.x407.eth')
await client.getEnsText({ name, key: 'credit.limit' }) // string | null
await client.getEnsAddress({ name })                             // Address | null (coin 60)
await client.getEnsResolver({ name })                            // UR findResolver: nearest resolver
await client.getEnsName({ address })                             // primary name; the UR checks forward resolution
```
What `null` means (from the viem source):
- `getEnsText` and `getEnsAddress` return `null` for an empty record **and** for these UR reverts: `ResolverNotFound`, `ResolverNotContract`, `UnsupportedResolverProfile`, `ResolverError`, `HttpError`, `ReverseAddressMismatch`. RPC and transport failures still throw.
- So `null` does not mean "name does not exist". Pass `strict: true` to get the revert, then classify it with `urErrorName` below.
- `getEnsResolver` returns the nearest ancestor resolver. For `alice.credit.x407.eth` that is the credit resolver. When no resolver is found it returned `zeroAddress` in a live Sepolia test, and the ens-cli source notes it can also revert, so treat both as "none".
- Under a wildcard resolver, an unknown subname returns the resolver's default record (normally empty), not an error.

```ts
import { BaseError, ContractFunctionRevertedError } from 'viem'
export function urErrorName(err: unknown): string | undefined {
  if (!(err instanceof BaseError)) return undefined
  const c = err.walk((e) => e instanceof ContractFunctionRevertedError)
  return c instanceof ContractFunctionRevertedError ? c.data?.errorName : undefined // undefined = RPC/other
}
```

## Many keys, one call: UR `resolve` + resolver `multicall`
```ts
import { type Chain, type PublicClient, type Transport, decodeFunctionResult, encodeFunctionData, namehash, parseAbi, size, toHex } from 'viem'
import { packetToBytes } from 'viem/ens'
const urAbi = parseAbi([
  'error ResolverNotFound(bytes name)', 'error ResolverNotContract(bytes name, address resolver)',
  'error UnsupportedResolverProfile(bytes4 selector)', 'error ResolverError(bytes errorData)',
  'error HttpError(uint16 status, string message)',
  'function resolve(bytes name, bytes data) view returns (bytes result, address resolver)',
  'function multicall(bytes[] data) returns (bytes[] results)',
  'function text(bytes32 node, string key) view returns (string)',
])
export async function readTexts(client: PublicClient<Transport, Chain>, name: string, keys: readonly string[], blockNumber?: bigint) {
  const address = client.chain.contracts?.ensUniversalResolver?.address
  if (!address) throw new Error(`no Universal Resolver on ${client.chain.name}`)
  const node = namehash(name)
  const data = encodeFunctionData({ abi: urAbi, functionName: 'multicall',
    args: [keys.map((key) => encodeFunctionData({ abi: urAbi, functionName: 'text', args: [node, key] }))] })
  const [result, resolver] = await client.readContract({ address, abi: urAbi, functionName: 'resolve',
    args: [toHex(packetToBytes(name)), data], blockNumber })
  const rows = decodeFunctionResult({ abi: urAbi, functionName: 'multicall', data: result })
  const values: Record<string, string | null> = {}
  keys.forEach((k, i) => {
    const r = rows[i]   // a row whose length is not a multiple of 32 bytes is an ABI-encoded error for that call
    values[k] = r === '0x' || size(r) % 32 !== 0 ? null : decodeFunctionResult({ abi: urAbi, functionName: 'text', data: r }) || null
  })
  return { values, resolver }
}
```
- One `eth_call` per name, every key read from the same block, and CCIP-Read still works. ENSIP-23: the UR multicall supports CCIP-Read, but an external multicall contract does not.
- Resolution errors (`ResolverNotFound`, ...) revert the whole call. Errors from individual keys come back as rows instead.
- `resolver` tells you which contract served the answer. `ens-agent-discovery` uses it as a trust check.
- To read several names from one snapshot, pass the same `blockNumber` to each call.

## List pages (many names)
```ts
const rows = await Promise.allSettled(names.map((n) => readTexts(sepoliaClient, normalize(n), LIST_KEYS)))
// rejected: urErrorName(reason) defined = ENS-level problem for that row; undefined = RPC failure
```
- With `http(url, { batch: true })`, the N `eth_call`s go out as one JSON-RPC batch HTTP request. Batching is per `http()` instance, so reuse one client. `batch.batchSize` caps the batch size; check your provider's limit (verify).
- Alternative: `createPublicClient({ batch: { multicall: true }, ... })` packs `eth_call`s into multicall3 `aggregate3`. That is fine for onchain-only names. For names that may be offchain, prefer JSON-RPC batching, because external multicall contracts do not support CCIP-Read (ENSIP-23). Whether viem still handles CCIP inside `aggregate3` is unverified. (verify)
- Resolution cannot list names. To enumerate names, use `Linked` events (`ens-agent-discovery`).

## Caching ("no hardcoded values" demos, Next 16, `cacheComponents: true`)
- **Credit decisions** (`checkCredit`, loan approval) must never be cached. Call `await connection()` (from `next/server`) before the read so it runs per request and is not prerendered. Route handlers need the same treatment. (verify in `node_modules/next/dist/docs`)
- **Display-only lists** may use `'use cache'` + `cacheLife('seconds')` (from `next/cache`; stale 30 s, revalidate 1 s, expire 1 min). Never feed a cached value into a decision.
- Never cache resolver addresses used for writes. Never fall back to mock data when a read fails: show the error state.

## Error handling summary
| Case | Signal | Response |
|---|---|---|
| invalid input | `normalize` throws | 400 `invalid_name` |
| no resolver / bad resolver | `ResolverNotFound`, `ResolverNotContract` | 404 `not_found` |
| record not set | `null` / `""` | field missing; the caller decides (fail closed for credit) |
| offchain gateway down | `HttpError` | 502, retry later; do not treat as "no record" |
| RPC down or rate-limited | non-revert error, `urErrorName` returns undefined | 503, retry; never default to a value |

## Sources
- https://docs.ens.domains/web/ensv2-readiness
- https://docs.ens.domains/ensv2/tutorial-app-developers
- https://docs.ens.domains/resolution/names
- https://docs.ens.domains/ensip/15
- https://docs.ens.domains/ensip/23
- https://docs.ens.domains/resolvers/universal
- https://docs.ens.domains/ensv2/universal-resolver-v2
- https://docs.ens.domains/llms-full.txt
- https://viem.sh/docs/ens/actions/getEnsText
- https://viem.sh/docs/ens/actions/getEnsAddress
- https://viem.sh/docs/ens/actions/getEnsResolver
- https://viem.sh/docs/ens/actions/getEnsName
- https://viem.sh/docs/ens/utilities/normalize
- https://viem.sh/docs/clients/public (batch.multicall)
- https://viem.sh/docs/clients/transports/http (batch, url default)
- https://github.com/wevm/viem (src/actions/ens/getEnsText.ts, getEnsAddress.ts, getEnsResolver.ts, src/utils/ens/errors.ts, src/chains/definitions/sepolia.ts, mainnet.ts)
- https://registry.npmjs.org/viem/latest
- apps/web/node_modules/next/dist/docs (connection, cacheLife; Next 16.5.0)
