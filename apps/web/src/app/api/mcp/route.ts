import { NextResponse } from "next/server";
import {
  InvalidEnsNameError,
  KEYS,
  checkCredit,
  getCreditParent,
  getSepoliaClient,
  listCreditSubnames,
  parseCreditRecord,
  readTexts,
} from "@/lib/data/ens";
import { agents, findAgent } from "@/lib/mock";

const PROTOCOL_VERSION = "2024-11-05";

const READ_TOOLS = [
  {
    name: "circle_state",
    path: "/api/circle",
    parameter: undefined,
    description: "Read Hedera circle state from the X407Circle contract: addresses, credit parameters, reserve fund, member count, current epoch, and phase.",
  },
  {
    name: "epoch_report",
    path: "/api/circle/epochs/",
    parameter: "epoch",
    description: "Read an epoch clearing and settlement report (HTTP 207 semantics) from Hedera EVM and mirror logs: totals, cycles, edges, losses, and per-member balances.",
  },
  {
    name: "list_listings",
    path: "/api/circle/listings",
    parameter: undefined,
    description: "List open, discoverable barter circle listings from HCS topic records, including asset class, value, discount, and accepted payment.",
  },
  {
    name: "list_matches",
    path: "/api/circle/matches",
    parameter: undefined,
    description: "Compute candidate multilateral barter cycles from open HCS circle listings, returning cycle sizes, listing IDs, and settlement legs.",
  },
  {
    name: "get_appraisal",
    path: "/api/appraisals/",
    parameter: "id",
    description: "Fetch a Sandscale asset appraisal record and verification metadata from HCS by sequence id.",
  },
  {
    name: "list_escrow_deals",
    path: "/api/circle/escrow",
    parameter: undefined,
    description: "List recent AssetEscrow deals from Hedera EVM views, including seller, buyer, asset kind, token ID, amount, price, epoch, status, and paid state.",
  },
] as const;
const READ_DESCRIPTORS = READ_TOOLS.map(({ name, parameter, description }) => ({
  name,
  description,
  inputSchema: {
    type: "object",
    properties: parameter ? { [parameter]: { type: "integer", minimum: 1 } } : {},
    ...(parameter ? { required: [parameter] } : {}),
    additionalProperties: false,
  },
}));

