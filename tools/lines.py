"""Step 1 of the camera calibration: line segments and vanishing points of the hero photo.

- OpenCV LSD finds straight segments in hero-dan.png (2752x1536).
- Segments are grouped into three families: vertical (Y), front facade (X, converging far right) and
  side facade (Z, converging far left), and each family's vanishing point is fitted robustly
  (iteratively reweighted least squares on the angle between a segment and the ray to the VP).
- Writes tools/out/vps.json and tools/out/lines.png (debug: red = X, blue = Z, green = vertical).

Run: tools/.venv/bin/python tools/lines.py
"""
from pathlib import Path
import json
import numpy as np
import cv2

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
SRC = ROOT / '01-zunanjost' / 'hero' / 'hero-dan.png'
OUT = TOOLS / 'out'

# rough starting points (from the v1 traced slab lines in floors.py)
VP0 = {'X': np.array([4960.0, 655.0]), 'Z': np.array([-770.0, 726.0])}
# only segments on the building (skip sky, hills, lawn and path lines)
ROI = (100, 150, 2700, 1460)


def detect(gray):
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_ADV)
    segs = lsd.detect(gray)[0].reshape(-1, 4)
    L = np.hypot(segs[:, 2] - segs[:, 0], segs[:, 3] - segs[:, 1])
    mid = (segs[:, :2] + segs[:, 2:]) / 2
    x0, y0, x1, y1 = ROI
    keep = (L > 30) & (mid[:, 0] > x0) & (mid[:, 0] < x1) & (mid[:, 1] > y0) & (mid[:, 1] < y1)
    return segs[keep], L[keep]


S = 1500.0                       # coordinate normalisation (pixels -> ~unit) for well-conditioned fits
C0 = np.array([1376.0, 768.0])


def hom(vp):
    """Pixel VP (2,) or homogeneous (3,) -> normalised homogeneous unit vector."""
    v = np.asarray(vp, float)
    if v.shape == (2,):
        v = np.array([(v[0] - C0[0]) / S, (v[1] - C0[1]) / S, 1.0])
    return v / np.linalg.norm(v)


def pix(v):
    """Normalised homogeneous VP -> pixel coords (may be huge / inf for parallel lines)."""
    if abs(v[2]) < 1e-12:
        return [float('inf'), float('inf')]
    return [float(v[0] / v[2] * S + C0[0]), float(v[1] / v[2] * S + C0[1])]


def seg_angle_to_vp(segs, v):
    """sin of the angle between each segment and the ray from its midpoint to the (homogeneous) VP v."""
    v = hom(v)
    p, q = (segs[:, :2] - C0) / S, (segs[:, 2:] - C0) / S
    m = (p + q) / 2
    d = q - p
    r = np.stack([v[0] - m[:, 0] * v[2], v[1] - m[:, 1] * v[2]], 1)
    cr = np.abs(d[:, 0] * r[:, 1] - d[:, 1] * r[:, 0])
    return cr / (np.linalg.norm(d, axis=1) * np.linalg.norm(r, axis=1) + 1e-15)


def fit_vp(segs, w, v):
    """Robust VP (IRLS, Cauchy on the angular residual), homogeneous so parallel lines (VP at infinity) work."""
    v = hom(v)
    p = np.c_[(segs[:, :2] - C0) / S, np.ones(len(segs))]
    q = np.c_[(segs[:, 2:] - C0) / S, np.ones(len(segs))]
    Lh = np.cross(p, q)
    Lh /= np.linalg.norm(Lh[:, :2], axis=1, keepdims=True)
    for _ in range(50):
        e = seg_angle_to_vp(segs, v)
        ww = w / (1 + (e / 0.002) ** 2)
        A = Lh * np.sqrt(ww)[:, None]
        vn = np.linalg.svd(A)[2][-1]
        if np.dot(vn, v) < 0:
            vn = -vn
        if np.linalg.norm(vn - v) < 1e-10:
            v = vn
            break
        v = vn
    return v


