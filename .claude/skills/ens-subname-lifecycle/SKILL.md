---
name: ens-subname-lifecycle
description: End-to-end playbook for x407 borrower subnames `<label>.credit.x407.eth` on Sepolia ENSv2 - one-time setup (parent name, dedicated credit resolver, key-scoped agent grants), onboarding, updating limit/score/status after repayment, and pruning on default, with the signer and role needed at each step and the failure cases. Use when a task says "onboard borrower", "create subname", "update credit limit/score/status", "repayment", "default", "prune", "credit resolver", "grantSetterRoles" or "x407 record keys".
---

# x407 borrower subname lifecycle (Sepolia, ENSv2)

Builds on `ensv2` (roles, addresses), `ens-cli` (commands, signing CLI output) and `ens-agent-records` (agent keys). Signers: OWNER = `X407_OWNER_PK`, AGENT = `X407_AGENT_PK`. Both come from env only, and they must be different keys.

## Record keys (ENSIP-5 service keys)
Team decision: x407 uses the PRD key names below (`credit.limit`, `x407.offer`, ...), which the UI, API and submission already use. ENSIP-5 recommends reverse-dot service keys of a namespace you own (e.g. `eth.x407.credit.limit`); switching later is allowed, but do it everywhere at once.

| Key | Value | Writer |
|---|---|---|
| `credit.limit` | decimal HBAR string, e.g. `"25"` | AGENT (key-scoped grant) |
| `credit.score` | integer `0`-`100` | AGENT |
| `credit.status` | `active` or `defaulted` | AGENT |
| `hedera.account` | `0.0.x` | OWNER at onboarding |
| `x407.offer`, `x407.want` | compact JSON | see "Who writes what" |

- Define every key once, e.g. `export const KEYS = { limit: 'credit.limit', score: 'credit.score', status: 'credit.status', offer: 'x407.offer', want: 'x407.want', account: 'hedera.account' } as const` in `apps/web/src/lib/data/ens.ts`. Grants are tied to the exact key string, so renaming a key means granting it again.
- ENSIP-5 values can be any UTF-8 string, with no length limit. A missing key reads as `""`.

## Design
- `credit.x407.eth` gets its **own** Permissioned Resolver instance. A key-scoped grant covers every name on that instance, so keeping the subtree on its own resolver keeps the agent away from `x407.eth`.
- Borrowers are **resolver-record subnames**. No token is minted, and the Universal Resolver passes `<label>.credit.x407.eth` to the parent's resolver (wildcard). The first write for a name mints a record for it and emits `Linked(recordId, node, name)`.
- A name that has no record of its own serves the resolver's **default record** (linked to root name `0x00`). Never write credit keys to `0x00`, or every unknown label will show credit.

## 1. One-time setup (OWNER)
1. Register `x407.eth` with the owner's default resolver, using `ens-cli` steps 1-2.
2. Deploy a second resolver instance for credit. The default salt (version 0) is already the owner's main resolver.
```ts
import { encodeAbiParameters, keccak256, stringToHex } from 'viem'
// docs salt scheme: keccak256("OwnedResolver", owner, version). Any unused salt works; version 1 keeps the convention.
const salt = BigInt(keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }],
  [keccak256(stringToHex('OwnedResolver')), ownerAddress, 1n])))
```
```sh
ens resolver deploy 0xOwner --salt <salt> --chain sepolia --json   # send from 0xOwner; save `resolver`
ens subregistry deploy x407.eth --deployer 0xOwner --chain sepolia --json
ens subregistry set x407.eth --registry 0xSubregistry --chain sepolia --json
ens subname create credit.x407.eth --owner 0xOwner --resolver 0xCreditResolver --chain sepolia --json
```
   By default the admin gets ALL_ROLES (every role plus its admin). `subname create` must be sent by an account holding `ROLE_REGISTRAR` on x407.eth's subregistry, which by default is the deployer.
