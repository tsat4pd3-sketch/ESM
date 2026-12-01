# -*- coding: utf-8 -*-
"""ทีม ESM Platform ทั้งกลุ่ม — ผังทีม · JD · Special User · ข้อตกลง IT/OT (ธีม TSG R01 · ไทย · 2026-12-01)
Run:  python3 build_platform_team.py  →  ../TSAT_ESM_Platform_Team_2026-12-01.pptx
ข้อมูลจาก user 01/12: ESM ขึ้น private cloud ใช้ทั้งกลุ่ม (~40 บริษัท · 7 กลุ่มธุรกิจ) ถึงปี 2030 ·
ทีมแกน 4–5 คน + Claude 5 seat · IT/OT ซัพพอร์ต · Special User บริษัทละ 1 คน (แยกจากทีมแกน)
ที่ยังไม่รู้ = [รอระบุ] ห้ามเดา
"""
import os
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
import tsg_theme as T
from tsg_theme import GREEN, GREEN_D, GREEN_TINT, BORDER, ORANGE, GREY, WHITE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_ESM_Platform_Team_2026-12-01.pptx")
p = T.new_pres()
page = [0]
C, MID = PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE
TBD = "[รอระบุ]"


def notes(s, th):
    s.notes_slide.notes_text_frame.text = th


def content(title, sub=None):
    s = T.blank(p); page[0] += 1
    T.head(s, title, sub)
    T.footer(s, page[0])
    return s


def table(s, x, y, cols, rows, rh=0.42, sz=12, hsz=13, colors=None):
    tw = sum(w for _, w in cols)
    T.rect(s, x, y, tw, rh, fill=GREEN_D)
    xx = x
    for h, w in cols:
        T.text(s, xx + 0.08, y, w - 0.16, rh, [[(h, {"sz": hsz, "b": True, "c": WHITE})]], anchor=MID)
        xx += w
    for i, row in enumerate(rows):
        yy = y + rh * (i + 1)
        if i % 2:
            T.rect(s, x, yy, tw, rh, fill=GREEN_TINT)
        xx = x
        for j, (v, (_, w)) in enumerate(zip(row, cols)):
            c = (colors or {}).get((i, j), GREEN_D if j == 0 else GREY)
            T.text(s, xx + 0.08, yy, w - 0.16, rh, [[(v, {"sz": sz, "b": j == 0 or c == ORANGE, "c": c})]], anchor=MID)
            xx += w
    T.rect(s, x, y + rh * (len(rows) + 1), tw, 0.02, fill=GREEN)


def box(s, x, y, w, h, head, sub, c, solid=False):
    T.rect(s, x, y, w, h, fill=c if solid else WHITE, line=c, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, y, w, h, [[(head, {"sz": 14, "b": True, "c": WHITE if solid else c})],
                           [(sub, {"sz": 11, "c": WHITE if solid else GREY})]], align=C, anchor=MID, sa=0)


def vl(s, x, y1, y2, c=GREEN):
    T.rect(s, x - 0.015, y1, 0.03, y2 - y1, fill=c)


def hl(s, x1, x2, y, c=GREEN):
    T.rect(s, x1, y - 0.015, x2 - x1, 0.03, fill=c)


def banner(s, t, c=ORANGE, y=6.3):
    T.text(s, 0.5, y, 12.3, 0.5, [[(t, {"sz": 14, "b": True, "c": c})]], anchor=MID)


# ── 1 ปก ──
s = T.title_slide(p, "ทีม ESM Platform ทั้งกลุ่ม",
                  "ผังทีม · หน้าที่ · Special User · ข้อตกลงกับ IT/OT",
                  "PMO · ร่าง 1 ธันวาคม 2569",
                  "Thai Summit Group",
                  decl_label="คำประกาศคุณภาพของฉัน")
page[0] += 1
notes(s, "ร่างโครงสร้างทีมสำหรับยก ESM ขึ้นเป็น platform เดียวของทั้งกลุ่ม ช่องที่ยังไม่มีข้อมูลเขียนว่ารอระบุ")

