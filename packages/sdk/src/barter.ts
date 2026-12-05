import { encodeAbiParameters, getAddress, hashTypedData, isAddress, isAddressEqual, keccak256, parseAbi, parseAbiParameters, recoverTypedDataAddress, type Address, type Hex, type LocalAccount, type PublicClient, type WalletClient } from "viem";

export const CHAIN_ID = 296;
export const VOUCHER_TYPES = { Voucher: [
  { name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" },
  { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" },
] } as const;
export type Voucher = { epoch: bigint; debtor: Address; creditor: Address; cumulative: bigint; nonce: bigint };
export type VoucherPayment = { x402Version: 2; scheme: "x407-credit"; network: "eip155:296"; circle: Address; voucher: { epoch: string; debtor: Address; creditor: Address; cumulative: string; nonce: string }; signature: Hex };
export const circleAbi = parseAbi([
  "struct Voucher { uint64 epoch; address debtor; address creditor; uint256 cumulative; uint64 nonce; }",
  "struct Edge { uint256 cumulative; uint256 cleared; uint256 paid; uint64 nonce; }",
  "function join(uint256 stakeAmount)", "function addStake(uint256 amount)", "function withdrawStake(uint256 amount)",
  "function registerVoucher(Voucher v, bytes signature)", "function clearCycle(uint64 epoch, address[] cycle) returns (uint256)",
  "function settle(uint64 epoch, address creditor) returns (uint256)", "function settleFromStake(uint64 epoch, address debtor, address creditor) returns (uint256)",
  "function token() view returns (address)", "function currentEpoch() view returns (uint64)", "function phaseOf(uint64 epoch) view returns (uint8)", "function epochStart(uint64 epoch) view returns (uint64)", "function epochLength() view returns (uint64)",
  "function isMember(address member) view returns (bool)", "function stakeOf(address member) view returns (uint256)", "function headroom(address member) view returns (uint256)", "function creditLimit(address member) view returns (uint256)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns (Edge)", "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)",
  "function voucherDigest(Voucher v) view returns (bytes32)",
  "event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase)",
]);
export const tokenAbi = parseAbi(["function approve(address spender, uint256 amount) returns (bool)", "function allowance(address owner, address spender) view returns (uint256)", "function balanceOf(address owner) view returns (uint256)"]);
const max64 = (1n << 64n) - 1n;
const max256 = (1n << 256n) - 1n;
const halfOrder = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

function validate(circle: Address, v: Voucher) {
  if (!isAddress(circle) || !isAddress(v.debtor) || !isAddress(v.creditor) || getAddress(v.debtor) === getAddress(v.creditor)) throw new Error("Invalid voucher addresses");
  if (typeof v.epoch !== "bigint" || v.epoch <= 0n || v.epoch > max64 || typeof v.nonce !== "bigint" || v.nonce <= 0n || v.nonce > max64 || typeof v.cumulative !== "bigint" || v.cumulative <= 0n || v.cumulative > max256) throw new Error("Invalid voucher amounts");
}
function typed(circle: Address, message: Voucher) {
  validate(circle, message);
  return { domain: { name: "X407", version: "1", chainId: CHAIN_ID, verifyingContract: circle }, types: VOUCHER_TYPES, primaryType: "Voucher", message } as const;
}
export function voucherDigest(circle: Address, voucher: Voucher): Hex { return hashTypedData(typed(circle, voucher)); }
export async function signVoucher(circle: Address, voucher: Voucher, signer: Pick<LocalAccount, "address" | "signTypedData">): Promise<Hex> {
  if (getAddress(signer.address) !== getAddress(voucher.debtor)) throw new Error("Signer is not the debtor");
  return signer.signTypedData(typed(circle, voucher));
}
export async function verifyVoucher(circle: Address, voucher: Voucher, signature: Hex): Promise<boolean> {
  try {
    if (!/^0x[\da-fA-F]{130}$/.test(signature)) return false;
    const s = BigInt(`0x${signature.slice(66, 130)}`);
    const v = Number.parseInt(signature.slice(130, 132), 16);
    if (s === 0n || s > halfOrder || (v !== 27 && v !== 28)) return false;
    return getAddress(await recoverTypedDataAddress({ ...typed(circle, voucher), signature })) === getAddress(voucher.debtor);
  } catch { return false; }
}
export const PHASES = ["NotStarted", "Open", "Clearing", "Payment", "Final"] as const;
export function phaseName(value: number): (typeof PHASES)[number] {
  if (!Number.isInteger(value) || value < 0 || value >= PHASES.length) throw new Error("Unknown phase");
  return PHASES[value];
}
export async function readPhase(client: PublicClient, circle: Address, epoch: bigint) {
  return phaseName(await client.readContract({ address: circle, abi: circleAbi, functionName: "phaseOf", args: [epoch] }));
}
/** The caller supplies a configured testnet wallet and pays transaction fees. */
export async function registerVoucher(client: WalletClient, circle: Address, voucher: Voucher, signature: Hex): Promise<Hex> {
  if (!await verifyVoucher(circle, voucher, signature)) throw new Error("Invalid voucher signature");
  if (!client.account || client.chain?.id !== CHAIN_ID || await client.getChainId() !== CHAIN_ID) throw new Error("Wallet must use Hedera testnet with an account");
  return client.writeContract({ address: circle, abi: circleAbi, functionName: "registerVoucher", args: [voucher, signature], account: client.account, chain: client.chain });
}

/** Approve the configured circle and join once. Each confirmed transaction is returned to the caller. */
export async function joinCircle(reader: PublicClient, wallet: WalletClient, circle: Address, token: Address, stake: bigint): Promise<{ approval?: Hex; join?: Hex }> {
  if (!wallet.account || wallet.chain?.id !== CHAIN_ID || await wallet.getChainId() !== CHAIN_ID || await reader.getChainId() !== CHAIN_ID || stake <= 0n) throw new Error("Invalid testnet wallet or stake");
  const account = wallet.account;
  const actual = await reader.readContract({ address: circle, abi: circleAbi, functionName: "token" });
  if (getAddress(actual) !== getAddress(token)) throw new Error("Circle token mismatch");
  if (await reader.readContract({ address: circle, abi: circleAbi, functionName: "isMember", args: [account.address] })) return {};
  const allowance = await reader.readContract({ address: token, abi: tokenAbi, functionName: "allowance", args: [account.address, circle] });
  let approval: Hex | undefined;
  if (allowance < stake) {
    approval = await wallet.writeContract({ address: token, abi: tokenAbi, functionName: "approve", args: [circle, stake], account, chain: wallet.chain });
    const receipt = await reader.waitForTransactionReceipt({ hash: approval });
    if (receipt.status !== "success") throw new Error(`Approval reverted: ${approval}`);
  }
  const join = await wallet.writeContract({ address: circle, abi: circleAbi, functionName: "join", args: [stake], account, chain: wallet.chain });
  const receipt = await reader.waitForTransactionReceipt({ hash: join });
  if (receipt.status !== "success") throw new Error(`Join reverted: ${join}`);
  return { approval, join };
}

/** Read the current edge before signing. The returned voucher has not been registered. */
export async function nextVoucher(client: PublicClient, circle: Address, debtor: Address, creditor: Address, increase: bigint): Promise<Voucher> {
  if (increase <= 0n) throw new Error("Increase must be positive");
  if (await client.getChainId() !== CHAIN_ID) throw new Error("RPC is not Hedera testnet");
  const epoch = await client.readContract({ address: circle, abi: circleAbi, functionName: "currentEpoch" });
  if (await readPhase(client, circle, epoch) !== "Open") throw new Error("Epoch is not open");
  const [edge, headroom] = await Promise.all([
    client.readContract({ address: circle, abi: circleAbi, functionName: "edge", args: [epoch, debtor, creditor] }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "headroom", args: [debtor] }),
  ]);
  if (increase > headroom) throw new Error("Insufficient credit headroom");
  const voucher = { epoch, debtor, creditor, cumulative: edge.cumulative + increase, nonce: edge.nonce + 1n };
  validate(circle, voucher);
  return voucher;
}

export function encodeVoucherPayment(circle: Address, voucher: Voucher, signature: Hex): string {
  validate(circle, voucher);
  const payment: VoucherPayment = { x402Version: 2, scheme: "x407-credit", network: "eip155:296", circle, voucher: { ...voucher, epoch: voucher.epoch.toString(), cumulative: voucher.cumulative.toString(), nonce: voucher.nonce.toString() }, signature };
  return Buffer.from(JSON.stringify(payment), "utf8").toString("base64");
}

export function decodeVoucherPayment(value: unknown): { circle: Address; voucher: Voucher; signature: Hex } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid payment");
  const p = value as Record<string, unknown>;
  if (p.x402Version !== 2 || p.scheme !== "x407-credit" || p.network !== "eip155:296" || typeof p.circle !== "string" || !isAddress(p.circle) || typeof p.signature !== "string" || !/^0x[\da-fA-F]{130}$/.test(p.signature) || !p.voucher || typeof p.voucher !== "object" || Array.isArray(p.voucher)) throw new Error("Invalid payment envelope");
  const v = p.voucher as Record<string, unknown>;
  const decimal = (x: unknown) => { if (typeof x !== "string" || !/^(0|[1-9]\d*)$/.test(x) || x.length > 78) throw new Error("Invalid voucher integer"); return BigInt(x); };
  if (typeof v.debtor !== "string" || typeof v.creditor !== "string" || !isAddress(v.debtor) || !isAddress(v.creditor)) throw new Error("Invalid voucher address");
  const voucher: Voucher = { epoch: decimal(v.epoch), debtor: v.debtor, creditor: v.creditor, cumulative: decimal(v.cumulative), nonce: decimal(v.nonce) };
  validate(p.circle, voucher);
  return { circle: p.circle, voucher, signature: p.signature as Hex };
}