3. Grant the agent exactly three keys. This needs `ROLE_SET_TEXT_ADMIN`, which the owner holds at root. `grantRoles` reverts `EACCannotGrantRoles` on this resolver.
```ts
const abi = parseAbi([
  'function setText(bytes name, string key, string value)',
  'function multicall(bytes[] data) returns (bytes[])',
  'function grantSetterRoles(bytes setter, address account) returns (bool)',
  'function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)',
  'function revokeRoles(uint256 resource, uint256 roleBitmap, address account) returns (bool)',
  'function linkToRecord(bytes sourceName, uint256 recordId)',
])
for (const key of [KEYS.limit, KEYS.score, KEYS.status]) {
  const setter = encodeFunctionData({ abi, functionName: 'setText', args: ['0x', key, ''] }) // only selector + key are read
  await owner.writeContract({ address: creditResolver, abi, functionName: 'grantSetterRoles', args: [setter, agentAddress] })
}
// check: resource of a string key = keccak256(bytes(key)); ROLE_SET_TEXT = 1n << 4n
await client.readContract({ address: creditResolver, abi, functionName: 'hasRoles',
  args: [BigInt(keccak256(toHex(KEYS.limit))), 1n << 4n, agentAddress] })   // true
```
   Demo the negative case for free: `simulateContract` an AGENT `setText` on another key. It reverts `EACUnauthorizedAccountRoles`.

## 2. Onboard a borrower
```ts
const transport = http(process.env.SEPOLIA_RPC_URL)
const client = createPublicClient({ chain: sepolia, transport })
const agent = createWalletClient({ chain: sepolia, transport, account: privateKeyToAccount(process.env.X407_AGENT_PK as Hex) })

export async function writeCredit(label: string, rec: Partial<Record<'limit' | 'score' | 'status', string>>) {
  if (label.includes('.')) throw new Error('label must be a single label')
  const parent = normalize(process.env.X407_CREDIT_PARENT!)          // credit.x407.eth
  const name = normalize(`${label}.${parent}`)
  const [resolver, parentResolver] = await Promise.all([client.getEnsResolver({ name }), client.getEnsResolver({ name: parent })])
  if (resolver === zeroAddress || !isAddressEqual(resolver, parentResolver)) throw new Error(`${name} is not served by the credit resolver`)
  const dns = toHex(packetToBytes(name))
  const calls = Object.entries(rec).map(([k, v]) =>
    encodeFunctionData({ abi, functionName: 'setText', args: [dns, KEYS[k as keyof typeof rec], v!] }))
  const { request } = await client.simulateContract({ account: agent.account, address: resolver, abi, functionName: 'multicall', args: [calls] })
  return client.waitForTransactionReceipt({ hash: await agent.writeContract(request) })
}
```
- Look the resolver up fresh before every write. Never cache it (ENS docs).
- Onboarding: normalize the label. If `credit.status` already has a value, refuse, because the borrower already exists. Then call `writeCredit(label, { limit, score, status: 'active' })` as AGENT, and have OWNER write `hedera.account` (the agent has no grant for it).
- 2b, optional borrower token for wallet/explorer visibility: first `ens subregistry deploy/set credit.x407.eth`, then `ens subname create alice.credit.x407.eth --owner 0xBorrower --resolver 0xCreditResolver --role-bitmap 0 --chain sepolia --json` (OWNER, holding `ROLE_REGISTRAR`). **Always pass `--resolver`.** Without it the CLI uses the borrower's own deployed resolver if one exists, and the borrower could then publish their own limit. Never grant `ROLE_SET_RESOLVER` (1<<24) or `ROLE_SET_SUBREGISTRY` (1<<20). The CLI's default bitmap includes both. (Whether the registry accepts `--role-bitmap 0` for a non-zero owner is unverified: verify.)

## 3. After repayment (AGENT)
Read the current limit and score at request time (see `ens-agent-discovery` `checkCredit`), compute the new values (PRD: limit +25%, capped at the principal cap), then `writeCredit(label, { limit, score })` as one multicall. The multicall reverts with the first failing call's error, so the write is all or nothing. Reads show the new values once the receipt is mined.

