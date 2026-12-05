// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ClearingRules} from "../src/ClearingRules.sol";

contract ClearingRulesTest is Test {
    function _addrs(uint256 n) internal pure returns (address[] memory r) {
        r = new address[](n);
        for (uint256 i = 0; i < n; ++i) r[i] = address(uint160(0x100 + i));
    }

    function test_wellFormedSizes() public pure {
        assertFalse(ClearingRules.isWellFormed(_addrs(0)));
        assertFalse(ClearingRules.isWellFormed(_addrs(1)));
        assertTrue(ClearingRules.isWellFormed(_addrs(2)));
        assertTrue(ClearingRules.isWellFormed(_addrs(8)));
        assertFalse(ClearingRules.isWellFormed(_addrs(9)));
    }

    function test_duplicatesAndZeroAreRejected() public pure {
        address[] memory c = _addrs(4);
        c[3] = c[1];
        assertFalse(ClearingRules.isWellFormed(c));
        c = _addrs(3);
        c[0] = address(0);
        assertFalse(ClearingRules.isWellFormed(c));
    }

    function test_clearableAmountIsTheMinimum() public pure {
        uint256[] memory e = new uint256[](3);
        e[0] = 100;
        e[1] = 90;
        e[2] = 80;
        assertEq(ClearingRules.clearableAmount(e), 80);
        e[1] = 0;
        assertEq(ClearingRules.clearableAmount(e), 0);
        assertEq(ClearingRules.clearableAmount(new uint256[](0)), 0);
    }

    function testFuzz_minimumIsNeverAboveAnyEdge(uint128 a, uint128 b, uint128 c) public pure {
        uint256[] memory e = new uint256[](3);
        e[0] = a;
        e[1] = b;
        e[2] = c;
        uint256 m = ClearingRules.clearableAmount(e);
        assertLe(m, a);
        assertLe(m, b);
        assertLe(m, c);
        assertTrue(m == a || m == b || m == c);
    }

    function testFuzz_creditLimit(uint128 stake, uint16 bps, uint128 history, uint16 growth, uint128 cap) public pure {
        uint256 raw = (uint256(stake) * bps) / 10_000 + (uint256(history) * growth) / 10_000;
        uint256 got = ClearingRules.creditLimit(stake, bps, history, growth, cap);
        assertEq(got, raw < cap ? raw : cap);
        assertLe(got, cap);
    }

    function test_clearingFee() public pure {
        assertEq(ClearingRules.clearingFee(80_000_000, 100), 800_000);
        assertEq(ClearingRules.clearingFee(80_000_000, 0), 0);
        assertEq(ClearingRules.clearingFee(99, 100), 0);
    }
}
