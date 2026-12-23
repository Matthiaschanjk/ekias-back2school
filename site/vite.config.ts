import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/ekias-back2school/", // the repo's name, because GitHub Pages serves the site from there
  plugins: [preact()],
  build: { target: "es2022", assetsInlineLimit: 0 },
  server: { port: 5173, strictPort: true, fs: { allow: [".."] } }, // the code in shared/ is one level up
  preview: { port: 4173, strictPort: true },
});
