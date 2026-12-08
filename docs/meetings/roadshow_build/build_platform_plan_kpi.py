# -*- coding: utf-8 -*-
"""ESM Platform — แผนงาน 2027–2030 รายไตรมาส + ร่าง KPI + สรุป 1 หน้า + คำถาม (ธีม TSG R01 · ไทย)
ประชุมกับ TSOS PM · พฤหัส 3 ธ.ค. 2569 · บางนา
Run:  python3 build_platform_plan_kpi.py
  →  ../TSAT_ESM_Platform_Plan_KPI_2026-12-03.pptx (เด็ค)
  →  ../TSAT_ESM_Platform_OnePager_2026-12-03.pptx (1 หน้า — ฟังก์ชันเดียวกับหน้า 2 ของเด็ค)
เนื้อหาเดียวกับ ../ESM-Platform_Plan-KPI_2027-2030.md · แผน = ข้อเสนอ · เป้า KPI = [รอตกลง] ไม่ตั้งเอง
"""
import os
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
import tsg_theme as T
from tsg_theme import GREEN, GREEN_D, GREEN_TINT, BORDER, ORANGE, GREY, WHITE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_ESM_Platform_Plan_KPI_2026-12-03.pptx")
OUT1 = os.path.join(HERE, "..", "TSAT_ESM_Platform_OnePager_2026-12-03.pptx")
C, R, MID = PP_ALIGN.CENTER, PP_ALIGN.RIGHT, MSO_ANCHOR.MIDDLE
TBD = "[รอตกลง]"


def notes(s, th):
    s.notes_slide.notes_text_frame.text = th


def table(s, x, y, cols, rows, rh=0.42, sz=12, hsz=13, colors=None):
    tw = sum(w for _, w in cols)
    T.rect(s, x, y, tw, rh, fill=GREEN_D)
    xx = x
    for h, w in cols:
        T.text(s, xx + 0.06, y, w - 0.12, rh, [[(h, {"sz": hsz, "b": True, "c": WHITE})]], anchor=MID)
        xx += w
    for i, row in enumerate(rows):
        yy = y + rh * (i + 1)
        if i % 2:
            T.rect(s, x, yy, tw, rh, fill=GREEN_TINT)
        xx = x
        for j, (v, (_, w)) in enumerate(zip(row, cols)):
            c = (colors or {}).get((i, j), GREEN_D if j <= 1 else GREY)
            T.text(s, xx + 0.06, yy, w - 0.12, rh, [[(v, {"sz": sz, "b": j <= 1 and c != GREY, "c": c})]], anchor=MID)
            xx += w
    T.rect(s, x, y + rh * (len(rows) + 1), tw, 0.02, fill=GREEN)


