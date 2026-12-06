"use client";

import { useEffect, useState } from "react";
import { formatUsdUnits, resolveCircleAgent, shortAddress, type CircleDeal, type CircleListing, type CircleSnapshot } from "@/lib/data/types";
import type { Agent, Listing } from "@/lib/mock";
import { Icon } from "./icons";
import { Avatar, Hbar, TxLink } from "./ui";

const shortHash = (val: string) => (val.length > 14 ? `${val.slice(0, 8)}…${val.slice(-6)}` : val);

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM ? `${h}h ${remM}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH ? `${d}d ${remH}h` : `${d}d`;
}

export function formatRelativeTime(unixSeconds: number, nowSeconds: number | null): string {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return "—";
  if (nowSeconds === null) return new Date(unixSeconds * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const diff = Math.round(unixSeconds - nowSeconds);
  const abs = Math.abs(diff);
  if (abs < 60) return diff >= 0 ? "in <1m" : "<1m ago";
  if (abs < 3600) {
    const mins = Math.round(abs / 60);
    return diff >= 0 ? `in ${mins}m` : `${mins}m ago`;
  }
  if (abs < 86400) {
    const hrs = Math.round(abs / 3600);
    return diff >= 0 ? `in ${hrs}h` : `${hrs}h ago`;
  }
  const days = Math.round(abs / 86400);
  if (days <= 30) return diff >= 0 ? `in ${days}d` : `${days}d ago`;
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function CopyButton({ value, label = "Copy value" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : value}
      className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted transition hover:bg-surface hover:text-fg"
    >
      <Icon name={copied ? "check" : "copy"} className="size-3" />
    </button>
  );
}

function CopyValue({ value, display, mono = true }: { value: string; display?: string; mono?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center justify-end gap-1">
      <span title={value} className={`truncate ${mono ? "font-code" : ""}`}>
        {display ?? value}
      </span>
      <CopyButton value={value} />
    </span>
  );
}

function BoolChip({ value, trueLabel = "Yes", falseLabel = "No", badWhenTrue = false }: { value: boolean; trueLabel?: string; falseLabel?: string; badWhenTrue?: boolean }) {
  const tone = value ? (badWhenTrue ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok") : "bg-surface text-muted";
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${tone}`}>{value ? trueLabel : falseLabel}</span>;
}

function RelativeTime({ unix, nowSec }: { unix: number; nowSec: number | null }) {
  const iso = new Date(unix * 1000).toISOString();
  const display = formatRelativeTime(unix, nowSec);
  return (
    <time dateTime={iso} title={iso} className="cursor-help underline decoration-line decoration-dotted underline-offset-2 tabular-nums">
      {display}
    </time>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
      <span className="shrink-0 text-muted">{label}</span>
      <div className="min-w-0 text-right font-medium text-fg">{children}</div>
    </div>
  );
}

function PartyBadge({ address, agents, circle }: { address: string; agents: Agent[]; circle?: CircleSnapshot }) {
  const resolved = resolveCircleAgent(address, agents, circle?.members);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1 text-xs">
      {resolved && <Avatar agent={resolved} size={18} />}
      {resolved && <span className="max-w-20 truncate font-medium text-fg">{resolved.label}</span>}
      <span title={address} className="font-code text-[11px] text-muted">
        {shortAddress(address)}
      </span>
      <CopyButton value={address} label={`Copy ${address}`} />
    </span>
  );
}

function dealStatus(deal: CircleDeal, extra: ExtraRecordFields): { label: string; tone: string } {
  if (deal.disputed) {
    if (extra.refuted) return { label: "Dispute · refuted", tone: "bg-bad-soft text-bad" };
    if (extra.cheatingProved) return { label: "Dispute · cheating proved", tone: "bg-bad-soft text-bad" };
    return { label: "Disputed", tone: "bg-bad-soft text-bad" };
  }
  if (deal.bundle) return { label: "Bundled", tone: "bg-ok-soft text-ok" };
  if (deal.handedOver) return { label: "Delivered", tone: "bg-ok-soft text-ok" };
  return { label: "Open", tone: "bg-surface text-muted" };
}

