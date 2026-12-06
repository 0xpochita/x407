// Testnet: one realistic epoch. Eight team-owned agents, 21 asymmetric obligations in several cycles, plus three paid calls to the
// production /api/demo/dual resource. Eleven of the obligations come from real x402 paid calls with the x407-credit scheme (an agent
// calls a seller, gets 402, signs a voucher, retries, and the production facilitator /api/x402/settle registers it on chain); the rest are
// signed by the debtor and registered directly. Nobody clears by hand: the production keeper does it in the Clearing window.
//   X407_SECRETS=<dir> node dist/epoch-real.js plan | setup | run | pay | report
// plan:   print the obligations and simulate the clearing the keeper's solver will do (no transaction).
// setup:  new accounts, HBAR for gas, mUSD, approvals, stake; a small top-up for the relayer. Spends from TEST within X407_EPOCH_TEST_CAP_HBAR.
// run:    waits for the start of a fresh epoch, then registers every obligation inside its Open phase.
// pay:    waits for the Payment phase, then every debtor pays what is left on its edges in cash.
// report: reads the epoch report from the app, the edges from the chain and every tx from the mirror node.
// Keys are read from files and never printed. TEST stops before it would spend more than the cap or drop below the floor.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { circleAbi, signVoucher, tokenAbi } from "@x407/sdk/barter";
import { X407PaymentClient } from "@x407/sdk/x402";
import { applyCycle, bestCycle, type Debt } from "@x407/solver/cycles";
import { PHASE, retryEstimate, waitForPhase } from "./phase.js";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

const RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const BASE = (process.env.X407_BASE_URL || "https://x407-live.vercel.app").replace(/\/$/, "");
const dir = process.env.X407_SECRETS;
const circle = (process.env.X407_CIRCLE_ADDRESS || "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87") as Address;
const usd = (process.env.X407_TOKEN_ADDRESS || "0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b") as Address;
const STATE = process.env.X407_EPOCH_STATE || "/tmp/x407-epoch-real.json";
const TEST_CAP = parseEther(process.env.X407_EPOCH_TEST_CAP_HBAR || "30"); // most TEST may spend in total
const TEST_FLOOR = parseEther(process.env.X407_EPOCH_TEST_FLOOR_HBAR || "15"); // TEST must keep at least this
const RELAYER_TOPUP = parseEther(process.env.X407_EPOCH_RELAYER_TOPUP_HBAR || "4"); // at most 5 allowed
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const reader = createPublicClient({ chain, transport: http(RPC), pollingInterval: 400 });
const U = 1_000_000;
const m = (x: number) => BigInt(Math.round(x * U));
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const now = () => Math.floor(Date.now() / 1000);
const key = (raw: string) => `0x${raw.replace(/^0x/, "").slice(-64)}` as Hex;
const json = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hbar = (v: bigint) => Number(formatEther(v)).toFixed(4);

// ------------------------------------------------------------------------------------------------ the plan
// Letters: T=TEST, B=0x3521, C=0x83eb, D=fresh1, E=fresh2, F,G,H=three new accounts. "from>to:amount", a trailing x marks an edge that
// comes from an x402 paid call (the amount is then the seller's price). The shape was chosen so that the solver finds three cycles.
const NAMES: Record<string, string> = { T: "TEST", B: "0x3521", C: "0x83eb", D: "fresh1", E: "fresh2", F: "new1", G: "new2", H: "new3" };
const PRICE: Record<string, number> = { T: 3, B: 2, C: 4, D: 2.5, E: 3.5, F: 1.5, G: 5, H: 2 };
const PLAN = "T>E:6 H>T:8 G>H:5.5 G>B:2x F>B:2.5 E>G:5x G>T:4.5 H>B:2x C>G:5x T>F:2.5 D>H:3.5 C>D:2.5x T>B:2x C>H:1 D>B:1 B>D:2.5x C>E:3.5x C>F:1.5x B>H:2x E>B:2x D>G:4"
  .split(" ").map((s) => { const [pair, rest] = s.split(":"); return { from: pair![0]!, to: pair![2]!, amount: parseFloat(rest!), x402: rest!.endsWith("x") }; });
