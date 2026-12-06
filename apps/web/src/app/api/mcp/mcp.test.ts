import assert from "node:assert/strict";
import { GET, POST } from "./route";

const prevData = process.env.X407_DATA;
process.env.X407_DATA = "mock";

try {
  // 1. GET health/discovery
  const getRes = GET();
  assert.equal(getRes.status, 200);
  const info = (await getRes.json()) as { name: string; tools: string[]; mode: string };
  assert.equal(info.name, "x407-credit-mcp");
  assert.equal(info.mode, "mock");
  assert.deepEqual(info.tools, ["check_credit", "request_credit", "find_offers", "circle_state", "epoch_report", "list_listings", "list_matches", "get_appraisal", "list_escrow_deals"]);

  // 2. initialize
  const initRes = await POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    }),
  );
  const initJson = (await initRes.json()) as { result: { serverInfo: { name: string } } };
  assert.equal(initJson.result.serverInfo.name, "x407-credit-mcp");

  // 3. tools/list
  const listRes = await POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    }),
  );
  const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
  assert.equal(listJson.result.tools.length, 9);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input) => {
      assert.equal(String(input), "http://localhost:3000/api/circle/epochs/133");
      return Response.json({ epoch: 133, remaining: "0" });
    };
    const res = await POST(new Request("http://localhost:3000/api/mcp", { method: "POST", body: JSON.stringify({jsonrpc:"2.0",id:8,method:"tools/call",params:{name:"epoch_report",arguments:{epoch:133}}}) }));
    const json = await res.json();
    assert.equal(JSON.parse(json.result.content[0].text).epoch, 133);
    const invalid = await POST(new Request("http://localhost:3000/api/mcp", { method: "POST", body: JSON.stringify({jsonrpc:"2.0",id:9,method:"tools/call",params:{name:"epoch_report",arguments:{epoch:"../private"}}}) }));
    assert.equal((await invalid.json()).result.isError, true);
  } finally { globalThis.fetch = originalFetch; }

  // 4. check_credit
  const checkRes = await POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "check_credit", arguments: { name: "nimbus" } },
      }),
    }),
  );
  const checkJson = (await checkRes.json()) as { result: { content: Array<{ text: string }>; isError: boolean } };
  assert.equal(checkJson.result.isError, false);
  const credit = JSON.parse(checkJson.result.content[0].text) as { limit: number; eligible: boolean };
  assert.equal(credit.limit, 6.25);
  assert.equal(credit.eligible, true);

  // 5. find_offers
  const offersRes = await POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "find_offers", arguments: { kind: "service", query: "inference" } },
      }),
    }),
  );
  const offersJson = (await offersRes.json()) as { result: { content: Array<{ text: string }> } };
  const offersBody = JSON.parse(offersJson.result.content[0].text) as { offers: Array<{ name: string }> };
  assert.equal(offersBody.offers.length, 1);
  assert.equal(offersBody.offers[0].name, "lumen.credit.x407.eth");

  // 6. invalid JSON -> -32700
  const badRes = await POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    }),
  );
  assert.equal(badRes.status, 400);

  console.log("mcp ok");
} finally {
  if (prevData === undefined) delete process.env.X407_DATA;
  else process.env.X407_DATA = prevData;
}
