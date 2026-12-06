// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {AssetEscrow} from "../src/AssetEscrow.sol";
import {MockAsset721, MockAsset1155, MockAssetToken} from "../src/MockAssets.sol";

/// @notice Deploys only a new `AssetEscrow` (with ERC-20 / HTS fungible support) against the circle that is already
/// deployed, plus a mock fungible token. Nothing is deployed when this script is only simulated (no --broadcast).
///   X407_CIRCLE=0x... forge script script/DeployEscrow.s.sol --rpc-url https://testnet.hashio.io/api \
///     --account <keystore> --sender <addr> --legacy [--broadcast]
/// Optional env: MOCK_721 and MOCK_1155 (existing mock assets to allowlist; unset = not allowlisted),
/// HTS_TOKENS (comma separated EVM addresses of HTS fungible tokens to allowlist and associate).
contract DeployEscrow is Script {
    function run() external {
        require(block.chainid == 296, "DeployEscrow: Hedera testnet (296) only");
        address circle = vm.envAddress("X407_CIRCLE");
        address m721 = vm.envOr("MOCK_721", address(0));
        address m1155 = vm.envOr("MOCK_1155", address(0));
        address[] memory hts = vm.envOr("HTS_TOKENS", ",", new address[](0));

        vm.startBroadcast();
        AssetEscrow escrow = new AssetEscrow(circle, msg.sender);
        MockAssetToken token = new MockAssetToken();
        escrow.setAssetAllowed(address(token), true);
        if (m721 != address(0)) escrow.setAssetAllowed(m721, true);
        if (m1155 != address(0)) escrow.setAssetAllowed(m1155, true);
        for (uint256 i = 0; i < hts.length; ++i) {
            escrow.setAssetAllowed(hts[i], true);
            escrow.associate(hts[i]);
        }
        vm.stopBroadcast();
        console.log("AssetEscrow   ", address(escrow));
        console.log("MockAssetToken", address(token));
    }
}
