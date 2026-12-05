// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IAccessGrantRegistry
/// @notice Registry of access assets that members offer in barter. Only four classes exist; anything else is rejected.
///   A  on-chain asset held in `AssetEscrow` (ERC-721 / ERC-1155), swapped atomically
///   B  derived limited credential: a lease with an expiry that stops working by itself
///   C  single secret that never leaves the broker sandbox; the grant only points at the broker policy
///   D  an x402 endpoint the owner runs; the grant points at its URL and price terms
interface IAccessGrantRegistry {
    enum AccessClass {
        None,
        A,
        B,
        C,
        D
    }

    struct Grant {
        address owner;
        AccessClass class;
        bytes32 assetRef; // class A: keccak256(asset, tokenId); others: hash of the asset descriptor
        bytes32 termsHash; // hash of the off-chain terms (price, rate limit, scope)
        string uri; // class C: broker policy, class D: endpoint, B: credential scope
        bool active;
    }

    struct Lease {
        uint64 expiresAt;
        bool revoked;
    }

    event GrantRegistered(uint256 indexed grantId, address indexed owner, AccessClass class, bytes32 assetRef, bytes32 termsHash, string uri);
    event GrantDeactivated(uint256 indexed grantId);
    event LeaseGranted(uint256 indexed grantId, address indexed lessee, uint64 expiresAt);
    event LeaseRevoked(uint256 indexed grantId, address indexed lessee);

    error BadClass();
    error NotGrantOwner();
    error NotActive();
    error WrongClass();
    error BadExpiry();

    function registerGrant(AccessClass class, bytes32 assetRef, bytes32 termsHash, string calldata uri) external returns (uint256 grantId);
    function deactivateGrant(uint256 grantId) external;
    /// @notice Class B only: lease the credential until `expiresAt` (at most `MAX_LEASE` from now). Replaces an older lease.
    function grantLease(uint256 grantId, address lessee, uint64 expiresAt) external;
    function revokeLease(uint256 grantId, address lessee) external;

    function MAX_LEASE() external view returns (uint64);
    function grantCount() external view returns (uint256);
    function grants(uint256 grantId) external view returns (Grant memory);
    function leaseOf(uint256 grantId, address lessee) external view returns (Lease memory);
    /// @notice True while the grant is active, the lease is not revoked and has not expired (it lapses by itself).
    function leaseActive(uint256 grantId, address lessee) external view returns (bool);
}
