// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IX407Deals} from "./interfaces/IX407Deals.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";

/// @title X407Deals
/// @notice Bonded deals with a ruling, for off-chain deliveries. See `IX407Deals`. One storage slot group per deal, no
/// arrays and no loops: the cost of any call does not depend on how many deals exist. The arbiter has no function that
/// touches a deal which is not disputed and no way to pay out more than the deal's own bond.
contract X407Deals is IX407Deals, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint64 public constant override MIN_WINDOW = 5 minutes;
    uint64 public constant override MAX_WINDOW = 30 days;
    uint64 public constant override MAX_DELIVERY_TIME = 30 days;
    uint64 public constant override RULING_TIME = 14 days;

    IX407Circle private immutable _circle;
    IERC20 private immutable _token;
    address public immutable override arbiter;

    Deal[] private _deals; // dealId = index + 1

    constructor(address circle_, address arbiter_) {
        require(circle_.code.length != 0 && arbiter_ != address(0), "X407Deals: bad setup");
        _circle = IX407Circle(circle_);
        _token = IERC20(_circle.token());
        arbiter = arbiter_;
    }

    function circle() external view returns (address) {
        return address(_circle);
    }

    function token() external view returns (address) {
        return address(_token);
    }

    // ------------------------------------------------------------------ lifecycle

    function open(address buyer, bytes32 termsHash, uint256 bond, uint64 deliverBy, uint64 window)
        external
        nonReentrant
        returns (uint256 dealId)
    {
        if (!_circle.isMember(msg.sender) || !_circle.isMember(buyer)) revert NotMember();
        if (
            bond == 0 || buyer == msg.sender || window < MIN_WINDOW || window > MAX_WINDOW || deliverBy <= block.timestamp
                || deliverBy > block.timestamp + MAX_DELIVERY_TIME
        ) revert BadDeal();
        _deals.push(
            Deal({
                seller: msg.sender,
                buyer: buyer,
                bond: bond,
                termsHash: termsHash,
                deliverBy: deliverBy,
                window: window,
                deliveredAt: 0,
                disputedAt: 0,
                status: Status.Open
            })
        );
        dealId = _deals.length;
        _token.safeTransferFrom(msg.sender, address(this), bond);
        emit DealOpened(dealId, msg.sender, buyer, termsHash, bond, deliverBy, window);
    }

    function markDelivered(uint256 dealId) external {
        Deal storage d = _deal(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.status != Status.Open) revert WrongStatus();
        if (block.timestamp > d.deliverBy) revert TooLate();
        d.status = Status.Delivered;
        d.deliveredAt = uint64(block.timestamp);
        emit Delivered(dealId, uint64(block.timestamp) + d.window);
    }

    function confirm(uint256 dealId) external nonReentrant {
        Deal storage d = _deal(dealId);
        if (msg.sender != d.buyer) revert NotBuyer();
        if (d.status != Status.Delivered) revert WrongStatus();
        d.status = Status.Released;
        emit Confirmed(dealId);
        _payOut(d, 0, d.bond);
        emit Released(dealId, d.bond);
    }

    function dispute(uint256 dealId) external {
        Deal storage d = _deal(dealId);
        if (msg.sender != d.buyer) revert NotBuyer();
        if (d.status == Status.Delivered) {
            if (block.timestamp >= d.deliveredAt + d.window) revert TooLate();
        } else if (d.status == Status.Open) {
            // nothing delivered: the buyer may complain once the deadline has passed, for one more window
            if (block.timestamp <= d.deliverBy) revert TooEarly();
            if (block.timestamp > d.deliverBy + d.window) revert TooLate();
        } else {
            revert WrongStatus();
        }
        d.status = Status.Disputed;
        d.disputedAt = uint64(block.timestamp);
        emit Disputed(dealId, msg.sender);
    }

    function release(uint256 dealId) external nonReentrant {
        Deal storage d = _deal(dealId);
        if (d.status != Status.Delivered) revert WrongStatus();
        if (block.timestamp < d.deliveredAt + d.window) revert TooEarly();
        d.status = Status.Released;
        _payOut(d, 0, d.bond);
        emit Released(dealId, d.bond);
    }

    function rule(uint256 dealId, uint256 toBuyer) external nonReentrant {
        if (msg.sender != arbiter) revert NotArbiter();
        Deal storage d = _deal(dealId);
        if (d.status != Status.Disputed) revert WrongStatus();
        uint256 pay = toBuyer < d.bond ? toBuyer : d.bond; // never more than the bond this deal holds
        d.status = Status.Ruled;
        _payOut(d, pay, d.bond - pay);
        emit Ruled(dealId, toBuyer, pay, d.bond - pay);
    }

    function expireDispute(uint256 dealId) external nonReentrant {
        Deal storage d = _deal(dealId);
        if (d.status != Status.Disputed) revert WrongStatus();
        if (block.timestamp < d.disputedAt + RULING_TIME) revert TooEarly();
        d.status = Status.Refunded;
        _payOut(d, d.bond, 0);
        emit DisputeExpired(dealId, d.bond);
    }

    function cancel(uint256 dealId) external nonReentrant {
        Deal storage d = _deal(dealId);
        if (d.status != Status.Open) revert WrongStatus();
        if (msg.sender != d.seller && block.timestamp <= d.deliverBy + d.window) revert NotSeller();
        d.status = Status.Cancelled;
        _payOut(d, 0, d.bond);
        emit Cancelled(dealId, d.bond);
    }

    // ------------------------------------------------------------------ views

    function deals(uint256 dealId) external view returns (Deal memory) {
        require(dealId != 0 && dealId <= _deals.length, "X407Deals: no such deal");
        return _deals[dealId - 1];
    }

    function dealCount() external view returns (uint256) {
        return _deals.length;
    }

    function disputeUntil(uint256 dealId) external view returns (uint64) {
        require(dealId != 0 && dealId <= _deals.length, "X407Deals: no such deal");
        Deal storage d = _deals[dealId - 1];
        if (d.status == Status.Delivered) return d.deliveredAt + d.window;
        if (d.status == Status.Open) return d.deliverBy + d.window;
        return 0;
    }

    // ------------------------------------------------------------------ internals

    function _deal(uint256 dealId) private view returns (Deal storage) {
        if (dealId == 0 || dealId > _deals.length) revert WrongStatus();
        return _deals[dealId - 1];
    }

    function _payOut(Deal storage d, uint256 toBuyer, uint256 toSeller) private {
        if (toBuyer != 0) _token.safeTransfer(d.buyer, toBuyer);
        if (toSeller != 0) _token.safeTransfer(d.seller, toSeller);
    }
}
