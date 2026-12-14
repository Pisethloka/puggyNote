import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function stripLegacyWebfonts(): Plugin {
  return {
    name: "strip-legacy-webfonts",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (!cleanId.endsWith(".css")) return null;
      if (!cleanId.includes("katex") && !cleanId.includes("@fontsource")) {
        return null;
      }
      const next = code.replace(
        /,\s*url\([^)]+\.(?:woff|ttf|eot)[^)]*\)\s*format\(['"]?(?:woff|truetype|embedded-opentype)['"]?\)/gi,
        ""
      );
      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig({
  root: path.resolve(__dirname, "desktop"),
  publicDir: path.resolve(__dirname, "desktop/public"),
  plugins: [stripLegacyWebfonts(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: path.resolve(__dirname, "dist-desktop"),
    emptyOutDir: true,
    target: "es2022",
    cssMinify: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "tiptap-vendor",
              test: /node_modules[\\/](@tiptap|prosemirror-|orderedmap|rope-sequence|w3c-keyname|linkifyjs)[\\/]/,
            },
            {
              name: "highlight-core",
              test: /node_modules[\\/](lowlight|highlight\.js[\\/]lib[\\/]core|hast-|unist-|comma-separated-tokens|property-information|space-separated-tokens|devlop|fault)[\\/]/,
            },
            {
              name: "katex-vendor",
              test: /node_modules[\\/]katex[\\/]/,
            },
          ],
        },
      },
    },
  },
});
