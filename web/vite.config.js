import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs separately (python server.py on :5050); Vite forwards /api to it.
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { "/api": "http://localhost:5050" } },
});
