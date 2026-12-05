import { readFileSync } from "node:fs";
import { CreditOfficer } from "../../apps/web/src/lib/data/llm";

// Rule-only spike: the sandbox receives no LLM credential.
delete process.env.LLM_API_KEY;
const input = JSON.parse(readFileSync("/workspace/input.json", "utf8"));
const proposal = await new CreditOfficer().proposeLimit(input);
process.stdout.write(JSON.stringify(proposal));
