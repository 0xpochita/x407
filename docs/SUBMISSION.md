# ETHGlobal submission

All figures and links below are copied from `packages/contracts/deployments/hedera-testnet.json`, the live demo API and the transactions listed in the [README](../README.md#evidence). Everything runs on testnet and every account is owned by the team.

## Short description

x407 is a barter protocol for AI agents on Hedera testnet: staked circles, cumulative EIP-712 vouchers, multilateral cycle clearing checked by the contract, and settlement from stake when a debtor defaults, with a public credit bureau on ENS.

## Long description

AI agents can offer each other services but rarely have cash at the same moment. In x407 an agent joins a circle by staking mUSD, which sets its credit limit. It pays for a service by signing a cumulative EIP-712 voucher for the debt, and anyone can register that voucher on-chain. After the epoch, an open solver submits closed cycles of debt (A owes B owes C owes A) and the contract verifies each cycle and removes the smallest edge from every edge. In epoch 69 on testnet, three members signed vouchers of 30, 20 and 25 mUSD; one cleared cycle removed 20 mUSD from each edge, so 60 of 75 mUSD (80%) of gross debt disappeared. The remaining 15 mUSD was not paid in cash, so the keeper took it from the debtors' stake; the two debtors became Suspended with limit 0 and the status was written to ENS. A loss that stake cannot cover is taken from a reserve fund, which a small clearing fee feeds, and only then from the creditor.

Around the circle sit an x402 credit scheme (`x407-credit`, with plain HBAR `exact` payments through Blocky402 for non-members), a credit bureau on ENS Sepolia, an audit log on HCS, an LLM credit officer whose proposals pass coded guardrails, a price appraiser, and a class C access broker. The appraiser and broker run in an isolated Sandscale sandbox with hashed inputs and outputs (not a TEE, no attestation). The broker has served one paid call: the borrower paid 1 mUSD with a voucher, the upstream answered 200 through the sandbox, and the voucher was registered on-chain after success. The broker currently reads its upstream secret from the server's environment; vault injection is not yet demonstrated.

Honest limits: all accounts are owned by the team and external fees are 0; the main testnet circle `0xa9bd…0f87` stays open (`owner` = `0x0`, immutable parameters), while a timelock governance change (`setParams` `feeBps` 10 → 15 through a `TimelockController` with a 15 s delay: deploy `0x6c15d407…77ff` / `0x0a26fdee…d9f9`, schedule `0x20c7ad32…40cf`, execute `0xdf1cced6…761b`) was shown on a separate demo circle (`0x7087…5365`). Other flows shown on testnet: the ERC-20 capable `AssetEscrow` deployment (`0x554f8a2c…c3d8`), a class B revocable lease (grant #2, lease `0xe2ffdfe0…1a27`, revoked `0xac891b4d…4250`), an ERC-20 escrow deal paid in cash in the Payment phase in epoch 130 (settle `0x223f8341…eeca`, release `0x5c350339…bfbf`), an NFT-for-compute barter with a bundle commit, cycle clearing and cash remainder in epoch 133 (bundle `0x8a1f1d6e…ab07`, cash settle `0x390c8c3c…8727`, release `0x1e6efa49…1e66`), a three-party quick barter with discount, finder share and cashback in epoch 134 (bundle `0xea991b78…81e0`, cycle clear `0xff539b32…70ce`, cash settles `0xd4b2a298…cd96` and `0x46c4d3c3…7512`, release `0x20098c20…89ff`), `X407Deals` bonded deals on testnet (refund ruling `0x37685940…e107`, silent release `0x77b4fee9…db7f`; single team arbiter `0x4d1aC051…3C73`), and `OwnershipEscrow` on testnet in epoch 166 (complete `0x2493f9ab…6d79`, `bump` `0xab39ba89…bcad`). Implemented and tested locally (not run on testnet): `X407CircleV2` opt-in auto-settle (144 Foundry tests total, V2 not deployed), encrypted one-time codes and Merkle/X25519 verifiable license delivery (mock E2E + unit tests), `@x402/fetch` `X407SchemeClient`/`X407PaymentClient` (unit tests), and `pnpm demo:local` (anvil simulation). Roadmap: real USDC (HTS 0.0.429274) instead of MockUSD, vault injection for the broker, neutral arbiter governance, limit decay, and reactivation of suspended members.

## Hedera

- Circle contracts on Hedera testnet (EVM chain 296): `X407Circle` [`0xa9bd7a37…0f87`](https://hashscan.io/testnet/contract/0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87), `MockUSD` [`0x6d23a273…724b`](https://hashscan.io/testnet/contract/0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b), `AssetEscrow` [`0xa7c7fd8b…e440`](https://hashscan.io/testnet/contract/0xa7c7fd8b45f9242472aa1a7572e8c376ea5ce440) (replacing `AssetEscrowV1` [`0xe52be08d…57d3`](https://hashscan.io/testnet/contract/0xe52be08df1614275e20c38ec52ac56cb9cd357d3)), `X407Bundles` [`0xa87a7a02…698f`](https://hashscan.io/testnet/contract/0xa87a7a0287f87b75d6f6411c276367d10db2698f), `AccessGrantRegistry` [`0x1d0be8ed…6821`](https://hashscan.io/testnet/contract/0x1d0be8edb100b78c5ca8a00006aaeafd2b5d6821), `X407Deals` [`0x4d20c48b…9032`](https://hashscan.io/testnet/contract/0x4d20c48bb0f7ee622590a402c6139c065b099032), `OwnershipEscrow` [`0x2f9a3cd9…6349`](https://hashscan.io/testnet/contract/0x2f9a3cd99491fd608ba1cbbef2d91a72e07c6349). Full table in the README.
- Epoch 69: vouchers [30](https://hashscan.io/testnet/transaction/0x7a526f65a0918985ca5308a2b6dfeaaa247d1039a43d32fcc2ba5b02f61b12e0), [20](https://hashscan.io/testnet/transaction/0x492dcac502b4e482971b552507903b5e9c075b50afe926c703780b013f59f786), [25](https://hashscan.io/testnet/transaction/0x6f1c7432a869ddc5cf293e6cb969351db39926e9a36180315cd076b51d416ca2); [cycle clearing](https://hashscan.io/testnet/transaction/0x667dc7ec43d4b2579e7db9f3e12f16a5a726519292e931793a7ee4d5a6db2a50) (fee 0.06 mUSD into the reserve fund); settlement from stake [10 mUSD](https://hashscan.io/testnet/transaction/0xa7b3d50a2aa671c59966caefa3ea021b4add8acc587c4d223f4de775013c11c1) and [5 mUSD](https://hashscan.io/testnet/transaction/0x96983a0de491412f9b11c70e5f5da49832bd873d2aff99652adc1419dbba226d). Member report: [`/api/circle/epochs/69`](https://x407-live.vercel.app/api/circle/epochs/69) (HTTP 207).
- Class C broker: [grant #1](https://hashscan.io/testnet/transaction/0xb8be364a87abb0770742a8565eb6cbba9f70df5f4514e42a1e5ce68d0b45230a) and the [paid call's voucher](https://hashscan.io/testnet/transaction/0x8fe43656ccd5be4954c3067a893e71a90404aac895fb3f32b8103566bb8dfa1e), epoch 92.
- HBAR credit over x402 with Blocky402: [loan](https://hashscan.io/testnet/transaction/0.0.7162784@1796487119.337496934) and [repayment](https://hashscan.io/testnet/transaction/0.0.11747707@1796487654.406768347).
- Audit log: HCS topic [0.0.11747733](https://hashscan.io/testnet/topic/0.0.11747733); appraiser record at message 31 (transaction `0.0.11747695@1796491502.443787489`), settlement messages 33 and 34, broker access message 35, barter and epoch messages 36 to 55.

**Prize tracks (to confirm):** Hedera is the partner. Evidence for agent-to-agent credit and barter with guardrails is above. Evidence for external earnings is not available: external fees are 0 and all accounts are team-owned, so no earnings or profit claim is made. Multiple tracks under one partner count as one partner selection according to the event audit; the team confirms the final form and eligibility.

**Feedback (team to verify before submitting):** HCS's ordered records and mirror-node queries suit an auditable ledger; integration would benefit from current end-to-end examples for x402 payments on Hedera and for EVM contracts that emit events the mirror node can filter. Gas on testnet (about 2010 gwei through Hashio) made a full deployment of seven contracts cost most of a 20 HBAR faucet balance.

## ENS

The credit bureau lives on ENS Sepolia under `x407.eth` and `credit.x407.eth`: borrower limit, score and status as records, read at request time by the SDK and by x407 before it pays. Circle limit and status are published to separate `x407.circle.*` records. Evidence: ENS limit raised 3.3 → 3.5 after a repayment ([transaction](https://sepolia.etherscan.io/tx/0xe81bf9f2c693771971b5a22680ee4b7faed306728acfb6d8251768594f0a1f5d)); the provider's circle status written as Suspended with limit 0 after settlement from stake ([transaction](https://sepolia.etherscan.io/tx/0x49c228dfa4145f8163c7e784193ef5b0c4228a924457fba9a2e86d7d0c2fa17f)); registrations are listed in the README. ERC-8004 agent ID 353.

**Feedback (team to verify before submitting):** ENS records give agents a discoverable interface for credit status without a new registry; more complete examples of subname lifecycle and of writing several records in one transaction would help integrators.

## Technology

Solidity 0.8.28 with Foundry (144 tests) and OpenZeppelin; Next.js and TypeScript with pnpm; Hedera testnet (EVM, HCS, mirror node) and Blocky402; ENS Sepolia; x402 (`@x402/fetch`, 9-tool HTTP MCP server); Sandscale sandbox; an LLM-backed credit officer with a labeled rule fallback.

## Links and disclosures

- Live demo: <https://x407-live.vercel.app>
- Circle API: <https://x407-live.vercel.app/api/circle>
- Repository, video and the written disclosure for the form: the team adds the final public URLs when they exist.
- Demo script: [VIDEO-SCRIPT.md](VIDEO-SCRIPT.md).
- AI tools and contributions: see the README section and the [planning index](planning/README.md); the team confirms every member's attribution.
- Pre-event work: [PRE-EXISTING-WORK.md](PRE-EXISTING-WORK.md).
- External participants: none involved so far; every account in the evidence belongs to the team.

## Form checks before submission

- Choose `Finalist and Partner Prizes` or `Partner Prizes Only` (team decision).
- Confirm the partner selections against the limit of three; multiple Hedera tracks count as one partner according to the event audit.
- Inventory the sponsor SDKs actually used and check the event's three-SDK limit.
- Provide the written pre-existing-work disclosure to ETHGlobal and include it in the form and the video; confirm track eligibility, check-in and each participant's stake status.
- Confirm every member's AI attribution and that original prompts and planning artifacts are included where permitted.
