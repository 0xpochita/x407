# x407 Threat Model and Security Posture

All deployed contracts and endpoints run on **testnet only** (Hedera testnet chain 296 and Ethereum Sepolia) and have **not** undergone an external security audit. Every defense below was checked directly against the current repository code and test suites. Where no defense or test exists yet, it is marked **open** or **roadmap**.

## Summary

| Threat | Status | Pinned by |
|---|---|---|
| Credit above stake | Mitigated for initial stake & withdrawal; **open** by design via `settledHistory` growth | `packages/contracts/test/X407Circle.t.sol`, `packages/contracts/test/ClearingRules.t.sol` |
| Wash trading that raises the limit | Mitigated for clearing & HBAR heuristics; **open** against colluding Sybil accounts | `packages/contracts/test/X407Circle.t.sol`, `apps/web/src/lib/credit.test.ts`, `apps/web/src/lib/data/engine.test.ts` |
| Voucher replay / old nonce | Mitigated on-chain, in SDK, and on HCS `CLAIM` | `packages/contracts/test/X407Circle.t.sol`, `packages/contracts/test/X407Bundles.t.sol`, `packages/sdk/src/barter.test.ts`, `apps/agents/test/circle-verifier.test.ts`, `apps/web/src/lib/data/engine.test.ts` |
| Solver submitting a non-cycle | Mitigated on-chain in `clearCycle` / `ClearingRules` | `packages/contracts/test/ClearingRules.t.sol`, `packages/contracts/test/X407Circle.t.sol`, `packages/solver/src/solver.test.ts` |
| Escrow filled with wrong token | Mitigated for allowlisted contracts & exact ERC-20 pull; buyer still verifies asset identity | `packages/contracts/test/AssetEscrow.t.sol`, `packages/contracts/test/TokenEscrow.t.sol` |
| Bundle storage bloat | Bounded in code (`<= 8` parties/legs, `bytes32 => bool` only); `> 8` boundary test **open** | `packages/contracts/test/X407Bundles.t.sol`, `apps/web/src/lib/circle/bundle-plan.test.ts` |
| Broker path traversal | Mitigated in `resolveUrl` | `apps/web/src/lib/broker/broker.test.ts` |
| Broker secret echo | Literal match redacted; encoded leaks **open**; vault injection **roadmap** | `apps/web/src/lib/broker/broker.test.ts` |
| Broker HTTP redirect | Mitigated (`curl --max-redirs 0`, `--proto =https`, `fetch` `redirect: "error"`); 302 tested | `apps/web/src/lib/broker/proxy-program.ts`, `apps/web/src/lib/broker/broker.test.ts`, `apps/web/src/lib/data/barter-x402.ts` |
| Broker quota race | Mitigated in-process (`reservedQuota` slot reserved before sandbox, released on error/done); cross-instance HCS lag **open** | `apps/web/src/lib/broker/broker.ts`, `apps/web/src/lib/broker/broker.test.ts` |
| Facilitator double-serving a voucher | Mitigated in-process (`inFlight` / `inFlightVouchers` `409 voucher_in_flight` + on-chain `registerVoucher`); cross-instance & `/verify`-only **open** | `apps/agents/test/seller.test.ts`, `apps/agents/test/ring.test.ts`, `apps/web/src/lib/data/barter-x402.test.ts`, `apps/web/src/lib/broker/broker.test.ts` |
| Malicious server telling client what to sign | Mitigated in `payBill`, `runRing`, `signVoucher`, `signBundleTerms`, `X407SchemeClient`/`X407PaymentClient`; `requestCredit` cap & `ring.test.ts` spoof test **open** | `packages/sdk/src/index.test.ts`, `packages/sdk/src/barter.test.ts`, `packages/sdk/src/x402.test.ts`, `apps/agents/test/pricing.test.ts` |
| Relayer gas drain | Auth on gas/cron routes + `budgetWei` HBAR cap (`cron.ts` & solver); HTTP rate limits on `/register`, member HCS writes & broker reads **open** | `apps/web/src/lib/data/barter-x402.test.ts`, `apps/web/src/lib/data/engine.test.ts`, `apps/web/src/lib/circle/cron.test.ts` |
| Owner / governance rug of pool funds | Mitigated (`owner` cannot withdraw pool funds; bounded `setParams`; main circle `owner = 0x0`) | `packages/contracts/test/X407Circle.t.sol`, `packages/contracts/test/Governance.t.sol` |
| Unauthorized ENS record write | Mitigated via ENSv2 Enhanced Access Control (EAC) 3-key role grant | `scripts/ens/demo-eac.ts`, `apps/web/src/lib/data/ens.test.ts` |
| Off-chain delivery, encrypted codes & dispute resolution | Mitigated via `X407Deals` bond/arbiter, server `notReady` gate, `digital-delivery` Merkle/X25519 proofs & exclusive refute (code/file delivery mock-only, not on testnet; neutral arbiter **roadmap**) | `packages/contracts/test/X407Deals.t.sol`, `apps/web/src/lib/circle/digital-delivery.test.ts`, `apps/web/src/app/api/circle/marketplace.test.ts`, `apps/web/src/lib/circle/deals.test.ts`, `apps/web/src/lib/circle/bundle-plan.test.ts` |
| Ownership escrow & opt-in auto-settle | Mitigated for single-step `Ownable` (`OwnershipEscrow`) & free-stake `AutoSettle` (`X407CircleV2`, **not deployed**); 2-step/reverting `Ownable` **open** | `packages/contracts/test/OwnershipEscrow.t.sol`, `packages/contracts/test/AutoSettle.t.sol` |

