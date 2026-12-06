// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CircleV2Base} from "./CircleV2Base.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";

contract ReactivateTest is CircleV2Base {
    function setUp() public override {
        super.setUp();
        // limit = 2 * stake, so a member can owe more than its stake and a default leaves a loss
        c = _circle(20_000);
        _join(c, a);
        _join(c, b);
        _join(c, d);
    }

    function _defaultWithLoss() internal {
        _defaultAB(1500 * U); // stake 1000 pays, 500 is a loss of b
    }

    function test_defaultLeavesALossAndNoLimit() public {
        _defaultWithLoss();
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        assertEq(c.stakeOf(a), 0);
        assertEq(c.lossOf(1, a, b), 500 * U);
        assertEq(c.lossOwedOf(a), 500 * U);
        assertEq(c.defaultedOf(a), 1500 * U);
        assertEq(c.creditLimit(a), 0);
    }

    function test_reactivateAfterLossAndFreshStakeWithTheLimitFromTheBottom() public {
        _defaultWithLoss();
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.LossOpen.selector);
        c.reactivate(1500 * U);

        uint256 bBefore = usd.balanceOf(b);
        vm.expectEmit(true, true, true, true);
        emit IX407CircleV2.LossRepaid(1, a, b, 500 * U, a);
        vm.prank(a);
        assertEq(c.repayLoss(1, a, b), 500 * U);
        assertEq(usd.balanceOf(b) - bBefore, 500 * U, "the creditor is paid directly");
        assertEq(c.lossOwedOf(a), 0);
        assertEq(c.lossRepaid(1, a, b), 500 * U);

        vm.prank(a);
        vm.expectRevert(IX407CircleV2.StakeTooLow.selector);
        c.reactivate(1499 * U);
        vm.prank(a);
        vm.expectRevert(IX407Circle.BadAmount.selector);
        c.reactivate(0);

        vm.expectEmit(true, false, false, true);
        emit IX407CircleV2.Reactivated(a, 1500 * U, 1500 * U);
        vm.prank(a);
        c.reactivate(1500 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
        assertEq(c.stakeOf(a), 1500 * U);
        assertEq(c.defaultedOf(a), 0);
        assertEq(c.creditLimit(a), 3000 * U, "stake * limitBps only");
        assertTrue(c.isMember(a));
        // it can sign vouchers again
        _vouch(ka, b, 100 * U);
        assertEq(c.exposure(a), 100 * U);
    }

    function test_historyIsResetSoTheLimitStartsFromTheBottom() public {
        _vouch(ka, b, 300 * U);
        _toPayment(1);
        vm.prank(a);
        c.settle(1, b);
        assertEq(c.settledHistoryOf(a), 300 * U);
        assertEq(c.creditLimit(a), 2000 * U + 30 * U, "history raised the limit");
        // epoch 2 is Open now: a goes over its stake and defaults at Final
        _vouchAs(ka, a, b, 1500 * U, 1);
        _toFinal(2);
        c.settleFromStake(2, a, b);
        vm.prank(a);
        c.repayLoss(2, a, b);
        vm.prank(a);
        c.reactivate(1500 * U);
        assertEq(c.settledHistoryOf(a), 0);
        assertEq(c.creditLimit(a), 3000 * U, "no growth from the old history");
    }

    function test_reactivateRefusals() public {
        vm.prank(b);
        vm.expectRevert(IX407CircleV2.NotSuspended.selector);
        c.reactivate(1);
        vm.prank(vm.addr(0x57A9E6));
        vm.expectRevert(IX407CircleV2.NotSuspended.selector);
        c.reactivate(1);
    }

    function test_reactivateRefusedWithAnotherEdgeStillOpen() public {
        _vouch(ka, b, 1500 * U);
        _vouch(ka, d, 400 * U);
        _toFinal(1);
        c.settleFromStake(1, a, b); // suspended, 500 loss; the edge to d is still open
        vm.prank(a);
        c.repayLoss(1, a, b);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.DebtOpen.selector);
        c.reactivate(5000 * U);
        c.settleFromStake(1, a, d); // stake is gone: all 400 is a loss
        assertEq(c.lossOwedOf(a), 400 * U);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.LossOpen.selector);
        c.reactivate(5000 * U);
        vm.prank(a);
        c.repayLoss(1, a, d);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.StakeTooLow.selector); // 1900 was defaulted
        c.reactivate(1899 * U);
        vm.prank(a);
        c.reactivate(1900 * U);
        assertEq(c.stakeOf(a), 1900 * U);
    }

    function test_repayLossRefusals() public {
        vm.expectRevert(IX407CircleV2.NothingToRepay.selector);
        c.repayLoss(1, a, b);
        _defaultWithLoss();
        vm.prank(a);
        c.repayLoss(1, a, b);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.NothingToRepay.selector);
        c.repayLoss(1, a, b);
    }

    function test_anyoneMayRepayTheLossForTheDebtor() public {
        _defaultWithLoss();
        uint256 dBefore = usd.balanceOf(d);
        vm.expectEmit(true, true, true, true);
        emit IX407CircleV2.LossRepaid(1, a, b, 500 * U, d);
        vm.prank(d);
        c.repayLoss(1, a, b);
        assertEq(dBefore - usd.balanceOf(d), 500 * U);
        assertEq(c.lossOwedOf(a), 0);
    }

    function test_aSuspendedMemberWithoutLossNeedsOnlyTheFreshStake() public {
        c = _circle(8000);
        _join(c, a);
        _join(c, b);
        _defaultAB(300 * U); // covered from the stake: no loss, 700 left, still Suspended
        assertEq(c.lossOwedOf(a), 0);
        assertEq(c.stakeOf(a), 700 * U);
        assertEq(c.defaultedOf(a), 300 * U);
        vm.prank(a);
        c.reactivate(1); // 700 + 1 >= 300
        assertEq(c.stakeOf(a), 700 * U + 1);
        assertEq(c.creditLimit(a), (700 * U + 1) * 8000 / 10_000);
    }

    function test_noReactivationWhileAnExitIsRequested() public {
        _defaultWithLoss();
        vm.prank(a);
        c.repayLoss(1, a, b);
        vm.prank(a);
        c.requestExit();
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.Exiting.selector);
        c.reactivate(1500 * U);
        vm.prank(a);
        c.cancelExit();
        vm.prank(a);
        c.reactivate(1500 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
    }

    function test_aSuspendedMemberCanLeaveWithTheRestOfItsStakeAndNoHistory() public {
        c = _circle(8000);
        _join(c, a);
        _join(c, b);
        _vouch(ka, b, 100 * U);
        _toPayment(1);
        vm.prank(a);
        c.settle(1, b); // history 100
        _defaultAB2();
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        vm.prank(a);
        c.requestExit();
        uint64 e = c.exitEpochOf(a);
        vm.warp(c.epochStart(e) + EPOCH + CLEARING + PAYMENT);
        vm.prank(a);
        assertEq(c.completeExit(), 700 * U);
        assertEq(c.settledHistoryOf(a), 0, "a defaulted member does not keep its history by leaving");
        vm.prank(a);
        c.join(100 * U);
        assertEq(c.creditLimit(a), 80 * U, "back at the bottom");
    }

    function _defaultAB2() internal {
        // a owes b 300 in the epoch that is Open now and does not pay
        _vouchAs(ka, a, b, 300 * U, 1);
        uint64 e = c.currentEpoch();
        vm.warp(c.epochStart(e) + EPOCH + CLEARING + PAYMENT);
        c.settleFromStake(e, a, b);
    }

    /// @dev For any default size and fresh stake: reactivation works exactly when the stake reaches what was defaulted,
    /// and then the limit is stake * limitBps and nothing else.
    function testFuzz_reactivateNeedsTheDefaultedAmount(uint256 owed, uint256 fresh) public {
        owed = bound(owed, 1, 2000 * U);
        fresh = bound(fresh, 1, 4000 * U);
        _defaultAB(owed);
        if (c.lossOwedOf(a) != 0) {
            vm.prank(a);
            c.repayLoss(1, a, b);
        }
        uint256 left = c.stakeOf(a);
        assertEq(left, owed >= 1000 * U ? 0 : 1000 * U - owed);
        vm.prank(a);
        if (left + fresh < owed) {
            vm.expectRevert(IX407CircleV2.StakeTooLow.selector);
            c.reactivate(fresh);
            assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Suspended));
        } else {
            c.reactivate(fresh);
            assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
            assertEq(c.creditLimit(a), (left + fresh) * 20_000 / 10_000);
            assertEq(c.settledHistoryOf(a), 0);
            assertEq(c.defaultedOf(a), 0);
        }
    }
}
