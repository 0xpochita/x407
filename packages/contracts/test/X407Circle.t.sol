// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {MockUSD} from "../src/MockUSD.sol";

contract X407CircleTest is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;

    MockUSD internal usd;
    X407Circle internal c;

    uint256[4] internal keys = [uint256(0xA11CE), 0xB0B, 0xCA401, 0xDA7E];
    address internal a;
    address internal b;
    address internal d3;
    address internal d4;
    address internal outsider = address(0xBAD);

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = new X407Circle(address(usd), 8000, EPOCH, CLEARING, PAYMENT);
        a = vm.addr(keys[0]);
        b = vm.addr(keys[1]);
        d3 = vm.addr(keys[2]);
        d4 = vm.addr(keys[3]);
        address[4] memory ms = [a, b, d3, d4];
        for (uint256 i = 0; i < 4; ++i) {
            usd.faucet(ms[i], 5000 * U);
            vm.startPrank(ms[i]);
            usd.approve(address(c), type(uint256).max);
            c.join(1000 * U); // limit 800
            vm.stopPrank();
        }
    }

    // ------------------------------------------------------------------ helpers

    function _v(uint256 key, address creditor, uint256 cumulative, uint64 nonce) internal view returns (IX407Circle.Voucher memory v, bytes memory sig) {
        v = IX407Circle.Voucher({epoch: c.currentEpoch(), debtor: vm.addr(key), creditor: creditor, cumulative: cumulative, nonce: nonce});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, c.voucherDigest(v));
        sig = abi.encodePacked(r, s, vv);
    }

    function _reg(uint256 key, address creditor, uint256 cumulative, uint64 nonce) internal {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(key, creditor, cumulative, nonce);
        c.registerVoucher(v, sig);
    }

    /// @dev a owes b 100, b owes d3 90, d3 owes a 80 in epoch 1.
    function _ring() internal {
        _reg(keys[0], b, 100 * U, 1);
        _reg(keys[1], d3, 90 * U, 1);
        _reg(keys[2], a, 80 * U, 1);
    }

    function _toClearing() internal {
        vm.warp(c.epochStart(1) + EPOCH);
    }

    function _cycle3() internal view returns (address[] memory cyc) {
        cyc = new address[](3);
        cyc[0] = a;
        cyc[1] = b;
        cyc[2] = d3;
    }

    // ------------------------------------------------------------------ membership

    function test_joinSetsStakeAndLimit() public view {
        assertEq(c.stakeOf(a), 1000 * U);
        assertEq(c.creditLimit(a), 800 * U);
        assertEq(c.headroom(a), 800 * U);
        assertEq(c.memberCount(), 4);
        assertEq(c.memberAt(0), a);
        assertTrue(c.isMember(b));
    }

    function test_joinTwiceOrWithZeroReverts() public {
        vm.prank(a);
        vm.expectRevert(IX407Circle.AlreadyMember.selector);
        c.join(1);
        usd.faucet(outsider, 10 * U);
        vm.startPrank(outsider);
        usd.approve(address(c), type(uint256).max);
        vm.expectRevert(IX407Circle.BadAmount.selector);
        c.join(0);
        vm.stopPrank();
    }

    function test_addStakeRaisesLimit() public {
        vm.prank(a);
        c.addStake(500 * U);
        assertEq(c.creditLimit(a), 1200 * U);
        vm.prank(outsider);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.addStake(1);
    }

    function test_withdrawKeepsExposureCovered() public {
        _reg(keys[0], b, 400 * U, 1); // exposure 400 needs stake >= 500
        vm.prank(a);
        vm.expectRevert(IX407Circle.StakeLocked.selector);
        c.withdrawStake(501 * U);
        vm.prank(a);
        c.withdrawStake(500 * U);
        assertEq(c.stakeOf(a), 500 * U);
        assertEq(usd.balanceOf(a), 4500 * U);
    }

    // ------------------------------------------------------------------ vouchers

    function test_voucherRegistersAndTracksExposure() public {
        _reg(keys[0], b, 100 * U, 1);
        IX407Circle.Edge memory e = c.edge(1, a, b);
        assertEq(e.cumulative, 100 * U);
        assertEq(e.nonce, 1);
        assertEq(c.exposure(a), 100 * U);
        assertEq(c.remaining(1, a, b), 100 * U);
        _reg(keys[0], b, 150 * U, 2); // cumulative: only the increase counts
        assertEq(c.exposure(a), 150 * U);
        assertEq(c.headroom(a), 650 * U);
    }

    function test_voucherEmitsEvent() public {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], b, 100 * U, 1);
        vm.expectEmit(true, true, true, true);
        emit IX407Circle.VoucherRegistered(1, a, b, 100 * U, 1, 100 * U);
        c.registerVoucher(v, sig);
    }

    function test_voucherRejectsBadSignature() public {
        (IX407Circle.Voucher memory v,) = _v(keys[0], b, 100 * U, 1);
        (, bytes memory sig) = _v(keys[1], b, 100 * U, 1); // signed by b over a different digest
        vm.expectRevert(IX407Circle.BadSignature.selector);
        c.registerVoucher(v, sig);
    }

    function test_voucherRejectsTamperedAmount() public {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], b, 100 * U, 1);
        v.cumulative = 700 * U;
        vm.expectRevert(IX407Circle.BadSignature.selector);
        c.registerVoucher(v, sig);
    }

    function test_voucherRejectsStale() public {
        _reg(keys[0], b, 100 * U, 5);
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], b, 100 * U, 6); // same cumulative
        vm.expectRevert(IX407Circle.StaleVoucher.selector);
        c.registerVoucher(v, sig);
        (v, sig) = _v(keys[0], b, 200 * U, 5); // same nonce
        vm.expectRevert(IX407Circle.StaleVoucher.selector);
        c.registerVoucher(v, sig);
    }

    function test_voucherRejectsOverLimitAcrossCreditors() public {
        _reg(keys[0], b, 500 * U, 1);
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], d3, 301 * U, 1); // 500 + 301 > 800
        vm.expectRevert(IX407Circle.OverLimit.selector);
        c.registerVoucher(v, sig);
        _reg(keys[0], d3, 300 * U, 1); // exactly the limit
        assertEq(c.headroom(a), 0);
    }

    function test_voucherRejectsNonMemberAndSelf() public {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], outsider, 1 * U, 1);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.registerVoucher(v, sig);
        (v, sig) = _v(keys[0], a, 1 * U, 1);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.registerVoucher(v, sig);
    }

    function test_voucherOnlyInOpenPhaseOfCurrentEpoch() public {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], b, 100 * U, 1);
        v.epoch = 2; // future epoch
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.registerVoucher(v, sig);
        (v, sig) = _v(keys[0], b, 100 * U, 1);
        _toClearing(); // epoch 2 is now current, epoch 1 is closed
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.registerVoucher(v, sig);
    }

    function test_anyoneMaySubmitTheDebtorsVoucher() public {
        (IX407Circle.Voucher memory v, bytes memory sig) = _v(keys[0], b, 100 * U, 1);
        vm.prank(outsider);
        c.registerVoucher(v, sig);
        assertEq(c.remaining(1, a, b), 100 * U);
    }

    // ------------------------------------------------------------------ clearing

    function test_clearCycleReducesEveryEdgeByTheMinimum() public {
        _ring();
        _toClearing();
        assertEq(uint8(c.phaseOf(1)), uint8(IX407Circle.Phase.Clearing));
        vm.prank(outsider); // open solver
        uint256 amount = c.clearCycle(1, _cycle3());
        assertEq(amount, 80 * U);
        assertEq(c.remaining(1, a, b), 20 * U);
        assertEq(c.remaining(1, b, d3), 10 * U);
        assertEq(c.remaining(1, d3, a), 0);
        assertEq(c.exposure(a), 20 * U);
        assertEq(c.exposure(b), 10 * U);
        assertEq(c.exposure(d3), 0);
        assertEq(c.edge(1, a, b).cleared, 80 * U);
    }

    function test_clearCycleEmitsEvent() public {
        _ring();
        _toClearing();
        vm.expectEmit(true, true, false, true);
        emit IX407Circle.CycleCleared(1, outsider, _cycle3(), 80 * U);
        vm.prank(outsider);
        c.clearCycle(1, _cycle3());
    }

    function test_clearingKeepsNetPositions() public {
        _ring();
        int256 netA = int256(c.remaining(1, d3, a)) - int256(c.remaining(1, a, b));
        int256 netB = int256(c.remaining(1, a, b)) - int256(c.remaining(1, b, d3));
        _toClearing();
        c.clearCycle(1, _cycle3());
        assertEq(int256(c.remaining(1, d3, a)) - int256(c.remaining(1, a, b)), netA);
        assertEq(int256(c.remaining(1, a, b)) - int256(c.remaining(1, b, d3)), netB);
    }

    function test_clearTwoMemberCycle() public {
        _reg(keys[0], b, 50 * U, 1);
        _reg(keys[1], a, 70 * U, 1);
        _toClearing();
        address[] memory cyc = new address[](2);
        cyc[0] = a;
        cyc[1] = b;
        assertEq(c.clearCycle(1, cyc), 50 * U);
        assertEq(c.remaining(1, b, a), 20 * U);
    }

    function test_clearingFreesHeadroomForTheNextEpoch() public {
        _reg(keys[0], b, 700 * U, 1);
        _reg(keys[1], a, 700 * U, 1);
        assertEq(c.headroom(a), 100 * U);
        _toClearing();
        address[] memory cyc = new address[](2);
        cyc[0] = a;
        cyc[1] = b;
        c.clearCycle(1, cyc);
        assertEq(c.exposure(a), 0);
        assertEq(c.headroom(a), 800 * U);
    }

    function test_clearRejectsMalformedCycles() public {
        _ring();
        _toClearing();
        address[] memory one = new address[](1);
        one[0] = a;
        vm.expectRevert(IX407Circle.BadCycle.selector);
        c.clearCycle(1, one);

        address[] memory dup = new address[](3);
        dup[0] = a;
        dup[1] = b;
        dup[2] = a;
        vm.expectRevert(IX407Circle.BadCycle.selector);
        c.clearCycle(1, dup);

        address[] memory nonMember = _cycle3();
        nonMember[2] = outsider;
        vm.expectRevert(IX407Circle.BadCycle.selector);
        c.clearCycle(1, nonMember);

        address[] memory tooLong = new address[](9);
        for (uint256 i = 0; i < 9; ++i) tooLong[i] = address(uint160(0x1000 + i));
        vm.expectRevert(IX407Circle.BadCycle.selector);
        c.clearCycle(1, tooLong);
    }

    function test_clearRejectsAnOpenChain() public {
        _reg(keys[0], b, 100 * U, 1);
        _reg(keys[1], d3, 90 * U, 1); // no edge d3 -> a
        _toClearing();
        vm.expectRevert(IX407Circle.EmptyEdge.selector);
        c.clearCycle(1, _cycle3());
    }

    function test_clearRejectsWrongDirection() public {
        _ring();
        _toClearing();
        address[] memory rev = new address[](3);
        rev[0] = a;
        rev[1] = d3; // a does not owe d3
        rev[2] = b;
        vm.expectRevert(IX407Circle.EmptyEdge.selector);
        c.clearCycle(1, rev);
    }

    function test_clearOnlyInClearingPhase() public {
        _ring();
        vm.expectRevert(IX407Circle.WrongPhase.selector); // epoch 1 still open
        c.clearCycle(1, _cycle3());
        vm.warp(c.epochStart(1) + EPOCH + CLEARING); // payment phase
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.clearCycle(1, _cycle3());
    }

    function test_cycleCanOnlyBeClearedOnce() public {
        _ring();
        _toClearing();
        c.clearCycle(1, _cycle3());
        vm.expectRevert(IX407Circle.EmptyEdge.selector); // the d3 -> a edge is empty now
        c.clearCycle(1, _cycle3());
    }

    // ------------------------------------------------------------------ settlement

    function _toPayment() internal {
        vm.warp(c.epochStart(1) + EPOCH + CLEARING);
    }

    function _toFinal() internal {
        vm.warp(c.epochStart(1) + EPOCH + CLEARING + PAYMENT);
    }

    function test_settlePaysTheRemainingEdgeAfterClearing() public {
        _ring();
        _toClearing();
        c.clearCycle(1, _cycle3());
        _toPayment();
        uint256 balB = usd.balanceOf(b);
        vm.prank(a);
        uint256 paid = c.settle(1, b);
        assertEq(paid, 20 * U);
        assertEq(usd.balanceOf(b), balB + 20 * U);
        assertEq(c.remaining(1, a, b), 0);
        assertEq(c.exposure(a), 0);
        vm.prank(b);
        assertEq(c.settle(1, d3), 10 * U);
        assertEq(c.exposure(b), 0);
    }

    function test_settleNeedsPaymentPhaseAndAnOpenEdge() public {
        _ring();
        vm.prank(a);
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.settle(1, b);
        _toPayment();
        vm.prank(a);
        vm.expectRevert(IX407Circle.NothingToSettle.selector);
        c.settle(1, d3);
    }

    function test_settleWithoutAllowanceReverts() public {
        _reg(keys[0], b, 10 * U, 1);
        _toPayment();
        vm.prank(a);
        usd.approve(address(c), 0);
        vm.prank(a);
        vm.expectRevert();
        c.settle(1, b);
    }

    function test_settleFromStakeTakesTheUnpaidEdge() public {
        _ring();
        _toClearing();
        c.clearCycle(1, _cycle3());
        _toFinal();
        uint256 balB = usd.balanceOf(b);
        vm.prank(outsider);
        uint256 taken = c.settleFromStake(1, a, b);
        assertEq(taken, 20 * U);
        assertEq(c.stakeOf(a), 980 * U);
        assertEq(usd.balanceOf(b), balB + 20 * U);
        assertEq(c.exposure(a), 0);
        vm.expectRevert(IX407Circle.NothingToSettle.selector);
        c.settleFromStake(1, a, b);
    }

    /// @dev With a 200% limit a debtor can owe more than its stake: the creditor takes the whole stake and the rest is a loss.
    function test_settleFromStakeReportsShortfall() public {
        X407Circle wide = new X407Circle(address(usd), 20_000, EPOCH, CLEARING, PAYMENT);
        address[2] memory ms = [a, b];
        for (uint256 i = 0; i < 2; ++i) {
            vm.startPrank(ms[i]);
            usd.approve(address(wide), type(uint256).max);
            wide.join(1000 * U); // limit 2000
            vm.stopPrank();
        }
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: wide.currentEpoch(), debtor: a, creditor: b, cumulative: 1500 * U, nonce: 1});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(keys[0], wide.voucherDigest(v));
        wide.registerVoucher(v, abi.encodePacked(r, s, vv));
        vm.warp(wide.epochStart(1) + EPOCH + CLEARING + PAYMENT);
        uint256 balB = usd.balanceOf(b);
        vm.expectEmit(true, true, true, true);
        emit IX407Circle.Slashed(1, a, b, 1000 * U, 500 * U);
        assertEq(wide.settleFromStake(1, a, b), 1000 * U);
        assertEq(wide.stakeOf(a), 0);
        assertEq(usd.balanceOf(b), balB + 1000 * U);
        assertEq(wide.exposure(a), 0); // the edge is closed, the shortfall is a recorded loss
    }

    function test_settleFromStakeOnlyAfterPaymentWindow() public {
        _reg(keys[0], b, 10 * U, 1);
        _toPayment();
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.settleFromStake(1, a, b);
    }

    function test_payingLateInFinalStillWorksBeforeASlash() public {
        _reg(keys[0], b, 10 * U, 1);
        _toFinal();
        vm.prank(a);
        assertEq(c.settle(1, b), 10 * U);
        vm.expectRevert(IX407Circle.NothingToSettle.selector);
        c.settleFromStake(1, a, b);
    }

    // ------------------------------------------------------------------ whole flow and invariants

    function test_fullRingMovesOnlyTheResidualCash() public {
        _ring(); // gross debt 270
        _toClearing();
        c.clearCycle(1, _cycle3());
        _toPayment();
        uint256 totalBefore = usd.balanceOf(a) + usd.balanceOf(b) + usd.balanceOf(d3);
        vm.prank(a);
        c.settle(1, b); // 20
        vm.prank(b);
        c.settle(1, d3); // 10
        // cash moved: 30 instead of 270; the ring's net positions are a -20, b +10, d3 +10
        assertEq(usd.balanceOf(a), 4000 * U - 20 * U);
        assertEq(usd.balanceOf(b), 4000 * U + 20 * U - 10 * U);
        assertEq(usd.balanceOf(d3), 4000 * U + 10 * U);
        assertEq(usd.balanceOf(a) + usd.balanceOf(b) + usd.balanceOf(d3), totalBefore);
    }

    function testFuzz_exposureEqualsTheSumOfRemainingEdges(uint96 x, uint96 y, uint96 z, uint8 mode) public {
        uint256 ab = bound(x, 1, 800) * U;
        uint256 bd = bound(y, 1, 800) * U;
        uint256 da = bound(z, 1, 800) * U;
        _reg(keys[0], b, ab, 1);
        _reg(keys[1], d3, bd, 1);
        _reg(keys[2], a, da, 1);
        if (mode % 2 == 1) {
            _toClearing();
            c.clearCycle(1, _cycle3());
        }
        assertEq(c.exposure(a), c.remaining(1, a, b));
        assertEq(c.exposure(b), c.remaining(1, b, d3));
        assertEq(c.exposure(d3), c.remaining(1, d3, a));
        if (mode % 2 == 1) {
            uint256 min = ab < bd ? (ab < da ? ab : da) : (bd < da ? bd : da);
            assertEq(c.edge(1, a, b).cleared, min);
            assertTrue(c.remaining(1, a, b) == 0 || c.remaining(1, b, d3) == 0 || c.remaining(1, d3, a) == 0);
        }
    }

    function test_eip712DomainIsX407Version1Chain296() public {
        vm.chainId(296);
        X407Circle fresh = new X407Circle(address(usd), 8000, EPOCH, CLEARING, PAYMENT);
        (, string memory name, string memory version, uint256 chainId, address verifying,,) = fresh.eip712Domain();
        assertEq(name, "X407");
        assertEq(version, "1");
        assertEq(chainId, 296);
        assertEq(verifying, address(fresh));
    }
}