---

## Detailed Threats

### 1. Credit above stake

- **Threat:** A member borrows more mUSD than its staked collateral, then defaults and leaves creditors unpaid.
- **Defense:**
  - In [X407Circle.sol](../packages/contracts/src/X407Circle.sol), initial credit is bounded by `stake * limitBps / 10_000` (`8000` bps = 80% on the main deployed circle `0xa9bd…0f87`, where `owner == address(0)`). `withdrawStake` checks `_limit(msg.sender, left) >= _exposure[msg.sender]` and reverts `StakeLocked()` if withdrawal would under-cover open debt.
  - Defaults fall through a deterministic waterfall: debtor's stake (`fromStake`) -> protocol `reserveFund` (`fromReserve`) -> recorded creditor haircut (`lossOf`).
  - **Open by design:** `_limit` adds `settledHistory * growthBps / 10_000` (capped by `cap`), and governed circles allow `limitBps` up to `20_000` (200%). Once a member builds `settledHistory` via cash `settle`, its credit limit can exceed its stake up to `cap` (`10 000 mUSD`).
- **Tests:** `test_joinSetsStakeAndLimit`, `test_withdrawKeepsExposureCovered`, `test_limitGrowsWithCashHistoryButNotWithClearing`, `test_capCeilsTheLimit`, `test_lossWaterfallStakeThenReserveThenHaircut` in [X407Circle.t.sol](../packages/contracts/test/X407Circle.t.sol); `testFuzz_creditLimit` in [ClearingRules.t.sol](../packages/contracts/test/ClearingRules.t.sol).

### 2. Wash trading that raises the limit

- **Threat:** colluding or Sybil accounts trade in circles or repay small invoices to inflate their credit limit artificially.
- **Defense:**
  - **Circle (`X407Circle`):** `clearCycle` never increments `_history`; only cash paid through `settle` increases `settledHistory`.
  - **HBAR credit layer (`engine.ts` / `credit.ts`):** `decide()` blocks same-borrower, same-team, and `x407`-owned providers. `linkedParties()` rejects providers sharing an endpoint hostname or having any prior HBAR transfer with the borrower. `reviewLimit()` enforces at most one limit raise per repayment (`lastRepay > lastRaise`), and `review()` caps raises at `1.5×` current limit, `20 HBAR` max, `10 HBAR` operator approval, and `1.1×` in conserve mode. `markInternal()` reclassifies team accounts as `internal-ledger`.
  - **Open:** In `X407Circle`, two colluding Sybil addresses can pay each other cash via `settle` (zero protocol fee on `settle`, only Hedera gas) to grow `settledHistory` without proof of independent ownership. In the HBAR credit layer, separate hosts and independent funding evade `linkedParties()`.
