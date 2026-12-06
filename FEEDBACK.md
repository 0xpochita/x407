# Builder Feedback — x407 × Hedera & ENS

This is an honest write-up of what it felt like to build **x407** on **Hedera** (EVM testnet chain 296, HTS, HCS, mirror node, Hashio JSON-RPC, Sourcify) and **ENS** (Sepolia, ENSv2 registries, `PermissionedResolver`, Enhanced Access Control, and Universal Resolver) during ETHGlobal Agentic Markets. Everything below comes directly from what our team shipped, debugged, and measured in this repository.

---

## Part 1 — Hedera (EVM Testnet 296, HTS, HCS, Mirror Node, JSON-RPC, Sourcify)

### TL;DR

| Topic | Verdict |
|---|---|
| Hedera EVM (chain 296) + Foundry | Solid once `evm_version = "cancun"` is set; all seven circle, escrow, bundle, deal, and governance contracts deployed and ran cleanly. |
| Mirror node REST API | The workhorse of our backend. No block-range cap on `/results/logs` was a huge win; eventual-consistency lag (`404`/`409`) required retry loops. |
| HCS (`0.0.11747733`) | Fast, cheap, ordered audit log and barter board (95+ messages), though the 1,024-byte single-message limit forced gzip + chunking for proofs. |
| HTS + `AssetEscrow` (`0x167`) | ERC-20 facade + `max_automatic_token_associations = -1` worked smoothly for live token escrow; explicit `associate` also works, while `TokenCreate` is pricey (~20.56 HBAR). |
| Sourcify verification (chain 296) | Smooth — all five core contracts verified with `exact_match` (`creationMatch` + `runtimeMatch`). |
| Gas, units & address formats | Biggest friction: `10^8` tinybar vs `10^18` weibar, `0.0.x` vs `0x` EVM addresses, `@` vs `-` tx IDs, and budgeting HBAR for EVM calls from gas estimates. |

---

### What Worked Well

#### 1. Mirror node `/results/logs` has no tight block-range cap
Scanning EVM events across thousands of blocks on Ethereum testnets requires chunking `eth_getLogs` into fixed block windows. On Hedera, both our cycle-clearing solver (`packages/solver/src/chain.ts:50`) and web API (`apps/web/src/lib/circle/read.ts:24`) read every contract event from `/api/v1/contracts/{address}/results/logs?order=asc&limit=100` using cursor pagination (`links.next`) with zero block-range errors.

#### 2. Sourcify verification on chain 296 worked out of the box
All five core contracts (`MockUSD`, `X407Circle`, `X407Bundles`, `AssetEscrow`, `AccessGrantRegistry`) verified cleanly as `exact_match` against `https://sourcify.dev/server/v2/contract/296/<address>`, which our `pnpm check:claims --online` gate now checks automatically (`scripts/check-claims.mjs:10,169-175`; commit `041df37`).

#### 3. HCS gave us one deterministic log for audit trails and off-chain negotiation
With a single submit-keyed topic (`0.0.11747733`, `apps/web/src/lib/data/hcs.ts`), HCS carried credit registrations, loans, repayments, LLM credit-officer decisions, circle epoch events, signed marketplace listings/accepts/handovers, and sandbox appraisal records in strict consensus order (`readThrough` in `apps/web/src/lib/data/engine.ts:418`).

#### 4. HTS tokens work through an ERC-20 facade without rewriting escrow logic
Our `AssetEscrow` contract (`packages/contracts/src/AssetEscrow.sol:20-22,47-51`) supports both explicit HTS association (`0x167.associateToken`, tested on third-party token `0.0.11756874` in tx `0x890f2b9b…4eca`) and automatic association (`max_automatic_token_associations = -1`). In epoch 177 (`apps/web/scripts/hts-deal-demo.ts:64-80`), 300 units of HTS token `0.0.11759037` locked and released via its ERC-20 facade `0x…b36dbd` with zero explicit `associate` call.

