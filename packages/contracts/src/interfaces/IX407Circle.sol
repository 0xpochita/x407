// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IX407Circle
/// @notice Public interface of the x407 circle: staked membership, cumulative EIP-712 vouchers, open multilateral
/// cycle clearing, per-edge settlement, and a loss waterfall (stake, then reserve fund, then a haircut of the creditor).
///
/// Time is derived from `block.timestamp`, no keeper transaction is needed to move an epoch forward. Epoch `e` (first
/// epoch = 1) runs from `genesis + (e - 1) * epochLength`:
///   Open      [start, start + epochLength)                       vouchers are registered
///   Clearing  [.., + clearingWindow)                             anyone submits cycles
///   Payment   [.., + paymentWindow)                              debtors pay the remaining edges
///   Final     afterwards                                         unpaid edges are taken from the debtor's stake
interface IX407Circle {
    /// @notice Cumulative debt signed by the debtor (EIP-712 domain: name "X407", version "1", chainId 296,
    /// verifyingContract = this circle).
    /// Typehash string: `Voucher(uint64 epoch,address debtor,address creditor,uint256 cumulative,uint64 nonce)`.
    struct Voucher {
        uint64 epoch; // epoch in phase Open
        address debtor; // signer
        address creditor;
        uint256 cumulative; // total debtor -> creditor in this epoch, token units (6 decimals)
        uint64 nonce; // strictly increasing per (epoch, debtor, creditor)
    }

    enum Phase {
        NotStarted,
        Open,
        Clearing,
        Payment,
        Final
    }

    /// @dev Pending: staked but not yet admitted (gated circle). Suspended: defaulted, credit limit 0, cannot sign new vouchers.
    enum Status {
        None,
        Pending,
        Active,
        Suspended
    }

    struct Edge {
        uint256 cumulative; // latest signed total
        uint256 cleared; // removed by cycle clearing
        uint256 paid; // paid by the debtor or taken from the stake / reserve
        uint64 nonce;
    }

    /// @notice Risk parameters. Changes by the owner take effect from the next epoch (`setParams`).
    /// creditLimit = min(cap, stake * limitBps / 10_000 + settledHistory * growthBps / 10_000)
    struct Params {
        uint16 limitBps; // 1..20_000
        uint16 growthBps; // 0..10_000, growth of the limit per unit of cash settled in the past
        uint16 feeBps; // 0..100, fee on the value cleared, taken from each cycle member's stake into the reserve fund
        uint256 cap; // absolute ceiling of any credit limit, token units
    }

