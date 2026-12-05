// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IX407Bundles
/// @notice A barter bundle: several parties agree on a set of legs. The bundle is valid only when every party signed
/// the same `termsHash` (EIP-712 `BundleTerms(bytes32 termsHash)`, domain name "X407", version "1", chainId 296,
/// verifyingContract = the bundles contract). Each leg is an ordinary cumulative voucher of the circle signed by its
/// debtor. Committing registers all legs in one transaction: if any leg exceeds its debtor's headroom or is stale, none
/// is registered, so headroom is never half reserved.
interface IX407Bundles {
    struct Leg {
        address debtor;
        address creditor;
        uint256 cumulative; // circle voucher total debtor -> creditor in the epoch
        uint64 nonce; // circle voucher nonce
        bytes voucherSignature; // the debtor's EIP-712 voucher signature (circle domain)
    }

    struct Bundle {
        uint64 epoch; // epoch in phase Open
        address[] parties; // 2..8 unique parties; every leg's debtor and creditor is one of them
        Leg[] legs; // 1..8 legs
        bytes32 salt;
    }

    event BundleCommitted(bytes32 indexed termsHash, uint64 indexed epoch, address[] parties, uint256 legCount);

    error BadBundle(); // sizes, duplicate party, leg outside the parties
    error BadPartySignature(address party);
    error AlreadyCommitted();

    function circle() external view returns (address);
    /// @notice keccak256(abi.encode(epoch, parties, legs without signatures, salt)); the bundle id.
    function termsHashOf(Bundle calldata b) external pure returns (bytes32);
    /// @notice EIP-712 digest each party signs for `termsHash`.
    function partyDigest(bytes32 termsHash) external view returns (bytes32);
    function isCommitted(bytes32 termsHash) external view returns (bool);
    /// @notice `partySignatures[i]` is the signature of `b.parties[i]`.
    function commitBundle(Bundle calldata b, bytes[] calldata partySignatures) external returns (bytes32 termsHash);
}
