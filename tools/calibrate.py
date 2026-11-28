"""Step 2 of the camera calibration: solve the hero camera and the massing model together.

Inputs : 01-zunanjost/hero/hero-dan.png, tools/edges.json (rough probes per 3D edge)
Outputs: src/data/camera.json   (intrinsics, pose, Three.js-ready pose)
         src/data/massing.json  (volumes, floor levels, measured probes for the in-browser residual check)
         tools/out/probes.png, tools/out/overlay.png, tools/out/residuals.txt

Method
  1. Every rough probe is snapped to the strongest colour edge within +-r px (sub-pixel, parabola fit).
  2. Camera = pinhole, square pixels, principal point x at the image centre (no horizontal shift),
     principal point y free (vertical lens shift), plus f, yaw, pitch, roll and position.
  3. Massing = boxes / prisms in the world frame (see EDGES). Floor height FH = 3.1 m fixes the scale.
  4. Residuals: (a) distance of each snapped probe to its projected 3D edge (px),
                (b) angle of the long LSD line segments to the projected vanishing directions (X, Z, vertical).
     Solved with scipy least_squares (soft-l1), first massing only, then everything jointly.
Run: tools/.venv/bin/python tools/calibrate.py
"""
from pathlib import Path
import json
import math
import numpy as np
import cv2
from scipy.optimize import least_squares

TOOLS = Path(__file__).resolve().parent
SITE = TOOLS.parent
ROOT = SITE.parent
SRC = ROOT / '01-zunanjost' / 'hero' / 'hero-dan.png'
OUT = TOOLS / 'out'
DATA = SITE / 'src' / 'data'
W, H = 2752, 1536
CX = W / 2
FH = 3.1                       # assumed floor-to-floor height (m)
B_H = -0.25                    # hedge balcony slab bottom relative to its floor level (fixes the vertical origin)

# ---------------------------------------------------------------- parameters
CAM = ['f', 'cy', 'yaw', 'pitch', 'roll', 'Cx', 'Cy', 'Cz']
MASS0 = dict(                  # initial guesses (m); refined by the fit
    hA=16.4, dA=12.0, zH=1.6, zR=1.6, bR=-0.25,
    hB=15.9, xB0=12.6, xB1=34.0, pB=0.45, zBb=0.4, bB=-0.25,
    xP0=4.5, sP=3.0, hP0=19.0, xPr=15.0, hPr=19.6, xP1=33.0, hP1=18.4,
    zKb=-1.5, bK=-0.25, wA=2.1,
    xC0=44.0, zC=-3.0, hC=16.2, xC1=58.0, zCb=-1.5, bC=-0.25,
    zCP=-7.0, hCP0=18.6, xCPr=47.0, hCPr=19.3, xCP1=55.0, hCP1=18.3, wC=2.4,
)
MASS = list(MASS0)
NAMES = CAM + MASS


class P(dict):
    __getattr__ = dict.__getitem__


def unpack(x):
    return P(zip(NAMES, x))


