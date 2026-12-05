// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {AssetEscrow} from "../src/AssetEscrow.sol";
import {IAssetEscrow} from "../src/interfaces/IAssetEscrow.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {MockAsset721, MockAsset1155} from "../src/MockAssets.sol";

contract AssetEscrowTest is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;

    MockUSD internal usd;
    X407Circle internal c;
    AssetEscrow internal esc;
    MockAsset721 internal nft;
    MockAsset1155 internal ft;

    uint256 internal ka = 0xA11CE; // buyer
    uint256 internal kb = 0xB0B; // seller
    uint256 internal kc = 0xCA401;
    address internal a;
    address internal b;
    address internal d3;
    address internal outsider = address(0xBAD);

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = _circle(8000);
        esc = new AssetEscrow(address(c), address(this));
        nft = new MockAsset721();
        ft = new MockAsset1155();
        esc.setAssetAllowed(address(nft), true);
        esc.setAssetAllowed(address(ft), true);
        a = vm.addr(ka);
        b = vm.addr(kb);
        d3 = vm.addr(kc);
        _join(c, a);
        _join(c, b);
        _join(c, d3);
        nft.mint(b, 1);
        ft.mint(b, 7, 50);
        vm.startPrank(b);
        nft.setApprovalForAll(address(esc), true);
        ft.setApprovalForAll(address(esc), true);
        vm.stopPrank();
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

    function _vouch(uint256 key, address creditor, uint256 cumulative, uint64 nonce) internal {
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: c.currentEpoch(), debtor: vm.addr(key), creditor: creditor, cumulative: cumulative, nonce: nonce});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, c.voucherDigest(v));
        c.registerVoucher(v, abi.encodePacked(r, s, vv));
    }

    function _lock721(uint256 price) internal returns (uint256) {
        vm.prank(b);
        return esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, price, 1);
    }

    function _toPayment() internal {
        vm.warp(c.epochStart(1) + EPOCH + CLEARING);
    }

    function _toFinal() internal {
        vm.warp(c.epochStart(1) + EPOCH + CLEARING + PAYMENT);
    }

    // ------------------------------------------------------------------ allowlist and lock

    function test_onlyOwnerManagesTheAllowlist() public {
        vm.prank(outsider);
        vm.expectRevert(IAssetEscrow.NotOwner.selector);
        esc.setAssetAllowed(address(nft), false);
        esc.setAssetAllowed(address(nft), false);
        assertFalse(esc.assetAllowed(address(nft)));
        vm.prank(b);
        vm.expectRevert(IAssetEscrow.AssetNotAllowed.selector);
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 10 * U, 1);
    }

    function test_lockMovesTheAssetIntoTheEscrow() public {
        uint256 id = _lock721(100 * U);
        assertEq(id, 1);
        assertEq(nft.ownerOf(1), address(esc));
        IAssetEscrow.Deal memory d = esc.deals(1);
        assertEq(d.seller, b);
        assertEq(d.buyer, a);
        assertEq(d.price, 100 * U);
        assertEq(d.threshold, 100 * U);
        assertEq(uint8(d.status), uint8(IAssetEscrow.Status.Locked));
        assertEq(esc.dealCount(), 1);
    }

    function test_lockErc1155() public {
        vm.prank(b);
        uint256 id = esc.lockAsset(a, address(ft), IAssetEscrow.Kind.ERC1155, 7, 20, 40 * U, 1);
        assertEq(ft.balanceOf(address(esc), 7), 20);
        assertEq(ft.balanceOf(b, 7), 30);
        _vouch(ka, b, 40 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        esc.completeEscrow(id);
        assertEq(ft.balanceOf(a, 7), 20);
    }

    function test_lockRejectsBadDeals() public {
        vm.startPrank(b);
        vm.expectRevert(IAssetEscrow.BadDeal.selector); // zero price
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 0, 1);
        vm.expectRevert(IAssetEscrow.BadDeal.selector); // ERC-721 amount must be 1
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 2, 1, 1);
        vm.expectRevert(IAssetEscrow.BadDeal.selector); // sells to itself
        esc.lockAsset(b, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1, 1);
        vm.expectRevert(IAssetEscrow.BadDeal.selector); // buyer is not a member
        esc.lockAsset(outsider, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1, 1);
        vm.stopPrank();
        vm.prank(outsider);
        vm.expectRevert(IAssetEscrow.BadDeal.selector); // seller is not a member
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1, 1);
    }

    function test_lockOnlyForCurrentOrFutureOpenEpoch() public {
        vm.warp(c.epochStart(1) + EPOCH); // epoch 2 is current
        vm.prank(b);
        vm.expectRevert(IAssetEscrow.BadDeal.selector);
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1, 1);
        vm.prank(b);
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1, 2);
    }

    // ------------------------------------------------------------------ completion

    function test_completeAfterTheBuyerPaysCash() public {
        _lock721(100 * U);
        _vouch(ka, b, 100 * U, 1);
        vm.expectRevert(IAssetEscrow.NotPaidYet.selector);
        esc.completeEscrow(1);
        _toPayment();
        vm.expectRevert(IAssetEscrow.NotPaidYet.selector); // voucher registered, cash not yet paid
        esc.completeEscrow(1);
        vm.prank(a);
        c.settle(1, b);
        assertTrue(esc.isPaid(1));
        vm.prank(outsider);
        esc.completeEscrow(1);
        assertEq(nft.ownerOf(1), a);
        assertEq(uint8(esc.deals(1).status), uint8(IAssetEscrow.Status.Completed));
        vm.expectRevert(IAssetEscrow.NotLocked.selector);
        esc.completeEscrow(1);
    }

    function test_completeWhenTheDebtIsClearedByACycle() public {
        _lock721(100 * U);
        _vouch(ka, b, 100 * U, 1); // a pays for the asset with credit
        _vouch(kb, d3, 100 * U, 1); // b owes d3 100
        _vouch(kc, a, 100 * U, 1); // d3 owes a 100: the ring a -> b -> d3 -> a
        vm.warp(c.epochStart(1) + EPOCH);
        address[] memory cyc = new address[](3);
        cyc[0] = a;
        cyc[1] = b;
        cyc[2] = d3;
        c.clearCycle(1, cyc);
        assertEq(c.remaining(1, a, b), 0);
        assertTrue(esc.isPaid(1), "cleared credit pays for the deal");
        esc.completeEscrow(1);
        assertEq(nft.ownerOf(1), a);
    }

    function test_olderDebtCannotPayForTheDeal() public {
        _vouch(ka, b, 100 * U, 1); // unrelated debt a owes b
        _lock721(100 * U); // threshold 200
        assertEq(esc.deals(1).threshold, 200 * U);
        _toPayment();
        vm.prank(a);
        c.settle(1, b); // pays the old 100
        vm.expectRevert(IAssetEscrow.NotPaidYet.selector);
        esc.completeEscrow(1);
    }

    function test_twoDealsOfOnePairAreFifo() public {
        nft.mint(b, 2);
        _lock721(60 * U);
        vm.prank(b);
        esc.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 2, 1, 40 * U, 1);
        assertEq(esc.deals(1).threshold, 60 * U);
        assertEq(esc.deals(2).threshold, 100 * U);
        _vouch(ka, b, 60 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        assertTrue(esc.isPaid(1));
        assertFalse(esc.isPaid(2));
    }

    // ------------------------------------------------------------------ refund

    function test_refundOnlyAfterFinalAndOnlyIfUnpaid() public {
        _lock721(100 * U);
        vm.expectRevert(IAssetEscrow.NotFinalYet.selector);
        esc.refundEscrow(1);
        _toPayment();
        vm.expectRevert(IAssetEscrow.NotFinalYet.selector);
        esc.refundEscrow(1);
        _toFinal();
        vm.prank(outsider);
        esc.refundEscrow(1);
        assertEq(nft.ownerOf(1), b);
        assertEq(uint8(esc.deals(1).status), uint8(IAssetEscrow.Status.Refunded));
        vm.expectRevert(IAssetEscrow.NotLocked.selector);
        esc.completeEscrow(1);
    }

    function test_paidDealCannotBeRefunded() public {
        _lock721(100 * U);
        _vouch(ka, b, 100 * U, 1);
        _toPayment();
        vm.prank(a);
        c.settle(1, b);
        _toFinal();
        vm.expectRevert(IAssetEscrow.NotLocked.selector);
        esc.refundEscrow(1);
        esc.completeEscrow(1);
        assertEq(nft.ownerOf(1), a);
    }

    function test_defaultWithAStakeThatCoversStillCompletesTheDeal() public {
        _lock721(100 * U);
        _vouch(ka, b, 100 * U, 1);
        _toFinal();
        c.settleFromStake(1, a, b); // seller is made whole from the stake
        assertTrue(esc.isPaid(1));
        esc.completeEscrow(1);
        assertEq(nft.ownerOf(1), a);
    }

    function test_defaultWithALossRefundsTheAssetToTheSeller() public {
        // a 200% circle: a can owe more than its stake, so the seller can lose money
        X407Circle wide = _circle(20_000);
        AssetEscrow e2 = new AssetEscrow(address(wide), address(this));
        e2.setAssetAllowed(address(nft), true);
        _join(wide, a);
        _join(wide, b);
        vm.prank(b);
        nft.setApprovalForAll(address(e2), true);
        vm.prank(b);
        e2.lockAsset(a, address(nft), IAssetEscrow.Kind.ERC721, 1, 1, 1500 * U, 1);
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: 1, debtor: a, creditor: b, cumulative: 1500 * U, nonce: 1});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(ka, wide.voucherDigest(v));
        wide.registerVoucher(v, abi.encodePacked(r, s, vv));
        vm.warp(wide.epochStart(1) + EPOCH + CLEARING + PAYMENT);
        wide.settleFromStake(1, a, b); // takes the 1000 stake, 500 is a loss
        assertEq(wide.lossOf(1, a, b), 500 * U);
        assertFalse(e2.isPaid(1));
        e2.refundEscrow(1);
        assertEq(nft.ownerOf(1), b);
    }
}