const DUAL_CALLERS = ["F", "G", "H"]; // each makes one paid call to the production /api/demo/dual (1 mUSD to the provider)
const PROVIDER = "0x40fbDc26E97887019EE408a8AEDA571572814cfb" as Address; // payTo of /api/demo/dual; a suspended member can still be paid
const outgoing = (l: string) => PLAN.filter((e) => e.from === l).reduce((s, e) => s + e.amount, 0) + (DUAL_CALLERS.includes(l) ? 1 : 0);
const edgeCount = (l: string) => PLAN.filter((e) => e.from === l).length + (DUAL_CALLERS.includes(l) ? 1 : 0);
for (const e of PLAN) if (e.x402 && e.amount !== PRICE[e.to]) throw new Error(`plan: ${e.from}>${e.to} is not the seller's price`);

type Agent = { l: string; name: string; account: PrivateKeyAccount };
function agents(): Record<string, Agent> {
  if (!dir) throw new Error("set X407_SECRETS to the directory with the account files");
  const h = json("hedera-testnet.json"), q = json("quick-barter-demo.json"), e = json("erc20-demo-buyer.json"), f = json("ring-fresh.json");
  const file = `${dir}/epoch-real.json`;
  const extra = existsSync(file) ? json("epoch-real.json") : null;
  const accounts: Record<string, PrivateKeyAccount | undefined> = {
    T: privateKeyToAccount(key(h.test.privateKey)), B: privateKeyToAccount(key(e.privateKey)), C: privateKeyToAccount(key(q.buyer)), D: privateKeyToAccount(f.d as Hex), E: privateKeyToAccount(f.e as Hex),
    F: extra && privateKeyToAccount(extra.F as Hex), G: extra && privateKeyToAccount(extra.G as Hex), H: extra && privateKeyToAccount(extra.H as Hex),
  };
  const out: Record<string, Agent> = {};
  for (const l of Object.keys(NAMES)) if (accounts[l]) out[l] = { l, name: NAMES[l]!, account: accounts[l]! };
  return out;
}
const relayerAddress = (): Address => privateKeyToAccount(key(json("hedera-testnet.json").x407.privateKey)).address;
const nameOf = (A: Record<string, Agent>, a: string) => Object.values(A).find((x) => x.account.address.toLowerCase() === a.toLowerCase())?.name ?? (a.toLowerCase() === PROVIDER.toLowerCase() ? "provider" : short(a));

type State = { testStart?: string; relayerTopup?: string; epoch?: number; startedAt?: number; obligations?: Obligation[]; payments?: { debtor: string; creditor: string; amount: string; tx: string }[]; setup?: string[] };
type Obligation = { from: string; to: string; amount: number; source: "x402 (local seller, production facilitator)" | "x402 (production /api/demo/dual)" | "direct"; http?: number; tx?: string; note?: string };
const loadState = (): State => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {});
const saveState = (s: State) => writeFileSync(STATE, JSON.stringify(s, null, 1));

