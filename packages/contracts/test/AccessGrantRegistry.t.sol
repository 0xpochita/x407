// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AccessGrantRegistry} from "../src/AccessGrantRegistry.sol";
import {IAccessGrantRegistry} from "../src/interfaces/IAccessGrantRegistry.sol";

contract AccessGrantRegistryTest is Test {
    AccessGrantRegistry internal reg;
    address internal seller = address(0x5E11);
    address internal lessee = address(0x1E55);

    function setUp() public {
        vm.warp(1_000_000);
        reg = new AccessGrantRegistry();
    }

    function _register(IAccessGrantRegistry.AccessClass k) internal returns (uint256) {
        vm.prank(seller);
        return reg.registerGrant(k, keccak256("asset"), keccak256("terms"), "https://example.invalid/x");
    }

    function test_allFourClassesRegister() public {
        for (uint8 k = 1; k <= 4; ++k) {
            uint256 id = _register(IAccessGrantRegistry.AccessClass(k));
            assertEq(id, k);
            IAccessGrantRegistry.Grant memory g = reg.grants(id);
            assertEq(g.owner, seller);
            assertEq(uint8(g.class), k);
            assertTrue(g.active);
        }
        assertEq(reg.grantCount(), 4);
    }

    function test_noneAndUnknownClassesAreRejected() public {
        vm.prank(seller);
        vm.expectRevert(IAccessGrantRegistry.BadClass.selector);
        reg.registerGrant(IAccessGrantRegistry.AccessClass.None, 0, 0, "");
        vm.prank(seller);
        (bool ok,) = address(reg).call(abi.encodeWithSignature("registerGrant(uint8,bytes32,bytes32,string)", uint8(5), bytes32(0), bytes32(0), ""));
        assertFalse(ok, "a class beyond D does not decode");
    }

    function test_leaseExpiresByItself() public {
        uint256 id = _register(IAccessGrantRegistry.AccessClass.B);
        vm.prank(seller);
        reg.grantLease(id, lessee, uint64(block.timestamp + 1 hours));
        assertTrue(reg.leaseActive(id, lessee));
        vm.warp(block.timestamp + 1 hours - 1);
        assertTrue(reg.leaseActive(id, lessee));
        vm.warp(block.timestamp + 1);
        assertFalse(reg.leaseActive(id, lessee), "revoked automatically at expiry");
    }

    function test_ownerCanRevokeEarlyAndDeactivate() public {
        uint256 id = _register(IAccessGrantRegistry.AccessClass.B);
        vm.startPrank(seller);
        reg.grantLease(id, lessee, uint64(block.timestamp + 1 days));
        reg.revokeLease(id, lessee);
        assertFalse(reg.leaseActive(id, lessee));
        reg.grantLease(id, lessee, uint64(block.timestamp + 1 days)); // a fresh lease replaces the revoked one
        assertTrue(reg.leaseActive(id, lessee));
        reg.deactivateGrant(id);
        vm.stopPrank();
        assertFalse(reg.leaseActive(id, lessee), "an inactive grant has no live lease");
    }

    function test_leaseRulesAndOwnership() public {
        uint256 b = _register(IAccessGrantRegistry.AccessClass.B);
        uint256 d = _register(IAccessGrantRegistry.AccessClass.D);
        vm.prank(seller);
        vm.expectRevert(IAccessGrantRegistry.WrongClass.selector);
        reg.grantLease(d, lessee, uint64(block.timestamp + 1 days));
        vm.prank(seller);
        vm.expectRevert(IAccessGrantRegistry.BadExpiry.selector);
        reg.grantLease(b, lessee, uint64(block.timestamp));
        vm.prank(seller);
        vm.expectRevert(IAccessGrantRegistry.BadExpiry.selector);
        reg.grantLease(b, lessee, uint64(block.timestamp + 31 days));
        vm.prank(lessee);
        vm.expectRevert(IAccessGrantRegistry.NotGrantOwner.selector);
        reg.grantLease(b, lessee, uint64(block.timestamp + 1 days));
        vm.prank(lessee);
        vm.expectRevert(IAccessGrantRegistry.NotGrantOwner.selector);
        reg.deactivateGrant(b);
        vm.prank(seller);
        reg.deactivateGrant(b);
        vm.prank(seller);
        vm.expectRevert(IAccessGrantRegistry.NotActive.selector);
        reg.grantLease(b, lessee, uint64(block.timestamp + 1 days));
    }

    function test_unknownGrantIdIsNeverActive() public view {
        assertFalse(reg.leaseActive(0, lessee));
        assertFalse(reg.leaseActive(99, lessee));
    }
}
