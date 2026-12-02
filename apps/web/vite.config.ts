import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Files pdf.js loads at run time when importing a PDF: decoders of scanned images
 * (JPEG 2000, JBIG2) and colour profiles, fonts not embedded in the PDF, character
 * maps. Served under `pdfjs/` in development and copied there in the build, each
 * folder with its licences.
 */
function pdfjsAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const folders = ['wasm', 'cmaps', 'standard_fonts', 'iccs'];
  // The scripting sandbox (QuickJS) runs PDF forms' JavaScript: never used here.
  const files = folders.flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((name) => !name.startsWith('quickjs'))
      .map((name) => `${folder}/${name}`),
  );
  return {
    name: 'cablewire-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]!.replace(/^\//, ''));
        if (!files.includes(path)) return next();
        if (path.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        res.end(readFileSync(join(root, path)));
      });
    },
    generateBundle() {
      for (const path of files) {
        this.emitFile({
          type: 'asset',
          fileName: `pdfjs/${path}`,
          source: readFileSync(join(root, path)),
        });
      }
    },
  };
}

export default defineConfig({
  // Relative base so the static build works from any folder (GitHub Pages, intranet share).
  base: './',
  plugins: [
    svelte(),
    pdfjsAssets(),
    // Offline app: the service worker caches the built app (only in production builds).
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'CableWire',
        short_name: 'CableWire',
        description: 'Schemi elettrici nel browser, anche offline.',
        lang: 'it',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#e9ecef',
        theme_color: '#1d6fe0',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff,webmanifest}'],
        // Optional parts of jsPDF (HTML and canvas rendering) that CableWire never loads,
        // and pdf.js's fallbacks for browsers without WebAssembly.
        globIgnores: [
          '**/html2canvas-*.js',
          '**/purify.es-*.js',
          '**/index.es-*.js',
          '**/pdfjs/**/*_nowasm_fallback.js',
        ],
        // pdf.js's extra files are kept once used: importing works offline afterwards.
        runtimeCaching: [
          {
            urlPattern: /\/pdfjs\//,
            handler: 'CacheFirst',
            options: { cacheName: 'cablewire-pdfjs' },
          },
        ],
      },
    }),
  ],
});
