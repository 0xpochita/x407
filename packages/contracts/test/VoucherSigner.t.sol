// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CircleV2Base} from "./CircleV2Base.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";

contract VoucherSignerTest is CircleV2Base {
    function _delegateVouch(address creditor, uint256 cumulative, uint64 nonce) internal {
        _vouchAs(kdelegate, a, creditor, cumulative, nonce);
    }

    function test_delegateStartsNextEpochNotBefore() public {
        vm.expectEmit(true, true, false, true);
        emit IX407CircleV2.VoucherSignerScheduled(a, delegate, 2);
        vm.prank(a);
        c.setVoucherSigner(delegate);
        (address s, uint64 from) = c.pendingVoucherSigner(a);
        assertEq(s, delegate);
        assertEq(from, 2);
        assertEq(c.voucherSignerOf(a), address(0), "not valid yet");
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchDelegateExternal(b, 100 * U, 1); // same epoch: refused

        _toEpochOpen(2);
        assertEq(c.voucherSignerOf(a), delegate);
        assertEq(c.voucherSignerAt(a, 1), address(0));
        assertEq(c.voucherSignerAt(a, 2), delegate);
        _delegateVouch(b, 100 * U, 1);
        assertEq(c.exposure(a), 100 * U);
    }

    function vouchDelegateExternal(address creditor, uint256 cumulative, uint64 nonce) external {
        _delegateVouch(creditor, cumulative, nonce);
    }

    function test_ownKeyStillWorksWithADelegate() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        _vouch(ka, b, 50 * U);
        assertEq(c.exposure(a), 50 * U);
    }

    function test_oldDelegateRefusedAfterRotation() public {
        uint256 kdelegate2 = 0xDE1E6A7E2;
        address delegate2 = vm.addr(kdelegate2);
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        _delegateVouch(b, 10 * U, 1); // fine in epoch 2

        vm.prank(a);
        c.setVoucherSigner(delegate2); // scheduled from epoch 3
        _delegateVouch(b, 20 * U, 2); // the old key still counts in the epoch of the call
        assertEq(c.exposure(a), 20 * U);

        _toEpochOpen(3);
        assertEq(c.voucherSignerOf(a), delegate2);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchDelegateExternal(b, 30 * U, 1); // old key refused
        _vouchAs(kdelegate2, a, b, 30 * U, 1);
        assertEq(c.exposure(a), 50 * U);
    }

    function test_rotationTwiceInOneEpochKeepsTheLiveDelegate() public {
        address other = vm.addr(0x0713E2);
        vm.startPrank(a);
        c.setVoucherSigner(delegate);
        vm.stopPrank();
        _toEpochOpen(2); // delegate is live
        vm.startPrank(a);
        c.setVoucherSigner(other);
        c.setVoucherSigner(address(0)); // overwrites the schedule, the live delegate stays until epoch 3
        vm.stopPrank();
        assertEq(c.voucherSignerOf(a), delegate);
        _delegateVouch(b, 10 * U, 1);
        _toEpochOpen(3);
        assertEq(c.voucherSignerOf(a), address(0));
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchDelegateExternal(b, 20 * U, 2);
    }

    function test_removeDelegate() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        vm.prank(a);
        c.setVoucherSigner(address(0));
        _toEpochOpen(3);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchDelegateExternal(b, 10 * U, 1);
    }

    function test_delegateCannotMoveFundsOrExit() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        // the delegate is not the member: direct calls act on the delegate's own (empty) account
        vm.startPrank(delegate);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.withdrawStake(1);
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.requestExit();
        vm.stopPrank();
        // a relayer action signed by the delegate instead of the member is refused
        IX407CircleV2.Action memory act = _action(a, IX407CircleV2.ActionKind.WithdrawStake, 0, address(0), 100 * U, 0);
        bytes memory sig = _sign(kdelegate, act);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        c.withdrawStakeFor(act, sig, 0);
        assertEq(c.stakeOf(a), 1000 * U);
    }

    function test_leakedDelegateIsBoundedByTheHeadroom() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        uint256 limit = c.creditLimit(a); // 800 mUSD
        _delegateVouch(b, limit, 1);
        assertEq(c.headroom(a), 0);
        vm.expectRevert(IX407Circle.OverLimit.selector);
        this.vouchDelegateExternal(d, 1, 1); // not one unit more, to any creditor
        assertEq(c.exposure(a), limit);
    }

    function test_onlyMembersSetADelegate() public {
        vm.prank(vm.addr(0x57A9E6));
        vm.expectRevert(IX407Circle.NotMember.selector);
        c.setVoucherSigner(delegate);
        vm.prank(a);
        c.requestExit();
        vm.prank(a);
        vm.expectRevert(IX407Circle.NotMember.selector); // an exiting member is not a member for isMember
        c.setVoucherSigner(delegate);
    }

    function test_strangerKeyRefused() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchAs(0x57A9E6, a, b, 10 * U, 1);
    }

    function vouchAs(uint256 key, address debtor, address creditor, uint256 cumulative, uint64 nonce) external {
        _vouchAs(key, debtor, creditor, cumulative, nonce);
    }

    function test_delegateIsClearedByAnExit() public {
        vm.prank(a);
        c.setVoucherSigner(delegate);
        vm.prank(a);
        c.requestExit();
        _toFinal(1);
        vm.prank(a);
        c.completeExit();
        (address s, uint64 from) = c.pendingVoucherSigner(a);
        assertEq(s, address(0));
        assertEq(from, 0);
        assertEq(c.voucherSignerAt(a, 5), address(0));
    }

    /// @dev Whatever amounts and keys: a voucher is accepted exactly when the signer is the debtor or the live delegate and
    /// the total stays inside the limit.
    function testFuzz_delegateVoucherAcceptedOnlyInsideLimit(uint256 cumulative, uint256 key) public {
        key = bound(key, 1, 2 ** 200);
        cumulative = bound(cumulative, 1, 5000 * U);
        vm.assume(vm.addr(key) != a && vm.addr(key) != delegate);
        vm.prank(a);
        c.setVoucherSigner(delegate);
        _toEpochOpen(2);
        uint256 limit = c.creditLimit(a);
        // an unrelated key never works
        vm.expectRevert(IX407Circle.BadSignature.selector);
        this.vouchAs(key, a, b, cumulative, 1);
        if (cumulative > limit) {
            vm.expectRevert(IX407Circle.OverLimit.selector);
            this.vouchDelegateExternal(b, cumulative, 1);
            assertEq(c.exposure(a), 0);
        } else {
            _delegateVouch(b, cumulative, 1);
            assertEq(c.exposure(a), cumulative);
            assertLe(c.exposure(a), c.creditLimit(a));
        }
    }

    /// @dev After any number of rotations the delegate of an epoch is the last key set in an earlier epoch.
    function testFuzz_rotationAppliesFromTheNextEpoch(uint8 rotations) public {
        rotations = uint8(bound(rotations, 1, 8));
        address live = address(0);
        for (uint256 i = 0; i < rotations; ++i) {
            address next = vm.addr(0x1000 + i);
            vm.prank(a);
            c.setVoucherSigner(next);
            assertEq(c.voucherSignerOf(a), live, "not before the next epoch");
            _toEpochOpen(uint64(c.currentEpoch() + 1));
            live = next;
            assertEq(c.voucherSignerOf(a), live);
        }
    }
}
