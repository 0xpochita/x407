import { agents, publicAgent } from "@/lib/mock";

export function GET() {
  return Response.json(agents.map(publicAgent));
}
