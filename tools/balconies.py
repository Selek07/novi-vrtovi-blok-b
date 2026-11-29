"""Balcony boxes vs the hero photo: draw, measure and refit.

The hero hover outlines and the sun shadows both come from the balcony boxes in src/data/massing.json.
This tool projects every box with the calibrated camera (src/data/camera.json) onto the original photo,
fits each box to the photo's edges (chamfer distance to Canny edges, small bounded moves only) and
writes the refined boxes back. Before/after crops go to tools/out/balconies/.

Run: tools/.venv/bin/python tools/balconies.py            (draw only)
     tools/.venv/bin/python tools/balconies.py --fit      (refit and write massing.json)
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import minimize

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent
SRC = SITE.parent / '01-zunanjost' / 'hero' / 'hero-dan.png'
CAM = json.loads((SITE / 'src/data/camera.json').read_text())
MASS_P = SITE / 'src/data/massing.json'
OUT = TOOLS / 'out' / 'balconies'

R = np.array(CAM['R_world_to_cv'])
C = np.array(CAM['position'])
F, CX, CY = CAM['f'], CAM['cx'], CAM['cy']


def project(P):
    P = np.atleast_2d(P)
    q = (R @ (P - C).T).T
    return np.stack([F * q[:, 0] / q[:, 2] + CX, F * q[:, 1] / q[:, 2] + CY], 1)


def box_edges(x0, x1, zf, y0, y1):
    """Visible edges of a balcony box hanging off the facade plane z=0: front rectangle and the two sides."""
    A = lambda x, y, z: np.array([x, y, z], float)
    return [
        (A(x0, y0, zf), A(x1, y0, zf)),   # front slab bottom
        (A(x0, y1, zf), A(x1, y1, zf)),   # front railing top
        (A(x0, y0, zf), A(x0, y1, zf)),   # front left vertical
        (A(x1, y0, zf), A(x1, y1, zf)),   # front right vertical
        (A(x0, y1, 0), A(x0, y1, zf)),    # left side top
        (A(x1, y1, 0), A(x1, y1, zf)),    # right side top
        (A(x0, y0, 0), A(x0, y0, zf)),    # left side bottom
        (A(x1, y0, 0), A(x1, y0, zf)),    # right side bottom
    ]


WEIGHTS = np.array([1.0, 1.0, 0, 0, 0, 0, 0, 0])   # only the front slab line and railing top are fitted


def samples(params, n=40):
    pts, w = [], []
    for (a, b), wt in zip(box_edges(*params), WEIGHTS):
        t = np.linspace(0.06, 0.94, n)[:, None]
        pts.append(project(a + (b - a) * t)); w.append(np.full(n, wt))
    return np.concatenate(pts), np.concatenate(w)


def chamfer(dt, params):
    p, w = samples(params)
    h, wd = dt.shape
    u = np.clip(p[:, 0], 0, wd - 1).astype(int); v = np.clip(p[:, 1], 0, h - 1).astype(int)
    d = np.minimum(dt[v, u], 10.0)                   # truncated: one stray edge cannot dominate
    return float((d * w).sum() / w.sum())


def draw(img, items, path):
    pad = 40
    boxes = [project(np.array([e for ab in box_edges(*p) for e in ab])) for _, p, _ in items]
    allp = np.concatenate(boxes)
    x0, y0 = np.maximum(allp.min(0) - pad, 0).astype(int)
    x1, y1 = np.minimum(allp.max(0) + pad, [img.shape[1] - 1, img.shape[0] - 1]).astype(int)
    crop = img[y0:y1, x0:x1].copy()
    S = 3
    crop = cv2.resize(crop, None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC)
    for _, p, col in items:
        for a, b in box_edges(*p):
            pa, pb = project(np.array([a, b]))
            cv2.line(crop, tuple(((pa - [x0, y0]) * S).astype(int)), tuple(((pb - [x0, y0]) * S).astype(int)), col, 2, cv2.LINE_AA)
    cv2.imwrite(str(path), crop)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    mass = json.loads(MASS_P.read_text())
    img = cv2.imread(str(SRC))
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    edges = cv2.Canny(gray, 40, 110)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    horiz = ((edges > 0) & (np.abs(gy) > 2.0 * np.abs(gx))).astype(np.uint8) * 255
    dt = cv2.distanceTransform(255 - horiz, cv2.DIST_L2, 3)
    fit = '--fit' in sys.argv
    report = []
    for b in mass['balconies']:
        p0 = np.array([b['x'][0], b['x'][1], b['z'][1], b['y'][0], b['y'][1]], float)
        c0 = chamfer(dt, p0)
        p1 = p0
        if fit:
            # ends (x0, x1) stay: they were placed by hand and slats make them ambiguous for edge fitting
            lo = p0 + [0, 0, -0.3, -0.3, -0.2]
            hi = p0 + [0, 0, 0.3, 0.3, 0.2]
            full = lambda q: np.clip(np.r_[p0[:2], q], lo, hi)
            obj = lambda q: chamfer(dt, full(q)) + 0.05 * np.abs(full(q) - p0).sum()
            best = None
            for d in ([0, 0, 0], [0, 0.12, 0], [0, -0.12, 0], [0.12, 0, 0.08], [-0.12, 0, -0.08]):
                r = minimize(obj, p0[2:] + d, method='Nelder-Mead', options=dict(xatol=0.004, fatol=1e-4, maxiter=3000))
                if best is None or r.fun < best.fun: best = r
            p1 = full(best.x)
            b['x'] = [round(p1[0], 3), round(p1[1], 3)]
            b['z'] = [0.0, round(p1[2], 3)]
            b['y'] = [round(p1[3], 3), round(p1[4], 3)]
        c1 = chamfer(dt, p1)
        report.append((b['id'], c0, c1, p1 - p0))
        draw(img, [(b['id'], p0, (60, 60, 255)), (b['id'], p1, (80, 255, 80))] if fit else [(b['id'], p0, (60, 60, 255))], OUT / f"{b['id']}.png")
    for rid, c0, c1, d in report:
        print(f"{rid:12s} edge dist {c0:5.2f} px -> {c1:5.2f} px   moves {np.round(d, 2)}")
    if fit:
        MASS_P.write_text(json.dumps(mass, indent=1))
        print('wrote', MASS_P)


if __name__ == '__main__':
    main()
