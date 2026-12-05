/* ══ ⚡ CFO Scope 2 — บิลค่าไฟ: กฎล้วน (ไม่มี React/DB · มีเทส __tests__/elecBill.test.mjs) ══
   2026-12-05 · คำสั่ง user "สแกนรูปบิลค่าไฟ และ OCR · เก็บข้อมูลหลัก · import, export" · loop smf01
   · คีย์จับบิล = เลขผู้ใช้ไฟฟ้า (CA) ผ่าน `normCa` ที่เดียว (ทะเบียน · OCR · นำเข้า ใช้ตัวเดียวกัน)
   · ผล OCR = "ร่าง" ให้คนตรวจ ห้ามบันทึกเอง · ช่องที่ AI อ่านไม่ได้ = ว่าง (ห้ามเดา 0)
   · คอลัมน์ Excel ชุดเดียว (`BILL_COLS`) ใช้ทั้งส่งออก · แม่แบบ · นำเข้า ⇒ ส่งออกแล้วนำเข้ากลับได้ตรงกัน */

/** เลข CA: ตัดช่องว่าง/ขีด/จุด · ว่าง = null */
export const normCa = (v) => {
  const s = String(v ?? '').replace(/[\s\-.]/g, '').toUpperCase();
  return s || null;
};

/** 'YYYY-MM' | 'YYYY-MM-DD' | เลข serial Excel → 'YYYY-MM-01' · ปี พ.ศ. (> 2400) แปลงเป็น ค.ศ. · ผิดรูป = null */
export function monthOf(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') { const d = serialDay(v); return d ? `${d.slice(0, 7)}-01` : null; }
  const m = /^(\d{4})[-/](\d{1,2})/.exec(String(v).trim());
  if (!m) return null;
  let y = Number(m[1]); const mo = Number(m[2]);
  if (y > 2400) y -= 543;
  if (mo < 1 || mo > 12 || y < 2000 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-01`;
}

const ymd = (y, mo, d) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/* เลขวันที่ของ Excel (serial · นับจาก 1899-12-30) → 'YYYY-MM-DD' ด้วยเลขคณิต UTC ล้วน (ไม่พึ่ง timezone เครื่อง) */
function serialDay(n) {
  if (!Number.isFinite(n) || n < 1 || n > 80000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** วันที่ → 'YYYY-MM-DD' (พ.ศ. → ค.ศ.) · เลข serial ของ Excel ได้ · วันไม่มีจริง/ผิดรูป = null */
export function dayOf(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return serialDay(v);
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim());
  if (!m) return null;
  let y = Number(m[1]); if (y > 2400) y -= 543;
  const mo = Number(m[2]), dd = Number(m[3]);
  const d = new Date(Date.UTC(y, mo - 1, dd));
  if (d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== dd) return null;
  return ymd(y, mo, dd);
}

/** ตัวเลขจากช่องกรอก/Excel: ว่าง = null · มีจุลภาคได้ · ไม่ใช่ตัวเลข = NaN (ให้ด่านจับ ห้ามเดา) */
export function numOf(v) {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : NaN;
}

/* ช่องของบิล (ฟอร์ม/Excel) — key = คอลัมน์ act08_elec_bill (ยกเว้น ca_no/month ที่แปลงก่อนเขียน) */
export const BILL_COLS = [
  { key: 'ca_no',        head: 'เลขผู้ใช้ไฟ (CA)', required: true },
  { key: 'month',        head: 'เดือน (YYYY-MM)',  required: true },
  { key: 'kwh',          head: 'หน่วยรวม (kWh)',   required: true, num: true },
  { key: 'kwh_on_peak',  head: 'On Peak (kWh)',    num: true },
  { key: 'kwh_off_peak', head: 'Off Peak (kWh)',   num: true },
  { key: 'kw_demand',    head: 'Demand (kW)',      num: true },
  { key: 'ft_rate',      head: 'Ft (บาท/หน่วย)',   num: true, signed: true },
  { key: 'amount',       head: 'ยอดเงิน (บาท)',     num: true },
  { key: 'period_start', head: 'รอบบิลเริ่ม (YYYY-MM-DD)', date: true },
  { key: 'period_end',   head: 'รอบบิลสิ้นสุด (YYYY-MM-DD)', date: true },
  { key: 'invoice_no',   head: 'เลขที่ใบแจ้งหนี้' },
  { key: 'remark',       head: 'หมายเหตุ' },
];

/** ตรวจค่าบิล 1 ใบ (ฟอร์ม/แถวนำเข้า) → { row, error } · row = พร้อมเขียน (ยังไม่มี meter_id) */
export function checkBill(v) {
  const ca = normCa(v.ca_no);
  if (!ca) return { error: 'ไม่มีเลขผู้ใช้ไฟ (CA)' };
  const month = monthOf(v.month);
  if (!month) return { error: 'เดือนไม่ถูกต้อง (YYYY-MM)' };
  const row = { ca_no: ca, month };
  for (const c of BILL_COLS) {
    if (c.num) {
      const n = numOf(v[c.key]);
      if (Number.isNaN(n)) return { error: `${c.head} ไม่ใช่ตัวเลข` };
      if (n != null && n < 0 && !c.signed) return { error: `${c.head} ติดลบไม่ได้` };
      if (c.required && n == null) return { error: `ใส่ ${c.head}` };
      row[c.key] = n;
    } else if (c.date) {
      const raw = v[c.key];
      const d = dayOf(raw);
      if (raw != null && String(raw).trim() !== '' && !d) return { error: `${c.head} ไม่ถูกต้อง` };
      row[c.key] = d;
    } else if (c.key !== 'ca_no' && c.key !== 'month') {
      const s = String(v[c.key] ?? '').trim();
      row[c.key] = s || null;
    }
  }
  if (row.period_start && row.period_end && row.period_end < row.period_start) return { error: 'รอบบิลสิ้นสุดก่อนวันเริ่ม' };
  const parts = (row.kwh_on_peak ?? 0) + (row.kwh_off_peak ?? 0);
  const warn = row.kwh_on_peak != null && row.kwh_off_peak != null && Math.abs(parts - row.kwh) > 1
    ? `On Peak + Off Peak (${parts}) ไม่เท่าหน่วยรวม (${row.kwh})` : null;
  return { row, warn };
}

/** ผล OCR → ค่าในฟอร์ม (สตริง) + ข้อสังเกต · เดือนอ่านไม่ได้ = ใช้เดือนที่เลือกอยู่ (บอกในข้อสังเกต) */
export function ocrToForm(f, { meters = [], fallbackMonth }) {
  const notes = [];
  if (!f || f.is_bill === false) return { value: null, notes: ['รูปนี้ไม่ใช่บิลค่าไฟ'] };
  const s = (v) => (v == null ? '' : String(v));
  const ca = normCa(f.ca_no);
  const meter = (ca && meters.find(m => m.ca_no === ca)) || null;
  if (!ca) notes.push('อ่านเลขผู้ใช้ไฟ (CA) ไม่ได้ — เลือกมิเตอร์เอง');
  else if (!meter) notes.push(`เลข CA ${ca} ยังไม่อยู่ในทะเบียนมิเตอร์ — เพิ่มที่ Setting → มิเตอร์ไฟฟ้า ก่อน`);
  let month = monthOf(f.bill_month);
  if (!month) { month = fallbackMonth; notes.push('อ่านเดือนของบิลไม่ได้ — ใช้เดือนที่เลือกอยู่ ตรวจอีกครั้ง'); }
  if (f.kwh == null) notes.push('อ่านหน่วยรวม (kWh) ไม่ได้ — กรอกเอง');
  if (f.notes) notes.push(`AI: ${f.notes}`);
  return {
    meter,
    notes,
    value: {
      ca_no: ca || '', month: month ? month.slice(0, 7) : '',
      kwh: s(f.kwh), kwh_on_peak: s(f.kwh_on_peak), kwh_off_peak: s(f.kwh_off_peak), kw_demand: s(f.kw_demand),
      ft_rate: s(f.ft_rate), amount: s(f.amount), period_start: s(f.period_start), period_end: s(f.period_end),
      invoice_no: s(f.invoice_no), remark: '',
    },
  };
}

/** แถว Excel (ชีทแรก · แถวหัว = BILL_COLS.head) → { rows, errors } · จับหัวด้วยชื่อ (สลับลำดับคอลัมน์ได้)
 *  · CA ที่ไม่อยู่ในทะเบียน = error รายแถว (ห้ามสร้างมิเตอร์เองเงียบๆ) · ซ้ำ CA+เดือนในไฟล์เดียว = error */
export function parseImport(matrix, meters) {
  const errors = [];
  const hi = matrix.findIndex(r => (r || []).some(c => String(c).trim() === BILL_COLS[0].head));
  if (hi < 0) return { rows: [], errors: [`ไม่พบหัวคอลัมน์ "${BILL_COLS[0].head}" — ใช้แม่แบบจากปุ่มดาวน์โหลด`] };
  const head = matrix[hi].map(c => String(c).trim());
  const idx = Object.fromEntries(BILL_COLS.map(c => [c.key, head.indexOf(c.head)]));
  const missing = BILL_COLS.filter(c => c.required && idx[c.key] < 0).map(c => c.head);
  if (missing.length) return { rows: [], errors: [`ไม่มีคอลัมน์: ${missing.join(', ')}`] };
  const byCa = new Map(meters.map(m => [m.ca_no, m]));
  const seen = new Set();
  const rows = [];
  matrix.slice(hi + 1).forEach((r, i) => {
    const line = hi + i + 2;
    if (!(r || []).some(c => String(c ?? '').trim() !== '')) return;
    const v = Object.fromEntries(BILL_COLS.map(c => [c.key, idx[c.key] >= 0 ? r[idx[c.key]] : '']));
    const { row, error } = checkBill(v);
    if (error) { errors.push(`แถว ${line}: ${error}`); return; }
    const m = byCa.get(row.ca_no);
    if (!m) { errors.push(`แถว ${line}: CA ${row.ca_no} ไม่อยู่ในทะเบียนมิเตอร์`); return; }
    const k = `${m.id}|${row.month}`;
    if (seen.has(k)) { errors.push(`แถว ${line}: CA ${row.ca_no} เดือน ${row.month.slice(0, 7)} ซ้ำในไฟล์`); return; }
    seen.add(k);
    const out = { ...row, meter_id: m.id, source: 'IMPORT' };
    delete out.ca_no;
    rows.push(out);
  });
  return { rows, errors };
}

/** บิล → แถว Excel (ลำดับ BILL_COLS) */
export function billToCells(b, meter) {
  return BILL_COLS.map(c => {
    if (c.key === 'ca_no') return meter?.ca_no ?? '';
    if (c.key === 'month') return String(b.month || '').slice(0, 7);
    const v = b[c.key];
    return v == null ? '' : c.num ? Number(v) : String(v);
  });
}

/** kWh รวมจากบิลต่อกิจกรรม (เฉพาะมิเตอร์ที่ผูกกิจกรรม) → Map<activity_id, { kwh, n, posted }>
 *  posted = ทุกใบลงแล้ว และไม่มีใบไหนแก้หลังลง (updated_at > posted_at) */
export function sumByActivity(bills, meters) {
  const act = new Map(meters.map(m => [m.id, m.activity_id]));
  const out = new Map();
  for (const b of bills) {
    const a = act.get(b.meter_id);
    if (!a) continue;
    const cur = out.get(a) || { kwh: 0, n: 0, posted: true };
    cur.kwh += Number(b.kwh) || 0;
    cur.n += 1;
    if (!b.posted_at || (b.updated_at && b.updated_at > b.posted_at)) cur.posted = false;
    out.set(a, cur);
  }
  return out;
}