// ------------------------------------------------------------------------------------------------ transactions with the TEST guard
const walletOf = (a: PrivateKeyAccount) => createWalletClient({ account: a, chain, transport: http(RPC) });
async function guardTest(A: Record<string, Agent>, extra: bigint) {
  const st = loadState();
  if (!st.testStart) throw new Error("run setup first");
  const bal = await reader.getBalance({ address: A.T!.account.address });
  if (BigInt(st.testStart) - bal + extra > TEST_CAP || bal - extra < TEST_FLOOR) throw new Error(`TEST guard: spent ${hbar(BigInt(st.testStart) - bal)} of ${hbar(TEST_CAP)} HBAR, balance ${hbar(bal)} (floor ${hbar(TEST_FLOOR)}); stopped`);
}
async function send(A: Record<string, Agent>, who: Agent, label: string, run: () => Promise<Hex>, reserve = parseEther("0.4")): Promise<{ hash: Hex; cost: bigint }> {
  if (who.l === "T") await guardTest(A, reserve);
  const hash = await run();
  const rc = await reader.waitForTransactionReceipt({ hash });
  const cost = rc.gasUsed * rc.effectiveGasPrice;
  console.log(`${label}: ${rc.status} ${hash} (${hbar(cost)} HBAR gas)`);
  if (rc.status !== "success") throw new Error(`${label} reverted`);
  return { hash, cost };
}
const call = (a: PrivateKeyAccount, address: Address, abi: readonly unknown[], functionName: string, args: unknown[]) => walletOf(a).writeContract({ address, abi, functionName, args } as never);
const faucetAbi = parseAbi(["function faucet(address to, uint256 amount)"]);

// ------------------------------------------------------------------------------------------------ simulate what the keeper's solver will do
function simulate() {
  let debts: Debt[] = PLAN.map((e) => ({ from: e.from, to: e.to, amount: m(e.amount) }));
  const cycles: { members: string[]; amount: bigint }[] = [];
  for (let c = bestCycle(debts); c; c = bestCycle(debts)) { cycles.push(c); debts = applyCycle(debts, c.members, c.amount); }
  const gross = PLAN.reduce((s, e) => s + e.amount, 0) + DUAL_CALLERS.length;
  const cleared = cycles.reduce((s, c) => s + (Number(c.amount) / U) * c.members.length, 0);
  return { cycles, gross, cleared, left: debts, slots: cycles.reduce((s, c) => s + c.members.length, 0) };
}
function plan() {
  const sim = simulate();
  const x = PLAN.filter((e) => e.x402).length;
  console.log(`${PLAN.length} obligations in the circle graph (${x} x402 paid calls to local sellers, ${PLAN.length - x} direct) + ${DUAL_CALLERS.length} paid calls to ${BASE}/api/demo/dual = ${PLAN.length + DUAL_CALLERS.length} obligations`);
  for (const e of PLAN) console.log(`  ${NAMES[e.from]} -> ${NAMES[e.to]} ${e.amount} mUSD ${e.x402 ? "[x402]" : "[direct]"}`);
  for (const l of DUAL_CALLERS) console.log(`  ${NAMES[l]} -> provider 1 mUSD [x402 dual]`);
  console.log(`solver would clear ${sim.cycles.length} cycles (${sim.slots} members in total): ${sim.cycles.map((c) => `${c.members.map((l) => NAMES[l]).join("→")} by ${Number(c.amount) / U}`).join("; ")}`);
  console.log(`gross ${sim.gross}, cleared ${sim.cleared} (${((sim.cleared / sim.gross) * 100).toFixed(1)}%), cash left ${(sim.gross - sim.cleared).toFixed(1)} mUSD; leftover cycle edges: ${sim.left.length}`);
  for (const l of Object.keys(NAMES)) console.log(`  ${NAMES[l]} owes ${outgoing(l)} mUSD in ${edgeCount(l)} edges, sells at ${PRICE[l]} mUSD`);
}

