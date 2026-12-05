// Resolve account ids from EVM addresses (mirror node) and print id + balance for each role. No keys printed.
import { load, resolveAccount } from "./_secrets.mjs";
for (const role of Object.keys(load())) {
  const a = await resolveAccount(role);
  console.log(role.padEnd(9), a ? `${a.id}  ${a.hbar} HBAR` : "not created yet");
}