    // ---- events ----
    event Joined(address indexed member, uint256 stake);
    event Admitted(address indexed member);
    event JoinCancelled(address indexed member, uint256 amount);
    event StakeAdded(address indexed member, uint256 amount, uint256 stake);
    event StakeWithdrawn(address indexed member, uint256 amount, uint256 stake);
    event VoucherRegistered(
        uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase
    );
    /// @dev `members[i]` owes `members[i + 1]` and the last owes the first; every edge was reduced by `amount`.
    event CycleCleared(uint64 indexed epoch, address indexed solver, address[] members, uint256 amount);
    event ReserveFunded(uint64 indexed epoch, address indexed member, uint256 fee);
    event Paid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount);
    /// @dev `amount` was taken from the stake; `shortfall` is what neither stake nor reserve covered (loss of the creditor).
    event Slashed(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount, uint256 shortfall);
    event ReserveUsed(uint64 indexed epoch, address indexed creditor, uint256 amount);
    event Suspended(address indexed member);
    event ParamsScheduled(uint64 indexed fromEpoch, Params params);

    // ---- errors ----
    error NotMember();
    error AlreadyMember();
    error BadAmount();
    error BadSignature();
    error WrongPhase();
    error StaleVoucher(); // cumulative or nonce not higher than the stored one
    error OverLimit(); // exposure would exceed the credit limit
    error BadCycle(); // length, duplicate, non-member
    error EmptyEdge(); // a cycle edge has nothing left to clear
    error NothingToSettle();
    error StakeLocked(); // withdrawal would leave the exposure above the limit
    error NotOwner();
    error NotPending();
    error SuspendedMember();
    error BadParams();

    // ---- membership ----
    /// @notice Open circle (`owner() == address(0)`): the caller becomes a member. Gated circle: the stake is held
    /// until the owner admits the applicant.
    function join(uint256 stakeAmount) external;
    function admit(address applicant) external;
    function cancelJoin() external;
    function addStake(uint256 amount) external;
    function withdrawStake(uint256 amount) external;

    // ---- governance (owner; owner can be a TimelockController, it can never move pool funds) ----
    /// @notice Schedules new parameters from the next epoch. Ranges are checked here (see `Params`).
    function setParams(Params calldata p) external;

    // ---- vouchers ----
    /// @notice Anyone may submit a voucher the debtor signed (typically the creditor). Debtor must be Active.
    function registerVoucher(Voucher calldata v, bytes calldata signature) external;

    // ---- clearing ----
    /// @notice Clears a closed cycle: `cycle[i]` owes `cycle[i + 1]`, the last owes the first. Every edge is reduced
    /// by the smallest remaining edge. Callable by anyone in phase Clearing. Returns the amount cleared.
    function clearCycle(uint64 epoch, address[] calldata cycle) external returns (uint256 amount);

    // ---- settlement ----
    /// @notice The debtor pays `remaining(epoch, msg.sender, creditor)` in cash to the creditor (needs allowance).
    /// Cash paid raises the debtor's `settledHistory`, which grows its credit limit; clearing does not.
    function settle(uint64 epoch, address creditor) external returns (uint256 amount);
    /// @notice After phase Final: covers the unpaid remainder of an edge from the debtor's stake, then the reserve
    /// fund; what is still missing is a loss of the creditor (`lossOf`). The debtor becomes Suspended.
    /// Returns what was paid to the creditor.
    function settleFromStake(uint64 epoch, address debtor, address creditor) external returns (uint256 amount);

    // ---- views ----
    function token() external view returns (address);
    function owner() external view returns (address);
    function genesis() external view returns (uint64);
    function epochLength() external view returns (uint64);
    function clearingWindow() external view returns (uint64);
    function paymentWindow() external view returns (uint64);
    function params() external view returns (Params memory);
    function pendingParams() external view returns (Params memory p, uint64 fromEpoch);
    function limitBps() external view returns (uint16);
    function currentEpoch() external view returns (uint64);
    function phaseOf(uint64 epoch) external view returns (Phase);
    function epochStart(uint64 epoch) external view returns (uint64);
    function statusOf(address member) external view returns (Status);
    function stakeOf(address member) external view returns (uint256);
    function pendingStakeOf(address applicant) external view returns (uint256);
    /// @notice true for Active and Suspended members.
    function isMember(address member) external view returns (bool);
    function creditLimit(address member) external view returns (uint256);
    /// @notice Sum of what the member still owes in unsettled epochs.
    function exposure(address member) external view returns (uint256);
    function headroom(address member) external view returns (uint256);
    /// @notice Cash the member paid as a debtor in `settle`, all epochs.
    function settledHistoryOf(address member) external view returns (uint256);
    function reserveFund() external view returns (uint256);
    function edge(uint64 epoch, address debtor, address creditor) external view returns (Edge memory);
    /// @notice cumulative - cleared - paid
    function remaining(uint64 epoch, address debtor, address creditor) external view returns (uint256);
    /// @notice Part of an edge that neither stake nor reserve covered.
    function lossOf(uint64 epoch, address debtor, address creditor) external view returns (uint256);
    /// @notice Remaining incoming minus remaining outgoing edges of a member in an epoch. Clearing never changes it.
    function netPositionOf(uint64 epoch, address member) external view returns (int256);
    function memberCount() external view returns (uint256);
    function memberAt(uint256 index) external view returns (address);
    function voucherDigest(Voucher calldata v) external view returns (bytes32);
}
