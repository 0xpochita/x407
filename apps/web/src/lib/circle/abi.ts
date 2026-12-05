// ABI written from IX407Circle. Swap for the build output once packages/contracts publishes it.
import { parseAbi } from "viem";

export const circleAbi = parseAbi([
  "struct Edge { uint256 cumulative; uint256 cleared; uint256 paid; uint64 nonce; }",
  "event Joined(address indexed member, uint256 stake)",
  "event StakeAdded(address indexed member, uint256 amount, uint256 stake)",
  "event StakeWithdrawn(address indexed member, uint256 amount, uint256 stake)",
  "event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase)",
  "event CycleCleared(uint64 indexed epoch, address indexed solver, address[] members, uint256 amount)",
  "event Paid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount)",
  "event Slashed(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount, uint256 shortfall)",
  "function token() view returns (address)",
  "function genesis() view returns (uint64)",
  "function epochLength() view returns (uint64)",
  "function clearingWindow() view returns (uint64)",
  "function paymentWindow() view returns (uint64)",
  "function limitBps() view returns (uint16)",
  "function currentEpoch() view returns (uint64)",
  "function phaseOf(uint64 epoch) view returns (uint8)",
  "function epochStart(uint64 epoch) view returns (uint64)",
  "function stakeOf(address member) view returns (uint256)",
  "function creditLimit(address member) view returns (uint256)",
  "function exposure(address member) view returns (uint256)",
  "function headroom(address member) view returns (uint256)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns (Edge)",
  "function memberCount() view returns (uint256)",
  "function memberAt(uint256 index) view returns (address)",
]);
