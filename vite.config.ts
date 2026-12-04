import react from "@vitejs/plugin-react";
import { relative } from "node:path";
import { defineConfig, type Plugin } from "vite";

function chunkModules(): Plugin {
  let root = "";
  return {
    name: "shixu-chunk-modules",
    apply: "build",
    configResolved(config) { root = config.root; },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(item => item.type === "chunk");
      this.emitFile({
        type: "asset", fileName: ".vite/chunk-modules.json",
        source: JSON.stringify(Object.fromEntries(chunks.map(chunk => [chunk.fileName,
          Object.keys(chunk.modules).map(id => relative(root, id).replaceAll("\\", "/")).sort(),
        ])), null, 2),
      });
    },
  };
}

const apiProxy = {
  "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
};
const productInputs: Record<string, string> = { app: "index.html" };
const labInputs: Record<string, string> = { designSystem: "design-system.html", representatives: "representatives.html" };

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), chunkModules()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  build: {
    outDir: mode === "lab" ? "dist-lab" : "dist",
    manifest: true,
    rolldownOptions: {
      input: mode === "lab" ? labInputs : productInputs,
    },
  },
}));
