import { defineConfig } from "vite";

// base "./": o site funciona em qualquer endereço (domínio próprio, subpasta, Netlify, Vercel, Cloudflare Pages…)
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  server: { host: true },
});
