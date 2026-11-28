# Floor outlines traced on 01-zunanjost/hero/hero-dan.png (2752x1536 px).
# V = building volumes with slab-line y values; PENT = penthouse polygons; paths() = merged SVG path per floor (needs shapely).
def lerp(a,b,t):return [a[i]+(b[i]-a[i])*t for i in range(len(a))]
C0=[1305,1183,1010,842,668];C1=[1150,1060,930,800,685]
CM=lerp(C0,C1,(1880-1075)/(2000-1075))
R=[1086,1002,897,788,677]
# (xL,xR, [g,s1,s2,s3,s4] at xL, same at xR, topL, topR)
V=[
 (215,400,[1310,1175,1015,850,689],[1420,1258,1068,872,680],450,398),
 (400,1075,[1420,1258,1068,872,680],[1395,1245,1065,872,685],398,435),
 (1075,1880,C0,CM,428,475),
 (1880,2000,CM,C1,545,550),
 (2000,2115,R,R,552,552),
 (2115,2525,R,R,515,518),
 (2525,2630,R,R,635,640),
]
PENT=[
 [(290,292),(600,245),(1200,275),(1310,287),(1800,380),(1800,468),(1075,428),(400,398),(290,420)],
 [(1840,425),(2115,420),(2170,388),(2355,435),(2355,515),(2115,515),(2115,552),(1840,552)],
]
def floors():
    out=[[] for _ in range(6)]
    for xL,xR,a,b,tL,tR in V:
        a=a+[tL];b=b+[tR]
        for f in range(5):
            out[f].append([(xL,a[f]),(xR,b[f]),(xR,b[f+1]),(xL,a[f+1])])
    out[5]=PENT
    return out
def paths():
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    res=[]
    for polys in floors():
        u=unary_union([Polygon(p).buffer(1.5,join_style=2) for p in polys]).buffer(-1.5,join_style=2).simplify(0.8)
        geoms=list(u.geoms) if hasattr(u,'geoms') else [u]
        d=''
        for g in geoms:
            c=list(g.exterior.coords)[:-1]
            d+='M'+' L'.join(f'{x:.0f},{y:.0f}' for x,y in c)+' Z '
        res.append(d.strip())
    return res
