// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IAssetEscrow
/// @notice Atomic escrow of an on-chain asset (ERC-721, ERC-1155 or a fungible ERC-20 / HTS token) for a deal paid with circle credit.
/// The seller locks the asset for a named buyer; the asset goes to the buyer once the credit the buyer owes the seller
/// for the deal is settled (cleared by a cycle or paid), and returns to the seller if the epoch is final and it is not.
///
/// How "paid" is read from the circle: for a deal `k` of a (buyer, seller, epoch) pair,
///   threshold(k) = max(previous threshold of the pair, edge.cumulative at lock time) + price(k)
///   settled      = edge.cleared + edge.paid - lossOf(epoch, buyer, seller)
/// and the deal is paid when `settled >= threshold`. The buyer must therefore sign vouchers that raise the cumulative
/// debt to the seller by at least the price; unrelated older debt cannot pay for the deal.
interface IAssetEscrow {
    enum Kind {
        ERC721,
        ERC1155,
        ERC20 // fungible: any ERC-20 and any Hedera Token Service fungible token (HTS tokens expose the ERC-20 interface); tokenId must be 0
    }

    enum Status {
        None,
        Locked,
        Completed,
        Refunded
    }

    struct Deal {
        address seller;
        address buyer;
        address asset;
        Kind kind;
        uint256 tokenId;
        uint256 amount; // 1 for ERC-721, token units for ERC-20
        uint256 price; // circle token units
        uint64 epoch; // epoch whose vouchers pay for the deal
        uint256 threshold;
        Status status;
    }

    event AssetAllowed(address indexed asset, bool allowed);
    event AssetLocked(
        uint256 indexed dealId, address indexed seller, address indexed buyer, address asset, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch, uint256 threshold
    );
    event EscrowCompleted(uint256 indexed dealId, address indexed buyer);
    event EscrowRefunded(uint256 indexed dealId, address indexed seller);

    error NotOwner();
    error AssetNotAllowed();
    error BadDeal(); // zero price/amount, same party, non-member, past epoch, ERC-721 amount != 1, ERC-20 tokenId != 0 or transfer that delivers less than `amount`
    error AssociateFailed(int64 responseCode);
    error NotLocked();
    error NotPaidYet();
    error NotFinalYet();

    function circle() external view returns (address);
    function owner() external view returns (address);
    function setAssetAllowed(address asset, bool allowed) external;
    /// @notice Hedera only: associates this contract with an HTS fungible token so it can hold it (HTS precompile at 0x167).
    /// Anyone may call; it is a no-op when already associated. Needed once per HTS token before the first lock.
    function associate(address token) external;
    function assetAllowed(address asset) external view returns (bool);

    /// @notice Seller locks `amount` of `tokenId` for `buyer` at `price`, payable in `epoch` (current or a future one
    /// that has not left its Open phase). The seller must have approved the escrow. Returns the deal id (from 1).
    function lockAsset(address buyer, address asset, Kind kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch)
        external
        returns (uint256 dealId);
    /// @notice Anyone, once the deal is paid: the asset goes to the buyer.
    function completeEscrow(uint256 dealId) external;
    /// @notice Anyone, once the deal's epoch is Final and the deal is not paid: the asset returns to the seller.
    function refundEscrow(uint256 dealId) external;

    function deals(uint256 dealId) external view returns (Deal memory);
    function dealCount() external view returns (uint256);
    function settledValue(uint64 epoch, address buyer, address seller) external view returns (uint256);
    function isPaid(uint256 dealId) external view returns (bool);
}
