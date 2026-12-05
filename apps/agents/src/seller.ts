export type SellerTerms = { circle: `0x${string}`; seller: `0x${string}`; token: `0x${string}`; amount: string; resource: string };
export type VoucherResult = { ok: true; transactionHash: `0x${string}` } | { ok: false; reason: string };

/** Verifier must validate every voucher field, the current epoch and signature, and submit it on-chain. */
export type VoucherVerifier = (payment: unknown, terms: SellerTerms) => Promise<VoucherResult>;

/** Transport only: the supplied verifier is mandatory and the service is never delivered before it succeeds. */
export function createSeller(terms: SellerTerms, verifyAndRegister: VoucherVerifier) {
  const address = /^0x[\da-fA-F]{40}$/;
  const resource = new URL(terms.resource);
  const safeResource = resource.protocol === "https:" || (resource.protocol === "http:" && ["localhost", "127.0.0.1"].includes(resource.hostname));
  if (!address.test(terms.circle) || !address.test(terms.seller) || !address.test(terms.token) || !/^[1-9]\d{0,77}$/.test(terms.amount) || !safeResource || !verifyAndRegister) throw new Error("Invalid seller configuration");
  const requirements = { x402Version: 2, resource: { url: terms.resource }, accepts: [{ scheme: "x407-credit", network: "eip155:296", amount: terms.amount, payTo: terms.seller, asset: terms.token, extra: { circle: terms.circle, name: "X407", version: "1" } }] };
  const challenge = Buffer.from(JSON.stringify(requirements)).toString("base64");
  return async (req: Request): Promise<Response> => {
    const header = req.headers.get("payment-signature");
    if (!header) return Response.json(requirements, { status: 402, headers: { "PAYMENT-REQUIRED": challenge, "cache-control": "no-store" } });
    if (header.length > 16_384 || !/^[A-Za-z0-9+/]*={0,2}$/.test(header)) return Response.json({ error: "invalid payment header" }, { status: 400 });
    let payment: unknown;
    try { payment = JSON.parse(Buffer.from(header, "base64").toString("utf8")); }
    catch { return Response.json({ error: "invalid payment header" }, { status: 400 }); }
    const result = await verifyAndRegister(payment, terms);
    if (!result.ok) return Response.json({ error: result.reason }, { status: 402, headers: { "PAYMENT-REQUIRED": challenge } });
    return Response.json({ result: "demo service delivered", transactionHash: result.transactionHash }, { headers: { "cache-control": "no-store" } });
  };
}
