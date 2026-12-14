// Builds one file, build/core.js, that `rika ui` serves at /core/app.js: Three.js, Svelte and the CSS inside, so
// the kit itself keeps running on Bun alone. `bun run dev` serves index.html with the simulator.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte({ compilerOptions: { css: 'injected' } })],
  build: {
    outDir: 'build',
    emptyOutDir: true,
    lib: { entry: 'src/main.svelte.js', name: 'RikaCore', formats: ['iife'], fileName: () => 'core.js' },
    target: 'es2022',
    minify: true,
  },
});
