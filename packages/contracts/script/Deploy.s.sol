// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {MockAsset721, MockAsset1155, MockAssetToken} from "../src/MockAssets.sol";
import {AssetEscrow} from "../src/AssetEscrow.sol";
import {X407Bundles} from "../src/X407Bundles.sol";
import {AccessGrantRegistry} from "../src/AccessGrantRegistry.sol";

/// @notice Deploys the x407 barter contracts on Hedera testnet (chain 296):
/// MockUSD (unless SETTLEMENT_TOKEN), X407Circle, AssetEscrow (+ two allowlisted mock assets), X407Bundles, AccessGrantRegistry.
///   forge script script/Deploy.s.sol --rpc-url https://testnet.hashio.io/api --account <keystore> --sender <addr> --broadcast --legacy
/// Optional env (defaults): SETTLEMENT_TOKEN, CIRCLE_OWNER [0x0 = open circle], TIMELOCK_DELAY [unset: no timelock; when set
/// the circle owner is a new TimelockController with the deployer as proposer/executor], LIMIT_BPS [8000], GROWTH_BPS [1000],
/// FEE_BPS [10], CAP [10_000 mUSD], EPOCH_LENGTH [300], CLEARING_WINDOW [180], PAYMENT_WINDOW [180].
contract Deploy is Script {
    function run() external {
        require(block.chainid == 296, "Deploy: Hedera testnet (296) only");
        address token = vm.envOr("SETTLEMENT_TOKEN", address(0));
        address owner = vm.envOr("CIRCLE_OWNER", address(0));
        uint256 delay = vm.envOr("TIMELOCK_DELAY", uint256(0));
        IX407Circle.Params memory p = IX407Circle.Params({
            limitBps: uint16(vm.envOr("LIMIT_BPS", uint256(8000))),
            growthBps: uint16(vm.envOr("GROWTH_BPS", uint256(1000))),
            feeBps: uint16(vm.envOr("FEE_BPS", uint256(10))),
            cap: vm.envOr("CAP", uint256(10_000 * 1e6))
        });
        vm.startBroadcast();
        if (token == address(0)) token = address(new MockUSD());
        if (delay > 0) {
            address[] memory who = new address[](1);
            who[0] = msg.sender;
            owner = address(new TimelockController(delay, who, who, address(0)));
        }
        X407Circle circle = new X407Circle(
            token,
            p,
            uint64(vm.envOr("EPOCH_LENGTH", uint256(300))),
            uint64(vm.envOr("CLEARING_WINDOW", uint256(180))),
            uint64(vm.envOr("PAYMENT_WINDOW", uint256(180))),
            owner
        );
        MockAsset721 a721 = new MockAsset721();
        MockAsset1155 a1155 = new MockAsset1155();
        MockAssetToken atoken = new MockAssetToken();
        AssetEscrow escrow = new AssetEscrow(address(circle), msg.sender);
        escrow.setAssetAllowed(address(a721), true);
        escrow.setAssetAllowed(address(a1155), true);
        escrow.setAssetAllowed(address(atoken), true);
        X407Bundles bundles = new X407Bundles(address(circle));
        AccessGrantRegistry registry = new AccessGrantRegistry();
        vm.stopBroadcast();
        console.log("MockUSD            ", token);
        console.log("Owner              ", owner);
        console.log("X407Circle         ", address(circle));
        console.log("MockAsset721       ", address(a721));
        console.log("MockAsset1155      ", address(a1155));
        console.log("MockAssetToken     ", address(atoken));
        console.log("AssetEscrow        ", address(escrow));
        console.log("X407Bundles        ", address(bundles));
        console.log("AccessGrantRegistry", address(registry));
    }
}