def edges(p):
    """3D edges as (point, point) in world metres, keyed like edges.json ids."""
    E = {}
    up, ex, ez = np.array([0, 1, 0.]), np.array([1, 0, 0.]), np.array([0, 0, 1.])
    def L(a, d):
        a = np.array(a, float)
        return a, a + 5 * d
    E['A.corner'] = L((0, 0, 0), up)
    E['A.side.top'] = L((0, p.hA, 0), ez)
    E['A.front.top'] = L((0, p.hA, 0), ex)
    E['A.far'] = L((0, 0, -p.dA), up)
    for k in (4, 2):
        E[f'A.balcH.L{k}'] = L((0, k * FH + B_H, p.zH), ex)
    for k in (3, 1):
        E[f'A.balcR.L{k}'] = L((0, k * FH + p.bR, p.zR), ex)
    E['B.top'] = L((0, p.hB, p.pB), ex)
    E['B.right'] = L((p.xB1, 0, p.pB), up)
    E['B.left'] = L((p.xB0, 0, p.pB), up)
    for k in (1, 2, 3, 4):
        E[f'B.balc.L{k}'] = L((0, k * FH + p.bB, p.zBb), ex)
        E[f'K.balc.L{k}'] = L((0, k * FH + p.bK, p.zKb), ex)
        E[f'C.balc.L{k}'] = L((0, k * FH + p.bC, p.zCb), ex)
        E[f'A.win.L{k}'] = L((0, k * FH + p.wA, 0), ex)            # window heads lie in the facade plane
        E[f'C.win.L{k}'] = L((0, k * FH + p.wC, p.zC), ex)
    E['P1.left'] = L((p.xP0, 0, -p.sP), up)
    E['P1.side.top'] = L((p.xP0, p.hP0, -p.sP), ez)
    E['P1.roofL'] = (np.array([p.xP0, p.hP0, -p.sP]), np.array([p.xPr, p.hPr, -p.sP]))
    E['P1.roofR'] = (np.array([p.xPr, p.hPr, -p.sP]), np.array([p.xP1, p.hP1, -p.sP]))
    E['P1.right'] = L((p.xP1, 0, -p.sP), up)
    E['C.left'] = L((p.xC0, 0, p.zC), up)
    E['C.top'] = L((0, p.hC, p.zC), ex)
    E['C.right'] = L((p.xC1, 0, p.zC), up)
    E['CP.left'] = L((p.xC0, 0, p.zCP), up)
    E['CP.side.top'] = L((p.xC0, p.hCP0, 0), ez)
    E['CP.roofL'] = (np.array([p.xC0, p.hCP0, p.zCP]), np.array([p.xCPr, p.hCPr, p.zCP]))
    E['CP.roofR'] = (np.array([p.xCPr, p.hCPr, p.zCP]), np.array([p.xCP1, p.hCP1, p.zCP]))
    E['CP.right'] = L((p.xCP1, 0, p.zCP), up)
    return E


# ---------------------------------------------------------------- camera
def R_of(p):
    c, s = math.cos(p.yaw), math.sin(p.yaw)
    Ry = np.array([[c, 0, s], [0, -1, 0], [s, 0, -c]])          # world (X right, Y up, Z to viewer) -> OpenCV camera
    a, b = p.pitch, p.roll
    Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Rz = np.array([[math.cos(b), -math.sin(b), 0], [math.sin(b), math.cos(b), 0], [0, 0, 1]])
    return Rx @ Rz @ Ry


def project(p, X, R=None):
    R = R_of(p) if R is None else R
    Xc = (np.atleast_2d(X) - np.array([p.Cx, p.Cy, p.Cz])) @ R.T
    return np.stack([p.f * Xc[:, 0] / Xc[:, 2] + CX, p.f * Xc[:, 1] / Xc[:, 2] + p.cy], 1), Xc[:, 2]


def vp_pix_h(p, d, R):
    r = R @ np.asarray(d, float)
    return np.array([p.f * r[0] + CX * r[2], p.f * r[1] + p.cy * r[2], r[2]])


def seg_sin(segs, v):
    m = (segs[:, :2] + segs[:, 2:]) / 2
    d = segs[:, 2:] - segs[:, :2]
    r = np.stack([v[0] - m[:, 0] * v[2], v[1] - m[:, 1] * v[2]], 1)
    cr = d[:, 0] * r[:, 1] - d[:, 1] * r[:, 0]
    return cr / (np.linalg.norm(d, axis=1) * np.linalg.norm(r, axis=1) + 1e-12)


# ---------------------------------------------------------------- measurements
def snap(img, x, y, scan, r):
    t = np.arange(-r, r + 1e-6, 0.25, dtype=np.float32)
    prof = 0
    for o in (-2, -1, 0, 1, 2):
        xs = (x + t) if scan == 'h' else np.full_like(t, x + o)
        ys = np.full_like(t, y + o) if scan == 'h' else (y + t)
        prof = prof + cv2.remap(img, xs[None, :], ys[None, :], cv2.INTER_LINEAR)[0]
    prof = cv2.GaussianBlur(prof[None, :, :] / 5, (0, 0), 3)[0]            # sigma 0.75 px
    g = np.sqrt((np.gradient(prof, axis=0) ** 2).sum(1)) * 4                  # per px
    score = g * np.exp(-0.5 * (t / (0.8 * r)) ** 2)
    i = int(np.clip(np.argmax(score[2:-2]) + 2, 1, len(t) - 2))
    a, b, c = score[i - 1], score[i], score[i + 1]
    off = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
    tt = t[i] + off * 0.25
    tt = float(tt)
    return ((float(x + tt), float(y)) if scan == 'h' else (float(x), float(y + tt))), float(g[i])


