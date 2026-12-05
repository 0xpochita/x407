import { expect, test } from "bun:test";
import { decideOffer } from "../src/pricing.js";

const offer = { seller: "B", buyer: "A", asset: "inference", amount: "100000", availableCredit: "200000", maxPrice: "150000" };
const fake = (text: string) => (async () => Response.json({ content: [{ type: "text", text }] })) as typeof fetch;
test("valid model decision is accepted only within the hard limits", async () => {
  expect(await decideOffer(offer, { apiKey: "fixture", fetchImpl: fake('{"accept":true,"reason":"within budget"}') })).toEqual({ accept: true, reason: "within budget", source: "llm" });
  expect((await decideOffer({ ...offer, maxPrice: "90000" }, { apiKey: "fixture", fetchImpl: fake('{"accept":true,"reason":"yes"}') })).accept).toBe(false);
});
test("invalid model output and missing keys fail closed", async () => {
  await expect(decideOffer(offer, { apiKey: "fixture", fetchImpl: fake('{"accept":"yes","reason":"x"}') })).rejects.toThrow("schema");
  await expect(decideOffer(offer, { apiKey: "" })).rejects.toThrow("LLM_API_KEY");
});
