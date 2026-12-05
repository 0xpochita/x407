import { circleAbi, encodeVoucherPayment, nextVoucher, signVoucher, type Voucher } from "@x407/sdk/barter";
import { getAddress, isAddressEqual, parseEventLogs, type Address, type Hex, type LocalAccount, type PublicClient } from "viem";
import { decideOffer } from "./pricing.js";

type Member = { account: LocalAccount; sellerUrl: string; maxPrice: bigint };
type CompletedLeg = { debtor: Address; creditor: Address; transactionHash: Hex; voucher: Voucher };

/** Four directed purchases: A→B→C→D→A. Never retries an uncertain payment. */
export async function runRing(args: { client: PublicClient; circle: Address; token: Address; members: readonly [Member, Member, Member, Member]; llmKey: string; fetchImpl?: typeof fetch; onLeg?: (leg: CompletedLeg) => void }): Promise<CompletedLeg[]> {
  if (await args.client.getChainId() !== 296) throw new Error("RPC is not Hedera testnet");
  if (new Set(args.members.map((m) => getAddress(m.account.address))).size !== 4) throw new Error("Ring needs four distinct members");
  const token = await args.client.readContract({ address: args.circle, abi: circleAbi, functionName: "token" });
  if (!isAddressEqual(token, args.token)) throw new Error("Circle token does not match configuration");
  const epoch = await args.client.readContract({ address: args.circle, abi: circleAbi, functionName: "currentEpoch" });
  const [start, length, block] = await Promise.all([
    args.client.readContract({ address: args.circle, abi: circleAbi, functionName: "epochStart", args: [epoch] }),
    args.client.readContract({ address: args.circle, abi: circleAbi, functionName: "epochLength" }),
    args.client.getBlock(),
  ]);
  if (block.timestamp >= start + length || start + length - block.timestamp < 120n) throw new Error("Insufficient time remaining in open epoch");
  const f = args.fetchImpl ?? fetch;
  const done: CompletedLeg[] = [];
  for (let i = 0; i < 4; i++) {
    const buyer = args.members[i], seller = args.members[(i + 1) % 4];
    const url = new URL(seller.sellerUrl);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("Seller URL must use HTTPS or localhost");
    const initial = await f(url, { redirect: "error", cache: "no-store" });
    if (initial.status !== 402) throw new Error(`Leg ${i + 1}: expected 402; ${done.length} legs completed`);
    const challenge = await initial.json() as { accepts?: Array<{ scheme?: string; network?: string; amount?: string; asset?: Address; payTo?: Address; extra?: { circle?: Address } }> };
    const entry = challenge.accepts?.find((x) => x.scheme === "x407-credit" && x.network === "eip155:296");
    if (!entry?.amount || !/^[1-9]\d{0,77}$/.test(entry.amount) || !entry.asset || !entry.payTo || !entry.extra?.circle || !isAddressEqual(entry.asset, args.token) || !isAddressEqual(entry.payTo, seller.account.address) || !isAddressEqual(entry.extra.circle, args.circle)) throw new Error(`Leg ${i + 1}: unexpected terms; ${done.length} legs completed`);
    const amount = BigInt(entry.amount);
    const headroom = await args.client.readContract({ address: args.circle, abi: circleAbi, functionName: "headroom", args: [buyer.account.address] });
    const decision = await decideOffer({ buyer: buyer.account.address, seller: seller.account.address, asset: "service", amount: amount.toString(), availableCredit: headroom.toString(), maxPrice: buyer.maxPrice.toString() }, { apiKey: args.llmKey, fetchImpl: f });
    if (!decision.accept) throw new Error(`Leg ${i + 1}: declined; ${done.length} legs completed`);
    const voucher = await nextVoucher(args.client, args.circle, buyer.account.address, seller.account.address, amount);
    if (voucher.epoch !== epoch) throw new Error(`Leg ${i + 1}: epoch changed; ${done.length} legs completed`);
    const signature = await signVoucher(args.circle, voucher, buyer.account);
    const reply = await f(url, { headers: { "PAYMENT-SIGNATURE": encodeVoucherPayment(args.circle, voucher, signature) }, redirect: "error", cache: "no-store" });
    if (!reply.ok) throw new Error(`Leg ${i + 1}: seller HTTP ${reply.status}; check ledger before retrying; ${done.length} legs completed`);
    const result = await reply.json() as { transactionHash?: Hex };
    if (!result.transactionHash || !/^0x[\da-fA-F]{64}$/.test(result.transactionHash)) throw new Error(`Leg ${i + 1}: missing registration transaction; check ledger before retrying`);
    const receipt = await args.client.waitForTransactionReceipt({ hash: result.transactionHash });
    if (receipt.status !== "success") throw new Error(`Leg ${i + 1}: registration reverted (${result.transactionHash})`);
    const events = parseEventLogs({ abi: circleAbi, eventName: "VoucherRegistered", logs: receipt.logs.filter((log) => isAddressEqual(log.address, args.circle)), strict: true });
    if (!events.some((event) => event.args.epoch === voucher.epoch && isAddressEqual(event.args.debtor, voucher.debtor) && isAddressEqual(event.args.creditor, voucher.creditor) && event.args.cumulative === voucher.cumulative && event.args.nonce === voucher.nonce)) throw new Error(`Leg ${i + 1}: registration event mismatch (${result.transactionHash})`);
    const leg = { debtor: buyer.account.address, creditor: seller.account.address, transactionHash: result.transactionHash, voucher };
    done.push(leg);
    args.onLeg?.(leg);
  }
  return done;
}