// ------------------------------------------------------------------------------------------------ setup
async function setup() {
  const fileExists = dir && existsSync(`${dir}/epoch-real.json`);
  if (dir && !fileExists) writeFileSync(`${dir}/epoch-real.json`, JSON.stringify({ F: generatePrivateKey(), G: generatePrivateKey(), H: generatePrivateKey() }), { mode: 0o600 });
  const A = agents();
  const st = loadState();
  if (!st.testStart) { st.testStart = String(await reader.getBalance({ address: A.T!.account.address })); saveState(st); }
  const log = (s: string) => { (st.setup ??= []).push(s); saveState(st); };
  console.log(`TEST starts with ${hbar(BigInt(st.testStart))} HBAR; cap ${hbar(TEST_CAP)}, floor ${hbar(TEST_FLOOR)}`);
  // the relayer (production facilitator and keeper wallet) pays the gas of the x402 registrations
  const relayer = relayerAddress();
  const topped = BigInt(st.relayerTopup ?? "0");
  if (topped === 0n && RELAYER_TOPUP > 0n) {
    if (RELAYER_TOPUP > parseEther("5")) throw new Error("the relayer top-up is limited to 5 HBAR");
    const r = await send(A, A.T!, `TEST sends ${hbar(RELAYER_TOPUP)} HBAR to the relayer ${short(relayer)}`, () => walletOf(A.T!.account).sendTransaction({ to: relayer, value: RELAYER_TOPUP }), RELAYER_TOPUP + parseEther("0.1"));
    st.relayerTopup = String(RELAYER_TOPUP); log(`relayer top-up ${r.hash}`);
  }
  for (const a of Object.values(A)) {
    const need = parseEther(String(0.35 + 0.28 * edgeCount(a.l) + (["F", "G", "H"].includes(a.l) ? 0.5 : 0)));
    const bal = await reader.getBalance({ address: a.account.address });
    if (a.l !== "T" && bal < need) {
      const top = ((need - bal) / parseEther("0.05") + 1n) * parseEther("0.05");
      const r = await send(A, A.T!, `fund ${a.name} with ${hbar(top)} HBAR`, () => walletOf(A.T!.account).sendTransaction({ to: a.account.address, value: top }), top + parseEther("0.1"));
      log(`fund ${a.name} ${r.hash}`);
    }
    const want = m(outgoing(a.l) + 2);
    const have = await reader.readContract({ address: usd, abi: tokenAbi, functionName: "balanceOf", args: [a.account.address] });
    const stakeWant = 40n * BigInt(U);
    const member = await reader.readContract({ address: circle, abi: circleAbi, functionName: "isMember", args: [a.account.address] });
    const mintFor = (have < want ? want - have : 0n) + (!member ? stakeWant : 0n);
    if (mintFor > 0n) { const r = await send(A, A.T!, `mUSD faucet ${Number(mintFor) / U} to ${a.name}`, () => call(A.T!.account, usd, faucetAbi, "faucet", [a.account.address, mintFor])); log(`faucet ${a.name} ${r.hash}`); }
    const need2 = !member ? stakeWant + want : want;
    const allowance = await reader.readContract({ address: usd, abi: tokenAbi, functionName: "allowance", args: [a.account.address, circle] });
    if (allowance < need2) { const r = await send(A, a, `${a.name} approves the circle`, () => call(a.account, usd, tokenAbi, "approve", [circle, 1000n * BigInt(U)])); log(`approve ${a.name} ${r.hash}`); }
    if (!member) { const r = await send(A, a, `${a.name} joins with a stake of ${Number(stakeWant) / U} mUSD`, () => call(a.account, circle, circleAbi, "join", [stakeWant])); log(`join ${a.name} ${r.hash}`); }
  }
  // check what the circle gives each agent
  for (const a of Object.values(A)) {
    const [status, limit, bal, hb] = await Promise.all([reader.readContract({ address: circle, abi: parseAbi(["function statusOf(address) view returns (uint8)"]), functionName: "statusOf", args: [a.account.address] }), reader.readContract({ address: circle, abi: circleAbi, functionName: "creditLimit", args: [a.account.address] }), reader.readContract({ address: usd, abi: tokenAbi, functionName: "balanceOf", args: [a.account.address] }), reader.getBalance({ address: a.account.address })]);
    console.log(`${a.name} ${short(a.account.address)}: status ${status} (2 = Active), limit ${Number(limit) / U} mUSD, owes ${outgoing(a.l)}, mUSD ${Number(bal) / U}, ${hbar(hb)} HBAR`);
    if (status !== 2 || Number(limit) / U < outgoing(a.l) + 1) throw new Error(`${a.name} is not ready (status ${status}, limit ${Number(limit) / U})`);
  }
  const used = BigInt(st.testStart) - (await reader.getBalance({ address: A.T!.account.address }));
  console.log(`setup done; TEST has spent ${hbar(used)} HBAR so far (including the relayer top-up of ${hbar(BigInt(st.relayerTopup ?? "0"))})`);
}

