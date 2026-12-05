// x407 sends HBAR to the EVM address of the other roles (auto-creates the accounts). Usage: node fund-test-accounts.mjs [hbarEach]
import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { load, clientFor, resolveAccount } from "./_secrets.mjs";
const each = Number(process.argv[2] ?? 2);
await resolveAccount("x407");
const c = clientFor("x407");
const o = load();
for (const role of ["test", "borrower", "provider"]) {
  if (o[role].accountId) continue;
  const res = await new TransferTransaction()
    .addHbarTransfer(o.x407.accountId, new Hbar(-each))
    .addHbarTransfer(`0x${o[role].evmAddress}`, new Hbar(each))
    .execute(c);
  await res.getReceipt(c);
  console.log(role, "funded", res.transactionId.toString());
}
await new Promise((r) => setTimeout(r, 6000));
for (const role of Object.keys(load())) console.log(role, await resolveAccount(role));
