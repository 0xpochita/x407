// Script and connection policy for the web app, one static header set from next.config.ts.
//
// Why not a per-request nonce: the app uses cacheComponents (partial prerendering). A prerendered page is built without a
// request, so its scripts cannot carry a nonce, and the inline RSC payload scripts differ per request, so no hash list works.
// A nonce policy was tried on a production build: every script of /market was blocked and the page stayed on its loading
// text. Script injection is therefore limited by: no eval, no external script host, no object/base/frame/form escape hatches,
// connect-src limited to this origin (an injected script cannot send data to another host).
//
// What the browser really needs (checked in the client components): same-origin fetch to /api/*, images and fonts from this
// origin, and the injected EIP-1193 wallet (window.ethereum, no host: the wallet talks to its own RPC). HashScan, ENS and
// Hedera links are plain <a href> navigations, which a CSP does not restrict.

export function buildCsp({ dev = false }: { dev?: boolean } = {}): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline' is required by the prerendered pages (see above). 'unsafe-eval' only for the dev server.
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    // Inline style attributes are used in the components (style={{ ... }}) and cannot carry a nonce.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    // Only this origin. The wallet provider is injected into the page and needs no entry; no RPC is called from the browser.
    "connect-src": ["'self'", ...(dev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : [])],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "frame-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/** Headers for every route, API included. */
export function securityHeaders({ dev = false }: { dev?: boolean } = {}): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: buildCsp({ dev }) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ];
}