# ── 2 โจทย์ ──
s = content("โจทย์: จาก 1 โรงงาน เป็น platform เดียวของทั้งกลุ่ม", "ข้อมูล ณ 1 ธ.ค. 2569")
tiles = [("~40", "บริษัท · 7 กลุ่มธุรกิจ"), ("1", "platform บน private cloud"), ("2030", "กรอบเวลา"), ("4–5 + AI 5", "คนในทีมแกน + Claude seat")]
for i, (big, lab) in enumerate(tiles):
    x = 0.5 + i * 3.1
    T.rect(s, x, 1.6, 2.95, 1.3, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, 1.6, 0.1, 1.3, fill=ORANGE if i == 3 else GREEN)
    T.text(s, x + 0.25, 1.65, 2.6, 0.75, [[(big, {"sz": 28, "b": True, "c": ORANGE if i == 3 else GREEN})]], anchor=MID)
    T.text(s, x + 0.25, 2.4, 2.6, 0.45, [[(lab, {"sz": 12, "c": GREY})]])
T.rect(s, 0.5, 3.2, 6.05, 2.85, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 0.75, 3.3, 5.6, 2.7, [[("คนที่มีให้", {"sz": 16, "b": True, "c": GREEN_D})]] + [
    [("•  " + t, {"sz": 13, "c": GREEN_D})] for t in [
        "ทีมแกน Platform 4–5 คน + Claude 5 seat",
        "IT และ OT ซัพพอร์ต (ไม่ได้ประจำทีม)",
        "Special User บริษัทละ 1 คน (~40 คน) แยกจากทีมแกน",
    ]], sa=8)
T.rect(s, 6.8, 3.2, 6.05, 2.85, fill=WHITE, line=ORANGE, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 7.05, 3.3, 5.6, 2.7, [[("คอขวดจริงไม่ใช่การเขียนโค้ด", {"sz": 16, "b": True, "c": ORANGE})]] + [
    [("•  " + t, {"sz": 13, "c": GREEN_D})] for t in [
        "ขึ้นระบบทีละบริษัท: master data · อบรม · อยู่หน้างาน",
        "ซัพพอร์ตผู้ใช้ที่โตตามจำนวนคน",
        "40 บริษัทใน ~3–4 ปี ≈ 1 บริษัท/เดือน",
    ]], sa=8)
banner(s, "ทีมแกนทำเองไม่ไหว — Special User คือคนที่ทำให้ขึ้นครบ 40 บริษัทได้", GREEN_D, 6.3)
notes(s, "สี่ตัวเลขบนคือโจทย์ ซ้ายคือคนที่มี ขวาคือเหตุผลว่าทำไมโครงสร้างทีมต้องพึ่ง Special User ด้วย AI ทีมเล็กเขียนโค้ดได้เร็วพอ แต่การขึ้นระบบ 40 บริษัทภายในราวสามถึงสี่ปีเท่ากับเดือนละหนึ่งบริษัท ทีมแกนทำคนเดียวไม่ได้")

# ── 3 ผังทีม ──
s = content("ผังทีม", "ทีมแกน 4–5 คน · IT/OT ซัพพอร์ต · Special User บริษัทละ 1 คน")
box(s, 4.9, 1.5, 3.5, 0.62, "Steering Committee", "EVP · SVP", GREEN_D, solid=True)
vl(s, 6.65, 2.12, 2.3)
box(s, 4.9, 2.3, 3.5, 0.72, "PMO / Platform Owner", "คุณ Dulyatrust", ORANGE)
vl(s, 6.65, 3.02, 3.25)
T.rect(s, 2.9, 3.25, 7.5, 1.4, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 3.0, 3.27, 7.3, 0.32, [[("ทีมแกน Platform · 4–5 คน (รวม PMO หรือไม่ = " + TBD + ") · Claude 5 seat", {"sz": 12, "b": True, "c": GREEN_D})]], align=C)
for i, (h, d) in enumerate([("Tech Lead", "รีวิว · สถาปัตยกรรม"), ("Developer ×1–2", "เจ้าของโมดูล"), ("Rollout Lead", "คุมเครือข่าย Special User")]):
    box(s, 3.1 + i * 2.43, 3.65, 2.3, 0.85, h, d, GREEN)
