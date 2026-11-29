"""Gridded zoom crops of every balcony for hand tracing (photo pixel coordinates).

Each crop is the original hero photo around one balcony, enlarged, with a grid every 10 px and labels every
50 px in photo coordinates, plus the traced outline from src/data/balcony-traces.json (if present) in green.
Run: tools/.venv/bin/python tools/trace_crops.py [id ...]
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent
SRC = SITE.parent / '01-zunanjost' / 'hero' / 'hero-dan.png'
MASS = json.loads((SITE / 'src/data/massing.json').read_text())
TR_P = SITE / 'src/data/balcony-traces.json'
CAM = json.loads((SITE / 'src/data/camera.json').read_text())
OUT = TOOLS / 'out' / 'trace'
R = np.array(CAM['R_world_to_cv']); C = np.array(CAM['position']); F, CX, CY = CAM['f'], CAM['cx'], CAM['cy']


def project(P):
    q = (R @ (np.atleast_2d(P) - C).T).T
    return np.stack([F * q[:, 0] / q[:, 2] + CX, F * q[:, 1] / q[:, 2] + CY], 1)


def bbox(b, pad=28):
    x0, x1 = b['x']; zf = b['z'][1]; y0, y1 = b['y']
    P = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (0, zf)])
    p = project(P)
    return (int(p[:, 0].min() - pad), int(p[:, 1].min() - pad), int(p[:, 0].max() + pad), int(p[:, 1].max() + pad))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    img = cv2.imread(str(SRC))
    traces = json.loads(TR_P.read_text())['balconies'] if TR_P.exists() else {}
    want = set(sys.argv[1:])
    for b in MASS['balconies']:
        if want and b['id'] not in want:
            continue
        x0, y0, x1, y1 = bbox(b)
        S = max(3, min(6, int(1800 / (x1 - x0))))
        crop = cv2.resize(img[y0:y1, x0:x1], None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC)
        ov = crop.copy()
        for gx in range((x0 // 10 + 1) * 10, x1, 10):
            X = (gx - x0) * S
            cv2.line(ov, (X, 0), (X, crop.shape[0]), (255, 255, 0) if gx % 50 == 0 else (200, 200, 200), 1)
        for gy in range((y0 // 10 + 1) * 10, y1, 10):
            Y = (gy - y0) * S
            cv2.line(ov, (0, Y), (crop.shape[1], Y), (255, 255, 0) if gy % 50 == 0 else (200, 200, 200), 1)
        crop = cv2.addWeighted(ov, 0.35, crop, 0.65, 0)
        for gx in range((x0 // 50 + 1) * 50, x1, 50):
            cv2.putText(crop, str(gx), ((gx - x0) * S + 3, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3)
            cv2.putText(crop, str(gx), ((gx - x0) * S + 3, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
        for gy in range((y0 // 50 + 1) * 50, y1, 50):
            cv2.putText(crop, str(gy), (3, (gy - y0) * S - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3)
            cv2.putText(crop, str(gy), (3, (gy - y0) * S - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
        t = traces.get(b['id'])
        if t:
            pts = np.array([[(u - x0) * S, (v - y0) * S] for u, v in t], np.int32)
            cv2.polylines(crop, [pts], True, (60, 255, 60), 2, cv2.LINE_AA)
            for i, (u, v) in enumerate(pts):
                cv2.circle(crop, (int(u), int(v)), 5, (0, 0, 255), -1)
        cv2.imwrite(str(OUT / f"{b['id']}.png"), crop)
        print(b['id'], (x0, y0, x1, y1), 'scale', S)


if __name__ == '__main__':
    main()
