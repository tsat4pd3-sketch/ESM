"""ซ่อม pptx ในที่: รวม <a:effectLst> ที่ซ้ำใน spPr เป็นตัวเดียว + เรียง headEnd ก่อน tailEnd ใน <a:ln>
เขียนกลับเฉพาะ part ที่เปลี่ยน ที่เหลือคัดลอกไบต์เดิม"""
import sys, zipfile, re, shutil, os
from lxml import etree
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
for f in sys.argv[1:]:
    zin = zipfile.ZipFile(f); tmp = f + '.tmp'; nfix = 0
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if re.match(r'ppt/slides/slide\d+\.xml$', info.filename):
                x = etree.fromstring(data); ch = 0
                for sp in x.iter(P + 'spPr'):
                    effs = sp.findall(A + 'effectLst')
                    for extra in effs[1:]:
                        for c in list(extra): effs[0].append(c)
                        sp.remove(extra); ch += 1
                for ln in x.iter(A + 'ln'):
                    h = ln.find(A + 'headEnd'); t = ln.find(A + 'tailEnd')
                    if h is not None and t is not None and list(ln).index(h) > list(ln).index(t):
                        ln.remove(h); t.addprevious(h); ch += 1
                if ch:
                    data = etree.tostring(x, xml_declaration=True, encoding='UTF-8', standalone=True); nfix += ch
            zout.writestr(info, data)
    os.replace(tmp, f)
    print(os.path.basename(f), 'fixed', nfix)
