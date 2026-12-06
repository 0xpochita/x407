import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CLAIMS_PATH = path.join(ROOT, "CLAIMS.md");
const ONLINE = process.argv.includes("--online");
const HASHIO_RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const MIRROR_URL = (process.env.MIRROR_NODE_URL || "https://testnet.mirrornode.hedera.com").replace(/\/$/, "");
const SEPOLIA_RPC = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const SOURCIFY_URL = "https://sourcify.dev/server/v2/contract/296";

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadEnvLocal() {
  const envFile = path.join(ROOT, "apps/web/.env.local");
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env) && val) process.env[key] = val;
  }
}

function symbolExists(content, sym) {
  const escaped = escapeRegex(sym);
  const decl = new RegExp(
    `(?:function\\s+${escaped}\\b|export\\s+(?:async\\s+)?(?:function|const|let|class|type|interface|enum)\\s+${escaped}\\b|\\b${escaped}\\b)`,
  );
  return decl.test(content);
}

function checkOffline(md) {
  const failures = [];
  let pathCount = 0;
  let symCount = 0;

  // Match [label](relative/path) optionally followed by (`sym1`, `sym2`)
  const linkWithSyms = /\[[^\]]+\]\(([^)\s]+)\)(?:\s*\(([^)]+)\))?/g;
  for (const m of md.matchAll(linkWithSyms)) {
    const target = m[1];
    if (target.startsWith("http://") || target.startsWith("https://") || target.startsWith("#")) continue;
    const cleanTarget = target.split("#")[0].split("?")[0];
    const resolved = path.resolve(ROOT, cleanTarget);
    pathCount++;
    if (!fs.existsSync(resolved)) {
      failures.push(`Missing file path: ${cleanTarget}`);
      continue;
    }
    if (m[2] && fs.statSync(resolved).isFile()) {
      const content = fs.readFileSync(resolved, "utf8");
      for (const sm of m[2].matchAll(/`([^`]+)`/g)) {
        const sym = sm[1].trim();
        if (!sym) continue;
        symCount++;
        if (!symbolExists(content, sym)) {
          failures.push(`Missing symbol \`${sym}\` in ${cleanTarget}`);
        }
      }
    }
  }

  // Also verify any explicit backticked repo paths
  const barePaths = /`((?:apps|packages|scripts|docs)\/[^`\s]+)`/g;
  for (const m of md.matchAll(barePaths)) {
    const p = m[1].replace(/[.,;:]+$/, "");
    const resolved = path.resolve(ROOT, p);
    pathCount++;
    if (!fs.existsSync(resolved)) {
      failures.push(`Missing backticked path: ${p}`);
    }
  }

  return { failures, pathCount, symCount };
}

async function fetchJsonWithRetry(url, init, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status} from ${url}`);
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
        continue;
      }
      return { status: res.status, json: await res.json() };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

async function rpcReceipt(rpcUrl, hash) {
  const { json } = await fetchJsonWithRetry(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: [hash] }),
  });
  return json.result;
}

function toMirrorId(sdkId) {
  return sdkId.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1-$2-$3").replace(/^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/, "$1-$2-$3");
}

async function runPool(items, limit, worker) {
  let idx = 0;
  const results = [];
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) {
        const current = items[idx++];
        results.push(await worker(current));
      }
    }),
  );
  return results;
}

async function checkOnline(md) {
  loadEnvLocal();
  const hederaEvmTxs = new Set([...md.matchAll(/https:\/\/hashscan\.io\/testnet\/transaction\/(0x[0-9a-fA-F]{64})/g)].map((m) => m[1]));
  const hederaSdkTxs = new Set([...md.matchAll(/https:\/\/hashscan\.io\/testnet\/transaction\/(\d+\.\d+\.\d+@\d+\.\d+)/g)].map((m) => m[1]));
  const sepoliaTxs = new Set([...md.matchAll(/https:\/\/sepolia\.etherscan\.io\/tx\/(0x[0-9a-fA-F]{64})/g)].map((m) => m[1]));

  const verifiedSectionMatch = md.match(/## Verified contracts[\s\S]*?(?=\n## |\s*$)/);
  const verifiedAddrs = new Set(
    verifiedSectionMatch
      ? [...verifiedSectionMatch[0].matchAll(/https:\/\/hashscan\.io\/testnet\/contract\/(0x[0-9a-fA-F]{40})/g)].map((m) => m[1])
      : [],
  );

  const sepoliaRpc = process.env.SEPOLIA_RPC_URL || SEPOLIA_RPC;
  const hederaRpc = process.env.HEDERA_RPC_URL || HASHIO_RPC;
  const mirrorUrl = (process.env.MIRROR_NODE_URL || MIRROR_URL).replace(/\/$/, "");

  const tasks = [
    ...[...hederaEvmTxs].map((hash) => async () => {
      const receipt = await rpcReceipt(hederaRpc, hash);
      if (!receipt || receipt.status !== "0x1") {
        throw new Error(`Hedera EVM tx failed/missing: ${hash} (status=${receipt?.status ?? "null"})`);
      }
      console.log(`  ok hedera-evm ${hash} status=0x1`);
    }),
    ...[...hederaSdkTxs].map((id) => async () => {
      const mirrorId = toMirrorId(id);
      const { status, json } = await fetchJsonWithRetry(`${mirrorUrl}/api/v1/transactions/${mirrorId}`);
      const ok = status === 200 && Array.isArray(json.transactions) && json.transactions.some((t) => t.result === "SUCCESS");
      if (!ok) {
        throw new Error(`Hedera mirror tx failed/missing: ${id} (http=${status})`);
      }
      console.log(`  ok hedera-sdk ${id} result=SUCCESS`);
    }),
    ...[...sepoliaTxs].map((hash) => async () => {
      const receipt = await rpcReceipt(sepoliaRpc, hash);
      if (!receipt || receipt.status !== "0x1") {
        throw new Error(`Sepolia tx failed/missing: ${hash} (status=${receipt?.status ?? "null"})`);
      }
      console.log(`  ok sepolia    ${hash} status=0x1`);
    }),
    ...[...verifiedAddrs].map((addr) => async () => {
      const { status, json } = await fetchJsonWithRetry(`${SOURCIFY_URL}/${addr}`);
      if (status !== 200 || (json.match !== "exact_match" && json.match !== "match")) {
        throw new Error(`Sourcify contract not verified: ${addr} (http=${status}, match=${json.match ?? "none"})`);
      }
      console.log(`  ok sourcify   ${addr} match=${json.match}`);
    }),
  ];

  const failures = [];
  await runPool(tasks, 4, async (fn) => {
    try {
      await fn();
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  });

  return {
    failures,
    counts: {
      hederaEvm: hederaEvmTxs.size,
      hederaSdk: hederaSdkTxs.size,
      sepolia: sepoliaTxs.size,
      sourcify: verifiedAddrs.size,
    },
  };
}

if (!fs.existsSync(CLAIMS_PATH)) {
  console.error("Missing CLAIMS.md");
  process.exit(1);
}

const md = fs.readFileSync(CLAIMS_PATH, "utf8");
const offline = checkOffline(md);
if (offline.failures.length > 0) {
  for (const f of offline.failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`check:claims offline ok (${offline.pathCount} path refs, ${offline.symCount} symbols)`);

if (ONLINE) {
  const online = await checkOnline(md);
  if (online.failures.length > 0) {
    for (const f of online.failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log(
    `check:claims online ok (hederaEvm=${online.counts.hederaEvm}, hederaSdk=${online.counts.hederaSdk}, sepolia=${online.counts.sepolia}, sourcify=${online.counts.sourcify})`,
  );
}