- **Tests:** `test_limitGrowsWithCashHistoryButNotWithClearing` in [X407Circle.t.sol](../packages/contracts/test/X407Circle.t.sol); [credit.test.ts](../apps/web/src/lib/credit.test.ts); [engine.test.ts](../apps/web/src/lib/data/engine.test.ts).

### 3. Voucher replay / old nonce

- **Threat:** An attacker or creditor re-submits an earlier voucher, replays a voucher across epochs/contracts/chains, or submits an out-of-order lower nonce.
- **Defense:**
  - `X407Circle.registerVoucher` enforces EIP-712 domain separation (`name = "X407"`, `version = "1"`, `chainId = 296`, `verifyingContract = address(circle)`), requires `v.epoch == currentEpoch()` and `phaseOf(v.epoch) == Phase.Open`, verifies `ECDSA.recover == v.debtor`, and rejects `v.cumulative <= e.cumulative || v.nonce <= e.nonce` (`StaleVoucher()`).
  - `X407Bundles.commitBundle` records `_committed[termsHash]` (`AlreadyCommitted()`) and delegates every leg to `registerVoucher`.
  - SDK `verifyVoucher` checks EIP-712 signature canonicality (`s <= halfOrder`, `v in {27, 28}`) and `checkCircleVoucher` checks monotonic `nonce` and `cumulative`.
  - HBAR credit `pay()` deduplicates `invoiceId` with in-memory `claimed` plus HCS `CLAIM` + `readThrough`.
- **Tests:** `test_voucherRejectsStale`, `test_voucherRejectsBadSignature`, `test_voucherRejectsTamperedAmount`, `test_voucherOnlyInOpenPhaseOfCurrentEpoch`, `test_eip712DomainIsX407Version1Chain296` in [X407Circle.t.sol](../packages/contracts/test/X407Circle.t.sol); `test_aBundleCommitsOnce`, `test_aStaleLegRevertsEveryLeg` in [X407Bundles.t.sol](../packages/contracts/test/X407Bundles.t.sol); [barter.test.ts](../packages/sdk/src/barter.test.ts); [circle-verifier.test.ts](../apps/agents/test/circle-verifier.test.ts); [engine.test.ts](../apps/web/src/lib/data/engine.test.ts).

### 4. Solver submitting a non-cycle

- **Threat:** An untrusted solver submits an open chain, self-loop, duplicate member, zero address, reversed edge, or inflated clearing amount to `clearCycle`.
- **Defense:**
  - `X407Circle.clearCycle` runs exclusively in `Phase.Clearing`, calls `ClearingRules.isWellFormed(c)` (requires `2..8` non-zero, pairwise distinct addresses), checks `isMember(c[i])`, computes `rem[i] = _remaining(epoch, c[i], c[(i + 1) % n])` (enforcing closed directed closure back to `c[0]`), and sets `amount = ClearingRules.clearableAmount(rem)` (the minimum remaining edge, reverting `EmptyEdge()` if `0`).
- **Tests:** `test_wellFormedSizes`, `test_duplicatesAndZeroAreRejected`, `test_clearableAmountIsTheMinimum`, `testFuzz_minimumIsNeverAboveAnyEdge` in [ClearingRules.t.sol](../packages/contracts/test/ClearingRules.t.sol); `test_clearRejectsMalformedCycles`, `test_clearRejectsAnOpenChain`, `test_clearRejectsWrongDirection`, `test_cycleCanOnlyBeClearedOnce` in [X407Circle.t.sol](../packages/contracts/test/X407Circle.t.sol); [solver.test.ts](../packages/solver/src/solver.test.ts).