def panel(s, x, y, w, h, head, c=GREEN_D):
    T.rect(s, x, y, w, h, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
    T.rect(s, x, y, w, 0.42, fill=c)
    T.text(s, x + 0.15, y, w - 0.3, 0.42, [[(head, {"sz": 14, "b": True, "c": WHITE})]], anchor=MID)


# ───────────── สรุป 1 หน้า (ใช้ทั้งในเด็คและไฟล์แยก) ─────────────
ONE_TITLE = "ESM Platform 2027–2030 — One-page Summary"
ONE_SUB = "Meeting with TSOS PM · 3 Dec 2026 · plan = proposal · KPI targets not yet set"


def draw_onepager(s):
    # TL วันนี้ → เป้า
    panel(s, 0.5, 1.55, 6.05, 2.3, "Today → 2030 target")
    for i, (big, lab) in enumerate([("1", "โรงงาน (TSAT4)"), ("87", "หน้าจอ"), ("121", "บัญชี"), ("1 + AI", "คนพัฒนา")]):
        x = 0.65 + i * 1.45
        T.text(s, x, 2.02, 1.4, 0.55, [[(big, {"sz": 22, "b": True, "c": GREEN})]], align=C, anchor=MID)
        T.text(s, x, 2.55, 1.4, 0.35, [[(lab, {"sz": 11, "c": GREY})]], align=C)
    T.text(s, 0.65, 2.95, 5.8, 0.85, [[("→  ", {"sz": 14, "b": True, "c": ORANGE}), ("~40 บริษัท · 7 กลุ่มธุรกิจ · 1 platform บน private cloud", {"sz": 13, "b": True, "c": GREEN_D})],
                                      [("    ทีมแกน 4–5 คน + Claude 5 seat · IT/OT ซัพพอร์ต · Special User บริษัทละ 1 คน", {"sz": 11, "c": GREY})]], anchor=MID, sa=2)
    # TR แผน
    panel(s, 6.8, 1.55, 6.05, 2.3, "4-year plan (cumulative companies · ~1/month from 2028)")
    yrs = [("2027", "ฐานราก + นำร่อง 3 บริษัท", "~4"), ("2028", "ขยายผล + มาตรฐานข้อมูล OT", "~16"),
           ("2029", "ขยายผล + นำร่อง raw data เครื่องจักร", "~28"), ("2030", "ครบกลุ่ม + ML / Interlock", "~40")]
    for i, (y, d, n) in enumerate(yrs):
        yy = 2.05 + i * 0.44
        T.text(s, 6.95, yy, 0.8, 0.4, [[(y, {"sz": 13, "b": True, "c": GREEN})]], anchor=MID)
        T.text(s, 7.75, yy, 4.1, 0.4, [[(d, {"sz": 12, "c": GREEN_D})]], anchor=MID)
        T.text(s, 11.85, yy, 0.85, 0.4, [[(n, {"sz": 14, "b": True, "c": ORANGE})]], align=R, anchor=MID)
    # BL KPI
    panel(s, 0.5, 4.05, 6.05, 2.45, "Proposed key KPIs (target = [TBA])")
    for i, t in enumerate(["บริษัทขึ้นระบบตามแผน (%)", "การใช้งานจริง — login ใน 7 วัน (%)", "ปิดกะในระบบครบ (%)",
                           "ระบบพร้อมใช้ในเวลาทำงาน (%)", "ต้นทุน platform ต่อบริษัท (MB)"]):
        T.text(s, 0.7, 4.55 + i * 0.37, 5.7, 0.36, [[(f"{i + 1}.  " + t, {"sz": 12, "c": GREEN_D})]], anchor=MID)
    # BR ขอตัดสินใจ
    panel(s, 6.8, 4.05, 6.05, 2.45, "Answers needed today", ORANGE)
    for i, t in enumerate(["ขอบเขต PMO · สายรายงาน · อำนาจตัดสินใจ", "Scope ของ Holding รวมเข้า platform เดียวไหม",
                           "งบปี 2027 · ใครอนุมัติ", "ทีมแกน 4–5 คน ได้เมื่อไหร่ · นับรวม PMO ไหม",
                           "เป้า KPI ใครตั้ง · ลง KPI Online ไหม"]):
        T.text(s, 7.0, 4.55 + i * 0.37, 5.7, 0.36, [[(f"{i + 1}.  " + t, {"sz": 12, "c": GREEN_D})]], anchor=MID)


ONE_NOTES = ("หน้าเดียวสำหรับถือเข้าห้อง ซ้ายบนคือจุดเริ่มกับเป้า ขวาบนคือแผนสี่ปีพร้อมจำนวนบริษัทสะสม "
             "ซึ่งสมมติว่าขยายได้เดือนละหนึ่งบริษัทตั้งแต่ปี 2028 ซ้ายล่างคือ KPI หลักห้าตัว ยังไม่ได้ตั้งตัวเลขเป้า "
             "ขวาล่างคือห้าเรื่องที่ขอคำตอบวันนี้")


def build_deck():
    p = T.new_pres()
    page = [0]

    def content(title, sub=None):
        s = T.blank(p); page[0] += 1
        T.head(s, title, sub)
        T.footer(s, page[0])
        return s

    # 1 ปก
    s = T.title_slide(p, "ESM Platform: 2027–2030 Plan and KPIs",
                      "Draft for discussion with the TSOS Project Manager",
                      "PMO · 3 Dec 2026 · Bangna",
                      "Thai Summit Group",
                      decl_label="My Quality Declaration")
    page[0] += 1
    notes(s, "ร่างแผนงานสี่ปีและ KPI ของ ESM Platform เพื่อหารือ แผนเป็นข้อเสนอ ยังไม่ผ่านการประเมินกำลังคนจริง ตัวเลขเป้า KPI ไม่ได้ตั้งเอง")

    # 2 สรุป 1 หน้า
    s = content(ONE_TITLE, ONE_SUB)
    draw_onepager(s)
    notes(s, ONE_NOTES)

    # 3 Gantt
    s = content("Quarterly Plan 2027–2030", "Proposal · ◆ = gate · bottom row = cumulative companies (assumes ~1/month from 2028)")
    LX, LW = 0.5, 3.55
    QW = (12.85 - LX - LW) / 16
    X0 = LX + LW
    Y0 = 1.55
    for yi, yr in enumerate(["2027", "2028", "2029", "2030"]):
        x = X0 + yi * 4 * QW
        T.rect(s, x, Y0, 4 * QW - 0.02, 0.34, fill=GREEN_D)
        T.text(s, x, Y0, 4 * QW, 0.34, [[(yr, {"sz": 13, "b": True, "c": WHITE})]], align=C, anchor=MID)
        for q in range(4):
            T.text(s, x + q * QW, Y0 + 0.34, QW, 0.28, [[(f"Q{q + 1}", {"sz": 11, "c": GREY})]], align=C, anchor=MID)
    rows = [("ตั้งทีม · governance · ตัดสินขอบเขต", [(0, 1, ORANGE)]),
            ("ฐานราก: แยกข้อมูลบริษัท · ปิด anon key · SSO · private cloud · staging · ซ้อมกู้คืน", [(0, 2, GREEN_D)]),
            ("ชุดขึ้นระบบ: แม่แบบ master data · หลักสูตร Special User", [(1, 3, GREEN), (3, 16, BORDER)]),
            ("นำร่อง 3 บริษัท (ต่างกลุ่มธุรกิจ)", [(2, 4, ORANGE)]),
            ("ขยายผล ~1 บริษัท/เดือน", [(4, 16, GREEN)]),
            ("OT: มาตรฐานข้อมูลเครื่องจักร + นิยาม Interlock", [(4, 6, BORDER)]),
            ("OT: นำร่อง raw data เครื่องจักร", [(6, 10, BORDER)]),
            ("ML / Interlock (หลังนิยามชัด + ข้อมูลพอ)", [(10, 16, BORDER)])]
    RH = 0.46
    ry0 = Y0 + 0.7
    for i, (lab, bars) in enumerate(rows):
        y = ry0 + i * RH
        if i % 2 == 0:
            T.rect(s, LX, y, 12.35, RH, fill=GREEN_TINT)
        T.text(s, LX + 0.05, y, LW - 0.1, RH, [[(lab, {"sz": 11, "b": True, "c": GREEN_D})]], anchor=MID)
        for a, b, c in bars:
            T.rect(s, X0 + a * QW + 0.03, y + 0.11, (b - a) * QW - 0.06, RH - 0.22, fill=c, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    for yi in range(1, 4):
        T.rect(s, X0 + yi * 4 * QW - 0.01, Y0 + 0.34, 0.02, 0.36 + len(rows) * RH, fill=BORDER)
    gy = ry0 + len(rows) * RH
    for q, lab in [(2, "G1"), (4, "G2")]:
        x = X0 + q * QW
        T.rect(s, x - 0.13, ry0 + 0.1, 0.26, 0.26, fill=ORANGE, shape=MSO_SHAPE.DIAMOND)
        T.text(s, x + 0.15, ry0 + 0.05, 0.6, 0.36, [[(lab, {"sz": 11, "b": True, "c": ORANGE})]], anchor=MID)
    T.rect(s, LX, gy + 0.05, 12.35, 0.02, fill=GREEN)
    T.text(s, LX + 0.05, gy + 0.1, LW, 0.42, [[("บริษัทสะสม (สิ้นปี)", {"sz": 12, "b": True, "c": ORANGE})]], anchor=MID)
    for yi, n in enumerate(["~4", "~16", "~28", "~40"]):
        T.text(s, X0 + yi * 4 * QW, gy + 0.1, 4 * QW, 0.42, [[(n, {"sz": 16, "b": True, "c": ORANGE})]], align=C, anchor=MID)
    T.text(s, LX, gy + 0.55, 12.35, 0.35, [[("G1 = ซ้อมกู้คืนสำเร็จ + ทดสอบแยกข้อมูลบริษัทผ่าน  ·  G2 = นำร่องผ่าน UAT + ใช้จริงต่อเนื่อง  ·  ทบทวนจังหวะทุก Q4", {"sz": 11, "c": GREY})]])
    notes(s, "แถวบนสุดคือตั้งทีมและตัดสินขอบเขตในไตรมาสแรก ฐานรากทำครึ่งปีแรก ด่าน G1 คือต้องซ้อมกู้คืนได้จริงและพิสูจน์ว่าบริษัทหนึ่งไม่เห็นข้อมูลอีกบริษัท ก่อนเริ่มนำร่อง นำร่องสามบริษัทครึ่งปีหลัง ด่าน G2 ผ่านแล้วจึงขยายผลตั้งแต่ปี 2028 เดือนละประมาณหนึ่งบริษัท งานฝั่ง OT สีเทาเริ่มปี 2028 ต้องนิยาม Interlock ก่อน ตัวเลขบริษัทสะสมเป็นสมมติฐาน ยังไม่รู้ว่า TSAT4 นับรวมในเกือบสี่สิบหรือไม่")

    # 4 ปี 2027 รายไตรมาส
    s = content("2027 by Quarter", "The year that decides whether the 4-year plan works")
    qs = [("Q1", "Team setup", ["ได้ทีมแกน 4–5 คน + seat", "ตัดสินขอบเขต Holding ↔ Platform", "ตกลง KPI + รอบรายงาน", "ตรวจโค้ดหาค่าที่ผูก TSAT4", "เริ่มฐานราก"]),
          ("Q2", "Foundation", ["แยกข้อมูลต่อบริษัท (company_id)", "ปิด anon key ฐาน DR", "SSO · private cloud · staging", "ซ้อมกู้คืน", "◆ G1"]),
          ("Q3", "Pilot", ["แม่แบบ master data", "ฝึก Special User รุ่นแรก", "นำร่องบริษัท 1–2", "ทีมอยู่หน้างานช่วงแรก"]),
          ("Q4", "Pilot + review", ["นำร่องบริษัทที่ 3", "UAT + ใช้จริงต่อเนื่อง", "◆ G2", "แผนขยายผลปี 2028"])]
    for i, (q, h, ls) in enumerate(qs):
        x = 0.5 + i * 3.1
        T.rect(s, x, 1.6, 2.95, 4.55, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, shadow=True)
        T.rect(s, x, 1.6, 2.95, 0.65, fill=ORANGE if i == 0 else GREEN_D)
        T.text(s, x, 1.6, 2.95, 0.65, [[(f"{q} · {h}", {"sz": 16, "b": True, "c": WHITE})]], align=C, anchor=MID)
        T.text(s, x + 0.2, 2.4, 2.6, 3.7, [[(("" if l.startswith("◆") else "•  ") + l, {"sz": 12, "b": l.startswith("◆"), "c": ORANGE if l.startswith("◆") else GREY})] for l in ls], sa=8)
    T.text(s, 0.5, 6.3, 12.35, 0.45, [[("ถ้า Q1 ยังไม่ได้ทีมแกน ทุกอย่างเลื่อนตาม — ข้อนี้คือความเสี่ยงอันดับ 1 ของแผน", {"sz": 14, "b": True, "c": ORANGE})]], anchor=MID)
    notes(s, "ปีแรกเป็นปีที่ตัดสินว่าแผนสี่ปีเดินได้ไหม ไตรมาสแรกต้องได้ทีมและตัดสินขอบเขต ไตรมาสสองทำฐานรากจนผ่าน G1 ครึ่งปีหลังนำร่องสามบริษัทจนผ่าน G2 ความเสี่ยงอันดับหนึ่งคือถ้าไตรมาสแรกยังไม่ได้คน ทุกอย่างเลื่อนตาม")

    # 5–6 KPI
    kpis = [["1", "Internal process", "บริษัทขึ้นระบบตามแผน", "go-live สะสม ÷ ตามแผน × 100", "ทะเบียน rollout · นิยาม go-live = " + TBD, "%"],
            ["2", "Internal process", "Milestone ตรงเวลา", "เสร็จตามกำหนด ÷ ทั้งหมด × 100", "แผนโครงการ", "%"],
            ["3", "Customer", "การใช้งานจริง", "login ใน 7 วัน ÷ บัญชีที่เปิด × 100", "auth last_sign_in (มีใน ESM แล้ว)", "%"],
            ["4", "Customer", "ปิดกะในระบบครบ", "กะที่ปิดในระบบ ÷ กะที่ควรมี × 100", "production_sessions", "%"],
            ["5", "Internal process", "ข้อมูลชี้เหตุได้", "100 − % \"อื่นๆ/ไม่ระบุ\"", "กติกา unclassified ของ ESM", "%"],
            ["6", "Internal process", "ระบบพร้อมใช้ (เวลาทำงาน)", "เวลาใช้ได้ ÷ เวลาทำงาน × 100", "monitoring IT + ทีม", "%"],
            ["7", "Internal process", "เหตุล่มกระทบหน้างาน", "จำนวนครั้ง", "incident log", "Case"],
            ["8", "Customer", "ซัพพอร์ตปิดได้ที่ด่านแรก", "Special User ปิดเอง ÷ ทั้งหมด × 100", "คิวซัพพอร์ต (ยังไม่มีระบบ)", "%"],
            ["9", "Learning & Growth", "Special User ผ่านการรับรอง", "ผ่าน ÷ บริษัทในแผนปีนั้น × 100", "ทะเบียนอบรม", "%"],
            ["10", "Financial", "ต้นทุน platform ต่อบริษัท", "(infra + AI seat + ทีม) ÷ บริษัทที่ขึ้น", "งบจริง", "MB"],
            ["11", "Internal process", "Paperless", "ฟอร์มที่ถูกแทน ÷ ฟอร์มตั้งต้น × 100", "baseline ต่อบริษัท + /doc-forms", "%"]]
    cols = [("#", 0.45), ("Perspective", 1.9), ("KPI", 2.7), ("Formula", 3.4), ("Data source", 3.25), ("Unit", 0.65)]
    for part, (a, b) in enumerate([(0, 6), (6, 11)]):
        s = content(f"Draft PMO / Platform KPIs ({part + 1}/2)", "Structured per KPI Online · Commitment / Target / Weight = [TBA] (not self-set)")
        rows = [r[:] for r in kpis[a:b]]
        colors = {}
        for i, r in enumerate(rows):
            if TBD in r[4] or "ยังไม่มี" in r[4]:
                colors[(i, 4)] = ORANGE
        table(s, 0.5, 1.6, cols, rows, rh=0.68, sz=12, colors=colors)
        notes(s, "KPI วางตามโครงของระบบ KPI Online ของกลุ่ม แต่ละตัววัดจากระบบได้เอง ไม่ต้องให้คนกรอกยอดสรุป ช่องสีส้มคือที่ยังขาด ตัวเลข Commitment Target และน้ำหนัก ยังไม่ได้ตั้ง ขอตกลงกับ TSOS PM")

    # 7 หลัก KPI + ต้องตกลง
    s = content("KPI Selection Principles and Open Agreements", "")
    T.rect(s, 0.5, 1.5, 6.05, 4.65, fill=GREEN_TINT, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, 0.75, 1.6, 5.6, 4.45, [[("Selection principles", {"sz": 16, "b": True, "c": GREEN_D})]] + [
        [("•  " + t, {"sz": 13, "c": GREEN_D})] for t in [
            "วัดจากระบบได้เอง — ไม่ให้คนกรอกยอดสรุป (หลัก raw data)",
            "KPI ผลธุรกิจ (OEE · downtime) เป็นของแต่ละบริษัท — PMO วัดว่าระบบถูกใช้และข้อมูลเชื่อถือได้",
            "ทุกตัวต้องมี baseline ก่อนขึ้นระบบ ไม่งั้นพิสูจน์ผลไม่ได้",
            "ESM ผลิตตัวเลข Actual · KPI Online เป็นที่ตั้งเป้าและให้คะแนน — ไม่ทำระบบ KPI แข่ง"]], sa=10)
    T.rect(s, 6.8, 1.5, 6.05, 4.65, fill=WHITE, line=ORANGE, lw=1.5, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    T.text(s, 7.05, 1.6, 5.6, 4.45, [[("To agree with the TSOS PM", {"sz": 16, "b": True, "c": ORANGE})]] + [
        [("•  " + t, {"sz": 13, "c": GREEN_D})] for t in [
            "Commitment / Target ของแต่ละตัว",
            "น้ำหนัก (รวม 50 ตามกติกา KPI Online)",
            "ตัวไหนเป็น Fixed (บังคับ) ตัวไหนเป็น Choice",
            "นิยาม \"go-live\" ของ 1 บริษัท",
            "เครื่องมือเก็บคิวซัพพอร์ต (KPI ข้อ 8)",
            "รอบรายงาน: รายเดือน / รายไตรมาส"]], sa=10)
    notes(s, "ซ้ายคือหลักที่ใช้เลือก KPI ข้อสำคัญคือ KPI ผลธุรกิจอย่าง OEE เป็นของแต่ละบริษัท PMO วัดว่าระบบถูกใช้จริงและข้อมูลเชื่อถือได้ และเราไม่ทำระบบ KPI แข่งกับ KPI Online ขวาคือสิ่งที่ต้องตกลงกัน")

    # 8 คำถาม
    s = content("Open Questions", "By priority · 1–5 need answers in this meeting")
    qrows = [["1", "ขอบเขต PMO: ทั้งองค์กร หรือสาย SPG · สายรายงาน · อำนาจตัดสินใจ", "ทุกอย่าง"],
             ["2", "Scope ของ Holding (OEE · TPM · HR · New model · E-Workflow) รวมเข้า platform เดียวไหม", "งานทับซ้อน"],
             ["3", "งบปี 2027 (infra · AI seat · ทีม) · ใครอนุมัติ", "แผน Q1"],
             ["4", "ทีมแกน 4–5 คน นับรวม PMO ไหม · ได้คนเมื่อไหร่", "เริ่มฐานราก"],
             ["5", "เป้า KPI ใครตั้ง · ลง KPI Online ไหม · รอบรายงาน", "หน้า KPI"],
             ["6", "private cloud: ใครดูแล · ที่ไหน · SLA · ข้อมูลต่างประเทศ", "ฐานราก"],
             ["7", "IT/OT: ผู้ติดต่อ · ชั่วโมง/เดือน · ใครรับเหตุนอกเวลา", "ระบบล่ม"],
             ["8", "Special User: % เวลาที่บริษัทปล่อย · ผูกกับ KPI ของเขาไหม", "จังหวะขยาย"],
             ["9", "บริษัทนำร่อง 3 แห่ง = ใคร · TSAT4 นับใน ~40 ไหม", "แผน Q3/2027"],
             ["10", "\"New model\" และ \"Interlock\" หมายถึงอะไร", "แผน OT 2028"],
             ["11", "ใครรับตำแหน่งเดิม + เป็นเจ้าของ ESM ที่ TSAT4", "ความต่อเนื่อง"],
             ["12", "Claude 5 seat ถึงปี 2030: ใครถือสัญญา · แจกใคร", "ทีม"]]
    colors = {(i, 0): ORANGE for i in range(5)}
    colors.update({(i, 1): GREEN_D for i in range(12)})
    table(s, 0.5, 1.55, [("#", 0.55), ("Question", 9.5), ("Impact", 2.3)], qrows, rh=0.375, sz=12, colors=colors)
    notes(s, "สิบสองคำถาม ห้าข้อแรกสีส้มขอคำตอบในการประชุมนี้ เพราะกระทบแผนไตรมาสแรกโดยตรง ที่เหลือขอให้กำหนดคนตอบและวันที่")

    p.save(OUT)
    print("saved", OUT, len(p.slides), "slides")


def build_onepager():
    p = T.new_pres()
    s = T.blank(p)
    T.head(s, ONE_TITLE, ONE_SUB)
    T.footer(s, 1)
    draw_onepager(s)
    notes(s, ONE_NOTES)
    p.save(OUT1)
    print("saved", OUT1)


if __name__ == "__main__":
    build_deck()
    build_onepager()
