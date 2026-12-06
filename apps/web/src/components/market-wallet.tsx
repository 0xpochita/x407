"use client";

import { useEffect, useRef, useState } from "react";
import { getAddress, isAddressEqual, type Address } from "viem";
import { ASSET_CLASSES, PAYMENTS } from "@/lib/circle/listings";
import {
  buildAcceptDraft,
  buildAgreeDraft,
  buildCounterDraft,
  buildDeliveredDraft,
  buildListingDraft,
  buildVerdictDraft,
  checkMemberEligibility,
  expectedLegsForDeals,
  HEDERA_CHAIN_ID,
  personalSign,
  signBundleForWallet,
  switchToHederaTestnet,
  validatePreparedBundle,
  type Eip1193Provider,
  type PreparedBundle,
} from "@/lib/circle/wallet";
import { formatUsdUnits, shortAddress, type CircleAssetCatalogEntry, type CircleDeal, type CircleListing, type CircleMember, type CircleSnapshot } from "@/lib/data/types";
import { api, TokenField } from "./data";
import { Icon } from "./icons";
import { TxLink } from "./ui";

export type WalletState = { address: Address; chainId: number } | null;

type OfferItem = { id: string; buyer: string; value: string; amount: string; schedule: string; expiresAt: number };

const inputCls = "h-9 w-full rounded-lg border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent";
const btnPrimary = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:brightness-110 disabled:opacity-40";
const btnSecondary = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-medium hover:bg-surface disabled:opacity-40";

export function injectedProvider(): Eip1193Provider | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
}

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function walletCheckError(wallet: WalletState, members: CircleMember[]): string | null {
  if (!wallet) return "Connect a wallet on Hedera testnet (chain 296) to sign.";
  if (wallet.chainId !== HEDERA_CHAIN_ID) return `Wrong network (chain ${wallet.chainId}). Switch wallet to Hedera testnet (chain 296).`;
  try {
    checkMemberEligibility(wallet.address, members);
    return null;
  } catch (e) {
    return errMsg(e);
  }
}

