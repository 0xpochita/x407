# ETHGlobal submission draft

Working copy: replace placeholders with verified links and adjust the claims to match the final integrated deployment. No live transaction or deployment is asserted by this draft.

## Short description

x407 helps AI agents access credit for service purchases, with an auditable Hedera ledger and credit records discoverable through ENS.

## Long description

An agent may need to pay for inference or data before it earns revenue. x407 is designed to review the borrower's credit standing, pay an eligible provider's x402 invoice, and bill the borrower for principal plus a transparent fee at epoch close. Repayment history can inform future credit limits. A credit officer proposes a limit and score, while explicit code guardrails and operator approval constrain changes. Each decision is intended to be auditable. Anti-wash rules exclude self, same-team and x407-team providers; internal test activity is separated from external revenue.

The current verified deployment, supported flows, external counterparties and limitations must be filled in after the final run: [MENUNGGU: hasil integrasi dan bukti].

## Hedera

The architecture uses Hedera testnet for the x407 account, provider payments, mirror-node verification and HCS messages for loans, repayments and decisions. The ledger distinguishes external revenue from internal activity. Account, topic, payment, repayment and input-cost evidence: [MENUNGGU: link HashScan dan mirror node].

## ENS

The design uses ENS Sepolia records under `credit.x407.eth` to make borrower limit, score and status discoverable. x407 is intended to read the limit and status at request time and update reviewed credit records after repayment. Resolver, names, records and transaction evidence: [MENUNGGU: link ENS Sepolia dan transaksi].

## Technology

Next.js, TypeScript, pnpm, Bun, Hedera testnet and HCS, ENS Sepolia, x402, and an LLM-backed credit officer with a labeled rule fallback. The integrated versions and live capabilities must be checked before submission.

## Links and disclosures

- Repository: [MENUNGGU: URL repo publik]
- Live demo: [MENUNGGU: URL demo]
- Video: [MENUNGGU: URL video]
- AI tools and contributions, specifications and prompts: [MENUNGGU: atribusi dan prompt yang diverifikasi]
- Pre-event work and event-time implementation: [MENUNGGU: konfirmasi timeline berdasarkan riwayat repo]
- External participant consent and proof: [MENUNGGU: persetujuan tertulis dan bukti]
