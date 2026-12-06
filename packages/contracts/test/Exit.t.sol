// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CircleV2Base} from "./CircleV2Base.sol";
import {X407CircleV2} from "../src/X407CircleV2.sol";
import {X407Deals} from "../src/X407Deals.sol";
import {IX407Deals} from "../src/interfaces/IX407Deals.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";

contract ExitTest is CircleV2Base {
    function test_exitHappyPathPaysTheWholeStake() public {
        vm.expectEmit(true, false, false, true);
        emit IX407CircleV2.ExitRequested(a, 1);
        vm.prank(a);
        c.requestExit();
        assertEq(c.exitEpochOf(a), 1);
        assertFalse(c.isMember(a), "an exiting member is no member for the other contracts");
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active), "still staked");

        vm.prank(a);
        vm.expectRevert(IX407CircleV2.ExitEpochNotFinal.selector);
        c.completeExit();
        assertFalse(c.canCompleteExit(a));

        _toFinal(1);
        assertTrue(c.canCompleteExit(a));
        uint256 before = usd.balanceOf(a);
        vm.expectEmit(true, false, false, true);
        emit IX407CircleV2.ExitCompleted(a, 1000 * U, 0);
        vm.prank(a);
        assertEq(c.completeExit(), 1000 * U);
        assertEq(usd.balanceOf(a) - before, 1000 * U);
        assertEq(c.stakeOf(a), 0);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.None));
        assertEq(c.exitEpochOf(a), 0);
        assertFalse(c.isMember(a));
    }

    function test_aReturningMemberIsListedOnce() public {
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        vm.prank(a);
        c.completeExit();
        assertEq(c.memberCount(), 3, "the address stays in the list");
        vm.prank(a);
        c.join(500 * U);
        assertEq(c.memberCount(), 3, "not listed twice");
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.Active));
        assertEq(c.stakeOf(a), 500 * U);
    }

    function test_anExitingMemberTakesNoNewDebtOrCredit() public {
        vm.prank(a);
        c.requestExit();
        vm.expectRevert(IX407Circle.NotMember.selector); // b signs toward the exiting a
        this.vouchExt(kb, b, a, 10 * U);
        vm.expectRevert(IX407CircleV2.Exiting.selector); // a signs toward b
        this.vouchExt(ka, a, b, 10 * U);
        vm.startPrank(a);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.addStake(1);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.withdrawStake(1);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.setAutoSettle(true);
        vm.expectRevert(IX407CircleV2.Exiting.selector);
        c.requestExit();
        vm.stopPrank();
    }

    function vouchExt(uint256 key, address debtor, address creditor, uint256 cumulative) external {
        _vouchAs(key, debtor, creditor, cumulative, 1);
    }

    function test_anExitingMemberOpensNoNewDeal() public {
        X407Deals deals = new X407Deals(address(c), address(this));
        vm.prank(a);
        usd.approve(address(deals), type(uint256).max);
        vm.prank(a);
        deals.open(b, keccak256("terms"), 10 * U, uint64(block.timestamp + 1 days), 300); // fine before the exit
        vm.prank(a);
        c.requestExit();
        vm.prank(a);
        vm.expectRevert(IX407Deals.NotMember.selector);
        deals.open(b, keccak256("terms 2"), 10 * U, uint64(block.timestamp + 1 days), 300);
        vm.prank(b);
        vm.expectRevert(IX407Deals.NotMember.selector); // nor can the counterparty open one toward it
        deals.open(a, keccak256("terms 3"), 10 * U, uint64(block.timestamp + 1 days), 300);
    }

    function test_exitRefusedWhileThereIsDebtOrAClaim() public {
        _vouch(ka, b, 300 * U); // a owes b
        vm.prank(a);
        c.requestExit();
        vm.prank(b);
        c.requestExit();
        assertEq(c.claimsOf(b), 300 * U);
        _toFinal(1);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.DebtOpen.selector);
        c.completeExit();
        vm.prank(b);
        vm.expectRevert(IX407CircleV2.ClaimsOpen.selector);
        c.completeExit();
        assertFalse(c.canCompleteExit(a));
        assertFalse(c.canCompleteExit(b));

        vm.prank(a);
        c.settle(1, b); // cash, still allowed in Final
        assertEq(c.claimsOf(b), 0);
        vm.prank(a);
        c.completeExit();
        vm.prank(b);
        c.completeExit();
        assertEq(c.stakeOf(a) + c.stakeOf(b), 0);
    }

    function test_debtThatIsNeverPaidIsCoveredFromTheStakeBeforeTheExit() public {
        _vouch(ka, b, 300 * U);
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        c.settleFromStake(1, a, b); // anyone closes the edge from the stake: a is Suspended with 700 left
        assertEq(c.exposure(a), 0);
        vm.prank(a);
        assertEq(c.completeExit(), 700 * U);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.None));
    }

    function test_clearedCycleFreesTheExitOfEveryMember() public {
        _vouchAs(ka, a, b, 100 * U, 1);
        _vouchAs(kb, b, d, 100 * U, 1);
        _vouchAs(kd, d, a, 100 * U, 1);
        vm.prank(a);
        c.requestExit(); // a leaves while its edges are still to be cleared
        vm.warp(START + EPOCH); // Clearing
        address[] memory cycle = new address[](3);
        cycle[0] = a;
        cycle[1] = b;
        cycle[2] = d;
        c.clearCycle(1, cycle); // an exiting member can still be cleared: it only lowers its debts
        assertEq(c.exposure(a), 0);
        assertEq(c.claimsOf(a), 0);
        assertEq(c.claimsOf(b), 0);
        _toFinal(1);
        vm.prank(a);
        assertEq(c.completeExit(), 1000 * U);
    }

    function test_lossMustBeRepaidBeforeTheExit() public {
        c = _circle(20_000);
        _join(c, a);
        _join(c, b);
        _vouch(ka, b, 1500 * U);
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        c.settleFromStake(1, a, b); // stake 1000 pays, 500 is the creditor's loss
        assertEq(c.lossOwedOf(a), 500 * U);
        assertEq(c.exposure(a), 0);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.LossOpen.selector);
        c.completeExit();
        vm.prank(a);
        c.repayLoss(1, a, b);
        vm.prank(a);
        assertEq(c.completeExit(), 0, "nothing left to pay out");
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.None));
        assertEq(c.settledHistoryOf(a), 0);
    }

    function test_cancelExitRestoresTheMembership() public {
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.NotExiting.selector);
        c.cancelExit();
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.NotExiting.selector);
        c.completeExit();
        vm.prank(a);
        c.requestExit();
        vm.expectEmit(true, false, false, true);
        emit IX407CircleV2.ExitCancelled(a);
        vm.prank(a);
        c.cancelExit();
        assertTrue(c.isMember(a));
        _vouch(ka, b, 10 * U);
        assertEq(c.exposure(a), 10 * U);
    }

    function test_onlyMembersRequestAnExit() public {
        vm.prank(vm.addr(0x57A9E6));
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.requestExit();
    }

    /// @dev The exit pays exactly the stake, whatever its size.
    function testFuzz_exitPaysExactlyTheStake(uint256 stake) public {
        stake = bound(stake, 1, 1_000_000_000 * U);
        address m = vm.addr(0xF1225);
        deal(address(usd), m, stake);
        vm.startPrank(m);
        usd.approve(address(c), type(uint256).max);
        c.join(stake);
        c.requestExit();
        vm.stopPrank();
        _toFinal(1);
        uint256 before = usd.balanceOf(m);
        vm.prank(m);
        assertEq(c.completeExit(), stake);
        assertEq(usd.balanceOf(m) - before, stake);
        assertEq(c.stakeOf(m), 0);
    }

    /// @dev The exit is possible exactly when the epoch of the request is Final, whenever the request was made.
    function testFuzz_exitOnlyAfterTheRequestEpochIsFinal(uint256 requestAt, uint256 tryAt) public {
        requestAt = bound(requestAt, START, START + 5 * EPOCH);
        vm.warp(requestAt);
        vm.prank(a);
        c.requestExit();
        uint64 e = c.exitEpochOf(a);
        tryAt = bound(tryAt, requestAt, requestAt + 4 * EPOCH);
        vm.warp(tryAt);
        bool final_ = c.phaseOf(e) == IX407Circle.Phase.Final;
        assertEq(c.canCompleteExit(a), final_);
        vm.prank(a);
        if (!final_) {
            vm.expectRevert(IX407CircleV2.ExitEpochNotFinal.selector);
            c.completeExit();
        } else {
            assertEq(c.completeExit(), 1000 * U);
        }
    }

    /// @dev A member with an open edge can never get its stake out before the edge is closed.
    function testFuzz_noExitWithOpenExposure(uint256 owed) public {
        owed = bound(owed, 1, 800 * U);
        _vouch(ka, b, owed);
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        vm.prank(a);
        vm.expectRevert(IX407CircleV2.DebtOpen.selector);
        c.completeExit();
        assertEq(c.stakeOf(a), 1000 * U);
    }
}