export function CreateListingDialog({
  open,
  onClose,
  wallet,
  onSwitchChain,
  members,
  entries,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  wallet: WalletState;
  onSwitchChain: () => Promise<void>;
  members: CircleMember[];
  entries: CircleAssetCatalogEntry[];
  onCreated: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [offer, setOffer] = useState("");
  const [assetType, setAssetType] = useState("price-appraisal");
  const [assetClass, setAssetClass] = useState<(typeof ASSET_CLASSES)[number]>("D");
  const [want, setWant] = useState("nft-erc721");
  const [valueMusd, setValueMusd] = useState("25");
  const [terms, setTerms] = useState("Sandboxed run with HCS hashes");
  const [discountBps, setDiscountBps] = useState("0");
  const [ttlMinutes, setTtlMinutes] = useState("60");
  const [acceptPayment, setAcceptPayment] = useState<(typeof PAYMENTS)[number]>("both");
  const [discoverable, setDiscoverable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const onTypeChange = (next: string) => {
    setAssetType(next);
    const match = entries.find((e) => e.id === next.trim());
    if (match) setAssetClass(match.class);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) {
      setStatus({ ok: false, text: "Connect an injected wallet on Hedera testnet (chain 296) first." });
      return;
    }
    setBusy(true);
    try {
      const draft = buildListingDraft({
        chainId: wallet.chainId,
        seller: wallet.address,
        members,
        offer,
        assetType,
        assetClass,
        want,
        valueMusd,
        terms,
        ttlMinutes: Number(ttlMinutes),
        discountBps: Number(discountBps),
        acceptPayment,
        discoverable,
      });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ id?: string; sequenceNumber?: number }>("/api/circle/listings", { ...draft.listing, signature }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `Listing ${shortAddress(res.data.id ?? "")} posted to HCS (seq ${res.data.sequenceNumber ?? "?"}).` });
      await onCreated();
      onClose();
    } catch (err) {
      setStatus({ ok: false, text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const gateErr = walletCheckError(wallet, members);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="listing-dialog m-auto max-h-[90dvh] w-[min(600px,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-line bg-panel p-6 text-fg shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-muted">Signed circle listing (EIP-191 personal_sign)</div>
          <h2 className="mt-1 text-xl font-semibold">Add circle listing</h2>
        </div>
        <button type="button" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full bg-surface hover:brightness-110" aria-label="Close">
          <Icon name="x" className="size-4" />
        </button>
      </div>

      {gateErr && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bad-soft px-3 py-2 text-xs text-bad">
          <span>{gateErr}</span>
          {wallet && wallet.chainId !== HEDERA_CHAIN_ID && (
            <button type="button" onClick={() => void onSwitchChain()} className="rounded-full bg-fg px-2.5 py-1 text-[11px] font-medium text-bg">
              Switch to 296
            </button>
          )}
        </div>
      )}

      <form onSubmit={submit} className="mt-4 space-y-3 text-sm">
        <div>
          <label className="mb-1 block text-xs text-muted">Offer title</label>
          <input value={offer} onChange={(e) => setOffer(e.target.value)} required placeholder="e.g. Price appraisal sandbox run" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-muted">Asset type</label>
            <input list="x407-asset-types" value={assetType} onChange={(e) => onTypeChange(e.target.value)} required className={inputCls} />
            <datalist id="x407-asset-types">
              {entries.filter((x) => x.status !== "roadmap").map((x) => (
                <option key={x.id} value={x.id}>{`${x.name} (class ${x.class})`}</option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Class (A–E)</label>
            <select value={assetClass} onChange={(e) => setAssetClass(e.target.value as (typeof ASSET_CLASSES)[number])} className={inputCls}>
              {ASSET_CLASSES.map((cls) => (
                <option key={cls} value={cls}>Class {cls}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-muted">Wants (tag)</label>
            <input list="x407-asset-types" value={want} onChange={(e) => setWant(e.target.value)} required className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Value (mUSD)</label>
            <input value={valueMusd} onChange={(e) => setValueMusd(e.target.value)} required placeholder="25" className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs text-muted">Payment</label>
            <select value={acceptPayment} onChange={(e) => setAcceptPayment(e.target.value as (typeof PAYMENTS)[number])} className={inputCls}>
              {PAYMENTS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Discount (bps)</label>
            <input type="number" min={0} max={5000} value={discountBps} onChange={(e) => setDiscountBps(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Expires (min)</label>
            <input type="number" min={1} max={43200} value={ttlMinutes} onChange={(e) => setTtlMinutes(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs text-muted">Terms</label>
          <input value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={120} className={inputCls} />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Discoverable on /market and /api/circle/matches
        </label>

        {status && (
          <p role="status" className={`rounded-lg px-3 py-2 text-xs ${status.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
            {status.text}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" onClick={onClose} className={btnSecondary}>Cancel</button>
          <button type="submit" disabled={busy || Boolean(gateErr)} className={btnPrimary}>
            {busy ? "Signing…" : "Sign & post listing"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function CircleListingActions({
  listing,
  wallet,
  members,
  onSwitchChain,
  onRefresh,
}: {
  listing: CircleListing;
  wallet: WalletState;
  members: CircleMember[];
  onSwitchChain: () => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [showCounter, setShowCounter] = useState(false);
  const [finder, setFinder] = useState("");
  const [valueMusd, setValueMusd] = useState(formatUsdUnits(listing.value));
  const [amount, setAmount] = useState("1");
  const [schedule, setSchedule] = useState("within 1 hour");
  const [ttlMinutes, setTtlMinutes] = useState("60");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/circle/listings/${listing.id}/offers`)
      .then((r) => (r.ok ? r.json() : { offers: [] }))
      .then((d: { offers?: OfferItem[] }) => {
        if (active) setOffers(d.offers ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [listing.id]);

  const gateErr = walletCheckError(wallet, members);
  const isSeller = Boolean(wallet && isAddressEqual(wallet.address, listing.seller as Address));

  const accept = async () => {
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) return;
    setBusy(true);
    try {
      const draft = buildAcceptDraft({ chainId: wallet.chainId, buyer: wallet.address, listing, members, finder });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ deal?: string; sequenceNumber?: number; next?: string }>(`/api/circle/listings/${listing.id}/accept`, {
        buyer: draft.buyer,
        signature,
        ...(draft.finder && { finder: draft.finder }),
      }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `Accepted (seq ${res.data.sequenceNumber ?? "?"}). ${res.data.next ?? ""}` });
      await onRefresh();
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const sendCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) return;
    setBusy(true);
    try {
      const draft = buildCounterDraft({
        chainId: wallet.chainId,
        buyer: wallet.address,
        listing,
        members,
        valueMusd,
        amount,
        schedule,
        ttlMinutes: Number(ttlMinutes),
      });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ id?: string; sequenceNumber?: number }>(`/api/circle/listings/${listing.id}/offers`, {
        buyer: draft.buyer,
        value: draft.value,
        amount: draft.amount,
        schedule: draft.schedule,
        expiresAt: draft.expiresAt,
        signature,
      }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `Counter-offer ${shortAddress(res.data.id ?? "")} posted (seq ${res.data.sequenceNumber ?? "?"}).` });
      setShowCounter(false);
      const next = await fetch(`/api/circle/listings/${listing.id}/offers`).then((r) => r.json() as Promise<{ offers?: OfferItem[] }>).catch(() => ({ offers: [] }));
      setOffers(next.offers ?? []);
    } catch (err) {
      setStatus({ ok: false, text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const agree = async (offerId: string) => {
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) return;
    setBusy(true);
    try {
      const draft = buildAgreeDraft({ chainId: wallet.chainId, seller: wallet.address, listingSeller: listing.seller, offerId });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ deal?: string; sequenceNumber?: number }>(`/api/circle/listings/${listing.id}/agree`, {
        offer: draft.offer,
        signature,
      }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `Agreed to counter-offer (seq ${res.data.sequenceNumber ?? "?"}).` });
      await onRefresh();
    } catch (err) {
      setStatus({ ok: false, text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Wallet barter actions</div>

      {gateErr && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bad-soft px-3 py-2 text-xs text-bad">
          <span>{gateErr}</span>
          {wallet && wallet.chainId !== HEDERA_CHAIN_ID && (
            <button type="button" onClick={() => void onSwitchChain()} className="rounded-full bg-fg px-2.5 py-1 text-[11px] font-medium text-bg">
              Switch to 296
            </button>
          )}
        </div>
      )}

      {!isSeller && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {listing.discoverable && (
              <input
                value={finder}
                onChange={(e) => setFinder(e.target.value)}
                placeholder="Optional finder 0x..."
                aria-label="Finder address"
                className="h-9 min-w-[180px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent"
              />
            )}
            <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => void accept()} className={btnPrimary}>
              Accept ({formatUsdUnits(listing.value)} mUSD)
            </button>
            <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => setShowCounter((s) => !s)} className={btnSecondary}>
              {showCounter ? "Hide counter" : "Counter-offer"}
            </button>
          </div>
          {showCounter && (
            <form onSubmit={sendCounter} className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2 p-3">
              <input value={valueMusd} onChange={(e) => setValueMusd(e.target.value)} placeholder="Value mUSD" className={inputCls} aria-label="Counter value" />
              <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className={inputCls} aria-label="Counter amount" />
              <input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="Schedule" className={inputCls} aria-label="Counter schedule" />
              <input type="number" min={1} value={ttlMinutes} onChange={(e) => setTtlMinutes(e.target.value)} placeholder="TTL min" className={inputCls} aria-label="Counter TTL" />
              <button type="submit" disabled={busy || Boolean(gateErr)} className={`col-span-2 ${btnPrimary}`}>
                Sign & send counter-offer
              </button>
            </form>
          )}
        </div>
      )}

      {offers.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-muted">Counter-offers ({offers.length})</div>
          <ul className="divide-y divide-line rounded-xl border border-line text-xs">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  {shortAddress(o.buyer)} · {formatUsdUnits(o.value)} mUSD · ×{o.amount} · {o.schedule}
                </span>
                {isSeller && (
                  <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => void agree(o.id)} className="rounded-full bg-fg px-3 py-1 text-[11px] font-medium text-bg disabled:opacity-40">
                    Agree & sign
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {status && (
        <p role="status" className={`rounded-lg px-3 py-2 text-xs ${status.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
          {status.text}
        </p>
      )}
    </div>
  );
}

export function CircleDealActions({
  deal,
  wallet,
  circle,
  onSwitchChain,
  onRefresh,
  onPrepareBundle,
}: {
  deal: CircleDeal;
  wallet: WalletState;
  circle: CircleSnapshot;
  onSwitchChain: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onPrepareBundle: (dealIds: string[]) => void;
}) {
  const [evidence, setEvidence] = useState("x402 run delivered");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const gateErr = walletCheckError(wallet, circle.members);
  const isSeller = Boolean(wallet && isAddressEqual(wallet.address, deal.seller as Address));
  const isBuyer = Boolean(wallet && isAddressEqual(wallet.address, deal.buyer as Address));
  const isOffChain = deal.assetClass === "B" || deal.assetClass === "C" || deal.assetClass === "D";
  const readyForBundle = !deal.bundle && !deal.disputed && (!isOffChain || deal.handedOver || deal.waitingFor === null);

  const markDelivered = async () => {
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) return;
    setBusy(true);
    try {
      const draft = buildDeliveredDraft({ chainId: wallet.chainId, actor: wallet.address, deal, evidence });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ sequenceNumber?: number }>(`/api/circle/deals/${deal.id}/delivered`, {
        evidence: draft.evidence,
        signature,
      }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `Marked delivered on HCS (seq ${res.data.sequenceNumber ?? "?"}).` });
      await onRefresh();
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const sendVerdict = async (kind: "confirm" | "dispute") => {
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet) return;
    setBusy(true);
    try {
      const draft = buildVerdictDraft({ chainId: wallet.chainId, actor: wallet.address, deal, kind, reason });
      const signature = await personalSign(provider, wallet.address, draft.message);
      const res = await api<{ sequenceNumber?: number }>(`/api/circle/deals/${deal.id}/${kind}`, {
        signature,
        ...(draft.reason && { reason: draft.reason }),
      }, "");
      if (!res.ok) throw new Error(res.message);
      setStatus({ ok: true, text: `${kind === "confirm" ? "Confirmed" : "Disputed"} on HCS (seq ${res.data.sequenceNumber ?? "?"}).` });
      await onRefresh();
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">
          Deal lifecycle · {deal.bundle ? "Bundled" : deal.disputed ? "Disputed" : deal.handedOver ? "Confirmed" : deal.deliveredAt !== undefined ? "Delivered (awaiting confirm)" : "Accepted"}
        </span>
        {deal.bundle && <TxLink tx={deal.bundle.txHash} />}
      </div>

      <div className="text-xs text-muted">
        Seller {shortAddress(deal.seller)} → Buyer {shortAddress(deal.buyer)} · {formatUsdUnits(deal.price)} mUSD
        {deal.waitingFor ? ` · ${deal.waitingFor}` : ""}
      </div>

      {gateErr && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bad-soft px-3 py-2 text-xs text-bad">
          <span>{gateErr}</span>
          {wallet && wallet.chainId !== HEDERA_CHAIN_ID && (
            <button type="button" onClick={() => void onSwitchChain()} className="rounded-full bg-fg px-2.5 py-1 text-[11px] font-medium text-bg">
              Switch to 296
            </button>
          )}
        </div>
      )}

      {isOffChain && !deal.bundle && !deal.handedOver && !deal.disputed && (
        <div className="space-y-2">
          {deal.deliveredAt === undefined && isSeller && (
            <div className="flex flex-wrap gap-2">
              <input value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Delivery evidence / run ID" className="h-9 min-w-[200px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent" aria-label="Delivery evidence" />
              <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => void markDelivered()} className={btnPrimary}>
                Mark delivered
              </button>
            </div>
          )}
          {deal.deliveredAt !== undefined && isBuyer && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => void sendVerdict("confirm")} className={btnPrimary}>
                  Confirm delivery
                </button>
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional dispute reason" className="h-9 min-w-[160px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent" aria-label="Dispute reason" />
                <button type="button" disabled={busy || Boolean(gateErr)} onClick={() => void sendVerdict("dispute")} className={btnSecondary}>
                  Dispute
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {readyForBundle && (
        <button type="button" onClick={() => onPrepareBundle([deal.id])} className={btnPrimary}>
          Prepare & sign bundle
        </button>
      )}

      {status && (
        <p role="status" className={`rounded-lg px-3 py-2 text-xs ${status.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
          {status.text}
        </p>
      )}
    </div>
  );
}

export function BundleSignBar({
  deals,
  circle,
  wallet,
  token,
  onTokenChange,
  onSwitchChain,
  onClear,
  onSubmitted,
}: {
  deals: CircleDeal[];
  circle: CircleSnapshot;
  wallet: WalletState;
  token: string;
  onTokenChange: (t: string) => void;
  onSwitchChain: () => Promise<void>;
  onClear: () => void;
  onSubmitted: () => Promise<void>;
}) {
  const [prepared, setPrepared] = useState<PreparedBundle | null>(null);
  const [voucherSigs, setVoucherSigs] = useState<Record<number, string>>({});
  const [partySigs, setPartySigs] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string; txHash?: string } | null>(null);

  const prepare = async () => {
    setStatus(null);
    setBusy(true);
    try {
      const expectedLegs = expectedLegsForDeals(deals);
      const res = await api<PreparedBundle>("/api/circle/bundles/prepare", { deals: deals.map((d) => d.id) }, "");
      if (!res.ok) throw new Error(res.message);
      if (!wallet) throw new Error("Connect a wallet on Hedera testnet (chain 296) to verify and sign.");
      if (!circle.overview?.circle) throw new Error("Circle overview is unavailable.");
      const member = circle.members.find((m) => isAddressEqual(m.address as Address, wallet.address));
      validatePreparedBundle(res.data, {
        walletChainId: wallet.chainId,
        signerAddress: wallet.address,
        circleAddress: circle.overview.circle,
        bundlesAddress: circle.bundles,
        dealIds: deals.map((d) => d.id),
        expectedLegs,
        member,
      });
      setPrepared(res.data);
      setVoucherSigs({});
      setPartySigs({});
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const signMine = async () => {
    setStatus(null);
    const provider = injectedProvider();
    if (!provider || !wallet || !prepared || !circle.overview?.circle) {
      setStatus({ ok: false, text: "Prepare the bundle with a connected Hedera testnet wallet first." });
      return;
    }
    setBusy(true);
    try {
      const expectedLegs = expectedLegsForDeals(deals);
      const member = circle.members.find((m) => isAddressEqual(m.address as Address, wallet.address));
      const signed = await signBundleForWallet(provider, prepared, {
        walletChainId: wallet.chainId,
        signerAddress: wallet.address,
        circleAddress: circle.overview.circle,
        bundlesAddress: circle.bundles,
        dealIds: deals.map((d) => d.id),
        expectedLegs,
        member,
      });
      setVoucherSigs((prev) => ({ ...prev, ...signed.voucherSignatures }));
      setPartySigs((prev) => ({ ...prev, [signed.partySignature.index]: signed.partySignature.signature }));
      setStatus({ ok: true, text: `Signed EIP-712 Voucher + BundleTerms as ${shortAddress(wallet.address)}.` });
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const allSigned =
    prepared !== null &&
    prepared.legs.every((_, i) => /^0x[0-9a-fA-F]{130}$/.test((voucherSigs[i] ?? "").trim())) &&
    prepared.parties.every((_, i) => /^0x[0-9a-fA-F]{130}$/.test((partySigs[i] ?? "").trim()));

  const submitBundle = async () => {
    if (!prepared) return;
    setStatus(null);
    setBusy(true);
    try {
      const res = await api<{ txHash?: string; sequenceNumber?: number }>(
        "/api/circle/bundles",
        {
          deals: deals.map((d) => d.id),
          epoch: prepared.epoch,
          voucherSignatures: prepared.legs.map((_, i) => voucherSigs[i]!.trim()),
          partySignatures: prepared.parties.map((_, i) => partySigs[i]!.trim()),
        },
        token,
      );
      if (!res.ok) throw new Error(res.message);
      setStatus({
        ok: true,
        text: `Bundle committed on-chain (seq ${res.data.sequenceNumber ?? "?"}).`,
        txHash: res.data.txHash,
      });
      await onSubmitted();
    } catch (e) {
      setStatus({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const walletIssue = walletCheckError(wallet, circle.members);

  return (
    <div className="sticky bottom-4 mt-6 rounded-2xl border border-line bg-panel p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="swap" className="size-4" /> Circle bundle
          <span className="font-normal text-muted">{deals.length} deal(s) selected</span>
        </div>
        <button type="button" onClick={onClear} className="text-xs text-muted hover:text-fg">Clear</button>
      </div>

      {walletIssue && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">
          <span>{walletIssue}</span>
          {wallet && wallet.chainId !== HEDERA_CHAIN_ID && (
            <button type="button" onClick={() => void onSwitchChain()} className="rounded-full bg-fg px-2.5 py-1 text-[11px] font-medium text-bg">
              Switch to 296
            </button>
          )}
        </div>
      )}

      {!prepared ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted">
            Checks recipient, circle address, chain 296, amount, legs, and headroom before signing.
          </span>
          <button type="button" disabled={busy || Boolean(walletIssue)} onClick={() => void prepare()} className={btnPrimary}>
            {busy ? "Preparing…" : "Prepare bundle"}
          </button>
        </div>
      ) : (
        <div className="mt-3 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-2 text-xs">
            <div className="font-medium text-muted">Verified legs (epoch {prepared.epoch})</div>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {prepared.legs.map((l, i) => (
                <li key={i} className="space-y-1 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      <b>{shortAddress(l.debtor)}</b> → <b>{shortAddress(l.creditor)}</b> · {formatUsdUnits(l.amount)} mUSD
                    </span>
                    <span className="font-mono text-[11px] text-muted">nonce {l.nonce}</span>
                  </div>
                  <input
                    value={voucherSigs[i] ?? ""}
                    onChange={(e) => setVoucherSigs((s) => ({ ...s, [i]: e.target.value }))}
                    placeholder={`Debtor ${shortAddress(l.debtor)} voucher sig (0x...)`}
                    aria-label={`Voucher signature leg ${i + 1}`}
                    className="h-7 w-full rounded-md border border-line bg-surface-2 px-2 font-mono text-[11px] outline-none focus:border-accent"
                  />
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-medium text-muted">Party BundleTerms signatures</div>
            <div className="space-y-1.5">
              {prepared.parties.map((p, i) => (
                <input
                  key={p}
                  value={partySigs[i] ?? ""}
                  onChange={(e) => setPartySigs((s) => ({ ...s, [i]: e.target.value }))}
                  placeholder={`Party ${shortAddress(p)} terms sig (0x...)`}
                  aria-label={`Party signature ${shortAddress(p)}`}
                  className="h-8 w-full rounded-md border border-line bg-surface-2 px-2 font-mono text-[11px] outline-none focus:border-accent"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || Boolean(walletIssue)} onClick={() => void signMine()} className={btnSecondary}>
                Sign voucher & terms
              </button>
              <button type="button" disabled={busy || !allSigned} onClick={() => void submitBundle()} className={btnPrimary}>
                Submit bundle
              </button>
            </div>
            <TokenField token={token} onChange={onTokenChange} />
          </div>
        </div>
      )}

      {status && (
        <div role="status" className={`mt-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs ${status.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
          <span>{status.text}</span>
          {status.txHash && <TxLink tx={status.txHash} />}
        </div>
      )}
    </div>
  );
}

export async function connectOrSwitchWallet(
  setWallet: (w: WalletState) => void,
  setError: (msg: string) => void,
) {
  setError("");
  const provider = injectedProvider();
  if (!provider) {
    setError("No injected EIP-1193 wallet found (install MetaMask or Rabby).");
    return;
  }
  try {
    const acc = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    if (!acc?.[0]) throw new Error("Wallet returned no account.");
    let chainId = Number((await provider.request({ method: "eth_chainId" })) as string);
    if (chainId !== HEDERA_CHAIN_ID) {
      try {
        chainId = await switchToHederaTestnet(provider);
      } catch {
        // Keep current chainId so UI shows explicit "Wrong network" + "Switch to 296" prompt.
      }
    }
    setWallet({ address: getAddress(acc[0]), chainId });
  } catch (e) {
    setError(errMsg(e));
  }
}
