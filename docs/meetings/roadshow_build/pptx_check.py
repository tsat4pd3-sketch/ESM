"""ตรวจ XML ใน pptx ตามลำดับ/จำนวนลูกที่ schema กำหนด (เฉพาะจุดที่สคริปต์เราแตะเอง)"""
import sys, zipfile, re
from lxml import etree
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
FILL = {'noFill','solidFill','gradFill','blipFill','pattFill','grpFill'}
def rank_sppr(t):
    if t=='xfrm': return 0
    if t in ('custGeom','prstGeom'): return 1
    if t in FILL: return 2
    if t=='ln': return 3
    if t in ('effectLst','effectDag'): return 4
    if t=='scene3d': return 5
    if t=='sp3d': return 6
    if t=='extLst': return 7
    return 99
def rank_ln(t):
    if t in FILL: return 0
    if t in ('prstDash','custDash'): return 1
    if t in ('round','bevel','miter'): return 2
    return {'headEnd':3,'tailEnd':4,'extLst':5}.get(t,99)
def check(el, rank, where, out):
    seen={}; last=-1
    for c in el:
        t=etree.QName(c).localname; r=rank(t)
        if r in seen and r!=99: out.append(f'{where}: ซ้ำ <{t}>')
        if r<last: out.append(f'{where}: ลำดับผิด <{t}>')
        seen[r]=1; last=max(last,r)
for f in sys.argv[1:]:
    z=zipfile.ZipFile(f); out=[]
    for n in z.namelist():
        if not re.match(r'ppt/slides/slide\d+\.xml$', n): continue
        x=etree.fromstring(z.read(n))
        for sp in x.iter(P+'spPr'): check(sp, rank_sppr, n+' spPr', out)
        for ln in x.iter(A+'ln'): check(ln, rank_ln, n+' ln', out)
    kinds={}
    for o in out: k=o.split(': ',1)[1]; kinds[k]=kinds.get(k,0)+1
    print(f.split('/')[-1], 'OK' if not out else kinds)
