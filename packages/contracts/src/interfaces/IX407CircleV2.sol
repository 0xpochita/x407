// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IX407Circle} from "./IX407Circle.sol";

/// @title IX407CircleV2
/// @notice The circle with opt-in auto-settle, a voucher delegate key, relayer-submitted actions with a signed maximum
/// fee, an exit flow and reactivation of a suspended member. Everything of `IX407Circle` is unchanged (same Voucher,
/// same domain); this adds functions and changes three behaviours:
///  - `settleFromStake` pays an opted-in debtor in full from its free stake and keeps it Active (auto-settle);
///  - `isMember` is false for a member that has requested an exit, so escrows, deals and bundles that read it open no
///    new deal with an exiting member;
///  - `registerVoucher` also accepts the voucher key of the debtor (see `setVoucherSigner`).
interface IX407CircleV2 is IX407Circle {
    // ---------------------------------------------------------------------------------------------- relayer actions

    /// @notice What a member signs so that a relayer can submit one action for it. EIP-712, same domain as the Voucher,
    /// signed by the member's own key (never by the voucher delegate). Typehash string:
    /// `Action(address member,uint8 kind,uint64 epoch,address counterparty,uint256 amount,uint256 maxFee,uint256 nonce,uint64 deadline)`.
    struct Action {
        address member; // signer, the one the action is done for
        ActionKind kind;
        uint64 epoch; // Settle: the epoch of the edge
        address counterparty; // Settle: the creditor
        uint256 amount; // Settle: at most this much cash is pulled; WithdrawStake: the amount to withdraw
        uint256 maxFee; // the relayer may take at most this much from the member's free stake; 0 = no fee
        uint256 nonce; // must equal `actionNonceOf(member)`, then it goes up by one
        uint64 deadline; // last second the action may be submitted
    }

    enum ActionKind {
        None,
        Settle,
        WithdrawStake,
        RequestExit,
        CompleteExit
    }

    // ---------------------------------------------------------------------------------------------- events

    event AutoSettleSet(address indexed member, bool enabled, uint64 since);
    /// @dev The member had opted in to auto-settle: `amount` was taken from its free stake and the member stays Active.
    event AutoSettled(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount);

    /// @dev `signer` (address(0) = the member's own key only) is the voucher key from `fromEpoch` on.
    event VoucherSignerScheduled(address indexed member, address indexed signer, uint64 fromEpoch);
    /// @dev A relayer submitted an action for `member` and took `fee` from its free stake.
    event RelayerFeePaid(address indexed member, address indexed relayer, ActionKind kind, uint256 fee);

    event ExitRequested(address indexed member, uint64 epoch);
    event ExitCancelled(address indexed member);
    /// @dev `amount` went to the member, `fee` to the relayer that submitted the exit (0 for a direct call).
    event ExitCompleted(address indexed member, uint256 amount, uint256 fee);

