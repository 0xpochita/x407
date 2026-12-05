import { parsePaymentRequired, requestCredit } from "../../packages/sdk/src/index";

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
const paymentRequired = await parsePaymentRequired(initial);
if (paymentRequired.accepts[0].payTo !== expectedPayTo || BigInt(paymentRequired.accepts[0].maxAmountRequired) > BigInt(maxTinybar)) throw new Error("Provider payment recipient or amount exceeds configured policy");
const { response, txId } = await requestCredit({ baseUrl, label, borrowerKey, paymentRequired, retry: (headers) => fetch(url, { headers, redirect: "error" }) });
console.log(JSON.stringify({ status: response.status, txId, body: await response.text() }));
