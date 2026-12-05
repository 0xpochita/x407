// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IX407Bundles} from "./interfaces/IX407Bundles.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";

/// @title X407Bundles
/// @notice Atomic multi-party barter on top of the circle. See `IX407Bundles`.
contract X407Bundles is IX407Bundles, EIP712 {
    bytes32 public constant TERMS_TYPEHASH = keccak256("BundleTerms(bytes32 termsHash)");
    uint256 public constant MAX_PARTIES = 8;
    uint256 public constant MAX_LEGS = 8;

    IX407Circle private immutable _circle;
    mapping(bytes32 => bool) private _committed;

    constructor(address circle_) EIP712("X407", "1") {
        _circle = IX407Circle(circle_);
    }

    function circle() external view returns (address) {
        return address(_circle);
    }

    function termsHashOf(Bundle calldata b) public pure returns (bytes32) {
        bytes32[] memory legHashes = new bytes32[](b.legs.length);
        for (uint256 i = 0; i < b.legs.length; ++i) {
            Leg calldata l = b.legs[i];
            legHashes[i] = keccak256(abi.encode(l.debtor, l.creditor, l.cumulative, l.nonce));
        }
        return keccak256(abi.encode(b.epoch, b.parties, legHashes, b.salt));
    }

    function partyDigest(bytes32 termsHash) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(TERMS_TYPEHASH, termsHash)));
    }

    function isCommitted(bytes32 termsHash) external view returns (bool) {
        return _committed[termsHash];
    }

    function commitBundle(Bundle calldata b, bytes[] calldata partySignatures) external returns (bytes32 termsHash) {
        uint256 np = b.parties.length;
        uint256 nl = b.legs.length;
        if (np < 2 || np > MAX_PARTIES || nl == 0 || nl > MAX_LEGS || partySignatures.length != np) revert BadBundle();
        for (uint256 i = 0; i < np; ++i) {
            if (b.parties[i] == address(0)) revert BadBundle();
            for (uint256 j = i + 1; j < np; ++j) {
                if (b.parties[i] == b.parties[j]) revert BadBundle();
            }
        }
        for (uint256 i = 0; i < nl; ++i) {
            if (!_isParty(b.parties, b.legs[i].debtor) || !_isParty(b.parties, b.legs[i].creditor)) revert BadBundle();
        }

        termsHash = termsHashOf(b);
        if (_committed[termsHash]) revert AlreadyCommitted();
        bytes32 digest = partyDigest(termsHash);
        for (uint256 i = 0; i < np; ++i) {
            if (ECDSA.recover(digest, partySignatures[i]) != b.parties[i]) revert BadPartySignature(b.parties[i]);
        }
        _committed[termsHash] = true;

        for (uint256 i = 0; i < nl; ++i) {
            Leg calldata l = b.legs[i];
            _circle.registerVoucher(
                IX407Circle.Voucher({epoch: b.epoch, debtor: l.debtor, creditor: l.creditor, cumulative: l.cumulative, nonce: l.nonce}),
                l.voucherSignature
            );
        }
        emit BundleCommitted(termsHash, b.epoch, b.parties, nl);
    }

    function _isParty(address[] calldata parties, address a) private pure returns (bool) {
        for (uint256 i = 0; i < parties.length; ++i) {
            if (parties[i] == a) return true;
        }
        return false;
    }
}
