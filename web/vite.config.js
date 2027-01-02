import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs separately (python server.py on :5050); Vite forwards /api to it.
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { "/api": "http://localhost:5050" } },
  // The 3D view (three.js) is about 505 kB. It is downloaded only when someone opens it, so don't warn about it.
  build: { chunkSizeWarningLimit: 600 },
  // npm run test:screens. The engine tests (*.test.js) run with node --test instead: npm test.
  test: { environment: "jsdom", include: ["src/**/*.test.jsx"], testTimeout: 15000 },
});
