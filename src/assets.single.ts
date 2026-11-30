// Single-file build only (aliased in vite.config.ts): every image in public/ inlined as a data URI.
const files = import.meta.glob<string>('../public/**/*.{webp,png,jpg}', { eager: true, query: '?inline', import: 'default' })
const byPath: Record<string, string> = {}
for (const [k, v] of Object.entries(files)) byPath[k.replace(/^\.\.\/public\//, '')] = v

export function asset(path: string): string {
  const hit = byPath[path.replace(/^\.?\//, '')]
  if (!hit) console.warn(`[single] asset not inlined: ${path}`)
  return hit ?? path
}
