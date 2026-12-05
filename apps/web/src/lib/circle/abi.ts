// Interface of X407Circle and AssetEscrow.
// Replace with the ABI exported by packages/contracts once it is deployed.
import { parseAbi } from "viem";

export const circleAbi = parseAbi([
  "struct Params { uint64 epochLength; uint64 proposalWindow; uint64 paymentWindow; uint16 limitRatioBps; }",
  "struct Member { uint8 status; bool admitted; uint64 exitRequestedEpoch; uint256 stake; uint256 outstandingDebt; }",
  "struct EpochInfo { uint8 phase; uint64 cutoffAt; uint64 proposalDeadline; uint64 paymentDeadline; Params params; bytes32 edgesHash; bool hasProposal; uint256 tradeValue; uint256 cashMoved; uint32 participants; uint32 openDue; }",
  "struct Position { int256 net; uint8 status; }",
  "function currentEpoch() view returns (uint64)",
  "function params() view returns (Params)",
  "function members(address) view returns (Member)",
  "function epochs(uint64) view returns (EpochInfo)",
  "function positions(uint64, address) view returns (Position)",
  "function headroom(address) view returns (uint256)",
  "function limitOf(address, uint64) view returns (uint256)",
  "function token() view returns (address)",
  "function escrow() view returns (address)",
  "event Joined(address indexed member)",
  "event Admitted(address indexed member)",
  "event Staked(address indexed member, uint256 amount, uint256 newStake)",
  "event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, bytes32 assetRef)",
  "event EpochClosed(uint64 indexed epoch, uint64 nextEpoch, uint64 proposalDeadline)",
  "event ClearingSubmitted(uint64 indexed epoch, address indexed solver, bytes32 edgesHash, uint256 memberCount, bool viaCircuit)",
  "event EpochCommitted(uint64 indexed epoch, uint256 tradeValue, uint256 cashMoved, uint64 paymentDeadline)",
  "event Settled(uint64 indexed epoch, address indexed debtor, uint256 amount)",
  "event SettledFromStake(uint64 indexed epoch, address indexed debtor, uint256 amount, address caller)",
  "event Claimed(uint64 indexed epoch, address indexed creditor, uint256 amount)",
  "event EpochFinalized(uint64 indexed epoch)",
]);

export const escrowAbi = parseAbi([
  "function escrowStatus(uint256) view returns (uint8)",
  "event AssetLocked(uint256 indexed dealId, address indexed seller, address indexed buyer, address assetContract, uint256 tokenId, uint256 amount, uint64 epoch, uint64 expiry)",
  "event EscrowCompleted(uint256 indexed dealId, address indexed buyer)",
  "event EscrowCancelled(uint256 indexed dealId, address indexed seller)",
]);
