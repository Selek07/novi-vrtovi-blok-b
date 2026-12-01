# Novi vrtovi · Blok B — interactive 3D apartment configurator

Pitch demo for Novogradnje Maribor (project Novi vrtovi, Block B). The hero photo of the building opens into a
camera-matched 3D model: choose a floor, see every apartment on the real plan, open an apartment card with the
AI interior visualisation, plan, gallery and contact. Slovenian and English, light and evening theme, phone and desktop.

**Live demo:** https://selek07.github.io/novi-vrtovi-blok-b/

> Portfolio piece, published with the developer's approval (2026-12-01). Apartment placement inside each floor
> and the sales statuses are illustrative; the site says so. Building, plans and renders © Novogradnje Maribor.

## Publish as a link (GitHub Pages)

The repository already contains the workflow (`.github/workflows/pages.yml`). It does nothing while the repo is private.

1. Repo **Settings → General → Danger Zone → Change visibility → Public**.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Actions → Deploy to GitHub Pages → Run workflow** (afterwards every push to `main` redeploys).
4. After about a minute the site is at `https://<your-username>.github.io/<repo-name>/`.

## Run it on your Mac

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # dist/ (website) and dist-single/index.html (one offline file for meetings)
```

Node 20.19+ or 22.12+ is needed. `dist-single/index.html` opens by double-click, no internet needed except fonts.

## Settings

Everything that is a setting lives in `src/config.ts`:

| setting | what it does |
|---|---|
| `layoutIsReal` | `false` shows "apartment placement is illustrative"; set `true` once whole-floor plans are in |
| `demoStatuses` | `true` shows an illustrative mix of available / reserved / sold; `false` shows the real sales list |
| `smartFreeBelow` | "only available" turns on by itself when fewer than this share of flats are free |
| `contact` | sales phones, email, office address and hours shown in every apartment card |

## Folders

| path | what |
|---|---|
| `src/` | the app (TypeScript, three.js, GSAP); `src/data/` holds the calibrated camera, massing, apartments |
| `public/` | hero photo, floor plans, AI interior renders, gallery, logo |
| `scripts/` | Playwright checks (`shots.mjs`, `single-check.mjs`) and the build cleanup |
| `tools/` | Python pipeline: camera calibration, plans, balcony traces, assets |
| `NOTES.md` | working notes and decisions |
