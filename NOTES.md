# Novi vrtovi v2 — working notes

Private pitch demo. Never deploy, push to a public repo or upload. Local git only.

## Decisions
- 2026-11-28: on floor click the floors above **lift up and fade away** (owner's choice; replaces CLAUDE.md's earlier
  ghost-in-place idea; CLAUDE.md §4 updated).
- Toolchain: Node LTS in `~/.local/node` (`export PATH=~/.local/node/bin:$PATH`), Python venv in `tools/.venv`.
- Playwright uses the cached Chromium 1223 (`~/Library/Caches/ms-playwright`) when its own build is missing.

## Camera calibration (milestone 1)
Source: `01-zunanjost/hero/hero-dan.png` (2752×1536, AI render). Pipeline: `tools/run_all.sh`.

| | value |
|---|---|
| focal length | 2343.6 px (30.7 mm full-frame equivalent), principal point (1376, 714.0) |
| pose | level camera (pitch 0.48°, roll 0.11°), yaw 35.5° to the front facade |
| position | 9.0 m left of the near corner, 11.9 m above the P floor level, 39.4 m in front of the facade |
| fit | 192 edge probes, RMS 0.55 px, max 2.62 px (photo pixels); same numbers re-projected in Three.js |

Vanishing points: front facade (4660, 701), side facade (−296, 691), verticals parallel (two-point perspective).

## What is measured vs assumed (keep the UI honest)
- **Measured from the photo** (fixed by the 3.1 m floor height): block A front and side faces, white frame
  outline, block C front, both penthouse fronts with their roof kinks, balcony and window-head lines, floor bands.
- **Assumed** (one photo cannot show them): building depth beyond block A's side face (15.8 m used for every
  volume), white-frame protrusion 0.45 m, connector set back 6.5 m, penthouse depths, equal eave height of the two
  penthouses. These only matter when the camera leaves the photo pose.
- The P floor reads shorter (2.55 m from terrain to the first slab line) than the upper floors; that is how the
  render draws it.
- Not modelled: the low wing behind block A (far left, mostly behind trees) and the parapet gap above the white
  frame's left end. (The wing right of block C was added in M2.)

## World frame
Metres. Origin = near corner of block A at the P floor level line (balcony slab bottom = level·3.1 − 0.25).
X along the front facade (right), Y up, Z out of the front facade towards the camera.

## Milestones 2–3 (hero hover, transition, floor cut, panels)
- Data: `tools/build_plans.py` → `src/data/apartments.json` (v1 data.js, crops verified identical to v1: 0.000 m),
  `public/plans/<code>.jpg` (86, ≤1400 px), `public/gallery/<type>/*.webp` (59, ≤1400 px, checked: no people).
  Gallery rule: 1–2 rooms blok-B-interier · 3 rooms vzorčno-3 + opremljeno-3 · 4+ vzorčno-4 · B-5N penthouse.
- Layout (`src/three/layout.ts`): v1's two rows along a corridor in the middle of the 15.8 m deep footprint; the front
  row skips the recessed connector, rows follow the volumes on that level (the right wing only has P–3N), one uniform
  scale per floor: P 0.72 (gardens), 1N/2N 0.92, 3N 0.93, 4N 0.73 (the 110 m² corner flat B-4N-13), penthouse 0.95
  (penthouses on the main and right roofs). Balconies may reach 1.8 m past the facade, gardens 3.5 m. Illustrative.
- Massing additions: right wing (fitted from its window heads; P–3N), 20 balcony boxes back-projected from the photo
  (used by the hover band and the 3D model).
- Hero hover: raycast + depth pre-pass on the massing, warm fill + slab edges + CSS glow. Phones: the building fills
  the width under the header ('fit' layout), the card sits under the photo.
- Transition: the facades carry the photo (projective texturing from camera.json), so the dissolve is seamless; the
  floors above lift up (7 m + 2.2 m per level) and fade away carrying their own photo texture; the camera glides from
  the photo intrinsics to a centred frustum (power3.inOut 2.1 s) while the photo blends into plain building colours.
- Screenshots from M2 on are not committed (reproduce with `node scripts/shots.mjs m2`), reports are.
- Not done yet (M4–M6): collapsible phone sheet (the lengthwise floor view is narrow on phones), dark/dusk theme,
  performance pass, single-file offline build.

## Real data + interior renders (2026-11-29)
- Owner's decisions: use the developer's public sales list for rooms, net m², status and price
  (`tools/real_data.json`, 86 Block B entries: 3 available with prices, 83 sold); interior = one AI cutaway render per
  unique layout (43 layouts, `group_layouts()` in build_plans.py), generated in Higgsfield (Nano Banana Pro) from the
  layout's plan with two show-apartment photos as style references.
- The developer's site has no per-apartment interior photos; its 5 show-apartment sets are already in 03-notranjost.
- Render pack: `tools/render_pack/` — `plans/`, `style/`, `PROMPTS.md`, `layouts.json`; finished images go to
  `tools/render_pack/results/<layout>.png`, then `tools/build_plans.py` copies them to `public/renders/` and the
  apartment card shows them first (Notranjost | Tloris toggle, AI label).
