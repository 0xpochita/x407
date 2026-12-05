---
name: hedera-agent-kit
description: Hedera Agent Kit JS v4 (@hashgraph/hedera-agent-kit) for x407 - core plugins and tool names (HBAR, HTS, HCS, account / topic / tx queries), framework toolkits (Vercel AI SDK, LangChain, MCP), AgentMode, hooks and policies (HcsAuditTrailHook, MaxRecipientsPolicy), calling tools without an LLM via HederaAgentAPI, and when to skip the kit and call the SDK directly. Use when someone mentions Hedera Agent Kit, hedera-agent-kit, HederaAIToolkit, HederaLangchainToolkit, allCorePlugins, transfer_hbar_tool, or wants an LLM to operate Hedera.
---

# Hedera Agent Kit (JS, v4)

## What it is
LLM tool adapters over the Hiero SDK. A **plugin** groups **tools**. A tool has a `method` string, a zod `parameters` schema and `execute(client, context, params)`. Framework toolkits turn the tools into AI SDK / LangChain / ADK / MCP tools.

Core plugins (`@hashgraph/hedera-agent-kit/plugins`, or all of them via `allCorePlugins`):
| Plugin | Tool methods (selection) |
|---|---|
| `coreAccountPlugin` | `transfer_hbar_tool`, create/update/delete account, HBAR/token allowances, sign/delete schedule |
| `coreAccountQueryPlugin` | `get_hbar_balance_query_tool`, `get_account_query_tool`, `get_account_token_balances_query_tool` |
| `coreConsensusPlugin` | `create_topic_tool`, `submit_topic_message_tool`, update/delete topic |
| `coreConsensusQueryPlugin` | `get_topic_messages_query_tool`, `get_topic_info_query_tool` |
| `coreTokenPlugin` | create/mint/transfer/airdrop fungible and NFT, associate/dissociate, update token |
| `coreTokenQueryPlugin` | `get_token_info_query_tool`, `get_pending_airdrop_tool` |
| `coreEVMPlugin`, `coreEVMQueryPlugin` | create/transfer ERC-20, create/mint/transfer ERC-721, `get_contract_info_query_tool` |
| `coreMiscQueriesPlugin` | `get_exchange_rate_tool` |
| `coreTransactionQueryPlugin` | `get_transaction_record_query_tool` |
Each plugin also exports `<plugin>ToolNames` constants, for example `coreAccountPluginToolNames.TRANSFER_HBAR_TOOL`. Query tools read the mirror node (`https://testnet.mirrornode.hedera.com/api/v1`), not the removed `AccountBalanceQuery`.

## Packages (pnpm)
```bash
pnpm --filter @x407/web add @hiero-ledger/sdk @hashgraph/hedera-agent-kit @hashgraph/hedera-agent-kit-ai-sdk
```
- Core: `@hashgraph/hedera-agent-kit` (4.2.0 in repo). Subpaths: `.`, `/plugins`, `/hooks`, `/policies`. Peer dependency: `@hiero-ledger/sdk ^2.90.1`.
- Toolkits: `-ai-sdk` (peer `ai ^7`), `-langchain` (peer `langchain ^1`, `@langchain/core ^1`), `-adk`, `-mcp`, `-elizaos`.
- v3 used the unscoped `hedera-agent-kit` package with bundled toolkits. Older docs snippets importing from `'hedera-agent-kit'` or `@hashgraph/sdk` are stale. See the v3 to v4 migration guide.

## Minimal setup (Vercel AI SDK, server route)
```ts
import { Client, PrivateKey } from "@hiero-ledger/sdk";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { coreAccountQueryPlugin, coreConsensusPlugin } from "@hashgraph/hedera-agent-kit/plugins";
import { HederaAIToolkit } from "@hashgraph/hedera-agent-kit-ai-sdk";
import { generateText, stepCountIs, wrapLanguageModel } from "ai";

const client = Client.forTestnet().setOperator(
  process.env.HEDERA_ACCOUNT_ID!,
  PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!),
);
const toolkit = new HederaAIToolkit({
  client,
  configuration: {
    plugins: [coreAccountQueryPlugin, coreConsensusPlugin], // opt in explicitly; avoid allCorePlugins
    context: { mode: AgentMode.AUTONOMOUS, accountId: process.env.HEDERA_ACCOUNT_ID },
  },
});
const { text } = await generateText({
  model: wrapLanguageModel({ model /* your provider model */, middleware: toolkit.middleware() }),
  tools: toolkit.getTools(),
  messages: [{ role: "user", content: "what's my balance?" }],
  stopWhen: stepCountIs(2),
});
```
`configuration.tools: string[]` narrows the tool set further by method name.

