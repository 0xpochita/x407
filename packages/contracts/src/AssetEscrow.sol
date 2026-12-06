// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {ERC721Holder} from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IAssetEscrow} from "./interfaces/IAssetEscrow.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";

/// @title AssetEscrow
/// @notice Class A access asset of x407: an ERC-721, ERC-1155 or fungible ERC-20 (including HTS fungible tokens) held until the deal is paid in the circle (see
/// `IAssetEscrow`). The owner only maintains the allowlist of asset contracts; it cannot move a locked asset.
contract AssetEscrow is IAssetEscrow, ERC721Holder, ERC1155Holder, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address private constant HTS = address(0x167); // Hedera Token Service system contract
    int64 private constant HTS_SUCCESS = 22;
    int64 private constant HTS_ALREADY_ASSOCIATED = 194;

    IX407Circle private immutable _circle;
    address public immutable override owner;

    mapping(address => bool) public override assetAllowed;
    Deal[] private _deals; // dealId = index + 1
    // epoch => buyer => seller => highest threshold handed out so far
    mapping(uint64 => mapping(address => mapping(address => uint256))) private _committed;

    constructor(address circle_, address owner_) {
        _circle = IX407Circle(circle_);
        owner = owner_;
    }

    function circle() external view returns (address) {
        return address(_circle);
    }

    function setAssetAllowed(address asset, bool allowed) external {
        if (msg.sender != owner) revert NotOwner();
        assetAllowed[asset] = allowed;
        emit AssetAllowed(asset, allowed);
    }

    function associate(address token) external {
        (bool ok, bytes memory ret) = HTS.call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
        int64 code = ok && ret.length >= 32 ? int64(abi.decode(ret, (int256))) : int64(-1);
        if (code != HTS_SUCCESS && code != HTS_ALREADY_ASSOCIATED) revert AssociateFailed(code);
    }

    function lockAsset(address buyer, address asset, Kind kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch)
        external
        nonReentrant
        returns (uint256 dealId)
    {
        if (!assetAllowed[asset]) revert AssetNotAllowed();
        if (price == 0 || amount == 0 || (kind == Kind.ERC721 && amount != 1) || (kind == Kind.ERC20 && tokenId != 0)) revert BadDeal();
        if (buyer == msg.sender || !_circle.isMember(buyer) || !_circle.isMember(msg.sender)) revert BadDeal();
        IX407Circle.Phase ph = _circle.phaseOf(epoch);
        if (epoch < _circle.currentEpoch() || (ph != IX407Circle.Phase.Open && ph != IX407Circle.Phase.NotStarted)) revert BadDeal();

        uint256 base = _committed[epoch][buyer][msg.sender];
        uint256 cumulative = _circle.edge(epoch, buyer, msg.sender).cumulative;
        if (cumulative > base) base = cumulative;
        uint256 threshold = base + price;
        _committed[epoch][buyer][msg.sender] = threshold;

        _deals.push(
            Deal({
                seller: msg.sender,
                buyer: buyer,
                asset: asset,
                kind: kind,
                tokenId: tokenId,
                amount: amount,
                price: price,
                epoch: epoch,
                threshold: threshold,
                status: Status.Locked
            })
        );
        dealId = _deals.length;
        _pull(msg.sender, asset, kind, tokenId, amount);
        emit AssetLocked(dealId, msg.sender, buyer, asset, tokenId, amount, price, epoch, threshold);
    }

    function completeEscrow(uint256 dealId) external nonReentrant {
        Deal storage d = _locked(dealId);
        if (!_paid(d)) revert NotPaidYet();
        d.status = Status.Completed;
        _push(d.buyer, d);
        emit EscrowCompleted(dealId, d.buyer);
    }

    function refundEscrow(uint256 dealId) external nonReentrant {
        Deal storage d = _locked(dealId);
        if (_paid(d)) revert NotLocked(); // a paid deal can only be completed
        if (_circle.phaseOf(d.epoch) != IX407Circle.Phase.Final) revert NotFinalYet();
        d.status = Status.Refunded;
        _push(d.seller, d);
        emit EscrowRefunded(dealId, d.seller);
    }

    // ------------------------------------------------------------------ views

    function deals(uint256 dealId) external view returns (Deal memory) {
        require(dealId != 0 && dealId <= _deals.length, "AssetEscrow: no such deal");
        return _deals[dealId - 1];
    }

    function dealCount() external view returns (uint256) {
        return _deals.length;
    }

    function settledValue(uint64 epoch, address buyer, address seller) public view returns (uint256) {
        IX407Circle.Edge memory e = _circle.edge(epoch, buyer, seller);
        uint256 loss = _circle.lossOf(epoch, buyer, seller);
        uint256 got = e.cleared + e.paid;
        return got > loss ? got - loss : 0;
    }

    function isPaid(uint256 dealId) external view returns (bool) {
        require(dealId != 0 && dealId <= _deals.length, "AssetEscrow: no such deal");
        return _paid(_deals[dealId - 1]);
    }

    function supportsInterface(bytes4 id) public view override(ERC1155Holder) returns (bool) {
        return id == type(IAssetEscrow).interfaceId || super.supportsInterface(id);
    }

    // ------------------------------------------------------------------ internals

    function _locked(uint256 dealId) private view returns (Deal storage d) {
        if (dealId == 0 || dealId > _deals.length) revert NotLocked();
        d = _deals[dealId - 1];
        if (d.status != Status.Locked) revert NotLocked();
    }

    function _paid(Deal storage d) private view returns (bool) {
        return settledValue(d.epoch, d.buyer, d.seller) >= d.threshold;
    }

    function _pull(address from, address asset, Kind kind, uint256 tokenId, uint256 amount) private {
        if (kind == Kind.ERC721) IERC721(asset).safeTransferFrom(from, address(this), tokenId);
        else if (kind == Kind.ERC20) {
            uint256 before = IERC20(asset).balanceOf(address(this));
            IERC20(asset).safeTransferFrom(from, address(this), amount);
            if (IERC20(asset).balanceOf(address(this)) - before != amount) revert BadDeal(); // fee-on-transfer tokens are refused
        } else IERC1155(asset).safeTransferFrom(from, address(this), tokenId, amount, "");
    }

    function _push(address to, Deal storage d) private {
        if (d.kind == Kind.ERC721) IERC721(d.asset).safeTransferFrom(address(this), to, d.tokenId);
        else if (d.kind == Kind.ERC20) IERC20(d.asset).safeTransfer(to, d.amount);
        else IERC1155(d.asset).safeTransferFrom(address(this), to, d.tokenId, d.amount, "");
    }
}
