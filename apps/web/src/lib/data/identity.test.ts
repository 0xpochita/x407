import assert from "node:assert/strict";
import { registryPointsBack, selfIdentity } from "./identity";

// Real tokenURI(353) of the Hedera testnet IdentityRegistry, and the records read from ENS on 2026-12-06.
const uri = "data:application/json;base64,eyJ0eXBlIjoiaHR0cHM6Ly9laXBzLmV0aGVyZXVtLm9yZy9FSVBTL2VpcC04MDA0I3JlZ2lzdHJhdGlvbi12MSIsIm5hbWUiOiJ4NDA3IiwiZGVzY3JpcHRpb24iOiJDcmVkaXQgYWdlbnQgZm9yIEFJIGFnZW50czogcGF5cyB4NDAyIGludm9pY2VzIGluIEhCQVIgb24gSGVkZXJhIHRlc3RuZXQgZm9yIGFwcHJvdmVkIGJvcnJvd2VycywgYmlsbHMgcHJpbmNpcGFsICsgMSBIQkFSIHBlciBsb2FuIGVhY2ggZXBvY2guIiwic2VydmljZXMiOlt7Im5hbWUiOiJ3ZWIiLCJlbmRwb2ludCI6Imh0dHBzOi8veDQwNy5hcHAifSx7Im5hbWUiOiJFTlMiLCJlbmRwb2ludCI6ImFnZW50LmNyZWRpdC54NDA3LmV0aCIsInZlcnNpb24iOiJ2MSJ9XSwieDQwMlN1cHBvcnQiOmZhbHNlLCJhY3RpdmUiOnRydWUsInJlZ2lzdHJhdGlvbnMiOlt7ImFnZW50SWQiOjM1MywiYWdlbnRSZWdpc3RyeSI6ImVpcDE1NToyOTY6MHg4MDA0QTgxOEJGQjkxMjIzM2M0OTE4NzFiM2Q4NGM4OUE0OTRCRDllIn1dLCJzdXBwb3J0ZWRUcnVzdCI6WyJyZXB1dGF0aW9uIl19";
assert.equal(registryPointsBack(uri, "agent.credit.x407.eth", 353), true);
assert.equal(registryPointsBack(uri, "other.credit.x407.eth", 353), false);
assert.equal(registryPointsBack(uri, "agent.credit.x407.eth", 354), false);
assert.equal(registryPointsBack("https://x.example/a.json", "agent.credit.x407.eth", 353), false);

const id = selfIdentity(
  { name: "agent.credit.x407.eth", hederaAccount: null, context: null, endpoints: { web: null, mcp: null, a2a: null }, erc8004Verified: true, paymentPreference: [{ chainType: 0, chainId: BigInt(296), address: null }], ownedAccountsProofs: { accounts: ["0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb"], verified: [true] } },
  "0x8004A818BFB912233c491871b3d84c89A494BD9e",
  353,
  true,
);
assert.equal(id.registration!.key, "agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][353]");
assert.equal(id.paymentPreference, "HBAR on Hedera testnet (eip155:296)");
assert.deepEqual(id.ownedAccounts, [{ address: "0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb", verified: true }]);
console.log("identity ok");
