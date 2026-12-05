// Move HBAR from a test role back to x407. Usage: node refund-to-x407.mjs <role> <hbar>
import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { load, clientFor } from "./_secrets.mjs";
const [role, amt] = [process.argv[2], Number(process.argv[3])];
const o = load(); const c = clientFor(role);
const r = await new TransferTransaction().addHbarTransfer(o[role].accountId, new Hbar(-amt)).addHbarTransfer(o.x407.accountId, new Hbar(amt)).execute(c);
await r.getReceipt(c); console.log(role, "->x407", amt, r.transactionId.toString()); c.close(); process.exit(0);
