// Server-only: copy clearing and settlement events into the HCS audit log, once each.
import { getAdapters } from "../data/adapters";
import { circleEvents } from "./read";
import { unlogged } from "./views";

export async function logCircleEvents() {
  const events = await circleEvents();
  const { hcs } = getAdapters();
  const logged = new Set((await hcs.read()).filter((r) => r.type === "epoch").map((r) => `${r.reason}:${r.txId}`));
  const published = [];
  // A few per call keeps the request inside its time limit; call again for the rest.
  for (const e of unlogged(events, logged).slice(0, 10)) {
    const res = await hcs.publish({ v: 1, type: "epoch", stream: "internal-ledger", epoch: e.epoch, reason: e.name, txId: e.txHash, ts: new Date().toISOString() });
    published.push({ ...e, sequenceNumber: res.sequenceNumber });
  }
  return { published, left: Math.max(0, unlogged(events, logged).length - published.length) };
}
