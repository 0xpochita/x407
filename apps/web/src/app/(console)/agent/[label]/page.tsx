import { notFound } from "next/navigation";
import { Console } from "@/components/console";
import { getSnapshot } from "@/lib/data";
import { findIn } from "@/lib/data/types";
import { agents } from "@/lib/mock";

// Sample labels for the build only; the page itself checks the current snapshot.
export function generateStaticParams() {
  return agents.filter((a) => !a.isSelf).map((a) => ({ label: a.label }));
}

// The skeleton for this route is loading.tsx.
export default async function AgentPage({ params }: PageProps<"/agent/[label]">) {
  const { label } = await params;
  if (!findIn((await getSnapshot()).agents, label)) notFound();
  return <Console />;
}