#### 5. Idempotent SDK `TransactionId` makes x402 payment retries safe
Generating `TransactionId.generate(operatorId)` before execution (`apps/web/scripts/hedera/exact-fallback-create.mjs:17`) and pre-signing `TransferTransaction` payloads for Blocky402 (`apps/web/scripts/hedera/exact-fallback-proof.mjs:45-62`) ensured a deterministic `txId` (`0.0.7162784@1796486441.769224933`, `0.0.7162784@1796547423.872385601`). When verification hit a `409` mirror lag, the client safely retried verification without risking a second payment (`packages/sdk/src/index.ts:108-115`).

---

### What Didn't Work / What Hurt

#### 1. `10^8` tinybar vs `10^18` weibar across Hedera SDK, x402, and EVM RPC
Native transfers, mirror node balances (`charged_tx_fee`, `balance.balance`), and x402 `exact` (`0.0.0`) operate in `10^8` tinybar (`apps/web/src/lib/data/hedera.ts:79,92`), while Hashio JSON-RPC (`eth_getBalance`, `eth_gasPrice`, `gasUsed * effectiveGasPrice`) and `viem` (`decimals: 18`) operate in `10^18` weibar (`packages/solver/src/chain.ts:17,24,39`, `packages/demo/src/live-ring.ts:13`). Mixing the two in budget checks and gas caps is an easy place to make an off-by-10¹⁰ mistake.

#### 2. Steep EVM / account-create / HTS costs compared to native transfers
On testnet, a native `CRYPTOTRANSFER` via Blocky402 cost `411,183–452,031` tinybar (`~0.0041–0.0045 HBAR`), whereas EVM operations at Hashio's `1,840–2,010` gwei gas price were orders of magnitude heavier:
- Auto-creating an account by sending HBAR to an EVM alias cost `~1.13 HBAR` per account (and explicit `AccountCreateTransaction` `0.0.11747707@1796547379.945265663` charged `102,796,051` tinybar / `~1.028 HBAR`).
- Creating HTS token `0.0.11759037` cost `2,055,921,051` tinybar (`~20.56 HBAR`).
- `registerVoucher` cost `~0.24 HBAR` each (`0.954 HBAR` for 4 in epoch 178, `docs/GAS-AND-SCALE.md:66`) and cash `settle` cost `0.18–0.22 HBAR` (`95,558–127,058` gas, `docs/GAS-AND-SCALE.md:75`).
- In epoch 185, Hashio's gas estimate for a 5-member `clearCycle` was `0.5094 HBAR` (the repeat in epoch 187, `0xc535268b…04b3`, ran with gas limit `276,972` and `gas_used` `257,360`; `packages/demo/src/ring-multi.ts:94`), which exceeded our `0.5 HBAR` keeper cap and skipped clearing until we raised the cap to `1.5 HBAR`.

