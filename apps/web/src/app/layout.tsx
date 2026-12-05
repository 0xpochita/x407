import type { Metadata } from "next";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

export const metadata: Metadata = {
  title: "x407 Credit Console",
  description: "Working capital for AI agents on Hedera, with a public credit bureau on ENS.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full font-sans">
        <div className="flex h-dvh flex-col lg:flex-row">
          <Sidebar />
          <main className="min-h-0 min-w-0 flex-1 overflow-auto">{children}</main>
        </div>
      </body>
    </html>
  );
}