# IT / OT side
box(s, 0.5, 3.4, 2.1, 0.75, "IT (ซัพพอร์ต)", "server · SSO · security", GREY)
box(s, 0.5, 4.3, 2.1, 0.75, "OT (ซัพพอร์ต)", "PLC · SCADA", GREY)
hl(s, 2.6, 2.9, 3.78, GREY); hl(s, 2.6, 2.9, 4.4, GREY)
T.text(s, 10.6, 3.55, 2.25, 0.9, [[("AI ช่วยเขียน", {"sz": 12, "b": True, "c": GREEN_D})], [("คนเป็นเจ้าของ + รีวิวทุกงาน", {"sz": 11, "c": GREY})]], sa=1)
vl(s, 8.95, 4.5, 4.95)
hl(s, 0.75, 12.6, 4.95)
T.text(s, 0.5, 5.0, 12.35, 0.35, [[("Special User ประจำบริษัท · ~40 คน · แยกจากทีมแกน", {"sz": 13, "b": True, "c": ORANGE})]], align=C)
for k in range(10):
    x = 0.55 + k * 1.24
    lab = "บริษัท " + str(k + 1) if k < 9 else "… ~40"
    T.rect(s, x, 5.4, 1.12, 0.62, fill=WHITE, line=ORANGE, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, 5.4, 1.12, 0.62, [[(lab, {"sz": 11, "b": True, "c": ORANGE})], [("SU", {"sz": 11, "c": GREY})]], align=C, anchor=MID, sa=0)
T.text(s, 0.5, 6.15, 12.35, 0.5, [[("ตั้งค่า master data · อบรมคนในบริษัท · ซัพพอร์ตด่านแรก · ส่ง requirement ที่คัดกรองแล้ว · UAT", {"sz": 12, "c": GREY})]], align=C)
notes(s, "บนสุดคือ Steering ต่อด้วย PMO ซึ่งเป็นเจ้าของ platform ด้วย ทีมแกนสี่ถึงห้าคน ยังไม่ได้ตกลงว่านับรวม PMO หรือไม่ มี Tech Lead, Developer หนึ่งถึงสองคน และ Rollout Lead ทุกคนใช้ Claude แต่คนเป็นเจ้าของโค้ดและรีวิวทุกงาน ด้านซ้าย IT กับ OT เป็นผู้ซัพพอร์ต ไม่ได้ประจำทีม ล่างสุดคือ Special User บริษัทละหนึ่งคน ราวสี่สิบคน แยกจากทีมแกน")

# ── 4 JD ทีมแกน ──
s = content("หน้าที่ทีมแกน (JD ย่อ)", "AI เขียน · คนเป็นเจ้าของ — ทุกส่วนต้องมีคนอธิบายได้ แม้วันหนึ่งไม่มี AI")
table(s, 0.5, 1.6, [("บทบาท", 2.4), ("รับผิดชอบ", 4.8), ("ใช้ AI ทำอะไร", 2.9), ("คน", 2.25)], [
    ["PMO / Platform Owner", "จัดลำดับงานข้ามบริษัท · governance · Steering · ตัดสินขอบเขต · ไม่เป็นคนเขียนโค้ดหลัก", "ร่างเอกสาร · วิเคราะห์พอร์ต", "คุณ Dulyatrust"],
    ["Tech Lead", "สถาปัตยกรรม · multi-tenant · ความปลอดภัย · รีวิวทุก PR ก่อนขึ้นจริง · รักษาด่านทดสอบ", "เขียนโค้ด · เทส · ตรวจโค้ด", TBD],
    ["Developer ×1–2", "เป็นเจ้าของโมดูล (ผลิต · คุณภาพ · ซ่อม · คน) · ทำงานตาม requirement ที่คัดกรองแล้ว", "เขียนโค้ด · เทส · เอกสารโมดูล", TBD],
    ["Rollout Lead", "แผนขึ้นระบบรายบริษัท · ฝึก + รับรอง Special User · แม่แบบ master data · คิวซัพพอร์ตด่านสอง", "คู่มือ · สื่ออบรม · ตรวจข้อมูลที่บริษัทกรอก", TBD],
], rh=0.95, sz=12, colors={(i, 3): ORANGE for i in range(1, 4)})
banner(s, "แจก Claude 5 seat ให้ใคร = " + TBD, ORANGE, 6.4)
notes(s, "PMO ต้องเลิกเป็นคนเขียนโค้ดหลัก เพราะงานจัดลำดับและ governance ข้ามสี่สิบบริษัทกินเวลาเต็ม Tech Lead คือด่านสุดท้ายก่อนขึ้นจริง เพราะผิดครั้งเดียวกระทบทั้งกลุ่ม Rollout Lead ไม่ได้ลงทุกบริษัทเอง แต่ฝึก Special User การแจก Claude ห้า seat ยังไม่ได้ตกลง")

