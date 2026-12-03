import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiProxy = {
  "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  build: {
    rolldownOptions: {
      input: { app: "index.html", designSystem: "design-system.html", representatives: "representatives.html" },
    },
  },
});
