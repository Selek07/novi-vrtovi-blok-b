/**
 * Resolves a path inside `public/` (e.g. 'plans/B-P-01.jpg') to a URL the page can load.
 * Normal builds and the dev server serve `public/` next to index.html, so the path is returned as is.
 * The single-file offline build (`vite build --mode single`) swaps this module for `assets.single.ts`,
 * which returns inlined data URIs, because file:// pages cannot load sibling files reliably.
 */
export function asset(path: string): string {
  return path
}