export type VoucherTerms = { circle: Address; seller: Address; token: Address; amount: string };
/** Checks a voucher against a fresh chain read; contract verification remains authoritative at submission. */
export async function checkCircleVoucher(client: PublicClient, payment: unknown, terms: VoucherTerms) {
  let decoded: ReturnType<typeof decodeVoucherPayment>;
  try { decoded = decodeVoucherPayment(payment); } catch { return { ok: false as const, reason: "invalid payment" }; }
  const { circle, voucher, signature } = decoded;
  if (!isAddressEqual(circle, terms.circle) || !isAddressEqual(voucher.creditor, terms.seller) || !await verifyVoucher(circle, voucher, signature)) return { ok: false as const, reason: "invalid signature or recipient" };
  if (!/^[1-9]\d{0,77}$/.test(terms.amount)) return { ok: false as const, reason: "invalid amount" };
  if (await client.getChainId() !== CHAIN_ID) throw new Error("RPC is not Hedera testnet");
  const [epoch, token, edge, room, debtorMember, creditorMember] = await Promise.all([
    client.readContract({ address: circle, abi: circleAbi, functionName: "currentEpoch" }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "token" }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "edge", args: [voucher.epoch, voucher.debtor, voucher.creditor] }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "headroom", args: [voucher.debtor] }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "isMember", args: [voucher.debtor] }),
    client.readContract({ address: circle, abi: circleAbi, functionName: "isMember", args: [voucher.creditor] }),
  ]);
  const amount = BigInt(terms.amount);
  if (!debtorMember || !creditorMember || !isAddressEqual(token, terms.token) || epoch !== voucher.epoch || await readPhase(client, circle, epoch) !== "Open" || voucher.nonce <= edge.nonce || voucher.cumulative <= edge.cumulative || voucher.cumulative - edge.cumulative !== amount || room < amount) return { ok: false as const, reason: "stale or unauthorized voucher" };
  return { ok: true as const, circle, voucher, signature };
}

