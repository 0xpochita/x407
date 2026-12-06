// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {X407Deals} from "../src/X407Deals.sol";
import {IX407Deals} from "../src/interfaces/IX407Deals.sol";
import {MockUSD} from "../src/MockUSD.sol";

contract X407DealsTest is Test {
    uint256 internal constant U = 1e6;
    MockUSD internal usd;
    X407Circle internal c;
    X407Deals internal deals;
    address internal seller = address(0x5E11);
    address internal buyer = address(0xB0B);
    address internal arb = address(0xA7B);
    address internal stranger = address(0xBAD);
    uint64 internal constant WINDOW = 1 hours;

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = new X407Circle(address(usd), IX407Circle.Params({limitBps: 8000, growthBps: 0, feeBps: 0, cap: 100_000 * U}), 1000, 500, 500, address(0));
        deals = new X407Deals(address(c), arb);
        _join(seller);
        _join(buyer);
        vm.prank(seller);
        usd.approve(address(deals), type(uint256).max);
    }

    function _join(address who) internal {
        usd.faucet(who, 5000 * U);
        vm.startPrank(who);
        usd.approve(address(c), type(uint256).max);
        c.join(1000 * U);
        vm.stopPrank();
    }

    function _open(uint256 bond) internal returns (uint256) {
        vm.prank(seller);
        return deals.open(buyer, keccak256("terms"), bond, uint64(block.timestamp + 1 days), WINDOW);
    }

    function _delivered(uint256 bond) internal returns (uint256 id) {
        id = _open(bond);
        vm.prank(seller);
        deals.markDelivered(id);
    }

    function _bal(address a) internal view returns (uint256) {
        return usd.balanceOf(a);
    }

    // ------------------------------------------------------------------ open

    function test_openHoldsTheBondAndStoresTheTerms() public {
        uint256 before = _bal(seller);
        uint256 id = _open(100 * U);
        assertEq(id, 1);
        assertEq(before - _bal(seller), 100 * U);
        assertEq(_bal(address(deals)), 100 * U);
        IX407Deals.Deal memory d = deals.deals(1);
        assertEq(d.seller, seller);
        assertEq(d.buyer, buyer);
        assertEq(d.bond, 100 * U);
        assertEq(d.termsHash, keccak256("terms"));
        assertEq(uint8(d.status), uint8(IX407Deals.Status.Open));
        assertEq(deals.dealCount(), 1);
        assertEq(deals.token(), address(usd));
    }

    function test_openRejectsBadInput() public {
        vm.startPrank(seller);
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(buyer, 0, 0, uint64(block.timestamp + 1 days), WINDOW);
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(seller, 0, 1, uint64(block.timestamp + 1 days), WINDOW);
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(buyer, 0, 1, uint64(block.timestamp), WINDOW); // deadline not in the future
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(buyer, 0, 1, uint64(block.timestamp + 31 days), WINDOW);
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(buyer, 0, 1, uint64(block.timestamp + 1 days), 1 minutes); // window too short
        vm.expectRevert(IX407Deals.BadDeal.selector);
        deals.open(buyer, 0, 1, uint64(block.timestamp + 1 days), 31 days); // window too long
        vm.stopPrank();
    }

    function test_onlyMembersCanDeal() public {
        vm.prank(stranger);
        vm.expectRevert(IX407Deals.NotMember.selector);
        deals.open(buyer, 0, 1, uint64(block.timestamp + 1 days), WINDOW);
        vm.prank(seller);
        vm.expectRevert(IX407Deals.NotMember.selector);
        deals.open(stranger, 0, 1, uint64(block.timestamp + 1 days), WINDOW);
    }

    function test_openNeedsTheAllowance() public {
        vm.prank(seller);
        usd.approve(address(deals), 0);
        vm.prank(seller);
        vm.expectRevert();
        deals.open(buyer, 0, 1, uint64(block.timestamp + 1 days), WINDOW);
    }

    // ------------------------------------------------------------------ delivery paths

    function test_confirmReturnsTheBondToTheSeller() public {
        uint256 id = _delivered(100 * U);
        uint256 before = _bal(seller);
        vm.prank(buyer);
        deals.confirm(id);
        assertEq(_bal(seller) - before, 100 * U);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Released));
        assertEq(_bal(address(deals)), 0);
    }

    function test_silenceReleasesTheBondAfterTheWindow() public {
        uint256 id = _delivered(100 * U);
        vm.expectRevert(IX407Deals.TooEarly.selector);
        deals.release(id);
        vm.warp(block.timestamp + WINDOW - 1);
        vm.expectRevert(IX407Deals.TooEarly.selector);
        deals.release(id);
        vm.warp(block.timestamp + 1);
        vm.prank(stranger);
        deals.release(id);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Released));
        assertEq(_bal(address(deals)), 0);
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.release(id);
    }

    function test_onlyTheSellerMarksDeliveredAndOnlyBeforeTheDeadline() public {
        uint256 id = _open(100 * U);
        vm.prank(buyer);
        vm.expectRevert(IX407Deals.NotSeller.selector);
        deals.markDelivered(id);
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(seller);
        vm.expectRevert(IX407Deals.TooLate.selector);
        deals.markDelivered(id);
    }

    function test_onlyTheBuyerConfirmsOrDisputes() public {
        uint256 id = _delivered(100 * U);
        vm.prank(stranger);
        vm.expectRevert(IX407Deals.NotBuyer.selector);
        deals.confirm(id);
        vm.prank(seller);
        vm.expectRevert(IX407Deals.NotBuyer.selector);
        deals.dispute(id);
    }

    function test_disputeInsideTheWindowOnly() public {
        uint256 id = _delivered(100 * U);
        vm.warp(block.timestamp + WINDOW);
        vm.prank(buyer);
        vm.expectRevert(IX407Deals.TooLate.selector);
        deals.dispute(id);
        uint256 id2 = _delivered(50 * U);
        vm.warp(block.timestamp + WINDOW - 1);
        vm.prank(buyer);
        deals.dispute(id2);
        assertEq(uint8(deals.deals(id2).status), uint8(IX407Deals.Status.Disputed));
        assertEq(deals.deals(id2).disputedAt, block.timestamp);
    }

    function test_aDisputeBlocksTheSilentRelease() public {
        uint256 id = _delivered(100 * U);
        vm.prank(buyer);
        deals.dispute(id);
        vm.warp(block.timestamp + WINDOW + 1);
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.release(id);
    }

    // ------------------------------------------------------------------ rulings

    function test_rulingRefundsTheBuyerFromTheBond() public {
        uint256 id = _delivered(100 * U);
        vm.prank(buyer);
        deals.dispute(id);
        uint256 b0 = _bal(buyer);
        vm.prank(arb);
        deals.rule(id, 100 * U);
        assertEq(_bal(buyer) - b0, 100 * U);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Ruled));
        assertEq(_bal(address(deals)), 0);
    }

    function test_rulingCanSplitTheBond() public {
        uint256 id = _delivered(100 * U);
        vm.prank(buyer);
        deals.dispute(id);
        uint256 b0 = _bal(buyer);
        uint256 s0 = _bal(seller);
        vm.expectEmit(true, false, false, true);
        emit IX407Deals.Ruled(id, 30 * U, 30 * U, 70 * U);
        vm.prank(arb);
        deals.rule(id, 30 * U);
        assertEq(_bal(buyer) - b0, 30 * U);
        assertEq(_bal(seller) - s0, 70 * U);
    }

    function test_rulingForTheSellerReleasesTheBond() public {
        uint256 id = _delivered(100 * U);
        vm.prank(buyer);
        deals.dispute(id);
        uint256 s0 = _bal(seller);
        vm.prank(arb);
        deals.rule(id, 0);
        assertEq(_bal(seller) - s0, 100 * U);
    }

    function test_aRulingNeverMovesMoreThanTheBond() public {
        uint256 id = _delivered(100 * U);
        uint256 other = _delivered(40 * U); // a second bond sits in the contract and must stay untouched
        vm.prank(buyer);
        deals.dispute(id);
        uint256 b0 = _bal(buyer);
        vm.prank(arb);
        deals.rule(id, type(uint256).max);
        assertEq(_bal(buyer) - b0, 100 * U, "capped at the bond of this deal");
        assertEq(_bal(address(deals)), 40 * U, "the other deal's bond is intact");
        assertEq(uint8(deals.deals(other).status), uint8(IX407Deals.Status.Delivered));
    }

    function test_onlyTheArbiterRules_andOnlyOnADisputedDeal() public {
        uint256 id = _delivered(100 * U);
        vm.prank(arb);
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.rule(id, 1); // not disputed: the arbiter cannot touch it
        vm.prank(buyer);
        deals.dispute(id);
        vm.prank(seller);
        vm.expectRevert(IX407Deals.NotArbiter.selector);
        deals.rule(id, 0);
        vm.prank(arb);
        deals.rule(id, 0);
        vm.prank(arb);
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.rule(id, 0); // a ruling is final
    }

    function test_noRulingAfterTheRulingTimeRefundsTheBuyer() public {
        uint256 id = _delivered(100 * U);
        vm.prank(buyer);
        deals.dispute(id);
        vm.expectRevert(IX407Deals.TooEarly.selector);
        deals.expireDispute(id);
        vm.warp(block.timestamp + deals.RULING_TIME());
        uint256 b0 = _bal(buyer);
        vm.prank(stranger);
        deals.expireDispute(id);
        assertEq(_bal(buyer) - b0, 100 * U);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Refunded));
    }

    // ------------------------------------------------------------------ nothing delivered

    function test_buyerDisputesAnUndeliveredDealAfterTheDeadline() public {
        uint256 id = _open(100 * U);
        vm.prank(buyer);
        vm.expectRevert(IX407Deals.TooEarly.selector);
        deals.dispute(id); // the seller still has time
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(buyer);
        deals.dispute(id);
        vm.prank(arb);
        deals.rule(id, 100 * U);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Ruled));
    }

    function test_undeliveredDisputeWindowCloses() public {
        uint256 id = _open(100 * U);
        vm.warp(block.timestamp + 1 days + WINDOW + 1);
        vm.prank(buyer);
        vm.expectRevert(IX407Deals.TooLate.selector);
        deals.dispute(id);
    }

    function test_sellerCancelsAnOpenDealAndGetsTheBondBack() public {
        uint256 id = _open(100 * U);
        uint256 s0 = _bal(seller);
        vm.prank(seller);
        deals.cancel(id);
        assertEq(_bal(seller) - s0, 100 * U);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Cancelled));
    }

    function test_strangerCancelsOnlyAfterDeadlinePlusWindow() public {
        uint256 id = _open(100 * U);
        vm.prank(stranger);
        vm.expectRevert(IX407Deals.NotSeller.selector);
        deals.cancel(id);
        vm.warp(block.timestamp + 1 days + WINDOW + 1);
        vm.prank(stranger);
        deals.cancel(id);
        assertEq(uint8(deals.deals(id).status), uint8(IX407Deals.Status.Cancelled));
    }

    function test_cannotCancelOnceDelivered() public {
        uint256 id = _delivered(100 * U);
        vm.prank(seller);
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.cancel(id);
    }

    function test_unknownDealReverts() public {
        vm.expectRevert(IX407Deals.WrongStatus.selector);
        deals.release(99);
        vm.expectRevert();
        deals.deals(0);
    }

    function test_disputeUntilView() public {
        uint256 id = _open(100 * U);
        assertEq(deals.disputeUntil(id), block.timestamp + 1 days + WINDOW);
        vm.prank(seller);
        deals.markDelivered(id);
        assertEq(deals.disputeUntil(id), block.timestamp + WINDOW);
    }

    function testFuzz_theContractHoldsExactlyTheOpenBonds(uint96 a, uint96 b, uint8 outcome) public {
        uint256 bondA = bound(a, 1, 500 * U);
        uint256 bondB = bound(b, 1, 400 * U);
        uint256 idA = _delivered(bondA);
        uint256 idB = _delivered(bondB);
        vm.prank(buyer);
        deals.dispute(idA);
        vm.prank(arb);
        deals.rule(idA, uint256(outcome) * bondA / 255);
        assertEq(_bal(address(deals)), bondB);
        vm.warp(block.timestamp + WINDOW);
        deals.release(idB);
        assertEq(_bal(address(deals)), 0);
    }
}
