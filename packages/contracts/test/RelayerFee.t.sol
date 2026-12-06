// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CircleV2Base} from "./CircleV2Base.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";

contract RelayerFeeTest is CircleV2Base {
    IX407CircleV2.ActionKind internal constant SETTLE = IX407CircleV2.ActionKind.Settle;
    IX407CircleV2.ActionKind internal constant WITHDRAW = IX407CircleV2.ActionKind.WithdrawStake;
    IX407CircleV2.ActionKind internal constant REQUEST = IX407CircleV2.ActionKind.RequestExit;
    IX407CircleV2.ActionKind internal constant COMPLETE = IX407CircleV2.ActionKind.CompleteExit;

    function _settleAction(uint256 maxFee) internal view returns (IX407CircleV2.Action memory act, bytes memory sig) {
        act = _action(a, SETTLE, 1, b, 300 * U, maxFee);
        sig = _sign(ka, act);
    }

    function _owe300() internal {
        _vouch(ka, b, 300 * U);
        _toPayment(1);
    }

    function test_digestIsTheEip712HashOfTheAction() public view {
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, 300 * U, 5 * U);
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Action(address member,uint8 kind,uint64 epoch,address counterparty,uint256 amount,uint256 maxFee,uint256 nonce,uint64 deadline)"),
                act.member,
                uint8(act.kind),
                act.epoch,
                act.counterparty,
                act.amount,
                act.maxFee,
                act.nonce,
                act.deadline
            )
        );
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("X407"),
                keccak256("1"),
                block.chainid,
                address(c)
            )
        );
        assertEq(c.actionDigest(act), keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
    }

    function test_settleForPaysTheCreditorAndTheRelayerFromFreeStake() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(5 * U);
        uint256 bBefore = usd.balanceOf(b);
        uint256 aCash = usd.balanceOf(a);
        vm.expectEmit(true, true, false, true);
        emit IX407CircleV2.RelayerFeePaid(a, relayer, SETTLE, 4 * U);
        vm.prank(relayer);
        assertEq(c.settleFor(act, sig, 4 * U), 300 * U);
        assertEq(usd.balanceOf(b) - bBefore, 300 * U, "creditor paid in cash");
        assertEq(aCash - usd.balanceOf(a), 300 * U, "cash came from the member wallet");
        assertEq(usd.balanceOf(relayer), 4 * U, "relayer fee");
        assertEq(c.stakeOf(a), 1000 * U - 4 * U, "the fee came from the stake");
        assertEq(c.exposure(a), 0);
        assertEq(c.settledHistoryOf(a), 300 * U, "cash raised the history");
        assertEq(c.actionNonceOf(a), 1);
    }

    function test_maxFeeZeroMeansNoFee() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.prank(relayer);
        c.settleFor(act, sig, 0);
        assertEq(usd.balanceOf(relayer), 0);
        assertEq(c.stakeOf(a), 1000 * U);
    }

    function test_feeAboveTheSignedMaxIsRefused() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeTooHigh.selector);
        c.settleFor(act, sig, 1);
        (act, sig) = _settleAction(3 * U);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeTooHigh.selector);
        c.settleFor(act, sig, 3 * U + 1);
        assertEq(c.exposure(a), 300 * U, "nothing moved");
    }

    function test_feeThatTheFreeStakeCannotPayRevertsAndCutsNothing() public {
        // a owes up to the whole limit: limit(stake - fee) < exposure for any fee > 0 once the stake is at the edge
        _vouch(ka, b, c.creditLimit(a));
        _toPayment(1);
        uint256 owed = c.remaining(1, a, b);
        IX407CircleV2.Action memory act = _action(a, WITHDRAW, 0, address(0), 1, 10 * U);
        bytes memory sig = _sign(ka, act);
        uint256 stakeBefore = c.stakeOf(a);
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.StakeLocked.selector); // the withdrawal itself is refused first
        c.withdrawStakeFor(act, sig, 1 * U);

        // a settle with a fee larger than the stake: the whole call reverts, the edge stays open and the nonce stays
        IX407CircleV2.Action memory sAct = _action(a, SETTLE, 1, b, owed, type(uint256).max);
        bytes memory sSig = _sign(ka, sAct);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeUnavailable.selector);
        c.settleFor(sAct, sSig, stakeBefore + 1);
        assertEq(c.stakeOf(a), stakeBefore, "stake not cut");
        assertEq(c.remaining(1, a, b), owed, "edge still open");
        assertEq(c.actionNonceOf(a), 0, "nonce not spent");
        assertEq(usd.balanceOf(relayer), 0);
        // the same signed action still works without that fee
        vm.prank(relayer);
        c.settleFor(sAct, sSig, 0);
        assertEq(c.actionNonceOf(a), 1);
    }

    function test_feeCannotEatTheStakeThatBacksOpenExposure() public {
        // epoch 2 exposure of 700 against a limit of 800: a fee that takes the limit under 700 is refused
        _vouch(ka, b, 100 * U);
        _toEpochOpen(2);
        _vouchAs(ka, a, d, 700 * U, 1);
        _toPayment(1); // epoch 1 pays while epoch 2 is still Open
        // settle epoch 1 edge: exposure left is 700; limit after a fee f is (1000 - f) * 0.8 + 0.1 * history
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, 100 * U, 1000 * U);
        bytes memory sig = _sign(ka, act);
        uint256 stakeBefore = c.stakeOf(a);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeUnavailable.selector);
        c.settleFor(act, sig, 200 * U); // 800 * 0.8 + 10 = 650 < 700
        assertEq(c.stakeOf(a), stakeBefore);
        vm.prank(relayer);
        c.settleFor(act, sig, 100 * U); // 900 * 0.8 + 10 = 730 >= 700
        assertEq(c.stakeOf(a), stakeBefore - 100 * U);
        assertGe(c.creditLimit(a), c.exposure(a), "limit still covers the exposure");
    }

    function test_replayIsRefused() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.prank(relayer);
        c.settleFor(act, sig, 0);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.BadNonce.selector);
        c.settleFor(act, sig, 0);
    }

    function test_futureOrSkippedNonceIsRefused() public {
        _owe300();
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, 300 * U, 0);
        act.nonce = 1;
        bytes memory sig = _sign(ka, act);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.BadNonce.selector);
        c.settleFor(act, sig, 0);
    }

    function test_expiredActionIsRefused() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.warp(uint256(act.deadline) + 1);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.ActionExpired.selector);
        c.settleFor(act, sig, 0);
    }

    function test_signatureOfAnotherKeyOrAChangedFieldIsRefused() public {
        _owe300();
        (IX407CircleV2.Action memory act,) = _settleAction(0);
        bytes memory wrongSig = _sign(kb, act); // signed by someone else
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        c.settleFor(act, wrongSig, 0);

        bytes memory sig = _sign(ka, act);
        act.maxFee = 100 * U; // the relayer widens the cap after the fact
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        c.settleFor(act, sig, 100 * U);
    }

    function test_aSignatureForOneKindDoesNotWorkForAnother() public {
        _owe300();
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.BadAction.selector);
        c.withdrawStakeFor(act, sig, 0);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.BadAction.selector);
        c.requestExitFor(act, sig, 0);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.BadAction.selector);
        c.completeExitFor(act, sig, 0);
    }

    function test_settleForPullsNoMoreThanTheSignedAmount() public {
        _owe300();
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, 299 * U, 0);
        bytes memory sig = _sign(ka, act);
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.BadAmount.selector);
        c.settleFor(act, sig, 0);
        assertEq(c.exposure(a), 300 * U);
    }

    function test_settleForRefusedOutsidePaymentPhase() public {
        _vouch(ka, b, 300 * U);
        (IX407CircleV2.Action memory act, bytes memory sig) = _settleAction(0);
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.WrongPhase.selector);
        c.settleFor(act, sig, 0);
    }

    function test_withdrawStakeForWithAFee() public {
        IX407CircleV2.Action memory act = _action(a, WITHDRAW, 0, address(0), 200 * U, 3 * U);
        bytes memory sig = _sign(ka, act);
        uint256 before = usd.balanceOf(a);
        vm.prank(relayer);
        c.withdrawStakeFor(act, sig, 3 * U);
        assertEq(usd.balanceOf(a) - before, 200 * U, "the member gets the amount in full");
        assertEq(usd.balanceOf(relayer), 3 * U);
        assertEq(c.stakeOf(a), 797 * U);
    }

    function test_withdrawStakeForRespectsTheLimitCheck() public {
        _vouch(ka, b, 700 * U);
        IX407CircleV2.Action memory act = _action(a, WITHDRAW, 0, address(0), 500 * U, 0);
        bytes memory sig = _sign(ka, act);
        vm.prank(relayer);
        vm.expectRevert(IX407Circle.StakeLocked.selector);
        c.withdrawStakeFor(act, sig, 0);
    }

    function test_requestAndCompleteExitForWithAFee() public {
        IX407CircleV2.Action memory act = _action(a, REQUEST, 0, address(0), 0, 2 * U);
        bytes memory reqSig = _sign(ka, act);
        vm.prank(relayer);
        c.requestExitFor(act, reqSig, 1 * U);
        assertEq(c.exitEpochOf(a), 1);
        assertEq(c.stakeOf(a), 999 * U);
        assertEq(usd.balanceOf(relayer), 1 * U);

        _toFinal(1);
        IX407CircleV2.Action memory done = _action(a, COMPLETE, 0, address(0), 0, 4 * U);
        assertEq(done.nonce, 1);
        uint256 before = usd.balanceOf(a);
        bytes memory doneSig = _sign(ka, done);
        vm.prank(relayer);
        assertEq(c.completeExitFor(done, doneSig, 4 * U), 995 * U);
        assertEq(usd.balanceOf(a) - before, 995 * U, "stake minus the fee");
        assertEq(usd.balanceOf(relayer), 5 * U);
        assertEq(c.stakeOf(a), 0);
        assertEq(uint8(c.statusOf(a)), uint8(IX407Circle.Status.None));
    }

    function test_completeExitForFeeAboveMaxOrAboveTheStake() public {
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        IX407CircleV2.Action memory done = _action(a, COMPLETE, 0, address(0), 0, 4 * U);
        bytes memory sig = _sign(ka, done);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeTooHigh.selector);
        c.completeExitFor(done, sig, 5 * U);
        IX407CircleV2.Action memory big = _action(a, COMPLETE, 0, address(0), 0, 2000 * U);
        bytes memory bigSig = _sign(ka, big);
        vm.prank(relayer);
        vm.expectRevert(IX407CircleV2.FeeUnavailable.selector);
        c.completeExitFor(big, bigSig, 1001 * U);
        assertEq(c.stakeOf(a), 1000 * U, "stake not cut");
    }

    function test_relayerCannotActForANonSigner() public {
        _owe300();
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, 300 * U, 0);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSignature("ECDSAInvalidSignatureLength(uint256)", 1));
        c.settleFor(act, hex"00", 0);
    }

    /// @dev Fee up to the cap and inside the free stake: the relayer gets exactly `fee`, the stake falls by `fee`, nothing
    /// else moves. Above the cap or the free stake the call reverts and nothing moves.
    function testFuzz_feeNeverExceedsCapOrFreeStake(uint256 maxFee, uint256 fee, uint256 exposureAmount) public {
        exposureAmount = bound(exposureAmount, 1, 800 * U);
        maxFee = bound(maxFee, 0, 2000 * U);
        fee = bound(fee, 0, 2000 * U);
        _vouch(ka, b, exposureAmount);
        _toPayment(1);
        IX407CircleV2.Action memory act = _action(a, SETTLE, 1, b, exposureAmount, maxFee);
        bytes memory sig = _sign(ka, act);
        uint256 stake = c.stakeOf(a);
        uint256 total = usd.balanceOf(address(c));
        vm.prank(relayer);
        if (fee > maxFee) {
            vm.expectRevert(IX407CircleV2.FeeTooHigh.selector);
            c.settleFor(act, sig, fee);
            assertEq(c.stakeOf(a), stake);
            assertEq(c.actionNonceOf(a), 0);
            return;
        }
        // after the cash settlement the exposure is 0, so only the stake bounds the fee
        if (fee > stake) {
            vm.expectRevert(IX407CircleV2.FeeUnavailable.selector);
            c.settleFor(act, sig, fee);
            assertEq(c.stakeOf(a), stake);
            assertEq(c.remaining(1, a, b), exposureAmount);
            return;
        }
        c.settleFor(act, sig, fee);
        assertEq(c.stakeOf(a), stake - fee);
        assertEq(usd.balanceOf(relayer), fee);
        assertEq(usd.balanceOf(address(c)), total - fee, "only the fee left the circle");
        assertEq(c.actionNonceOf(a), 1);
    }

    /// @dev Whatever fee a relayer takes, the credit limit still covers the exposure afterwards.
    function testFuzz_feeKeepsTheLimitAboveTheExposure(uint256 exposureAmount, uint256 fee) public {
        exposureAmount = bound(exposureAmount, 1, 800 * U);
        fee = bound(fee, 1, 1000 * U);
        _vouch(ka, b, exposureAmount);
        IX407CircleV2.Action memory act = _action(a, REQUEST, 0, address(0), 0, 1000 * U);
        bytes memory sig = _sign(ka, act);
        vm.prank(relayer);
        try c.requestExitFor(act, sig, fee) {
            assertGe(c.creditLimit(a), c.exposure(a));
        } catch (bytes memory err) {
            assertEq(bytes4(err), IX407CircleV2.FeeUnavailable.selector);
            assertEq(c.stakeOf(a), 1000 * U);
        }
    }
}