# ── 5 Special User ──
s = content("Special User — บริษัทละ 1 คน (~40 คน)", "คนรู้หน้างานของบริษัท · ตัวชี้ขาดว่าขึ้นครบ 40 บริษัทได้หรือไม่")
cards = [("หน้าที่", ["ตั้งค่า master data ของบริษัท", "อบรมคนในบริษัท", "ซัพพอร์ตด่านแรก", "คัดกรอง requirement ส่งทีมแกน", "UAT ก่อนขึ้นจริง"]),
         ("คุณสมบัติ", ["รู้หน้างานจริง", "คนในบริษัทยอมรับ", "ไม่กลัวระบบ", "ไม่จำเป็นต้องเป็นคน IT"]),
         ("ฝึก + รับรอง", ["หลักสูตรมาตรฐานจาก Rollout Lead", "ผ่านแล้วได้สิทธิ์ตั้งค่าบริษัทตัวเอง", "ฝึกเป็นรุ่นตามรอบขึ้นระบบ"]),
         ("เงื่อนไขจากบริษัท", ["% เวลาที่หัวหน้าเซ็นปล่อย: " + TBD, "ผูกกับ KPI / การประเมิน", "ไม่ใช่ \"ช่วยตอนว่าง\""])]
for i, (h, ls) in enumerate(cards):
    x = 0.5 + i * 3.1
    T.rect(s, x, 1.6, 2.95, 3.6, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, 1.6, 2.95, 0.5, fill=ORANGE if i == 3 else GREEN_D)
    T.text(s, x, 1.6, 2.95, 0.5, [[(h, {"sz": 14, "b": True, "c": WHITE})]], align=C, anchor=MID)
    T.text(s, x + 0.2, 2.2, 2.6, 2.9, [[("•  " + l, {"sz": 12, "c": ORANGE if TBD in l else GREY})] for l in ls], sa=6)
T.rect(s, 0.5, 5.4, 12.35, 0.85, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 0.75, 5.4, 11.9, 0.85, [[("ได้เพิ่ม: ", {"sz": 13, "b": True, "c": GREEN_D}),
                                   ("Special User บอกได้ว่าบริษัทไหน \"ต่างจริง\" หรือ \"ต่างเพราะเคยชิน\" — ใช้แบ่งว่าอะไรเป็นมาตรฐานกลาง อะไรปรับต่อบริษัท", {"sz": 13, "c": GREY})]], anchor=MID)
notes(s, "สี่การ์ดคือหน้าที่ คุณสมบัติ การฝึก และเงื่อนไขที่บริษัทต้องให้ การ์ดส้มสำคัญที่สุด ถ้าหัวหน้าไม่เซ็นปล่อยเวลาให้ และไม่ผูกกับการประเมิน งานนี้จะเป็นงานฟรีที่ไม่มีใครเห็น การขึ้นระบบจะล้ม สัดส่วนเวลาที่ต้องได้ยังไม่ได้ตกลง")