### 5. Escrow filled with the wrong token

- **Threat:** A seller locks an arbitrary worthless token, a wrong asset standard, or a fee-on-transfer ERC-20 that delivers fewer tokens than claimed.
- **Defense:**
  - `AssetEscrow.lockAsset` checks `assetAllowed[asset]` (owner-managed allowlist, `AssetNotAllowed()`), enforces `kind == Kind.ERC721 => amount == 1` and `kind == Kind.ERC20 => tokenId == 0`, and for ERC-20 checks `balanceOf(address(this)) - before == amount` (`BadDeal()`), rejecting fee-on-transfer tokens. `SafeERC20` wraps `transferFrom`/`transfer`.
  - **Residual caller responsibility:** The allowlist checks contract address, not NFT `tokenId` desirability or off-chain valuation; the buyer must verify `Deal.asset`, `Deal.tokenId`, and `Deal.amount` before signing/paying.
- **Tests:** `test_onlyOwnerManagesTheAllowlist`, `test_lockRejectsBadDeals` in [AssetEscrow.t.sol](../packages/contracts/test/AssetEscrow.t.sol); `test_tokenIdMustBeZeroAndTheAmountPositive`, `test_onlyAllowlistedTokensAndNeedsAllowance`, `test_aTokenThatDeliversLessIsRefused`, `test_fuzz_lockedTokensAreReturnedInFull` in [TokenEscrow.t.sol](../packages/contracts/test/TokenEscrow.t.sol).

### 6. Bundle storage bloat

- **Threat:** Large multi-party bundles bloat contract storage, calldata/gas, API payloads, or HCS message sizes.
- **Defense:**
  - `X407Bundles` enforces `2 <= parties.length <= MAX_PARTIES (8)` and `1 <= legs.length <= MAX_LEGS (8)` (`BadBundle()`) and stores only `mapping(bytes32 => bool) private _committed` instead of persisting `Bundle` arrays on-chain.
  - Off-chain `planLegs` ([bundle-plan.ts](../apps/web/src/lib/circle/bundle-plan.ts)) limits bundles to `1..6` deals, `<= 8` legs, and `<= 8` parties.
  - API `body()` ([http.ts](../apps/web/src/lib/data/http.ts)) rejects JSON bodies over `4096` bytes (`413`), and `encodeHcs` ([hcs.ts](../apps/web/src/lib/data/hcs.ts)) bounds single-message HCS payloads to `1024` bytes.
  - **Open (testing):** `X407Bundles.t.sol` (`test_duplicatePartyAndEmptyLegsAreRejected`) tests `0` legs and duplicate parties, and `bundle-plan.test.ts` tests duplicate deal IDs, but neither suite yet asserts the `> 8` legs/parties upper bound explicitly.
- **Tests:** `test_duplicatePartyAndEmptyLegsAreRejected` in [X407Bundles.t.sol](../packages/contracts/test/X407Bundles.t.sol); [bundle-plan.test.ts](../apps/web/src/lib/circle/bundle-plan.test.ts); [listings.test.ts](../apps/web/src/lib/circle/listings.test.ts).

### 7. Broker path traversal / secret echo / redirect / quota race

