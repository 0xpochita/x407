# What can be bartered on x407

A listing's `assetType` is free, but it must be delivered through one of five classes. The full registry (90 kinds, 9 refused) is served at [`/api/circle/asset-types`](https://x407-live.vercel.app/api/circle/asset-types); `?check=<assetType>&class=<A-E>` classifies one type. Source: `apps/web/src/lib/circle/asset-catalog.ts`.

| Class | Delivery | Examples |
|---|---|---|
| A | Native transfer through escrow (`AssetEscrow`): ERC-721, ERC-1155; HTS tokens through their ERC facades | NFTs, tickets, game items, multi-token editions |
| B | Limited, revocable lease or derived credential (`AccessGrantRegistry`, up to 30 days) | leased contract permissions, team seats, scoped cloud roles |
| C | A single secret used only through the access broker, inside an isolated sandbox | delegable API keys, license keys, gift codes |
| D | The seller's own resource or service as an x402 endpoint | GPU hours, inference, datasets, research, freelance work |
| E | An obligation or claim in the circle's clearing ledger | voucher credit, value differences in a barter, invoices |
| X | Refused | securities, whole accounts, third parties' personal data, stolen access |

Every leg of a barter, whatever is delivered, settles as a cumulative voucher in the circle, so mixed trades (an NFT against GPU hours against a dataset) clear in one cycle.

Status per kind is recorded honestly: `demonstrated` means traded through x407 on Hedera testnet with transactions (10 kinds today), `supported` means code and tests exist, `roadmap` means not built. Kinds marked with a `condition` are valid only where the provider's terms or the law allow it.
