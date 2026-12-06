// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {X407CircleV2} from "../src/X407CircleV2.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {AssetEscrow} from "../src/AssetEscrow.sol";
import {X407Bundles} from "../src/X407Bundles.sol";
import {X407Deals} from "../src/X407Deals.sol";
import {OwnershipEscrow} from "../src/OwnershipEscrow.sol";
import {MockAsset721, MockAsset1155, MockAssetToken, MockOwnable} from "../src/MockAssets.sol";

/// @notice Deploys the contracts of the parity features without touching the live circle. Simulate without `--broadcast`.
///   MODE=addons  X407Deals + OwnershipEscrow (+ a MockOwnable for a demo) against the live circle X407_CIRCLE.
///   MODE=circle  X407CircleV2 alone (a separate circle with auto-settle, voucher key, relayer fee, exit, reactivation); nothing else.
///   MODE=v2      a second circle with auto-settle (same token, new genesis, members must join again) plus the contracts
///                that are bound to a circle: AssetEscrow (+ allowlist of the live mocks), X407Bundles, X407Deals,
///                OwnershipEscrow. MockUSD and AccessGrantRegistry are shared with the live deployment.
/// Env: X407_CIRCLE (addons), SETTLEMENT_TOKEN (v2), ARBITER [default: the deployer; later set the timelock],
/// LIMIT_BPS 8000, GROWTH_BPS 1000, FEE_BPS 10, CAP 10_000 mUSD, EPOCH_LENGTH 300, CLEARING_WINDOW 180, PAYMENT_WINDOW 180.
contract DeployParity is Script {
    function run() external {
        require(block.chainid == 296, "DeployParity: Hedera testnet (296) only");
        bytes32 mode = keccak256(bytes(vm.envOr("MODE", string("addons"))));
        address arbiter = vm.envOr("ARBITER", msg.sender);
        vm.startBroadcast();
        address circle;
        bool alone = mode == keccak256("circle");
        if (mode == keccak256("v2") || alone) {
            address token = vm.envAddress("SETTLEMENT_TOKEN");
            IX407Circle.Params memory p = IX407Circle.Params({
                limitBps: uint16(vm.envOr("LIMIT_BPS", uint256(8000))),
                growthBps: uint16(vm.envOr("GROWTH_BPS", uint256(1000))),
                feeBps: uint16(vm.envOr("FEE_BPS", uint256(10))),
                cap: vm.envOr("CAP", uint256(10_000 * 1e6))
            });
            circle = address(
                new X407CircleV2(
                    token,
                    p,
                    uint64(vm.envOr("EPOCH_LENGTH", uint256(300))),
                    uint64(vm.envOr("CLEARING_WINDOW", uint256(180))),
                    uint64(vm.envOr("PAYMENT_WINDOW", uint256(180))),
                    address(0)
                )
            );
            console.log("X407CircleV2      ", circle);
            if (!alone) {
                AssetEscrow escrow = new AssetEscrow(circle, msg.sender);
                escrow.setAssetAllowed(vm.envAddress("MOCK_721"), true);
                escrow.setAssetAllowed(vm.envAddress("MOCK_1155"), true);
                escrow.setAssetAllowed(vm.envAddress("MOCK_TOKEN"), true);
                console.log("AssetEscrow      ", address(escrow));
                console.log("X407Bundles      ", address(new X407Bundles(circle)));
            }
        } else {
            circle = vm.envAddress("X407_CIRCLE");
        }
        if (!alone) {
            console.log("X407Deals        ", address(new X407Deals(circle, arbiter)));
            console.log("OwnershipEscrow  ", address(new OwnershipEscrow(circle)));
        }
        if (mode == keccak256("addons")) console.log("MockOwnable      ", address(new MockOwnable(msg.sender, "x407 demo project")));
        vm.stopBroadcast();
    }
}
