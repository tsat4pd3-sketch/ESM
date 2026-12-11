# -*- coding: utf-8 -*-
"""แผนงานปี 2027 — TSIA (ทีม Digitalization) + วิธีขึ้นระบบโรงงานใหม่ (เริ่มนับ 1) แบ่งเป็น phase
(ธีม TSG R01 · ไทย · 2026-12-04)
Run:  python3 build_plan_2027.py  →  ../TSAT_ESM_Plan_2027_Rollout_2026-12-04.pptx
      แล้ว  python3 pptx_check.py ../TSAT_ESM_Plan_2027_Rollout_2026-12-04.pptx  ต้องขึ้น OK

ข้อมูลตั้งต้นจาก user (04/12): Dev 5 คนจาก IT กลาง รับผิดชอบงานพัฒนา · Special User ~30 คน จากทุกโรงงาน
7 กลุ่มธุรกิจ รับผิดชอบ requirement + หน้างาน · ขึ้นระบบโรงงานอื่นที่ต้องเริ่มนับ 1
อ้างอิงที่ทำไว้: แผน 2027–2030 (build_platform_plan_kpi.py) · เทมเพลตข้อมูล (build_rollout_templates.py) ·
บัญชีตาราง company_id (docs/modules/multi-company-table-inventory.md)
ระยะเวลาราย phase = ประมาณการตั้งต้น ต้องยืนยันหลังนำร่อง · ชื่อคน/โรงงานที่ยังไม่รู้ = [รอระบุ]
"""
import os
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
import tsg_theme as T
from tsg_theme import GREEN, GREEN_D, GREEN_TINT, BORDER, ORANGE, GREY, WHITE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_TSIA_Plan_2027_2026-12-07.pptx")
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
            c = (colors or {}).get((i, j), GREEN_D if j == 0 else GREY)
            T.text(s, xx + 0.07, yy, w - 0.14, rh, [[(v, {"sz": sz, "b": (j == 0 and bold0) or c == ORANGE, "c": c})]], anchor=MID)
            xx += w
    T.rect(s, x, y + rh * (len(rows) + 1), tw, 0.02, fill=GREEN)


def card(s, x, y, w, h, head, lines, hc=GREEN_D, bar=GREEN, sz=12, hsz=15):
    T.rect(s, x, y, w, h, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, y, 0.1, h, fill=bar)
    T.text(s, x + 0.25, y + 0.1, w - 0.4, h - 0.2,
           [[(head, {"sz": hsz, "b": True, "c": hc})]] + [[("•  " + l, {"sz": sz, "c": ORANGE if TBD in l else GREY})] for l in lines], sa=4)


def banner(s, t, c=ORANGE, y=6.35):
    T.text(s, 0.5, y, 12.3, 0.5, [[(t, {"sz": 14, "b": True, "c": c})]], anchor=MID)


# ── 1 ปก ──
s = T.title_slide(p, "TSIA: 2027 Plan — Digitalization Team",
                  "Thai Summit Intelligent Applications · team · monthly plan · new plant rollout",
                  "Digitalization · Draft · 7 Dec 2026",
                  "Thai Summit Group",
                  decl_label="My Quality Declaration")
page[0] += 1
notes(s, "แผนงานปี 2027 ของทีม Digitalization ภายใต้โครงการ TSIA ตามผังองค์กรใหม่ ตอบสามคำถาม: ทีมมีใครทำอะไร ปีหน้าทำอะไรรายเดือน และโรงงานใหม่ที่ต้องเริ่มจากศูนย์ขึ้นระบบอย่างไร")

# ── 2 สรุป 1 หน้า ──
s = content("2027 at a Glance — One-page Summary", "Year-end target: multi-company-ready platform + 3 pilot plants (different SPGs) live")
blocks = [("1", "Team + agreements", "Dev 5 คน · SPG Support Team · ข้อตกลงกับทีม OT · กติกาจัดลำดับ Holding ↔ SPG", "Q1"),
          ("2", "Platform foundation", "แยกข้อมูลต่อบริษัท · ปิด anon ฐาน DR · SSO · private cloud · staging", "Q1–Q2"),
          ("3", "Rollout kit", "เทมเพลตข้อมูล + ตัวนำเข้า · หลักสูตร SPG Support · playbook", "Q2–Q3"),
          ("4", "Pilot 3 plants", "TSAT4 · TSPT4 · TSGP1 · ขึ้นระบบตาม playbook 6 phase · วัดผลก่อน-หลัง", "Q3–Q4")]
for i, (n, h, d, q) in enumerate(blocks):
    y = 1.6 + i * 1.12
    T.rect(s, 0.5, y, 0.8, 0.8, fill=ORANGE if i == 3 else GREEN, shape=MSO_SHAPE.OVAL)
    T.text(s, 0.5, y, 0.8, 0.8, [[(n, {"sz": 24, "b": True, "c": WHITE})]], align=C, anchor=MID)
    T.text(s, 1.5, y - 0.02, 6.3, 0.85, [[(h + "  ", {"sz": 18, "b": True, "c": GREEN_D}), (q, {"sz": 13, "b": True, "c": ORANGE})],
                                         [(d, {"sz": 12, "c": GREY})]], anchor=MID, sa=2)
T.rect(s, 8.1, 1.55, 4.75, 4.55, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 8.35, 1.65, 4.3, 4.4, [[("How we measure success", {"sz": 16, "b": True, "c": GREEN_D})]] + [
    [("•  " + t, {"sz": 13, "c": GREEN_D})] for t in [
        "ผ่านด่าน G1: ซ้อมกู้คืนสำเร็จ + พิสูจน์ว่าบริษัทหนึ่งไม่เห็นข้อมูลอีกบริษัท",
        "นำร่อง 3 โรงงาน ใช้งานจริงครบกะ ผ่าน UAT (ด่าน G2)",
        "SPG Support Team ผ่านการรับรอง ครบโรงงานในรอบ 2028",
        "ข้อมูลตั้งต้นของรอบ 2028 เริ่มเก็บแล้ว",
        "TSAT4 ใช้งานต่อเนื่อง ไม่สะดุด"]], sa=8)