def measure(img):
    spec = json.load(open(TOOLS / 'edges.json'))['edges']
    meas = []
    for e in spec:
        for (x, y) in e['probes']:
            (mx, my), g = snap(img, x, y, e['scan'], e['r'])
            meas.append(dict(id=e['id'], rough=[x, y], pt=[mx, my], g=g))
    return meas


def vp_segments(gray):
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_ADV)
    S = lsd.detect(gray)[0].reshape(-1, 4).astype(float)
    Lg = np.hypot(S[:, 2] - S[:, 0], S[:, 3] - S[:, 1])
    m = (S[:, :2] + S[:, 2:]) / 2
    inb = (m[:, 0] > 100) & (m[:, 0] < 2700) & (m[:, 1] > 150) & (m[:, 1] < 1460) & (Lg > 30)
    S, Lg, m = S[inb], Lg[inb], m[inb]
    VX = np.array([4616.0, 703.0, 1]); VZ = np.array([-290.0, 703.0, 1]); VY = np.array([0, 1.0, 0])
    aX = np.abs(seg_sin(S, VX)); aZ = np.abs(seg_sin(S, VZ)); aY = np.abs(seg_sin(S, VY))
    tol = math.sin(math.radians(0.6))
    fam = {}
    sx = (aX < tol) & (aX < aZ) & (aY > 0.3)
    sz = (aZ < tol) & (aZ < aX) & (aY > 0.3) & (np.abs(m[:, 1] - 703) > 60)
    sy = aY < math.sin(math.radians(0.8))
    for k, s, n in (('X', sx, 500), ('Z', sz, 200), ('Y', sy, 500)):
        idx = np.argsort(-Lg[s])[:n]
        fam[k] = (S[s][idx], Lg[s][idx])
    return fam


# ---------------------------------------------------------------- solve
W_VP = 0.5


def residuals(x, meas, fam, free_mask, x_full):
    xx = x_full.copy(); xx[free_mask] = x
    p = unpack(xx)
    R = R_of(p)
    E = edges(p)
    res = []
    for m in meas:
        a3, b3 = E[m['id']]
        ab, _ = project(p, np.stack([a3, b3]), R)
        a, b = ab
        n = np.array([-(b - a)[1], (b - a)[0]]); n /= np.linalg.norm(n)
        res.append(np.dot(n, np.array(m['pt']) - a))
    res = np.array(res)
    vps = []
    for k, d in (('X', (1, 0, 0)), ('Z', (0, 0, 1)), ('Y', (0, 1, 0))):
        S, Lg = fam[k]
        v = vp_pix_h(p, d, R)
        vps.append(W_VP * seg_sin(S, v) * Lg / 2)
    # weak priors (in px-equivalent units) for depths a single photo cannot resolve:
    #  - white frame protrudes ~0.45 m from the facade
    #  - both penthouses have the same eave height (same construction); keeps P1 from sliding along its view rays
    pri = np.array([(p.pB - 0.45) / 0.3 * 2.0, (p.hP0 - p.hCP0) / 0.4 * 2.0])
    return np.concatenate([res] + vps + [pri])


def init_camera():
    # level camera from the two horizontal vanishing points (lines.py + horizon vote): X (4616,703), Z (-290,703)
    f = math.sqrt((4616 - CX) * (CX + 290))
    yaw = math.atan2(f, 4616 - CX)          # world X axis = (cos yaw, 0, sin yaw) in camera coords
    p = P(f=f, cy=703.0, yaw=yaw, pitch=0.0, roll=0.0, Cx=0, Cy=0, Cz=0)
    R = R_of(p)
    p0c = np.array([(398 - CX) / f * 36.0, 11.8, 36.0])                  # near corner, ~36 m in front, 11.8 m below
    C = -R.T @ p0c
    p.update(Cx=C[0], Cy=C[1], Cz=C[2])
    return [p[k] for k in CAM]


