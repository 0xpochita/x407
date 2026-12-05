// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ClearingRules
/// @notice Pure rules of cycle clearing. A cycle `c` is closed: `c[i]` owes `c[i + 1]` and `c[last]` owes `c[0]`.
/// Clearing removes the same amount from every edge of the cycle, so no member's net position changes while every
/// member's gross debt (and the cash to move) falls.
library ClearingRules {
    uint256 internal constant MIN_CYCLE = 2;
    uint256 internal constant MAX_CYCLE = 8;

    /// @notice A cycle needs 2..8 distinct, non-zero members. Membership is checked by the circle.
    function isWellFormed(address[] memory c) internal pure returns (bool) {
        uint256 n = c.length;
        if (n < MIN_CYCLE || n > MAX_CYCLE) return false;
        for (uint256 i = 0; i < n; ++i) {
            if (c[i] == address(0)) return false;
            for (uint256 j = i + 1; j < n; ++j) {
                if (c[i] == c[j]) return false;
            }
        }
        return true;
    }

    /// @notice The amount a cycle can clear: the smallest remaining edge. Zero when any edge is empty.
    function clearableAmount(uint256[] memory remainingEdges) internal pure returns (uint256 amount) {
        if (remainingEdges.length == 0) return 0;
        amount = remainingEdges[0];
        for (uint256 i = 1; i < remainingEdges.length; ++i) {
            if (remainingEdges[i] < amount) amount = remainingEdges[i];
        }
    }

    /// @notice Credit limit: `min(cap, stake * limitBps / 10_000 + settledHistory * growthBps / 10_000)`.
    /// Only cash that was really paid counts as history, cleared value does not.
    function creditLimit(uint256 stake, uint16 limitBps, uint256 settledHistory, uint16 growthBps, uint256 cap)
        internal
        pure
        returns (uint256)
    {
        uint256 raw = (stake * limitBps) / 10_000 + (settledHistory * growthBps) / 10_000;
        return raw < cap ? raw : cap;
    }

    /// @notice Fee on a cleared amount, in token units.
    function clearingFee(uint256 amount, uint16 feeBps) internal pure returns (uint256) {
        return (amount * feeBps) / 10_000;
    }
}