export type BundleLeg = { debtor: Address; creditor: Address; cumulative: bigint; nonce: bigint; voucherSignature: Hex };
export type Bundle = { epoch: bigint; parties: readonly Address[]; legs: readonly BundleLeg[]; salt: Hex };
export const bundleAbi = parseAbi([
  "struct Leg { address debtor; address creditor; uint256 cumulative; uint64 nonce; bytes voucherSignature; }",
  "struct Bundle { uint64 epoch; address[] parties; Leg[] legs; bytes32 salt; }",
  "function circle() view returns (address)", "function termsHashOf(Bundle b) pure returns (bytes32)", "function partyDigest(bytes32 termsHash) view returns (bytes32)",
  "function isCommitted(bytes32 termsHash) view returns (bool)", "function commitBundle(Bundle b, bytes[] partySignatures) returns (bytes32)",
]);
const bundleTypes = { BundleTerms: [{ name: "termsHash", type: "bytes32" }] } as const;
function checkBundle(b: Bundle) {
  if (typeof b.epoch !== "bigint" || b.epoch <= 0n || b.epoch > max64 || b.parties.length < 2 || b.parties.length > 8 || b.legs.length < 1 || b.legs.length > 8 || !/^0x[\da-fA-F]{64}$/.test(b.salt)) throw new Error("Invalid bundle");
  const parties = b.parties.map((party) => getAddress(party));
  if (new Set(parties).size !== parties.length) throw new Error("Duplicate party");
  for (const leg of b.legs) {
    if (!parties.includes(getAddress(leg.debtor)) || !parties.includes(getAddress(leg.creditor)) || getAddress(leg.debtor) === getAddress(leg.creditor) || leg.cumulative <= 0n || leg.cumulative > max256 || leg.nonce <= 0n || leg.nonce > max64 || !/^0x[\da-fA-F]{130}$/.test(leg.voucherSignature)) throw new Error("Invalid bundle leg");
  }
}
/** Hash the economic terms; signatures are checked separately and are not part of the hash. */
export function bundleTermsHash(bundle: Bundle): Hex {
  checkBundle(bundle);
  const legHashes = bundle.legs.map((l) => keccak256(encodeAbiParameters(parseAbiParameters("address, address, uint256, uint64"), [l.debtor, l.creditor, l.cumulative, l.nonce])));
  return keccak256(encodeAbiParameters(parseAbiParameters("uint64, address[], bytes32[], bytes32"), [bundle.epoch, bundle.parties, legHashes, bundle.salt]));
}
function bundleTyped(bundleContract: Address, termsHash: Hex) {
  if (!isAddress(bundleContract) || !/^0x[\da-fA-F]{64}$/.test(termsHash)) throw new Error("Invalid bundle domain or hash");
  return { domain: { name: "X407", version: "1", chainId: CHAIN_ID, verifyingContract: bundleContract }, types: bundleTypes, primaryType: "BundleTerms", message: { termsHash } } as const;
}
export function bundlePartyDigest(bundleContract: Address, termsHash: Hex): Hex { return hashTypedData(bundleTyped(bundleContract, termsHash)); }
/** Refuse to sign if any voucher is not signed by its specified debtor. */
export async function signBundleTerms(bundleContract: Address, circle: Address, bundle: Bundle, signer: Pick<LocalAccount, "address" | "signTypedData">): Promise<Hex> {
  const termsHash = bundleTermsHash(bundle);
  if (!bundle.parties.some((p) => isAddressEqual(p, signer.address))) throw new Error("Signer is not a party");
  for (const l of bundle.legs) if (!await verifyVoucher(circle, { epoch: bundle.epoch, debtor: l.debtor, creditor: l.creditor, cumulative: l.cumulative, nonce: l.nonce }, l.voucherSignature)) throw new Error("Invalid bundle voucher");
  return signer.signTypedData(bundleTyped(bundleContract, termsHash));
}
export async function commitBundle(reader: PublicClient, wallet: WalletClient, bundleContract: Address, circle: Address, bundle: Bundle, partySignatures: readonly Hex[]): Promise<Hex> {
  const termsHash = bundleTermsHash(bundle);
  if (!wallet.account || wallet.chain?.id !== CHAIN_ID || await wallet.getChainId() !== CHAIN_ID || await reader.getChainId() !== CHAIN_ID || partySignatures.length !== bundle.parties.length) throw new Error("Invalid wallet or party signatures");
  if (!isAddressEqual(await reader.readContract({ address: bundleContract, abi: bundleAbi, functionName: "circle" }), circle)) throw new Error("Bundle circle mismatch");
  for (const leg of bundle.legs) if (!await verifyVoucher(circle, { epoch: bundle.epoch, debtor: leg.debtor, creditor: leg.creditor, cumulative: leg.cumulative, nonce: leg.nonce }, leg.voucherSignature)) throw new Error("Invalid bundle voucher");
  for (let i = 0; i < partySignatures.length; i++) {
    const sig = partySignatures[i];
    if (!/^0x[\da-fA-F]{130}$/.test(sig) || BigInt(`0x${sig.slice(66, 130)}`) > halfOrder || ![27, 28].includes(Number.parseInt(sig.slice(130, 132), 16)) || !isAddressEqual(await recoverTypedDataAddress({ ...bundleTyped(bundleContract, termsHash), signature: sig }), bundle.parties[i])) throw new Error(`Invalid party signature at index ${i}`);
  }
  return wallet.writeContract({ address: bundleContract, abi: bundleAbi, functionName: "commitBundle", args: [bundle, partySignatures], account: wallet.account, chain: wallet.chain });
}

