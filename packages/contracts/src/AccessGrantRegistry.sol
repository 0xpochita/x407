// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAccessGrantRegistry} from "./interfaces/IAccessGrantRegistry.sol";

/// @title AccessGrantRegistry
/// @notice See `IAccessGrantRegistry`. The registry holds no funds and no secrets: it records who offers what and who
/// may use a class B credential until when.
contract AccessGrantRegistry is IAccessGrantRegistry {
    uint64 public constant override MAX_LEASE = 30 days;

    Grant[] private _grants; // grantId = index + 1
    mapping(uint256 => mapping(address => Lease)) private _leases;

    function registerGrant(AccessClass class, bytes32 assetRef, bytes32 termsHash, string calldata uri) external returns (uint256 grantId) {
        if (class == AccessClass.None) revert BadClass();
        _grants.push(Grant({owner: msg.sender, class: class, assetRef: assetRef, termsHash: termsHash, uri: uri, active: true}));
        grantId = _grants.length;
        emit GrantRegistered(grantId, msg.sender, class, assetRef, termsHash, uri);
    }

    function deactivateGrant(uint256 grantId) external {
        Grant storage g = _own(grantId);
        g.active = false;
        emit GrantDeactivated(grantId);
    }

    function grantLease(uint256 grantId, address lessee, uint64 expiresAt) external {
        Grant storage g = _own(grantId);
        if (!g.active) revert NotActive();
        if (g.class != AccessClass.B) revert WrongClass();
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_LEASE) revert BadExpiry();
        _leases[grantId][lessee] = Lease({expiresAt: expiresAt, revoked: false});
        emit LeaseGranted(grantId, lessee, expiresAt);
    }

    function revokeLease(uint256 grantId, address lessee) external {
        _own(grantId);
        _leases[grantId][lessee].revoked = true;
        emit LeaseRevoked(grantId, lessee);
    }

    function grantCount() external view returns (uint256) {
        return _grants.length;
    }

    function grants(uint256 grantId) external view returns (Grant memory) {
        require(grantId != 0 && grantId <= _grants.length, "AccessGrantRegistry: no such grant");
        return _grants[grantId - 1];
    }

    function leaseOf(uint256 grantId, address lessee) external view returns (Lease memory) {
        return _leases[grantId][lessee];
    }

    function leaseActive(uint256 grantId, address lessee) external view returns (bool) {
        if (grantId == 0 || grantId > _grants.length || !_grants[grantId - 1].active) return false;
        Lease storage l = _leases[grantId][lessee];
        return !l.revoked && l.expiresAt > block.timestamp;
    }

    function _own(uint256 grantId) private view returns (Grant storage g) {
        if (grantId == 0 || grantId > _grants.length) revert NotGrantOwner();
        g = _grants[grantId - 1];
        if (g.owner != msg.sender) revert NotGrantOwner();
    }
}
