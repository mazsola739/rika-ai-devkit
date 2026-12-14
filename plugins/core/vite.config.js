// Builds one file, build/core.js, that `rika ui` serves at /core/app.js: Three.js (WebGPU build) and the CSS inside,
// so the kit itself keeps running on Bun alone. `bun run dev` serves index.html with the simulator.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'build',
    emptyOutDir: true,
    lib: { entry: 'src/main.js', name: 'RikaCore', formats: ['iife'], fileName: () => 'core.js' },
    target: 'es2022',
    minify: true,
  },
});