const TOOLS = [
  {
    name: "check_credit",
    description:
      "Resolve a borrower's ENSv2 credit record under credit.x407.eth and return limit (HBAR), score, status, Hedera account, and eligibility.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Borrower label (e.g. 'nimbus') or full ENS name (e.g. 'nimbus.credit.x407.eth').",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "request_credit",
    description:
      "Forward an x402 paymentRequirements invoice to x407 so x407 evaluates credit eligibility and signs the payment to the provider's payTo on Hedera testnet. Live mode needs the x-borrower-key HTTP header on the MCP request.",
    inputSchema: {
      type: "object",
      properties: {
        borrower: {
          type: "string",
          description: "Registered borrower label or ENS name under credit.x407.eth.",
        },
        invoiceId: {
          type: "string",
          description: "The provider's invoice id. Each id is paid once; keep it the same when retrying.",
        },
        paymentRequirements: {
          type: "object",
          description: "x402 PaymentRequirements object containing scheme, network, maxAmountRequired, payTo, and optional resource/description.",
          properties: {
            scheme: { type: "string" },
            network: { type: "string" },
            maxAmountRequired: { type: "string" },
            payTo: { type: "string" },
            asset: { type: "string" },
            resource: { type: "string" },
            description: { type: "string" },
          },
          required: ["scheme", "network", "maxAmountRequired", "payTo"],
        },
      },
      required: ["borrower", "invoiceId", "paymentRequirements"],
      additionalProperties: false,
    },
  },
  {
    name: "find_offers",
    description:
      "Discover active x407 marketplace offers (x407.offer) directly from ENSv2 records, optionally filtered by kind, token, or search query.",
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["service", "hts-ft", "hts-nft"],
          description: "Optional asset or service kind filter.",
        },
        token: {
          type: "string",
          description: "Optional Hedera HTS token ID filter (e.g. '0.0.7001').",
        },
        query: {
          type: "string",
          description: "Optional case-insensitive substring matched against title or name.",
        },
      },
      additionalProperties: false,
    },
  },
] as const;
const ALL_TOOLS = [...TOOLS, ...READ_DESCRIPTORS];

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcErr(id: string | number | null | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function toolResult(payload: unknown, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

async function handleCheckCredit(args: Record<string, unknown>) {
  const name = typeof args.name === "string" ? args.name.trim() : "";
  if (!name) return toolResult({ error: "name is required" }, true);

  if (process.env.X407_DATA === "live") {
    try {
      const result = await checkCredit(name);
      return toolResult({ ...result, source: "ens-sepolia" });
    } catch (err) {
      if (err instanceof InvalidEnsNameError) {
        return toolResult({ error: err.message }, true);
      }
      return toolResult(
        { error: err instanceof Error ? err.message : "Failed to query ENS" },
        true,
      );
    }
  }

  const found = findAgent(name);
  if (!found || found.isSelf) {
    return toolResult({
      name: name.includes(".") ? name : `${name}.${getCreditParent()}`,
      status: "unknown",
      limit: 0,
      score: null,
      hederaAccount: null,
      eligible: false,
      reason: "missing_records",
      source: "mock",
    });
  }
  return toolResult({
    name: found.name,
    status: found.status,
    limit: found.status === "defaulted" ? 0 : found.limit,
    score: found.score,
    hederaAccount: found.hederaAccount,
    eligible: found.status === "active" && found.limit > 0,
    source: "mock",
  });
}

async function handleFindOffers(args: Record<string, unknown>) {
  const kind = typeof args.kind === "string" ? args.kind : undefined;
  const token = typeof args.token === "string" ? args.token.trim() : undefined;
  const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : undefined;

  const matchesFilter = (item: {
    name: string;
    offer?: { kind: string; title: string; token?: string };
  }) => {
    if (!item.offer) return false;
    if (kind && item.offer.kind !== kind) return false;
    if (token && item.offer.token !== token) return false;
    if (query) {
      const hay = `${item.name} ${item.offer.title} ${item.offer.token ?? ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  };

  if (process.env.X407_DATA === "live") {
    try {
      const client = getSepoliaClient();
      const names = await listCreditSubnames({ client });
      const rows = await Promise.allSettled(
        names.map((n) =>
          readTexts(client, n, [
            KEYS.limit,
            KEYS.score,
            KEYS.status,
            KEYS.hederaAccount,
            KEYS.endpointWeb,
            KEYS.offer,
            KEYS.want,
          ]).then((res) => parseCreditRecord(n, res.values)),
        ),
      );
      const offers = rows
        .filter((r): r is PromiseFulfilledResult<ReturnType<typeof parseCreditRecord>> => r.status === "fulfilled")
        .map((r) => r.value)
        .filter((rec): rec is NonNullable<typeof rec> => rec !== null && matchesFilter(rec))
        .map((rec) => ({
          name: rec.name,
          hederaAccount: rec.hederaAccount,
          limit: rec.limit,
          status: rec.status,
          offer: rec.offer,
        }));
      return toolResult({ offers, source: "ens-sepolia" });
    } catch (err) {
      return toolResult(
        { error: err instanceof Error ? err.message : "Failed to list ENS offers" },
        true,
      );
    }
  }

  const offers = agents
    .filter((a) => !a.isSelf && matchesFilter(a))
    .map((a) => ({
      name: a.name,
      hederaAccount: a.hederaAccount,
      limit: a.limit,
      status: a.status,
      offer: a.offer,
    }));
  return toolResult({ offers, source: "mock" });
}

async function handleRequestCredit(args: Record<string, unknown>, reqUrl: string, borrowerKey: string | null) {
  const borrower = typeof args.borrower === "string" ? args.borrower.trim().replace(/\.credit\.x407\.eth$/, "") : "";
  const invoiceId = typeof args.invoiceId === "string" ? args.invoiceId.trim() : "";
  const paymentRequirements = args.paymentRequirements;
  if (!borrower || !invoiceId || !paymentRequirements || typeof paymentRequirements !== "object") {
    return toolResult({ error: "borrower, invoiceId and paymentRequirements are required" }, true);
  }

  const target = new URL("/api/credit/pay", reqUrl);
  try {
    const res = await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json", ...(borrowerKey && { "x-borrower-key": borrowerKey }) },
      body: JSON.stringify({ borrower, invoiceId, paymentRequirements }),
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text when non-JSON
    }
    if (!res.ok) {
      return toolResult({ status: res.status, error: parsed }, true);
    }
    return toolResult(parsed);
  } catch (err) {
    return toolResult(
      { error: err instanceof Error ? err.message : "Failed to invoke /api/credit/pay" },
      true,
    );
  }
}

async function handleRpcMessage(msg: JsonRpcRequest, reqUrl: string, borrowerKey: string | null) {
  if (!msg || typeof msg.method !== "string") {
    return rpcErr(msg?.id, -32600, "Invalid Request");
  }

  switch (msg.method) {
    case "initialize":
      return rpcOk(msg.id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "x407-credit-mcp", version: "0.1.0" },
      });
    case "notifications/initialized":
      return null;
    case "ping":
      return rpcOk(msg.id, {});
    case "tools/list":
      return rpcOk(msg.id, { tools: ALL_TOOLS });
    case "tools/call": {
      const params = msg.params ?? {};
      const toolName = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      const read = READ_TOOLS.find((item) => item.name === toolName);
      if (read) {
        const value = read.parameter ? args[read.parameter] : undefined;
        if (read.parameter && (!Number.isSafeInteger(value) || Number(value) < 1)) return rpcOk(msg.id, toolResult({error: `${read.parameter} must be a positive integer`}, true));
        try {
          const response = await fetch(new URL(read.path + (read.parameter ? String(value) : ""), reqUrl));
          const payload = await response.json();
          return rpcOk(msg.id, toolResult(payload, !response.ok));
        } catch {
          return rpcOk(msg.id, toolResult({error: "Read request failed"}, true));
        }
      }
      if (toolName === "check_credit") {
        return rpcOk(msg.id, await handleCheckCredit(args));
      }
      if (toolName === "request_credit") {
        return rpcOk(msg.id, await handleRequestCredit(args, reqUrl, borrowerKey));
      }
      if (toolName === "find_offers") {
        return rpcOk(msg.id, await handleFindOffers(args));
      }
      return rpcErr(msg.id, -32602, `Unknown tool: ${toolName}`);
    }
    default:
      return rpcErr(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export function GET() {
  return NextResponse.json({
    name: "x407-credit-mcp",
    version: "0.1.0",
    protocolVersion: PROTOCOL_VERSION,
    mode: process.env.X407_DATA === "live" ? "live" : "mock",
    tools: ALL_TOOLS.map((t) => t.name),
  });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(rpcErr(null, -32700, "Parse error"), { status: 400 });
  }

  if (Array.isArray(body)) {
    const replies = (
      await Promise.all(body.map((item) => handleRpcMessage(item as JsonRpcRequest, req.url, req.headers.get("x-borrower-key"))))
    ).filter((r) => r !== null);
    if (replies.length === 0) return new NextResponse(null, { status: 204 });
    return NextResponse.json(replies);
  }

  const reply = await handleRpcMessage(body as JsonRpcRequest, req.url, req.headers.get("x-borrower-key"));
  if (reply === null) return new NextResponse(null, { status: 204 });
  return NextResponse.json(reply);
}
