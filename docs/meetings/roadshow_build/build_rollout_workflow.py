# -*- coding: utf-8 -*-
"""Workflow ESM รายโมดูล step by step + จุดตัดข้ามโมดูล + ข้อมูลที่ทุกโรงงานต้องเตรียมตอน rollout
(ธีม TSG R01 · ไทย · 2026-12-03)
Run:  python3 build_rollout_workflow.py  →  ../TSAT_ESM_Workflow_Rollout_2026-12-03.pptx
ที่มา: ขั้นตอนรายโมดูลจาก ../../ESM_Workflow_By_Function_TH.html (ส.ค. 69) + กฎใน CLAUDE.md ·
เทมเพลตข้อมูล = build_rollout_templates.py (ชื่อช่องตรวจจากฐานจริง 3 ธ.ค.)
"""
import os
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
import tsg_theme as T
from tsg_theme import GREEN, GREEN_D, GREEN_TINT, BORDER, ORANGE, GREY, WHITE
from build_rollout_templates import S as SHEETS, GROUPS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_ESM_Workflow_Rollout_2026-12-03.pptx")
p = T.new_pres()
page = [0]
C, MID = PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE

# ── จุดตัดข้ามโมดูล (เลขเดียวกันทั้งเด็ค) ──
X = {
    1: ("ผลิต → ซ่อมบำรุง", "บันทึกเครื่องหยุด", "เปิดใบแจ้งซ่อม MO ต่อได้ทันที ไม่คีย์ซ้ำ"),
    2: ("ผลิต → ซ่อมบำรุง", "AM ตรวจเครื่องต้นกะไม่ผ่าน", "เปิดใบแจ้งซ่อมต่อจากผลตรวจ"),
    3: ("ผลิต → ซ่อมบำรุง", "ตัวนับจังหวะปั๊ม (shot)", "แผน PM ตามการใช้งาน"),
    4: ("ซ่อมบำรุง → ผลิต", "ปิดใบซ่อม", "ปิดรายการเครื่องหยุด → OEE คิดถูกทันที"),
    5: ("ซ่อมบำรุง → ผลิต/แผน", "วันครบ PM ล่วงหน้า", "แผนผลิตเห็นวันหยุดเครื่อง + ต้องผลิตเผื่อกี่ชิ้น"),
    6: ("โลจิสติกส์ → ผลิต", "EDI / พยากรณ์ลูกค้า", "คัมบัง → แผนผลิต → คิวงาน → ใบผลิต"),
    7: ("ผลิต → สโตร์", "ปิดใบผลิต", "ของเข้าคลังเอง + ตัดลูกตาม BOM"),
    8: ("คน → ผลิต", "เช็คชื่อ + PPE + ทักษะ", "ลากคนลงจุดงาน (PPE ไม่ครบ = ลงไม่ได้)"),
    9: ("ผลิต → คน", "งานที่ทำจริงต่อจุด", "สะสม EXP ทักษะ → ขอขึ้นขั้น"),
    10: ("ผลิต ↔ คุณภาพ", "ของเสีย / ของสงสัย", "ใบปัญหา + ถังเหลือง → QA ตัดสิน → %Q คิดใหม่"),
    11: ("ผลิต/คน → คุณภาพ", "เปลี่ยนคน/เครื่อง/วัตถุดิบ/วิธี", "ใบ 4M → QA อนุมัติก่อนเดินงาน"),
    12: ("คุณภาพ → วิศวกรรม", "ปิด 8D", "ชี้ PFMEA / Control Plan ที่ต้องแก้ + ขยายผลข้ามพาร์ท"),
    13: ("ซ่อมบำรุง → วิศวกรรม", "อาการเสียซ้ำ", "ใช้ทบทวน PFMEA และแผนควบคุม"),
    14: ("ทุกโมดูล → ผู้บริหาร", "OEE ที่ล็อก · ของเสีย · ต้นทุนซ่อม · กำลังคน", "OBEYA → ตัวเลข Actual ให้ KPI Online"),
}


def notes(s, th):
    s.notes_slide.notes_text_frame.text = th


def content(title, sub=None):
    s = T.blank(p); page[0] += 1
    T.head(s, title, sub)
    T.footer(s, page[0])
    return s


