# -*- coding: utf-8 -*-
"""สไลด์ 1 หน้า: แบ่งหน้าที่ทีม OT ↔ ทีม Digitalization (TSIA) — ธีม TSG R01 · 2026-12-07
Run:  python3 build_ot_digital_split.py  →  ../TSAT_TSIA_OT_Digitalization_Split_2026-12-07.pptx
      แล้ว  python3 pptx_check.py <ไฟล์>  ต้องขึ้น OK
ที่มา: ข้อตกลงที่ user ยืนยัน 07/12 (OT = เชื่อมเครื่องจักรส่งค่าขึ้น server · Digitalization = นำค่าไปทำงานต่อ)
      + หลักใน docs/SCADA_REALTIME_DESIGN.md §1 (SCADA = ข้อเท็จจริง · คน = เหตุผล · ESM = เจ้าของสูตร)
"""
import os
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.dml import MSO_LINE_DASH_STYLE
import tsg_theme as T
from tsg_theme import GREEN, GREEN_D, GREEN_TINT, BORDER, ORANGE, GREY, WHITE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_TSIA_OT_Digitalization_Split_2026-12-07.pptx")
C, MID = PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE

p = T.new_pres()
s = T.blank(p)
T.head(s, "Responsibility Split: OT ↔ Digitalization",
       "OT connects machines and sends data to the server · Digitalization puts the data to work")
T.footer(s, 1)


def arrow(x1, y1, x2, y2, c=GREEN):
    ln = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    ln.line.color.rgb = c; ln.line.width = Pt(2.5)
    e = ln.line._get_or_add_ln()
    e.append(e.makeelement('{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd', {'type': 'triangle'}))


def box(x, y, w, h, head, sub, lines, fill, hc=WHITE):
    T.rect(s, x, y, w, h, fill=WHITE, line=fill, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, y, w, 0.72, fill=fill, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, y, w, 0.72, [[(head, {"sz": 15, "b": True, "c": hc})], [(sub, {"sz": 11, "c": hc})]], align=C, anchor=MID, sa=0)
    T.text(s, x + 0.15, y + 0.82, w - 0.3, h - 0.9, [[("•  " + l, {"sz": 12, "c": GREEN_D})] for l in lines], sa=4)


# ── แถวบน: เส้นทางข้อมูล ──
Y, H = 1.6, 2.45
box(0.5, Y, 1.9, H, "Machines", "Shop-floor devices", ["PLC", "เซ็นเซอร์", "มิเตอร์ ไฟ/ลม/น้ำ"], GREY)
arrow(2.42, Y + 1.2, 2.75, Y + 1.2)
box(2.8, Y, 3.55, H, "OT team", "Machine Connectivity · คุณ Nikorn",
    ["ต่อเครื่องด้วยอุปกรณ์ทุกรูปแบบ (PLC · gateway · edge)",
     "ส่งค่าขึ้น server ตาม tag list ที่ตกลง",
     "ดูแลอุปกรณ์ + เครือข่ายฝั่งเครื่อง (OT security)"], GREEN_D)
# จุดส่งมอบ
hx = 6.62
ln = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(hx), Inches(Y - 0.05), Inches(hx), Inches(Y + H + 0.05))
ln.line.color.rgb = ORANGE; ln.line.width = Pt(2.5); ln.line.dash_style = MSO_LINE_DASH_STYLE.DASH
arrow(6.37, Y + 1.2, 6.87, Y + 1.2, ORANGE)
T.text(s, hx - 0.9, Y + H + 0.06, 1.8, 0.5, [[("Handover point", {"sz": 12, "b": True, "c": ORANGE})],
                                            [("ค่าลงฐานข้อมูลบน server", {"sz": 11, "c": ORANGE})]], align=C, sa=0)
box(6.9, Y, 3.75, H, "Digitalization team", "ใช้ข้อมูล · คุณ Dulyatrust",
    ["คำนวณ OEE · TPM · Utility / Energy",
     "จอหน้างาน · แจ้งเตือน · รายงาน",
     "สูตรอยู่ที่เดียว (src/utils/oee.js)"], ORANGE)