- **Threat:** A caller escapes the upstream API scope via path traversal, tricks the upstream/broker into returning the API key, redirects the broker request to an attacker URL, or races `quotaPerEpoch`.
- **Defense & Open gaps:**
  - **Path traversal (mitigated):** `resolveUrl` in [broker.ts](../apps/web/src/lib/broker/broker.ts) rejects empty segments, `.`, `..`, whitespace, and backslashes (`400 Invalid path`), encodes each segment via `encodeURIComponent`, requires `path.startsWith(g.scope)` (`403`), and requires `url.host === new URL(base).host` (`403`). Pinned by [broker.test.ts](../apps/web/src/lib/broker/broker.test.ts).
  - **Secret echo (partially mitigated):** `proxyCall` in [proxy-program.ts](../apps/web/src/lib/broker/proxy-program.ts) strips literal `UPSTREAM_SECRET` strings from the response body (`[redacted]`), pinned by [broker.test.ts](../apps/web/src/lib/broker/broker.test.ts). **Open:** encoded or transformed echoes (e.g., base64, hex, split substrings) are not redacted, and `secretSource` currently uses `server-env` so the server operator can read it (**roadmap:** Sandscale Vault `vaultEnv` injection pending second-admin policy).
  - **Redirect (mitigated):** `proxyCall` passes `--max-redirs 0` and `--proto =https` to `curl`, so 3xx redirects are never followed and `brokerCall` rejects `status < 200 || status >= 300` with HTTP `502` without settling (and releases any reserved quota slot). Server `fetch` calls in `proxyExact` ([barter-x402.ts](../apps/web/src/lib/data/barter-x402.ts)), `packages/sdk/src/index.ts`, and `apps/agents/src/ring.ts` set `redirect: "error"`. Pinned by [broker.test.ts](../apps/web/src/lib/broker/broker.test.ts) (flag assertions + `status: 302` test returning `502`).
  - **Quota race (mitigated in-process; cross-instance open):** `brokerCall` synchronously reserves a slot in `reservedQuota` (`Map`) after re-reading HCS records and checking `latestUsed + curReserved >= grant.quotaPerEpoch` (`429`), then decrements in `finally` (pinned by [broker.test.ts](../apps/web/src/lib/broker/broker.test.ts)). **Open:** `reservedQuota` is per-process memory; across separate serverless instances, concurrent calls before HCS finality can still race `quotaPerEpoch`.

### 8. Facilitator double-serving the same voucher

- **Threat:** A buyer sends the same signed voucher twice concurrently (or drains `headroom` via another voucher) and receives two paid responses for one voucher.
- **Defense & Open gaps:**
  - On-chain `X407Circle.registerVoucher` rejects any duplicate or stale `(epoch, debtor, creditor, cumulative, nonce)` with `StaleVoucher()`.
  - `createSeller` ([seller.ts](../apps/agents/src/seller.ts)) blocks service delivery unless `verifyAndRegister` succeeds on-chain first (pinned by [seller.test.ts](../apps/agents/test/seller.test.ts) and [ring.test.ts](../apps/agents/test/ring.test.ts)).
  - In-process in-flight guards reject concurrent duplicate vouchers with HTTP `409 voucher_in_flight`: `inFlight` in `verifyCredit` / `settleCredit` ([barter-x402.ts](../apps/web/src/lib/data/barter-x402.ts), pinned by [barter-x402.test.ts](../apps/web/src/lib/data/barter-x402.test.ts)) and `inFlightVouchers` in `brokerCall` ([broker.ts](../apps/web/src/lib/broker/broker.ts), pinned by [broker.test.ts](../apps/web/src/lib/broker/broker.test.ts)). `POST /api/x402/settle` is also protected by `requireOperator`.
  - **Open:** The in-flight sets are per-process memory (do not synchronize across separate serverless workers), and `POST /api/x402/verify` alone does not reserve nonces after a request returns—an integrator that serves content on `/verify` without calling `/settle` can still be double-served. In `brokerCall`, the sandbox runs *before* `settleCredit` so buyers are not charged for upstream `502`s, though `inFlightVouchers` blocks same-voucher concurrency on the same worker.

### 9. Malicious server telling the client what to sign