def solve(meas, fam):
    x0 = np.array(init_camera() + [MASS0[k] for k in MASS], float)
    n = len(NAMES)
    # stage 1: massing only
    mask = np.array([k in MASS for k in NAMES])
    r1 = least_squares(residuals, x0[mask], args=(meas, fam, mask, x0), loss='soft_l1', f_scale=2.0, x_scale='jac', max_nfev=4000)
    x1 = x0.copy(); x1[mask] = r1.x
    # stage 2: everything
    mask = np.ones(n, bool)
    r2 = least_squares(residuals, x1, args=(meas, fam, mask, x1), loss='soft_l1', f_scale=1.5, x_scale='jac', max_nfev=8000)
    return r2.x, r2


# ---------------------------------------------------------------- outputs
def massing_from(p):
    """Massing volumes + floor bands. Depths the photo cannot show are marked 'assumed'."""
    ground = 0.30                                 # terrain at the near corner (gravel line at v=1422 px)
    slab = lambda k: k * FH + B_H                 # visible slab line (balcony slab bottom) under floor k
    yR = slab(5) + 0.30                           # roof slab top = penthouse floor
    dM = p.dA                                     # building depth = side face of block A
    xM1 = 38.0                                    # main body runs on behind the right balcony stack (K boxes end at x=37.9)
    zK = -6.5                                     # connector facade: set back, C's side face is visible to z=-6 (assumed)
    vols = [
        dict(id='M', kind='box', x=[0, xM1], z=[-dM, 0], y=[ground, p.hA], levels=[0, 4], label='glavni volumen'),
        dict(id='B', kind='box', x=[p.xB0, p.xB1], z=[0, p.pB], y=[ground, p.hB], levels=[0, 4], label='beli okvir', depth='assumed 0.45 m'),
        dict(id='K', kind='box', x=[xM1, p.xC0], z=[-dM, zK], y=[ground, p.hB], levels=[0, 4], label='povezovalni del', depth='assumed'),
        dict(id='C', kind='box', x=[p.xC0, p.xC1], z=[-dM, p.zC], y=[ground, p.hC], levels=[0, 4], label='desni volumen', depth='assumed = A'),
        dict(id='P1', kind='prism', z=[-dM, -p.sP], y0=yR, yclip=p.hA,
             profile=[[p.xP0, yR], [p.xP0, p.hP0], [p.xPr, p.hPr], [p.xP1, p.hP1], [p.xP1, yR]], label='penthouse levo'),
        dict(id='CP', kind='prism', z=[-12.4, p.zCP], y0=yR, yclip=p.hC,
             profile=[[p.xC0, yR], [p.xC0, p.hCP0], [p.xCPr, p.hCPr], [p.xCP1, p.hCP1], [p.xCP1, yR]], label='penthouse desno'),
    ]
    # right wing of block C: fitted from its window heads (spacing 97 px -> same facade plane as C, 3 storeys + P)
    xR1, hR = 70.08, 13.93
    vols.append(dict(id='R', kind='box', x=[p.xC1, xR1], z=[-dM, -0.12], y=[ground, hR], levels=[0, 3], label='desno krilo'))
    # balcony boxes (slab bottom .. railing top), front faces back-projected from the photo at their slab height
    def balc(stack, z, b, spans):
        return [dict(id=f'{stack}.L{k}', level=k, x=list(x), z=[0.0, round(z, 3)], y=[round(k * FH + b, 3), round(k * FH + b + 1.35, 3)])
                for k, x in spans.items()]
    balconies = (
        balc('A.hedge', p.zH, B_H, {4: (1.35, 6.84), 2: (1.34, 6.66)}) +
        balc('A.rail', p.zR, p.bR, {3: (2.18, 7.96), 1: (2.17, 7.65)}) +
        balc('B.left', p.zBb, p.bB, {k: (11.59, 16.53) for k in (1, 2, 3, 4)}) +
        balc('B.right', p.zBb, p.bB, {4: (22.57, 28.23), 3: (24.39, 30.46), 2: (22.59, 28.26), 1: (24.41, 30.49)}) +
        balc('K', p.zKb, p.bK, {k: (34.05, 37.9) for k in (1, 2, 3, 4)}) +
        balc('C', p.zCb, p.bC, {4: (49.02, 57.24), 3: (47.43, 57.11), 2: (49.08, 57.14), 1: (47.49, 57.34)})
    )
    floors = [dict(level=0, y0=ground, y1=slab(1), floor_y=ground + 0.05)]
    floors += [dict(level=k, y0=slab(k), y1=slab(k + 1) if k < 4 else p.hA, floor_y=slab(k) + 0.30) for k in range(1, 5)]
    floors.append(dict(level=5, y0=yR, y1=max(p.hPr, p.hCPr), floor_y=yR))
    return dict(units='m', FH=FH, ground_y=ground, roof_y=yR,
                frame='X along the front facade (right), Y up, Z out of the front facade (towards the camera)',
                volumes=vols, balconies=balconies, floors=floors)


