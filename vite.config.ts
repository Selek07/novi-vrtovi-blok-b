import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Private pitch demo: never deploy publicly, never upload.
// `vite build` → dist/ (index.html + assets + public/ copied next to it, needs a static server).
// `vite build --mode single` → dist-single/index.html: one self-contained file (JS, CSS and every image from
// public/ inlined as data URIs) that opens by double-click from file:// with no server and no internet
// (only the Google Fonts need a connection; without it the page falls back to system fonts).
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** Inlines the favicon (index.html points at public/brand/favicon.png, which the single file can't reach). */
function inlineFavicon(): Plugin {
  return {
    name: 'nv-inline-favicon',
    transformIndexHtml(html) {
      const b64 = readFileSync(here('./public/brand/favicon.png')).toString('base64')
      return html.replace('href="brand/favicon.png"', `href="data:image/png;base64,${b64}"`)
    },
  }
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single'
  return {
    base: './',
    server: { port: 5173, strictPort: true, host: '127.0.0.1' },
    // single: don't copy public/ (everything is inlined); swap the asset resolver for the inlining one
    publicDir: single ? false : 'public',
    resolve: single ? { alias: [{ find: /^(\.\.?\/)+assets$/, replacement: here('./src/assets.single.ts') }] } : {},
    plugins: single ? [viteSingleFile({ removeViteModuleLoader: true }), inlineFavicon()] : [],
    build: single
      ? { target: 'es2022', outDir: 'dist-single', emptyOutDir: true, assetsInlineLimit: Number.MAX_SAFE_INTEGER, chunkSizeWarningLimit: 100000, reportCompressedSize: false }
      // dist/ is overwritten in place, not emptied: deleting and recreating folders inside an iCloud-synced
      // ~/Documents makes iCloud leave "<name> 2" copies. scripts/clean-dupes.mjs prunes stale files afterwards.
      : { target: 'es2022', outDir: 'dist', assetsInlineLimit: 0, emptyOutDir: false },
  }
})