- **Threat:** A hostile 402 server returns tampered payment terms (wrong recipient, wrong token/circle, inflated amount, or wrong network) hoping the client signs a voucher or transfer blindly.
- **Defense & Open gaps:**
  - **HBAR `payBill` (mitigated):** `payBill` ([packages/sdk/src/index.ts](../packages/sdk/src/index.ts)) aborts unless `req.payTo === payer.expectedPayTo` and `amount <= payer.maxTinybar` before touching the payer key (pinned by [packages/sdk/src/index.test.ts](../packages/sdk/src/index.test.ts)).
  - **Barter SDK, `@x402/fetch` adapter & Ring agent (`barter.ts`, `x402.ts`, `ring.ts`):** `signVoucher` requires `signer.address === voucher.debtor` and binds `chainId = 296` and `verifyingContract = circle` ([barter.test.ts](../packages/sdk/src/barter.test.ts)). `X407SchemeClient` / `X407PaymentClient` ([x402.ts](../packages/sdk/src/x402.ts)) verify `version === 2`, `scheme === "x407-credit"`, `network === "eip155:296"`, `extra.circle === options.circle`, `token() === requirements.asset`, `isMember`, `getChainId() === 296`, and `headroom >= amount` before signing or falling back to caller-supplied `exact` ([x402.test.ts](../packages/sdk/src/x402.test.ts)). `signBundleTerms` verifies every leg's voucher signature before signing `termsHash`. `runRing` ([ring.ts](../apps/agents/src/ring.ts)) checks `entry.asset === args.token`, `entry.payTo === seller.account.address`, `entry.extra.circle === args.circle`, `voucher.epoch === epoch`, and `decideOffer` ([pricing.test.ts](../apps/agents/test/pricing.test.ts)) before `signVoucher`.
  - **Open:** `requestCredit` in [packages/sdk/src/index.ts](../packages/sdk/src/index.ts) does not take caller-side `expectedPayTo` or `maxTinybar` caps (relying on the x407 server's `decide()` and ENS limit), and [ring.test.ts](../apps/agents/test/ring.test.ts) does not yet include a negative test for a spoofed `extra.circle` or `payTo`.

### 10. Relayer gas drain

- **Threat:** Unauthenticated or spam requests force the x407 operator/relayer wallet to spend HBAR (Hedera EVM gas or HCS submission fees) or Sepolia ETH.
- **Defense & Open gaps:**
  - Gas-spending operator routes (`POST /api/x402/settle`, `POST /api/circle/bundles`, `POST /api/circle/log`, `POST /api/circle/sync-ens`, `POST /api/appraisals`, `POST /api/epoch/close`, `POST /api/decision/[id]/approve`) require `OPERATOR_TOKEN` via `requireOperator` (fail-closed in live mode; pinned for `/api/x402/settle` in [barter-x402.test.ts](../apps/web/src/lib/data/barter-x402.test.ts)).
  - Scheduled keeper `/api/cron/epoch` ([route.ts](../apps/web/src/app/api/cron/epoch/route.ts), [cron.ts](../apps/web/src/lib/circle/cron.ts)) stays closed (`503`) without `CRON_SECRET`, rejects bad tokens (`401`), prevents overlapping runs via `running` guard, and enforces a per-run HBAR gas cap (`budgetWei`, default `0.5` HBAR) in `chainCircle` before broadcasting (pinned by [cron.test.ts](../apps/web/src/lib/circle/cron.test.ts) and [packages/demo/src/main.ts](../packages/demo/src/main.ts)).
  - `POST /api/credit/pay` requires `x-borrower-key` (HMAC-derived per label) or `OPERATOR_TOKEN` (`requireBorrower`).
  - Marketplace HCS write endpoints (`POST /api/circle/listings`, `accept`, `offers`, `agree`, `delivered`, `confirm`, `dispute`, `handover`, `DELETE /listings/[id]`) check `isMember` in live mode and require an EIP-191 signature from the caller ([board.ts](../apps/web/src/lib/circle/board.ts)).
  - `brokerCall` runs `settleCredit` only after `verifyCredit` confirms an active member voucher with sufficient headroom.
  - **Open:** There is no HTTP rate limiting, IP throttling, or daily relayer HBAR budget cap on public `POST /api/credit/register` (writes ENS Sepolia + HCS), member-signed HCS writes (`POST /api/circle/listings`, etc.), or `brokerCall` reads/sandbox calls before settlement.

### 11. Additional protocol controls

- **Owner / governance pool drain (mitigated):** `X407Circle` (and `X407CircleV2`) have no owner withdraw/sweep function; `setParams` only adjusts bounded ranges (`limitBps` `1..20_000`, `growthBps` `0..10_000`, `feeBps` `0..100`, `cap > 0`) effective from `currentEpoch() + 1`, and the main circle `0xa9bd…0f87` has `owner == address(0)` (`test_ownerCannotTouchPoolFunds`, `test_openCircleHasNoOwner`, `test_ownerSchedulesParamsForTheNextEpoch` in [X407Circle.t.sol](../packages/contracts/test/X407Circle.t.sol); [Governance.t.sol](../packages/contracts/test/Governance.t.sol)).
- **Unauthorized ENS record writes (mitigated):** ENSv2 `CreditResolver` Enhanced Access Control (EAC) grants setter roles to the x407 agent key solely for `credit.limit`, `credit.score`, and `credit.status` (demonstrated in [demo-eac.ts](../scripts/ens/demo-eac.ts), Sepolia blocks `12276743`–`12276745`; [ens.test.ts](../apps/web/src/lib/data/ens.test.ts)).
- **Off-chain delivery, encrypted codes & dispute arbiter (partially mitigated / roadmap):**
  - On-chain bonded deals ([X407Deals.sol](../packages/contracts/src/X407Deals.sol), [X407Deals.t.sol](../packages/contracts/test/X407Deals.t.sol)): seller posts an mUSD bond (`open`), buyer confirms or disputes inside the window, and the fixed `arbiter` rules up to `deal.bond` (`test_aRulingNeverMovesMoreThanTheBond`); if the arbiter is silent for 14 days, `expireDispute` refunds the buyer. **Honest limit:** the testnet deployment (`0x4d20…9032`) uses a single team account (`0x4d1aC051…3C73`) as arbiter, so neutral decentralized arbitration remains **roadmap**; off-chain board deals in `board.ts` still rely on server-side `notReady` gating unless paired with `X407Deals`.
  - Encrypted one-time codes & verifiable license/file delivery ([digital-delivery.ts](../apps/web/src/lib/circle/digital-delivery.ts), [board.ts](../apps/web/src/lib/circle/board.ts), [deals.ts](../apps/web/src/lib/circle/deals.ts)): AES-256-GCM `ciphertextHash` + `keyCommitment`, voucher-gated `releaseCodeKey`, exclusive `"code already used"` refute (`inFlightDisputes`), listing takedown blocked after acceptance or key release, domain-separated `0x00`/`0x01` Merkle tree + X25519 key sealing + `verifyFileCheatingProof` (`digital-delivery.test.ts`, `marketplace.test.ts` — mock-mode E2E + unit tests only, **not yet on testnet**).
- **Ownership escrow & opt-in auto-settle (`OwnershipEscrow.sol`, `X407CircleV2.sol`):**
  - [OwnershipEscrow.sol](../packages/contracts/src/OwnershipEscrow.sol) ([OwnershipEscrow.t.sol](../packages/contracts/test/OwnershipEscrow.t.sol)) restricts each target contract to one live deal (`oneLiveDealPerTarget`) and releases after circle payment or returns on `cancelExpired`. **Open:** single-step OpenZeppelin `Ownable` only; cannot prevent a target contract whose `transferOwnership` reverts or handle two-step ownership.
  - [X407CircleV2.sol](../packages/contracts/src/X407CircleV2.sol) ([AutoSettle.t.sol](../packages/contracts/test/AutoSettle.t.sol)) enforces that `setAutoSettle(true)` only applies if set before Payment phase starts and only spends free stake (`stake - remaining exposure`). **Not deployed** (`0xa9bd…0f87` stays live unchanged).
