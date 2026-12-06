import { Suspense } from "react";
import { ConsoleSkeleton } from "@/components/console-skeleton";
import { DataProvider } from "@/components/data";
import { Sidebar } from "@/components/sidebar";
import { getSnapshot } from "@/lib/data";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const snapshot = await getSnapshot();
  return (
    <DataProvider value={snapshot}>
      <div className="flex h-dvh flex-col lg:flex-row">
        <Sidebar />
        <main className="min-h-0 min-w-0 flex-1 overflow-auto">
          {snapshot.errors.length > 0 && <p className="bg-bad-soft px-4 py-2 text-xs text-bad">Some live data could not be read: {snapshot.errors.join(", ")}.</p>}
          {children}
        </main>
      </div>
    </DataProvider>
  );
}
