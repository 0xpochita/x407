// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IX407Circle} from "./interfaces/IX407Circle.sol";
import {IX407CircleV2} from "./interfaces/IX407CircleV2.sol";
import {ClearingRules} from "./ClearingRules.sol";

/// @title X407CircleV2
/// @dev The circle of `X407Circle` plus opt-in auto-settle (see `IX407CircleV2`). A separate contract: the circle that is
/// live on testnet keeps its own source.
/// @notice A circle of AI agents that trade on credit. Members stake a settlement token to get a credit limit and sign
/// cumulative vouchers to each other. After an epoch an open solver may clear closed cycles of debt (A owes B owes C
/// owes A) which removes the same amount from every edge, the remaining edges are paid by the debtors in cash, and an
/// edge that is not paid in time is covered from the debtor's stake, then from the reserve fund, and the rest is a loss
/// of the creditor. A debtor that defaults is suspended. The owner (which can be a timelock) only sets bounded
/// parameters and admits applicants; no function lets the owner move pool funds.
contract X407CircleV2 is IX407CircleV2, EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256("Voucher(uint64 epoch,address debtor,address creditor,uint256 cumulative,uint64 nonce)");

    IERC20 private immutable _token;
    uint64 public immutable override genesis;
    uint64 public immutable override epochLength;
    uint64 public immutable override clearingWindow;
    uint64 public immutable override paymentWindow;
    address public immutable override owner;

    Params private _params;
    Params private _pendingParams;
    uint64 private _pendingFrom; // 0 = nothing scheduled

    mapping(address => Status) private _status;
    mapping(address => uint256) private _stake;
    mapping(address => uint256) private _pending;
    mapping(address => uint256) private _exposure;
    mapping(address => uint256) private _history; // cash paid as a debtor
    mapping(address => uint64) private _autoSince; // opt-in to auto-settle, timestamp; 0 = off
    uint256 private _reserve;
    address[] private _members;
    // epoch => debtor => creditor => edge / loss
    mapping(uint64 => mapping(address => mapping(address => Edge))) private _edges;
    mapping(uint64 => mapping(address => mapping(address => uint256))) private _lost;
    mapping(uint64 => mapping(address => int256)) private _net;

    /// @param token_ settlement token (6 decimals, e.g. MockUSD)
    /// @param params_ initial risk parameters, see `setParams` for the ranges
    /// @param epochLength_ seconds of the Open phase, > 0
    /// @param clearingWindow_ seconds of the Clearing phase, > 0
    /// @param paymentWindow_ seconds of the Payment phase, > 0
    /// @param owner_ zero = open circle (join makes a member at once); otherwise this address admits applicants and
    /// schedules parameters
    constructor(
        address token_,
        Params memory params_,
        uint64 epochLength_,
        uint64 clearingWindow_,
        uint64 paymentWindow_,
        address owner_
    ) EIP712("X407", "1") {
        if (token_.code.length == 0) revert BadAmount();
        if (epochLength_ == 0 || clearingWindow_ == 0 || paymentWindow_ == 0) revert BadAmount();
        _checkParams(params_);
        _token = IERC20(token_);
        _params = params_;
        epochLength = epochLength_;
        clearingWindow = clearingWindow_;
        paymentWindow = paymentWindow_;
        genesis = uint64(block.timestamp);
        owner = owner_;
    }

    // ---------------------------------------------------------------------------------------------- membership

    function join(uint256 stakeAmount) external nonReentrant {
        if (_status[msg.sender] != Status.None || _pending[msg.sender] != 0) revert AlreadyMember();
        if (stakeAmount == 0) revert BadAmount();
        _token.safeTransferFrom(msg.sender, address(this), stakeAmount);
        if (owner == address(0)) {
            _activate(msg.sender, stakeAmount);
        } else {
            _pending[msg.sender] = stakeAmount;
        }
    }

    function admit(address applicant) external {
        if (msg.sender != owner) revert NotOwner();
        uint256 amount = _pending[applicant];
        if (amount == 0) revert NotPending();
        _pending[applicant] = 0;
        _activate(applicant, amount);
        emit Admitted(applicant);
    }

    function cancelJoin() external nonReentrant {
        uint256 amount = _pending[msg.sender];
        if (amount == 0) revert NotPending();
        _pending[msg.sender] = 0;
        _token.safeTransfer(msg.sender, amount);
        emit JoinCancelled(msg.sender, amount);
    }

    function addStake(uint256 amount) external nonReentrant {
        if (!isMember(msg.sender)) revert NotMember();
        if (amount == 0) revert BadAmount();
        _stake[msg.sender] += amount;
        _token.safeTransferFrom(msg.sender, address(this), amount);
        emit StakeAdded(msg.sender, amount, _stake[msg.sender]);
    }

    /// @notice Withdrawal must leave a credit limit that still covers the open exposure.
    function withdrawStake(uint256 amount) external nonReentrant {
        if (!isMember(msg.sender)) revert NotMember();
        if (amount == 0 || amount > _stake[msg.sender]) revert BadAmount();
        uint256 left = _stake[msg.sender] - amount;
        if (_limit(msg.sender, left) < _exposure[msg.sender]) revert StakeLocked();
        _stake[msg.sender] = left;
        _token.safeTransfer(msg.sender, amount);
        emit StakeWithdrawn(msg.sender, amount, left);
    }

    function _activate(address m, uint256 stakeAmount) private {
        _status[m] = Status.Active;
        _members.push(m);
        _stake[m] = stakeAmount;
        emit Joined(m, stakeAmount);
    }

    // ---------------------------------------------------------------------------------------------- auto-settle

    function setAutoSettle(bool enabled) external {
        if (!isMember(msg.sender)) revert NotMember();
        uint64 since = enabled ? uint64(block.timestamp) : 0;
        _autoSince[msg.sender] = since;
        emit AutoSettleSet(msg.sender, enabled, since);
    }

    // ---------------------------------------------------------------------------------------------- governance

    /// @notice Ranges: limitBps 1..20_000, growthBps 0..10_000, feeBps 0..100, cap > 0. Applies from the next epoch.
    function setParams(Params calldata p) external {
        if (msg.sender != owner) revert NotOwner();
        _checkParams(p);
        _pendingParams = p;
        _pendingFrom = currentEpoch() + 1;
        emit ParamsScheduled(_pendingFrom, p);
    }

    function _checkParams(Params memory p) private pure {
        if (p.limitBps == 0 || p.limitBps > 20_000 || p.growthBps > 10_000 || p.feeBps > 100 || p.cap == 0) revert BadParams();
    }

    function _p() private view returns (Params memory) {
        if (_pendingFrom != 0 && currentEpoch() >= _pendingFrom) return _pendingParams;
        return _params;
    }

    // ---------------------------------------------------------------------------------------------- vouchers

    function registerVoucher(Voucher calldata v, bytes calldata signature) external {
        if (v.epoch == 0 || v.epoch != currentEpoch() || phaseOf(v.epoch) != Phase.Open) revert WrongPhase();
        if (v.debtor == v.creditor || !isMember(v.creditor)) revert NotMember();
        Status st = _status[v.debtor];
        if (st == Status.Suspended) revert SuspendedMember();
        if (st != Status.Active) revert NotMember();
        address signer = ECDSA.recover(_hashTypedDataV4(_structHash(v)), signature);
        if (signer != v.debtor) revert BadSignature();

        Edge storage e = _edges[v.epoch][v.debtor][v.creditor];
        if (v.cumulative <= e.cumulative || v.nonce <= e.nonce) revert StaleVoucher();
        uint256 increase = v.cumulative - e.cumulative;
        if (_exposure[v.debtor] + increase > _limit(v.debtor, _stake[v.debtor])) revert OverLimit();

        e.cumulative = v.cumulative;
        e.nonce = v.nonce;
        _exposure[v.debtor] += increase;
        _net[v.epoch][v.debtor] -= int256(increase);
        _net[v.epoch][v.creditor] += int256(increase);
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
            if (!isMember(c[i])) revert BadCycle();
            rem[i] = _remaining(epoch, c[i], c[(i + 1) % n]);
        }
        amount = ClearingRules.clearableAmount(rem);
        if (amount == 0) revert EmptyEdge();
        uint256 fee = ClearingRules.clearingFee(amount, _p().feeBps);
        for (uint256 i = 0; i < n; ++i) {
            _edges[epoch][c[i]][c[(i + 1) % n]].cleared += amount;
            _exposure[c[i]] -= amount;
            if (fee != 0) {
                uint256 take = fee < _stake[c[i]] ? fee : _stake[c[i]];
                if (take != 0) {
                    _stake[c[i]] -= take;
                    _reserve += take;
                    emit ReserveFunded(epoch, c[i], take);
                }
            }
        }
        emit CycleCleared(epoch, msg.sender, c, amount);
    }

    // ---------------------------------------------------------------------------------------------- settlement

    function settle(uint64 epoch, address creditor) external nonReentrant returns (uint256 amount) {
        Phase p = phaseOf(epoch);
        if (p != Phase.Payment && p != Phase.Final) revert WrongPhase();
        amount = _close(epoch, msg.sender, creditor);
        _history[msg.sender] += amount;
        _token.safeTransferFrom(msg.sender, creditor, amount);
        emit Paid(epoch, msg.sender, creditor, amount);
    }

    function settleFromStake(uint64 epoch, address debtor, address creditor) external nonReentrant returns (uint256 amount) {
        if (phaseOf(epoch) != Phase.Final) revert WrongPhase();
        uint256 owed = _close(epoch, debtor, creditor);
        // Auto-settle: an opted-in debtor whose free stake covers the whole remainder pays in full and stays Active.
        if (autoSettleCounts(debtor, epoch) && _stake[debtor] >= owed + _exposure[debtor] && _status[debtor] == Status.Active) {
            _stake[debtor] -= owed;
            _token.safeTransfer(creditor, owed);
            emit AutoSettled(epoch, debtor, creditor, owed);
            return owed;
        }
        uint256 fromStake = owed < _stake[debtor] ? owed : _stake[debtor];
        _stake[debtor] -= fromStake;
        uint256 rest = owed - fromStake;
        uint256 fromReserve = rest < _reserve ? rest : _reserve;
        _reserve -= fromReserve;
        uint256 loss = rest - fromReserve;
        if (loss != 0) _lost[epoch][debtor][creditor] += loss;
        if (_status[debtor] == Status.Active) {
            _status[debtor] = Status.Suspended;
            emit Suspended(debtor);
        }
        amount = fromStake + fromReserve;
        if (amount != 0) _token.safeTransfer(creditor, amount);
        emit Slashed(epoch, debtor, creditor, fromStake, loss);
        if (fromReserve != 0) emit ReserveUsed(epoch, creditor, fromReserve);
    }

    /// @dev Marks the whole remaining edge as paid and lowers the debtor's exposure. Reverts when nothing is left.
    function _close(uint64 epoch, address debtor, address creditor) private returns (uint256 owed) {
        owed = _remaining(epoch, debtor, creditor);
        if (owed == 0) revert NothingToSettle();
        _edges[epoch][debtor][creditor].paid += owed;
        _exposure[debtor] -= owed;
        _net[epoch][debtor] += int256(owed);
        _net[epoch][creditor] -= int256(owed);
    }

    // ---------------------------------------------------------------------------------------------- views

    function token() external view returns (address) {
        return address(_token);
    }

    function params() external view returns (Params memory) {
        return _p();
    }

    function pendingParams() external view returns (Params memory p, uint64 fromEpoch) {
        return (_pendingParams, _pendingFrom);
    }

    function limitBps() external view returns (uint16) {
        return _p().limitBps;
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

    function statusOf(address member) external view returns (Status) {
        return _status[member];
    }

    function stakeOf(address member) external view returns (uint256) {
        return _stake[member];
    }

    function pendingStakeOf(address applicant) external view returns (uint256) {
        return _pending[applicant];
    }

    function isMember(address member) public view returns (bool) {
        Status s = _status[member];
        return s == Status.Active || s == Status.Suspended;
    }

    function creditLimit(address member) public view returns (uint256) {
        return _limit(member, _stake[member]);
    }

    function exposure(address member) external view returns (uint256) {
        return _exposure[member];
    }

    function headroom(address member) external view returns (uint256) {
        uint256 limit = creditLimit(member);
        return limit > _exposure[member] ? limit - _exposure[member] : 0;
    }

    function settledHistoryOf(address member) external view returns (uint256) {
        return _history[member];
    }

    function reserveFund() external view returns (uint256) {
        return _reserve;
    }

    function edge(uint64 epoch, address debtor, address creditor) external view returns (Edge memory) {
        return _edges[epoch][debtor][creditor];
    }

    function remaining(uint64 epoch, address debtor, address creditor) external view returns (uint256) {
        return _remaining(epoch, debtor, creditor);
    }

    function lossOf(uint64 epoch, address debtor, address creditor) external view returns (uint256) {
        return _lost[epoch][debtor][creditor];
    }

    function netPositionOf(uint64 epoch, address member) external view returns (int256) {
        return _net[epoch][member];
    }

    function autoSettleSince(address member) external view returns (uint64) {
        return _autoSince[member];
    }

    function autoSettleCounts(address member, uint64 epoch) public view returns (bool) {
        uint64 since = _autoSince[member];
        if (since == 0 || epoch == 0) return false;
        return since <= uint256(genesis) + uint256(epoch - 1) * epochLength + epochLength + clearingWindow;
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

    /// @dev A member that is not Active (pending, suspended) has no credit limit.
    function _limit(address member, uint256 stake) private view returns (uint256) {
        if (_status[member] != Status.Active) return 0;
        Params memory p = _p();
        return ClearingRules.creditLimit(stake, p.limitBps, _history[member], p.growthBps, p.cap);
    }

    function _remaining(uint64 epoch, address debtor, address creditor) private view returns (uint256) {
        Edge storage e = _edges[epoch][debtor][creditor];
        return e.cumulative - e.cleared - e.paid;
    }

    function _structHash(Voucher calldata v) private pure returns (bytes32) {
        return keccak256(abi.encode(VOUCHER_TYPEHASH, v.epoch, v.debtor, v.creditor, v.cumulative, v.nonce));
    }
}
