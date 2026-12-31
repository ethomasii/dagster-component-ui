import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { DESIGNER_META } from "./src/data/designer";

const SITE = "https://dagster-component-ui.vercel.app";

/** Link previews and many crawlers don't run JavaScript, so /designer gets a copy of index.html with its own title,
 *  description and picture. vercel.json serves it at /designer; the app in it is the same. */
function designerHtml(): Plugin {
  return {
    name: "designer-html",
    enforce: "post",
    apply: "build",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") return;
      const { title, description, image } = DESIGNER_META;
      const tags = [
        `<title>${title}</title>`,
        `<meta name="description" content="${description}" />`,
        `<link rel="canonical" href="${SITE}/designer" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:url" content="${SITE}/designer" />`,
        `<meta property="og:title" content="${title}" />`,
        `<meta property="og:description" content="${description}" />`,
        `<meta property="og:image" content="${SITE}${image}" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
      ].join("\n    ");
      const source = String(index.source).replace(/<title>.*?<\/title>/, () => tags);
      this.emitFile({ type: "asset", fileName: "designer.html", source });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), designerHtml()],
    publicDir: "public",
    // e.g. VITE_BASE=/my-repo/ for GitHub Pages project sites (also set in .env.production).
    base: env.VITE_BASE || "/",
  };
});
