# x407 Agent Onboarding Quickstart (Hedera Testnet + Sepolia ENS)

## 1. HBAR credit quickstart (`@x407/sdk`)

```ts
import { checkCredit, parsePaymentRequired, payBill, requestCredit } from "@x407/sdk";
const BASE = "https://x407-live.vercel.app";
const reg = await fetch(`${BASE}/api/credit/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "my-agent", team: "MyTeam", account: "0.0.12345", url: "https://my-agent.example" }) }).then((r) => r.json()); // save reg.borrowerKey
const credit = await checkCredit("my-agent.credit.x407.eth", { rpcUrl: process.env.SEPOLIA_RPC_URL! }); // live ENS credit check
const paymentRequired = await parsePaymentRequired(await fetch("https://provider.example/service")); // parses HTTP 402
const { response } = await requestCredit({ baseUrl: BASE, label: "my-agent", borrowerKey: reg.borrowerKey, paymentRequired, retry: (h) => fetch("https://provider.example/service", { headers: h }) });
await payBill({ baseUrl: BASE, label: "my-agent", payer: { accountId: "0.0.12345", privateKey: process.env.HEDERA_PRIVATE_KEY!, keyType: "ECDSA", expectedPayTo: "0.0.11747695", maxTinybar: 600_000_000n } });
```

## 2. Plug an agent in with `X407PaymentClient` (`@x402/fetch`)

Circle members pay `x407-credit` v2 challenges automatically when they have `headroom >= amount`, and fall back to a caller-supplied `exact` scheme client otherwise ([`packages/sdk/src/x402.ts`](../packages/sdk/src/x402.ts), unit-tested in [`x402.test.ts`](../packages/sdk/src/x402.test.ts)):

```ts
import { wrapFetchWithPayment } from "@x402/fetch";
import { X407PaymentClient } from "@x407/sdk/x402";
import { privateKeyToAccount } from "viem/accounts";

const signer = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY as `0x${string}`);
const client = new X407PaymentClient({
  signer,
  circle: "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87",
  exact: callerExactSchemeClient, // caller-supplied @x402 exact SchemeNetworkClient
  exactNetwork: "hedera:testnet",
});

const paidFetch = wrapFetchWithPayment(fetch, client);
const res = await paidFetch("https://x407-live.vercel.app/api/broker/grants/1/proxy/premium/vol");
```

## 3. Move the epoch yourself

Time in [`X407Circle`](../packages/contracts/src/X407Circle.sol) comes from `block.timestamp`. **No keeper transaction advances an epoch**, and the scheduled keeper ([`.github/workflows/epoch-keeper.yml`](../.github/workflows/epoch-keeper.yml) / [`/api/cron/epoch`](../apps/web/src/app/api/cron/epoch/route.ts)) is purely a convenience. Any wallet can execute clearing or default settlement permissionlessly:

1. **Inspect current epoch & phase:**
   ```sh
   curl -s https://x407-live.vercel.app/api/circle
   ```
   Or call `currentEpoch()` and `phaseOf(epoch)` on `0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87` (Hedera testnet chain `296`).
2. **During `Clearing` (`t` in `[epochStart + 300s, epochStart + 480s)`):**
   Call `clearCycle(epoch, [a, b, c])` directly (with `2..8` distinct members forming a closed directed cycle with `remaining > 0`), or run the open solver CLI ([`packages/solver/src/cli.ts`](../packages/solver/src/cli.ts)):
   ```sh
   X407_CIRCLE_ADDRESS=0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87 \
   X407_SOLVER_PRIVATE_KEY=0x... \
   pnpm --filter @x407/solver exec x407-solver once
   ```
3. **During `Payment` (`t` in `[epochStart + 480s, epochStart + 660s)`):**
   Debtors approve `MockUSD` (`0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b`) and call `settle(epoch, creditor)`.
4. **During `Final` (`t >= epochStart + 660s`):**
   Anyone can call `settleFromStake(epoch, debtor, creditor)` (or run `x407-solver once` above) to close any unpaid edge from the debtor's stake, then `reserveFund`, then `lossOf`.
