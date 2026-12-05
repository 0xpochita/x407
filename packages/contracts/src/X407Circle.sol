// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";
import {ClearingRules} from "./ClearingRules.sol";

/// @title X407Circle
/// @notice A circle of AI agents that trade on credit. Members stake a settlement token to get a credit limit and sign
/// cumulative vouchers to each other. After an epoch an open solver may clear closed cycles of debt (A owes B owes C
/// owes A) which removes the same amount from every edge, the remaining edges are paid by the debtors, and an edge
/// that is not paid in time is taken from the debtor's stake.
contract X407Circle is IX407Circle, EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256("Voucher(uint64 epoch,address debtor,address creditor,uint256 cumulative,uint64 nonce)");

    IERC20 private immutable _token;
    uint64 public immutable override genesis;
    uint64 public immutable override epochLength;
    uint64 public immutable override clearingWindow;
    uint64 public immutable override paymentWindow;
    uint16 public immutable override limitBps;

    mapping(address => bool) private _isMember;
    mapping(address => uint256) private _stake;
    mapping(address => uint256) private _exposure;
    address[] private _members;
    // epoch => debtor => creditor => edge
    mapping(uint64 => mapping(address => mapping(address => Edge))) private _edges;

    /// @param token_ settlement token (6 decimals, e.g. MockUSD)
    /// @param limitBps_ credit limit as basis points of the stake, 1..20_000
    /// @param epochLength_ seconds of the Open phase, > 0
    /// @param clearingWindow_ seconds of the Clearing phase, > 0
    /// @param paymentWindow_ seconds of the Payment phase, > 0
    constructor(address token_, uint16 limitBps_, uint64 epochLength_, uint64 clearingWindow_, uint64 paymentWindow_)
        EIP712("X407", "1")
    {
        if (token_.code.length == 0) revert BadAmount();
        if (limitBps_ == 0 || limitBps_ > 20_000) revert BadAmount();
        if (epochLength_ == 0 || clearingWindow_ == 0 || paymentWindow_ == 0) revert BadAmount();
        _token = IERC20(token_);
        limitBps = limitBps_;
        epochLength = epochLength_;
        clearingWindow = clearingWindow_;
        paymentWindow = paymentWindow_;
        genesis = uint64(block.timestamp);
    }

    // ---------------------------------------------------------------------------------------------- membership

    function join(uint256 stakeAmount) external nonReentrant {
        if (_isMember[msg.sender]) revert AlreadyMember();
        if (stakeAmount == 0) revert BadAmount();
        _isMember[msg.sender] = true;
        _members.push(msg.sender);
        _stake[msg.sender] = stakeAmount;
        _token.safeTransferFrom(msg.sender, address(this), stakeAmount);
        emit Joined(msg.sender, stakeAmount);
    }

    function addStake(uint256 amount) external nonReentrant {
        if (!_isMember[msg.sender]) revert NotMember();
        if (amount == 0) revert BadAmount();
        _stake[msg.sender] += amount;
        _token.safeTransferFrom(msg.sender, address(this), amount);
        emit StakeAdded(msg.sender, amount, _stake[msg.sender]);
    }

    /// @notice Withdrawal must leave a credit limit that still covers the open exposure.
    function withdrawStake(uint256 amount) external nonReentrant {
        if (!_isMember[msg.sender]) revert NotMember();
        if (amount == 0 || amount > _stake[msg.sender]) revert BadAmount();
        uint256 left = _stake[msg.sender] - amount;
        if (ClearingRules.creditLimit(left, limitBps) < _exposure[msg.sender]) revert StakeLocked();
        _stake[msg.sender] = left;
        _token.safeTransfer(msg.sender, amount);
        emit StakeWithdrawn(msg.sender, amount, left);
    }

    // ---------------------------------------------------------------------------------------------- vouchers

    function registerVoucher(Voucher calldata v, bytes calldata signature) external {
        if (v.epoch == 0 || v.epoch != currentEpoch() || phaseOf(v.epoch) != Phase.Open) revert WrongPhase();
        if (!_isMember[v.debtor] || !_isMember[v.creditor] || v.debtor == v.creditor) revert NotMember();
        address signer = ECDSA.recover(_hashTypedDataV4(_structHash(v)), signature);
        if (signer != v.debtor) revert BadSignature();

        Edge storage e = _edges[v.epoch][v.debtor][v.creditor];
        if (v.cumulative <= e.cumulative || v.nonce <= e.nonce) revert StaleVoucher();
        uint256 increase = v.cumulative - e.cumulative;
        if (_exposure[v.debtor] + increase > ClearingRules.creditLimit(_stake[v.debtor], limitBps)) revert OverLimit();

        e.cumulative = v.cumulative;
        e.nonce = v.nonce;
        _exposure[v.debtor] += increase;
        emit VoucherRegistered(v.epoch, v.debtor, v.creditor, v.cumulative, v.nonce, increase);
    }

    // ---------------------------------------------------------------------------------------------- clearing

    function clearCycle(uint64 epoch, address[] calldata cycle) external returns (uint256 amount) {
        if (phaseOf(epoch) != Phase.Clearing) revert WrongPhase();
        address[] memory c = cycle;
        if (!ClearingRules.isWellFormed(c)) revert BadCycle();
        uint256 n = c.length;
        uint256[] memory rem = new uint256[](n);
        for (uint256 i = 0; i < n; ++i) {
            if (!_isMember[c[i]]) revert BadCycle();
            rem[i] = _remaining(epoch, c[i], c[(i + 1) % n]);
        }
        amount = ClearingRules.clearableAmount(rem);
        if (amount == 0) revert EmptyEdge();
        for (uint256 i = 0; i < n; ++i) {
            _edges[epoch][c[i]][c[(i + 1) % n]].cleared += amount;
            _exposure[c[i]] -= amount;
        }
        emit CycleCleared(epoch, msg.sender, c, amount);
    }

    // ---------------------------------------------------------------------------------------------- settlement

    function settle(uint64 epoch, address creditor) external nonReentrant returns (uint256 amount) {
        Phase p = phaseOf(epoch);
        if (p != Phase.Payment && p != Phase.Final) revert WrongPhase();
        amount = _close(epoch, msg.sender, creditor);
        _token.safeTransferFrom(msg.sender, creditor, amount);
        emit Paid(epoch, msg.sender, creditor, amount);
    }

    function settleFromStake(uint64 epoch, address debtor, address creditor) external nonReentrant returns (uint256 amount) {
        if (phaseOf(epoch) != Phase.Final) revert WrongPhase();
        uint256 owed = _close(epoch, debtor, creditor);
        amount = owed < _stake[debtor] ? owed : _stake[debtor];
        _stake[debtor] -= amount;
        if (amount != 0) _token.safeTransfer(creditor, amount);
        emit Slashed(epoch, debtor, creditor, amount, owed - amount);
    }

    /// @dev Marks the whole remaining edge as paid and lowers the debtor's exposure. Reverts when nothing is left.
    function _close(uint64 epoch, address debtor, address creditor) private returns (uint256 owed) {
        owed = _remaining(epoch, debtor, creditor);
        if (owed == 0) revert NothingToSettle();
        _edges[epoch][debtor][creditor].paid += owed;
        _exposure[debtor] -= owed;
    }

    // ---------------------------------------------------------------------------------------------- views

    function token() external view returns (address) {
        return address(_token);
    }

    function currentEpoch() public view returns (uint64) {
        if (block.timestamp < genesis) return 0;
        return uint64((block.timestamp - genesis) / epochLength) + 1;
    }

    function epochStart(uint64 epoch) public view returns (uint64) {
        if (epoch == 0) return 0;
        return genesis + (epoch - 1) * epochLength;
    }

    function phaseOf(uint64 epoch) public view returns (Phase) {
        if (epoch == 0) return Phase.NotStarted;
        uint256 start = uint256(genesis) + uint256(epoch - 1) * epochLength;
        if (block.timestamp < start) return Phase.NotStarted;
        uint256 t = block.timestamp - start;
        if (t < epochLength) return Phase.Open;
        if (t < uint256(epochLength) + clearingWindow) return Phase.Clearing;
        if (t < uint256(epochLength) + clearingWindow + paymentWindow) return Phase.Payment;
        return Phase.Final;
    }

    function stakeOf(address member) external view returns (uint256) {
        return _stake[member];
    }

    function isMember(address member) external view returns (bool) {
        return _isMember[member];
    }

    function creditLimit(address member) public view returns (uint256) {
        return ClearingRules.creditLimit(_stake[member], limitBps);
    }

    function exposure(address member) external view returns (uint256) {
        return _exposure[member];
    }

    function headroom(address member) external view returns (uint256) {
        uint256 limit = creditLimit(member);
        return limit > _exposure[member] ? limit - _exposure[member] : 0;
    }

    function edge(uint64 epoch, address debtor, address creditor) external view returns (Edge memory) {
        return _edges[epoch][debtor][creditor];
    }

    function remaining(uint64 epoch, address debtor, address creditor) external view returns (uint256) {
        return _remaining(epoch, debtor, creditor);
    }

    function memberCount() external view returns (uint256) {
        return _members.length;
    }

    function memberAt(uint256 index) external view returns (address) {
        return _members[index];
    }

    function voucherDigest(Voucher calldata v) external view returns (bytes32) {
        return _hashTypedDataV4(_structHash(v));
    }

    // ---------------------------------------------------------------------------------------------- internals

    function _remaining(uint64 epoch, address debtor, address creditor) private view returns (uint256) {
        Edge storage e = _edges[epoch][debtor][creditor];
        return e.cumulative - e.cleared - e.paid;
    }

    function _structHash(Voucher calldata v) private pure returns (bytes32) {
        return keccak256(abi.encode(VOUCHER_TYPEHASH, v.epoch, v.debtor, v.creditor, v.cumulative, v.nonce));
    }
}
