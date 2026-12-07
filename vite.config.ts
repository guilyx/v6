import { defineConfig, type Plugin } from "vite";

/**
 * Two small things for the first paint:
 * - the stylesheet (about 4 KB gzipped) goes inline, so the page doesn't wait a round trip for it;
 * - the fonts the first screen uses are preloaded, so they arrive with the HTML instead of after the CSS.
 */
function firstPaint(): Plugin {
  return {
    name: "v6-first-paint",
    apply: "build",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        for (const [name, chunk] of Object.entries(bundle)) {
          if (chunk.type !== "asset" || !name.endsWith(".css")) continue;
          const link = new RegExp(`<link rel="stylesheet"[^>]*href="/${name.replace(/[.]/g, "\\.")}"[^>]*>`);
          if (!link.test(html)) continue;
          html = html.replace(link, () => `<style>${String(chunk.source)}</style>`);
          delete bundle[name];
        }
        const fonts = Object.keys(bundle).filter((n) => /geist-latin-wght-normal|dotgothic16/.test(n));
        const preload = fonts.map((n) => `<link rel="preload" href="/${n}" as="font" type="font/woff2" crossorigin>`).join("");
        return html.replace("</title>", `</title>${preload}`);
      },
    },
  };
}

export default defineConfig({
  plugins: [firstPaint()],
  build: {
    target: "es2022",
    // the narration is the only big file, and it loads when you press play
    assetsInlineLimit: 4096,
    // three.js is most of the scene's chunk; it loads after the first paint, so its size is a known cost
    chunkSizeWarningLimit: 700,
  },
});
