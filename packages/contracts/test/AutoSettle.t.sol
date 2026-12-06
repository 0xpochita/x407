// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407CircleV2} from "../src/X407CircleV2.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";
import {MockUSD} from "../src/MockUSD.sol";

contract AutoSettleTest is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;

    MockUSD internal usd;
    X407CircleV2 internal c;
    uint256 internal ka = 0xA11CE; // debtor
    uint256 internal kb = 0xB0B; // creditor
    uint256 internal kd = 0xD0D; // second creditor
    address internal a;
    address internal b;
    address internal d;

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = _circle(8000);
        a = vm.addr(ka);
        b = vm.addr(kb);
        d = vm.addr(kd);
        _join(c, a);
        _join(c, b);
        _join(c, d);
    }

    function _circle(uint16 limit) internal returns (X407CircleV2 g) {
        g = new X407CircleV2(address(usd), IX407Circle.Params({limitBps: limit, growthBps: 1000, feeBps: 0, cap: 100_000 * U}), EPOCH, CLEARING, PAYMENT, address(0));
    }

    function _join(X407CircleV2 g, address who) internal {
        usd.faucet(who, 5000 * U);
        vm.startPrank(who);
        usd.approve(address(g), type(uint256).max);
        g.join(1000 * U);
        vm.stopPrank();
    }

    function _vouch(X407CircleV2 g, uint256 key, address creditor, uint256 cumulative) internal {
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: g.currentEpoch(), debtor: vm.addr(key), creditor: creditor, cumulative: cumulative, nonce: 1});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, g.voucherDigest(v));
        g.registerVoucher(v, abi.encodePacked(r, s, vv));
    }

    function _paymentStart(X407CircleV2 g) internal view returns (uint256) {
        return g.epochStart(1) + EPOCH + CLEARING;
    }

    function _final(X407CircleV2 g) internal {
        vm.warp(g.epochStart(1) + EPOCH + CLEARING + PAYMENT);
    }

    function test_optInInTimeCoversInFullAndStaysActive() public {
        vm.prank(a);
        c.setAutoSettle(true);
        _vouch(c, ka, b, 300 * U);
        _final(c);
        uint256 before = usd.balanceOf(b);
        vm.expectEmit(true, true, true, true);
        emit IX407CircleV2.AutoSettled(1, a, b, 300 * U);
        assertEq(c.settleFromStake(1, a, b), 300 * U);
        assertEq(usd.balanceOf(b) - before, 300 * U, "creditor paid in full");
        assertEq(c.stakeOf(a), 700 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active), "stays Active");
        assertEq(c.settledHistoryOf(a), 0, "only cash raises the history");
        assertEq(c.lossOf(1, a, b), 0);
        assertEq(c.exposure(a), 0);
        assertEq(c.creditLimit(a), 560 * U, "the limit follows the smaller stake");
    }

    function test_withoutOptInTheMemberIsSuspendedAsBefore() public {
        _vouch(c, ka, b, 300 * U);
        _final(c);
        c.settleFromStake(1, a, b);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        assertEq(c.creditLimit(a), 0);
        assertEq(c.stakeOf(a), 700 * U);
    }

    function test_optInAfterThePaymentPhaseStartedDoesNotCount() public {
        _vouch(c, ka, b, 300 * U);
        vm.warp(_paymentStart(c) + 1);
        vm.prank(a);
        c.setAutoSettle(true);
        assertFalse(c.autoSettleCounts(a, 1));
        assertTrue(c.autoSettleCounts(a, 2), "it counts for the next epoch");
        _final(c);
        c.settleFromStake(1, a, b);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
    }

    function test_optInExactlyAtTheStartOfPaymentCounts() public {
        _vouch(c, ka, b, 300 * U);
        vm.warp(_paymentStart(c));
        vm.prank(a);
        c.setAutoSettle(true);
        assertTrue(c.autoSettleCounts(a, 1));
        _final(c);
        c.settleFromStake(1, a, b);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
    }

    function test_optOutBeforeFinalRestoresTheOldBehaviour() public {
        vm.startPrank(a);
        c.setAutoSettle(true);
        assertGt(c.autoSettleSince(a), 0);
        c.setAutoSettle(false);
        vm.stopPrank();
        assertEq(c.autoSettleSince(a), 0);
        _vouch(c, ka, b, 300 * U);
        _final(c);
        c.settleFromStake(1, a, b);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
    }

    function test_onlyMembersCanOptIn() public {
        vm.prank(address(0xBAD));
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.setAutoSettle(true);
    }

    function test_cashStillWorksAndRaisesTheHistory() public {
        vm.prank(a);
        c.setAutoSettle(true);
        _vouch(c, ka, b, 300 * U);
        vm.warp(_paymentStart(c));
        vm.prank(a);
        c.settle(1, b);
        assertEq(c.settledHistoryOf(a), 300 * U);
        _final(c);
        vm.expectRevert(IX407Circle.NothingToSettle.selector);
        c.settleFromStake(1, a, b);
    }

    function test_onlyTheRemainderAfterClearingIsCovered() public {
        // a -> b 300, b -> a 100: a two-party cycle clears 100, a owes 200 in the end
        _vouch(c, ka, b, 300 * U);
        _vouch(c, kb, a, 100 * U);
        vm.prank(a);
        c.setAutoSettle(true);
        vm.warp(c.epochStart(1) + EPOCH);
        address[] memory cyc = new address[](2);
        cyc[0] = a;
        cyc[1] = b;
        c.clearCycle(1, cyc);
        _final(c);
        assertEq(c.settleFromStake(1, a, b), 200 * U);
        assertEq(c.stakeOf(a), 800 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
    }

    function test_twoEdgesAreCoveredOneByOneWhileTheStakeStaysAboveTheExposure() public {
        vm.prank(a);
        c.setAutoSettle(true);
        _vouch(c, ka, b, 400 * U);
        _vouch(c, ka, d, 400 * U);
        _final(c);
        c.settleFromStake(1, a, b); // stake 1000 >= 400 + exposure 400 left
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
        c.settleFromStake(1, a, d); // stake 600 >= 400 + 0
        assertEq(c.stakeOf(a), 200 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
        assertEq(c.exposure(a), 0);
    }

    function test_whenTheFreeStakeIsTooSmallTheOldWaterfallApplies() public {
        // a 200% circle: a owes 1500 with a stake of 1000, so the stake cannot cover it and auto-settle gives way
        X407CircleV2 wide = _circle(20_000);
        _join(wide, a);
        _join(wide, b);
        vm.prank(a);
        wide.setAutoSettle(true);
        _vouch(wide, ka, b, 1500 * U);
        _final(wide);
        wide.settleFromStake(1, a, b);
        assertEq(uint8(wide.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        assertEq(wide.lossOf(1, a, b), 500 * U);
        assertEq(wide.stakeOf(a), 0);
    }

    function test_overcommittedMemberCannotSpendStakeThatBacksOtherEdges() public {
        // 200% circle: two edges of 700 against a stake of 1000. Covering one edge in full would leave 300 for the other
        // 700, so auto-settle does not apply and the normal waterfall runs (stake first, then a suspension).
        X407CircleV2 wide = _circle(20_000);
        _join(wide, a);
        _join(wide, b);
        _join(wide, d);
        vm.prank(a);
        wide.setAutoSettle(true);
        _vouch(wide, ka, b, 700 * U);
        _vouch(wide, ka, d, 700 * U);
        _final(wide);
        wide.settleFromStake(1, a, b);
        assertEq(uint8(wide.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        assertEq(wide.lossOf(1, a, b), 0, "the first creditor is still made whole from the stake");
        assertEq(wide.stakeOf(a), 300 * U);
    }

    function testFuzz_autoSettleNeverCreatesALossAndConservesTokens(uint96 amt) public {
        uint256 amount = bound(amt, 1, 800 * U);
        vm.prank(a);
        c.setAutoSettle(true);
        _vouch(c, ka, b, amount);
        _final(c);
        uint256 total = usd.balanceOf(address(c));
        uint256 got = c.settleFromStake(1, a, b);
        assertEq(got, amount);
        assertEq(c.lossOf(1, a, b), 0);
        assertEq(usd.balanceOf(address(c)), total - amount);
        assertEq(c.stakeOf(a), 1000 * U - amount);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
    }
}
