// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {MockUSD} from "../src/MockUSD.sol";

/// @notice Deploys `MockUSD` (unless SETTLEMENT_TOKEN is set) and `X407Circle` on Hedera testnet (chain 296).
///   forge script script/Deploy.s.sol --rpc-url https://testnet.hashio.io/api --account <keystore> --sender <addr> --broadcast --legacy
/// Optional env (defaults): SETTLEMENT_TOKEN, CIRCLE_OWNER [0x0 = open circle], LIMIT_BPS [8000], GROWTH_BPS [1000],
/// FEE_BPS [10], CAP [10_000 mUSD], EPOCH_LENGTH [300], CLEARING_WINDOW [180], PAYMENT_WINDOW [180].
contract Deploy is Script {
    function run() external returns (address token, address circle) {
        require(block.chainid == 296, "Deploy: Hedera testnet (296) only");
        token = vm.envOr("SETTLEMENT_TOKEN", address(0));
        IX407Circle.Params memory p = IX407Circle.Params({
            limitBps: uint16(vm.envOr("LIMIT_BPS", uint256(8000))),
            growthBps: uint16(vm.envOr("GROWTH_BPS", uint256(1000))),
            feeBps: uint16(vm.envOr("FEE_BPS", uint256(10))),
            cap: vm.envOr("CAP", uint256(10_000 * 1e6))
        });
        vm.startBroadcast();
        if (token == address(0)) token = address(new MockUSD());
        circle = address(
            new X407Circle(
                token,
                p,
                uint64(vm.envOr("EPOCH_LENGTH", uint256(300))),
                uint64(vm.envOr("CLEARING_WINDOW", uint256(180))),
                uint64(vm.envOr("PAYMENT_WINDOW", uint256(180))),
                vm.envOr("CIRCLE_OWNER", address(0))
            )
        );
        vm.stopBroadcast();
        console.log("MockUSD   ", token);
        console.log("X407Circle", circle);
    }
}
