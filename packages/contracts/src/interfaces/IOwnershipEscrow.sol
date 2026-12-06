// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IOwnershipEscrow
/// @notice Escrow for the ownership of an `Ownable` contract (the EVM form of selling an account or a project). The
/// seller announces the sale while still the owner, hands ownership to the escrow, and confirms. Ownership goes to the
/// buyer once the credit the buyer owes the seller is settled in the circle, and back to the seller when the deal expires
/// unpaid.
///
/// Paid is read from the circle exactly as in `IAssetEscrow`: threshold = max(previous threshold of the pair, edge
/// cumulative at announce time) + price, settled = edge.cleared + edge.paid - lossOf, paid when settled >= threshold.
///
/// Steps:  announce (seller is the owner)  ->  target.transferOwnership(escrow)  ->  lock
///         lock -> complete (paid)  |  lock -> cancelExpired (after `expiresAt`, unpaid)  |  announce -> withdrawAnnouncement
/// Only the single-step OpenZeppelin `Ownable` (owner(), transferOwnership) is supported; a two-step transfer that
/// needs `acceptOwnership` is not.
interface IOwnershipEscrow {
    enum Status {
        None,
        Announced,
        Locked,
        Completed,
        Returned,
        Withdrawn
    }

    struct Deal {
        address seller;
        address buyer;
        address target;
        uint256 price;
        uint256 threshold;
        uint64 epoch; // epoch whose vouchers pay for the deal
        uint64 expiresAt; // after this time an unpaid deal can be returned to the seller
        Status status;
    }

    event Announced(uint256 indexed dealId, address indexed seller, address indexed buyer, address target, uint256 price, uint64 epoch, uint64 expiresAt, uint256 threshold);
    event OwnershipLocked(uint256 indexed dealId, address indexed target);
    event OwnershipCompleted(uint256 indexed dealId, address indexed buyer);
    event OwnershipReturned(uint256 indexed dealId, address indexed seller);
    event AnnouncementWithdrawn(uint256 indexed dealId);

    error BadDeal(); // zero price, same party, non-member, bad epoch or expiry, target already in a deal
    error NotOwnerOfTarget();
    error NotSeller();
    error WrongStatus();
    error NotYetOwner(); // the escrow does not own the target yet
    error NotPaidYet();
    error NotExpired();
    error AlreadyPaid();

    function circle() external view returns (address);
    /// @notice Seller (the current owner of `target`) announces a sale to a named buyer. `epoch` is the current or a
    /// later epoch still in Open; `expiresAt` must be after the epoch's Final phase starts and at most 90 days away.
    function announce(address target, address buyer, uint256 price, uint64 epoch, uint64 expiresAt) external returns (uint256 dealId);
    /// @notice Seller, after `target.transferOwnership(escrow)`: the deal is locked.
    function lock(uint256 dealId) external;
    /// @notice The seller may withdraw an announcement that has not been locked.
    function withdrawAnnouncement(uint256 dealId) external;
    /// @notice Anyone, once the deal is paid: ownership goes to the buyer.
    function complete(uint256 dealId) external;
    /// @notice Anyone, after `expiresAt` when the deal is not paid: ownership goes back to the seller.
    function cancelExpired(uint256 dealId) external;

    function deals(uint256 dealId) external view returns (Deal memory);
    function dealCount() external view returns (uint256);
    function isPaid(uint256 dealId) external view returns (bool);
    function settledValue(uint64 epoch, address buyer, address seller) external view returns (uint256);
    /// @notice Id of the live (announced or locked) deal for `target`, 0 if none.
    function liveDealOf(address target) external view returns (uint256);
}
