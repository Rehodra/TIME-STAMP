import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

await Promise.all([
  build({
    entryPoints: [resolve(root, 'src/content/youtube.ts')],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    outfile: resolve(root, 'dist/content-youtube.js'),
  }),
  build({
    entryPoints: [resolve(root, 'src/content/meet.ts')],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    outfile: resolve(root, 'dist/content-meet.js'),
  }),
]);

// Copy onnxruntime-web WASM files locally into dist/ort-wasm/ for offline MV3 execution
const ortSrc = resolve(root, 'node_modules/onnxruntime-web/dist');
const ortDest = resolve(root, 'dist/ort-wasm');
mkdirSync(ortDest, { recursive: true });
for (const file of readdirSync(ortSrc)) {
  if (file.startsWith('ort-wasm-simd-threaded')) {
    cpSync(resolve(ortSrc, file), resolve(ortDest, file));
  }
}

console.log('Content scripts and local ONNX WASM assets built successfully.');
