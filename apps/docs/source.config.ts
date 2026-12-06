import { defineConfig, defineDocs } from "fumadocs-mdx/config";
import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins";

export const docs = defineDocs({
  dir: "content/docs",
  docs: { postprocess: { includeProcessedMarkdown: true } },
});

// ```mermaid blocks become <Mermaid chart="..." />, rendered in the browser (src/components/mermaid.tsx).
export default defineConfig({
  mdxOptions: { remarkPlugins: [remarkMdxMermaid] },
});
