"""Apartment data, floor-plan images and gallery images for v2. Rerunnable, paths relative to this file.

1. Floor plans: every Block B plan in 02-tlorisi/seznam-stanovanj.csv (86, block G is skipped) is cropped to its
   content exactly like v1's tools/layout.py (pixels darker than 235, margin -4/+5 px), shrunk to <= 1400 px and saved
   as public/plans/<code>.webp. The crop size is checked against v1's cw/ch, because v1's wall rectangles are relative
   to that crop.
2. src/data/apartments.json: v1's per-apartment data from 06-spletna-stran/data.js (walls, crop size, rotation k,
   row, m2, rooms, placeholder price/status, view, outdoor). v1's x/z positions are dropped: v2 places apartments
   inside the calibrated massing at runtime (src/three/layout.ts).
3. Gallery: interior photos from 03-notranjost/ and 04-penthouse/ (never 05-dan-odprtih-vrat-samo-referenca/),
   <= 1400 px WebP in public/gallery/<type>/, listed in src/data/gallery.json with the rooms -> type mapping.
Run: tools/.venv/bin/python tools/build_plans.py
"""
from pathlib import Path
import csv
import json
import numpy as np
from PIL import Image

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent
ROOT = SITE.parent
PLANS_OUT = SITE / 'public' / 'plans'
GAL_OUT = SITE / 'public' / 'gallery'
DATA = SITE / 'src' / 'data'
MAX = 1400

GALLERY = {                                  # type id -> source folder (relative to the project root)
    'blok-b': '03-notranjost/blok-B-interier',
    'vzorcno-3': '03-notranjost/vzorcno-3-sobno',
    'opremljeno-3': '03-notranjost/opremljeno-3-sobno',
    'vzorcno-4': '03-notranjost/vzorcno-4-sobno',
    'penthouse': '04-penthouse',
}
FORBIDDEN = '05-dan-odprtih-vrat'


STATUS = {'PROSTO': 'available', 'REZERVIRANO': 'reserved', 'PRODANO': 'sold'}
REAL = TOOLS / 'real_data.json'                 # developer's public sales list (see "source" inside)
PACK = TOOLS / 'render_pack'                    # interior render pack (plans + prompts) for Higgsfield
RENDERS_IN = PACK / 'results'                   # drop generated images here as <layout>.png/.jpg/.webp
RENDERS_OUT = SITE / 'public' / 'renders'


def gallery_for(code, rooms):
    if '-5N-' in code:
        return ['penthouse']
    if rooms < 3:
        return ['blok-b']
    if rooms == 3:
        return ['vzorcno-3', 'opremljeno-3']
    return ['vzorcno-4']


def group_layouts(apts):
    """Apartments whose cropped plans match (same size, same drawing) share one layout id and one render."""
    groups = []
    for a in apts:
        sig = np.asarray(Image.open(PLANS_OUT / f"{a['code']}.webp").convert('L').resize((96, 96)), float) / 255
        for g in groups:
            b = g['first']
            if abs(a['cw'] - b['cw']) < 0.08 and abs(a['ch'] - b['ch']) < 0.08 and np.abs(sig - g['sig']).mean() < 0.035:
                g['codes'].append(a['code']); break
        else:
            groups.append(dict(first=a, sig=sig, codes=[a['code']]))
    out = []
    for i, g in enumerate(groups, 1):
        lid = f'L{i:02d}'
        for a in apts:
            if a['code'] in g['codes']:
                a['layout'] = lid
        out.append(dict(id=lid, codes=g['codes'], rep=g['first']))
    return out


def write_render_pack(apts, layouts, full):
    """Plans + prompts for the interior cutaway renders; imports any finished renders into public/renders/."""
    (PACK / 'plans').mkdir(parents=True, exist_ok=True)
    RENDERS_IN.mkdir(parents=True, exist_ok=True)
    RENDERS_OUT.mkdir(parents=True, exist_ok=True)
    lines = [PROMPT_HEAD]
    for L in layouts:
        a = L['rep']
        im = full[a['code']].copy(); im.thumbnail((2048, 2048), Image.LANCZOS)
        im.save(PACK / 'plans' / f"{L['id']}_{a['code']}.png")
        out = 'a private garden with lawn and a paved terrace' if a['floor'] == 0 else \
              'a large roof terrace with glass railing and outdoor furniture' if a['floor'] == 5 else \
              'a balcony with wood-slat railing'
        rooms = str(a['rooms']).replace('.', ',')
        lines.append(f"\n## {L['id']}  ({', '.join(L['codes'])})\nPlan: plans/{L['id']}_{a['code']}.png  ·  {rooms}-sobno, {a['m2']} m², {out}\n\n"
                     f"```\n{PROMPT.format(rooms=rooms, m2=a['m2'], outdoor=out)}\n```")
        src = next((p for p in RENDERS_IN.glob(f"{L['id']}.*") if p.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp')), None)
        if src:
            r = Image.open(src).convert('RGB'); r.thumbnail((1600, 1600), Image.LANCZOS)
            r.save(RENDERS_OUT / f"{L['id']}.webp", quality=82, method=6)
            for x in apts:
                if x['layout'] == L['id']:
                    x['render'] = f"renders/{L['id']}.webp"
    (PACK / 'PROMPTS.md').write_text('\n'.join(lines) + '\n')
    json.dump([dict(id=L['id'], codes=L['codes']) for L in layouts], open(PACK / 'layouts.json', 'w'), indent=1)


PROMPT_HEAD = """# Interior cutaway renders — Novi vrtovi Blok B (43 layouts cover all 86 apartments)

How to run (Higgsfield, Nano Banana Pro, image edit, 4:3 or 16:9, 2K):
1. References: the layout's plan from `plans/` plus `style/style-living.webp` and `style/style-kitchen.webp` (any order).
2. Paste the prompt of that layout. Generate 2 variants, keep the one whose walls match the plan best.
3. Save the chosen image as `results/<layout id>.png` (e.g. `results/L07.png`), then run
   `tools/.venv/bin/python tools/build_plans.py` — the site picks it up for every apartment with that layout.
Check before keeping: same rooms and walls as the plan, nothing added, no text or people in the image.
The site labels these images as an AI visualisation with symbolic furniture."""

PROMPT = ("Turn the black-and-white architectural floor plan drawing into a photorealistic 3D cutaway render of this exact apartment, "
          "seen from above at about 50 degrees, like an architectural dollhouse model: the roof removed and the walls cut "
          "at about 1.2 m so every room is visible. Keep the layout exactly as drawn in the floor plan - the same walls, rooms, doors, "
          "windows, kitchen, bathroom and proportions; do not add, remove or merge rooms, do not mirror it. "
          "It is a {rooms}-room apartment of {m2} m2 with {outdoor}. "
          "Furnish it in the style of the two interior photos: light oak parquet, white walls, white handleless kitchen with oak accents, "
          "light grey fabric sofa, beige and white textiles, bathrooms with large light grey tiles and a glass shower, "
          "anthracite window frames, warm natural daylight with soft shadows. "
          "Clean light warm-grey background around the model, high-end real estate visualisation, sharp, no text, no labels, "
          "no dimensions, no logos, no people. The small labels in the plan (such as PS, H, PS+SS or the apartment code) are "
          "only annotations: render those spots as plain white cupboards and do not write any letters in the image.")


def crop_box(im):
    L = np.array(im.convert('L'))
    ys, xs = np.where(L < 235)
    return int(xs.min()) - 4, int(ys.min()) - 4, int(xs.max()) + 5, int(ys.max()) + 5


def load_v1():
    s = (ROOT / '06-spletna-stran' / 'data.js').read_text()
    d = json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))
    return {a['code']: dict(a, floor=F['floor']) for F in d for a in F['apts']}


