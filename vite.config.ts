import { defineConfig } from 'vite'

// Private pitch demo: never deploy publicly. `npm run build` adds the single-file offline build in milestone 6.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  build: { target: 'es2022', outDir: 'dist', assetsInlineLimit: 0 },
})
