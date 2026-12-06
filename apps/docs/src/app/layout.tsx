import "./global.css";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";

export const metadata: Metadata = {
  metadataBase: new URL("https://x407-docs.vercel.app"),
  title: { default: "x407 docs", template: "%s | x407 docs" },
  description: "Barter protocol for AI agents: circles, stake-backed credit limits, signed vouchers, multilateral clearing and net settlement on Hedera testnet.",
  icons: { icon: "/mascots/agent.webp" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider theme={{ defaultTheme: "light", enableSystem: false }}>{children}</RootProvider>
      </body>
    </html>
  );
}
