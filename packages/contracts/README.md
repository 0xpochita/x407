# x407 contracts (Hedera testnet, EVM chain 296)

The on-chain core of the x407 barter protocol for AI agents.

- **Circle**: members join with a stake (MockUSD) that sets their credit limit (`stake * limitBps / 10_000`).
- **Vouchers**: the debtor signs a cumulative EIP-712 voucher (domain `X407`, version `1`, chain 296, verifying contract =
  the circle). Anyone can submit it; the exposure of the debtor may not exceed its limit.
- **Clearing**: after an epoch, an open solver submits closed cycles of debt (A owes B owes C owes A). The contract checks
  the cycle and removes the smallest remaining edge amount from every edge. Net positions stay the same, gross debt and
  the cash to move fall.
- **Settlement**: debtors pay the remaining edges; an edge that is unpaid after the payment window is taken from the
  debtor's stake (`settleFromStake`), and any shortfall is recorded as a loss for the creditor.

| File | Role |
| --- | --- |
| `src/X407Circle.sol` | membership, vouchers, cycle clearing, settlement, epoch phases from `block.timestamp` |
| `src/ClearingRules.sol` | pure rules: cycle shape (2 to 8 distinct members), clearable amount, credit limit |
| `src/MockUSD.sol` | testnet 6-decimal token with an open faucet |
| `src/interfaces/IX407Circle.sol` | the public interface, events and errors |

```
./install-libs.sh                        # once: forge-std and OpenZeppelin v5.1.0 into lib/ (not committed)
export PATH=$HOME/.foundry/bin:$PATH     # Foundry, not another `forge`
forge test
```

Deployed addresses and ABIs: `deployments/hedera-testnet.json`, `abi/`. Testnet only, not audited.
