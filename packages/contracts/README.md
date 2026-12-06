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

## Other contracts

- `AssetEscrow` (access class A): a seller locks an ERC-721, ERC-1155 or fungible ERC-20 (Hedera Token Service fungible tokens expose the ERC-20 interface, so one code path covers both; `associate(token)` links the escrow to an HTS token first) for a named buyer at a price; the asset goes to the buyer once the circle edge (cleared plus paid, minus loss) covers the deal threshold, and back to the seller after the epoch is Final and the deal is unpaid. The owner only maintains the asset allowlist.
- `X407Bundles`: an atomic multi-party barter. Every party signs the EIP-712 `BundleTerms(bytes32 termsHash)`; the legs are circle vouchers registered together (all or none). A terms hash commits once.
- `AccessGrantRegistry`: grants of classes A to D (class `None` is rejected). Class B leases last at most 30 days and lapse by themselves.
- Governance: the circle owner may be an OpenZeppelin `TimelockController` (`TIMELOCK_DELAY` in `script/Deploy.s.sol`). It can only call `setParams` (bounded ranges, effective next epoch); no function moves pool funds.

Not implemented (roadmap): decay of an inactive member's limit, reactivation of a suspended member, hand-over of off-chain assets, cross-chain residuals.

Deployed addresses and transactions: `deployments/hedera-testnet.json`; ABIs: `abi/` (`bash abi-export.sh`).