## Without an LLM (deterministic call)
```ts
import { HederaAgentAPI, AgentMode, type Context } from "@hashgraph/hedera-agent-kit";
import { coreAccountQueryPlugin } from "@hashgraph/hedera-agent-kit/plugins";

const context: Context = { mode: AgentMode.AUTONOMOUS, accountId: process.env.HEDERA_ACCOUNT_ID };
const api = new HederaAgentAPI(client, context, coreAccountQueryPlugin.tools(context));
const out = JSON.parse(await api.run("get_hbar_balance_query_tool", { accountId: "0.0.1234" }));
```
`run()` returns the JSON-stringified tool output. `listTools()` gives `{ method, name, description }`.

## Modes
- `AgentMode.AUTONOMOUS`: signs with the operator and executes.
- `AgentMode.RETURN_BYTES`: freezes and returns unsigned bytes for someone else to sign (human in the loop, or a borrower-signed transaction).
- Custom modes (`CUSTOM_EXECUTE_TX`, `CUSTOM_RETURN_BYTES`) need `context.transactionStrategy`. Otherwise `HederaAgentAPI` throws.

## Hooks and policies (`context.hooks`)
```ts
import { HcsAuditTrailHook } from "@hashgraph/hedera-agent-kit/hooks";
import { MaxRecipientsPolicy, RejectToolPolicy } from "@hashgraph/hedera-agent-kit/policies";
context.hooks = [
  new HcsAuditTrailHook(["transfer_hbar_tool"], process.env.HCS_TOPIC_ID!), // topic must already exist
  new MaxRecipientsPolicy(1),
  new RejectToolPolicy(["delete_account_tool"]),
];
```
- Policies and hooks share the one `hooks` array. A policy is a hook that can block.
- `HcsAuditTrailHook` works only in AUTONOMOUS / CUSTOM_EXECUTE_TX and throws in RETURN_BYTES. It logs HCS failures with `console.error` and does not abort. A paid (HIP-991) topic can drain the logging account.
- There is no built-in max-amount policy. Write one by extending `AbstractPolicy` (`name`, `description`, `relevantTools`, and an override such as `shouldBlockPostParamsNormalization(params, method)`, the one `MaxRecipientsPolicy` uses).

## x407: kit or SDK directly?
Use the **SDK directly** (see `hedera-sdk-js`, `hedera-consensus-service`) for the money path: loan decisions, x402 payments (`hedera-x402-payments`), invoice idempotency, HCS decision logs. Reasons:
- `transfer_hbar_tool` takes `amount` as a **float HBAR number**. x407 must use integer tinybars.
- An LLM chooses the tool arguments. A credit agent must not let a model pick recipient or amount without deterministic checks.
- The audit hook fails open.

Use the **kit** for:
- A chat / ops assistant over x407 (read-only query plugins: balances, topic messages, transaction records, exchange rate).
- Exposing Hedera tools to borrower agents through `@hashgraph/hedera-agent-kit-mcp`.
- Prototyping. Keep `plugins` minimal and add `RejectToolPolicy` for anything destructive.

## Gotchas
- `Client` must have a ledger set (`Client.forTestnet()`), or `HederaAgentAPI` throws "Client must be connected to a network".
- Use the Node.js runtime in Next.js (gRPC SDK), never Edge (verify). Read keys only from env, never `NEXT_PUBLIC_`.
- Plugins are opt-in in v4. An empty config exposes no tools.

## Sources
- https://github.com/hashgraph/hedera-agent-kit-js (packages/core/src/plugins, shared/api.ts, shared/configuration.ts, hooks, policies, package.json files)
- https://github.com/hashgraph/hedera-agent-kit-js/blob/main/docs/HOOKS_AND_POLICIES.md
- https://docs.hedera.com/solutions/ai/agent-kit/js/quickstart.md
- https://docs.hedera.com/solutions/ai/agent-kit/js/plugins.md
- https://docs.hedera.com/solutions/ai/agent-kit/js/migration-guide.md
- https://docs.hedera.com/llms.txt
