"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getAddress, isAddress, isAddressEqual, type Address } from "viem";
import { barter } from "@/lib/credit";
import { HEDERA_CHAIN_ID, switchToHederaTestnet } from "@/lib/circle/wallet";
import { formatUsdUnits, resolveCircleAgent, shortAddress, type CircleDeal, type CircleListing, type CircleSnapshot, type Snapshot } from "@/lib/data/types";
import { BARTER_FEE, type Agent, type Listing } from "@/lib/mock";
import { api, TokenField, useData, useOperatorToken } from "./data";
import { HederaLogo } from "./brand";
import { Icon } from "./icons";
import { BundleSignBar, CircleDealActions, CircleListingActions, connectOrSwitchWallet, CreateListingDialog, injectedProvider, type WalletState } from "./market-wallet";
import { MarketRecordView } from "./market-record";
import { MarketCardsSkeleton } from "./skeleton";
import { Avatar, hbar, StatusPill, TxLink, Hbar } from "./ui";

type Item = { id: string; side: "offer" | "want" | "deal"; agent: Agent; listing: Listing; circle?: CircleListing; deal?: CircleDeal };

const fallbackAgent = (address: string, snapshot: Snapshot, circleOverride?: CircleSnapshot): Agent => {
  const c = circleOverride ?? snapshot.circle;
  const m = c?.members.find((x) => x.address.toLowerCase() === address.toLowerCase());
  const limit = m ? Number(formatUsdUnits(m.creditLimit)) : 0;
  return {
    label: shortAddress(address),
    name: shortAddress(address),
    team: "Circle member",
    hederaAccount: m?.hederaAccount ?? address,
    limit,
    used: m ? Number(formatUsdUnits(m.exposure)) : 0,
    score: 0,
    status: m?.status === "Suspended" ? "defaulted" : "active",
    endpoint: "",
    context: "On-chain circle member",
    hue: ["#d4d4d4", "#525252"],
  };
};

const itemsOf = (snapshot: Snapshot, circleOverride?: CircleSnapshot): Item[] => {
  const ensItems: Item[] = snapshot.agents.flatMap((a) => [
    ...(a.offer ? [{ id: `${a.label}:offer`, side: "offer" as const, agent: a, listing: a.offer }] : []),
    ...(a.want ? [{ id: `${a.label}:want`, side: "want" as const, agent: a, listing: a.want }] : []),
  ]);
  const c = circleOverride ?? snapshot.circle;
  if (snapshot.mode !== "live" || !c) return ensItems;
  const circleItems: Item[] = c.listings.map((cl) => ({
    id: `circle:${cl.id}`,
    side: "offer",
    agent: resolveCircleAgent(cl.seller, snapshot.agents, c.members) ?? fallbackAgent(cl.seller, snapshot, c),
    listing: {
      kind: cl.assetClass === "A" ? "hts-ft" : "service",
      title: cl.offer,
      token: cl.assetType,
      priceHbar: Number(formatUsdUnits(cl.value)),
    },
    circle: cl,
  }));
  const dealItems: Item[] = (c.deals ?? []).map((cd) => ({
    id: `deal:${cd.id}`,
    side: "deal",
    agent: resolveCircleAgent(cd.seller, snapshot.agents, c.members) ?? fallbackAgent(cd.seller, snapshot, c),
    listing: {
      kind: cd.assetClass === "A" ? "hts-ft" : "service",
      title: cd.listing?.offer ?? `${cd.assetType} deal`,
      token: cd.assetType,
      priceHbar: Number(formatUsdUnits(cd.price)),
    },
    deal: cd,
  }));
  return [...circleItems, ...dealItems, ...ensItems];
};

const tabs = [
  { id: "all", label: "All" },
  { id: "offer", label: "Offers" },
  { id: "want", label: "Wants" },
] as const;

const liveTabs = [
  ...tabs,
  { id: "deal", label: "Deals" },
] as const;

const assetTypeNote = (c: CircleSnapshot) => {
  const s = c.assetTypes.summary;
  const demo = s.byStatus.demonstrated ?? 0;
  return `${s.total} asset types catalogued, ${demo} demonstrated on testnet`;
};

const kindLabel = { service: "API", "hts-ft": "HTS", "hts-nft": "NFT" } as const;

