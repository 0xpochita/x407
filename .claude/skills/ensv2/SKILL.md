---
name: ensv2
description: ENSv2 architecture for x407 on Sepolia - hierarchical registries, per-account Permissioned Resolver, issuing subnames (resolver records vs owned tokens), Enhanced Access Control (EAC) roles and per-record-key delegation via grantSetterRoles, unregister/unlink for pruning, emancipation, Sepolia addresses, and reading/writing records with viem. Use for any "subname", "EAC", "role", "resolver", "registry", "Sepolia ENS", "setText", "grantSetterRoles" or "emancipation" task.
---

# ENSv2 for x407 (Sepolia)

## Model
- **Hierarchical registries**: `sub.alice.eth` is a chain of registry entries linked by `subregistry` pointers. Each entry is an ERC1155Singleton token: `{subregistry, expiry, resolver, eacVersionId, tokenVersionId}`, keyed by labelhash.
- **Per-account Permissioned Resolver**: a UUPS proxy deployed through the `VerifiableFactory`. All names an account points at it share it. Records are numbered bundles that names *link* to.
- **Universal Resolver** is the read entry point. Same address on mainnet and Sepolia: `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`. viem >= 2.35.0 uses it automatically (ENSjs >= 4.2.3 for reads, >= 5.2.5 for v2 writes).
- **Setters take the DNS-encoded name** (`toHex(packetToBytes(name))`), not a namehash. There are no direct getters: reads go through `resolve(name, data)`.

