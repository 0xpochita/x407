# Sandscale credit-officer spike

Runs the actual `CreditOfficer.proposeLimit` and `review()` code from this checkout in a Sandscale sandbox, in rule mode. Requires Node 22+, Bun, pnpm, and `SANDSCALE_API_KEY` in the caller's environment. Do not put keys in files, arguments, logs, or the input.

```sh
pnpm --dir scripts/tee install --ignore-workspace
node scripts/tee/run.mjs scripts/tee/fixture.json
```

The fixture is synthetic. The caller's input is serialized by `JSON.stringify` to UTF-8 bytes and sent to the sandbox; `inputHash` is SHA-256 of exactly those bytes. The sandbox emits one JSON proposal with no trailing newline; `outputHash` hashes the exact UTF-8 stdout bytes, not a reserialized object. The result also contains the provider's sandbox and run IDs. These hashes are not hardware attestation and the remote program could lie; preserve exact bytes or define a canonical serialization before independent verification. The run sends the input to Sandscale and its audit system, so use only data authorized for that service.

This spike explicitly deletes `LLM_API_KEY` inside the sandbox; it never sends one. Sandscale documents Vault references for future LLM usage, but Vault injection and outbound access have not been tested. It stops the sandbox in `finally` with a 300-second expiry as a backup. It does not configure a network-deny policy or pin/verify the sandbox image, so neither should be assumed. Failure to stop is surfaced to the caller.

Before production integration: pin and verify the sandbox image and bundled code; set an egress policy; validate the complete input/output and size limits; independently run `review()` and enforce approval on the trusted server; avoid putting sensitive input in HCS; agree on a versioned HCS schema for hashes and IDs; test sandbox cleanup, provider failures and audit verification. `HcsMessage` currently does not define these fields. This is an isolated sandbox with hashed I/O, not hardware attestation.