def badge(s, x, y, n, d=0.32, sz=11):
    T.rect(s, x, y, d, d, fill=ORANGE, shape=MSO_SHAPE.OVAL)
    T.text(s, x - 0.05, y, d + 0.1, d, [[(str(n), {"sz": sz, "b": True, "c": WHITE})]], align=C, anchor=MID)


def line(s, x1, y1, x2, y2, c=GREEN, both=True, w=2.25):
    ln = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    ln.line.color.rgb = c; ln.line.width = Pt(w)
    ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    e = ln.line._get_or_add_ln()
    if both:  # schema: headEnd ต้องมาก่อน tailEnd (สลับ = PowerPoint ต้อง Repair)
        e.append(e.makeelement(ns + 'headEnd', {'type': 'triangle'}))
    e.append(e.makeelement(ns + 'tailEnd', {'type': 'triangle'}))


def table(s, x, y, cols, rows, rh=0.42, sz=12, hsz=13, colors=None, bold0=True):
    tw = sum(w for _, w in cols)
    T.rect(s, x, y, tw, rh, fill=GREEN_D)
    xx = x
    for h, w in cols:
        T.text(s, xx + 0.07, y, w - 0.14, rh, [[(h, {"sz": hsz, "b": True, "c": WHITE})]], anchor=MID)
        xx += w
    for i, row in enumerate(rows):
        yy = y + rh * (i + 1)
        if i % 2:
            T.rect(s, x, yy, tw, rh, fill=GREEN_TINT)
        xx = x
        for j, (v, (_, w)) in enumerate(zip(row, cols)):
            c = (colors or {}).get((i, j), GREEN_D if j <= 1 else GREY)
            T.text(s, xx + 0.07, yy, w - 0.14, rh, [[(v, {"sz": sz, "b": (j <= 1 and bold0), "c": c})]], anchor=MID)
            xx += w
    T.rect(s, x, y + rh * (len(rows) + 1), tw, 0.02, fill=GREEN)


# ── 1 ปก ──
s = T.title_slide(p, "ESM: Module Workflows and Rollout Data Preparation",
                  "How modules work · where they hand off · what each plant prepares",
                  "PMO · 3 Dec 2026",
                  "Thai Summit Group",
                  decl_label="My Quality Declaration")
page[0] += 1
notes(s, "เด็คนี้ตอบ 2 คำถาม: หนึ่ง แต่ละโมดูลทำงานทีละขั้นอย่างไร และส่งข้อมูลข้ามกันตรงไหน สอง ตอนขยายไปโรงงานอื่น แต่ละโรงงานต้องเตรียมข้อมูลอะไร ซึ่งมีเทมเพลต Excel แนบมาด้วย")

# ── 2 แผนที่โมดูล ──
s = content("Where the 6 modules connect", "Circled numbers = cross-module hand-offs (next page) · record once, reuse everywhere")
NODES = {"People": (0.6, 1.65, "เช็คชื่อ · กะ · ทักษะ"), "Production": (5.0, 1.65, "ใบผลิต · เครื่องหยุด · OEE"),
         "Maintenance": (9.4, 1.65, "MO · PM/AM · อะไหล่"),
         "Logistics · Store": (0.6, 4.05, "EDI · คัมบัง · แผน · ส่งของ"), "Quality": (5.0, 4.05, "ของเสีย · ถังเหลือง · 4M · 8D"),
         "Engineering (PE)": (9.4, 4.05, "PFC · PFMEA · Control Plan")}
NW, NH = 3.35, 1.0
for k, (x, y, d) in NODES.items():
    hot = k == "Production"
    T.rect(s, x, y, NW, NH, fill=GREEN_D if hot else WHITE, line=GREEN_D, lw=1.75, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, y, NW, NH, [[(k, {"sz": 17, "b": True, "c": WHITE if hot else GREEN_D})],
                             [(d, {"sz": 11, "c": WHITE if hot else GREY})]], align=C, anchor=MID, sa=1)


def cx(k): return NODES[k][0] + NW / 2
def cy(k): return NODES[k][1] + NH / 2