def main():
    OUT.mkdir(exist_ok=True)
    img = cv2.imread(str(SRC))
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    segs, L = detect(gray)
    d = segs[:, 2:] - segs[:, :2]
    ang = np.degrees(np.arctan2(np.abs(d[:, 1]), np.abs(d[:, 0])))          # 0 = horizontal, 90 = vertical
    vert = ang > 86
    res = {}
    # vertical family: fit the lines x = a*y + b direction; report tilt in px per 1000 px of height
    V = segs[vert]
    tilt = (V[:, 2] - V[:, 0]) / np.where(np.abs(V[:, 3] - V[:, 1]) < 1e-6, 1e-6, V[:, 3] - V[:, 1])
    wv = L[vert]
    res['vertical'] = dict(n=int(vert.sum()), tilt_mean_px_per_1000=float(np.average(tilt, weights=wv) * 1000),
                           tilt_median_px_per_1000=float(np.median(tilt) * 1000))
    vy = fit_vp(V, wv, np.array([0.0, 1.0, 0.0]))
    res['vertical']['vp'] = pix(vy)
    res['vertical']['vp_hom'] = vy.tolist()
    res['vertical']['median_angle_err_deg'] = float(np.degrees(np.median(np.arcsin(seg_angle_to_vp(V, vy)))))
    # horizontal families, fitted jointly (each segment goes to the closer VP)
    H = segs[~vert & (ang < 45)]
    LH = L[~vert & (ang < 45)]
    vps = {k: hom(VP0[k]) for k in ('X', 'Z')}
    sel = {}
    for it in range(8):
        a = {k: seg_angle_to_vp(H, vps[k]) for k in vps}
        tol = np.sin(np.radians(1.5 if it < 3 else 0.5))
        for k in vps:
            o = 'Z' if k == 'X' else 'X'
            sel[k] = (a[k] < tol) & (a[k] < a[o])
            vps[k] = fit_vp(H[sel[k]], LH[sel[k]], vps[k])
    fam = {k: dict(vp=np.array(pix(vps[k])), sel=sel[k]) for k in vps}
    for k in vps:
        ad = np.degrees(np.arcsin(seg_angle_to_vp(H[sel[k]], vps[k])))
        res[k] = dict(vp=pix(vps[k]), n=int(sel[k].sum()), median_angle_err_deg=float(np.median(ad)))
    # focal length from the two orthogonal horizontal VPs, principal point x at the image centre
    cx = img.shape[1] / 2
    vx, vz = np.array(res['X']['vp']), np.array(res['Z']['vp'])
    # horizon through the two VPs; for a level camera (parallel verticals) the principal point lies on it
    hy = vz[1] + (vx[1] - vz[1]) * (cx - vz[0]) / (vx[0] - vz[0])
    pp = np.array([cx, hy])
    f2 = -np.dot(vx - pp, vz - pp)
    res['camera_guess'] = dict(cx=cx, horizon_y_at_cx=float(hy), roll_deg=float(np.degrees(np.arctan2(vx[1] - vz[1], vx[0] - vz[0]))),
                               f_px=float(np.sqrt(f2)) if f2 > 0 else None,
                               f_35mm=float(np.sqrt(f2) / img.shape[1] * 36) if f2 > 0 else None)
    json.dump(res, open(OUT / 'vps.json', 'w'), indent=1)
    print(json.dumps(res, indent=1))
    # debug drawing
    dbg = (img * 0.55).astype(np.uint8)
    for s in V:
        cv2.line(dbg, tuple(map(int, s[:2])), tuple(map(int, s[2:])), (60, 220, 60), 2)
    for k, col in (('X', (60, 60, 255)), ('Z', (255, 140, 40))):
        for s in H[fam[k]['sel']]:
            cv2.line(dbg, tuple(map(int, s[:2])), tuple(map(int, s[2:])), col, 2)
    cv2.imwrite(str(OUT / 'lines.png'), dbg)


if __name__ == '__main__':
    main()
