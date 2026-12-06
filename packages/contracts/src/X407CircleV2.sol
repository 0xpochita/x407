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
/// @dev The circle of `X407Circle` plus opt-in auto-settle, a voucher delegate key, relayer actions with a signed maximum
/// fee, an exit flow and reactivation of a suspended member (see `IX407CircleV2`). A separate contract: the circle that
/// is live on testnet keeps its own source.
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

    bytes32 public constant ACTION_TYPEHASH = keccak256(
        "Action(address member,uint8 kind,uint64 epoch,address counterparty,uint256 amount,uint256 maxFee,uint256 nonce,uint64 deadline)"
    );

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
    mapping(address => bool) private _listed; // already in `_members`, so a returning member is not listed twice
    // voucher delegate key: `_signer` valid before `_signerFrom`, `_nextSigner` from that epoch on
    mapping(address => address) private _signer;
    mapping(address => address) private _nextSigner;
    mapping(address => uint64) private _signerFrom; // 0 = nothing scheduled
    mapping(address => uint256) private _actionNonce;
    mapping(address => uint64) private _exitEpoch; // epoch of the exit request, 0 = none
    mapping(address => uint256) private _claims; // unpaid, uncleared incoming edges
    mapping(address => uint256) private _lossOwed; // loss toward creditors that was not repaid
    mapping(address => uint256) private _defaulted; // edges defaulted since the member was last Active
    mapping(uint64 => mapping(address => mapping(address => uint256))) private _lossPaid;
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
        _withdraw(msg.sender, amount);
    }

    function _withdraw(address m, uint256 amount) private {
        if (!isMember(m)) revert NotMember();
        if (amount == 0 || amount > _stake[m]) revert BadAmount();
        uint256 left = _stake[m] - amount;
        if (_limit(m, left) < _exposure[m]) revert StakeLocked();
        _stake[m] = left;
        _token.safeTransfer(m, amount);
        emit StakeWithdrawn(m, amount, left);
    }

    function _activate(address m, uint256 stakeAmount) private {
        _status[m] = Status.Active;
        if (!_listed[m]) {
            _listed[m] = true;
            _members.push(m);
        }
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

    // ---------------------------------------------------------------------------------------------- voucher key

    function setVoucherSigner(address signer) external {
        address m = msg.sender;
        if (!isMember(m)) revert NotMember();
        uint64 epoch = currentEpoch();
        // a schedule that is already due becomes the current delegate before a new one is scheduled
        if (_signerFrom[m] != 0 && epoch >= _signerFrom[m]) _signer[m] = _nextSigner[m];
        _nextSigner[m] = signer;
        _signerFrom[m] = epoch + 1;
        emit VoucherSignerScheduled(m, signer, epoch + 1);
    }

    function _signerAt(address m, uint64 epoch) private view returns (address) {
        uint64 from = _signerFrom[m];
        return from != 0 && epoch >= from ? _nextSigner[m] : _signer[m];
    }

    // ---------------------------------------------------------------------------------------------- relayer actions

    function settleFor(Action calldata a, bytes calldata signature, uint256 fee) external nonReentrant returns (uint256 amount) {
        _useAction(a, signature, ActionKind.Settle);
        amount = _settle(a.epoch, a.member, a.counterparty, a.amount);
        _takeFee(a, fee);
    }

    function withdrawStakeFor(Action calldata a, bytes calldata signature, uint256 fee) external nonReentrant {
        _useAction(a, signature, ActionKind.WithdrawStake);
        _withdraw(a.member, a.amount);
        _takeFee(a, fee);
    }

    function requestExitFor(Action calldata a, bytes calldata signature, uint256 fee) external nonReentrant {
        _useAction(a, signature, ActionKind.RequestExit);
        _requestExit(a.member);
        _takeFee(a, fee);
    }

    function completeExitFor(Action calldata a, bytes calldata signature, uint256 fee) external nonReentrant returns (uint256 amount) {
        _useAction(a, signature, ActionKind.CompleteExit);
        if (fee > a.maxFee) revert FeeTooHigh();
        return _completeExit(a.member, fee);
    }

    /// @dev Checks kind, deadline, nonce and the member's own signature, then spends the nonce. A revert later in the
    /// same call gives the nonce back with everything else.
    function _useAction(Action calldata a, bytes calldata signature, ActionKind kind) private {
        if (a.kind != kind) revert BadAction();
        if (block.timestamp > a.deadline) revert ActionExpired();
        if (a.nonce != _actionNonce[a.member]) revert BadNonce();
        if (ECDSA.recover(_hashTypedDataV4(_actionHash(a)), signature) != a.member) revert BadSignature();
        _actionNonce[a.member] = a.nonce + 1;
    }

    /// @dev The fee comes out of the stake like a withdrawal: what stays must still cover the exposure. Never cuts the
    /// stake when it cannot be paid in full: it reverts.
    function _takeFee(Action calldata a, uint256 fee) private {
        if (fee == 0) return;
        if (fee > a.maxFee) revert FeeTooHigh();
        address m = a.member;
        uint256 s = _stake[m];
        if (fee > s || _limit(m, s - fee) < _exposure[m]) revert FeeUnavailable();
        _stake[m] = s - fee;
        _token.safeTransfer(msg.sender, fee);
        emit RelayerFeePaid(m, msg.sender, a.kind, fee);
    }

    // ---------------------------------------------------------------------------------------------- exit

    function requestExit() external {
        _requestExit(msg.sender);
    }

    function _requestExit(address m) private {
        if (_exitEpoch[m] != 0) revert Exiting();
        if (!_inCircle(m)) revert NotMember();
        uint64 epoch = currentEpoch();
        _exitEpoch[m] = epoch;
        emit ExitRequested(m, epoch);
    }

    function cancelExit() external {
        if (_exitEpoch[msg.sender] == 0) revert NotExiting();
        _exitEpoch[msg.sender] = 0;
        emit ExitCancelled(msg.sender);
    }

    function completeExit() external nonReentrant returns (uint256 amount) {
        return _completeExit(msg.sender, 0);
    }

    /// @dev After this a member is None again and may `join` anew. A Suspended member comes back without its history.
    function _completeExit(address m, uint256 fee) private returns (uint256 amount) {
        uint64 e = _exitEpoch[m];
        if (e == 0) revert NotExiting();
        if (phaseOf(e) != Phase.Final) revert ExitEpochNotFinal();
        if (_exposure[m] != 0) revert DebtOpen();
        if (_claims[m] != 0) revert ClaimsOpen();
        if (_lossOwed[m] != 0) revert LossOpen();
        uint256 s = _stake[m];
        if (fee > s) revert FeeUnavailable();
        amount = s - fee;
        if (_status[m] == Status.Suspended) _history[m] = 0;
        _stake[m] = 0;
        _status[m] = Status.None;
        _exitEpoch[m] = 0;
        _autoSince[m] = 0;
        _defaulted[m] = 0;
        _signer[m] = address(0);
        _nextSigner[m] = address(0);
        _signerFrom[m] = 0;
        if (amount != 0) _token.safeTransfer(m, amount);
        if (fee != 0) {
            _token.safeTransfer(msg.sender, fee);
            emit RelayerFeePaid(m, msg.sender, ActionKind.CompleteExit, fee);
        }
        emit ExitCompleted(m, amount, fee);
    }

    // ---------------------------------------------------------------------------------------------- reactivation

    function repayLoss(uint64 epoch, address debtor, address creditor) external nonReentrant returns (uint256 amount) {
        amount = _lost[epoch][debtor][creditor] - _lossPaid[epoch][debtor][creditor];
        if (amount == 0) revert NothingToRepay();
        _lossPaid[epoch][debtor][creditor] += amount;
        _lossOwed[debtor] -= amount;
        _token.safeTransferFrom(msg.sender, creditor, amount);
        emit LossRepaid(epoch, debtor, creditor, amount, msg.sender);
    }

    function reactivate(uint256 freshStake) external nonReentrant {
        address m = msg.sender;
        if (_status[m] != Status.Suspended) revert NotSuspended();
        if (_exitEpoch[m] != 0) revert Exiting();
        if (_exposure[m] != 0) revert DebtOpen();
        if (_lossOwed[m] != 0) revert LossOpen();
        if (freshStake == 0) revert BadAmount();
        uint256 newStake = _stake[m] + freshStake;
        if (newStake < _defaulted[m]) revert StakeTooLow();
        _stake[m] = newStake;
        _defaulted[m] = 0;
        _history[m] = 0; // the limit starts from the bottom: stake * limitBps only
        _autoSince[m] = 0; // opt in again
        _status[m] = Status.Active;
        _token.safeTransferFrom(m, address(this), freshStake);
        emit Reactivated(m, freshStake, newStake);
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
        if (_exitEpoch[v.debtor] != 0) revert Exiting();
        address signer = ECDSA.recover(_hashTypedDataV4(_structHash(v)), signature);
        if (signer != v.debtor && signer != _signerAt(v.debtor, v.epoch)) revert BadSignature();

        Edge storage e = _edges[v.epoch][v.debtor][v.creditor];
        if (v.cumulative <= e.cumulative || v.nonce <= e.nonce) revert StaleVoucher();
        uint256 increase = v.cumulative - e.cumulative;
        if (_exposure[v.debtor] + increase > _limit(v.debtor, _stake[v.debtor])) revert OverLimit();

        e.cumulative = v.cumulative;
        e.nonce = v.nonce;
        _exposure[v.debtor] += increase;
        _claims[v.creditor] += increase;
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
            if (!_inCircle(c[i])) revert BadCycle(); // an exiting member may still be cleared: it only lowers its debts
            rem[i] = _remaining(epoch, c[i], c[(i + 1) % n]);
        }
        amount = ClearingRules.clearableAmount(rem);
        if (amount == 0) revert EmptyEdge();
        uint256 fee = ClearingRules.clearingFee(amount, _p().feeBps);
        for (uint256 i = 0; i < n; ++i) {
            _edges[epoch][c[i]][c[(i + 1) % n]].cleared += amount;
            _exposure[c[i]] -= amount;
            _claims[c[(i + 1) % n]] -= amount;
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
        return _settle(epoch, msg.sender, creditor, type(uint256).max);
    }

    /// @dev `maxPull` bounds the cash that is pulled from the debtor (a relayer action signs it).
    function _settle(uint64 epoch, address debtor, address creditor, uint256 maxPull) private returns (uint256 amount) {
        Phase p = phaseOf(epoch);
        if (p != Phase.Payment && p != Phase.Final) revert WrongPhase();
        amount = _close(epoch, debtor, creditor);
        if (amount > maxPull) revert BadAmount();
        _history[debtor] += amount;
        _token.safeTransferFrom(debtor, creditor, amount);
        emit Paid(epoch, debtor, creditor, amount);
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
        if (loss != 0) {
            _lost[epoch][debtor][creditor] += loss;
            _lossOwed[debtor] += loss;
        }
        _defaulted[debtor] += owed;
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
        _claims[creditor] -= owed;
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

    /// @dev Active and Suspended members, except one that requested an exit.
    function isMember(address member) public view returns (bool) {
        return _inCircle(member) && _exitEpoch[member] == 0;
    }

    function _inCircle(address member) private view returns (bool) {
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

    function voucherSignerAt(address member, uint64 epoch) external view returns (address) {
        return _signerAt(member, epoch);
    }

    function voucherSignerOf(address member) external view returns (address) {
        return _signerAt(member, currentEpoch());
    }

    function pendingVoucherSigner(address member) external view returns (address signer, uint64 fromEpoch) {
        return (_nextSigner[member], _signerFrom[member]);
    }

    function actionNonceOf(address member) external view returns (uint256) {
        return _actionNonce[member];
    }

    function actionDigest(Action calldata a) external view returns (bytes32) {
        return _hashTypedDataV4(_actionHash(a));
    }

    function exitEpochOf(address member) external view returns (uint64) {
        return _exitEpoch[member];
    }

    function canCompleteExit(address member) external view returns (bool) {
        uint64 e = _exitEpoch[member];
        return e != 0 && phaseOf(e) == Phase.Final && _exposure[member] == 0 && _claims[member] == 0 && _lossOwed[member] == 0;
    }

    function claimsOf(address member) external view returns (uint256) {
        return _claims[member];
    }

    function lossOwedOf(address member) external view returns (uint256) {
        return _lossOwed[member];
    }

    function lossRepaid(uint64 epoch, address debtor, address creditor) external view returns (uint256) {
        return _lossPaid[epoch][debtor][creditor];
    }

    function defaultedOf(address member) external view returns (uint256) {
        return _defaulted[member];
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

    function _actionHash(Action calldata a) private pure returns (bytes32) {
        return keccak256(abi.encode(ACTION_TYPEHASH, a));
    }

    function _structHash(Voucher calldata v) private pure returns (bytes32) {
        return keccak256(abi.encode(VOUCHER_TYPEHASH, v.epoch, v.debtor, v.creditor, v.cumulative, v.nonce));
    }
}