type ExtraRecordFields = {
  bond?: string | number;
  epoch?: number;
  seq?: number;
  txHash?: string;
  keyCommitment?: string;
  ciphertextHash?: string;
  keyReleasedAt?: number;
  cheatingProved?: boolean;
  refuted?: boolean;
  fileRoot?: string;
  fileSize?: number;
  acceptedAt?: number;
  releasedAt?: number;
};

export function MarketRecordView({
  deal,
  listing,
  ensListing,
  side,
  agent,
  agents,
  circle,
  hcsTopic,
  rawRecord,
}: {
  deal?: CircleDeal;
  listing?: CircleListing;
  ensListing?: Listing;
  side: "offer" | "want" | "deal";
  agent: Agent;
  agents: Agent[];
  circle?: CircleSnapshot;
  hcsTopic: string;
  rawRecord: string;
}) {
  const [nowSec, setNowSec] = useState<number | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setNowSec(Math.floor(Date.now() / 1000)));
    return () => cancelAnimationFrame(id);
  }, [rawRecord]);

  const extra = (deal ?? {}) as ExtraRecordFields;
  const hcsTopicUrl = `https://hashscan.io/testnet/topic/${hcsTopic}`;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface-2">
      {deal ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/60 px-3.5 py-2.5">
            {(() => {
              const st = dealStatus(deal, extra);
              return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${st.tone}`}>{st.label}</span>;
            })()}
            <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px] text-muted">
              Class {deal.assetClass} · {deal.assetType}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-line/60 px-3.5 py-2.5">
            <PartyBadge address={deal.seller} agents={agents} circle={circle} />
            <Icon name="arrow" className="size-3.5 shrink-0 text-muted" />
            <PartyBadge address={deal.buyer} agents={agents} circle={circle} />
          </div>

          <div className="divide-y divide-line/60">
            {deal.finder && (
              <FieldRow label="Finder">
                <PartyBadge address={deal.finder} agents={agents} circle={circle} />
              </FieldRow>
            )}
            <FieldRow label="Amount">
              <span className="tabular-nums">
                {formatUsdUnits(deal.price)} mUSD{deal.amount ? ` · × ${deal.amount}` : ""}
              </span>
            </FieldRow>
            {extra.bond !== undefined && (
              <FieldRow label="Bond">
                <span className="tabular-nums">{typeof extra.bond === "string" || typeof extra.bond === "number" ? `${formatUsdUnits(extra.bond)} mUSD` : String(extra.bond)}</span>
              </FieldRow>
            )}
            {circle?.disputeWindow !== undefined && circle.disputeWindow > 0 && (
              <FieldRow label="Dispute window">
                <span className="tabular-nums">{formatDuration(circle.disputeWindow)}</span>
              </FieldRow>
            )}
            {extra.epoch !== undefined && (
              <FieldRow label="Epoch">
                <span className="tabular-nums">#{extra.epoch}</span>
              </FieldRow>
            )}
            {deal.waitingFor && (
              <FieldRow label="Waiting for">
                <span className="text-muted">{deal.waitingFor}</span>
              </FieldRow>
            )}
            {deal.schedule && (
              <FieldRow label="Schedule">
                <span>{deal.schedule}</span>
              </FieldRow>
            )}
            {deal.deliveredAt !== undefined && (
              <FieldRow label="Delivered">
                <RelativeTime unix={deal.deliveredAt} nowSec={nowSec} />
              </FieldRow>
            )}
            {extra.keyReleasedAt !== undefined && (
              <FieldRow label="Key released">
                <RelativeTime unix={extra.keyReleasedAt} nowSec={nowSec} />
              </FieldRow>
            )}
            {deal.disputeReason && (
              <FieldRow label="Dispute reason">
                <span className="text-bad">{deal.disputeReason}</span>
              </FieldRow>
            )}
            <FieldRow label="Status flags">
              <div className="flex flex-wrap justify-end gap-1.5">
                <BoolChip value={deal.handedOver} trueLabel="Handed over" falseLabel="Pending handover" />
                <BoolChip value={deal.disputed} trueLabel="Disputed" falseLabel="No dispute" badWhenTrue />
                {extra.cheatingProved !== undefined && <BoolChip value={extra.cheatingProved} trueLabel="Cheating proved" falseLabel="No cheating proof" badWhenTrue />}
                {extra.refuted !== undefined && <BoolChip value={extra.refuted} trueLabel="Refuted" falseLabel="Not refuted" />}
              </div>
            </FieldRow>
            <FieldRow label="Deal ID">
              <CopyValue value={deal.id} display={shortHash(deal.id)} />
            </FieldRow>
            {deal.bundle?.txHash && (
              <FieldRow label="Bundle tx">
                <span className="inline-flex items-center gap-1.5">
                  <TxLink tx={deal.bundle.txHash} />
                  <CopyButton value={deal.bundle.txHash} label="Copy bundle tx" />
                </span>
              </FieldRow>
            )}
            {deal.bundle?.termsHash && (
              <FieldRow label="Terms hash">
                <CopyValue value={deal.bundle.termsHash} display={shortHash(deal.bundle.termsHash)} />
              </FieldRow>
            )}
            {(extra.txHash || extra.seq !== undefined) && (
              <FieldRow label="HCS record">
                <span className="inline-flex items-center gap-2">
                  {extra.seq !== undefined && (
                    <a href={hcsTopicUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-code text-[11px] text-muted underline-offset-2 hover:text-fg hover:underline">
                      seq #{extra.seq}
                      <Icon name="external" className="size-3" />
                    </a>
                  )}
                  {extra.txHash && <TxLink tx={extra.txHash} />}
                </span>
              </FieldRow>
            )}
            {extra.keyCommitment && (
              <FieldRow label="Key commitment">
                <CopyValue value={extra.keyCommitment} display={shortHash(extra.keyCommitment)} />
              </FieldRow>
            )}
            {extra.ciphertextHash && (
              <FieldRow label="Ciphertext hash">
                <CopyValue value={extra.ciphertextHash} display={shortHash(extra.ciphertextHash)} />
              </FieldRow>
            )}
            {extra.fileRoot && (
              <FieldRow label="File root">
                <CopyValue value={extra.fileRoot} display={shortHash(extra.fileRoot)} />
              </FieldRow>
            )}
          </div>

          {deal.listing && (
            <div className="border-t border-line">
              <div className="bg-panel/40 px-3.5 py-1.5 text-[10px] font-medium tracking-wider text-muted uppercase">Listing terms</div>
              <div className="divide-y divide-line/60">
                <FieldRow label="Offer">
                  <span className="break-words">{deal.listing.offer}</span>
                </FieldRow>
                <FieldRow label="Wants">
                  <span className="font-code">{deal.listing.want}</span>
                </FieldRow>
                {deal.bundle || deal.handedOver ? (
                  <FieldRow label="Listing">
                    <span className="font-normal text-muted">closed, deal already {deal.bundle ? "bundled" : "delivered"}</span>
                  </FieldRow>
                ) : (
                  <FieldRow label={nowSec !== null && deal.listing.expiresAt < nowSec ? "Expired" : "Expires"}>
                    <RelativeTime unix={deal.listing.expiresAt} nowSec={nowSec} />
                  </FieldRow>
                )}
                {deal.listing.discountBps > 0 && (
                  <FieldRow label="Discount">
                    <span className="tabular-nums">{deal.listing.discountBps / 100}%</span>
                  </FieldRow>
                )}
                {deal.listing.cashbackBps !== undefined && deal.listing.cashbackBps > 0 && (
                  <FieldRow label="Cashback">
                    <span className="tabular-nums">{deal.listing.cashbackBps / 100}%</span>
                  </FieldRow>
                )}
                {deal.listing.searchShareBps !== undefined && deal.listing.searchShareBps > 0 && (
                  <FieldRow label="Finder share">
                    <span className="tabular-nums">{deal.listing.searchShareBps / 100}%</span>
                  </FieldRow>
                )}
                <FieldRow label="Accepts">
                  <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px]">{deal.listing.acceptPayment}</span>
                </FieldRow>
                {deal.listing.terms && (
                  <FieldRow label="Terms">
                    <span className="font-normal text-muted">{deal.listing.terms}</span>
                  </FieldRow>
                )}
              </div>
            </div>
          )}
        </>
      ) : listing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/60 px-3.5 py-2.5">
            <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px] text-fg">
              Class {listing.assetClass} · {listing.assetType}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px] text-muted">{listing.acceptPayment}</span>
              <BoolChip value={listing.discoverable} trueLabel="Discoverable" falseLabel="Hidden" />
            </div>
          </div>

          <div className="divide-y divide-line/60">
            <FieldRow label="Seller">
              <PartyBadge address={listing.seller} agents={agents} circle={circle} />
            </FieldRow>
            <FieldRow label="Offer">
              <span className="break-words">{listing.offer}</span>
            </FieldRow>
            <FieldRow label="Wants">
              <span className="font-code">{listing.want}</span>
            </FieldRow>
            <FieldRow label="Value">
              <span className="tabular-nums">{formatUsdUnits(listing.value)} mUSD</span>
            </FieldRow>
            <FieldRow label={nowSec !== null && listing.expiresAt < nowSec ? "Expired" : "Expires"}>
              <RelativeTime unix={listing.expiresAt} nowSec={nowSec} />
            </FieldRow>
            <FieldRow label="Discount">
              <span className="tabular-nums">{listing.discountBps / 100}%</span>
            </FieldRow>
            {listing.cashbackBps !== undefined && listing.cashbackBps > 0 && (
              <FieldRow label="Cashback">
                <span className="tabular-nums">{listing.cashbackBps / 100}%</span>
              </FieldRow>
            )}
            {listing.searchShareBps !== undefined && listing.searchShareBps > 0 && (
              <FieldRow label="Finder share">
                <span className="tabular-nums">{listing.searchShareBps / 100}%</span>
              </FieldRow>
            )}
            {listing.terms && (
              <FieldRow label="Terms">
                <span className="font-normal text-muted">{listing.terms}</span>
              </FieldRow>
            )}
            <FieldRow label="Listing ID">
              <CopyValue value={listing.id} display={shortHash(listing.id)} />
            </FieldRow>
            <FieldRow label="Signature">
              <CopyValue value={listing.signature} display={shortHash(listing.signature)} />
            </FieldRow>
          </div>
        </>
      ) : ensListing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/60 px-3.5 py-2.5">
            <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px] font-medium text-fg">x407.{side}</span>
            <span className="rounded-md bg-surface px-2 py-0.5 font-code text-[11px] text-muted">{ensListing.kind}</span>
          </div>

          <div className="divide-y divide-line/60">
            <FieldRow label="Title">
              <span>{ensListing.title}</span>
            </FieldRow>
            {ensListing.priceHbar !== undefined && (
              <FieldRow label="Price">
                <Hbar n={ensListing.priceHbar} />
              </FieldRow>
            )}
            {ensListing.amount !== undefined && (
              <FieldRow label="Amount">
                <span className="tabular-nums">× {ensListing.amount}</span>
              </FieldRow>
            )}
            {ensListing.token && (
              <FieldRow label="Token">
                <CopyValue value={ensListing.token} display={ensListing.token} />
              </FieldRow>
            )}
            {ensListing.endpoint && (
              <FieldRow label="Endpoint">
                <CopyValue value={ensListing.endpoint} display={ensListing.endpoint} />
              </FieldRow>
            )}
            <FieldRow label="ENS name">
              <CopyValue value={agent.name} display={agent.name} />
            </FieldRow>
            {agent.hederaAccount && (
              <FieldRow label="Hedera account">
                <CopyValue value={agent.hederaAccount} display={agent.hederaAccount} />
              </FieldRow>
            )}
          </div>
        </>
      ) : null}

      <details className="border-t border-line">
        <summary className="cursor-pointer px-3.5 py-2 text-[11px] font-medium text-muted select-none hover:text-fg">View raw record</summary>
        <pre className="max-h-56 overflow-auto border-t border-line bg-surface-2 p-3 font-code text-[11px] leading-relaxed break-all whitespace-pre-wrap text-fg">{rawRecord}</pre>
      </details>
    </div>
  );
}
