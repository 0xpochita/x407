// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {MockUSD} from "../src/MockUSD.sol";

/// @notice The circle owner can be a TimelockController: params change only after the delay and from the next epoch.
contract GovernanceTest is Test {
    TimelockController internal tl;
    X407Circle internal c;

    function setUp() public {
        vm.warp(10_000);
        address[] memory who = new address[](1);
        who[0] = address(this);
        tl = new TimelockController(1 hours, who, who, address(0));
        c = new X407Circle(
            address(new MockUSD()), IX407Circle.Params({limitBps: 8000, growthBps: 0, feeBps: 0, cap: 1000e6}), 1000, 500, 500, address(tl)
        );
    }

    function test_setParamsGoesThroughTheTimelock() public {
        IX407Circle.Params memory np = IX407Circle.Params({limitBps: 5000, growthBps: 100, feeBps: 5, cap: 500e6});
        bytes memory data = abi.encodeCall(IX407Circle.setParams, (np));
        vm.expectRevert(IX407Circle.NotOwner.selector);
        c.setParams(np); // not even the proposer can bypass the timelock
        tl.schedule(address(c), 0, data, bytes32(0), bytes32(0), 1 hours);
        vm.expectRevert();
        tl.execute(address(c), 0, data, bytes32(0), bytes32(0)); // too early
        vm.warp(block.timestamp + 1 hours);
        tl.execute(address(c), 0, data, bytes32(0), bytes32(0));
        (IX407Circle.Params memory pending, uint64 from) = c.pendingParams();
        assertEq(pending.limitBps, 5000);
        assertEq(from, c.currentEpoch() + 1, "effective next epoch");
        assertEq(c.params().limitBps, 8000, "unchanged this epoch");
    }

    function test_outOfRangeParamsAreRejectedEvenForTheOwner() public {
        IX407Circle.Params memory bad = IX407Circle.Params({limitBps: 30000, growthBps: 0, feeBps: 0, cap: 1});
        bytes memory data = abi.encodeCall(IX407Circle.setParams, (bad));
        tl.schedule(address(c), 0, data, bytes32(0), bytes32(0), 1 hours);
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert();
        tl.execute(address(c), 0, data, bytes32(0), bytes32(0));
    }
}