# ── 6 ข้อตกลง IT/OT ──
s = content("แบ่งงานกับ IT / OT", "\"ซัพพอร์ตบ้าง\" ไม่พอสำหรับระบบที่ทั้งกลุ่มพึ่ง — ต้องมีข้อตกลงที่ระบุชื่อคนและเวลาตอบกลับ")
rows = [["เครื่อง private cloud · network · firewall", "ทำ", "—", "แจ้งความต้องการ"],
        ["SSO · เปิด/ปิดบัญชีพนักงาน", "ทำ", "—", "ผูก SSO เข้าระบบ"],
        ["backup + ซ้อมกู้คืน", "ทำ", "—", "ตรวจว่ากู้แล้วข้อมูลครบ"],
        ["deploy แอป · migration ฐานข้อมูล", "ให้สิทธิ์", "—", "ทำ"],
        ["เฝ้าระบบ: เครื่อง/เครือข่าย  |  แอป/ข้อมูล", "เครื่อง/เครือข่าย", "—", "แอป/ข้อมูล"],
        ["ต่อสัญญาณ PLC/SCADA · กล่องหน้าเครื่อง", "—", "ทำ", "กำหนดรูปแบบข้อมูล"],
        ["สูตรคำนวณ (OEE ฯลฯ) จาก raw data", "—", "ส่งข้อมูลดิบ", "เจ้าของสูตร"],
        ["ระบบล่มนอกเวลาทำงาน (ตี 2)", TBD, "—", TBD]]
colors = {}
for i, r in enumerate(rows):
    for j, v in enumerate(r):
        if j and v in ("ทำ", "เจ้าของสูตร", "เครื่อง/เครือข่าย", "แอป/ข้อมูล"):
            colors[(i, j)] = GREEN
        if v == TBD:
            colors[(i, j)] = ORANGE
table(s, 0.5, 1.6, [("เรื่อง", 5.2), ("IT", 2.2), ("OT", 2.0), ("ทีม Platform", 2.95)], rows, rh=0.5, sz=12, colors=colors)
banner(s, "ต้องได้: ชื่อผู้ติดต่อ IT/OT · ชั่วโมงต่อเดือน · เวลาตอบกลับ = " + TBD, ORANGE, 6.3)
notes(s, "แบ่งงานตามแถว แถวสุดท้ายสำคัญที่สุด ระบบล่มตอนตีสองใครรับสาย ยังไม่ได้ตกลง ส่วนสูตรคำนวณ ทีม Platform เป็นเจ้าของ OT ส่งข้อมูลดิบ ตามหลักที่ออกแบบไว้แล้วใน SCADA design")

# ── 7 ต้องตกลง ──
s = content("ที่ยังต้องตกลง", "")
qs = [("ทีมแกน 4–5 คน นับรวม PMO หรือไม่", "กำหนดว่าได้ Developer 1 หรือ 2 คน"),
      ("% เวลาของ Special User", "หัวหน้าแต่ละบริษัทเซ็นปล่อยเท่าไหร่ · ช่วงขึ้นระบบ vs ช่วงปกติ"),
      ("IT / OT", "ชื่อผู้ติดต่อ · ชั่วโมงต่อเดือน · เวลาตอบกลับ · ใครรับเหตุนอกเวลา"),
      ("Claude 5 seat", "แจกให้ใคร"),
      ("ชื่อคนในทีมแกน", "Tech Lead · Developer · Rollout Lead")]
for i, (h, d) in enumerate(qs):
    y = 1.35 + i * 0.98
    T.rect(s, 0.8, y + 0.05, 0.7, 0.7, fill=ORANGE, shape=MSO_SHAPE.OVAL)
    T.text(s, 0.8, y + 0.05, 0.7, 0.7, [[(str(i + 1), {"sz": 22, "b": True, "c": WHITE})]], align=C, anchor=MID)
    T.text(s, 1.75, y, 11.0, 0.85, [[(h, {"sz": 18, "b": True, "c": GREEN_D})], [(d, {"sz": 13, "c": GREY})]], anchor=MID, sa=1)
notes(s, "ห้าเรื่องที่ต้องได้คำตอบก่อนทีมเริ่มงานได้จริง")

p.save(OUT)
print("saved", OUT, len(p.slides), "slides")