def main():
    OUT.mkdir(exist_ok=True); DATA.mkdir(parents=True, exist_ok=True)
    bgr = cv2.imread(str(SRC))
    img = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    meas = measure(img)
    fam = vp_segments(gray)
    print('probes', len(meas), 'vp segments', {k: len(v[0]) for k, v in fam.items()})
    x, sol = solve(meas, fam)
    p = unpack(x)
    R = R_of(p)
    # per-probe residuals (px)
    E = edges(p)
    rows = []
    for m in meas:
        a3, b3 = E[m['id']]
        (a, b), _ = project(p, np.stack([a3, b3]), R)
        n = np.array([-(b - a)[1], (b - a)[0]]); n /= np.linalg.norm(n)
        m['res'] = float(np.dot(n, np.array(m['pt']) - a))
        rows.append(m)
    res = np.array([m['res'] for m in rows])
    lines = [f'probes {len(res)}  rms {np.sqrt(np.mean(res ** 2)):.2f} px  max {np.abs(res).max():.2f} px  median {np.median(np.abs(res)):.2f} px']
    by = {}
    for m in rows:
        by.setdefault(m['id'], []).append(m['res'])
    for k, v in by.items():
        v = np.array(v)
        lines.append(f'  {k:14s} n={len(v):2d} mean {v.mean():+6.2f}  max|r| {np.abs(v).max():5.2f}   ' + ' '.join(f'{r:+.1f}' for r in v))
    for k in NAMES:
        val = p[k]
        lines.append(f'  {k:6s} = {math.degrees(val):9.3f} deg' if k in ('yaw', 'pitch', 'roll') else f'  {k:6s} = {val:9.3f}')
    for k, d in (('X', (1, 0, 0)), ('Z', (0, 0, 1)), ('Y', (0, 1, 0))):
        S, Lg = fam[k]
        a = np.degrees(np.arcsin(np.abs(seg_sin(S, vp_pix_h(p, d, R)))))
        v = vp_pix_h(p, d, R)
        lines.append(f'  VP {k}: ({v[0] / v[2] if abs(v[2]) > 1e-9 else float("inf"):.1f}, {v[1] / v[2] if abs(v[2]) > 1e-9 else float("inf"):.1f})  segment angle median {np.median(a):.3f} deg, 90% {np.percentile(a, 90):.3f} deg')
    txt = '\n'.join(lines)
    print(txt)
    (OUT / 'residuals.txt').write_text(txt + '\n')
    # camera.json (OpenCV + Three.js)
    Rt = np.diag([1, -1, -1]) @ R                      # world -> Three.js camera (x right, y up, looks down -z)
    Mcw = Rt.T                                         # camera -> world rotation
    q = rot_to_quat(Mcw)
    fov_y = math.degrees(2 * math.atan(H / 2 / p.f))
    cam = dict(
        image=dict(w=W, h=H, file='hero/hero.webp'),
        f=p.f, cx=CX, cy=p.cy, fov_y_full=fov_y,
        lens_35mm=p.f / W * 36,
        R_world_to_cv=R.tolist(), position=[p.Cx, p.Cy, p.Cz],
        three=dict(position=[p.Cx, p.Cy, p.Cz], quaternion=q, up=[0, 1, 0],
                   note='use photoProjection(): projection from f, cx, cy mapped into the on-screen image rect'),
        yaw_deg=math.degrees(p.yaw), pitch_deg=math.degrees(p.pitch), roll_deg=math.degrees(p.roll),
        residual_px=dict(rms=float(np.sqrt(np.mean(res ** 2))), max=float(np.abs(res).max()), n=int(len(res))),
        floor_height_m=FH, source='tools/calibrate.py',
    )
    json.dump(cam, open(DATA / 'camera.json', 'w'), indent=1)
    mass = massing_from(p)
    mass['params'] = {k: p[k] for k in MASS}
    mass['probes'] = [dict(id=m['id'], pt=[round(m['pt'][0], 2), round(m['pt'][1], 2)],
                           a=E[m['id']][0].round(4).tolist(), b=E[m['id']][1].round(4).tolist()) for m in rows]
    json.dump(mass, open(DATA / 'massing.json', 'w'), indent=1)
    draw(bgr, rows, p, R, mass)


