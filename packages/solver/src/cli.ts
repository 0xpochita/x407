#!/usr/bin/env node
// x407-solver once | watch [seconds]
import type { Address, Hex } from "viem";
import { chainCircle } from "./chain.js";
import { runOnce } from "./run.js";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const [mode = "once", seconds = "30"] = process.argv.slice(2);
if (mode !== "once" && mode !== "watch") throw new Error("usage: x407-solver once | watch [seconds]");

const circle = chainCircle({
  circle: required("X407_CIRCLE_ADDRESS") as Address,
  privateKey: required("X407_SOLVER_PRIVATE_KEY") as Hex,
  rpcUrl: process.env.HEDERA_RPC_URL,
});

/** Asks the app to copy new clearing and settlement events to HCS. Skipped without an app URL and token. */
async function audit() {
  const url = process.env.X407_APP_URL;
  const token = process.env.OPERATOR_TOKEN;
  if (!url || !token) return;
  const res = await fetch(new URL("/api/circle/log", url), { method: "POST", headers: { authorization: `Bearer ${token}` } });
  console.log(`audit log: ${res.status} ${await res.text()}`);
}

do {
  try {
    const actions = await runOnce(circle);
    for (const a of actions) console.log(JSON.stringify(a));
    // Also on quiet passes: payments by debtors are logged too, and the mirror node lags behind.
    await audit();
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    if (mode === "once") process.exitCode = 1;
  }
  if (mode === "watch") await new Promise((r) => setTimeout(r, Math.max(5, Number(seconds) || 30) * 1000));
} while (mode === "watch");
