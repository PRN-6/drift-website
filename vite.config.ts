import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The nested folio reference has a separate entry point and dependency tree.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: "dist",
    assetsInlineLimit: 0,
  },
});
