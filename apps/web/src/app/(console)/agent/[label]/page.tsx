import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Console } from "@/components/console";
import { getSnapshot } from "@/lib/data";
import { findIn } from "@/lib/data/types";
import { agents } from "@/lib/mock";

// Sample labels for the build only; the page itself checks the current snapshot.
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
  if (!findIn((await getSnapshot()).agents, label)) notFound();
  return <Console />;
}