    event LossRepaid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount, address payer);
    event Reactivated(address indexed member, uint256 freshStake, uint256 stake);

    // ---------------------------------------------------------------------------------------------- errors

    error ActionExpired();
    error BadNonce();
    error BadAction(); // wrong kind for the function
    error FeeTooHigh(); // fee above the signed maxFee
    error FeeUnavailable(); // the free stake cannot pay the fee, nothing is taken
    error Exiting(); // an exit is already requested
    error NotExiting();
    error ExitEpochNotFinal(); // the epoch of the request is not Final yet
    error DebtOpen(); // exposure above zero
    error ClaimsOpen(); // unpaid incoming edges
    error LossOpen(); // a loss that was never repaid
    error NotSuspended();
    error StakeTooLow(); // the stake after the fresh stake is below the amount that was defaulted
    error NothingToRepay();

    // ---------------------------------------------------------------------------------------------- auto-settle

    /// @notice A member opts in or out of auto-settle. The opt-in only counts for an epoch when it was set before the
    /// Payment phase of that epoch started (see `autoSettleCounts`). Turning it on again resets the date.
    function setAutoSettle(bool enabled) external;
    /// @notice Timestamp of the member's current opt-in to auto-settle, 0 when it is off.
    function autoSettleSince(address member) external view returns (uint64);
    /// @notice true when the member's opt-in was set at or before the start of `epoch`'s Payment phase.
    function autoSettleCounts(address member, uint64 epoch) external view returns (bool);

    // ---------------------------------------------------------------------------------------------- voucher key

    /// @notice A member names a delegate key that can sign vouchers for it, and nothing else (no stake, no payment, no
    /// exit). It applies from the next epoch; until then the old delegate stays valid. address(0) removes the delegate.
    /// The member's own key always stays valid for vouchers. What a leaked delegate key can sign is bounded by the
    /// member's headroom (limit minus exposure), like any voucher.
    function setVoucherSigner(address signer) external;
    /// @notice The delegate key that is valid for vouchers of `epoch` (address(0) = none).
    function voucherSignerAt(address member, uint64 epoch) external view returns (address);
    /// @notice The delegate key that is valid now.
    function voucherSignerOf(address member) external view returns (address);
    /// @notice The key scheduled by the last `setVoucherSigner` and the epoch it starts (0 = nothing scheduled).
    function pendingVoucherSigner(address member) external view returns (address signer, uint64 fromEpoch);

    // ---------------------------------------------------------------------------------------------- relayer actions

    /// @notice A relayer submits an action the member signed. `fee` goes to the caller, at most `a.maxFee`, from the
    /// member's free stake: what stays must still cover the member's open exposure like after `withdrawStake`. When it
    /// cannot, the call reverts with `FeeUnavailable` and nothing moves. maxFee 0 means no fee at all.
    function settleFor(Action calldata a, bytes calldata signature, uint256 fee) external returns (uint256 amount);
    function withdrawStakeFor(Action calldata a, bytes calldata signature, uint256 fee) external;
    function requestExitFor(Action calldata a, bytes calldata signature, uint256 fee) external;
    function completeExitFor(Action calldata a, bytes calldata signature, uint256 fee) external returns (uint256 amount);
    function actionNonceOf(address member) external view returns (uint256);
    function actionDigest(Action calldata a) external view returns (bytes32);

    // ---------------------------------------------------------------------------------------------- exit

    /// @notice The member stops taking part: from now no voucher with it as debtor or creditor is accepted and
    /// `isMember` is false. Its stake stays at work until `completeExit`. The epoch of the request is `exitEpochOf`.
    function requestExit() external;
    /// @notice Takes back a requested exit (before `completeExit`).
    function cancelExit() external;
    /// @notice Pays out the whole stake and removes the membership. Refused until the epoch of the request is Final
    /// and the member has no exposure (`DebtOpen`), no unpaid incoming edge (`ClaimsOpen`) and no unrepaid loss
    /// (`LossOpen`).
    function completeExit() external returns (uint256 amount);
    function exitEpochOf(address member) external view returns (uint64);
    /// @notice true when `completeExit` would succeed now.
    function canCompleteExit(address member) external view returns (bool);
    /// @notice Sum of what other members still owe the member (unpaid, uncleared incoming edges).
    function claimsOf(address member) external view returns (uint256);

    // ---------------------------------------------------------------------------------------------- reactivation

    /// @notice Anyone may pay the unrepaid loss of `debtor` toward `creditor` for `epoch` (the payer pays the creditor
    /// directly). Needs allowance for the payer.
    function repayLoss(uint64 epoch, address debtor, address creditor) external returns (uint256 amount);
    /// @notice A Suspended member comes back Active: it has no exposure and no unrepaid loss, and its stake after
    /// `freshStake` is at least `defaultedOf(member)`. Its settled history is reset, so the credit limit starts from the
    /// bottom (stake * limitBps only).
    function reactivate(uint256 freshStake) external;
    /// @notice Loss of a defaulted edge that was not repaid yet.
    function lossOwedOf(address member) external view returns (uint256);
    function lossRepaid(uint64 epoch, address debtor, address creditor) external view returns (uint256);
    /// @notice Sum of the edges the member defaulted on since it last was Active (what the new stake must reach).
    function defaultedOf(address member) external view returns (uint256);
}
