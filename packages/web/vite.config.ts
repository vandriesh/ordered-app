import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Same-origin calls in dev (no CORS): /api/* → orders-api (:3000; the E2E stack sets API_URL)
    proxy: {
      "/api": { target: process.env.API_URL ?? "http://localhost:3000", rewrite: (path) => path.replace(/^\/api/, "") },
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
