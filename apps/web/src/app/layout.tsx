import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Rail } from "@/components/rail";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "x407 Credit",
  description: "Credit agent for AI agents on Hedera, with a public credit bureau on ENS.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <Rail />
        <div className="pb-20 sm:pb-0 sm:pl-[72px]">
          <div className="bg-warn-soft px-4 py-1.5 text-center text-xs text-warn">
            Mode mock: data contoh, belum terhubung ke Hedera testnet atau ENS Sepolia.
          </div>
          {children}
        </div>
      </body>
    </html>
  );
}
