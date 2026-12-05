// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IX407Circle
/// @notice Public interface of the x407 circle: staked membership, cumulative EIP-712 vouchers, open multilateral
/// cycle clearing, per-edge settlement and default from stake.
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

    struct Edge {
        uint256 cumulative; // latest signed total
        uint256 cleared; // removed by cycle clearing
        uint256 paid; // paid by the debtor or taken from the stake
        uint64 nonce;
    }

    // ---- events ----
    event Joined(address indexed member, uint256 stake);
    event StakeAdded(address indexed member, uint256 amount, uint256 stake);
    event StakeWithdrawn(address indexed member, uint256 amount, uint256 stake);
    event VoucherRegistered(
        uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase
    );
    /// @dev `members[i]` owes `members[i + 1]` and the last owes the first; every edge was reduced by `amount`.
    event CycleCleared(uint64 indexed epoch, address indexed solver, address[] members, uint256 amount);
    event Paid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount);
    /// @dev `shortfall` is what the stake could not cover (a loss for the creditor).
    event Slashed(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount, uint256 shortfall);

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

    // ---- membership ----
    function join(uint256 stakeAmount) external;
    function addStake(uint256 amount) external;
    function withdrawStake(uint256 amount) external;

    // ---- vouchers ----
    /// @notice Anyone may submit a voucher the debtor signed (typically the creditor).
    function registerVoucher(Voucher calldata v, bytes calldata signature) external;

    // ---- clearing ----
    /// @notice Clears a closed cycle: `cycle[i]` owes `cycle[i + 1]`, the last owes the first. Every edge is reduced
    /// by the smallest remaining edge. Callable by anyone in phase Clearing. Returns the amount cleared.
    function clearCycle(uint64 epoch, address[] calldata cycle) external returns (uint256 amount);

    // ---- settlement ----
    /// @notice The debtor pays `remaining(epoch, msg.sender, creditor)` to the creditor (needs token allowance).
    function settle(uint64 epoch, address creditor) external returns (uint256 amount);
    /// @notice After phase Final: takes the unpaid remainder of an edge from the debtor's stake and pays the creditor.
    function settleFromStake(uint64 epoch, address debtor, address creditor) external returns (uint256 amount);

    // ---- views ----
    function token() external view returns (address);
    function genesis() external view returns (uint64);
    function epochLength() external view returns (uint64);
    function clearingWindow() external view returns (uint64);
    function paymentWindow() external view returns (uint64);
    function limitBps() external view returns (uint16);
    function currentEpoch() external view returns (uint64);
    function phaseOf(uint64 epoch) external view returns (Phase);
    function epochStart(uint64 epoch) external view returns (uint64);
    function stakeOf(address member) external view returns (uint256);
    function isMember(address member) external view returns (bool);
    /// @notice stake * limitBps / 10_000
    function creditLimit(address member) external view returns (uint256);
    /// @notice Sum of what the member still owes in unsettled epochs.
    function exposure(address member) external view returns (uint256);
    function headroom(address member) external view returns (uint256);
    function edge(uint64 epoch, address debtor, address creditor) external view returns (Edge memory);
    /// @notice cumulative - cleared - paid
    function remaining(uint64 epoch, address debtor, address creditor) external view returns (uint256);
    function memberCount() external view returns (uint256);
    function memberAt(uint256 index) external view returns (address);
    function voucherDigest(Voucher calldata v) external view returns (bytes32);
}