arrow(10.67, Y + 1.2, 11.0, Y + 1.2)
box(11.05, Y, 1.8, H, "Users", "หน้างาน · ผู้บริหาร", ["ตัดสินใจจากตัวเลขชุดเดียว"], GREEN)
# คนบันทึก → Digitalization
T.rect(s, 6.9, 4.62, 3.75, 0.55, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 6.9, 4.62, 3.75, 0.55, [[("คนบันทึก: ", {"sz": 12, "b": True, "c": GREEN_D}),
                                  ("สาเหตุที่หยุด · ของดี/ของเสีย", {"sz": 12, "c": GREEN_D})]], align=C, anchor=MID)
arrow(8.77, 4.62, 8.77, Y + H + 0.02)

# ── แถวล่าง: ข้อตกลง ──
T.text(s, 0.5, 4.62, 6.0, 0.4, [[("Agreements needed", {"sz": 15, "b": True, "c": GREEN_D})]])
agree = [("1. Data format agreement", "tag list + ความหมาย · หน่วย · ความถี่ · เวลาไทยตรงกันทุกเครื่อง"),
         ("2. Missing data", "Digitalization ตรวจเจอ + ขึ้นจอว่าไม่ส่งมากี่นาที · OT ไปแก้ที่อุปกรณ์"),
         ("3. One place for formulas", "OT / vendor SCADA ไม่คำนวณ OEE เอง — กัน OEE 2 ชุด"),
         ("4. What machines cannot tell", "สาเหตุหยุด + ของเสีย ยังมาจากคน · OT ช่วยลดการกรอกเวลาและจำนวน")]
for i, (h, d) in enumerate(agree):
    x = 0.5 + (i % 2) * 3.1
    y = 5.05 + (i // 2) * 0.82
    T.rect(s, x, y, 3.0, 0.75, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.rect(s, x, y, 0.08, 0.75, fill=ORANGE if i == 2 else GREEN)
    T.text(s, x + 0.18, y + 0.03, 2.75, 0.7, [[(h, {"sz": 12, "b": True, "c": ORANGE if i == 2 else GREEN_D})], [(d, {"sz": 11, "c": GREY})]], anchor=MID, sa=1)
T.text(s, 6.9, 5.3, 5.95, 1.3, [[("หลัก: ", {"sz": 13, "b": True, "c": GREEN_D}),
                                 ("เครื่อง = ข้อเท็จจริง · คน = เหตุผล · ระบบ = เจ้าของสูตร", {"sz": 13, "b": True, "c": ORANGE})],
                                [("ชื่อกล่อง \"OEE / TPM / Utility\" ใต้ทีม OT ในผัง TSIA ควรเปลี่ยนเป็น \"Machine Connectivity\" "
                                  "เพื่อไม่ให้เข้าใจว่า OT เป็นเจ้าของตัวเลข", {"sz": 11, "c": GREY})]], sa=4)

s.notes_slide.notes_text_frame.text = (
    "แบ่งหน้าที่ตามเส้นทางข้อมูล ทีม OT ต่อเครื่องจักรด้วยอุปกรณ์ทุกรูปแบบแล้วส่งค่าขึ้น server ความรับผิดชอบเปลี่ยนมือตรงเส้นประสีส้ม "
    "คือเมื่อค่าลงฐานข้อมูลแล้ว หลังจากนั้นทีม Digitalization นำค่าไปคำนวณ OEE TPM และ Utility แล้วแสดงให้ผู้ใช้ "
    "สาเหตุที่เครื่องหยุดและของดีของเสีย เครื่องบอกไม่ได้ ยังมาจากคนบันทึก "
    "ข้อตกลงสี่ข้อด้านล่างต้องคุยให้จบก่อนเริ่ม ข้อสามสำคัญที่สุด สูตร OEE อยู่ที่เดียว ไม่ให้มีสองชุด")
p.save(OUT)
print("saved", OUT)