// ------------------------------------------------------------------------------------------------ run: register everything in one Open phase
const stub = { scheme: "exact", createPaymentPayload: async () => { throw new Error("exact payments are not used here"); } };
async function paidCall(A: Record<string, Agent>, buyer: Agent, url: string) {
  const client = new X407PaymentClient({ signer: buyer.account, circle, client: reader, exact: stub as never, exactNetwork: "hedera:testnet" });
  client.setSpendControls(false);
  const first = await fetch(url, { redirect: "error", cache: "no-store" });
  if (first.status !== 402) return { http: first.status, note: "expected a 402 challenge" };
  const required = await first.json();
  const payload = await client.createPaymentPayload(required);
  const accepted = (payload as { accepted?: { scheme?: string } }).accepted?.scheme;
  if (accepted !== "x407-credit") return { http: 0, note: `client picked ${accepted}, not x407-credit` };
  const second = await fetch(url, { headers: { "PAYMENT-SIGNATURE": Buffer.from(JSON.stringify(payload), "utf8").toString("base64") }, redirect: "error", cache: "no-store" });
  const body = (await second.json().catch(() => null)) as { transaction?: string; error?: string } | null;
  return { http: second.status, tx: body?.transaction, note: second.ok ? undefined : body?.error };
}

function sellerServer(A: Record<string, Agent>, token: Address, operator: string) {
  const offers = new Map<string, Record<string, unknown>>();
  for (const a of Object.values(A)) offers.set(`/svc/${a.name}`, { scheme: "x407-credit", network: "eip155:296", amount: String(m(PRICE[a.l]!)), asset: token, payTo: a.account.address, maxTimeoutSeconds: 120, extra: { circle } });
  return createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const offer = offers.get(path);
    const out = (status: number, body: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers }).end(JSON.stringify(body)); };
    if (!offer) return out(404, { error: "unknown service" });
    const url = `http://127.0.0.1${path}`;
    const required = { x402Version: 2, error: "Payment required", resource: { url, description: "x407 testnet service of a team-owned agent", mimeType: "application/json" }, accepts: [offer] };
    const header = req.headers["payment-signature"];
    if (typeof header !== "string") return out(402, required, { "PAYMENT-REQUIRED": Buffer.from(JSON.stringify(required)).toString("base64") });
    try {
      const payload = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { accepted?: Record<string, unknown> };
      const a = payload.accepted;
      if (!a || a.scheme !== "x407-credit" || a.amount !== offer.amount || String(a.payTo).toLowerCase() !== String(offer.payTo).toLowerCase()) return out(402, { ...required, error: "payment terms mismatch" });
      // the production facilitator checks the voucher against the chain and registers it with its relayer
      const r = await fetch(`${BASE}/api/x402/settle`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${operator}` }, body: JSON.stringify({ paymentPayload: payload, paymentRequirements: offer }), cache: "no-store" });
      const result = (await r.json().catch(() => ({}))) as { success?: boolean; transaction?: string; errorReason?: string; error?: string };
      if (!result.success || !result.transaction) return out(402, { ...required, error: result.errorReason ?? result.error ?? `facilitator HTTP ${r.status}` });
      return out(200, { result: "service delivered", transaction: result.transaction });
    } catch { return out(400, { error: "invalid payment" }); }
  });
}

async function run() {
  const A = agents();
  const st = loadState();
  if (!st.testStart) throw new Error("run setup first");
  const env = readFileSync(`${dir}/operator.env`, "utf8").match(/^OPERATOR_TOKEN=(.+)$/m)?.[1]?.trim();
  if (!env) throw new Error("no OPERATOR_TOKEN in operator.env");
  const [genesis, length, token] = await Promise.all([reader.readContract({ address: circle, abi: circleAbi, functionName: "epochStart", args: [1n] }), reader.readContract({ address: circle, abi: circleAbi, functionName: "epochLength" }), reader.readContract({ address: circle, abi: circleAbi, functionName: "token" })]);
  const startOf = (e: bigint) => Number(genesis + (e - 1n) * length);
  let epoch = (await reader.readContract({ address: circle, abi: circleAbi, functionName: "currentEpoch" })) + 1n;
  console.log(`waiting for epoch ${epoch} to start in ${startOf(epoch) - now()} s`);
  // the chain's clock can trail the local one by a few seconds: wait until the chain itself says the epoch has begun
  while ((await reader.readContract({ address: circle, abi: circleAbi, functionName: "currentEpoch" })) < epoch) await sleep(1);
  const s0 = startOf(epoch);
  if (now() > s0 + 60) throw new Error(`epoch ${epoch} is already ${now() - s0} s old; stopped before registering anything`);
  const deadline = s0 + 292; // the Open phase ends at s0 + 300
  console.log(`epoch ${epoch} started ${now() - s0} s ago`);
  const server = sellerServer(A, token, env);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const obligations: Obligation[] = [];
  st.epoch = Number(epoch); st.startedAt = s0; st.obligations = obligations; saveState(st);
  const done = () => saveState(st);

  // (1) x402 paid calls, one after the other (one relayer wallet registers them)
  const x402Task = (async () => {
    for (const e of PLAN.filter((p) => p.x402)) {
      const o: Obligation = { from: e.from, to: e.to, amount: e.amount, source: "x402 (local seller, production facilitator)" };
      obligations.push(o);
      if (now() > deadline) { o.note = "skipped: Open phase nearly over"; continue; }
      try {
        let r = await paidCall(A, A[e.from]!, `${local}/svc/${NAMES[e.to]}`);
        if (!r.tx) { // never repeat blindly: look at the chain first
          const edge = await reader.readContract({ address: circle, abi: circleAbi, functionName: "edge", args: [epoch, A[e.from]!.account.address, A[e.to]!.account.address] });
          if (edge.cumulative === 0n && now() < deadline - 20) r = { ...(await paidCall(A, A[e.from]!, `${local}/svc/${NAMES[e.to]}`)), note: `second try after: ${r.note ?? r.http}` };
        }
        Object.assign(o, r);
      } catch (err) { o.note = err instanceof Error ? err.message.split("\n")[0] : String(err); }
      console.log(`x402 ${NAMES[e.from]} -> ${NAMES[e.to]} ${e.amount} mUSD: HTTP ${o.http} ${o.tx ?? o.note ?? ""}`);
      done();
    }
    for (const l of DUAL_CALLERS) {
      const o: Obligation = { from: l, to: "P", amount: 1, source: "x402 (production /api/demo/dual)" };
      obligations.push(o);
      if (now() > deadline) { o.note = "skipped: Open phase nearly over"; continue; }
      try { Object.assign(o, await paidCall(A, A[l]!, `${BASE}/api/demo/dual`)); } catch (err) { o.note = err instanceof Error ? err.message.split("\n")[0] : String(err); }
      console.log(`x402 ${NAMES[l]} -> provider 1 mUSD (dual): HTTP ${o.http} ${o.tx ?? o.note ?? ""}`);
      done();
    }
  })();

  // (2) direct vouchers, signed by the debtor and registered by TEST
  const directTask = (async () => {
    for (const e of PLAN.filter((p) => !p.x402)) {
      const o: Obligation = { from: e.from, to: e.to, amount: e.amount, source: "direct" };
      obligations.push(o);
      if (now() > deadline) { o.note = "skipped: Open phase nearly over"; continue; }
      try {
        const voucher = { epoch, debtor: A[e.from]!.account.address, creditor: A[e.to]!.account.address, cumulative: m(e.amount), nonce: 1n };
        const signature = await signVoucher(circle, voucher, A[e.from]!.account);
        const r = await send(A, A.T!, `direct ${NAMES[e.from]} -> ${NAMES[e.to]} ${e.amount} mUSD`, () => walletOf(A.T!.account).writeContract({ address: circle, abi: circleAbi, functionName: "registerVoucher", args: [voucher, signature] }));
        o.tx = r.hash; o.http = undefined;
      } catch (err) { o.note = err instanceof Error ? err.message.split("\n")[0] : String(err); console.log(`direct ${NAMES[e.from]} -> ${NAMES[e.to]} failed: ${o.note}`); }
      done();
    }
  })();
  await Promise.all([x402Task, directTask]);
  server.close();
  const ok = obligations.filter((o) => o.tx).length;
  console.log(`epoch ${epoch}: ${ok} of ${obligations.length} obligations registered (${now() - s0} s into the epoch)`);
  writeFileSync("/tmp/x407-epoch-real-epoch", String(epoch));
}

// ------------------------------------------------------------------------------------------------ pay: the remainder in cash
async function pay() {
  const A = agents();
  const st = loadState();
  const epoch = BigInt(process.env.X407_EPOCH || st.epoch || "0");
  if (!epoch) throw new Error("no epoch: run `run` first");
  const phaseNow = async () => Number(await reader.readContract({ address: circle, abi: circleAbi, functionName: "phaseOf", args: [epoch] }));
  console.log(`epoch ${epoch}: waiting for the chain to report the Payment phase (phase now ${await phaseNow()}); the keeper clears before that`);
  // the chain's block time can trail the local clock, so wait on phaseOf, never on local seconds
  const phase = await waitForPhase({ read: phaseNow, atLeast: PHASE.Payment, sleep, pollSeconds: 2, maxPolls: 600 });
  console.log(`the chain reports phase ${phase} (${phase === PHASE.Payment ? "Payment" : "Final"})`);
  const pairs = [...PLAN.map((e) => ({ d: A[e.from]!, to: A[e.to]!.account.address })), ...DUAL_CALLERS.map((l) => ({ d: A[l]!, to: PROVIDER }))];
  const owed = await Promise.all(pairs.map(async (p) => ({ ...p, left: await reader.readContract({ address: circle, abi: circleAbi, functionName: "remaining", args: [epoch, p.d.account.address, p.to] }) })));
  const todo = owed.filter((x) => x.left > 0n);
  const edgesCleared = await Promise.all(todo.map((x) => reader.readContract({ address: circle, abi: circleAbi, functionName: "edge", args: [epoch, x.d.account.address, x.to] })));
  console.log(`${todo.length} edges have a remainder; ${edgesCleared.filter((e) => e.cleared > 0n).length} of them were reduced by the keeper's clearing`);
  const payments: NonNullable<State["payments"]> = (st.payments ??= []); // keep earlier payments when pay is run again
  const byDebtor = new Map<string, typeof todo>();
  for (const x of todo) byDebtor.set(x.d.l, [...(byDebtor.get(x.d.l) ?? []), x]);
  await Promise.all([...byDebtor.entries()].map(async ([l, list]) => {
    for (const x of list) {
      if ((await phaseNow()) >= PHASE.Final) { console.log(`${x.d.name} -> ${nameOf(A, x.to)}: the Payment phase is over on chain; not paid`); continue; }
      try {
        // a revert at gas estimation sent nothing, so it is safe to try again a moment later (still inside the window only)
        const label = `${x.d.name} pays ${nameOf(A, x.to)} ${Number(x.left) / U} mUSD`;
        const r = await retryEstimate(() => send(A, x.d, label, () => call(x.d.account, circle, circleAbi, "settle", [epoch, x.to])), { sleep, tries: 3, backoffSeconds: 1, stillOpen: async () => (await phaseNow()) < PHASE.Final, onRetry: (n, e) => console.log(`${label}: reverted at gas estimation (try ${n} of 3): ${e instanceof Error ? e.message.split("\n")[0] : e}`) });
        payments.push({ debtor: x.d.name, creditor: nameOf(A, x.to), amount: String(Number(x.left) / U), tx: r.hash });
      } catch (err) { console.log(`${l}: ${err instanceof Error ? err.message.split("\n")[0] : err}`); }
    }
  }));
  saveState(st);
  console.log(`${payments.length} of ${todo.length} remainders paid in cash`);
}

// ------------------------------------------------------------------------------------------------ report
async function mirror(hash: string): Promise<string> {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/contracts/results/${hash}`);
    if (r.ok) { const j = (await r.json()) as { result?: string }; return j.result ?? "?"; }
    await sleep(3);
  }
  return "not found";
}
async function report() {
  const A = agents();
  const st = loadState();
  const epoch = Number(process.env.X407_EPOCH || st.epoch);
  const rep = (await (await fetch(`${BASE}/api/circle/epochs/${epoch}`, { cache: "no-store" })).json()) as { totals?: Record<string, unknown>; cycles?: { txHash: string; members: string[]; amount: string; solver: string }[]; phase?: string; members?: unknown[] };
  console.log(`epoch ${epoch} report (${BASE}/api/circle/epochs/${epoch}), phase ${rep.phase}:`);
  console.log(JSON.stringify({ totals: rep.totals, cycles: rep.cycles?.map((c) => ({ txHash: c.txHash, members: c.members.map((a) => nameOf(A, a)), amount: Number(c.amount) / U, solver: short(c.solver) })) }, null, 1));
  const checks: Record<string, string> = {};
  const hashes = [...(rep.cycles?.map((c) => c.txHash) ?? []), ...(st.obligations?.map((o) => o.tx).filter(Boolean) as string[]), ...(st.payments?.map((p) => p.tx) ?? [])];
  for (const h of hashes) checks[h] = await mirror(h);
  const bad = Object.entries(checks).filter(([, v]) => v !== "SUCCESS");
  console.log(`mirror node: ${hashes.length - bad.length} of ${hashes.length} transactions SUCCESS${bad.length ? `; not SUCCESS: ${bad.map(([h, v]) => `${h} ${v}`).join(", ")}` : ""}`);
  console.log("obligations (debtor -> creditor, mUSD, source, HTTP status, tx):");
  for (const o of st.obligations ?? []) console.log(`  ${NAMES[o.from]} -> ${o.to === "P" ? "provider" : NAMES[o.to]} ${o.amount} | ${o.source} | ${o.http ?? "-"} | ${o.tx ?? o.note ?? "-"} | mirror ${o.tx ? checks[o.tx] : "-"}`);
  console.log("cash settlements:");
  for (const p of st.payments ?? []) console.log(`  ${p.debtor} -> ${p.creditor} ${p.amount} | ${p.tx} | mirror ${checks[p.tx]}`);
  const test = await reader.getBalance({ address: A.T!.account.address });
  console.log(`TEST now ${hbar(test)} HBAR (started ${hbar(BigInt(st.testStart ?? "0"))}, used ${hbar(BigInt(st.testStart ?? "0") - test)}); relayer now ${hbar(await reader.getBalance({ address: relayerAddress() }))} HBAR`);
}

const mode = process.argv[2];
const modes: Record<string, () => Promise<void> | void> = { plan, setup, run, pay, report };
if (!modes[mode ?? ""]) { console.error("usage: epoch-real.js plan | setup | run | pay | report"); process.exit(1); }
Promise.resolve(modes[mode!]!()).then(() => process.exit(process.exitCode ?? 0), (e) => { console.error(e instanceof Error ? e.message.split("\n")[0] : e); process.exit(1); });
