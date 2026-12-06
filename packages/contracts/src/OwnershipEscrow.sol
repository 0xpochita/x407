// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IOwnershipEscrow} from "./interfaces/IOwnershipEscrow.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";

/// @title OwnershipEscrow
/// @notice Escrow of `Ownable` ownership paid with circle credit. See `IOwnershipEscrow`. There is no owner or
/// admin: nobody can move a locked target except through `complete` and `cancelExpired`.
contract OwnershipEscrow is IOwnershipEscrow, ReentrancyGuard {
    uint64 public constant MAX_LIFETIME = 90 days;

    IX407Circle private immutable _circle;
    Deal[] private _deals; // dealId = index + 1
    mapping(address => uint256) private _live; // target => deal id of the announced or locked deal
    // epoch => buyer => seller => highest threshold handed out so far
    mapping(uint64 => mapping(address => mapping(address => uint256))) private _committed;

    constructor(address circle_) {
        require(circle_.code.length != 0, "OwnershipEscrow: bad circle");
        _circle = IX407Circle(circle_);
    }

    function circle() external view returns (address) {
        return address(_circle);
    }

    function announce(address target, address buyer, uint256 price, uint64 epoch, uint64 expiresAt)
        external
        nonReentrant
        returns (uint256 dealId)
    {
        if (price == 0 || buyer == msg.sender || _live[target] != 0) revert BadDeal();
        if (!_circle.isMember(msg.sender) || !_circle.isMember(buyer)) revert BadDeal();
        if (target.code.length == 0 || Ownable(target).owner() != msg.sender) revert NotOwnerOfTarget();
        IX407Circle.Phase ph = _circle.phaseOf(epoch);
        if (epoch < _circle.currentEpoch() || (ph != IX407Circle.Phase.Open && ph != IX407Circle.Phase.NotStarted)) revert BadDeal();
        uint256 finalStart = uint256(_circle.epochStart(epoch)) + _circle.epochLength() + _circle.clearingWindow() + _circle.paymentWindow();
        if (expiresAt < finalStart || expiresAt > block.timestamp + MAX_LIFETIME) revert BadDeal();

        uint256 base = _committed[epoch][buyer][msg.sender];
        uint256 cumulative = _circle.edge(epoch, buyer, msg.sender).cumulative;
        if (cumulative > base) base = cumulative;
        uint256 threshold = base + price;
        _committed[epoch][buyer][msg.sender] = threshold;

        _deals.push(
            Deal({seller: msg.sender, buyer: buyer, target: target, price: price, threshold: threshold, epoch: epoch, expiresAt: expiresAt, status: Status.Announced})
        );
        dealId = _deals.length;
        _live[target] = dealId;
        emit Announced(dealId, msg.sender, buyer, target, price, epoch, expiresAt, threshold);
    }

    function lock(uint256 dealId) external {
        Deal storage d = _get(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.status != Status.Announced) revert WrongStatus();
        if (Ownable(d.target).owner() != address(this)) revert NotYetOwner();
        d.status = Status.Locked;
        emit OwnershipLocked(dealId, d.target);
    }

    function withdrawAnnouncement(uint256 dealId) external {
        Deal storage d = _get(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.status != Status.Announced) revert WrongStatus();
        d.status = Status.Withdrawn;
        _live[d.target] = 0;
        // If the seller handed ownership over before withdrawing, it is given back in the same call.
        if (Ownable(d.target).owner() == address(this)) Ownable(d.target).transferOwnership(d.seller);
        emit AnnouncementWithdrawn(dealId);
    }

    function complete(uint256 dealId) external nonReentrant {
        Deal storage d = _get(dealId);
        if (d.status != Status.Locked) revert WrongStatus();
        if (!_paid(d)) revert NotPaidYet();
        d.status = Status.Completed;
        _live[d.target] = 0;
        Ownable(d.target).transferOwnership(d.buyer);
        emit OwnershipCompleted(dealId, d.buyer);
    }

    function cancelExpired(uint256 dealId) external nonReentrant {
        Deal storage d = _get(dealId);
        if (d.status != Status.Locked) revert WrongStatus();
        if (block.timestamp <= d.expiresAt) revert NotExpired();
        if (_paid(d)) revert AlreadyPaid(); // a paid deal can only be completed
        d.status = Status.Returned;
        _live[d.target] = 0;
        Ownable(d.target).transferOwnership(d.seller);
        emit OwnershipReturned(dealId, d.seller);
    }

    // ------------------------------------------------------------------ views

    function deals(uint256 dealId) external view returns (Deal memory) {
        require(dealId != 0 && dealId <= _deals.length, "OwnershipEscrow: no such deal");
        return _deals[dealId - 1];
    }

    function dealCount() external view returns (uint256) {
        return _deals.length;
    }

    function liveDealOf(address target) external view returns (uint256) {
        return _live[target];
    }

    function settledValue(uint64 epoch, address buyer, address seller) public view returns (uint256) {
        IX407Circle.Edge memory e = _circle.edge(epoch, buyer, seller);
        uint256 loss = _circle.lossOf(epoch, buyer, seller);
        uint256 got = e.cleared + e.paid;
        return got > loss ? got - loss : 0;
    }

    function isPaid(uint256 dealId) external view returns (bool) {
        require(dealId != 0 && dealId <= _deals.length, "OwnershipEscrow: no such deal");
        return _paid(_deals[dealId - 1]);
    }

    // ------------------------------------------------------------------ internals

    function _get(uint256 dealId) private view returns (Deal storage) {
        if (dealId == 0 || dealId > _deals.length) revert WrongStatus();
        return _deals[dealId - 1];
    }

    function _paid(Deal storage d) private view returns (bool) {
        return settledValue(d.epoch, d.buyer, d.seller) >= d.threshold;
    }
}
