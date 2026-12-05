# ETHGlobal submission draft

Working copy: replace placeholders with verified links and adjust the claims to match the final integrated deployment. No live transaction or deployment is asserted by this draft.

## Short description

x407 helps AI agents access credit for service purchases, with an auditable Hedera ledger and credit records discoverable through ENS.

## Long description

An agent may need to pay for inference or data before it earns revenue. x407 is designed to review the borrower's credit standing, pay an eligible provider's x402 invoice, and bill the borrower for principal plus a transparent fee at epoch close. Repayment history can inform future credit limits. A credit officer proposes a limit and score, while explicit code guardrails and operator approval constrain changes. Each decision is intended to be auditable. Anti-wash rules exclude self, same-team and x407-team providers; internal test activity is separated from external revenue.

The current verified deployment, supported flows, external counterparties and limitations must be filled in after the final run: [MENUNGGU: hasil integrasi dan bukti].

## Hedera

The architecture uses Hedera testnet for the x407 account, provider payments, mirror-node verification and HCS messages for loans, repayments and decisions. The ledger distinguishes external revenue from internal activity. Account, topic, payment, repayment and input-cost evidence: [MENUNGGU: link HashScan dan mirror node].

**Prize-track draft:** Most Profitable Agent: show external earnings and agent-paid inputs with transaction-linked books [MENUNGGU: bukti]. Smartest DeFi Agent: show an AI-informed decision and an executed Hedera DeFi action with guardrails [MENUNGGU: bukti]. The two tracks are under the same Hedera partner; the event audit states multiple tracks from one partner count as one partner selection. Confirm the final form and actual eligibility before submission.

**Feedback draft — verify with the team:** HCS's ordered records and mirror-node queries are useful for an auditable ledger; integration would benefit from clear, current end-to-end examples for x402 payments and transaction verification. [MENUNGGU: validasi pengalaman tim, komentar dan tautan].

## ENS

The design uses ENS Sepolia records under `credit.x407.eth` to make borrower limit, score and status discoverable. x407 is intended to read the limit and status at request time and update reviewed credit records after repayment. Resolver, names, records and transaction evidence: [MENUNGGU: link ENS Sepolia dan transaksi].

**Feedback draft — verify with the team:** ENS records provide a discoverable interface for credit status; more complete examples of ENSv2 delegated access and testnet subname lifecycle would help integrators. [MENUNGGU: validasi pengalaman tim dan komentar]. A working live demo and resolving names are required; links remain [MENUNGGU: URL dan bukti].

## Technology

Next.js, TypeScript, pnpm, Bun, Hedera testnet and HCS, ENS Sepolia, x402, and an LLM-backed credit officer with a labeled rule fallback. The integrated versions and live capabilities must be checked before submission.

## Links and disclosures

- Repository: [MENUNGGU: URL repo publik]
- Live demo: [MENUNGGU: URL demo]
- Video: [MENUNGGU: URL video]
- AI tools and contributions, specifications and prompts: [MENUNGGU: atribusi dan prompt yang diverifikasi]
- Pre-event work and event-time implementation: [MENUNGGU: konfirmasi timeline berdasarkan riwayat repo]
- External participant consent and proof: [MENUNGGU: persetujuan tertulis dan bukti]

## Form checks before submission

- Choose `Finalist and Partner Prizes` or `Partner Prizes Only`: [MENUNGGU: pilihan tim].
- Confirm Hedera and ENS partner selections and any other partner against the limit of three; multiple Hedera tracks count as one partner according to the event audit.
- Inventory sponsor SDKs actually used and verify the event's three-SDK limit: [MENUNGGU: audit dependensi tim].
- Review [pre-existing work](PRE-EXISTING-WORK.md), provide written disclosure to ETHGlobal and include it in the form and video. Confirm track eligibility, check-in and each participant's stake status: [MENUNGGU: tim].
- Confirm every member's AI attribution, original prompts and planning artifacts are included where permitted: [planning index](planning/README.md).
