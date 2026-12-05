// Server-only: copy epoch events of the circle into the HCS audit log, once each.
import { getAdapters } from "../data/adapters";
import { readCircle } from "./chain";
import { unloggedEpochEvents } from "./model";

export async function logEpochEvents() {
  const { events } = await readCircle();
  const { hcs } = getAdapters();
  const logged = new Set((await hcs.read()).filter((r) => r.type === "epoch").map((r) => `${r.reason}:${r.txId}`));
  const published = [];
  for (const e of unloggedEpochEvents(events, logged)) {
    // reason = contract event name, txId = its transaction hash.
    const res = await hcs.publish({ v: 1, type: "epoch", stream: "internal-ledger", epoch: e.epoch, reason: e.name, txId: e.txHash, ts: new Date().toISOString() });
    published.push({ ...e, sequenceNumber: res.sequenceNumber });
  }
  return { published };
}
