# -*- coding: utf-8 -*-
"""Thai Summit Group presentation theme — **Revision 01** (python-pptx)
=====================================================================
แหล่งความจริง: "Presentation_template_VX_R01.pptx" (user ส่งมา 2026-08-24 · ส่งซ้ำ 2026-12-08)
🔴 ตั้งแต่ 08/12/2569 **ทุกเด็คสร้างบนฐานที่ตัดจาก template จริง** (`tsg_assets/tsg_template_r01_base.pptx`
   สร้างด้วย `build_base_template.py`) — master · layout · theme (Arial/Angsana/Cordia) · ฟอนต์ฝัง Tahoma ·
   footer (โลโก้ + "THAI SUMMIT GROUP" ฟอนต์ Arial Rounded) มาจาก layout ของ template เอง ห้ามวาด footer เอง
   ตำแหน่งทุกกล่องของปก/divider/ปิด/หัวเรื่อง/เลขหน้า ถอดจาก template ด้วยตัวเลข (ดู dump ใน README ของโฟลเดอร์)
   กติกาของ template เอง (สไลด์ "Check list presentation"): ฟอนต์+ขนาดตาม template · ภาษาอังกฤษ · เน้น infographic ·
   ข้อความ ≤30-40% ของพื้นที่ · สีธีม ≤3 (เขียว · ส้ม · อื่น) · หัวเรื่อง/Agenda/เลขหน้า ตำแหน่งเดิมทุกหน้า ·
   palette #038C3E #80BF9B #D95323 #F2F2F2 #0D0D0D (ข้อความในสไลด์ตัวอย่างใช้ 068734)
สเปคเดิมถอดไว้ที่หัวไฟล์ `src/lib/monthlyReviewPptx.js` (ตัวสร้างรายงานเดือนในแอปใช้ R01 อยู่)

R01 ต่างจาก R00 (ที่ skill `tsg-presentation-theme` ยังเป็น):
  · **พื้นขาวทุกสไลด์ — รวมหน้าปกและหน้าปิด** (เลิกพื้นเขียวเข้ม/gradient ของ R00)
  · เขียวหลัก (หัวเรื่อง/ข้อความ/footer/เลขหน้า) = 068734 · ส้ม accent = D95323
  · เขียวเข้ม 0D3D14 เหลือแค่ Headline box (พื้นเข้มตัวขาว) + หัวตาราง
  · หัวเรื่อง (0.28,0.28) 36 Bold · subtitle (0.42,1.05) 20 Bold · ย่อให้จบบรรทัดเดียวเสมอ
  · footer: โลโก้ R01 (0.273,7.052 · 0.26) + "THAI SUMMIT GROUP" 20 Bold + เลขหน้า (10.28,7.12) 12 ขวา
  · ปก: โลโก้บนกลาง · หัวเรื่อง 40 Bold เขียวกลางสไลด์ · My Quality Declaration (EN+TH) · แถบรูป 4 ใบท้ายสไลด์
  · Agenda: ลิสต์เลขสีเขียว (ไม่มีวงกลมส้มแล้ว)
  · divider: รูปโรงงานฝั่งขวา + ระนาบขาวขอบเฉียง + หัวข้อเขียวฝั่งซ้าย (ไม่มี footer)
  · ปิด: พื้นขาว คำขวัญเขียว 36 Bold + footer
ชื่อค่าคงที่ (GREEN_D/GREEN_M/…) คงไว้ให้สคริปต์เดิมใช้ต่อได้ — ค่าข้างในเป็นของ R01 แล้ว
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from PIL import ImageFont

ASSET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tsg_assets")
REVISION = "R01"

# ---- Palette R01 ----
GREEN = RGBColor(0x06, 0x87, 0x34)      # เขียวหลัก R01 — หัวเรื่อง/ข้อความ/footer/เลขหน้า
GREEN_D = RGBColor(0x0D, 0x3D, 0x14)    # Headline box + หัวตาราง เท่านั้น
GREEN_M = GREEN                         # (ชื่อเดิม R00) ข้อความเนื้อหา = เขียวหลัก
GREEN_TINT = RGBColor(0xF2, 0xF2, 0xF2) # แถวสลับตาราง / กล่องพื้นอ่อน (palette ทางการ R01)
BORDER = RGBColor(0x80, 0xBF, 0x9B)     # เขียวอ่อนใน palette template (เดิม D9D9D9 อยู่นอก palette) · เส้นกรอบการ์ด = GREEN_D 1pt ดู rect()
ORANGE = RGBColor(0xD9, 0x53, 0x23)     # ส้ม accent R01 — ตัวเลข stat / badge / สถานะ
ORANGE_LT = RGBColor(0xF6, 0xCC, 0xBE)
AMBER = RGBColor(0xC8, 0x8A, 0x00)      # สีที่ 3 ("Other") — สถานะ watch
GREY = RGBColor(0x0D, 0x0D, 0x0D)       # ข้อความรอง = "อื่น" ใน palette template (เดิม 555555 อยู่นอก palette)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
GOLD = AMBER                            # (ชื่อเดิม R00 — ปก R01 ไม่มีตัวทองแล้ว)
PRES_GREEN = GREY                       # (ชื่อเดิม R00 — บรรทัดองค์กรบนปก)
FONT = "Tahoma"
SW, SH = 13.333, 7.5
LOGO = "tpl_logo.png"                   # ไบต์เดิมจาก template (image2.png)
BASE = os.path.join(ASSET, "tsg_template_r01_base.pptx")
TPL_INSETS = dict(l=91425, t=45700, r=91425, b=45700)  # inset ของกล่องข้อความใน template (EMU)

# ---- วัดความกว้างข้อความ (ใช้ย่อหัวเรื่องให้จบบรรทัดเดียว — ห้ามพึ่ง autofit ของ PowerPoint) ----
_F = {}
_LAT = "/usr/share/fonts/truetype/dejavu/DejaVuSans{}.ttf"
_THA = "/usr/share/fonts/opentype/tlwg/Loma{}.otf"
def _font(kind, bold):
    k = (kind, bold)
    if k not in _F:
        path = (_THA if kind == "th" else _LAT).format("-Bold" if bold else "")
        if not os.path.exists(path):
            path = (_THA if kind == "th" else _LAT).format("")
        _F[k] = ImageFont.truetype(path, 100)
    return _F[k]
def width_in(t, pt, bold=False):
    """ประมาณความกว้าง (นิ้ว) · DejaVu กว้างกว่า Tahoma ~7% ⇒ คูณ 0.93 · ไทยวัดด้วย Loma ×1.05 (Tahoma ไทยกว้างกว่า)"""
    tot = 0.0
    for ch in t:
        th = "฀" <= ch <= "๿"
        w = _font("th" if th else "lat", bold).getlength(ch) / 100 * pt / 72
        tot += w * (1.05 if th else 0.93)
    return tot
def fit_one_line(t, w, pt, min_pt=11, bold=True):
    while pt > min_pt and width_in(t, pt, bold) > w * 0.88:
        pt -= 0.5
    return pt

def new_pres():
    """เปิดจากฐาน template จริง (ไม่มีสไลด์) — ขนาด 13.333×7.5 มากับฐานแล้ว"""
    return Presentation(BASE)

def _layout(p, kind):
    """content/closing = layout 'Title and Content' ของ master 2 (มี footer โลโก้ + THAI SUMMIT GROUP ในตัว)
    cover/divider = layout 'Title and Content' ของ master 1 (ไม่มี footer) — ตรงกับที่ template ใช้"""
    if kind == "plain":
        return p.slide_masters[0].slide_layouts[0]
    for lay in p.slide_masters[1].slide_layouts:
        if any(sh.has_text_frame and sh.text_frame.text.strip() == "THAI SUMMIT GROUP" for sh in lay.shapes):
            return lay
    raise RuntimeError("ไม่พบ layout ที่มี footer ใน template")

def blank(p, kind="content"):
    return p.slides.add_slide(_layout(p, kind))

def rect(s, x, y, w, h, fill=None, line=None, lw=0.75, shape=MSO_SHAPE.RECTANGLE, radius=None, shadow=False):
    """template ไม่มีเงา ไม่มีมุมมน · กล่องคำอธิบายใน template = RECTANGLE กรอบ 0D3D14 1pt
    ⇒ shadow ไม่วาด · ROUNDED_RECTANGLE วาดเป็นเหลี่ยม · line=BORDER (กรอบการ์ด) = GREEN_D 1pt (08/12/2569)"""
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shape = MSO_SHAPE.RECTANGLE
    if line is not None and line == BORDER:
        line, lw = GREEN_D, 1.0
    shadow = False
    sp = s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None: sp.fill.background()
    else: sp.fill.solid(); sp.fill.fore_color.rgb = fill
    if line is None: sp.line.fill.background()
    else: sp.line.color.rgb = line; sp.line.width = Pt(lw)
    sp.shadow.inherit = False
    if shadow:
        spPr = sp._element.spPr
        # shadow.inherit=False สร้าง <a:effectLst/> ว่างไว้แล้ว — ใช้ตัวเดิม ห้ามเพิ่มตัวที่ 2
        # (effectLst ซ้ำ = PowerPoint ขึ้น 'found a problem with content' ต้อง Repair · พบ 03/12/2569)
        ef = spPr.find(qn('a:effectLst'))
        if ef is None:
            ef = spPr.makeelement(qn('a:effectLst'), {}); spPr.append(ef)
        sh = ef.makeelement(qn('a:outerShdw'), {'blurRad': '50000', 'dist': '20000', 'dir': '5400000', 'rotWithShape': '0'}); ef.append(sh)
        c = sh.makeelement(qn('a:srgbClr'), {'val': '8A99AD'}); sh.append(c)
        a = c.makeelement(qn('a:alpha'), {'val': '30000'}); c.append(a)
    return sp

def text(s, x, y, w, h, runs, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, wrap=True, sa=2, line_spacing=None, tpl=False):
    """tpl=True = กล่องที่ตำแหน่งถอดจาก template (หัวเรื่อง/ปก/ปิด/divider/เลขหน้า) ใช้ inset ของ template"""
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame
    tf.word_wrap = wrap; tf.vertical_anchor = anchor
    if tpl:
        tf.margin_left, tf.margin_top, tf.margin_right, tf.margin_bottom = (TPL_INSETS[k] for k in "ltrb")
    else:
        tf.margin_left = Inches(0.03); tf.margin_right = Inches(0.03); tf.margin_top = Inches(0.01); tf.margin_bottom = Inches(0.01)
    if isinstance(runs, str): runs = [[(runs, {})]]
    if isinstance(runs[0], tuple): runs = [runs]
    first = True
    for para in runs:
        p = tf.paragraphs[0] if first else tf.add_paragraph(); first = False
        p.alignment = align; p.space_after = Pt(sa); p.space_before = Pt(0)
        if line_spacing: p.line_spacing = line_spacing
        if isinstance(para, tuple): para = [para]
        for t, o in para:
            r = p.add_run(); r.text = t
            r.font.size = Pt(o.get("sz", 14)); r.font.bold = o.get("b", False); r.font.italic = o.get("i", False)
            r.font.name = o.get("f", FONT); r.font.color.rgb = o.get("c", GREEN)
    return tb

def logo(s, x, y, size):
    s.shapes.add_picture(os.path.join(ASSET, LOGO), Inches(x), Inches(y), Inches(size), Inches(size))

def footer(s, page):
    """โลโก้ + THAI SUMMIT GROUP มาจาก layout แล้ว (ห้ามวาดซ้ำ) · เลขหน้า = field slidenum แบบ template
    (กล่อง 10.28,7.148 · 3.0×0.4 · ชิดขวา · กลางแนวตั้ง · Tahoma 12 · 068734) — `page` คงไว้ให้สคริปต์เดิมเรียกได้"""
    from pptx.oxml.ns import qn as _qn
    tb = text(s, 10.282, 7.148, 3.0, 0.399, [[("", {"sz": 12, "c": GREEN})]], align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE, tpl=True)
    p_el = tb.text_frame.paragraphs[0]._p
    for r in p_el.findall(_qn("a:r")):
        p_el.remove(r)
    fld = p_el.makeelement(_qn("a:fld"), {"id": "{00000000-1234-1234-1234-123412341234}", "type": "slidenum"})
    rpr = fld.makeelement(_qn("a:rPr"), {"lang": "en-US", "sz": "1200", "b": "0"})
    sf = rpr.makeelement(_qn("a:solidFill"), {}); sf.append(sf.makeelement(_qn("a:srgbClr"), {"val": "068734"})); rpr.append(sf)
    for tag in ("a:latin", "a:ea", "a:cs", "a:sym"):
        rpr.append(rpr.makeelement(_qn(tag), {"typeface": FONT}))
    fld.append(rpr)
    t = fld.makeelement(_qn("a:t"), {}); t.text = str(page); fld.append(t)
    end = p_el.find(_qn("a:endParaRPr"))
    if end is not None: end.addprevious(fld)
    else: p_el.append(fld)

def head(s, title, subtitle=None):
    """หัวเรื่อง (0.28,0.28) 11.54×0.71 36B · subtitle (0.42,1.05) 20B — ตามสไลด์ 2–4 ของ template
    ยาวเกินกล่อง = ย่อฟอนต์ (template ไม่มีกรณีนี้ — นับไว้ในรายงานตรวจ)"""
    text(s, 0.28, 0.28, 11.54, 0.71, [[(title, {"sz": fit_one_line(title, 11.54 - 0.2, 36, 18), "b": True, "c": GREEN})]], tpl=True)
    if subtitle:
        text(s, 0.42, 1.05, 12.3, 0.44, [[(subtitle, {"sz": fit_one_line(subtitle, 12.3 - 0.2, 20, 11), "b": True, "c": GREEN})]], tpl=True)

def headline_box(s, x, y, w, label, h=0.44):
    rect(s, x, y, w, h, fill=GREEN_D)
    text(s, x, y, w, h, [[(label, {"sz": fit_one_line(label, w - 0.16, 20, 10), "b": True, "c": WHITE})]], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

DECL_EN = "“I will not accept, produce and deliver non-quality work”"
DECL_TH = "“ผมจะไม่รับ, ไม่ทำและไม่ส่งมอบงานที่ไม่มีคุณภาพ”"

COVER_PICS = [("tpl_cover_1.png", 2.300, 6.100, 2.097, 1.272, 0.0),      # ตำแหน่ง/ขนาด/crop ขวา ตาม template หน้า 1
              ("tpl_cover_2.jpg", 4.529, 6.103, 2.031, 1.263, 0.0),
              ("tpl_cover_3.png", 6.677, 6.072, 2.022, 1.296, 0.3036),
              ("tpl_cover_4.jpg", 8.826, 6.072, 2.022, 1.272, 0.0)]

def title_slide(p, title, subtitle, presenter, org, quality=None, decl_label="My Quality Declaration"):
    """ปก — ตำแหน่งทุกกล่องตาม template หน้า 1 · template มี 2 บรรทัดใต้หัวเรื่อง (ชื่อผู้นำเสนอ / ตำแหน่ง + วันที่)
    ⇒ มี subtitle: บรรทัด 1 = subtitle · บรรทัด 2 = presenter · org  |  ไม่มี: บรรทัด 1 = presenter · บรรทัด 2 = org"""
    s = blank(p, "plain")
    logo(s, 5.92, 0.28, 1.25)
    text(s, 1.65, 1.72, 10.04, 0.77, [[(title, {"sz": fit_one_line(title, 10.04 - 0.2, 40, 24), "b": True, "c": GREEN})]],
         align=PP_ALIGN.CENTER, tpl=True)
    l1, l2 = (subtitle, f"{presenter} · {org}") if subtitle else (presenter, org)
    text(s, 3.03, 2.76, 7.27, 0.95, [[(l1, {"sz": fit_one_line(l1, 7.07, 18, 14, bold=False), "c": GREEN})],
                                    [(l2, {"sz": fit_one_line(l2, 7.07, 18, 14, bold=False), "c": GREEN})]], align=PP_ALIGN.CENTER, sa=0, tpl=True)
    text(s, 5.07, 4.33, 3.16, 0.4, [[(decl_label, {"sz": 18, "b": True, "i": True, "c": GREEN})]], align=PP_ALIGN.CENTER, tpl=True)
    text(s, 2.30, 5.10, 9.12, 0.4, [[(DECL_EN, {"sz": 18, "c": GREEN})]], align=PP_ALIGN.CENTER, tpl=True)
    text(s, 3.78, 5.64, 5.78, 0.4, [[(DECL_TH, {"sz": 18, "c": GREEN})]], align=PP_ALIGN.CENTER, tpl=True)
    for f, x, y, w, h, crop_r in COVER_PICS:
        pic = s.shapes.add_picture(os.path.join(ASSET, f), Inches(x), Inches(y), Inches(w), Inches(h))
        if crop_r: pic.crop_right = crop_r
    return s

def _cover_pic(s, path, x, y, w, h):
    """ใส่รูปแบบ cover (ครอปให้เต็มกรอบโดยไม่บิดสัดส่วน)"""
    from PIL import Image
    iw, ih = Image.open(path).size
    pic = s.shapes.add_picture(path, Inches(x), Inches(y), Inches(w), Inches(h))
    r_img, r_box = iw / ih, w / h
    if r_img > r_box:   # รูปกว้างกว่า → ตัดซ้ายขวา
        cut = (1 - r_box / r_img) / 2; pic.crop_left = cut; pic.crop_right = cut
    else:
        cut = (1 - r_img / r_box) / 2; pic.crop_top = cut; pic.crop_bottom = cut
    return pic

def section_divider(p, photo, title_lines):
    """divider — ตาม template หน้า 7: รูป (5.92,0) 7.41×7.51 crop ล่าง 5.569% · ระนาบขาว flowChartManualInput
    (−0.05,0.05) 7.51×7.41 หมุน 90° flipH · หัวข้อ (0,2.98) 7.27 40B กลาง · ไม่มี footer
    `photo` = รูปใน tsg_assets · ไม่ระบุ/ไม่มีไฟล์ = รูปของ template (tpl_divider_1.jpg)"""
    s = blank(p, "plain")
    path = os.path.join(ASSET, photo) if photo and os.path.exists(os.path.join(ASSET, photo)) else os.path.join(ASSET, "tpl_divider_1.jpg")
    if os.path.basename(path) == "tpl_divider_1.jpg":
        pic = s.shapes.add_picture(path, Inches(5.92), Inches(0), Inches(7.41), Inches(7.51)); pic.crop_bottom = 0.05569
    else:
        _cover_pic(s, path, 5.92, 0, 7.41, 7.5)
    pan = rect(s, -0.05, 0.05, 7.51, 7.41, fill=WHITE, shape=MSO_SHAPE.FLOWCHART_MANUAL_INPUT)
    xf = pan._element.spPr.find(qn('a:xfrm')); xf.set('rot', '5400000'); xf.set('flipH', '1')
    n = len(title_lines)
    h = 0.77 * n
    runs = [[(t, {"sz": fit_one_line(t, 7.07, 40, 24), "b": True, "c": GREEN})] for t in title_lines]
    text(s, 0.0, 2.98 + 0.385 - h / 2, 7.27, h, runs, align=PP_ALIGN.CENTER, sa=0, tpl=True)
    return s

def agenda_slide(p, page, title, subtitle, items):
    """Agenda R01 — ลิสต์เลขสีเขียว ไม่มีวงกลมส้ม · items = [(หัวข้อ, บรรทัดรอง)]"""
    s = blank(p)
    head(s, title, subtitle)
    yy = 1.93
    for i, (t1, t2) in enumerate(items):
        text(s, 1.56, yy, 11.0, 0.42, [[(f"{i + 1}.   {t1}", {"sz": 16, "c": GREEN})]], tpl=True)   # template: 16 ไม่หนา
        if t2:
            text(s, 2.05, yy + 0.42, 10.5, 0.36, [[(t2, {"sz": 14, "c": GREY})]])
        yy += 0.92
    footer(s, page)
    return s

def closing_slide(p, page, motto="Before We Build Parts, We Build People", lines=()):
    """ปิด — ตาม template หน้า 5: layout มี footer · คำขวัญ (0.9,3.04) 11.54×0.71 36B กลาง · **ไม่มีเลขหน้า**"""
    s = blank(p)
    text(s, 0.9, 3.04, 11.54, 0.71, [[(motto, {"sz": fit_one_line(motto, 11.34, 36, 20), "b": True, "c": GREEN})]],
         align=PP_ALIGN.CENTER, tpl=True)
    for i, (t, c) in enumerate(lines):
        text(s, 0.9, 3.95 + i * 0.6, 11.54, 0.5, [[(t, {"sz": fit_one_line(t, 11.54, 22, 14), "b": True, "c": c})]], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    return s
