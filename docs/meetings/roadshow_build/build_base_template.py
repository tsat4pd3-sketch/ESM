# -*- coding: utf-8 -*-
"""สร้างฐานเด็คจาก template จริง "Presentation_template_VX_R01.pptx" (user ส่งมา 08/12/2569)
Run:  python3 build_base_template.py <path/to/Presentation_template_VX_R01.pptx>
  →  tsg_assets/tsg_template_r01_base.pptx  (ลบสไลด์ตัวอย่าง 15 หน้าออก · master/layout/theme/footer/ฟอนต์ฝัง เดิมเป๊ะ)
  →  tsg_assets/tpl_*.png|jpg               (รูปต้นฉบับจาก template ที่ปก/divider ใช้ — ไบต์เดิม ไม่บีบใหม่)

ทำไม: template เต็มหนัก 24.7 MB (รูป divider PNG ใหญ่) commit ไม่ไหว · เด็คเดิมสร้างจาก template เปล่าของ python-pptx
      ⇒ theme เป็น Calibri · footer วาดเอง (ฟอนต์ผิด) · เลขหน้าเป็นข้อความตาย — ตรวจพบ 08/12
"""
import os, sys, zipfile, hashlib
from pptx import Presentation

HERE = os.path.dirname(os.path.abspath(__file__))
ASSET = os.path.join(HERE, "tsg_assets")
SRC = sys.argv[1]

# รูปที่ใช้: ชื่อไฟล์ใน template → ชื่อใน tsg_assets
MEDIA = {
    "ppt/media/image2.png": "tpl_logo.png",        # โลโก้ปก + footer (layout 12 ใช้ตัวนี้)
    "ppt/media/image5.png": "tpl_cover_1.png",     # แถบรูปปก ซ้าย→ขวา (x 2.30 · 4.53 · 6.68 · 8.83)
    "ppt/media/image4.jpg": "tpl_cover_2.jpg",
    "ppt/media/image6.png": "tpl_cover_3.png",     # template crop ขวา 30.36%
    "ppt/media/image3.jpg": "tpl_cover_4.jpg",
    "ppt/media/image7.jpg": "tpl_divider_1.jpg",   # divider หน้า 7 ของ template (crop ล่าง 5.569%)
}

z = zipfile.ZipFile(SRC)
for src, dst in MEDIA.items():
    data = z.read(src)
    open(os.path.join(ASSET, dst), "wb").write(data)
    print("media", dst, len(data), hashlib.md5(data).hexdigest()[:10])

p = Presentation(SRC)
ids = p.slides._sldIdLst
for sldId in list(ids):
    rId = sldId.rId
    p.part.drop_rel(rId)
    ids.remove(sldId)
out = os.path.join(ASSET, "tsg_template_r01_base.pptx")
p.save(out)
print("base", out, os.path.getsize(out), "bytes ·", len(p.slides), "slides ·", len(p.slide_masters), "masters")