- Upper floors always show "balkon / terasa" (v1's outdoor flag missed the balconies of the 01 and 08 layouts).

## Milestone 5 (phones, dusk, performance) — 2026-11-29
- Phones: floor view opens with the bottom sheet collapsed to its header (the 3D floor gets ~75 % of the screen);
  the grab handle toggles it and the camera refits; the apartment card opens the sheet fully.
- Dusk theme (sun/moon button, remembered): the hero photo is multiplied by rgb(128,140,182) in CSS and by the same
  tint (linear) in the projection shader, so the dissolve stays seamless; plain facades get a stylised window grid,
  ~60 % lit warm; evening hemisphere/sun light; night-blue veil. Needs `hero-noc.png` for a real evening hero.
- Rendering only when something changes (camera move, tween, hover, texture load). Floor view: 3.4 ms/frame at
  1440×860 DPR 2, 0.9 ms on the 390×820 phone emulation; transitions 53–60 fps (Apple GPU, ANGLE Metal).
- 3D labels have a 44 px hit area.

## Milestone 6 (single-file offline build) — 2026-11-30
- `npm run build` → `dist/` (normal, needs a server) and `dist-single/index.html` (one ~25 MB file: JS, CSS and every
  image from `public/` inlined as data URIs). Opens by double-click from file://, no server; only Google Fonts need
  internet (falls back to system fonts offline).
- How: `vite --mode single` uses vite-plugin-singlefile, `publicDir: false`, and aliases `src/assets.ts` (identity)
  to `src/assets.single.ts` (eager `import.meta.glob(..., '?inline')` of public images). Every runtime image path goes
  through `asset()`; the favicon is inlined in `transformIndexHtml`.
- Check: `node scripts/single-check.mjs` (Chromium, file://): hero, floor, all 86 cards, plan/render/gallery images,
  lightboxes, dark, desktop + phone, zero console errors, zero requests besides Google Fonts. All pass.
  The WebKit run renders fine but Playwright's WebKit mouse events land at wrong coordinates on this Mac, so it is not a
  reliable check yet; Safari not verified by hand.

## Pitch polish pass — 2026-11-30
- **One config file:** `src/config.ts` — `layoutIsReal` (false: "placement is illustrative" chip in the floor view, and the
  card hides "pogled", which comes from that placement), `smartFreeBelow` (0.2), sales contact (phones, email
  novivrtovi@novogradnje-maribor.si from their Novi vrtovi page, office Glavni trg 18, hours).
- Floor view: status tint is multiplied into the plan (available 0.72, reserved 0.66, sold 0.42), dark walls (#7a6d63),
  closer/higher camera, 14 px labels (filled green when available), thick status frames, faint ground shadow.
- Apartment card ends with "Naslednji korak": book a viewing (form pre-filled with the code) or, for sold flats,
  "Podobna prosta stanovanja" (floor view with only-available on; a floor with none points to floors that have some).
- Hero: sun panel folds into a round button (state in localStorage `nv-sun-open`); slim floor card on the lawn.
  `node scripts/shots.mjs polish` samples the hover model under every hero control: 0 at 1440×860 and 1280×720.
- Smart filter: "only available" turns on when <20 % are free on the floor or in the building (always, at 3/86), except
  on floors with none free (they point elsewhere instead); once the user toggles it, it stays their choice.
- Plans are WebP now (6.4 → 2.6 MB, no visible change). Sizes: dist/ 15.4 MB (200 files), dist-single 20.2 MB.
- **iCloud:** ~/Documents is synced ("Desktop & Documents"). Emptying dist/ and rewriting it made iCloud leave
  "<name> 2" copies (the 78 Finder-looking duplicates). dist/ is now built in place (`emptyOutDir: false`) and
  `npm run build` ends with `scripts/clean-dupes.mjs` (removes byte-identical copies + stale files).
- `scripts/single-check.mjs` reloads after its 20× sweep (a global timescale change mid-session left new tweens
  scheduled on the fast clock and the check timed out now and then).

## Demo status mix — 2026-11-30 (owner's decision)
- `config.demoStatuses: true` replaces the real statuses (3 of 86 free) with a fixed illustrative mix per floor
  (~35 % available, ~15 % reserved, rest sold; `src/data/demo.ts`, stable hash of the code): 31 / 14 / 41 overall.
  The 3 really free flats stay free with their real prices; the others say "Cena na povpraševanje" (no invented prices).
- The UI says so: hero source line "Statusi so ponazoritev · podatki: novogradnje-maribor.si", card/floor footnote
  "… Statusi so ponazoritev." Set `demoStatuses: false` to show the real sales list again.

## Published — 2026-12-01
- The developer approved; the owner published it as a portfolio piece on his own GitHub only:
  repo github.com/Selek07/novi-vrtovi-blok-b (public), site https://selek07.github.io/novi-vrtovi-blok-b/
  (GitHub Pages via .github/workflows/pages.yml; every push to main redeploys).
