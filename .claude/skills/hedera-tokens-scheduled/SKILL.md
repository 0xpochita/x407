---
name: hedera-tokens-scheduled
description: HTS tokens and scheduled transactions for x407 barters - TokenAssociateTransaction and auto-association, fungible and NFT transfers, atomic multi-party TransferTransaction, and ScheduleCreateTransaction + ScheduleSignTransaction with expiry, admin key and waitForExpiry. Use when creating test tokens, associating accounts, swapping tokens or HBAR atomically, or collecting signatures from several parties over time.
---

# HTS tokens + Scheduled Transactions

Imports are shown from `@hashgraph/sdk`; the API is the same in `@hiero-ledger/sdk`. `hedera()`, `operatorId`, `operatorKey` and `parseKey` come from `apps/web/lib/hedera.ts`.

## Test token (one-time script)
```ts
import { TokenCreateTransaction, TokenType } from "@hashgraph/sdk";
const r = await (await new TokenCreateTransaction()
  .setTokenName("x407 Test USD").setTokenSymbol("XUSD")
  .setDecimals(6).setInitialSupply(1_000_000_000)          // smallest units
  .setTreasuryAccountId(operatorId)
  .setAdminKey(operatorKey).setSupplyKey(operatorKey)      // omitted keys are disabled forever
  .execute(hedera())).getReceipt(hedera());
const tokenId = r.tokenId!.toString();
```
- NFTs use `.setTokenType(TokenType.NonFungibleUnique)` with no decimals and no initial supply. Mint serials with `TokenMintTransaction().addMetadata(bytes)`, which needs the supply key.
- The treasury is associated automatically. Creating two tokens costs about 30 HBAR on testnet, so script it once.

## Association (before an account can receive a token)
```ts
import { TokenAssociateTransaction } from "@hashgraph/sdk";
const tx = await new TokenAssociateTransaction()
  .setAccountId(borrowerId)
  .setTokenIds([tokenId])
  .freezeWith(hedera());                         // the operator pays the fee
await (await (await tx.sign(borrowerKey)).execute(hedera())).getReceipt(hedera()); // the account itself must sign
```
- Without an association, transfers fail with `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT`. Repeating an association fails with `TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT`.
- `maxAutoAssociations`:
  - `0`: manual association only.
  - `-1`: unlimited auto-association. This is the default for auto-created accounts.
  - `>0`: that many slots.
- Set it with `AccountCreateTransaction().setMaxAutomaticTokenAssociations(-1)`. `AccountUpdateTransaction` can change it later (verify the method name).
- Check an association on the mirror node: `/api/v1/accounts/{id}` → `balance.tokens[].token_id`, or `/api/v1/accounts/{id}/tokens`.
- Only the account owner can associate. With a borrower's wallet, the wallet signs the association.

## Transfers
```ts
import { TransferTransaction, NftId, Hbar } from "@hashgraph/sdk";
new TransferTransaction()
  .addTokenTransfer(tokenId, from, -amount)           // smallest units, signed amounts, net 0 per token
  .addTokenTransfer(tokenId, to, amount)
  .addNftTransfer(new NftId(nftTokenId, serial), from, to);
```
- `addTokenTransferWithDecimals(tokenId, account, amount, decimals)` makes the network check the decimals.
- hedera-skills also documents the form `addNftTransfer(tokenId, serial, sender, receiver)`.
- Limits per transfer: 10 fungible adjustments, 10 NFT changes, and 20 in total including custom fees.

## Atomic barter (all legs or none)
One `TransferTransaction` can carry HBAR and several tokens, and the network executes it atomically. Every debited account signs.
```ts
const swap = await new TransferTransaction()
  .addTokenTransfer(tokenA, alice, -10).addTokenTransfer(tokenA, bob, 10)
  .addTokenTransfer(tokenB, bob, -5).addTokenTransfer(tokenB, alice, 5)
  .freezeWith(hedera());
const res = await (await (await swap.sign(aliceKey)).sign(bobKey)).execute(hedera());
```

