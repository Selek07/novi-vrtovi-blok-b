"""Hero image assets for the site.

hero-dan.png (2752x1536) -> public/hero/hero.webp      (full size, calibration pixel space)
                         -> public/hero/hero-1600.webp (phones / small screens)
                         -> public/hero/hero-blur.webp (tiny blurred fill for the mobile 'contain' layout)
Run: tools/.venv/bin/python tools/assets.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent                      # 07-spletna-stran-v2
ROOT = SITE.parent                       # Novi vrtovi pitch
SRC = ROOT / '01-zunanjost' / 'hero' / 'hero-dan.png'
OUT = SITE / 'public' / 'hero'


def grade(im: Image.Image) -> Image.Image:
    """Sunny, natural grade: a little more exposure, lifted shadows, slightly warmer and more saturated.
    The source PNG is never changed; only the site copies are graded."""
    a = np.asarray(im).astype(np.float32) / 255.0
    lin = a ** 2.2
    lin *= 1.16                                        # about +0.2 EV
    a = np.clip(lin, 0, 1) ** (1 / 2.2)
    a = a + 0.16 * a * (1 - a) ** 2                    # lift shadows and mid-darks, keep highlights
    a *= np.array([1.03, 1.01, 0.97], np.float32)      # warm sunlight
    lum = (a * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True)
    a = lum + (a - lum) * 1.1                          # +10 % saturation
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    im = Image.open(SRC).convert('RGB')
    assert im.size == (2752, 1536), im.size
    im = grade(im)
    im.save(OUT / 'hero.webp', quality=86, method=6)
    sm = im.resize((1600, round(1600 * im.height / im.width)), Image.LANCZOS)
    sm.save(OUT / 'hero-1600.webp', quality=84, method=6)
    bl = im.resize((96, 54), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3))
    bl.save(OUT / 'hero-blur.webp', quality=70)
    for p in sorted(OUT.glob('*.webp')):
        print(f'{p.name:16s} {p.stat().st_size // 1024:5d} KB')


if __name__ == '__main__':
    main()