## Sepolia (ENSv2) addresses (from /learn/deployments)
| Contract | Address |
|---|---|
| UpgradableUniversalResolverProxy | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` |
| RootRegistry | `0xb458d6a3a77919449d03e7a6903c26827c1ec43f` |
| ETHRegistry | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| ETHRegistrar | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| VerifiableFactory | `0xda70306c98e97ece36f997a21368e53298572991` |
| PermissionedResolverImpl | `0x115eb53f0c60696633855f90b138178fb40b2b2c` |
| UserRegistryImpl | `0x0822d199699f0a9d378617817a1439663234a126` |
| MockUSDC (registration fee, `mint` is open) | `0x240b0316df57887dbbe58b586508b19e633a14aa` |

Apps: https://sepolia.app.ens.domains and https://sepolia.explorer.ens.domains. Fee is paid in ERC-20 (MockUSDC on Sepolia): mint, `approve` the ETHRegistrar, then commit/reveal. ABIs are linked from the deployments page (`ensdomains/contracts-v2` `contracts/deployments/sepolia/*.json`). Re-check addresses there before use.

## Issuing subnames: pick one
1. **Resolver records (wildcard)**: set one Permissioned Resolver on `credit.x407.eth` and write records for `<label>.credit.x407.eth` directly. There is no token per subname. The Universal Resolver passes the full name to the parent's resolver (ENSIP-10). Whoever holds the resolver roles controls the records. This fits x407 if x407 manages every borrower record.
2. **Owned tokens (UserRegistry)**: deploy a UserRegistry, `setSubregistry()` on the parent's registry, then `register(label, owner, registry, resolver, roleBitmap, expiry)`. Use this when borrowers must own their subname.
3. **Reserved entries**: `register` with `owner = 0` and `roleBitmap = 0`. This routes a subtree to a resolver without minting a token.

## EAC essentials
- Resource = `uint256` (a name, or a resolver setter argument). `ROOT_RESOURCE = 0` means contract-wide. Max 15 holders per role per resource. Role bit at nybble N, admin role = `role << 128`.
- `grantRoles/revokeRoles(resource, bitmap, account)` reject ROOT. Use `grantRootRoles/revokeRootRoles(bitmap, account)` for ROOT. Views: `roles`, `hasRoles`, `hasRootRoles`, `roleCount`. Event: `EACRolesChanged`.
- Revoke instead of burn: revoking is reversible while someone holds the admin role. Revoking a role AND its admin makes the lock permanent.

**Resolver roles**: `ROLE_SET_ADDRESS 1<<0`, `ROLE_SET_TEXT 1<<4`, `ROLE_SET_CONTENTHASH 1<<8`, `ROLE_SET_ABI 1<<12`, `ROLE_SET_INTERFACE 1<<16`, `ROLE_SET_NAME 1<<20`, `ROLE_SET_DATA 1<<24`, `ROLE_LINK 1<<28`, `ROLE_CAN_NAME 1<<120`, `ROLE_UPGRADE 1<<124`.
**Registry roles**: `ROLE_REGISTRAR 1<<0`, `ROLE_REGISTER_RESERVED 1<<4`, `ROLE_SET_PARENT 1<<8`, `ROLE_UNREGISTER 1<<12`, `ROLE_RENEW 1<<16`, `ROLE_SET_SUBREGISTRY 1<<20`, `ROLE_SET_RESOLVER 1<<24`, `ROLE_CAN_TRANSFER_ADMIN (1<<28)<<128`, `ROLE_SET_URI 1<<36`, `ROLE_UPGRADE 1<<124`.

## Delegate exactly three keys to the x407 agent
`grantRoles` is disabled on the Permissioned Resolver (it reverts `EACCannotGrantRoles`). Use `grantSetterRoles(setter, account)`, where `setter` is encoded setter calldata. Only the selector and the key are read.

```ts
import { encodeFunctionData, keccak256, toHex } from 'viem'
const KEYS = ['<limit-key>', '<score-key>', '<status-key>']  // x407's chosen keys
for (const key of KEYS) {
  const setter = encodeFunctionData({ abi: permissionedResolverAbi, functionName: 'setText', args: ['0x', key, ''] })
  await ownerWallet.writeContract({ address: resolver, abi: permissionedResolverAbi, functionName: 'grantSetterRoles', args: [setter, agentAddress] })
}
// Revoke one key: resource = keccak256(bytes(key))
await ownerWallet.writeContract({ address: resolver, abi: permissionedResolverAbi, functionName: 'revokeRoles',
  args: [BigInt(keccak256(toHex(KEYS[0]))), 1n << 4n, agentAddress] })
```
Gotchas:
- A key-scoped grant applies to **every name served by that resolver instance**, including the parent. Give the `credit.x407.eth` subtree its own resolver instance so the agent cannot touch other x407 names.
- Data keys (ENSIP-24) work the same way: encode `setData(name, key, value)` as the setter.
- Owning the registry token does NOT grant resolver roles. A subname owner who writes to the parent's resolver gets `EACUnauthorizedAccountRoles`.

## Pruning defaulted borrowers
- **Resolver-record subnames**: `linkToRecord(dnsName, 0n)` (needs root `ROLE_LINK`). The name then serves the resolver's **default record** (the one linked to the root name `0x00`). Records are never deleted, so keep the default record empty or neutral. Do NOT give the agent `ROLE_LINK` unless it should prune: that role can also relink any name.
- **Token subnames**: `unregister(anyId)` needs `ROLE_UNREGISTER` (root or name). It sets expiry to now, burns the token and bumps the version counters, so stale roles die.
- **Trade-off**: keeping `ROLE_UNREGISTER`, `ROLE_SET_RESOLVER` or `ROLE_SET_SUBREGISTRY` (or their admin roles) on the registry ROOT means the registry is **not emancipated** (`isEmancipated()` is false). Emancipation is irreversible and requires that no account holds those dangerous root roles. To prune, x407 must stay non-emancipated. That is a trust statement to borrowers, so document it.

## Reading with viem (Sepolia)
```ts
import { createPublicClient, http, encodeFunctionData, decodeFunctionResult, namehash, parseAbi, toHex } from 'viem'
import { sepolia } from 'viem/chains'
import { normalize, packetToBytes } from 'viem/ens'
const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) })
const name = normalize('alice.credit.x407.eth')
const score = await client.getEnsText({ name, key: '<score-key>' })      // text records
// ENSIP-24 data record via Universal Resolver resolve(bytes,bytes)
const abi = parseAbi(['function data(bytes32,string) view returns (bytes)',
  'function resolve(bytes name, bytes data) view returns (bytes result, address resolver)'])
const [res] = await client.readContract({ address: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe', abi, functionName: 'resolve',
  args: [toHex(packetToBytes(name)), encodeFunctionData({ abi, functionName: 'data', args: [namehash(name), 'payment-preference'] })] })
const bytes = decodeFunctionResult({ abi, functionName: 'data', data: res })
```
Writes: look up the resolver fresh each time (do not hardcode it, because the pointer can change). Batch with `multicall(bytes[])`. Signers come from `privateKeyToAccount(process.env.X407_AGENT_PK)`; never hardcode keys.

## Sources
- https://docs.ens.domains/ensv2/overview
- https://docs.ens.domains/ensv2/enhanced-access-control
- https://docs.ens.domains/ensv2/permissioned-resolver
- https://docs.ens.domains/ensv2/permissioned-registry
- https://docs.ens.domains/ensv2/subnames
- https://docs.ens.domains/ensv2/verifiable-factory
- https://docs.ens.domains/ensv2/tutorial-app-developers
- https://docs.ens.domains/ensv2/universal-resolver-v2
- https://docs.ens.domains/resolvers/interacting
- https://docs.ens.domains/learn/deployments
- https://docs.ens.domains/web/ensv2-readiness
- https://docs.ens.domains/llms-full.txt