const price = (it: Item) => {
  if (it.deal) return `${formatUsdUnits(it.deal.price)} mUSD`;
  if (it.circle) return `${formatUsdUnits(it.circle.value)} mUSD${it.circle.discountBps ? ` · -${it.circle.discountBps / 100}%` : ""}`;
  const l = it.listing;
  return l.priceHbar === undefined ? (l.amount ? `× ${l.amount}` : "—") : l.kind === "service" ? `${hbar(l.priceHbar)} / call` : `${hbar(l.priceHbar)} each${l.amount ? ` · × ${l.amount}` : ""}`;
};

const preview = (it: Item) => ({ background: `radial-gradient(120% 120% at 50% 30%, color-mix(in srgb, ${it.agent.hue[1]} ${it.listing.kind === "hts-nft" ? 70 : 28}%, transparent), transparent 75%)` });

const counterparts = (items: Item[], it: Item, snapshot: Snapshot, circleOverride?: CircleSnapshot) => {
  const c = circleOverride ?? snapshot.circle;
  if (it.circle) {
    const rings = c?.matches.filter((m) => m.listings.includes(it.circle!.id)) ?? [];
    const ids = new Set(rings.flatMap((m) => m.listings).filter((id) => id !== it.circle!.id));
    return items.filter((o) => o.circle && ids.has(o.circle.id));
  }
  if (it.deal) return [];
  return items.filter((o) => {
    if (o.circle || o.deal || o.side === it.side || o.agent.label === it.agent.label || o.listing.kind !== it.listing.kind) return false;
    const [offer, want] = it.side === "offer" ? [it.listing, o.listing] : [o.listing, it.listing];
    return offer.kind === "service" ? offer.title === want.title : offer.token === want.token && (offer.amount ?? 0) >= (want.amount ?? 0);
  });
};

const barterable = (it: Item) => !it.circle && !it.deal && it.side === "offer" && it.listing.kind !== "service" && it.agent.status === "active" && !it.agent.isTest;

const bundleable = (it: Item) => {
  const d = it.deal;
  if (!d || d.bundle || d.disputed || !d.listing) return false;
  const offChain = d.assetClass === "B" || d.assetClass === "C" || d.assetClass === "D";
  return !offChain || d.handedOver || d.waitingFor === null;
};

const selectable = (it: Item) => (it.deal ? bundleable(it) : barterable(it));

type Stage = "draft" | "scheduled" | "signedA" | "executed";

