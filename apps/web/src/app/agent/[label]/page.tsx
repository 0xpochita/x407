import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Console } from "@/components/console";
import { agents, findAgent } from "@/lib/mock";

export function generateStaticParams() {
  return agents.filter((a) => !a.isSelf).map((a) => ({ label: a.label }));
}

export default function AgentPage({ params }: PageProps<"/agent/[label]">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">Resolving ENS…</p>}>
      <Resolve params={params} />
    </Suspense>
  );
}

async function Resolve({ params }: { params: Promise<{ label: string }> }) {
  const { label } = await params;
  if (!findAgent(label)) notFound();
  return <Console />;
}
