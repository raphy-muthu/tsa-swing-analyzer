// Copies MediaPipe's WebAssembly runtime into public/ so the live check works offline
// (no CDN). Runs automatically before `npm run dev` and `npm run build`.
import { cpSync, mkdirSync, readdirSync } from "fs";
const src = "node_modules/@mediapipe/tasks-vision/wasm";
const dst = "public/mediapipe/wasm";
mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src)) if (!f.includes("module")) cpSync(`${src}/${f}`, `${dst}/${f}`);
console.log("MediaPipe wasm copied to", dst);