## 4. Default and prune
1. AGENT, immediately: `writeCredit(label, { status: 'defaulted', limit: '0' })`. Sellers see the signal.
2. Later, OWNER: `linkToRecord(dns, 0n)` on the credit resolver. This needs root `ROLE_LINK`. The name then serves the default record, so all credit keys read `""` and `checkCredit` returns `unknown`.
3. Token subnames: also `unregister(labelhash)` on credit.x407.eth's subregistry (`ROLE_UNREGISTER`). **Unregistering alone does not hide the records.** The name is still served by its nearest ancestor resolver (the credit resolver) through wildcard resolution, so always unlink too. (This follows from the docs' rule that the nearest ancestor resolver serves a subname.)
- Records are never deleted, and `TextUpdated` history stays on chain. A later AGENT write to a pruned name mints a fresh record, so re-onboarding is just step 2 again.
- Giving the AGENT `ROLE_LINK` lets it prune, but it can also relink any credit name to any record, for example copying one borrower's limit onto another. Prefer OWNER-signed pruning.
- Keeping root `ROLE_UNREGISTER`/`ROLE_SET_RESOLVER` on a registry blocks emancipation, and token transfers then revert `TransferUnsafeUntilRegistryIsEmancipated`. This is intended for x407; document it for borrowers.

## Who writes what
- On the shared credit resolver, a key-scoped grant to a borrower (for example `x407.offer`) lets that borrower overwrite **every** borrower's offer. So only x407 accounts write there. OWNER writes `agent-context`, `agent-endpoint[...]`, `agent-registration[...]`, and offer/want that borrowers submit, after checking the borrower's signature off-chain.
- If borrowers must write onchain themselves, give each borrower its own x407-owned resolver instance (salt version per borrower). Grant AGENT the 3 credit keys there, grant the borrower only listing/agent keys, and point the 2b token at that instance. Never give a borrower root `ROLE_SET_TEXT` on a resolver that serves credit keys, because root covers every key.

## Failure cases
| Symptom | Cause | Fix |
|---|---|---|
| `EACUnauthorizedAccountRoles` on `setText` | wrong signer, key string typo, or wrong resolver | `hasRoles(keccak256(key), 1n<<4n, agent)`; compare against `KEYS` |
| `EACCannotGrantRoles` | `grantRoles` on the resolver | use `grantSetterRoles` / `grantRootRoles` |
| grant reverts | caller lacks the admin role, or the role already has 15 holders | grant from OWNER; `roleCount` |
| write succeeds, read shows old value | wrote to a resolver the name no longer uses | look up the resolver fresh |
| `subname create`: "has no ENSv2 subregistry" / "already registered" | parent has no subregistry, or label taken | `ens subregistry deploy/set`; pick another label |
| `InvalidRecord` | `linkToRecord`/`linkToNode` to a record that does not exist | link only to existing record ids; `0` unlinks |
| unknown labels show values | default record (`0x00`) holds credit keys | write `""` to those keys on `0x00` |
| every borrower suddenly `unknown` | `credit.x407.eth` or `x407.eth` expired (expired entries return resolver `0x0`) | `ens whois credit.x407.eth --chain sepolia`; renew |

## Sources
- https://docs.ens.domains/ensv2/subnames
- https://docs.ens.domains/ensv2/permissioned-resolver
- https://docs.ens.domains/ensv2/permissioned-registry
- https://docs.ens.domains/ensv2/enhanced-access-control
- https://docs.ens.domains/ensv2/verifiable-factory
- https://docs.ens.domains/ensv2/tutorial-app-developers
- https://docs.ens.domains/ensv2/indexing
- https://docs.ens.domains/ensip/5
- https://docs.ens.domains/llms-full.txt
- https://github.com/ensdomains/ens-cli (src/commands/resolver.ts, subname.ts, subregistry.ts, set.ts, src/lib/v2.ts)