notes(s, "สี่งานหลักของปีหน้า งานแรกเพิ่มเรื่องข้อตกลงกับทีม OT และกติกาจัดลำดับงานระหว่าง Holding กับ SPG เพราะในผัง TSIA ผู้ให้โจทย์สองรายใช้ทีมเดียวกัน ขวาคือเกณฑ์วัดว่าปีนี้สำเร็จ")

# ── 2b ขอบเขต Digitalization ──
s = content("Digitalization Scope per TSIA — What We Do in 2027", "6 scope areas · ESM already covers some · the rest need a build-or-buy decision (proposal)")
table(s, 0.5, 1.5, [("Scope in chart", 3.1), ("Already in ESM", 3.55), ("2027 (proposed)", 5.7)], [
    ["Enterprise shopfloor management", "ผลิต · คน · ซ่อม · คุณภาพ · Logistic", "งานหลัก: ฐานราก + นำร่อง 3 โรงงาน"],
    ["New model", "NPI/APQP/PPAP · BOM · RFQ · PFMEA", "อยู่ในชุดโมดูล · เปิดหลังโมดูลหลักใน P4"],
    ["Executive Management Dashboard", "OBEYA / KPI (โรงงานเดียว)", "รวมระดับกลุ่มได้หลังแยกบริษัทเสร็จ (หลัง G1)"],
    ["Industrial 4.0", "ตารางรับข้อมูลเครื่องมีแล้ว", "ข้อตกลง OT + นำร่องรับข้อมูลเครื่อง " + TBD],
    ["E-workflow", "workflow ใบงานหน้างาน · /doc-forms", "ตัดสิน Build vs Buy (งาน back office)"],
    ["HCM system", "เช็คชื่อ · กะ · ทักษะ (ฝั่งหน้างาน)", "ตัดสิน Build vs Buy · ทะเบียนพนักงานต้องมีที่เดียว"],
], rh=0.62, sz=12, colors={(3, 2): ORANGE})
banner(s, "Dev 5 คนทำพร้อมกันทุกเรื่องไม่ได้ — ปี 2027 ทุ่มที่ Shopfloor · ที่เหลือเป็นงานตัดสินใจ + เตรียมความพร้อม", GREEN_D, 6.0)
notes(s, "ผัง TSIA ให้ทีม Digitalization รับหกเรื่อง สามเรื่องแรก ESM มีอยู่แล้ว ปีหน้าทุ่มที่ shopfloor ซึ่งเป็นฐานของเรื่องอื่น Industry 4.0 ทำร่วมกับทีม OT ตามสไลด์แบ่งหน้าที่ E-workflow กับ HCM ไม่ใช่งานหน้างาน เสนอให้ปีหน้าเป็นปีตัดสินว่าทำเองหรือซื้อ ไม่ให้ดึง Dev ห้าคนไปทุกทิศ")

# ── 3 ทีม ──
s = content("Team per TSIA Chart", "2 sponsors · one team serves both · names per chart as of Dec 2026")
def obox(x, y, w, h, head, sub, c, solid=False):
    T.rect(s, x, y, w, h, fill=c if solid else WHITE, line=c, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, y, w, h, [[(head, {"sz": 13, "b": True, "c": WHITE if solid else c})], [(sub, {"sz": 11, "c": WHITE if solid else GREY})]], align=C, anchor=MID, sa=0)
def vl(x, y1, y2): T.rect(s, x - 0.015, y1, 0.03, y2 - y1, fill=GREEN)
def hl(x1, x2, y): T.rect(s, x1, y - 0.015, x2 - x1, 0.03, fill=GREEN)
obox(4.9, 1.45, 3.5, 0.55, "Steering Committee", "EVP · SVP", GREEN_D, True)
vl(6.65, 2.0, 2.15); hl(3.2, 10.1, 2.15); vl(3.2, 2.15, 2.25); vl(10.1, 2.15, 2.25)
obox(1.6, 2.25, 3.2, 0.6, "Holding Project", "คุณ Saranya", GREEN)
obox(8.5, 2.25, 3.2, 0.6, "SPG Project", "Head of SPG", GREEN)
vl(3.2, 2.85, 3.0); vl(10.1, 2.85, 3.0); hl(3.2, 10.1, 3.0); vl(6.65, 3.0, 3.1)
obox(4.65, 3.1, 4.0, 0.6, "Digitalization & OT", "คุณ Theerayut (M2)", GREEN_D, True)
vl(6.65, 3.7, 3.85); hl(2.55, 8.55, 3.85); vl(2.55, 3.85, 3.95); vl(8.55, 3.85, 3.95)
obox(0.5, 3.95, 4.1, 0.6, "Digitalization", "คุณ Dulyatrust", ORANGE, True)
obox(6.55, 3.95, 4.0, 0.6, "Operational Technology", "คุณ Nikorn · Machine Connectivity", GREEN_D, True)
T.rect(s, 10.75, 3.95, 2.1, 2.35, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 10.85, 4.0, 1.95, 2.3, [[("Shared Support", {"sz": 12, "b": True, "c": GREEN_D})],
                                  [("Infra: คุณ Narongsak", {"sz": 11, "c": GREY})],
                                  [("Security: ผจก. ว่าง", {"sz": 11, "b": True, "c": ORANGE})],
                                  [("ERP (SAP/Syteline): คุณ Jenjira (รักษาการ)", {"sz": 11, "c": GREY})]], sa=4)
T.rect(s, 0.5, 4.65, 2.0, 1.65, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 0.6, 4.68, 1.85, 1.6, [[("Development (5)", {"sz": 12, "b": True, "c": GREEN_D})]] +
       [[(n, {"sz": 11, "c": GREY})] for n in ["Rujirott (S2)", "Ampon (S2)", "Piyathida (S3)", "Nattapat (S3)", "Phrompat (S3 · AI)"]], sa=0)
