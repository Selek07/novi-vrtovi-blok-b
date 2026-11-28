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
- Not modelled yet: the low wing behind block A (far left) and the set-back wing right of block C (add in M2 so
  hover covers them), the parapet gap above the white frame's left end.

## World frame
Metres. Origin = near corner of block A at the P floor level line (balcony slab bottom = level·3.1 − 0.25).
X along the front facade (right), Y up, Z out of the front facade towards the camera.
