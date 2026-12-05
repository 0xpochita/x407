---
name: ens-agent-records
description: Exact key/value formats, encoding and verification for ENS agent records - ENSIP-25 agent-registration, ENSIP-26 agent-context / agent-endpoint, ENSIP-28 accounts[...] owned-account proofs (EIP-712 consent), ENSIP-31 payment-preference - plus ERC-7930 encoding and the text-vs-ENSIP-24 data record split. Use whenever writing or reading an "ENS text record" or "data record" for an agent, or when ENSIP-24/25/26/28/31 or ERC-7930 comes up.
---

# ENS Agent Records (ENSIP-24, 25, 26, 28, 31)

All five ENSIPs are **status: draft**. Formats can still change; re-check the source pages before shipping.

## Text record vs data record

| ENSIP | Key | Storage | Value |
|---|---|---|---|
| 25 | `agent-registration[<registry>][<agentId>]` | text (`text(bytes32,string)`) | non-empty string, SHOULD be `"1"` |
| 26 | `agent-context` | text (MUST, ENSIP-5) | any format (plain text, Markdown, YAML, JSON) |
| 26 | `agent-endpoint[<protocol>]` | text | URL (`https://`, `http://`, `ipfs://{cid}`) |
| 28 | `accounts[<chain-id>]`, `accounts-chains`, `accounts[<chain-id>][<account>]` | data (ENSIP-24) | ABI-encoded bytes |
| 31 | `payment-preference` | data (ENSIP-24) | concatenated ERC-7930 entries |

ENSIP-24 data records: getter `data(bytes32 node, string key) returns (bytes)`, interface ID `0xecbfada3`, event `DataChanged(bytes32 indexed node, string indexed indexedKey, string key, bytes indexed indexedData)`. On the ENSv2 Permissioned Resolver the setter is `setData(bytes name, string key, bytes value)` and the text setter is `setText(bytes name, string key, string value)`. Both take a **DNS-encoded name**, not a namehash (see the `ensv2` skill).

## ERC-7930 interoperable address (EVM)

Layout used in the ENSIP examples: `0x0001` version, `0x0000` chain type (EIP-155), 1-byte chain-ref length, chain id as minimal big-endian bytes, 1-byte address length, address bytes (lowercase hex).

```ts
import { concat, size, toHex, type Hex } from 'viem'
export function erc7930(chainId: number, address?: Hex): Hex {
  const h = chainId.toString(16)
  const ref = `0x${h.length % 2 ? '0' + h : h}` as Hex
  const addr = (address?.toLowerCase() ?? '0x') as Hex      // omit address = chain identifier (native asset)
  return concat(['0x0001', '0x0000', toHex(size(ref), { size: 1 }), ref, toHex(size(addr), { size: 1 }), addr])
}
// erc7930(1, '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') === '0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432'
// erc7930(8453, USDC_BASE) === '0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913'
// erc7930(1) === '0x00010000010100'   (native ETH on Ethereum)
// Sepolia (11155111 = 0xaa36a7): 0x0001 0000 03 aa36a7 14 <addr>   (derived from the same layout; verify against ERC-7930)
```
These three asserts were checked against the ENSIP-25 and ENSIP-31 examples.

## ENSIP-25: agent-registration (text)

