"use client";

import { usePathname } from "next/navigation";
import { ConsoleCanvasSkeleton, DashboardSkeleton, JoinSkeleton, LedgerSkeleton, MarketSkeleton, OperatorSkeleton, SidebarSkeleton } from "./skeleton";

/** Whole-console fallback: the sidebar frame plus the skeleton of the page being opened. */
export function ConsoleSkeleton() {
  const path = usePathname();
  const page = path.startsWith("/ledger") ? <LedgerSkeleton /> : path.startsWith("/market") ? <MarketSkeleton /> : path.startsWith("/operator") ? <OperatorSkeleton /> : path.startsWith("/join") ? <JoinSkeleton /> : path === "/network" || path.startsWith("/agent/") ? <ConsoleCanvasSkeleton /> : <DashboardSkeleton />;
  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <SidebarSkeleton>{page}</SidebarSkeleton>
    </div>
  );
}
