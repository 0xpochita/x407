// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {AssetEscrow} from "../src/AssetEscrow.sol";
import {IAssetEscrow} from "../src/interfaces/IAssetEscrow.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {MockAssetToken} from "../src/MockAssets.sol";

/// @dev Burns 1% of every transfer.
contract FeeToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            value -= fee;
        }
        super._update(from, to, value);
    }
}

/// @dev Stands in for the Hedera Token Service system contract at 0x167.
contract HtsStub {
    int256 public code; // 0 reads as SUCCESS (22): vm.etch copies code, not storage
    address public lastAccount;
    address public lastToken;

    function setCode(int256 c) external {
        code = c;
    }

    function associateToken(address account, address token) external returns (int256) {
        lastAccount = account;
        lastToken = token;
        return code == 0 ? int256(22) : code;
    }
}

contract TokenEscrowTest is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;

    MockUSD internal usd;
    X407Circle internal c;
    AssetEscrow internal esc;
    MockAssetToken internal tok;
    uint256 internal ka = 0xA11CE; // buyer
    uint256 internal kb = 0xB0B; // seller
    address internal a;
    address internal b;

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = new X407Circle(address(usd), IX407Circle.Params({limitBps: 8000, growthBps: 0, feeBps: 0, cap: 100_000 * U}), EPOCH, CLEARING, PAYMENT, address(0));
        esc = new AssetEscrow(address(c), address(this));
        tok = new MockAssetToken();
        esc.setAssetAllowed(address(tok), true);
        a = vm.addr(ka);
        b = vm.addr(kb);
        _join(a);
        _join(b);
        tok.mint(b, 1_000 ether);
        vm.prank(b);
        tok.approve(address(esc), type(uint256).max);
    }

    function _join(address who) internal {
        usd.faucet(who, 5000 * U);
        vm.startPrank(who);
        usd.approve(address(c), type(uint256).max);
        c.join(1000 * U);
        vm.stopPrank();
    }

    function _vouch(uint256 cumulative, uint64 nonce) internal {
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: 1, debtor: a, creditor: b, cumulative: cumulative, nonce: nonce});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(ka, c.voucherDigest(v));
        c.registerVoucher(v, abi.encodePacked(r, s, vv));
    }

    function _lock(uint256 amount, uint256 price) internal returns (uint256) {
        vm.prank(b);
        return esc.lockAsset(a, address(tok), IAssetEscrow.Kind.ERC20, 0, amount, price, 1);
    }

    function test_lockHoldsTheTokens() public {
        uint256 id = _lock(300 ether, 100 * U);
        assertEq(tok.balanceOf(address(esc)), 300 ether);
        assertEq(tok.balanceOf(b), 700 ether);
        IAssetEscrow.Deal memory d = esc.deals(id);
        assertEq(uint8(d.kind), uint8(IAssetEscrow.Kind.ERC20));
        assertEq(d.amount, 300 ether);
        assertEq(d.threshold, 100 * U);
    }

    function test_completeSendsTheTokensToTheBuyerOnceCashIsPaid() public {
        uint256 id = _lock(300 ether, 100 * U);
        _vouch(100 * U, 1);
        vm.warp(c.epochStart(1) + EPOCH + CLEARING);
        vm.expectRevert(IAssetEscrow.NotPaidYet.selector);
        esc.completeEscrow(id);
        vm.prank(a);
        c.settle(1, b);
        esc.completeEscrow(id);
        assertEq(tok.balanceOf(a), 300 ether);
        assertEq(tok.balanceOf(address(esc)), 0);
    }

    function test_refundReturnsTheTokensWhenUnpaidAtFinal() public {
        uint256 id = _lock(300 ether, 100 * U);
        vm.warp(c.epochStart(1) + EPOCH + CLEARING);
        vm.expectRevert(IAssetEscrow.NotFinalYet.selector);
        esc.refundEscrow(id);
        vm.warp(c.epochStart(1) + EPOCH + CLEARING + PAYMENT);
        esc.refundEscrow(id);
        assertEq(tok.balanceOf(b), 1_000 ether);
    }

    function test_tokenIdMustBeZeroAndTheAmountPositive() public {
        vm.startPrank(b);
        vm.expectRevert(IAssetEscrow.BadDeal.selector);
        esc.lockAsset(a, address(tok), IAssetEscrow.Kind.ERC20, 5, 1 ether, 10 * U, 1);
        vm.expectRevert(IAssetEscrow.BadDeal.selector);
        esc.lockAsset(a, address(tok), IAssetEscrow.Kind.ERC20, 0, 0, 10 * U, 1);
        vm.stopPrank();
    }

    function test_onlyAllowlistedTokensAndNeedsAllowance() public {
        MockAssetToken other = new MockAssetToken();
        other.mint(b, 10 ether);
        vm.prank(b);
        vm.expectRevert(IAssetEscrow.AssetNotAllowed.selector);
        esc.lockAsset(a, address(other), IAssetEscrow.Kind.ERC20, 0, 1 ether, 10 * U, 1);
        vm.prank(b);
        tok.approve(address(esc), 0);
        vm.prank(b);
        vm.expectRevert();
        esc.lockAsset(a, address(tok), IAssetEscrow.Kind.ERC20, 0, 1 ether, 10 * U, 1);
    }

    function test_aTokenThatDeliversLessIsRefused() public {
        FeeToken fee = new FeeToken();
        esc.setAssetAllowed(address(fee), true);
        fee.mint(b, 100 ether);
        vm.startPrank(b);
        fee.approve(address(esc), type(uint256).max);
        vm.expectRevert(IAssetEscrow.BadDeal.selector);
        esc.lockAsset(a, address(fee), IAssetEscrow.Kind.ERC20, 0, 10 ether, 10 * U, 1);
        vm.stopPrank();
        assertEq(fee.balanceOf(b), 100 ether, "the failed lock moved nothing");
    }

    function test_fuzz_lockedTokensAreReturnedInFull(uint96 amount) public {
        amount = uint96(bound(amount, 1, 1_000 ether));
        uint256 id = _lock(amount, 10 * U);
        vm.warp(c.epochStart(1) + EPOCH + CLEARING + PAYMENT);
        esc.refundEscrow(id);
        assertEq(tok.balanceOf(b), 1_000 ether);
        assertEq(tok.balanceOf(address(esc)), 0);
    }

    function test_associateCallsTheHederaTokenService() public {
        vm.etch(address(0x167), address(new HtsStub()).code);
        esc.associate(address(tok));
        assertEq(HtsStub(address(0x167)).lastAccount(), address(esc));
        assertEq(HtsStub(address(0x167)).lastToken(), address(tok));
        HtsStub(address(0x167)).setCode(194); // already associated is fine
        esc.associate(address(tok));
        HtsStub(address(0x167)).setCode(167); // anything else is not
        vm.expectRevert(abi.encodeWithSelector(IAssetEscrow.AssociateFailed.selector, int64(167)));
        esc.associate(address(tok));
    }
}
