import { source } from "@/lib/source";

export const revalidate = false;

export async function GET() {
  const parts = await Promise.all(
    source.getPages().map(async (p) => {
      const text = await p.data.getText("processed");
      return `# ${p.data.title} (${p.url})\n\n${p.data.description ? `${p.data.description}\n\n` : ""}${text}`;
    }),
  );
  return new Response(parts.join("\n\n---\n\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
