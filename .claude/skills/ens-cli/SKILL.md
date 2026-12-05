---
name: ens-cli
description: How to install and use the experimental agent-native ENS CLI (ensdomains/ens-cli, binary `ens`) to check, register and inspect names, deploy an ENSv2 resolver/subregistry, create subnames and set/read text records on Sepolia, and how to sign the unsigned calldata it emits. Use when a task says "ens cli", "ens subname create", "ens set text", "register a Sepolia name", or needs quick ENS reads from a shell.
---

# ENS CLI (`ens`)

**Experimental preview**: not production-ready, not on npm, breaking changes expected. Use it only on Sepolia or for low-value names. The repo has **no license file**, so do not vendor its code.

## Install
```sh
npm install -g "https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main"
npm install -g --prefer-online "https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main"   # update
npx "https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main" <cmd>                       # no install
```
Pin a build by replacing `main` with a commit hash.

## Global options
- `--chain mainnet|sepolia` (default `mainnet`, so **always pass `--chain sepolia`** for x407)
- `--rpc <url>`, or the `ETH_RPC_URL` env var. A custom RPC disables public fallbacks, and the CLI errors if the RPC's chain id does not match `--chain`.
- `--json` or `--format yaml` for machine-readable output.
- Agent hooks: `ens --llms` (command manifest), `ens --mcp` (MCP stdio), `ens mcp add`, `ens skills add`.

## Reads (execute directly)
```sh
ens get text alice.credit.x407.eth --key <key> --chain sepolia --json
ens get address x407.eth --chain sepolia
ens get name 0xAddr --chain sepolia
ens whois credit.x407.eth --chain sepolia          # owner, resolver, expiry (follows ENSv2 hierarchy)
ens available x407.eth --chain sepolia
ens price x407.eth --chain sepolia                 # --duration <seconds>, --renew
```

## Writes (emit unsigned `{to, data, value}` JSON; you sign and broadcast)
Sepolia ENSv2 flow for `x407.eth`, then `credit.x407.eth`, then borrower subnames:
```sh
# 1. Per-account Permissioned Resolver (predicts CREATE2 address; alreadyDeployed=true if it exists)
ens resolver deploy 0xOwner --chain sepolia --json
#    optional: init records in the same tx (only on a fresh deploy)
ens resolver deploy 0xOwner --name x407.eth \
  --records '[{"type":"text","key":"url","value":"https://example.com"}]' --chain sepolia --json

# 2. Register (commit, wait 60s+ after it is mined, then reveal). Pass the SAME options to both.
ens register commit x407.eth --owner 0xOwner --resolver 0xResolver --chain sepolia --json   # SAVE `secret`
ens register reveal x407.eth --owner 0xOwner --resolver 0xResolver --secret 0x... --chain sepolia --json
#    Fee is ERC-20 (shown by `ens price`); a nonzero --value is rejected on ENSv2.
#    Without --resolver and no deployed resolver, it registers with the zero resolver. Avoid that.

# 3. Subregistry, then subnames (a parent needs a subregistry before `subname create`)
ens subregistry deploy x407.eth --deployer 0xOwner --chain sepolia --json
ens subregistry set x407.eth --registry 0xSubregistry --chain sepolia
ens subname create credit.x407.eth --owner 0xOwner --resolver 0xCreditResolver --chain sepolia
#    subname options: --resolver, --subregistry, --duration (default 1y), --role-bitmap (decimal or 0x)

# 4. Records (target = current resolver from the Universal Resolver; override with --resolver)
ens set text alice.credit.x407.eth --key <key> --value <v> --chain sepolia
ens set batch credit.x407.eth --data '[{"type":"text","key":"agent-context","value":"..."},
  {"type":"text","key":"agent-endpoint[mcp]","value":"https://..."}]' --chain sepolia
ens set address x407.eth --address 0x... --chain sepolia        # --coin-type N
ens resolver set x407.eth --resolver 0x... --chain sepolia
ens set name x407.eth --chain sepolia                           # sender's reverse record
```
Other commands: `ens renew`, `ens migrate` (one-way v1 to v2), `ens set contenthash`, `ens feedback`.

## Not covered by the CLI (use viem; see the `ensv2` skill)
- ENSIP-24 **data records** (`setData`): `set batch` accepts only `address`, `text` and `contenthash`. So ENSIP-28 `accounts[...]` and ENSIP-31 `payment-preference` need viem.
- EAC: `grantSetterRoles`, `grantRootRoles`, `revokeRoles`.
- Pruning: `unregister`, `linkToRecord(name, 0)`.

## Signing CLI output with viem
```ts
import { createWalletClient, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
const account = privateKeyToAccount(process.env.X407_OWNER_PK as `0x${string}`)   // env only, never hardcode
const wallet = createWalletClient({ account, chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) })
const tx = JSON.parse(cliJsonOutput) as { to: `0x${string}`; data: `0x${string}`; value?: string }
const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n })
```
The exact JSON type of `value` (string vs number) is unverified. Inspect the output first. (verify)
For `resolver deploy` and `subregistry deploy`, the tx MUST be sent from the deployer address, because CREATE2 mixes in the sender.

## Sources
- https://github.com/ensdomains/ens-cli (README.md, src/commands/subname.ts, src/commands/set.ts, src/lib/records.ts, src/lib/context.ts)
- https://docs.ens.domains/learn/deployments
