import assert from "node:assert/strict";
import nextConfig from "../../../next.config";
import { buildCsp, securityHeaders } from "./csp";

const parse = (csp: string) => Object.fromEntries(csp.split("; ").map((d) => { const [n, ...v] = d.split(" "); return [n, v]; }));

const prod = parse(buildCsp());
assert.deepEqual(prod["default-src"], ["'self'"]);
// No eval and no external script host in production.
assert.ok(!prod["script-src"].includes("'unsafe-eval'"));
assert.ok(prod["script-src"].every((v) => v.startsWith("'")), "script-src has no host");
// The browser only talks to this origin (the wallet is injected, no host).
assert.deepEqual(prod["connect-src"], ["'self'"]);
for (const name of ["object-src", "frame-src", "frame-ancestors"]) assert.deepEqual(prod[name], ["'none'"], name);
assert.deepEqual(prod["base-uri"], ["'self'"]);
assert.deepEqual(prod["form-action"], ["'self'"]);
for (const [name, values] of Object.entries(prod)) assert.ok(!values.includes("*") && !values.includes("http:") && !values.includes("https:"), `${name} has no wildcard`);

// The dev server needs eval and its websocket, and nothing else.
const dev = parse(buildCsp({ dev: true }));
assert.ok(dev["script-src"].includes("'unsafe-eval'"));
assert.ok(dev["connect-src"].some((v) => v.startsWith("ws://localhost")));

const names = securityHeaders().map((h) => h.key);
for (const key of ["Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options", "Permissions-Policy"]) assert.ok(names.includes(key), key);
assert.equal(securityHeaders().find((h) => h.key === "X-Content-Type-Options")?.value, "nosniff");

// next.config.ts applies them to every path, API routes included.
const rules = await nextConfig.headers?.();
const all = rules?.find((r) => r.source === "/:path*");
assert.ok(all, "headers rule for every path");
assert.ok(all.headers.some((h) => h.key === "Content-Security-Policy" && h.value.includes("frame-ancestors 'none'")));

console.log("csp ok");
