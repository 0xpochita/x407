export function GET() {
  return Response.json({ kinds: [{ x402Version: 2, scheme: "x407-credit", network: "eip155:296" }, { x402Version: 2, scheme: "exact", network: "hedera:testnet", asset: "0.0.0" }] }, { headers: { "cache-control": "no-store" } });
}