export const grantAbi = parseAbi([
  "function MAX_LEASE() view returns (uint64)", "function leaseActive(uint256 grantId, address lessee) view returns (bool)",
  "function leaseOf(uint256 grantId, address lessee) view returns (uint64 expiresAt, bool revoked)",
  "function grantLease(uint256 grantId, address lessee, uint64 expiresAt)", "function revokeLease(uint256 grantId, address lessee)",
]);
/** A service must consult leaseActive at each request; a lease alone cannot revoke an already disclosed secret. */
export async function leaseActive(client: PublicClient, registry: Address, grantId: bigint, lessee: Address): Promise<boolean> {
  if (await client.getChainId() !== CHAIN_ID) throw new Error("RPC is not Hedera testnet");
  return client.readContract({ address: registry, abi: grantAbi, functionName: "leaseActive", args: [grantId, lessee] });
}
export async function grantLease(wallet: WalletClient, registry: Address, grantId: bigint, lessee: Address, expiresAt: bigint): Promise<Hex> {
  if (!wallet.account || wallet.chain?.id !== CHAIN_ID || await wallet.getChainId() !== CHAIN_ID || grantId < 0n || expiresAt <= 0n || expiresAt > max64) throw new Error("Invalid wallet or lease");
  return wallet.writeContract({ address: registry, abi: grantAbi, functionName: "grantLease", args: [grantId, lessee, expiresAt], account: wallet.account, chain: wallet.chain });
}
export async function revokeLease(wallet: WalletClient, registry: Address, grantId: bigint, lessee: Address): Promise<Hex> {
  if (!wallet.account || wallet.chain?.id !== CHAIN_ID || await wallet.getChainId() !== CHAIN_ID || grantId < 0n) throw new Error("Invalid wallet or grant");
  return wallet.writeContract({ address: registry, abi: grantAbi, functionName: "revokeLease", args: [grantId, lessee], account: wallet.account, chain: wallet.chain });
}
