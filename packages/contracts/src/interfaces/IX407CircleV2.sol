// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IX407Circle} from "./IX407Circle.sol";

/// @title IX407CircleV2
/// @notice The circle with opt-in auto-settle. Everything of `IX407Circle` is unchanged (same Voucher, same domain);
/// this adds the opt-in and changes one behaviour of `settleFromStake`.
interface IX407CircleV2 is IX407Circle {
    event AutoSettleSet(address indexed member, bool enabled, uint64 since);
    /// @dev The member had opted in to auto-settle: `amount` was taken from its free stake and the member stays Active.
    event AutoSettled(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount);

    /// @notice A member opts in or out of auto-settle. The opt-in only counts for an epoch when it was set before the
    /// Payment phase of that epoch started (see `autoSettleCounts`). Turning it on again resets the date.
    function setAutoSettle(bool enabled) external;
    /// @notice Timestamp of the member's current opt-in to auto-settle, 0 when it is off.
    function autoSettleSince(address member) external view returns (uint64);
    /// @notice true when the member's opt-in was set at or before the start of `epoch`'s Payment phase.
    function autoSettleCounts(address member, uint64 epoch) external view returns (bool);
}