def main():
    PLANS_OUT.mkdir(parents=True, exist_ok=True)
    GAL_OUT.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    v1 = load_v1()
    real_src = json.load(open(REAL))
    real = {c: dict(status=STATUS[st], rooms=float(r), m2=m2, price=pr or 0) for c, st, r, m2, pr in real_src['apartments']}
    rows = [r for r in csv.DictReader(open(ROOT / '02-tlorisi' / 'seznam-stanovanj.csv')) if r['blok'] == 'B']
    apts, worst, full = [], 0.0, {}
    for r in rows:
        code = r['koda']
        im = Image.open(ROOT / r['datoteka']).convert('RGB')
        x0, y0, x1, y1 = crop_box(im)
        c = im.crop((x0, y0, x1, y1))
        cw, ch = (x1 - x0) / 100, (y1 - y0) / 100
        a = v1[code]
        worst = max(worst, abs(cw - a['cw']), abs(ch - a['ch']))
        c.thumbnail((MAX, MAX), Image.LANCZOS)
        c.save(PLANS_OUT / f'{code}.webp', quality=86, method=6)   # line art: WebP is ~60 % smaller than JPEG, no ringing
        R = real[code]
        rooms = int(R['rooms']) if R['rooms'].is_integer() else R['rooms']
        apts.append(dict(
            code=code, floor=a['floor'], num=int(code.split('-')[-1]), row=a['row'], k=a['k'],
            cw=a['cw'], ch=a['ch'], fw=a['fw'], fd=a['fd'], m2=R['m2'], rooms=rooms,
            status=R['status'], price=R['price'], view=a['view'], outdoor=a['outdoor'],
            plan=f'plans/{code}.webp', planPx=[c.width, c.height], gallery=gallery_for(code, R['rooms']),
            walls=a['walls'],
        ))
        full[code] = im.crop((x0, y0, x1, y1))
    apts.sort(key=lambda a: (a['floor'], a['num']))
    assert len(apts) == 86, len(apts)
    assert worst < 0.011, f'crop differs from v1 by {worst} m'
    layouts = group_layouts(apts)
    write_render_pack(apts, layouts, full)
    json.dump(dict(source='plans: 02-tlorisi/blok-B; geometry: v1 data.js; rooms, m2, status, price: ' + real_src['source'],
                   captured=real_src['captured'], apartments=apts), open(DATA / 'apartments.json', 'w'), separators=(',', ':'))
    print(f'{len(layouts)} unique layouts, {sum(1 for a in apts if a.get("render"))} apartments with an interior render')
    print(f'{len(apts)} plans -> public/plans, crop max diff vs v1 {worst:.3f} m')

    gal = {}
    for t, folder in GALLERY.items():
        assert FORBIDDEN not in folder
        out = GAL_OUT / t
        out.mkdir(exist_ok=True)
        files = sorted(p for p in (ROOT / folder).iterdir() if p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'))
        names = []
        for i, f in enumerate(files, 1):
            im = Image.open(f).convert('RGB')
            im.thumbnail((MAX, MAX), Image.LANCZOS)
            name = f'{i:02d}.webp'
            im.save(out / name, quality=78, method=6)
            names.append(dict(src=f'gallery/{t}/{name}', w=im.width, h=im.height))
        gal[t] = names
        print(f'gallery {t:13s} {len(names):2d} images')
    json.dump(dict(types=gal, rule='1-2 rooms: blok-b; 3 rooms: vzorcno-3 + opremljeno-3; 4+ rooms: vzorcno-4; B-5N-*: penthouse'),
              open(DATA / 'gallery.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