# คน ↔ ผลิต
line(s, 3.95, cy("People"), 5.0, cy("Production")); badge(s, 4.12, 1.72, 8); badge(s, 4.5, 1.72, 9)
# ผลิต ↔ ซ่อม
line(s, 8.35, cy("Production"), 9.4, cy("Maintenance"))
for i, n in enumerate([1, 2, 3, 4, 5]):
    badge(s, 8.38 + (i % 3) * 0.36, 1.74 + (i // 3) * 0.52, n, d=0.3)
# ผลิต ↔ โลจิสติกส์ (ทแยง)
line(s, 5.6, 2.65, 3.4, 4.05); badge(s, 4.05, 3.05, 6); badge(s, 4.45, 3.3, 7)
# ผลิต ↔ คุณภาพ
line(s, cx("Production"), 2.65, cx("Quality"), 4.05); badge(s, 6.82, 3.05, 10); badge(s, 7.2, 3.05, 11)
# คุณภาพ → วิศวกรรม
line(s, 8.35, cy("Quality"), 9.4, cy("Engineering (PE)"), both=False); badge(s, 8.7, 4.12, 12)
# ซ่อม → วิศวกรรม
line(s, cx("Maintenance"), 2.65, cx("Engineering (PE)"), 4.05, both=False); badge(s, cx("Maintenance") + 0.12, 3.18, 13)
# ผู้บริหาร
T.rect(s, 0.6, 5.45, 12.15, 0.72, fill=GREEN_TINT, line=ORANGE, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
badge(s, 0.85, 5.65, 14)
T.text(s, 1.3, 5.45, 11.3, 0.72, [[("Management: ", {"sz": 15, "b": True, "c": GREEN_D}),
                                   ("ทุกโมดูลส่ง OEE ที่ล็อก · ของเสีย · ต้นทุนซ่อม · กำลังคน ขึ้น OBEYA → เป็นตัวเลข Actual ให้ KPI Online", {"sz": 13, "c": GREEN_D})]], anchor=MID)
notes(s, "หกโมดูลของ ESM ผลิตอยู่ตรงกลางเพราะเป็นที่ข้อมูลเกิดมากที่สุด ทุกเส้นคือจุดที่ข้อมูลส่งข้ามโมดูลเอง ไม่ต้องให้คนคีย์ซ้ำ เลขในวงกลมตรงกับตารางหน้าถัดไป และตรงกับเลขที่ติดอยู่บนขั้นตอนของแต่ละโมดูลในหน้าหลังๆ แถบล่างคือทุกโมดูลส่งตัวเลขขึ้นผู้บริหาร")

# ── 3 ตารางจุดตัด ──
s = content("14 Cross-module Hand-offs", "Happens automatically in normal work — if the upstream step is not recorded, downstream is empty")
rows = [[str(n), a, b, c] for n, (a, b, c) in X.items()]
table(s, 0.5, 1.5, [("#", 0.5), ("From → To", 2.75), ("Triggered by", 3.6), ("What the receiver gets", 5.5)], rows, rh=0.335, sz=11, hsz=12,
      colors={(i, 0): ORANGE for i in range(len(rows))})
notes(s, "สิบสี่จุดที่ข้อมูลส่งข้ามโมดูล ข้อสำคัญสำหรับการขยายไปโรงงานอื่นคือ ทุกจุดพึ่งว่าขั้นต้นทางถูกบันทึก ถ้าโรงงานใช้แค่บางโมดูล จุดตัดที่เกี่ยวข้องจะไม่ทำงาน เช่น ใช้ผลิตแต่ไม่ใช้ใบซ่อม ข้อ 1 และ 4 จะขาด")


# ── 4–8 workflow รายโมดูล ──
def workflow(title, sub, steps, nt):
    s = content(title, sub)
    for i, (h, pg, bl, xs) in enumerate(steps):
        x = 0.5 + (i % 4) * 3.1
        y = 1.55 + (i // 4) * 2.42
        T.rect(s, x, y, 2.95, 2.27, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
        T.rect(s, x, y, 2.95, 0.07, fill=ORANGE if xs else GREEN)
        T.text(s, x + 0.15, y + 0.1, 2.7, 0.42, [[(f"{i + 1:02d}  ", {"sz": 16, "b": True, "c": ORANGE}), (h, {"sz": 14, "b": True, "c": GREEN_D})]], anchor=MID)
        T.text(s, x + 0.15, y + 0.5, 2.7, 0.3, [[(pg, {"sz": 11, "c": GREY})]])
        T.text(s, x + 0.15, y + 0.82, 2.7, 1.05, [[("•  " + b, {"sz": 11, "c": GREEN_D})] for b in bl], sa=3)
        for j, n in enumerate(xs):
            badge(s, x + 0.15 + j * 0.38, y + 1.85, n, d=0.3)
        if i % 4 < 3:
            T.text(s, x + 2.92, y + 0.95, 0.2, 0.3, [[("›", {"sz": 16, "b": True, "c": GREEN})]], align=C)
    T.text(s, 0.5, 6.42, 12.3, 0.3, [[("วงกลมส้ม = จุดตัดข้ามโมดูล (ดูหน้า 3)", {"sz": 11, "c": GREY})]])
    notes(s, nt)


workflow("Production — One Shift in 8 Steps", "Each step hands its data to the next automatically", [
    ("Attendance + PPE", "หน้าเช็คชื่อ", ["มา / ลา / ขาด · ติ๊ก PPE ตามที่ไลน์กำหนด", "ยืมคนข้ามไลน์ · จองรถ OT"], [8]),
    ("Assign to stations", "ผังจัดกำลังคน", ["เห็น % ความเหมาะกับทักษะของจุด", "PPE ไม่ครบ = ลงจุดไม่ได้ · ย้ายจุด = เปิด 4M"], [8, 11]),
    ("Morning meeting", "บอร์ดประชุม", ["สรุปเมื่อวานอัตโนมัติ", "สร้างงานติดตามจากจุดที่หลุดแผน"], []),
    ("Open shift + orders", "รายงานการผลิต", ["สแกนคัมบัง หรือเปิดเป้าเอง", "ยอดค้างกะก่อนยกมาให้ · งานคู่ RH/LH เปิดคู่"], [6]),
    ("Run line · live entry", "รายงานการผลิต", ["ยอดสะสมทุกช่วงพัก · OEE สดระหว่างกะ", "เครื่องหยุด / ของเสีย สแกน QR ที่เครื่อง"], [1, 3, 10]),
    ("Self-checks", "ศูนย์รวมระบบเช็ค", ["AM ต้นกะ · Poka-Yoke · LPA", "ตรวจไม่ผ่าน เปิดใบซ่อมต่อได้ทันที"], [2]),
    ("Close shift · approval", "รายงานการผลิต", ["หัวหน้ากลุ่มขอปิด → หัวหน้าส่วนอนุมัติ/ตีกลับ", "ปิดแล้ว OEE ล็อก · ของเข้าคลังเอง"], [7, 9, 14]),
    ("Fix + improve", "4M · Kaizen", ["เปลี่ยนคน/เครื่อง/วัตถุดิบ/วิธี ผ่าน SV → QA", "เปิดโปรเจคปรับปรุงจากพาเรโต"], [11]),
], "ฝ่ายผลิตคือที่ข้อมูลเกิดมากที่สุด ขั้นที่มีวงกลมส้มคือขั้นที่ส่งข้อมูลไปโมดูลอื่น เช่น ขั้นห้าเดินไลน์ บันทึกเครื่องหยุดแล้วกลายเป็นใบซ่อมได้ บันทึกของเสียแล้วไปถังเหลืองให้ QA ขั้นเจ็ดปิดกะแล้วของเข้าคลังเองและ OEE ถูกล็อกขึ้นผู้บริหาร")

workflow("Maintenance — From Breakdown to Close-out", "4 maintenance teams in one system: MTN · JIG · DIE · AM (operator checks)", [
    ("Detect breakdown", "ผังรวมโรงงาน", ["ผลิตบันทึกปุ๊บ ผังเปลี่ยนแดง", "ค้างเกินเวลา ระบบแจ้งเอง"], [1]),
    ("Raise repair order", "ใบแจ้งซ่อม MO", ["เปิดต่อจากรายการเครื่องหยุด / AM ไม่ผ่าน", "สแกน QR เติมไลน์ · CC ให้"], [1, 2]),
    ("Accept → issue MO no.", "ขั้นที่ 2 ของใบ", ["เลขใบรันแยกทีม", "มอบหมายช่างจากฐานพนักงานจริง"], []),
    ("Repair + spare issue", "ใบ MO + คลังอะไหล่", ["เบิกแล้วตัดสต็อกทันที", "ค่าแรง + อะไหล่ = ต้นทุนรายเครื่อง"], [14]),
    ("Post-repair check", "ขั้นตรวจ", ["ผู้ตรวจเซ็นบนจอ", "ไม่ผ่าน ตีกลับไปขั้นซ่อม"], []),
    ("Handover + close", "ขั้นปิด", ["ปิดใบ = ปิดรายการเครื่องหยุด → OEE ถูก", "อาการที่เสียซ้ำ ส่งให้ทบทวน PFMEA"], [4, 13]),
    ("Planned PM", "แผน PM", ["รอบตามเวลา / วันผลิต / จำนวน shot", "เห็นวันครบล่วงหน้า + ผลิตเผื่อ"], [3, 5]),
    ("Parts and storage", "คลัง · ผัง · ทะเบียน", ["อะไหล่ Rank A/B/C จากการใช้จริง", "ผังชั้นวาง · ประวัติเครื่องจาก QR"], []),
], "ซ่อมบำรุงรับข้อมูลจากผลิตเป็นหลัก ใบซ่อมผูกกับรายการเครื่องหยุดจริงเสมอ และเมื่อปิดใบ ระบบปิดรายการเครื่องหยุดให้ OEE คิดถูก PM ส่งวันครบกำหนดกลับไปให้แผนผลิตรู้ล่วงหน้า")

workflow("Logistics — From Customer Order to Truck", "Planner · Store · Heijunka · Delivery", [
    ("Customer demand", "Planner & Sales", ["อัปไฟล์ EDI 830 / 862", "จับคู่เลขลูกค้า → MAT · จับไม่ได้ต้องเตือน"], [6]),
    ("Kanban calculation", "แท็บคำนวณคัมบัง", ["จากพยากรณ์ + วันทำงานในปฏิทินบริษัท", "บอก % ภาระของไลน์ก่อนรับงาน"], [6]),
    ("Production planning", "แผนการผลิต", ["เทียบกำลังผลิตจริงจากประวัติ", "เห็นวัน PM ล่วงหน้า"], [6, 5]),
    ("Store + line supply", "Store", ["ปิดใบผลิต → ของเข้าคลังเอง", "จ่ายเข้าไลน์ตาม Min / Max"], [7]),
    ("Heijunka board", "บอร์ดคิวงาน", ["คิวงานรายไลน์ · รอบส่งวันนี้", "เรียกภาชนะเปล่าด้วย QR"], [6]),
    ("In-plant transport", "มอบหมายขนส่ง", ["มอบคนขับ / รถ ต่อรอบ", "เส้นทางบนผังจริง"], []),
    ("Ship to customer", "Delivery", ["นับถอยหลัง 4 เฟส", "กด 'ส่งแล้ว' ตัดสต็อก · ตัดไม่ได้ต้องรายงาน"], []),
    ("Monitoring", "Store Monitor · Rundown", ["ต่ำกว่า Min / เกิน Max / รอบส่งเลยเวลา", "พาร์ทที่จะขาดเร็วสุดขึ้นบน"], []),
], "โลจิสติกส์เป็นต้นทางของงานผลิต ความต้องการลูกค้าไหลเป็นคัมบัง แผนผลิต และคิวงาน แล้วกลับมาเป็นของเข้าคลังเมื่อปิดใบผลิต ขั้นห้าถึงแปดเป็นงานภายในโลจิสติกส์เอง")

workflow("Quality — From Line Defects to Design Document Updates", "Suspect parts are not defects until QA decides", [
    ("Record defects", "รายงานการผลิต", ["ผลิตบันทึกระหว่างกะ", "ของสงสัยกันออกจาก %Q ไว้ก่อน"], [10]),
    ("Problem report", "ใบรายงานปัญหาการผลิต", ["ออกใบ = เขียนทะเบียนก่อนพิมพ์", "พิมพ์ซ้ำ = ใบเดิม เลขเดิม"], [10]),
    ("Yellow / red bins", "ทะเบียนถัง", ["แท็กพร้อมอายุ", "ถังแดง = ของเสียยืนยัน"], [10]),
    ("QA disposition", "ผลพิจารณา", ["ดี · ซ่อม · ใช้ตามสภาพ · ทิ้ง", "ตัดสินแล้ว %Q ของกะคิดใหม่"], [10]),
    ("4M approval", "4M Change", ["SV → QA (ถ้าต้องผ่าน QA) → อนุมัติ", "ตีกลับต้องมีเหตุผล · แจ้งทุกครั้ง"], [11]),
    ("Planned inspection", "Inspection · LPA · Poka-Yoke", ["ค่าวัดหลุดสเปก บล็อกไม่ให้กดผ่าน", "ช่องว่างต้องบอกว่าไม่ได้ตรวจ/ไม่ได้ผลิต"], []),
    ("Claims + 8D", "QA / 8D", ["เคลมลูกค้า → 8D", "ผูกกับพาร์ทและใบผลิต"], []),
    ("Close the loop", "PE Core Tools", ["ปิด 8D → ชี้ PFMEA / CP บรรทัดที่ต้องแก้", "ขยายผลไปพาร์ทที่คล้ายกัน"], [12]),
], "หลักสำคัญของโมดูลคุณภาพคือของสงสัยยังไม่นับเป็นของเสีย จนกว่า QA จะตัดสิน ตัดสินแล้วระบบคิด %Q ของกะนั้นใหม่ ปลายทางของลูปคือปิด 8D แล้วระบบชี้ว่าต้องแก้ PFMEA หรือ Control Plan บรรทัดไหน")

workflow("People — From Registration to Skill Level-up", "One set of people data for attendance, staffing and the Skills Matrix", [
    ("Employee register", "Register", ["รหัส · รูป · ไลน์ · ทีม A/B/C", "คะแนนทักษะตั้งต้น"], []),
    ("Shift schedule", "จัดกะ", ["ทีม A/B สลับกะ · C กะเช้าตลอด", "ไลน์ลูกได้กะตามไลน์แม่"], []),
    ("Attendance + PPE", "หน้าเช็คชื่อ", ["ทุกกะ · PPE รายชิ้น", "รู้ยอดคนขาดก่อนเริ่มงาน"], [8]),
    ("Borrow staff · OT", "เช็คชื่อ · จองรถ OT", ["ยืมคนข้ามไลน์รายกะ", "วันหยุดมา OT 8 หรือ 10 ชม."], []),
    ("Station assignment", "ผังจัดกำลังคน", ["% ความเหมาะกับทักษะของจุด", "ย้ายจุด/ข้ามไลน์ = ใบ 4M Man"], [8, 11]),
    ("Real work → EXP", "Skills (ระบบคิดเองทุกคืน)", ["นับจากงานจริงที่จุดนั้น", "ห้ามแก้คะแนนเองจากหน้าจอ"], [9]),
    ("OJT + assessment", "OJT · ใบประเมินรายบุคคล", ["บันทึกการสอนงาน", "พิมพ์ตามฟอร์มบริษัท"], []),
    ("Level-up request", "คิวขึ้นขั้น", ["ขั้น 25/50/75/100", "ต้องมีคนอนุมัติทุกครั้ง"], []),
], "ข้อมูลคนชุดเดียวกันใช้ตั้งแต่เช็คชื่อ จัดคนลงจุด จนถึงประเมินทักษะ คะแนนทักษะเพิ่มจากงานจริงที่ระบบคิดเองทุกคืน และการขึ้นขั้นต้องมีคนอนุมัติเสมอ ปัจจุบันสูตร EXP รุ่นใหม่ยังทดลองเงียบอยู่ รุ่นเดิมยังคุมคะแนนจริง")

# ── 9 ลำดับเตรียมข้อมูล ──
s = content("New Plant Rollout: Data Preparation Order", "Later sheets reference earlier ones — wrong order = no match")
grp_desc = {"A": "Org · Lines · Time", "B": "People", "C": "Machines · Maintenance", "D": "Products · Logistics", "E": "Quality"}
by = {}
for sp in SHEETS:
    by.setdefault(sp[0][0], []).append(sp)
for i, g in enumerate("ABCDE"):
    x = 0.5 + i * 2.5
    T.rect(s, x, 1.55, 2.35, 0.75, fill=ORANGE if g == "A" else GREEN_D, shape=MSO_SHAPE.CHEVRON if i else MSO_SHAPE.PENTAGON)
    T.text(s, x + 0.2, 1.55, 1.95, 0.75, [[(f"{g} · {grp_desc[g]}", {"sz": 12, "b": True, "c": WHITE})]], align=C, anchor=MID)
    lines = []
    for sp in by[g]:
        must = sp[7] == "ต้องมี"
        lines.append([(sp[0] + "  ", {"sz": 11, "b": True, "c": ORANGE if must else GREY}), (sp[1], {"sz": 11, "c": GREEN_D if must else GREY})])
    T.text(s, x + 0.05, 2.45, 2.35, 3.6, lines, sa=4)
T.text(s, 0.5, 6.15, 12.3, 0.5, [[("รหัสสีส้ม = ต้องมีก่อน go-live  ·  สีเทา = ต้องมีก่อนเปิดใช้โมดูลนั้น  ·  ", {"sz": 12, "b": True, "c": GREEN_D}),
                                  (f"รวม {len(SHEETS)} ชีทข้อมูล ในไฟล์ TSAT_ESM_Rollout_Data_Template", {"sz": 12, "c": GREY})]], anchor=MID)
notes(s, "ลำดับสำคัญเพราะชีทหลังอ้างชื่อจากชีทก่อน เช่น ทุกโมดูลใช้ชื่อไลน์จากชีท A04 ถ้ากรอกเครื่องจักรก่อนตั้งชื่อไลน์ จะจับคู่ไม่ได้ รหัสสีส้มคือขั้นต่ำที่ต้องมีก่อนวันเปิดใช้ ที่เหลือเตรียมก่อนเปิดใช้โมดูลนั้นๆ")

# ── 10 ใครเตรียมอะไร ──
s = content("Who Prepares What", "Each sheet has an owner · the plant Special User compiles and checks before submission")
rows = []
for sp in SHEETS:
    rows.append([sp[0], sp[1], sp[4], sp[6]])
half = (len(rows) + 1) // 2
for k, part in enumerate([rows[:half], rows[half:]]):
    table(s, 0.5 + k * 6.2, 1.5, [("#", 0.55), ("Sheet", 2.8), ("Owner", 2.6)],
          [[r[0], r[1], r[2]] for r in part], rh=0.3, sz=11, hsz=11,
          colors={(i, 0): (ORANGE if SHEETS[(0 if k == 0 else half) + i][7] == "ต้องมี" else GREY) for i in range(len(part))})
notes(s, "สรุปเจ้าภาพของแต่ละชีท HR เป็นเจ้าของข้อมูลคนและปฏิทิน ซ่อมบำรุงเป็นเจ้าของเครื่องจักรและอะไหล่ PE และ Planner เป็นเจ้าของสินค้าและ BOM Special User ของโรงงานรวบรวมทั้งหมดและตรวจก่อนส่งให้ทีม Platform")

# ── 11 นอกจาก Excel ──
s = content("Beyond the Excel Data — What Else to Prepare", "")
cards = [("People", ["Special User 1 คน + % เวลาที่หัวหน้าเซ็นปล่อย", "ผู้อนุมัติแต่ละขั้น (SV · QA · หัวหน้าส่วน)", "รายชื่อผู้ใช้ + อีเมลบริษัท (ถ้าใช้ SSO)"]),
         ("Attachments", ["รูปพนักงาน (ตั้งชื่อ = รหัส · ไม่รับ GIF)", "รูปผังไลน์ + ผังโรงงาน (JPG/WebP ไม่ใช้ PNG)", "ลายเซ็นผู้อนุมัติ · โลโก้บริษัท", "เลขฟอร์ม + Rev ของบริษัท"]),
         ("Shop-floor devices", ["PC / แท็บเล็ตต่อไลน์", "จอ TV (Chromium ≥ 94)", "มือถือ/handheld + เครื่องสแกน", "ป้าย QR ติดเครื่อง · จิ๊ก · แม่พิมพ์ (พิมพ์จากระบบ)"]),
         ("Network", ["Wi-Fi ครอบทุกไลน์", "ทางเข้าจากมือถือนอกโรงงาน", "ผู้ติดต่อ IT ของไซต์"])]
for i, (h, ls) in enumerate(cards):
    x = 0.5 + i * 3.1
    T.rect(s, x, 1.55, 2.95, 4.4, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, 1.55, 2.95, 0.5, fill=GREEN_D)
    T.text(s, x, 1.55, 2.95, 0.5, [[(h, {"sz": 15, "b": True, "c": WHITE})]], align=C, anchor=MID)
    T.text(s, x + 0.2, 2.15, 2.6, 3.7, [[("•  " + l, {"sz": 12, "c": GREEN_D})] for l in ls], sa=8)
notes(s, "สิ่งที่ต้องเตรียมนอก Excel สี่กลุ่ม เรื่องคน ไฟล์แนบ อุปกรณ์หน้างาน และเครือข่าย จอ TV ต้องรองรับ Chromium 94 ขึ้นไปเพราะระบบทดสอบกับรุ่นนี้ รูปผังไลน์ไม่ใช้ PNG เพราะไฟล์ใหญ่กินแบนด์วิดท์")

# ── 12 กติกาข้อมูล ──
s = content("Data Rules Every Plant Must Know Before Entry", "Breaking these = silently wrong numbers or failed matches")
rules = [("Line · MAT · machine no. · customer are match keys", "สะกดแบบเดียวทุกชีท · ตั้งแล้วอย่าเปลี่ยน · ระบบยุบได้แค่รูปแบบ (SW10 = SW-10) ไม่เดาชื่อย่อ"),
         ("CT = seconds per stroke", "งานคู่ RH/LH ปั๊มทีเดียวได้ 2 ชิ้น — ยอดผลิตนับชิ้น เวลามาตรฐานนับจังหวะ"),
         ("Unknown = leave blank, never 0", "เช่น ความสูงแม่พิมพ์ · CT — ระบบจะบอกว่าคิดไม่ได้ แทนที่จะคิดผิด"),
         ("Category lists must be complete", "เครื่องหยุด / ของเสีย / อาการเสีย ห้ามมีแต่ 'อื่นๆ' — จอวิเคราะห์ชี้เป้าไม่ได้"),
         ("Company calendar must cover the full year", "แผนผลิตและคัมบังนับวันทำงานจากปฏิทินจริง ไม่ใช่ 22 หรือ 26 วันคงที่"),
         ("Company data separation comes first", "ระบบยังไม่มีช่องบริษัท (company_id) — งานฐานรากต้องเสร็จก่อนนำเข้าโรงงานที่ 2")]
for i, (h, d) in enumerate(rules):
    x = 0.5 + (i % 2) * 6.2
    y = 1.55 + (i // 2) * 1.55
    T.rect(s, x, y, 6.0, 1.38, fill=WHITE, line=ORANGE if i == 5 else BORDER, lw=1.5 if i == 5 else 0.75, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, y, 0.1, 1.38, fill=ORANGE if i == 5 else GREEN)
    T.text(s, x + 0.3, y + 0.1, 5.55, 1.2, [[(h, {"sz": 15, "b": True, "c": ORANGE if i == 5 else GREEN_D})], [(d, {"sz": 12, "c": GREY})]], sa=4)
notes(s, "หกกติกาที่ถ้ากรอกผิดตัวเลขจะเพี้ยนแบบไม่มีใครเห็น ข้อสุดท้ายเป็นเงื่อนไขของทีม Platform เอง ระบบยังไม่มีช่องแยกบริษัท ต้องทำงานฐานรากเสร็จก่อนนำข้อมูลโรงงานที่สองเข้า")

p.save(OUT)
print("saved", OUT, len(p.slides), "slides")