## Scheduled barter (parties sign at different times)
Schedulable types include `TransferTransaction`, `TokenMintTransaction`, `TokenBurnTransaction` and `AccountCreateTransaction`. Do **not** freeze the inner transaction.
```ts
import { ScheduleCreateTransaction, ScheduleSignTransaction, TransactionReceiptQuery, Timestamp } from "@hashgraph/sdk";

const inner = new TransferTransaction()
  .addTokenTransfer(tokenA, alice, -10).addTokenTransfer(tokenA, bob, 10)
  .addTokenTransfer(tokenB, bob, -5).addTokenTransfer(tokenB, alice, 5);

const create = await inner.schedule()          // same as new ScheduleCreateTransaction().setScheduledTransaction(inner)
  .setScheduleMemo(`x407 barter ${barterId}`)  // must be unique, see below
  .setAdminKey(operatorKey.publicKey)          // lets x407 cancel; no admin key means it cannot be deleted
  .setExpirationTime(Timestamp.fromDate(new Date(Date.now() + 30 * 60_000)))
  .setWaitForExpiry(false)                     // execute on the last required signature
  .freezeWith(hedera());
const cr = await (await (await create.sign(aliceKey)).execute(hedera())).getReceipt(hedera());
const scheduleId = cr.scheduleId!;                       // share with the other party
const scheduledTxId = cr.scheduledTransactionId!;        // "...@s.n?scheduled"

// Later, the other party adds their signature:
const sign = await new ScheduleSignTransaction().setScheduleId(scheduleId).freezeWith(hedera());
await (await (await sign.sign(bobKey)).execute(hedera())).getReceipt(hedera());

// The barter's own result is on the scheduled transaction's receipt (about 3 min window):
const outcome = await new TransactionReceiptQuery()
  .setTransactionId(scheduledTxId).setValidateStatus(false).execute(hedera());
outcome.status.toString(); // "SUCCESS" | "INSUFFICIENT_TOKEN_BALANCE" (verify) | "ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN" ...
```
- **Expiry** can be at most 62 days (5,356,800 s). If the required signatures are missing at expiry, nothing executes.
- With `setWaitForExpiry(true)`, the schedule executes at the expiration time, even after all signatures are in. Use this for set-time settlement.
- **Payer.** `setPayerAccountId(id)` chooses who pays the execution fee. By default it is the account that created the schedule.
- **Cancel** with `new ScheduleDeleteTransaction().setScheduleId(id)`, signed by the admin key.
- **Unique memo.** A schedule with an identical body returns `IDENTICAL_SCHEDULE_ALREADY_CREATED`, with the existing schedule ID in the receipt. Executed schedules stay on the network until they expire.
- **Nothing is locked while pending.** A party can spend the asset, and execution then fails for the whole barter. The `ScheduleCreate` itself still shows `SUCCESS`, so always check the scheduled transaction's result.
- Find the outcome later on the mirror node: `/api/v1/schedules/{id}` (`executed_timestamp`, `deleted`, `expiration_time`), then `/api/v1/transactions?timestamp=<executed_timestamp>`. See `hedera-mirror-node`.
- Scheduled transactions are native Hedera transactions. Wallets must be Hedera-native (for example HashPack). MetaMask cannot sign them.
- Log `proposed`, `signed`, `settled`, `rejected`, `cancelled` and `expired` to HCS (see `hedera-consensus-service`).

## Schedule response codes
`INVALID_SCHEDULE_ID` (expired, deleted or already executed), `SCHEDULE_IS_IMMUTABLE` (no admin key), `NO_NEW_VALID_SIGNATURES`, `IDENTICAL_SCHEDULE_ALREADY_CREATED`, `SCHEDULE_ALREADY_DELETED`, `SCHEDULE_PENDING_EXPIRATION`, `SCHEDULE_EXPIRATION_TIME_TOO_FAR_IN_FUTURE`, `SCHEDULE_EXPIRATION_TIME_MUST_BE_HIGHER_THAN_CONSENSUS_TIME`, `UNSCHEDULABLE_TRANSACTION`.

## Sources
- https://docs.hedera.com/native/tokens/associate.md
- https://docs.hedera.com/native/tokens/transfer.md
- https://docs.hedera.com/native/tokens/atomic-swaps.md
- https://docs.hedera.com/native/tokens/get-balance.md
- https://docs.hedera.com/native/accounts/transfer.md
- https://docs.hedera.com/learn/core-concepts/accounts/account-properties.md
- https://docs.hedera.com/learn/core-concepts/transactions/scheduled.md
- https://docs.hedera.com/native/scheduled/create.md
- https://docs.hedera.com/native/scheduled/sign.md
- https://docs.hedera.com/native/scheduled/get-info.md
- https://docs.hedera.com/native/scheduled/response-messages.md
- https://docs.hedera.com/api-reference/schedules/get-schedule-by-id.md
- https://docs.hedera.com/solutions/finance/settle-dvp.md
- https://github.com/hedera-dev/hedera-code-snippets (associate-token-js-sdk, unlimited-max-auto-associations-js-sdk, is-associated-js)
- https://github.com/hedera-dev/hedera-skills (plugins/native-services-js/skills/hedera-token-service, Apache-2.0; association, NFT transfer and key-role guidance summarized, not copied verbatim)
