// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IX407Deals
/// @notice Bonded deals for off-chain deliveries (access classes B, C and D). The seller posts a bond in the circle's
/// settlement token and delivers; the buyer may dispute inside a window; an arbiter (an address fixed at deploy, later a
/// timelock) rules on a dispute: the buyer gets some or all of the bond, the seller gets the rest. The arbiter can only
/// act on a disputed deal and can never move more than the bond that deal still holds.
///
/// Life of a deal:  Open --markDelivered--> Delivered --(window passes)--> Released   (bond back to the seller)
///                                          Delivered --confirm-------------> Released
///                                          Delivered --dispute (in window)--> Disputed --rule--------> Ruled
///                                          Open, past `deliverBy` --dispute--> Disputed --expireDispute--> Refunded (bond to the buyer)
///                                          Open --cancel--> Cancelled (bond back to the seller)
/// Payment for the deal itself goes through the circle (a voucher), not through this contract.
interface IX407Deals {
    enum Status {
        None,
        Open,
        Delivered,
        Disputed,
        Released,
        Ruled,
        Refunded,
        Cancelled
    }

    struct Deal {
        address seller;
        address buyer;
        uint256 bond; // token units held for this deal until it ends
        bytes32 termsHash; // hash of the public terms of the deal
        uint64 deliverBy; // the seller must mark the delivery before this time
        uint64 window; // seconds the buyer has to dispute after the delivery (or after `deliverBy`)
        uint64 deliveredAt; // 0 until delivered
        uint64 disputedAt; // 0 unless disputed
        Status status;
    }

    event DealOpened(uint256 indexed dealId, address indexed seller, address indexed buyer, bytes32 termsHash, uint256 bond, uint64 deliverBy, uint64 window);
    event Delivered(uint256 indexed dealId, uint64 disputeUntil);
    event Confirmed(uint256 indexed dealId);
    event Disputed(uint256 indexed dealId, address indexed buyer);
    event Released(uint256 indexed dealId, uint256 bondToSeller);
    event Ruled(uint256 indexed dealId, uint256 requestedToBuyer, uint256 toBuyer, uint256 toSeller);
    event DisputeExpired(uint256 indexed dealId, uint256 toBuyer);
    event Cancelled(uint256 indexed dealId, uint256 bondToSeller);

    error NotMember();
    error BadDeal(); // zero bond, same party, bad deadline or window
    error NotSeller();
    error NotBuyer();
    error NotArbiter();
    error WrongStatus();
    error TooLate(); // the delivery deadline or the dispute window has passed
    error TooEarly(); // the window or the ruling time has not passed

    function circle() external view returns (address);
    function token() external view returns (address);
    function arbiter() external view returns (address);

    function MIN_WINDOW() external view returns (uint64);
    function MAX_WINDOW() external view returns (uint64);
    function MAX_DELIVERY_TIME() external view returns (uint64);
    function RULING_TIME() external view returns (uint64);

    /// @notice The seller (a circle member) posts `bond` for a named buyer (a circle member). Needs allowance.
    function open(address buyer, bytes32 termsHash, uint256 bond, uint64 deliverBy, uint64 window) external returns (uint256 dealId);
    function markDelivered(uint256 dealId) external;
    /// @notice The buyer accepts the delivery at once: the bond goes back to the seller.
    function confirm(uint256 dealId) external;
    /// @notice The buyer disputes inside the window after the delivery, or inside the window after `deliverBy` when
    /// nothing was delivered.
    function dispute(uint256 dealId) external;
    /// @notice Anyone, after the window of a delivered deal passed without dispute: the bond goes back to the seller.
    function release(uint256 dealId) external;
    /// @notice The arbiter: `toBuyer` of the bond goes to the buyer (capped at the bond the deal still holds), the rest
    /// to the seller. 0 releases the whole bond to the seller, the full bond refunds the buyer.
    function rule(uint256 dealId, uint256 toBuyer) external;
    /// @notice Anyone, when the arbiter did not rule within `RULING_TIME`: the whole bond goes to the buyer.
    function expireDispute(uint256 dealId) external;
    /// @notice The seller may cancel an open deal; anyone may when `deliverBy` plus the window passed with no dispute.
    function cancel(uint256 dealId) external;

    function deals(uint256 dealId) external view returns (Deal memory);
    function dealCount() external view returns (uint256);
    function disputeUntil(uint256 dealId) external view returns (uint64);
}
