// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {X407Bundles} from "../src/X407Bundles.sol";
import {IX407Bundles} from "../src/interfaces/IX407Bundles.sol";
import {MockUSD} from "../src/MockUSD.sol";

contract X407BundlesTest is Test {
    uint256 internal constant U = 1e6;
    MockUSD internal usd;
    X407Circle internal c;
    X407Bundles internal bun;
    uint256[3] internal keys = [uint256(0xA11CE), 0xB0B, 0xCA401];
    address internal a;
    address internal b;
    address internal d;

    function setUp() public {
        vm.warp(10_000);
        usd = new MockUSD();
        c = new X407Circle(address(usd), IX407Circle.Params({limitBps: 8000, growthBps: 0, feeBps: 0, cap: 100_000 * U}), 1000, 500, 500, address(0));
        bun = new X407Bundles(address(c));
        a = vm.addr(keys[0]);
        b = vm.addr(keys[1]);
        d = vm.addr(keys[2]);
        address[3] memory ms = [a, b, d];
        for (uint256 i = 0; i < 3; ++i) {
            usd.faucet(ms[i], 2000 * U);
            vm.startPrank(ms[i]);
            usd.approve(address(c), type(uint256).max);
            c.join(1000 * U); // limit 800
            vm.stopPrank();
        }
    }

    function _leg(uint256 key, address creditor, uint256 cumulative, uint64 nonce) internal view returns (IX407Bundles.Leg memory l) {
        IX407Circle.Voucher memory v = IX407Circle.Voucher({epoch: 1, debtor: vm.addr(key), creditor: creditor, cumulative: cumulative, nonce: nonce});
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, c.voucherDigest(v));
        l = IX407Bundles.Leg({debtor: v.debtor, creditor: creditor, cumulative: cumulative, nonce: nonce, voucherSignature: abi.encodePacked(r, s, vv)});
    }

    /// @dev Ring of three: a -> b 100, b -> d 90, d -> a 80.
    function _ring() internal view returns (IX407Bundles.Bundle memory bd) {
        bd.epoch = 1;
        bd.parties = new address[](3);
        bd.parties[0] = a;
        bd.parties[1] = b;
        bd.parties[2] = d;
        bd.legs = new IX407Bundles.Leg[](3);
        bd.legs[0] = _leg(keys[0], b, 100 * U, 1);
        bd.legs[1] = _leg(keys[1], d, 90 * U, 1);
        bd.legs[2] = _leg(keys[2], a, 80 * U, 1);
        bd.salt = bytes32(uint256(1));
    }

    function _sigs(IX407Bundles.Bundle memory bd) internal view returns (bytes[] memory s) {
        bytes32 digest = bun.partyDigest(bun.termsHashOf(bd));
        s = new bytes[](3);
        for (uint256 i = 0; i < 3; ++i) {
            (uint8 vv, bytes32 r, bytes32 ss) = vm.sign(keys[i], digest);
            s[i] = abi.encodePacked(r, ss, vv);
        }
    }

    function test_commitRegistersEveryLegAtOnce() public {
        IX407Bundles.Bundle memory bd = _ring();
        bytes32 h = bun.commitBundle(bd, _sigs(bd));
        assertEq(h, bun.termsHashOf(bd));
        assertTrue(bun.isCommitted(h));
        assertEq(c.remaining(1, a, b), 100 * U);
        assertEq(c.remaining(1, b, d), 90 * U);
        assertEq(c.remaining(1, d, a), 80 * U);
        assertEq(c.exposure(a), 100 * U);
    }

    function test_aMissingOrWrongPartySignatureRejectsTheBundle() public {
        IX407Bundles.Bundle memory bd = _ring();
        bytes[] memory s = _sigs(bd);
        s[1] = s[0]; // b's slot carries a's signature
        vm.expectRevert(abi.encodeWithSelector(IX407Bundles.BadPartySignature.selector, b));
        bun.commitBundle(bd, s);
        bytes[] memory two = new bytes[](2);
        two[0] = s[0];
        two[1] = s[2];
        vm.expectRevert(IX407Bundles.BadBundle.selector);
        bun.commitBundle(bd, two);
    }

    function test_changingATermAfterSigningInvalidatesThePartySignatures() public {
        IX407Bundles.Bundle memory bd = _ring();
        bytes[] memory s = _sigs(bd);
        bd.salt = bytes32(uint256(2));
        vm.expectRevert();
        bun.commitBundle(bd, s);
    }

    function test_aBundleCommitsOnce() public {
        IX407Bundles.Bundle memory bd = _ring();
        bytes[] memory s = _sigs(bd);
        bun.commitBundle(bd, s);
        vm.expectRevert(IX407Bundles.AlreadyCommitted.selector);
        bun.commitBundle(bd, s);
    }

    function test_aLegOverTheLimitRevertsEveryLeg() public {
        IX407Bundles.Bundle memory bd = _ring();
        bd.legs[2] = _leg(keys[2], a, 801 * U, 1); // above d's limit of 800
        bytes[] memory s = _sigs(bd);
        vm.expectRevert(IX407Circle.OverLimit.selector);
        bun.commitBundle(bd, s);
        assertEq(c.remaining(1, a, b), 0, "no leg was registered");
        assertEq(c.exposure(a), 0);
        assertFalse(bun.isCommitted(bun.termsHashOf(bd)));
    }

    function test_aStaleLegRevertsEveryLeg() public {
        IX407Bundles.Bundle memory old = _ring();
        bun.commitBundle(old, _sigs(old));
        IX407Bundles.Bundle memory again = _ring();
        again.salt = bytes32(uint256(9)); // new terms, same leg vouchers: the circle sees stale vouchers
        bytes[] memory s2 = _sigs(again);
        vm.expectRevert(IX407Circle.StaleVoucher.selector);
        bun.commitBundle(again, s2);
    }

    function test_legsMustBelongToTheParties() public {
        IX407Bundles.Bundle memory bd = _ring();
        bd.parties = new address[](2);
        bd.parties[0] = a;
        bd.parties[1] = b;
        bytes[] memory s = new bytes[](2);
        vm.expectRevert(IX407Bundles.BadBundle.selector); // leg b -> d has a creditor outside the parties
        bun.commitBundle(bd, s);
    }

    function test_duplicatePartyAndEmptyLegsAreRejected() public {
        IX407Bundles.Bundle memory bd = _ring();
        bd.parties[2] = a;
        bytes[] memory s = _sigs(_ring());
        vm.expectRevert(IX407Bundles.BadBundle.selector);
        bun.commitBundle(bd, s);
        bd = _ring();
        bd.legs = new IX407Bundles.Leg[](0);
        vm.expectRevert(IX407Bundles.BadBundle.selector);
        bun.commitBundle(bd, s);
    }

    function test_theBundledRingClearsLikeAnyOther() public {
        IX407Bundles.Bundle memory bd = _ring();
        bun.commitBundle(bd, _sigs(bd));
        vm.warp(c.epochStart(1) + 1000);
        address[] memory cyc = new address[](3);
        cyc[0] = a;
        cyc[1] = b;
        cyc[2] = d;
        assertEq(c.clearCycle(1, cyc), 80 * U);
    }
}