export function MarketGrid() {
  const snapshot = useData();
  const router = useRouter();
  const { mode } = snapshot;
  const live = mode === "live";
  const [liveCircle, setLiveCircle] = useState<CircleSnapshot | undefined>(snapshot.circle);
  const circle = live ? (liveCircle ?? snapshot.circle) : snapshot.circle;
  const items = itemsOf(snapshot, circle);
  const [token, setToken] = useOperatorToken();
  const [result, setResult] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [tab, setTab] = useState<(typeof liveTabs)[number]["id"]>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [pickedDeals, setPickedDeals] = useState<string[]>([]);
  const [starred, setStarred] = useState<string[]>([]);
  const [stage, setStage] = useState<Stage>("draft");
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [wallet, setWallet] = useState<WalletState>(null);
  const [walletErr, setWalletErr] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!live) return;
    const provider = injectedProvider();
    if (!provider) return;
    let active = true;
    Promise.all([
      provider.request({ method: "eth_accounts" }) as Promise<string[]>,
      provider.request({ method: "eth_chainId" }) as Promise<string>,
    ])
      .then(([accounts, chainHex]) => {
        if (!active || !accounts?.[0] || !isAddress(accounts[0])) return;
        setWallet({ address: getAddress(accounts[0]), chainId: Number(chainHex) });
      })
      .catch(() => {});

    const onAccounts = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      if (!list[0] || !isAddress(list[0])) setWallet(null);
      else setWallet((prev) => ({ address: getAddress(list[0]!), chainId: prev?.chainId ?? HEDERA_CHAIN_ID }));
    };
    const onChain = (chainHex: unknown) => {
      const cid = Number(chainHex);
      setWallet((prev) => (prev ? { ...prev, chainId: cid } : prev));
    };
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    return () => {
      active = false;
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, [live]);

  const refreshCircle = async () => {
    setRefreshing(true);
    try {
      const [ovRes, memRes, listRes, matchRes, dealRes] = await Promise.all([
        fetch("/api/circle").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/circle/members").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/circle/listings").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/circle/matches").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/circle/deals").then((r) => (r.ok ? r.json() : null)),
      ]);
      setLiveCircle((prev) => {
        if (!prev) return prev;
        const next: CircleSnapshot = {
          ...prev,
          ...(ovRes && { overview: ovRes }),
          ...(memRes?.members && { members: memRes.members }),
          ...(listRes?.listings && { listings: listRes.listings }),
          ...(matchRes?.matches && { matches: matchRes.matches }),
          ...(dealRes?.deals && { deals: dealRes.deals, disputeWindow: dealRes.disputeWindow }),
        };
        setOpen((cur) => (cur ? itemsOf(snapshot, next).find((x) => x.id === cur.id) ?? cur : null));
        return next;
      });
    } catch {
      // Keep existing state on transient refresh errors.
    } finally {
      setRefreshing(false);
    }
    router.refresh();
  };

  const handleSwitchChain = async () => {
    const provider = injectedProvider();
    if (!provider) return;
    setWalletErr("");
    try {
      const chainId = await switchToHederaTestnet(provider);
      setWallet((prev) => (prev ? { ...prev, chainId } : prev));
    } catch (e) {
      setWalletErr(e instanceof Error ? e.message : String(e));
    }
  };

  const shown = items.filter((it) => (tab === "all" || it.side === tab) && `${it.listing.title} ${it.agent.name} ${it.listing.kind}`.toLowerCase().includes(q.trim().toLowerCase()));

  const toggle = (it: Item) => {
    if (it.deal) {
      const dealId = it.deal.id;
      setPickedDeals((p) => (p.includes(dealId) ? p.filter((x) => x !== dealId) : [...p.slice(-5), dealId]));
      return;
    }
    setStage("draft");
    setResult("");
    setPicked((p) => (p.includes(it.id) ? p.filter((x) => x !== it.id) : [...p.slice(-1), it.id]));
  };

  const pair = picked.map((id) => items.find((i) => i.id === id)).filter((x): x is Item => Boolean(x));
  const plan = pair.length === 2 ? barter(pair[0].agent, pair[1].agent, BARTER_FEE) : null;
  const selectedDeals = pickedDeals.map((id) => circle?.deals?.find((d) => d.id === id)).filter((d): d is CircleDeal => Boolean(d));
  const walletMember = wallet && circle ? circle.members.find((m) => isAddressEqual(m.address as Address, wallet.address)) : undefined;
  const visibleTabs = live && circle ? liveTabs : tabs;

  return (
    <div className="px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line bg-panel p-0.5 text-sm">
            {(["list", "grid"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`rounded-full px-3.5 py-1.5 font-medium transition ${view === v ? "bg-surface" : "text-muted hover:text-fg"}`}>
                {v === "list" ? "List view" : "Grid view"}
              </button>
            ))}
          </div>
          <div className="flex gap-1 text-sm">
            {visibleTabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1.5 transition ${tab === t.id ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label className="flex h-9 w-full items-center gap-2 rounded-full sm:w-56 border border-line bg-panel px-3.5">
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search listings" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" aria-label="Search listings" />
            <kbd className="rounded-md border border-line px-1.5 text-[10px] text-muted">⌘K</kbd>
          </label>
          {live && (
            <button
              type="button"
              onClick={() => (wallet && wallet.chainId !== HEDERA_CHAIN_ID ? void handleSwitchChain() : void connectOrSwitchWallet(setWallet, setWalletErr))}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 text-sm font-medium text-fg hover:bg-surface"
            >
              {wallet
                ? wallet.chainId !== HEDERA_CHAIN_ID
                  ? `${shortAddress(wallet.address)} · switch to 296`
                  : `${shortAddress(wallet.address)} · ${walletMember ? `${formatUsdUnits(walletMember.headroom)} mUSD` : "not member"}`
                : "Connect wallet"}
            </button>
          )}
          {live && circle ? (
            <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:brightness-110">
              <Icon name="plus" className="size-4" /> Add listing
            </button>
          ) : (
            <Link href="/join" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:brightness-110">
              <Icon name="plus" className="size-4" /> Add listing
            </Link>
          )}
        </div>
      </div>

      {walletErr && (
        <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">
          {walletErr}
        </p>
      )}

      <p className="mt-3 text-xs text-muted">
        {live && circle ? `Read live from x407.offer/want ENS records and /api/circle/listings (${assetTypeNote(circle)}). Tick two HTS offers from different teams to log a barter proposal.` : "Read live from x407.offer and x407.want ENS records. Tick two HTS offers from different teams to log a barter proposal."}
      </p>

      {refreshing && shown.length === 0 ? (
        <MarketCardsSkeleton />
      ) : view === "grid" ? (
        <div aria-busy={refreshing} className={`mt-4 grid grid-cols-2 gap-4 transition-opacity md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 ${refreshing ? "opacity-60" : ""}`}>
          {shown.map((it) => (
            <Card
              key={it.id}
              it={it}
              picked={it.deal ? pickedDeals.includes(it.deal.id) : picked.includes(it.id)}
              starred={starred.includes(it.id)}
              onPick={() => toggle(it)}
              onStar={() => setStarred((s) => (s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id]))}
              onOpen={() => setOpen(it)}
            />
          ))}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase">
              <tr>
                <th className="w-10 px-4 py-3" />
                <th className="px-4 py-3 font-medium">Listing</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((it) => (
                <tr key={it.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={it.deal ? pickedDeals.includes(it.deal.id) : picked.includes(it.id)}
                      disabled={!selectable(it)}
                      onChange={() => toggle(it)}
                      className="size-4 accent-[var(--accent)] disabled:opacity-30"
                      aria-label={`Select ${it.listing.title}`}
                    />
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <button onClick={() => setOpen(it)} className="hover:underline">
                      {it.listing.title}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {it.deal
                      ? `deal · class ${it.deal.assetClass} · ${it.deal.assetType}`
                      : it.circle
                        ? `class ${it.circle.assetClass} · ${it.circle.assetType}`
                        : `${it.side} · ${it.listing.kind}`}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{price(it)}</td>
                  <td className="px-4 py-3">
                    <Link href={`/agent/${it.agent.label}`} className="flex items-center gap-2 hover:underline">
                      <Avatar agent={it.agent} size={22} /> {it.agent.name}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length === 0 && <p className="py-16 text-center text-sm text-muted">No listings match.</p>}

      <ListingDialog
        it={open}
        circleOverride={circle}
        wallet={wallet}
        onSwitchChain={handleSwitchChain}
        onRefresh={refreshCircle}
        onPrepareBundle={(ids) => {
          setPickedDeals(ids);
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
        onOpen={setOpen}
        picked={open ? (open.deal ? pickedDeals.includes(open.deal.id) : picked.includes(open.id)) : false}
        onPick={() => open && toggle(open)}
      />

      {live && circle && (
        <CreateListingDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          wallet={wallet}
          onSwitchChain={handleSwitchChain}
          members={circle.members}
          entries={circle.assetTypes.entries}
          onCreated={refreshCircle}
        />
      )}

      <div className="mt-6 flex items-center justify-between">
        <span className="text-xs text-muted">
          {shown.length} of {items.length} listings
        </span>
        <button disabled className="rounded-full border border-line px-4 py-1.5 text-sm font-medium text-muted">
          All listings loaded
        </button>
      </div>

      {live && circle && selectedDeals.length > 0 && (
        <BundleSignBar
          key={selectedDeals.map((d) => d.id).join(",")}
          deals={selectedDeals}
          circle={circle}
          wallet={wallet}
          token={token}
          onTokenChange={setToken}
          onSwitchChain={handleSwitchChain}
          onClear={() => setPickedDeals([])}
          onSubmitted={refreshCircle}
        />
      )}

      {pair.length > 0 && (
        <div className="sticky bottom-4 mt-6 rounded-2xl border border-line bg-panel p-4 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Icon name="swap" className="size-4" /> Barter proposal
              <span className="font-normal text-muted">{pair.length}/2 selected</span>
            </div>
            <button
              onClick={() => {
                setPicked([]);
                setStage("draft");
              }}
              className="text-xs text-muted hover:text-fg"
            >
              Clear
            </button>
          </div>

          {!plan && <p className="mt-2 text-sm text-muted">Pick one more HTS offer from another team.</p>}
          {plan && !plan.ok && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">Rejected: {plan.reason}.</p>}
          {plan && plan.ok && (
            <div className="mt-3 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {plan.legs.map((l, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span>
                      <b className="font-medium">{l.from}</b> → <b className="font-medium">{l.to}</b> · {l.what}
                    </span>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${l.revenue ? "bg-ok-soft text-ok" : "bg-surface text-muted"}`}>{l.revenue ? "revenue" : "asset"}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-3 text-sm">
                <dl className="space-y-1">
                  <div className="flex justify-between">
                    <dt className="text-muted">Valuation</dt>
                    <dd className="tabular-nums">
                      <Hbar n={plan.valueA} /> ↔ <Hbar n={plan.valueB} />
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Gap</dt>
                    <dd className="tabular-nums">{plan.gap ? `${hbar(plan.gap)} lent to ${plan.gapPayer}` : "none"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">x407 fees</dt>
                    <dd className="text-ok tabular-nums">+<Hbar n={plan.fees} /></dd>
                  </div>
                </dl>
                {live ? (
                  <div className="space-y-2">
                    <TokenField token={token} onChange={setToken} />
                    <button
                      onClick={async () => {
                        const res = await api<{ id?: string }>("/api/barter/propose", { from: pair[0].agent.label, to: pair[1].agent.label }, token).catch(() => null);
                        setResult(res?.ok ? `Proposal ${res.data.id} logged to HCS. Scheduled-transaction signing is not available yet.` : (res?.message ?? "Network error"));
                      }}
                      className="h-9 w-full rounded-lg bg-fg text-sm font-medium text-bg hover:brightness-110"
                    >
                      Propose barter
                    </button>
                    {result && <p role="status" className="text-xs text-muted">{result}</p>}
                  </div>
                ) : (
                  <Signing stage={stage} setStage={setStage} a={pair[0].agent.label} b={pair[1].agent.label} />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Signing({ stage, setStage, a, b }: { stage: Stage; setStage: (s: Stage) => void; a: string; b: string }) {
  if (stage === "draft")
    return (
      <button onClick={() => setStage("scheduled")} className="h-9 w-full rounded-lg bg-fg text-sm font-medium text-bg hover:brightness-110">
        Simulate barter signing
      </button>
    );
  if (stage === "executed")
    return (
      <div className="rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
        Simulated: every leg shown as settled. No transaction was sent. <TxLink tx="stub-simulated" />
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="text-xs text-muted">Simulated in mock mode · no transaction is created · both parties sign below</div>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={stage !== "scheduled"} onClick={() => setStage("signedA")} className="h-9 rounded-lg border border-line text-sm font-medium hover:bg-surface disabled:border-ok disabled:text-ok">
          {stage === "scheduled" ? `Sign as ${a}` : `${a} signed`}
        </button>
        <button disabled={stage !== "signedA"} onClick={() => setStage("executed")} className="h-9 rounded-lg border border-line text-sm font-medium hover:bg-surface disabled:opacity-40">
          Sign as {b}
        </button>
      </div>
    </div>
  );
}

function Card({ it, picked, starred, onPick, onStar, onOpen }: { it: Item; picked: boolean; starred: boolean; onPick: () => void; onStar: () => void; onOpen: () => void }) {
  const can = selectable(it);
  const l = it.listing;
  return (
    <article className={`flex flex-col rounded-2xl border bg-panel p-3 transition ${picked ? "border-accent ring-2 ring-accent/25" : "border-line hover:shadow-md"}`}>
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={picked} disabled={!can} onChange={onPick} className="size-4 accent-[var(--accent)] disabled:opacity-30" aria-label={`Select ${l.title} for barter`} title={can ? (it.deal ? "Select deal for bundle" : "Select for barter") : it.deal ? (it.deal.waitingFor ?? "Deal cannot be bundled yet") : "Only active HTS offers can be bartered"} />
        <button onClick={onStar} aria-pressed={starred} aria-label="Star listing" className={starred ? "text-warn" : "text-muted hover:text-fg"}>
          <Icon name="star" className="size-4" />
        </button>
        <Link href={`/agent/${it.agent.label}`} className="ml-auto text-muted hover:text-fg" aria-label={`Open ${it.agent.name}`}>
          <Icon name="more" className="size-5" />
        </Link>
      </div>

      <button onClick={onOpen} className="group mt-3 block w-full text-left" aria-label={`Open details for ${l.title}`}>
      <div
        className={`relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl max-sm:pt-7 transition group-hover:brightness-110 ${it.side === "want" ? "border-2 border-dashed border-line" : ""}`}
        style={it.side === "want" ? undefined : preview(it)}
      >
        <span className="absolute top-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur">
          {it.deal ? `DEAL · CLASS ${it.deal.assetClass}` : it.circle ? `CLASS ${it.circle.assetClass}` : it.side === "want" ? "WANT" : kindLabel[l.kind]}
          {l.token && ` · ${l.token}`}
        </span>
        <span className="transition-transform duration-300 group-hover:scale-110">
          <Avatar agent={it.agent} size={84} />
        </span>
        <span className="absolute right-2 bottom-2 rounded-full bg-black/40 px-2 py-0.5 text-[10px] text-white opacity-0 backdrop-blur transition group-hover:opacity-100">View details</span>
      </div>

      <div className="mt-3 text-center">
        <div className="truncate text-sm font-medium">{l.title}</div>
        <div className="mt-0.5 text-xs text-muted tabular-nums">{!it.circle && !it.deal && l.priceHbar !== undefined ? (
            <span className="inline-flex items-center gap-1">
              <HederaLogo className="size-3" /> {price(it)}
            </span>
          ) : (
            price(it)
          )}</div>
        <div className="mt-1.5 truncate text-[11px] text-muted">{it.agent.name}</div>
      </div>
      </button>
    </article>
  );
}

function ListingDialog({
  it,
  circleOverride,
  wallet,
  onSwitchChain,
  onRefresh,
  onPrepareBundle,
  onClose,
  onOpen,
  picked,
  onPick,
}: {
  it: Item | null;
  circleOverride?: CircleSnapshot;
  wallet: WalletState;
  onSwitchChain: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onPrepareBundle: (dealIds: string[]) => void;
  onClose: () => void;
  onOpen: (it: Item) => void;
  picked: boolean;
  onPick: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (it && !d.open) d.showModal();
    if (!it && d.open) d.close();
  }, [it]);

  const l = it?.listing;
  const a = it?.agent;
  const c = it?.circle;
  const d = it?.deal;
  const snapshot = useData();
  const activeCircle = circleOverride ?? snapshot.circle;
  const record = d ? JSON.stringify(d, null, 2) : c ? JSON.stringify(c, null, 2) : it ? `x407.${it.side} = ${JSON.stringify(it.listing)}` : "";
  const others = it ? counterparts(itemsOf(snapshot, activeCircle), it, snapshot, activeCircle) : [];
  const classDesc = (c ?? d) ? activeCircle?.assetTypes.classes[(c ?? d)!.assetClass] : undefined;
  const member = (c ?? d) ? activeCircle?.members.find((m) => m.address.toLowerCase() === (c ?? d)!.seller.toLowerCase()) : undefined;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(record);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="listing-dialog m-auto max-h-[90dvh] w-[min(720px,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-line bg-panel p-0 text-fg shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {it && l && a && (
        <div className="grid max-h-[90dvh] overflow-y-auto md:grid-cols-[260px_minmax(0,1fr)]">
          <div className={`relative grid min-h-64 place-items-center ${it.side === "want" ? "border-b border-dashed border-line md:border-r md:border-b-0" : ""}`} style={it.side === "want" ? undefined : preview(it)}>
            <span className="absolute top-4 left-4 rounded-md bg-black/40 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
              {d ? `DEAL · CLASS ${d.assetClass}` : c ? `CLASS ${c.assetClass}` : it.side === "want" ? "WANT" : kindLabel[l.kind]}
              {l.token && ` · ${l.token}`}
            </span>
            <Avatar agent={a} size={140} />
          </div>

          <div className="flex min-w-0 flex-col p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-muted">{d ? "Deal seller" : it.side === "offer" ? "Offered by" : "Wanted by"} {a.name}</div>
                <h2 className="mt-1 text-xl font-semibold">{l.title}</h2>
              </div>
              <button onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full bg-surface hover:brightness-110" aria-label="Close">
                <Icon name="x" className="size-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {(
                [
                  ["Price", d ? `${formatUsdUnits(d.price)} mUSD` : c ? `${formatUsdUnits(c.value)} mUSD` : l.priceHbar !== undefined ? <Hbar n={l.priceHbar} /> : "—"],
                  [d ? "Buyer" : c ? "Wants" : "Quantity", d ? shortAddress(d.buyer) : c ? c.want : l.amount !== undefined ? `× ${l.amount}` : l.kind === "service" ? "per call" : "—"],
                  ["Settles via", (c ?? d) ? classDesc ?? c?.acceptPayment ?? "Circle bundle" : l.kind === "service" ? "x402" : "Proposal only"],
                ] as [string, React.ReactNode][]
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-surface-2 p-3">
                  <div className="text-[11px] text-muted">{k}</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums">{v}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-line p-3">
              <Avatar agent={a} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.name}</div>
                {/* STATUS market-circle-limit-unit: DIPERBAIKI 2026-12-06 | unit LOLOS (views.test.ts) | E2E BELUM */}
                <div className="text-xs text-muted">
                  limit {(c ?? d) && member ? `${formatUsdUnits(member.creditLimit)} mUSD` : <Hbar n={a.limit} />} · {c ? `payment ${c.acceptPayment}` : d ? `class ${d.assetClass}` : `score ${a.score}`} · {a.hederaAccount}
                </div>
              </div>
              {member ? (
                <StatusPill
                  status={member.status === "Active" ? "active" : "defaulted"}
                  source="circle"
                  label={member.status.toLowerCase()}
                  hint={`On-chain circle membership: ${member.status}. The credit layer (ENS credit.status) is a separate status${a.team === "Circle member" ? "" : `: ${a.status}`}.`}
                  test={a.isTest}
                />
              ) : (
                <StatusPill status={a.status} source="credit" test={a.isTest} />
              )}
            </div>

            {l.endpoint && (
              <div className="mt-3 truncate text-xs text-muted">
                Endpoint <span className="text-fg">{l.endpoint}</span>
              </div>
            )}

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium tracking-wide text-muted uppercase">
                {d ? "Circle deal (HCS)" : c ? "Circle listing (HCS)" : "ENS record"}
                <button onClick={copy} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 normal-case hover:bg-surface">
                  <Icon name={copied ? "check" : "copy"} className="size-3" /> {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <MarketRecordView
                deal={d}
                listing={c}
                ensListing={d || c ? undefined : l}
                side={it.side}
                agent={a}
                agents={snapshot.agents}
                circle={activeCircle}
                hcsTopic={snapshot.hcsTopic}
                rawRecord={record}
              />
            </div>

            {c && activeCircle && (
              <CircleListingActions
                listing={c}
                wallet={wallet}
                members={activeCircle.members}
                onSwitchChain={onSwitchChain}
                onRefresh={onRefresh}
              />
            )}

            {d && activeCircle && (
              <CircleDealActions
                deal={d}
                wallet={wallet}
                circle={activeCircle}
                onSwitchChain={onSwitchChain}
                onRefresh={onRefresh}
                onPrepareBundle={onPrepareBundle}
              />
            )}

            {others.length > 0 && (
              <div className="mt-4">
                <div className="mb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">{it.side === "offer" ? "Agents who want this" : "Agents offering this"}</div>
                <div className="flex flex-wrap gap-2">
                  {others.map((o) => (
                    <button key={o.id} onClick={() => onOpen(o)} className="inline-flex items-center gap-2 rounded-full border border-line py-1 pr-3 pl-1 text-xs hover:bg-surface">
                      <Avatar agent={o.agent} size={22} /> {o.agent.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
              {it.side === "offer" && l.kind === "service" && (
                <Link href={`/agent/${a.label}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:brightness-110">
                  <Icon name="bolt" className="size-4" /> Buy via x402
                </Link>
              )}
              {barterable(it) && (
                <button onClick={onPick} className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium ${picked ? "bg-accent text-white" : "bg-fg text-bg hover:brightness-110"}`}>
                  <Icon name={picked ? "check" : "swap"} className="size-4" /> {picked ? "Selected for barter" : "Select for barter"}
                </button>
              )}
              <Link href={`/agent/${a.label}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium hover:bg-surface">
                Open agent <Icon name="arrow" className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
