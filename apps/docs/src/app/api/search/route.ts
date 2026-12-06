import { source } from "@/lib/source";
import { createFromSource } from "fumadocs-core/search/server";

const api = createFromSource(source, { language: "english" });

type Hit = { id: string; type: string; content: string; url: string };

const LIMIT = 60;

/**
 * Same search as before, with one change in the order. The engine keeps only the 60 best text hits, and long tables
 * outscore short pages, so a page called "Vouchers" could be missing from a search for "voucher". Fetch more hits,
 * then put the pages whose title holds every search word first, and cut the list to LIMIT again.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("query") ?? "").trim().toLowerCase();
  if (!query) return Response.json([]);
  url.searchParams.set("limit", "400");
  const hits = (await (await api.GET(new Request(url, request))).json()) as Hit[];

  const groups: Hit[][] = [];
  for (const hit of hits) {
    if (hit.type === "page") groups.push([hit]);
    else groups[groups.length - 1]?.push(hit);
  }
  const words = query.split(/\s+/);
  const inTitle = (group: Hit[]) => words.every((word) => group[0].content.toLowerCase().includes(word));
  const ordered = [...groups.filter(inTitle), ...groups.filter((group) => !inTitle(group))];
  return Response.json(ordered.flat().slice(0, LIMIT));
}
