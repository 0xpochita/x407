// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {OwnershipEscrow} from "../src/OwnershipEscrow.sol";
import {IOwnershipEscrow} from "../src/interfaces/IOwnershipEscrow.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {MockOwnable} from "../src/MockAssets.sol";

contract OwnershipEscrowTest is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;
    uint64 internal constant EXPIRY = 13_000; // after the Final phase of epoch 1 (12_000)

    MockUSD internal usd;
    X407Circle internal c;
    OwnershipEscrow internal esc;
    MockOwnable internal proj;
    uint256 internal ka = 0xA11CE; // buyer
    uint256 internal kb = 0xB0B; // seller
    address internal a;
    address internal b;
    address internal stranger = address(0xBAD);

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = _circle(8000);
        esc = new OwnershipEscrow(address(c));
        a = vm.addr(ka);
        b = vm.addr(kb);
        _join(c, a);
        _join(c, b);
        proj = new MockOwnable(b, "demo project");
    }

    function _circle(uint16 limit) internal returns (X407Circle g) {
        g = new X407Circle(address(usd), IX407Circle.Params({limitBps: limit, growthBps: 0, feeBps: 0, cap: 100_000 * U}), EPOCH, CLEARING, PAYMENT, address(0));
    }

    function _join(X407Circle g, address who) internal {
        usd.faucet(who, 5000 * U);
        vm.startPrank(who);
        usd.approve(address(g), type(uint256).max);
        g.join(1000 * U);
        vm.stopPrank();
    }

    function _vouch(X407Circle g, uint256 key, address creditor, uint256 cumulative, uint64 nonce) internal {
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: g.currentEpoch(), debtor: vm.addr(key), creditor: creditor, cumulative: cumulative, nonce: nonce});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, g.voucherDigest(v));
        g.registerVoucher(v, abi.encodePacked(r, s, vv));
    }

    function _announce(uint256 price) internal returns (uint256) {
        vm.prank(b);
        return esc.announce(address(proj), a, price, 1, EXPIRY);
    }

    function _locked(uint256 price) internal returns (uint256 id) {
        id = _announce(price);
        vm.startPrank(b);
        proj.transferOwnership(address(esc));
        esc.lock(id);
        vm.stopPrank();
    }

    function _toPayment() internal {
        vm.warp(c.epochStart(1) + EPOCH + CLEARING);
    }

    // ------------------------------------------------------------------ happy path

    function test_saleOfAProjectPaidInCash() public {
        uint256 id = _locked(100 * U);
        assertEq(proj.owner(), address(esc));
        assertEq(esc.liveDealOf(address(proj)), id);
        _vouch(c, ka, b, 100 * U, 1);
        vm.expectRevert(IOwnershipEscrow.NotPaidYet.selector);
        esc.complete(id);
        _toPayment();
        vm.expectRevert(IOwnershipEscrow.NotPaidYet.selector); // voucher registered, cash not yet paid
        esc.complete(id);
        vm.prank(a);
        c.settle(1, b);
        assertTrue(esc.isPaid(id));
        vm.prank(stranger);
        esc.complete(id);
        assertEq(proj.owner(), a);
        assertEq(uint8(esc.deals(id).status), uint8(IOwnershipEscrow.Status.Completed));
        assertEq(esc.liveDealOf(address(proj)), 0);
        vm.prank(a);
        proj.bump();
        assertEq(proj.counter(), 1);
        vm.prank(b);
        vm.expectRevert();
        proj.bump(); // the seller no longer controls it
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.complete(id);
    }

    function test_paidByClearingCounts() public {
        uint256 id = _locked(100 * U);
        _vouch(c, ka, b, 100 * U, 1);
        _vouch(c, kb, a, 100 * U, 1); // b owes a the same: a two-party cycle clears all of it
        vm.warp(c.epochStart(1) + EPOCH);
        address[] memory cyc = new address[](2);
        cyc[0] = a;
        cyc[1] = b;
        c.clearCycle(1, cyc);
        assertTrue(esc.isPaid(id));
        esc.complete(id);
        assertEq(proj.owner(), a);
    }

    function test_theNewOwnerCanSellItAgain() public {
        uint256 id = _locked(100 * U);
        _vouch(c, ka, b, 100 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        esc.complete(id);
        // the buyer is now the owner and announces a sale of its own in a later epoch
        vm.warp(c.epochStart(2));
        uint64 expiry2 = c.epochStart(2) + 2000;
        vm.prank(a);
        uint256 id2 = esc.announce(address(proj), b, 50 * U, 2, expiry2);
        assertEq(id2, 2);
    }

    // ------------------------------------------------------------------ announce

    function test_announceChecks() public {
        vm.startPrank(b);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 0, 1, EXPIRY);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), b, 1, 1, EXPIRY);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), stranger, 1, 1, EXPIRY); // buyer is not a member
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 1, 1, EXPIRY - 1_001); // expires before the Final phase
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 1, 1, uint64(block.timestamp + 91 days));
        vm.expectRevert(IOwnershipEscrow.NotOwnerOfTarget.selector);
        esc.announce(address(c), a, 1, 1, EXPIRY); // the circle has no such owner() == b
        vm.expectRevert(IOwnershipEscrow.NotOwnerOfTarget.selector);
        esc.announce(address(0x1234), a, 1, 1, EXPIRY); // not a contract
        vm.stopPrank();
        vm.prank(stranger);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 1, 1, EXPIRY); // the caller is not a member
        vm.prank(a);
        vm.expectRevert(IOwnershipEscrow.NotOwnerOfTarget.selector);
        esc.announce(address(proj), b, 1, 1, EXPIRY); // a member that does not own the target
    }

    function test_announceRejectsAPastEpoch() public {
        vm.warp(c.epochStart(2) + 1);
        vm.prank(b);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 1, 1, EXPIRY + 5_000);
    }

    function test_oneLiveDealPerTarget() public {
        _announce(10 * U);
        vm.prank(b);
        vm.expectRevert(IOwnershipEscrow.BadDeal.selector);
        esc.announce(address(proj), a, 20 * U, 1, EXPIRY);
    }

    // ------------------------------------------------------------------ lock and withdraw

    function test_lockNeedsTheOwnershipAndTheSeller() public {
        uint256 id = _announce(100 * U);
        vm.prank(b);
        vm.expectRevert(IOwnershipEscrow.NotYetOwner.selector);
        esc.lock(id);
        vm.prank(b);
        proj.transferOwnership(address(esc));
        vm.prank(stranger);
        vm.expectRevert(IOwnershipEscrow.NotSeller.selector);
        esc.lock(id);
        vm.prank(b);
        esc.lock(id);
        vm.prank(b);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.lock(id);
    }

    function test_withdrawBeforeHandingOver() public {
        uint256 id = _announce(100 * U);
        vm.prank(stranger);
        vm.expectRevert(IOwnershipEscrow.NotSeller.selector);
        esc.withdrawAnnouncement(id);
        vm.prank(b);
        esc.withdrawAnnouncement(id);
        assertEq(esc.liveDealOf(address(proj)), 0);
        assertEq(proj.owner(), b);
        vm.prank(b);
        esc.announce(address(proj), a, 10 * U, 1, EXPIRY); // the target is free again
    }

    function test_withdrawAfterHandingOverGivesTheOwnershipBack() public {
        uint256 id = _announce(100 * U);
        vm.startPrank(b);
        proj.transferOwnership(address(esc));
        esc.withdrawAnnouncement(id);
        vm.stopPrank();
        assertEq(proj.owner(), b);
    }

    function test_cannotWithdrawALockedDeal() public {
        uint256 id = _locked(100 * U);
        vm.prank(b);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.withdrawAnnouncement(id);
    }

    function test_announcedButNotLockedDealCannotBeCompleted() public {
        uint256 id = _announce(100 * U);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.complete(id);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.cancelExpired(id);
    }

    // ------------------------------------------------------------------ expiry

    function test_unpaidDealReturnsToTheSellerAfterExpiry() public {
        uint256 id = _locked(100 * U);
        vm.warp(EXPIRY);
        vm.expectRevert(IOwnershipEscrow.NotExpired.selector);
        esc.cancelExpired(id);
        vm.warp(EXPIRY + 1);
        vm.prank(stranger);
        esc.cancelExpired(id);
        assertEq(proj.owner(), b);
        assertEq(uint8(esc.deals(id).status), uint8(IOwnershipEscrow.Status.Returned));
        assertEq(esc.liveDealOf(address(proj)), 0);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.cancelExpired(id);
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.complete(id);
    }

    function test_aPaidDealCannotBeReturned() public {
        uint256 id = _locked(100 * U);
        _vouch(c, ka, b, 100 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        vm.warp(EXPIRY + 1);
        vm.expectRevert(IOwnershipEscrow.AlreadyPaid.selector);
        esc.cancelExpired(id);
        esc.complete(id); // it can still be completed after the expiry
        assertEq(proj.owner(), a);
    }

    function test_olderDebtCannotPayForTheSale() public {
        _vouch(c, ka, b, 100 * U, 1); // an old debt of a to b, unrelated to the sale
        uint256 id = _locked(100 * U); // threshold = 100 (cumulative at announce) + 100
        _toPayment();
        vm.prank(a);
        c.settle(1, b); // pays the old 100
        assertFalse(esc.isPaid(id));
        vm.expectRevert(IOwnershipEscrow.NotPaidYet.selector);
        esc.complete(id);
    }

    function test_defaultWithALossReturnsTheProject() public {
        // a 200% circle: the buyer can owe more than its stake, so the seller can lose money and keeps the project
        X407Circle wide = _circle(20_000);
        OwnershipEscrow e2 = new OwnershipEscrow(address(wide));
        _join(wide, a);
        _join(wide, b);
        vm.startPrank(b);
        uint256 id = e2.announce(address(proj), a, 1500 * U, 1, EXPIRY);
        proj.transferOwnership(address(e2));
        e2.lock(id);
        vm.stopPrank();
        _vouch(wide, ka, b, 1500 * U, 1);
        vm.warp(wide.epochStart(1) + EPOCH + CLEARING + PAYMENT);
        wide.settleFromStake(1, a, b); // takes the 1000 stake, 500 is a loss
        assertEq(wide.lossOf(1, a, b), 500 * U);
        assertFalse(e2.isPaid(id));
        vm.warp(EXPIRY + 1);
        e2.cancelExpired(id);
        assertEq(proj.owner(), b);
    }

    function test_unknownDeal() public {
        vm.expectRevert(IOwnershipEscrow.WrongStatus.selector);
        esc.lock(7);
        vm.expectRevert();
        esc.deals(0);
        vm.expectRevert();
        esc.isPaid(5);
    }

    function test_twoDealsOfOnePairAreFifo() public {
        MockOwnable p2 = new MockOwnable(b, "second");
        uint256 id1 = _locked(100 * U);
        vm.startPrank(b);
        uint256 id2 = esc.announce(address(p2), a, 50 * U, 1, EXPIRY);
        p2.transferOwnership(address(esc));
        esc.lock(id2);
        vm.stopPrank();
        assertEq(esc.deals(id1).threshold, 100 * U);
        assertEq(esc.deals(id2).threshold, 150 * U);
        _vouch(c, ka, b, 100 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        assertTrue(esc.isPaid(id1));
        assertFalse(esc.isPaid(id2));
    }
}
