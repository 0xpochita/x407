// Server-only: on-chain escrow deals, read from AssetEscrow views.
import { createPublicClient, http, parseAbi, type Address } from "viem";
import { EngineError } from "../data/engine";

const abi = parseAbi([
  "struct Deal { address seller; address buyer; address asset; uint8 kind; uint256 tokenId; uint256 amount; uint256 price; uint64 epoch; uint256 threshold; uint8 status; }",
  "function dealCount() view returns (uint256)",
  "function deals(uint256 dealId) view returns (Deal)",
  "function isPaid(uint256 dealId) view returns (bool)",
]);
const STATUS = ["None", "Locked", "Completed", "Refunded"] as const;

const KINDS = ["ERC721", "ERC1155", "ERC20"] as const;

export async function escrowDeals() {
  const address = process.env.X407_ESCROW_ADDRESS?.trim() as Address | undefined;
  if (!address) throw new EngineError("Escrow is not deployed or X407_ESCROW_ADDRESS is not set", 503);
  const client = createPublicClient({ transport: http(process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api", { batch: true }) });
  const base = { address, abi } as const;
  const count = Number(await client.readContract({ ...base, functionName: "dealCount" }));
  // Newest first, bounded to keep the request short.
  const ids = Array.from({ length: Math.min(count, 50) }, (_, i) => BigInt(count - i));
  const deals = await Promise.all(
    ids.map(async (id) => {
      const [d, paid] = await Promise.all([client.readContract({ ...base, functionName: "deals", args: [id] }), client.readContract({ ...base, functionName: "isPaid", args: [id] })]);
      return { dealId: Number(id), seller: d.seller, buyer: d.buyer, asset: d.asset, kind: KINDS[d.kind] ?? "unknown", tokenId: String(d.tokenId), amount: String(d.amount), price: String(d.price), epoch: Number(d.epoch), status: STATUS[d.status], paid };
    }),
  );
  return { chainId: 296, decimals: 6, escrow: address, count, deals };
}