def rot_to_quat(M):
    t = np.trace(M)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2; w = 0.25 * s
        x = (M[2, 1] - M[1, 2]) / s; y = (M[0, 2] - M[2, 0]) / s; z = (M[1, 0] - M[0, 1]) / s
    elif M[0, 0] > M[1, 1] and M[0, 0] > M[2, 2]:
        s = math.sqrt(1.0 + M[0, 0] - M[1, 1] - M[2, 2]) * 2; w = (M[2, 1] - M[1, 2]) / s
        x = 0.25 * s; y = (M[0, 1] + M[1, 0]) / s; z = (M[0, 2] + M[2, 0]) / s
    elif M[1, 1] > M[2, 2]:
        s = math.sqrt(1.0 + M[1, 1] - M[0, 0] - M[2, 2]) * 2; w = (M[0, 2] - M[2, 0]) / s
        x = (M[0, 1] + M[1, 0]) / s; y = 0.25 * s; z = (M[1, 2] + M[2, 1]) / s
    else:
        s = math.sqrt(1.0 + M[2, 2] - M[0, 0] - M[1, 1]) * 2; w = (M[1, 0] - M[0, 1]) / s
        x = (M[0, 2] + M[2, 0]) / s; y = (M[1, 2] + M[2, 1]) / s; z = 0.25 * s
    return [x, y, z, w]


def volume_edges(v):
    """List of 3D segments (outline) of a massing volume."""
    segs = []
    if v['kind'] == 'box':
        (x0, x1), (y0, y1), (z0, z1) = v['x'], v['y'], v['z']
        c = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        for i in range(8):
            for j in range(i + 1, 8):
                if sum(a != b for a, b in zip(c[i], c[j])) == 1:
                    segs.append((c[i], c[j]))
    else:
        z0, z1 = v['z']
        pr = v['profile']
        for z in (z0, z1):
            for i in range(len(pr)):
                a, b = pr[i], pr[(i + 1) % len(pr)]
                segs.append(((a[0], a[1], z), (b[0], b[1], z)))
        for a in pr:
            segs.append(((a[0], a[1], z0), (a[0], a[1], z1)))
    return segs


def draw(bgr, rows, p, R, mass):
    # probes debug
    dbg = bgr.copy()
    for m in rows:
        cv2.circle(dbg, tuple(int(round(v)) for v in m['rough']), 4, (0, 255, 255), 1)
        cv2.circle(dbg, tuple(int(round(v)) for v in m['pt']), 3, (0, 0, 255), -1)
    cv2.imwrite(str(OUT / 'probes.png'), dbg)
    # overlay: all massing outline edges (thin cyan) + floor lines (orange) + probe residual ticks (red)
    ov = (bgr * 0.8).astype(np.uint8)
    def seg(a, b, col, w):
        (pa, pb), z = project(p, np.array([a, b], float), R)
        if (z > 0.1).all():
            cv2.line(ov, tuple(np.round(pa).astype(int)), tuple(np.round(pb).astype(int)), col, w, cv2.LINE_AA)
    for v in mass['volumes']:
        for a, b in volume_edges(v):
            seg(a, b, (255, 255, 0), 2)
    for fl in mass['floors'][1:5]:
        y = fl['y0']
        for v in mass['volumes']:
            if v['kind'] != 'box' or not (v['y'][0] < y < v['y'][1]):
                continue
            (x0, x1), (z0, z1) = v['x'], v['z']
            seg((x0, y, z1), (x1, y, z1), (0, 160, 255), 2)
            seg((x0, y, z0), (x0, y, z1), (0, 160, 255), 2)
    for m in rows:
        cv2.circle(ov, tuple(int(round(v)) for v in m['pt']), 4, (0, 0, 255), -1)
    cv2.imwrite(str(OUT / 'overlay.png'), ov)


if __name__ == '__main__':
    main()
