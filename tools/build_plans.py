"""Apartment data, floor-plan images and gallery images for v2. Rerunnable, paths relative to this file.

1. Floor plans: every Block B plan in 02-tlorisi/seznam-stanovanj.csv (86, block G is skipped) is cropped to its
   content exactly like v1's tools/layout.py (pixels darker than 235, margin -4/+5 px), shrunk to <= 1400 px and saved
   as public/plans/<code>.jpg. The crop size is checked against v1's cw/ch, because v1's wall rectangles are relative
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


def gallery_for(code, rooms):
    if '-5N-' in code:
        return ['penthouse']
    if rooms <= 2:
        return ['blok-b']
    if rooms == 3:
        return ['vzorcno-3', 'opremljeno-3']
    return ['vzorcno-4']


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
    rows = [r for r in csv.DictReader(open(ROOT / '02-tlorisi' / 'seznam-stanovanj.csv')) if r['blok'] == 'B']
    apts, worst = [], 0.0
    for r in rows:
        code = r['koda']
        im = Image.open(ROOT / r['datoteka']).convert('RGB')
        x0, y0, x1, y1 = crop_box(im)
        c = im.crop((x0, y0, x1, y1))
        cw, ch = (x1 - x0) / 100, (y1 - y0) / 100
        a = v1[code]
        worst = max(worst, abs(cw - a['cw']), abs(ch - a['ch']))
        c.thumbnail((MAX, MAX), Image.LANCZOS)
        c.save(PLANS_OUT / f'{code}.jpg', quality=82, optimize=True, progressive=True)
        apts.append(dict(
            code=code, floor=a['floor'], num=int(code.split('-')[-1]), row=a['row'], k=a['k'],
            cw=a['cw'], ch=a['ch'], fw=a['fw'], fd=a['fd'], m2=a['m2'], rooms=a['rooms'],
            status=a['status'], price=a['price'], view=a['view'], outdoor=a['outdoor'],
            plan=f'plans/{code}.jpg', planPx=[c.width, c.height], gallery=gallery_for(code, a['rooms']),
            walls=a['walls'],
        ))
    apts.sort(key=lambda a: (a['floor'], a['num']))
    assert len(apts) == 86, len(apts)
    assert worst < 0.011, f'crop differs from v1 by {worst} m'
    json.dump(dict(source='06-spletna-stran/data.js (v1) + 02-tlorisi/blok-B', note='prices and statuses are placeholders',
                   apartments=apts), open(DATA / 'apartments.json', 'w'), separators=(',', ':'))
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
