"""Hero image assets for the site.

hero-dan.png (2752x1536) -> public/hero/hero.webp      (full size, calibration pixel space)
                         -> public/hero/hero-1600.webp (phones / small screens)
                         -> public/hero/hero-blur.webp (tiny blurred fill for the mobile 'contain' layout)
Run: tools/.venv/bin/python tools/assets.py
"""
from pathlib import Path
from PIL import Image, ImageFilter

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent                      # 07-spletna-stran-v2
ROOT = SITE.parent                       # Novi vrtovi pitch
SRC = ROOT / '01-zunanjost' / 'hero' / 'hero-dan.png'
OUT = SITE / 'public' / 'hero'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    im = Image.open(SRC).convert('RGB')
    assert im.size == (2752, 1536), im.size
    im.save(OUT / 'hero.webp', quality=86, method=6)
    sm = im.resize((1600, round(1600 * im.height / im.width)), Image.LANCZOS)
    sm.save(OUT / 'hero-1600.webp', quality=84, method=6)
    bl = im.resize((96, 54), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3))
    bl.save(OUT / 'hero-blur.webp', quality=70)
    for p in sorted(OUT.glob('*.webp')):
        print(f'{p.name:16s} {p.stat().st_size // 1024:5d} KB')


if __name__ == '__main__':
    main()