T.rect(s, 2.6, 4.65, 2.0, 1.65, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 2.7, 4.68, 1.85, 1.6, [[("SPG Support Team", {"sz": 12, "b": True, "c": GREEN_D})], [("6–10 คน / SPG", {"sz": 11, "b": True, "c": ORANGE})]] +
       [[(n, {"sz": 11, "c": GREY})] for n in ["TSAT · TSPT · TSGP", "TCT · TSHG", "รวม 30–50 คน"]], sa=0)
T.rect(s, 6.55, 4.65, 4.0, 1.65, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
T.text(s, 6.65, 4.68, 3.85, 1.6, [[("OT Engineer", {"sz": 12, "b": True, "c": GREEN_D})]] +
       [[(n, {"sz": 11, "c": GREY})] for n in ["Charanchai (S3) · Ananyarak (S3)", "+ 2 ตำแหน่ง " + TBD,
                                                "ต่อเครื่องจักร ส่งค่าขึ้น server", "(แบ่งหน้าที่ตามสไลด์ OT ↔ Digitalization)"]], sa=0)
notes(s, "ผัง TSIA Steering อยู่บนสุด ผู้ให้โจทย์สองรายคือ Holding Project ของคุณ Saranya และ SPG Project ทั้งสองส่งงานลงมาที่ Digitalization and OT ของคุณ Theerayut ซึ่งแบ่งเป็นทีม Digitalization มี Dev ห้าคนกับ SPG Support Team และทีม OT ของคุณ Nikorn ขวาคือหน่วยสนับสนุน Infrastructure และ Security ซึ่งผู้จัดการยังว่าง และเพิ่มทีม ERP เพราะต้องจับคู่ข้อมูลกับ SAP และ Syteline")

# ── 4 บทบาท ──
s = content("Roles: 5 Devs + SPG Support (Proposal)", "Match names to roles by actual skills — not yet decided")
table(s, 0.5, 1.55, [("Dev role (proposed)", 2.6), ("2027 focus", 3.55)], [
    ["1 · Tech Lead", "รีวิวทุก PR · สถาปัตยกรรม · ด่าน build"],
    ["2 · Platform & Security", "company_id · ปิด anon DR · SSO (ร่วม Security)"],
    ["3 · Data & Import", "ตัวนำเข้าเทมเพลต 30 ชีท · จับคู่ข้อมูล ERP"],
    ["4 · Module: ผลิต · คน", "ปรับโมดูลแรกที่ทุกโรงงานใช้"],
    ["5 · Module: ซ่อม · คุณภาพ · Logistic", "โมดูลรอบถัดไป + รับข้อมูลจากทีม OT"],
], rh=0.6, sz=12)
table(s, 6.85, 1.55, [("SPG Support Team", 2.4), ("2027 focus", 3.6)], [
    ["หัวหน้าต่อ SPG", "คัดกรอง requirement ของ SPG · ประสานทีม"],
    ["คนของโรงงานนำร่อง", "เตรียมข้อมูล · UAT · อบรม · ซัพพอร์ตด่านแรก"],
    ["คนของรอบ 2028", "ผ่านหลักสูตร · เริ่มเก็บข้อมูลตั้งต้น"],
    ["ทุกคน", "ส่งเรื่องผ่านช่องทางเดียว ไม่สั่ง Dev ตรง"],
], rh=0.75, sz=12)
T.text(s, 0.5, 5.55, 12.35, 0.9, [[("ชื่อ Dev ตามผัง: ", {"sz": 13, "b": True, "c": GREEN_D}),
                                  ("Rujirott · Ampon · Piyathida · Nattapat · Phrompat — ใครรับบทบาทไหน = " + TBD, {"sz": 13, "c": ORANGE})],
                                 [("Dev ทำ TSIA เต็มเวลาหรือยังมีงาน IT เดิม = " + TBD + "  ·  Claude 5 seat แจกใคร = " + TBD, {"sz": 13, "c": ORANGE})]], sa=4)
notes(s, "ข้อเสนอแบ่งงาน Dev ห้าคน ยังไม่ได้จับคู่ชื่อกับบทบาท เพราะต้องดูทักษะจริงก่อน คนที่สามรับงานนำเข้าข้อมูลและจับคู่กับ ERP ซึ่งสำคัญมาก ขวาคือบทบาทของ SPG Support Team กติกาสำคัญคือทุกเรื่องส่งผ่านช่องทางเดียว")

# ── 5 แผนรายเดือน 2027 ──
s = content("2027 Monthly Plan", "◆ = gate · SU = SPG Support Team · Joint = Digitalization + other teams")
LX, LW = 0.5, 3.6
MW = (12.85 - LX - LW) / 12
X0 = LX + LW
Y0 = 1.5
for q in range(4):
    x = X0 + q * 3 * MW
    T.rect(s, x, Y0, 3 * MW - 0.02, 0.32, fill=GREEN_D)
    T.text(s, x, Y0, 3 * MW, 0.32, [[(f"Q{q + 1}", {"sz": 12, "b": True, "c": WHITE})]], align=C, anchor=MID)
for m, lab in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]):
    T.text(s, X0 + m * MW, Y0 + 0.32, MW, 0.26, [[(lab, {"sz": 11, "c": GREY})]], align=C, anchor=MID)
rows = [("Dev", "ตั้งทีม + onboarding Dev 5 คน", [(0, 2, ORANGE)]),
        ("Joint", "ข้อตกลง OT (tag list · จุดส่งมอบ) + กติกา Holding ↔ SPG", [(0, 3, BORDER)]),
        ("Dev", "ฐานราก: แยกบริษัท · ปิด anon · SSO · private cloud · staging", [(1, 6, GREEN_D)]),
        ("Dev", "ตัวนำเข้าเทมเพลตข้อมูล", [(3, 8, GREEN_D)]),
        ("Dev", "backlog จากนำร่อง + ปรับโมดูล", [(6, 12, GREEN)]),
        ("SU", "คัดเลือก SU + หลักสูตรรุ่น 1", [(0, 4, ORANGE)]),
        ("SU", "นำร่อง: เตรียม + เก็บข้อมูล (P0–P1)", [(3, 6, GREEN)]),
        ("SU", "นำร่อง: ตั้งค่า → go-live → ขยาย (P2–P5)", [(6, 12, ORANGE)]),
        ("SU", "รอบ 2028: หลักสูตรรุ่น 2 + เก็บข้อมูล", [(9, 12, GREEN)]),
        ("Joint", "E-workflow · HCM: ตัดสิน Build vs Buy", [(1, 6, BORDER)])]
