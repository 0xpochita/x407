// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {X407CircleV2} from "../src/X407CircleV2.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407CircleV2} from "../src/interfaces/IX407CircleV2.sol";
import {MockUSD} from "../src/MockUSD.sol";

/// @dev Shared setup of the X407CircleV2 tests. Epoch 1 starts at 10_000; Open 1000, Clearing 500, Payment 500, so
/// epoch 1 is Final from 12_000 and epoch `e` starts at 10_000 + (e - 1) * 1000.
abstract contract CircleV2Base is Test {
    uint256 internal constant U = 1e6;
    uint64 internal constant EPOCH = 1000;
    uint64 internal constant CLEARING = 500;
    uint64 internal constant PAYMENT = 500;
    uint256 internal constant START = 10_000;

    MockUSD internal usd;
    X407CircleV2 internal c;
    uint256 internal ka = 0xA11CE; // debtor
    uint256 internal kb = 0xB0B; // creditor
    uint256 internal kd = 0xD0D; // third member
    uint256 internal kdelegate = 0xDE1E6A7E; // voucher key of a
    uint256 internal krelayer = 0x2E1A7E2;
    address internal a;
    address internal b;
    address internal d;
    address internal delegate;
    address internal relayer;

    function setUp() public virtual {
        vm.warp(START);
        usd = new MockUSD();
        c = _circle(8000);
        a = vm.addr(ka);
        b = vm.addr(kb);
        d = vm.addr(kd);
        delegate = vm.addr(kdelegate);
        relayer = vm.addr(krelayer);
        _join(c, a);
        _join(c, b);
        _join(c, d);
    }

    function _circle(uint16 limit) internal returns (X407CircleV2 g) {
        g = new X407CircleV2(
            address(usd), IX407Circle.Params({limitBps: limit, growthBps: 1000, feeBps: 0, cap: 100_000 * U}), EPOCH, CLEARING, PAYMENT, address(0)
        );
    }

    function _join(X407CircleV2 g, address who) internal {
        usd.faucet(who, 5000 * U);
        vm.startPrank(who);
        usd.approve(address(g), type(uint256).max);
        g.join(1000 * U);
        vm.stopPrank();
    }

    function _voucher(uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) internal pure returns (IX407Circle.Voucher memory) {
        return IX407Circle.Voucher({epoch: epoch, debtor: debtor, creditor: creditor, cumulative: cumulative, nonce: nonce});
    }

    /// @dev `signerKey` signs a voucher of `debtor` for the current epoch and it is submitted.
    function _vouchAs(uint256 signerKey, address debtor, address creditor, uint256 cumulative, uint64 nonce) internal {
        IX407Circle.Voucher memory v = _voucher(c.currentEpoch(), debtor, creditor, cumulative, nonce);
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(signerKey, c.voucherDigest(v));
        c.registerVoucher(v, abi.encodePacked(r, s, vv));
    }

    function _vouch(uint256 key, address creditor, uint256 cumulative) internal {
        _vouchAs(key, vm.addr(key), creditor, cumulative, 1);
    }

    function _toEpochOpen(uint64 epoch) internal {
        vm.warp(START + uint256(epoch - 1) * EPOCH);
    }

    /// @dev First second of the Payment phase of `epoch`.
    function _toPayment(uint64 epoch) internal {
        vm.warp(START + uint256(epoch - 1) * EPOCH + EPOCH + CLEARING);
    }

    function _toFinal(uint64 epoch) internal {
        vm.warp(START + uint256(epoch - 1) * EPOCH + EPOCH + CLEARING + PAYMENT);
    }

    function _action(address member, IX407CircleV2.ActionKind kind, uint64 epoch, address cp, uint256 amount, uint256 maxFee)
        internal
        view
        returns (IX407CircleV2.Action memory)
    {
        return IX407CircleV2.Action({
            member: member,
            kind: kind,
            epoch: epoch,
            counterparty: cp,
            amount: amount,
            maxFee: maxFee,
            nonce: c.actionNonceOf(member),
            deadline: uint64(block.timestamp + 3600)
        });
    }

    function _sign(uint256 key, IX407CircleV2.Action memory act) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, c.actionDigest(act));
        return abi.encodePacked(r, s, v);
    }

    /// @dev a owes `amount` to b in epoch 1 and defaults at Final: a is Suspended, the stake is gone.
    function _defaultAB(uint256 amount) internal {
        _vouch(ka, b, amount);
        _toFinal(1);
        c.settleFromStake(1, a, b);
    }
}
