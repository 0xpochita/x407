import { parsePaymentRequired, requestCredit } from "../../packages/sdk/src/index";
import { randomUUID } from "node:crypto";

const providerUrl = process.env.PROVIDER_URL;
const baseUrl = process.env.X407_BASE_URL;
const borrowerKey = process.env.BORROWER_KEY;
const label = process.env.BORROWER_LABEL;
const expectedPayTo = process.env.PROVIDER_ACCOUNT_ID;
const maxTinybar = process.env.MAX_TINYBAR;
if (!providerUrl || !baseUrl || !borrowerKey || !label || !expectedPayTo || !maxTinybar || !/^\d+$/.test(maxTinybar)) throw new Error("Set PROVIDER_URL, X407_BASE_URL, BORROWER_KEY, BORROWER_LABEL, PROVIDER_ACCOUNT_ID and MAX_TINYBAR");
const url = new URL(providerUrl);
if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("Provider URL must use HTTPS or localhost");
const initial = await fetch(url, { redirect: "error" });
// STATUS SDK-402: SELESAI | unit LOLOS | E2E LOLOS 2026-12-05 (0.0.7162784@1796487119.337496934)
const paymentRequired = await parsePaymentRequired(initial, { invoiceId: randomUUID() });
if (paymentRequired.accepts[0].payTo !== expectedPayTo || BigInt(paymentRequired.accepts[0].maxAmountRequired) > BigInt(maxTinybar)) throw new Error("Provider payment recipient or amount exceeds configured policy");
const { response, txId } = await requestCredit({ baseUrl, label, borrowerKey, paymentRequired, retry: (headers) => fetch(url, { headers, redirect: "error" }) });
const body = await response.text();
console.log(JSON.stringify({ status: response.status, txId, body }));
if (!response.ok) process.exitCode = 1;