RH = 0.4
ry0 = Y0 + 0.66
for i, (who, lab, bars) in enumerate(rows):
    y = ry0 + i * RH
    if i % 2 == 0:
        T.rect(s, LX, y, 12.35, RH, fill=GREEN_TINT)
    T.text(s, LX + 0.05, y, 0.5, RH, [[(who, {"sz": 11, "b": True, "c": ORANGE if who == "SU" else (GREY if who == "Joint" else GREEN)})]], anchor=MID)
    T.text(s, LX + 0.55, y, LW - 0.6, RH, [[(lab, {"sz": 11, "b": True, "c": GREEN_D})]], anchor=MID)
    for a, b, c in bars:
        T.rect(s, X0 + a * MW + 0.03, y + 0.11, (b - a) * MW - 0.06, RH - 0.22, fill=c, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
for q in range(1, 4):
    T.rect(s, X0 + q * 3 * MW - 0.01, Y0 + 0.32, 0.02, 0.34 + len(rows) * RH, fill=BORDER)
# G1 ปลายแถวฐานราก (ป้ายขวา — ช่องว่าง) · G2 แถวตั้งทีม (ป้ายซ้าย — ขอบสไลด์อยู่ขวา)
for m, lab, row, right in [(6, "G1", 2, True), (12, "G2", 0, False)]:
    x = X0 + m * MW
    yy = ry0 + row * RH
    T.rect(s, x - 0.12, yy + 0.08, 0.24, 0.24, fill=ORANGE, shape=MSO_SHAPE.DIAMOND)
    if right:
        T.text(s, x + 0.16, yy + 0.02, 0.5, 0.36, [[(lab, {"sz": 11, "b": True, "c": ORANGE})]], anchor=MID)
    else:
        T.text(s, x - 0.66, yy + 0.02, 0.5, 0.36, [[(lab, {"sz": 11, "b": True, "c": ORANGE})]], align=PP_ALIGN.RIGHT, anchor=MID)
gy = ry0 + len(rows) * RH + 0.08
T.text(s, LX, gy, 12.35, 0.62, [[("G1 (สิ้น มิ.ย.) = ซ้อมกู้คืนสำเร็จ + ทดสอบแยกข้อมูลบริษัทผ่าน → จึงนำข้อมูลนำร่องเข้าระบบจริง", {"sz": 11, "c": GREY})],
                                [("G2 (สิ้น ธ.ค.) = นำร่องผ่าน UAT + ใช้จริงต่อเนื่อง → จึงเริ่มรอบ 2028", {"sz": 11, "c": GREY})]], sa=1)
notes(s, "แผนรายเดือนแยกสามสาย เพิ่มแถวสีเทาที่ทำร่วมกับทีมอื่น คือข้อตกลงกับทีม OT กติกาจัดลำดับงาน Holding กับ SPG และการตัดสิน Build vs Buy ของ E-workflow กับ HCM สาย Dev สีเขียวเข้มทำฐานรากครึ่งปีแรกจนผ่าน G1 สาย SPG Support เริ่มคู่ขนานได้เลย เพราะเทมเพลตข้อมูลพร้อมแล้ว โรงงานนำร่องเก็บข้อมูลไปพร้อมกับที่ Dev ทำฐานราก พอผ่าน G1 ค่อยนำข้อมูลเข้าระบบจริงและ go-live ไตรมาสสุดท้ายเริ่มฝึก SU รุ่นสองและเก็บข้อมูลของรอบ 2028 เพื่อให้ปีถัดไปเริ่มได้ทันที")

# ── 5b Roadmap 2027–2029 (08/12 · user: นับเป็นบริษัท · ~40 บริษัท ต้องจบภายใน 2029 ไม่ถึง 2030) ──
# ตัวเลขคิดจาก playbook ~6 เดือน/บริษัท: 37 บริษัทหลังนำร่อง เริ่ม P0 ต.ค. 2027 → มิ.ย. 2029 (21 เดือน)
# = เริ่มเฉลี่ย ~1.8 บริษัท/เดือน · จบปี 2028 ≈ เริ่ม ต.ค.27–มิ.ย.28 (9 เดือน) ≈ 16 · จบปี 2029 ≈ 21 · ระหว่างทำพร้อมกัน ≈ 1.8×6 ≈ 10
s = content("Rollout Roadmap 2027–2029: All ~40 Companies by End of 2029",
            "Counted by company · derived from the 6-phase playbook (~6 months per company) · to be confirmed after the pilot")
LX, LW = 0.5, 3.4
QW = (12.85 - LX - LW) / 12
X0 = LX + LW
Y0 = 1.5
for yi, yr in enumerate(["2027", "2028", "2029"]):
    x = X0 + yi * 4 * QW
    T.rect(s, x, Y0, 4 * QW - 0.03, 0.32, fill=GREEN_D)
    T.text(s, x, Y0, 4 * QW, 0.32, [[(yr, {"sz": 12, "b": True, "c": WHITE})]], align=C, anchor=MID)
    for q in range(4):
        T.text(s, x + q * QW, Y0 + 0.32, QW, 0.26, [[(f"Q{q + 1}", {"sz": 11, "c": GREY})]], align=C, anchor=MID)
# (ผู้ทำ, งาน, [(เริ่มไตรมาส, จบไตรมาส, สี)])  — ไตรมาส 0 = 2027 Q1
rows = [("Dev", "ฐานราก + แยกข้อมูลรายบริษัท", [(0, 2, GREEN_D)]),
        ("SU", "นำร่อง: TSAT4 · TSPT4 · TSGP1", [(2, 4, ORANGE)]),
        ("SU", "รอบ 2028: ~16 บริษัท", [(3, 8, GREEN)]),
        ("SU", "รอบ 2029: ~21 บริษัท", [(6, 12, GREEN)]),
        ("SU", "หลักสูตร SU รุ่น 1 · 2 · 3", [(0, 1, ORANGE), (3, 4, ORANGE), (5, 6, ORANGE)]),
        ("Dev", "backlog · ปรับโมดูล · ซัพพอร์ตด่านสอง", [(2, 12, BORDER)])]
RH = 0.42
ry0 = Y0 + 0.66
for i, (who, lab, bars) in enumerate(rows):
    y = ry0 + i * RH
    if i % 2 == 0:
        T.rect(s, LX, y, 12.35, RH, fill=GREEN_TINT)
    T.text(s, LX + 0.05, y, 0.5, RH, [[(who, {"sz": 11, "b": True, "c": ORANGE if who == "SU" else GREEN})]], anchor=MID)
    T.text(s, LX + 0.55, y, LW - 0.6, RH, [[(lab, {"sz": 11, "b": True, "c": GREEN_D})]], anchor=MID)
    for a, b, c in bars:
        T.rect(s, X0 + a * QW + 0.03, y + 0.11, (b - a) * QW - 0.06, RH - 0.22, fill=c, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
for yi in range(1, 3):
    T.rect(s, X0 + yi * 4 * QW - 0.01, Y0 + 0.32, 0.02, 0.34 + len(rows) * RH, fill=BORDER)
# ด่าน: G1 กลางปี 27 (แถวฐานราก) · G2 สิ้นปี 27 (แถวนำร่อง) · G3 สิ้นปี 28 · G4 สิ้นปี 29
# ป้ายวางขวาของ ◆ (ช่องว่าง) · G4 ชิดขอบสไลด์ = ป้ายขาวในแท่ง
for qx, lab, row in [(2, "G1", 0), (4, "G2", 1), (8, "G3", 2), (12, "G4", 3)]:
    x = X0 + qx * QW
    yy = ry0 + row * RH
    T.rect(s, x - 0.12, yy + 0.09, 0.24, 0.24, fill=ORANGE, shape=MSO_SHAPE.DIAMOND)
    if qx < 12:
        T.text(s, x + 0.14, yy + 0.03, 0.5, 0.36, [[(lab, {"sz": 11, "b": True, "c": ORANGE})]], anchor=MID)
    else:
        T.text(s, x - 0.7, yy + 0.03, 0.5, 0.36, [[(lab, {"sz": 11, "b": True, "c": WHITE})]], align=PP_ALIGN.RIGHT, anchor=MID)
# จำนวนบริษัทที่ใช้งานจริง (สะสม) ต่อปี
cy = ry0 + len(rows) * RH + 0.12
for yi, (yr, add, cum) in enumerate([("2027", "3", "3"), ("2028", "+~16", "~19"), ("2029", "+~21", "~40")]):
    x = X0 + yi * 4 * QW + 0.05
    T.rect(s, x, cy, 4 * QW - 0.13, 0.78, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x, cy + 0.02, 4 * QW - 0.13, 0.45, [[(add, {"sz": 22, "b": True, "c": ORANGE}), ("  companies live", {"sz": 12, "b": True, "c": GREEN_D})]], align=C, anchor=MID)
    T.text(s, x, cy + 0.45, 4 * QW - 0.13, 0.3, [[(f"สะสม {cum} บริษัท ณ สิ้นปี {yr}", {"sz": 11, "c": GREY})]], align=C, anchor=MID)
T.text(s, LX, cy, LW - 0.1, 0.78, [[("Live companies", {"sz": 13, "b": True, "c": GREEN_D})], [("(cumulative)", {"sz": 11, "c": GREY})]], anchor=MID, sa=0)
ky = cy + 0.9
T.text(s, LX, ky, 12.35, 1.0, [[("What it takes to finish in 2029:  ", {"sz": 12, "b": True, "c": GREEN_D}),
                                ("เริ่ม P0 เฉลี่ย ~2 บริษัท/เดือน ตั้งแต่ ต.ค. 2027 · บริษัทสุดท้ายเริ่ม P0 ไม่เกิน มิ.ย. 2029 · ระหว่างขึ้นระบบพร้อมกัน ~10 แห่ง (go-live/ขยาย ~4–5)", {"sz": 11, "c": GREY})],
                               [("SU ครบทุก SPG ภายในปี 2027 · ถ้านำร่องพบว่าเกิน 6 เดือน/บริษัท = เพิ่ม SU ไม่ใช่เลื่อนปี · ด่าน G3 สิ้นปี 2028: ถ้าใช้จริงไม่ถึง ~19 บริษัท ต้องปรับแผนรอบ 2029", {"sz": 11, "c": GREY})]], sa=3)
notes(s, "ภาพรวมสามปี นับเป็นบริษัท ประมาณสี่สิบบริษัท ปีแรกนำร่องสามบริษัท จากนั้นอีกสามสิบเจ็ดบริษัทต้องเริ่มขั้นเตรียมตั้งแต่ตุลาคม 2027 ไปจนบริษัทสุดท้ายเริ่มไม่เกินมิถุนายน 2029 เพราะแต่ละบริษัทใช้ราวหกเดือน เท่ากับต้องเริ่มเดือนละประมาณสองบริษัท และจะมีราวสิบบริษัทที่อยู่ระหว่างทางพร้อมกัน ภาระหลักจึงอยู่ที่ SPG Support Team ซึ่งต้องครบทุก SPG ภายในปี 2027 ตัวเลขทั้งหมดคำนวณจากระยะเวลาประมาณการใน playbook ต้องยืนยันหลังนำร่อง และมีด่านปลายปี 2028 ไว้ตรวจว่ายังอยู่ในเส้นทางหรือไม่")

# ── 6 playbook phase ──
PH = [("P0", "Prepare", "~2 weeks", ["ประเมินความพร้อม (คน · เน็ต · อุปกรณ์)", "แต่งตั้ง SU + % เวลา", "kick-off กับผู้บริหารโรงงาน"]),
      ("P1", "Collect baseline data", "~4 weeks", ["กรอกเทมเพลต 30 ชีท A → E", "MAT + BOM ทุกพาร์ทที่ไลน์นำร่องผลิต", "รูปพนักงาน · ผังไลน์", "วัด baseline ก่อนใช้ระบบ"]),
      ("P2", "Configure + test", "~3 weeks", ["Dev นำเข้าข้อมูล", "UAT บน staging", "อบรมหัวหน้า + ผู้ใช้"]),
      ("P3", "Pilot go-live", "~4 weeks", ["1–2 ไลน์ · โมดูล คน + ผลิต", "ทีมอยู่หน้างานช่วงแรก", "เก็บปัญหาเข้า backlog"]),
      ("P4", "Plant-wide rollout", "~4–8 weeks", ["ทุกไลน์", "เพิ่มโมดูล ซ่อม → คุณภาพ → Logistic", "ทีละโมดูล ไม่เปิดพร้อมกัน"]),
      ("P5", "Handover + measure", "~4 weeks", ["SU ซัพพอร์ตเองได้", "วัดผลเทียบ baseline", "ปิดโครงการโรงงาน"])]
s = content("New Plant Rollout (From Zero): 6 Phases", "Durations are initial estimates, confirmed after the pilot · each phase has an exit gate")
for i, (k, h, d, ls) in enumerate(PH):
    x = 0.5 + i * 2.07
    T.rect(s, x, 1.6, 1.98, 0.85, fill=ORANGE if k == "P3" else GREEN_D, shape=MSO_SHAPE.CHEVRON if i else MSO_SHAPE.PENTAGON)
    T.text(s, x + 0.2, 1.6, 1.6, 0.85, [[(k, {"sz": 15, "b": True, "c": WHITE})], [(h, {"sz": 11, "b": True, "c": WHITE})]], align=C, anchor=MID, sa=0)
    T.text(s, x + 0.05, 2.55, 1.95, 0.35, [[(d, {"sz": 12, "b": True, "c": ORANGE})]], align=C)
    T.rect(s, x + 0.03, 2.95, 1.92, 2.75, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, x + 0.12, 3.05, 1.78, 2.6, [[("•  " + l, {"sz": 11, "c": GREEN_D})] for l in ls], sa=6)
banner(s, "รวมประมาณ 5–6 เดือนต่อโรงงาน · ทำซ้อนกันหลายโรงงานได้ เพราะ P0–P1 เป็นงานของ SU ไม่ใช้ Dev", GREEN_D, 5.9)
notes(s, "หกขั้นสำหรับโรงงานที่เริ่มจากศูนย์ P0 เตรียมคนและอุปกรณ์ P1 เก็บข้อมูลตั้งต้นตามเทมเพลตและวัดค่าก่อนใช้ระบบ P2 Dev นำเข้าและทดสอบบน staging P3 เปิดใช้จริงหนึ่งถึงสองไลน์ด้วยโมดูลคนและผลิตก่อน P4 ขยายทุกไลน์และเพิ่มโมดูลทีละตัว P5 ส่งมอบให้ SU ดูแลเองและวัดผล ระยะเวลาเป็นค่าประมาณตั้งต้น ต้องยืนยันจากนำร่อง ข้อดีคือ P0 และ P1 เป็นงานของ SU จึงทำหลายโรงงานซ้อนกันได้โดยไม่รอ Dev")

# ── 7 ลำดับโมดูล ──
s = content("New Plant: Module Go-live Order", "Ordered by data dependency — later modules use data recorded by earlier ones")
mods = [("1", "People + Production", ["เช็คชื่อ · กะ · จัดคนลงจุด", "ใบผลิต · เครื่องหยุด · ของเสีย · OEE"], "ข้อมูลเกิดที่นี่มากที่สุด · ทุกโมดูลพึ่ง"),
        ("2", "Maintenance", ["ใบแจ้งซ่อม MO · PM/AM", "อะไหล่"], "ต้องมีรายการเครื่องหยุดจากข้อ 1"),
        ("3", "Quality", ["ถังเหลือง/แดง · 4M · LPA", "Inspection · 8D"], "ต้องมีของเสียจากข้อ 1"),
        ("4", "Logistic", ["EDI · คัมบัง · แผนผลิต", "สโตร์ · ส่งของ"], "ใช้ BOM ที่ครบตั้งแต่ P1 + ปิดใบผลิตจากข้อ 1"),
        ("5", "Advanced", ["OBEYA · KPI", "Skills EXP · OT/SCADA"], "ต้องมีข้อมูลสะสมพอ")]
for i, (n, h, ls, why) in enumerate(mods):
    x = 0.5 + i * 2.5
    T.rect(s, x, 1.6, 2.35, 3.6, fill=WHITE, line=ORANGE if i == 0 else BORDER, lw=1.5 if i == 0 else 0.75, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x + 0.85, 1.75, 0.65, 0.65, fill=ORANGE if i == 0 else GREEN, shape=MSO_SHAPE.OVAL)
    T.text(s, x + 0.85, 1.75, 0.65, 0.65, [[(n, {"sz": 20, "b": True, "c": WHITE})]], align=C, anchor=MID)
    T.text(s, x + 0.1, 2.5, 2.15, 0.45, [[(h, {"sz": 16 if len(h) < 14 else 13, "b": True, "c": GREEN_D})]], align=C)
    T.text(s, x + 0.15, 3.0, 2.05, 1.2, [[("•  " + l, {"sz": 11, "c": GREY})] for l in ls], sa=4)
    T.text(s, x + 0.15, 4.35, 2.05, 0.8, [[(why, {"sz": 11, "b": True, "c": ORANGE})]], sa=0)
    if i < 4:
        T.text(s, x + 2.33, 3.1, 0.2, 0.4, [[("›", {"sz": 20, "b": True, "c": GREEN})]], align=C)
T.text(s, 0.5, 5.45, 12.35, 0.85, [[("ข้อมูลพาร์ท (MAT) + BOM ต้องครบก่อน go-live · ข้อ 1 คือขั้นต่ำของ go-live (P3) · ข้อ 2–4 เปิดทีละตัวใน P4 · ", {"sz": 13, "b": True, "c": GREEN_D}),
                                   ("โรงงานที่ไม่มีงานบางแบบ (เช่น ไม่มีปั๊ม) ข้ามโมดูลนั้นได้ แต่ต้องรู้ว่าจุดตัดข้ามโมดูลที่เกี่ยวข้องจะไม่ทำงาน", {"sz": 13, "c": GREY})]], anchor=MID)
notes(s, "ลำดับมาจากการพึ่งข้อมูลกัน ตามแผนที่จุดตัดสิบสี่จุดที่เคยนำเสนอ คนกับผลิตต้องมาก่อนเพราะข้อมูลเกิดที่นี่และทุกโมดูลพึ่ง ซ่อมบำรุงต้องมีรายการเครื่องหยุด คุณภาพต้องมีของเสีย ข้อมูลพาร์ทและ BOM เป็นฐานที่ต้องครบตั้งแต่ P1 ก่อน go-live เพราะใบผลิตทุกใบอ้างพาร์ท ส่วน Logistic ใช้ BOM นั้นคู่กับการปิดใบผลิต ส่วนขั้นสูงอย่าง OBEYA ต้องมีข้อมูลสะสมพอก่อน")

# ── 8 ด่านผ่าน ──
s = content("Phase Gates", "Pass the gate to move on — fail = stay in phase · approvers are proposed")
table(s, 0.5, 1.5, [("Phase", 2.3), ("Exit criteria", 6.6), ("Approver", 3.45)], [
    ["P0 เตรียม", "มี SU + % เวลาที่เซ็นแล้ว · เน็ต/อุปกรณ์ผ่านการตรวจ · ผู้บริหารโรงงานรับทราบ", "หัวหน้า Digitalization + ผู้บริหารโรงงาน"],
    ["P1 เก็บข้อมูล", "ชีทที่ 'ต้องมีก่อน go-live' ครบ (รวม MAT + BOM) · ชื่อที่อ้างข้ามชีทตรงกัน · มี baseline", "หัวหน้า SPG Support ของ SPG นั้น"],
    ["P2 ตั้งค่า + ทดสอบ", "นำเข้าไม่มี error · UAT ผ่าน · ผู้ใช้หลักอบรมแล้ว", "Dev Tech Lead + SU"],
    ["P3 Go-live นำร่อง", "ไลน์นำร่องปิดกะในระบบครบติดต่อกัน " + TBD + " กะ · ไม่มีเหตุวิกฤตค้าง", "SU + หัวหน้าส่วนโรงงาน"],
    ["P4 ขยาย", "ทุกไลน์ใช้จริง · แต่ละโมดูลผ่านเกณฑ์ใช้งานก่อนเปิดตัวถัดไป", "SU + หัวหน้า Digitalization"],
    ["P5 ส่งมอบ", "SU ปิดเรื่องซัพพอร์ตด่านแรกได้เอง · วัดผลเทียบ baseline แล้ว", "Digitalization & OT → Steering"],
], rh=0.68, sz=12, colors={(3, 1): GREY})
notes(s, "ทุก phase มีเกณฑ์ผ่านและคนรับรองชัดเจน ไม่ผ่านไม่ข้าม จำนวนกะที่ต้องปิดครบติดต่อกันใน P3 ยังไม่ได้กำหนด ให้ตกลงร่วมกันจากผลนำร่อง")

# ── 9 RACI ──
s = content("RACI for One Plant Rollout (Proposal)", "R Responsible · A Accountable · C Consulted · I Informed · Dig = Digitalization lead")
cols = [("Activity", 3.35), ("Dig", 0.9), ("Dev 5", 1.15), ("SU", 1.15), ("Plant mgmt", 1.35), ("Infra", 0.95), ("Security", 1.1), ("OT", 1.15), ("ERP", 1.0)]
rows = [["แต่งตั้ง SU + % เวลา", "A", "I", "I", "R", "I", "I", "I", "I"],
        ["เน็ต · อุปกรณ์หน้างาน", "A", "I", "C", "I", "R", "I", "I", "I"],
        ["บัญชีผู้ใช้ (SSO) · สิทธิ์", "C", "R", "C", "I", "R", "A", "I", "I"],
        ["กรอกเทมเพลตข้อมูล", "A", "C", "R", "C", "I", "I", "I", "C"],
        ["จับคู่ข้อมูลกับ ERP (MAT · CC)", "A", "R", "C", "I", "I", "I", "I", "R"],
        ["นำเข้าข้อมูล + ตั้งค่าระบบ", "A", "R", "C", "I", "C", "I", "I", "I"],
        ["UAT + อบรมผู้ใช้", "A", "C", "R", "C", "I", "I", "I", "I"],
        ["ซัพพอร์ต ด่านแรก (SU) / ด่านสอง (Dev)", "A", "R", "R", "I", "C", "I", "I", "I"],
        ["ต่อเครื่องจักรส่งค่าขึ้น server", "C", "C", "I", "I", "C", "C", "A", "I"],
        ["อนุมัติผ่านแต่ละ phase", "R", "C", "C", "A", "I", "I", "I", "I"]]
colors = {(i, j): (ORANGE if v.startswith("A") else GREY) for i, r in enumerate(rows) for j, v in enumerate(r) if j}
table(s, 0.5, 1.5, cols, rows, rh=0.43, sz=12, colors=colors)
notes(s, "เพิ่มคอลัมน์ตามผัง TSIA: Infra Security OT และ ERP สีส้มคือผู้รับผิดชอบสุดท้าย บัญชีผู้ใช้และสิทธิ์ให้ Security เป็นเจ้าของ ต่อเครื่องจักรให้ทีม OT เป็นเจ้าของตามสไลด์แบ่งหน้าที่ จับคู่ข้อมูลกับ ERP ต้องมีทีม ERP ลงมือด้วย ทั้งหมดเป็นข้อเสนอ ให้ทีมตกลงร่วมกัน")

# ── 10 เริ่มนับ 1 ต่างจาก TSAT4 ──
s = content("How a From-Zero Plant Differs from TSAT4", "What TSAT4 has but a new plant does not — plan for it")
items = [("No history", "OEE · พาเรโต · ค่าเฉลี่ย เริ่มนับวัน go-live · ต้องวัด baseline ด้วยมือใน P1 ไม่งั้นพิสูจน์ผลไม่ได้"),
         ("No one familiar with the system", "TSAT4 ใช้มาครึ่งปี · โรงงานใหม่พึ่ง SU + ทีมอยู่หน้างานช่วง P3"),
         ("Different work from TSAT4", "7 กลุ่มธุรกิจ บางแห่งไม่ใช่ปั๊ม/เชื่อม · ทะเบียนประเภทไลน์/downtime/ของเสียต้องขยาย"),
         ("Requests to customise per plant", "แยก 'ต่างจริง' กับ 'ต่างเพราะเคยชิน' ก่อน · ต่างจริง = ตั้งค่า ไม่ใช่แตกโค้ด"),
         ("Master data not yet clean", "ชื่อไลน์ · เลขเครื่อง · MAT ต้องสะกดแบบเดียว · ตรวจก่อนนำเข้า ไม่ใช่หลัง"),
         ("Must share the platform with other companies", "ข้อมูลต้องแยกบริษัทได้จริงก่อน (ด่าน G1) · บัญชีตาราง 395 ตัวทำไว้แล้ว")]
for i, (h, d) in enumerate(items):
    x = 0.5 + (i % 2) * 6.2
    y = 1.55 + (i // 2) * 1.55
    T.rect(s, x, y, 6.0, 1.38, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, y, 0.1, 1.38, fill=ORANGE if i in (0, 5) else GREEN)
    T.text(s, x + 0.3, y + 0.1, 5.55, 1.2, [[(h, {"sz": 15, "b": True, "c": ORANGE if i in (0, 5) else GREEN_D})], [(d, {"sz": 12, "c": GREY})]], sa=4)
notes(s, "หกเรื่องที่โรงงานเริ่มจากศูนย์ต่างจาก TSAT4 ข้อแรกสำคัญที่สุด ไม่มีประวัติ ตัวเลขทุกตัวเริ่มนับวันเปิดใช้ ต้องวัดค่าก่อนใช้ระบบด้วยมือตั้งแต่ P1 ไม่งั้นพิสูจน์ไม่ได้ว่าระบบช่วยอะไร ข้อสี่คือกติกาเรื่องขอแก้ระบบ ต้องแยกให้ออกก่อนว่าต่างจริงหรือแค่เคยชิน")

# ── 11 ความเสี่ยง + ต้องตัดสิน ──
s = content("Risks and Decisions Needed Before Start", "")
table(s, 0.5, 1.4, [("Risk", 4.1), ("If it happens", 4.0), ("Mitigation", 4.25)], [
    ["Security ยังไม่มีผู้จัดการ", "SSO · ปิด anon DR ไม่ทัน → ด่าน G1 เลื่อน", "ได้คน/ผู้รับผิดชอบแทนก่อน ม.ค."],
    ["Holding กับ SPG แย่ง Dev 5 คน", "งานสลับไปมา · ไม่มีอะไรเสร็จ", "Steering ตั้งกติกาจัดลำดับใน Q1"],
    ["Dev ไม่ได้ทำเต็มเวลา", "ฐานราก + ตัวนำเข้าไม่ทันนำร่อง", "ยืนยันสัดส่วนเวลาก่อนเริ่ม"],
    ["SPG Support ไม่ได้เวลาจริง", "P1 ข้อมูลไม่ครบ · โรงงานค้าง", "% เวลาเซ็นใน P0 + ผูก KPI"],
    ["ทุกโรงงานขอแก้ระบบ", "backlog ล้น · โค้ดแตก", "SU คัดกรอง · หัวหน้า Digitalization จัดลำดับ"],
], rh=0.5, sz=12, colors={(i, 0): ORANGE for i in range(5)})
T.text(s, 0.5, 4.5, 12.35, 0.4, [[("Decisions: 3 Agreed · 2 Still Open", {"sz": 16, "b": True, "c": GREEN_D})]])
# 08/12 user ตอบ 3 ข้อ (SPG Support · โรงงานนำร่อง · MAT/รหัสพนักงาน) — ที่ยังเปิด = Solution #1/PMO + งบ
qs = ["✓  SPG Support Team ตั้งตาม 5 SPG (6–10 คน/SPG ≈ 30–50 คน)",
      "✓  โรงงานนำร่อง: TSAT4 (Automotive metal forming) · TSPT4 (Plastech) · TSGP1 (MOCY)",
      "✓  MAT แยกรายบริษัท (อ้างคู่กับ comcode เสมอ) · รหัสพนักงานมี comcode นำหน้าอยู่แล้ว ไม่ซ้ำข้ามบริษัท",
      "ผัง \"Solution #1\" เป็นฉบับที่ตัดสินแล้วไหม · บทบาท PMO อยู่ที่ใคร = " + TBD,
      "งบปี 2027 = " + TBD]
T.text(s, 0.5, 4.95, 12.35, 1.5, [[(f"{i + 1}.  " + q, {"sz": 13, "c": ORANGE if TBD in q else GREEN_D})] for i, q in enumerate(qs)], sa=5)
notes(s, "ความเสี่ยงที่มาจากผังใหม่ ข้อแรก Security ยังไม่มีผู้จัดการ แต่งานฐานรากเรื่อง SSO และปิด anon ฐาน DR พึ่งทีมนี้ ข้อสอง ผู้ให้โจทย์สองรายใช้ Dev ห้าคนเดียวกัน ต้องมีกติกาจัดลำดับจาก Steering ล่างคือข้อตัดสินใจ สามข้อตกลงแล้ว คือ SPG Support ตั้งตามห้า SPG โรงงานนำร่อง TSAT4 TSPT4 TSGP1 และ MAT แยกรายบริษัท อีกสองข้อยังเปิด คือผัง Solution หนึ่งกับบทบาท PMO และงบปี 2027")

p.save(OUT)
print("saved", OUT, len(p.slides), "slides")
