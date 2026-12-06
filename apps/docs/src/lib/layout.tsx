import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export const LIVE_URL = "https://x407-live.vercel.app";
export const GITHUB_URL = "https://github.com/0xpochita/x407";

const wordmark = "url(/logo/x407-wordmark.png) left center / contain no-repeat";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2">
          <span aria-label="x407" role="img" className="block h-6 w-[70px] bg-[#111] dark:bg-[#ededed]" style={{ mask: wordmark, WebkitMask: wordmark }} />
          <span className="border border-[#111]/30 px-1.5 py-0.5 text-[10px] tracking-widest uppercase">docs</span>
        </span>
      ),
      url: "/",
    },
    links: [
      { text: "App", url: LIVE_URL, external: true },
      { text: "Market", url: `${LIVE_URL}/market`, external: true },
      { text: "MCP", url: `${LIVE_URL}/mcp`, external: true },
    ],
    githubUrl: GITHUB_URL,
  };
}
