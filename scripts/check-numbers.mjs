import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const README_PATH = path.join(ROOT, "README.md");
const API_BASE = (process.env.X407_APP_URL || "https://x407-live.vercel.app").replace(/\/$/, "");
const HASHIO_RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";

const SELECTORS = {
  reserveFund: "0xb7f92b71",
  memberCount: "0x11aee380",
  epochLength: "0x57d775f8",
  clearingWindow: "0x55bf9332",
  paymentWindow: "0xcab55d56",
  params: "0xcff0ab96",
};

function mustMatch(text, re, label) {
  const m = text.match(re);
  if (!m) throw new Error(`Could not parse ${label} from README.md`);
  return m;
}

const toUnits = (musdStr) => BigInt(Math.round(Number(musdStr.replace(/\s+/g, "")) * 1_000_000)).toString();

async function fetchJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

async function ethCall(to, data) {
  const res = await fetchJson(HASHIO_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  if (res.error || typeof res.result !== "string" || res.result === "0x") {
    throw new Error(`eth_call ${data} failed: ${JSON.stringify(res.error ?? res.result)}`);
  }
  return res.result;
}

const word = (hex, index) => BigInt(`0x${hex.slice(2 + index * 64, 2 + (index + 1) * 64)}`);

function assertEq(label, actual, expected) {
  if (String(actual) !== String(expected)) {
    throw new Error(`${label} mismatch: live=${actual} readme=${expected}`);
  }
  console.log(`  ok ${label} = ${actual}`);
}

const md = fs.readFileSync(README_PATH, "utf8");

// Parse numbers claimed in README.md
const winM = mustMatch(md, /(\d+)\s*s Open window,\s*then\s*(\d+)\s*s Clearing and\s*(\d+)\s*s Payment/, "epoch windows");
const paramsM = mustMatch(
  md,
  /`limitBps`\s*(\d+),\s*`growthBps`\s*(\d+),\s*`feeBps`\s*(\d+)\s*and a cap of\s*([\d\s]+)\s*mUSD/,
  "circle params",
);
const reserveM = mustMatch(md, /`reserveFund` currently reads `(\d+)`/, "reserveFund");
const ep69ClearM = mustMatch(md, /(\d+) of (\d+) mUSD of gross debt \((\d+)%\) was cleared/, "epoch 69 clearing");
const ep69TotalsM = mustMatch(
  md,
  /`\/api\/circle\/epochs\/69` reports `slashed` (\d+), `remaining` (\d+), `fromReserve` (\d+) and `shortfall` (\d+)/,
  "epoch 69 totals",
);
const ep133M = mustMatch(
  md,
  /`\/api\/circle\/epochs\/133`\]\([^)]+\)\s*\(gross (\d+), cleared (\d+), paid (\d+), remaining (\d+)\)/,
  "epoch 133 totals",
);
const ep134ClearM = mustMatch(md, /`clearCycle` removed ([0-9.]+) mUSD from both edges/, "epoch 134 clearing");
const ep134PaidM = mustMatch(
  md,
  /buyer paid ([0-9.]+) mUSD to the seller[\s\S]*?seller paid the finder (\d+) mUSD/,
  "epoch 134 payments",
);

const [circleApi, ep69, ep133, ep134] = await Promise.all([
  fetchJson(`${API_BASE}/api/circle`),
  fetchJson(`${API_BASE}/api/circle/epochs/69`),
  fetchJson(`${API_BASE}/api/circle/epochs/133`),
  fetchJson(`${API_BASE}/api/circle/epochs/134`),
]);

const circleAddr = circleApi.circle;
const [reserveHex, membersHex, openHex, clearingHex, paymentHex, paramsHex] = await Promise.all([
  ethCall(circleAddr, SELECTORS.reserveFund),
  ethCall(circleAddr, SELECTORS.memberCount),
  ethCall(circleAddr, SELECTORS.epochLength),
  ethCall(circleAddr, SELECTORS.clearingWindow),
  ethCall(circleAddr, SELECTORS.paymentWindow),
  ethCall(circleAddr, SELECTORS.params),
]);

console.log(`Checking README.md numbers against ${API_BASE} and chain (${circleAddr}):`);
assertEq("windows.open", circleApi.windows.open, winM[1]);
assertEq("windows.clearing", circleApi.windows.clearing, winM[2]);
assertEq("windows.payment", circleApi.windows.payment, winM[3]);
assertEq("chain.epochLength", word(openHex, 0), winM[1]);
assertEq("chain.clearingWindow", word(clearingHex, 0), winM[2]);
assertEq("chain.paymentWindow", word(paymentHex, 0), winM[3]);

assertEq("params.limitBps", circleApi.params.limitBps, paramsM[1]);
assertEq("params.growthBps", circleApi.params.growthBps, paramsM[2]);
assertEq("params.feeBps", circleApi.params.feeBps, paramsM[3]);
assertEq("params.cap", circleApi.params.cap, toUnits(paramsM[4]));
assertEq("chain.params.limitBps", word(paramsHex, 0), paramsM[1]);
assertEq("chain.params.growthBps", word(paramsHex, 1), paramsM[2]);
assertEq("chain.params.feeBps", word(paramsHex, 2), paramsM[3]);
assertEq("chain.params.cap", word(paramsHex, 3), toUnits(paramsM[4]));

assertEq("api.reserveFund", circleApi.reserveFund, reserveM[1]);
assertEq("chain.reserveFund", word(reserveHex, 0), reserveM[1]);
assertEq("api.members vs chain.memberCount", circleApi.members, word(membersHex, 0));

assertEq("epoch69.cleared", ep69.totals.cleared, toUnits(ep69ClearM[1]));
assertEq("epoch69.gross", ep69.totals.gross, toUnits(ep69ClearM[2]));
assertEq("epoch69.clearedPct", Math.round(ep69.totals.clearedRatio * 100), ep69ClearM[3]);
assertEq("epoch69.slashed", ep69.totals.slashed, ep69TotalsM[1]);
assertEq("epoch69.remaining", ep69.totals.remaining, ep69TotalsM[2]);
assertEq("epoch69.fromReserve", ep69.totals.fromReserve, ep69TotalsM[3]);
assertEq("epoch69.shortfall", ep69.totals.shortfall, ep69TotalsM[4]);

assertEq("epoch133.gross", ep133.totals.gross, toUnits(ep133M[1]));
assertEq("epoch133.cleared", ep133.totals.cleared, toUnits(ep133M[2]));
assertEq("epoch133.paid", ep133.totals.paid, toUnits(ep133M[3]));
assertEq("epoch133.remaining", ep133.totals.remaining, ep133M[4]);

const ep134ClearedExpected = BigInt(toUnits(ep134ClearM[1])) * 2n;
const ep134PaidExpected = BigInt(toUnits(ep134PaidM[1])) + BigInt(toUnits(ep134PaidM[2]));
assertEq("epoch134.cleared", ep134.totals.cleared, ep134ClearedExpected);
assertEq("epoch134.paid", ep134.totals.paid, ep134PaidExpected);

console.log("check:numbers ok (API + chain + README match)");