- Key: `agent-registration[<registry>][<agentId>]`. `<registry>` is the ERC-7930 address of the registry contract (`0x`-prefixed hex, 20-byte address length for EVM). `<agentId>` is the registry's id string and MUST NOT contain `[` or `]`.
- Value: any non-empty string; set `"1"`. Verifiers MUST NOT depend on the value beyond non-empty.
- Verify (registry to ENS): read name + agentId + registry from the registry entry, build the key, resolve the text record on the claimed name; empty or missing means FAIL.
- Spec example (ERC-8004 on mainnet `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, agent 167):
  `agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]`
- An ERC-8004 registry address on Sepolia is not given in the ENS docs. (verify)
- Stale risk: records survive name transfer, so verifiers SHOULD consider ownership changes.

## ENSIP-26: agent-context / agent-endpoint (text)

- `agent-context`: the entry point describing the agent, how to interact with it, and whether it has ENSIP-25 registrations or `agent-endpoint` records. If it is absent, the name has no agent context.
- `agent-endpoint[<protocol>]`, protocols aligned with ERC-8004 services: `mcp`, `a2a`, `web` (more MAY be used). Value MUST be a valid URL.
- Resolution order: read `agent-context`, then optionally `agent-endpoint[mcp|a2a|web]`.

## ENSIP-28: owned accounts (data records + EIP-712 consent)

- `accounts[<chain-id>]` (chain id base-10, no leading zeros) = `abi.encode(address a1, address a2, ...)`: consecutive 32-byte words. Count = length / 32.
- Optional `accounts-chains` = `abi.encode(uint256 c1, uint256 c2, ...)`.
- Proof per account: `accounts[<chain-id>][<account>]` with `<account>` = `0x` + lowercase hex, value = `abi.encode(uint256 expiresAt, bytes signature)`. `expiresAt` must be non-zero and at most 2 years ahead; signature must be non-empty.
- EIP-712: domain `{ name: "ENS Name Owned Accounts", version: "1", chainId: <chain the name's records are on> }` (no `verifyingContract`). Struct `Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)`.
  - Consent typehash `0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d`
  - Domain separator, Sepolia: `0x0e8de794261382cbb6e04b05bebc36d7e32e3461ee7f992d81fb7236a1419cd6`; mainnet: `0xefbd5fd6831eeaf1b039217878898cb25c5afb12a1789321e1e4b870d56bdab0` (both checked with viem `hashDomain`).
- Verify each account on its own: if it has code, call ERC-1271 `isValidSignature` and require magic `0x1626ba7e`; otherwise `ecrecover` must equal `account` and be non-zero. A revert fails that account only.
- An owned account is NOT a payment address. Do not display the name in place of it or send funds to it.

```ts
import { encodeAbiParameters, namehash } from 'viem'
const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 30 * 86400)   // keep the window short
const signature = await account.signTypedData({              // account = privateKeyToAccount(process.env.X407_AGENT_PK as `0x${string}`)
  domain: { name: 'ENS Name Owned Accounts', version: '1', chainId: 11155111 },
  types: { Consent: [
    { name: 'node', type: 'bytes32' }, { name: 'accountChainId', type: 'uint256' },
    { name: 'account', type: 'address' }, { name: 'expiresAt', type: 'uint256' } ] },
  primaryType: 'Consent',
  message: { node: namehash(name), accountChainId: 11155111n, account: account.address, expiresAt },
})
const proof = encodeAbiParameters([{ type: 'uint256' }, { type: 'bytes' }], [expiresAt, signature])
// setData(dnsName, `accounts[11155111][${account.address.toLowerCase()}]`, proof)
```

## ENSIP-31: payment-preference (data)

- Value: `E1 || E2 || ... || En`, ERC-7930 v1 entries concatenated with no delimiters. A token = interoperable address; a native asset = chain identifier (zero-length address). Wrapped native assets use the token address.
- Order expresses chain preference **within the same asset** only. A missing asset does NOT mean "not accepted".
- Parse to the end; if any entry is malformed, ignore the WHOLE record. Use nothing until fully validated.
- Spec example, USDC/Ethereum, USDC/Base, ETH/Ethereum (62 bytes):
  `0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100`
- Entry length = 6 + chainRefLen + addrLen. Read `chainRefLen` at offset 4 and `addrLen` at offset 5 + chainRefLen.

## x407 notes

- x407's own credit keys (limit, score, status) are not standardized. ENSIP-5 service keys must use reverse-dot notation of a namespace you own and contain at least one dot, e.g. an `eth.x407.` prefix. The exact key names are a project decision.
- Delegating write access to exact keys (text or data) works per key via `grantSetterRoles`. See the `ensv2` skill.

## Sources
- https://docs.ens.domains/ensip/24
- https://docs.ens.domains/ensip/25
- https://docs.ens.domains/ensip/26
- https://docs.ens.domains/ensip/28
- https://docs.ens.domains/ensip/31
- https://docs.ens.domains/ensip/5
- https://docs.ens.domains/ensv2/permissioned-resolver
- https://docs.ens.domains/llms-full.txt