#### 3. 1,024-byte HCS single-message cap forces manual chunking
Single HCS messages are capped at `1024` bytes (`apps/web/src/lib/data/hcs.ts:6`). That fits compact JSON ledger entries, but full LLM appraisal proofs (input, rubric, raw request, raw response, output) overflowed it. Our first live LLM appraisal (`seq 72`) kept proofs in server memory only until we added `gzipSync` + 720-character base64 chunks (`type: "appraisal-proof"`, `publishProofChunks` / `reconstructProofFromHcs` in `apps/web/src/lib/sandbox/appraiser.ts:72-116`, PR #85 `7d94820`).

#### 4. Mirror node eventual-consistency lag (`404` / `409`)
Immediately after a consensus receipt (`SUCCESS`), mirror node queries can still return `404` or omit the new message/transfer for a few seconds. This triggered `409` on `payBill` verification and `404`/`409` during our epoch 133 barter flow (`agree` and `confirm`), requiring retry loops with exponential backoff (`apps/web/src/lib/data/hedera.ts:19-29`, `packages/sdk/src/index.ts:108-115`).

#### 5. Dual IDs (`0.0.x` vs `0x...`) and dual transaction ID formats (`@` vs `-`)
Contracts only see `0x` EVM addresses; HCS, Hedera SDK, and ENS `hedera.account` store `0.0.x`; and mirror node REST requires `0.0.x-seconds-nanos` while SDK receipts and HashScan conventions use `0.0.x@seconds.nanos` (`toMirrorTxId` in `apps/web/src/lib/data/hedera.ts:12-16`). Mapping circle members to Hedera IDs requires an extra `/api/v1/accounts/${m.address}?transactions=false` lookup per member (`apps/web/src/lib/circle/read.ts:157`).

#### 6. Deprecated `AccountBalanceQuery` and `@hashgraph/sdk` vs `@hiero-ledger/sdk` split
Consensus node v0.77 removed `AccountBalanceQuery`, and `@hashgraph/sdk` stopped at `2.81.0` on npm while `@hiero-ledger/sdk` carries newer releases (`apps/web/src/lib/data/hedera.ts:2`, `apps/web/package.json`), forcing mirror-node balance lookups everywhere (`apps/web/src/lib/data/hedera.ts:76-80`). On top of that, mirror node topic queries reject `sequencenumber=gt:0`, forcing `gte:(n+1)` (`apps/web/src/lib/data/hcs.ts:54-57`).

---

### Bugs / Surprises

| # | Symptom | Root cause | Fix time |
|---|---|---|---|
| 1 | `payBill` returned HTTP `409` right after a confirmed HBAR payment (`0.0.11747707@1796487654.406768347`) | Mirror node had not yet indexed the `CRYPTOTRANSFER`; SDK needed to retry verification without re-sending HBAR (`packages/sdk/src/index.ts:108-115`) | ~11 min (`3d696c1` / PR #37) |
| 2 | Epoch 133 `agree` returned `404` and `confirm` returned `409` right after HCS publish | Mirror node topic lag between `TopicMessageSubmitTransaction` receipt and `/topics/.../messages` indexing | — |
| 3 | Epoch 185 5-member ring skipped `clearCycle` under a `0.5 HBAR` keeper budget | Hashio `estimateContractGas * gasPrice` was `0.5094 HBAR`, just over the cap (epoch 187 repeat: gas limit `276,972`, `gas_used` `257,360`, `0xc535268b…04b3`) | ~9 min (epoch 185 → 187, `1.5 HBAR` cap) |
| 4 | `AssetEscrow.lockAsset` needed `associate(token)` on `0.0.11756874` but succeeded without it on `0.0.11759037` | Contracts without `max_automatic_token_associations = -1` (or tokens beyond auto slots) revert `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT` unless `0x167.associateToken` is called first (`AssetEscrow.sol:47-51`) | — |
| 5 | `AccountBalanceQuery` failed and `sequencenumber=gt:0` was rejected | Consensus node v0.77 removed `AccountBalanceQuery` (forcing mirror-node reads in `hedera.ts:76-80`); mirror node topic filters only accept `gte:` (`apps/web/src/lib/data/hcs.ts:54`) | — |
| 6 | Team registration `ext-test` (`0.0.9999001`, HCS `seq 24`) showed as `external-revenue` on `/ledger` | `/api/ledger/export` read raw HCS payloads without applying `markInternal()` for `X407_INTERNAL_ACCOUNTS` (`4667446` / PR #35) | ~2 min |

---

### Docs Gaps (Top 5)

1. **One canonical units table (`tinybar` vs `weibar` vs HTS token decimals)** across `@hiero-ledger/sdk`, Hashio EVM JSON-RPC, and mirror node REST.
2. **`@hiero-ledger/sdk` + `@x402/hedera` end-to-end cookbook** — clearly marking that `@hashgraph/sdk` is frozen at `2.81.0` and `AccountBalanceQuery` is gone.
3. **Mirror node consistency & query rules** — expected indexing delay after consensus receipt, `404`/`409` retry guidance, and `gte:` vs `gt:` filter quirks.
4. **HTS `0x167` precompile & ERC-20 facade guide** — when `associateToken` is required vs when `max_automatic_token_associations = -1` covers it, plus testnet `TokenCreate` HBAR costs.
5. **Hashio EVM gas estimation behavior** — how estimates relate to the gas limit and `gasUsed` that are charged, and current testnet `eth_gasPrice` / EVM vs native cost expectations.

---

### Things We Wish Existed

1. **Built-in HCS chunking + reassembly helper** in `@hiero-ledger/sdk` with a standard envelope for payloads > 1,024 bytes.
2. **A `waitForMirrorTx(txId)` helper** in the official SDK that polls mirror node with backoff after `getReceipt()`.
3. **One unified `/accounts/{idOrEvm}` batch resolver** to map sets of `0x` EVM addresses to `0.0.x` IDs in a single call instead of N requests.
4. **Consistent `0.0.x@s.n` acceptance on mirror node REST** (removing the `@` vs `-` translation step).
5. **Lower testnet EVM gas price or a dedicated builder faucet** sized for multi-contract deployments + HTS `TokenCreate` (~20.56 HBAR per token).

---

## Part 2 — ENS (Sepolia, ENSv2, Subnames, Records, EAC)

### TL;DR

| Topic | Verdict |
|---|---|
| Universal Resolver (`0xeEeE…EeEe`) + `viem` | Clean batched `multicall` reads (`readTexts`), though live Sepolia + Mirror Node page loads took **2.19–3.77 s**. |
| ENSv2 `PermissionedResolver` + EAC (`grantSetterRoles`) | Standout primitive. Scoped our agent key strictly to `credit.limit`, `credit.score`, and `credit.status` (`EACUnauthorizedAccountRoles` verified on unauthorized keys). |
| Subname discovery (`listCreditSubnames`) | Biggest pain point. No native enumeration; scanning `Linked` logs fails with `"ENS subname list unavailable"` (`apps/web/src/lib/data/index.ts:120`) if `X407_CREDIT_FROM_BLOCK` is missing or RPC log chunks fail. |
| `sepolia.app.ens.domains` visibility | Wildcard-only subnames show `"doesn't exist"` in the ENS App unless an explicit token is minted in `UserRegistry`. |
| ENSIP-24 / 25 / 26 / 28 / 31 composition | Worked well once `dnsEncodeName` (`packetToBytes`) and ERC-7930 byte packing were in place. |

---

### What Worked Well

#### 1. Key-scoped EAC via `grantSetterRoles` gave us true least-privilege automation
On `CreditResolver` (`0x913b…648b`), `grantSetterRoles(encodeFunctionData(setText('0x', key, '')), agent)` granted `ROLE_SET_TEXT` exclusively on `credit.limit`, `credit.score`, and `credit.status` (Sepolia blocks `12276743–12276745`). Our live check in `scripts/ens/demo-eac.ts:35-57` confirmed `hasRoles` is `false` on `hedera.account` and `agent-context`, and `simulateContract` reverted with `EACUnauthorizedAccountRoles`.

#### 2. `PermissionedResolver.multicall` + parallel pre-checks cut onboarding time by ~3.5×
Our initial `/join` flow (`ext-test.credit.x407.eth`) took `±56 s` with sequential Sepolia transactions (`vault/00 Log/Progress/Progress worker3.md:212`). Merging all initial `setText` calls in `createSubname()` into one `multicall` (`apps/web/src/lib/data/ens.ts:813-873`), running resolver/record reads in parallel, and setting `pollingInterval: 1_000` dropped a single `createSubname` to `5.172 s` (`0x1bb4c41f…`) and live `POST /api/credit/register` to `12.12–16.87 s` (`perf-a`/`perf-b`).

#### 3. ENSIP-25, 26, 28, and 31 compose cleanly on one resolver
Using `UniversalResolver.resolve(dnsName, multicall(...))` (`apps/web/src/lib/data/ens.ts:293-372`), `agent.credit.x407.eth` serves `agent-context` and `agent-endpoint[web|mcp]` (ENSIP-26), `payment-preference` ERC-7930 bytes (ENSIP-31), ERC-8004 link `agent-registration[...][353] = "1"` (ENSIP-25), and EIP-712 `accounts[296]` ownership consent verified via `ecrecover` (ENSIP-28; `apps/web/src/lib/data/ens.ts:537-720`).

#### 4. `linkToRecord(dnsName, 0n)` provides clean one-tx borrower pruning
Re-linking a defaulted borrower subname back to default record bundle `0` (`apps/web/src/lib/data/ens.ts:949-969`) clears its credit records from resolution in a single Sepolia transaction (`0xf3b59817…bc66`).

---

### What Didn't Work / What Hurt

#### 1. No subname enumeration → fragile `Linked` event scans (`"ENS subname list unavailable"`)
Because ENSv2 wildcard/resolver subnames cannot be enumerated on-chain, `listCreditSubnames()` (`apps/web/src/lib/data/ens.ts:478-518`) scans `Linked` events on `creditResolver` in `45,000`-block chunks starting from `X407_CREDIT_FROM_BLOCK`. Whenever `X407_CREDIT_FROM_BLOCK` is unset (forcing a scan from block `0`) or Sepolia RPC rejects/throttles `eth_getLogs`, `attempt("ENS subname list", ...)` at `apps/web/src/lib/data/index.ts:120` catches the failure and displays `"Some live data could not be read: ENS subname list unavailable"` across console pages including `/market` (`apps/web/src/app/(console)/layout.tsx:21`).

#### 2. Slow live Sepolia reads (`2.19–3.77 s` per page)
Every live console render executes request-time (`ensureRequestTime()`) Sepolia reads across `getAgentIdentity()`, `listCreditSubnames()`, and `Promise.all` over every borrower's `getCredit()` (`apps/web/src/lib/data/index.ts:115-135`). Live QA measured `2.19–3.77 s` total page loads (typically ~2.5–3.2 s on Sepolia reads + Mirror Node; `vault/03 Desain/x407 - QA Visual Live.md:20`).

#### 3. Wildcard subnames show `"doesn't exist"` in `sepolia.app.ens.domains`
Resolver-only wildcard subnames (`<label>.credit.x407.eth`) resolved cleanly via `UniversalResolver`, yet `sepolia.app.ens.domains` displayed `"doesn't exist"`. To make `nimbus.credit.x407.eth` and `forge.credit.x407.eth` visible in the ENS App, we also had to register ERC-1155 tokens in the `credit.x407.eth` `UserRegistry` (`vault/00 Log/Progress/Progress worker3.md:260`).

#### 4. Key-scoped grants span the entire resolver instance + `grantRoles` is disabled
`grantRoles` reverts `EACCannotGrantRoles` on `PermissionedResolver`, so callers must encode dummy setter calldata for `grantSetterRoles` (`apps/web/src/lib/data/ens.ts:78`). Worse, a key-scoped grant applies to **every** name served by that resolver, forcing us to deploy two separate resolvers (`OwnerResolver` `0x93Cf…0829` for `x407.eth`/`agent.credit.x407.eth` and `CreditResolver` `0x913b…648b` for `credit.x407.eth`; `scripts/ens/setup-sepolia.ts:94-138,243-260`).

#### 5. Pruning requires staying non-emancipated and separating `"missing_records"` from RPC failure
Keeping `ROLE_LINK` / `ROLE_UNREGISTER` to prune defaulters means the parent registry stays non-emancipated (`isEmancipated() == false`). And because `linkToRecord(..., 0n)` (`apps/web/src/lib/data/ens.ts:949-969`) never emits a "deleted" state in HCS, `liveSnapshot()` had to explicitly check whether ENS returned missing records vs an RPC error (`apps/web/src/lib/data/index.ts:126-132`) so pruned names wouldn't display as `defaulted`.

---

### Bugs / Surprises

| # | Symptom | Root cause | Fix time |
|---|---|---|---|
| 1 | `"Some live data could not be read: ENS subname list unavailable"` banner on `/market` and console pages | `listCreditSubnames()` (`ens.ts:478-518`) paginates `Linked` logs in `45,000`-block chunks; missing `X407_CREDIT_FROM_BLOCK` (`12276727`) or Sepolia `eth_getLogs` limits cause `index.ts:120` to fail | — |
| 2 | `/join` took `±56 s` (nearly hitting Vercel's 60 s `maxDuration`) | Sequential `setText` transactions + duplicate reads + default 4 s `viem` polling; fixed via `multicall`, parallel reads, and `pollingInterval: 1_000` (`ens.ts:116,872`) | ~17 min (`perf/register`, PR #36 + #38) |
| 3 | Failed ENS or HCS write left half-registered state that blocked retries with `409` | `register()` originally ran `createSubname` and HCS `publish` in parallel (`register-order`) and rejected existing subnames (`register-idempotent`) (`engine.ts:350-363`) | ~3 min (`4d9b7f9`) + ~5 min (`6bc9f7e`) |
| 4 | Pruned test subnames (`perf-a`, `perf-b`) kept showing as `defaulted` in console lists | `liveSnapshot()` treated any HCS `register` borrower whose `getCredit()` returned `null` as `defaulted` (`index.ts:130-132`) | ~10 min (`cf86071` / PR #42) |
| 5 | Wildcard subname resolved via `UniversalResolver` but showed `"doesn't exist"` on `sepolia.app.ens.domains` | ENS App checks `UserRegistry` token existence rather than ENSIP-10 wildcard resolution alone | — |
| 6 | `grantRoles` reverted `EACCannotGrantRoles`; `setText` rejected `bytes32` namehash | `PermissionedResolver` disables `grantRoles` in favor of `grantSetterRoles(bytes setter, address)` and expects DNS-encoded `bytes` names (`apps/web/src/lib/data/ens.ts:74-78,240-242`) | — |

---

### Docs Gaps (Top 5)

1. **End-to-end ENSv2 subname cookbook (wildcard vs `UserRegistry` token)**: Clear comparison showing that wildcard-only subnames do not appear in `sepolia.app.ens.domains` without a registry token.
2. **`PermissionedResolver` + `grantSetterRoles` + `multicall` TypeScript guide**: Complete `viem` snippet covering `dnsEncodeName`, `grantSetterRoles`, `multicall` batch writes, and why separate resolvers isolate key-scoped roles.
3. **Subname enumeration / `Linked` event indexing guidance**: Recommended ways to index subnames cleanly (and avoid full-chain `eth_getLogs` scans from block `0`).
4. **ENSIP-24 / 25 / 28 / 31 byte-encoding reference**: Concrete test vectors for ERC-7930 interop addresses and `data(bytes32,string)` Universal Resolver reads.
5. **Pruning (`linkToRecord(name, 0n)` vs `unregister`) and emancipation trade-offs**: Practical guidance for services that must revoke/prune subnames without locking themselves out.

---

### Things We Wish Existed

1. **Official subname listing endpoint or Sepolia subgraph** so apps don't have to scan `Linked` logs in 45k-block RPC chunks (`listCreditSubnames()`).
2. **First-class `viem` ENSv2 helper methods** (`setTexts` multicall, `readDataRecord`, `dnsEncodeName`, `grantSetterRoles`) instead of manual ABI encoding against `UniversalResolver` and `PermissionedResolver`.
3. **ENS App display support for wildcard-resolved subnames** (or a single documented pattern linking resolver records and `UserRegistry` tokens).
4. **Single-call batch read across multiple subnames** in `UniversalResolver` to avoid N parallel `resolve()` calls on dashboard loads.
5. **Explicit per-node + per-key EAC option** (or clearer tooling warnings) so teams don't accidentally expose parent or sibling names on a shared resolver.

---

— Team x407
