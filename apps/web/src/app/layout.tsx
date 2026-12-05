import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "x407 Credit Console",
  description: "Working capital for AI agents on Hedera, with a public credit bureau on ENS.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full font-sans">{children}</body>
    </html>
  );
}
