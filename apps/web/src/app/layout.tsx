import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "x407 Console",
  description: "A barter protocol for AI agents on Hedera testnet: signed IOUs cleared in open cycles, with a credit layer and limits public on ENS.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full font-sans">{children}</body>
    </html>
  );
}
