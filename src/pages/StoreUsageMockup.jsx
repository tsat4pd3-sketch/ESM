import { useMemo, useState } from 'react';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import { toast } from '../components/Toast';
import useTabParam from '../utils/useTabParam';
import { getWorkDate, addDaysStr } from '../utils/workDate';
import { monthsShort, yearDisplay } from '../utils/dateFormat';
import { tr } from '../utils/i18n';
import { bookingWindow, suggestOrderQty, lineValue, topUpQty, usageLineState, budgetState } from '../utils/storeUsage';
import Icon from '../components/Icon';

/* ══ 📦 Store Usage — MOCKUP ใบจองใช้ล่วงหน้า 1 เดือน (2026-12-04 · คำสั่ง user) ══════════════════
   "หน่วยงานต้องจองล่วงหน้า 1 เดือน เพื่อให้ store usage สั่งของเข้ามาเติมสต็อกให้เหมาะสมกับความต้องการ"
   2 แท็บ = 2 ฝั่งของใบเดียวกัน:
     booking  — หน่วยงาน (1 ใบ = 1 Cost Center × 1 เดือน) กรอกยอดที่จะใช้ · เทียบยอดใช้จริงเฉลี่ย 3 เดือน
     summary  — สโตร์รวมยอดจองทุก CC → ต้องสั่ง = จองรวม + Min − คงคลัง − PR ค้างรับ (ปัดแพ็ค)
   สูตรทั้งหมดอยู่ `src/utils/storeUsage.js` (ตัวเดียวกับที่ระบบจริงจะใช้)
   ⚠️ ตัวอย่างหน้าจอ — **ไม่เขียน DB** · รายการ/CC/ราคา/ยอดเป็นข้อมูลสมมติ · ยังไม่มี route
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

const TABS = [
  { key: 'booking', label: 'ใบสั่ง Asset Usage (แผนก)' },
  { key: 'summary', label: 'รวมยอดจอง → สั่งซื้อ (สโตร์)' },
];

/* ทะเบียนตัวอย่าง — avg3 = ใช้จริงเฉลี่ย 3 เดือน (null = ยังไม่มีประวัติ) */
const ITEMS = [
  { code: 'CS-GLV-001', name: 'ถุงมือผ้าเคลือบยาง', cat: 'PPE', unit: 'คู่', price: 18, avg3: 240, stock: 310, onOrder: 0, min: 200, pack: 12, lt: 7 },
  { code: 'CS-GLV-004', name: 'ถุงมือกันบาด Level 5', cat: 'PPE', unit: 'คู่', price: 95, avg3: 60, stock: 22, onOrder: 48, min: 40, pack: 12, lt: 21 },
  { code: 'CS-SLV-002', name: 'ปลอกแขนกันบาด', cat: 'PPE', unit: 'ชิ้น', price: 65, avg3: 30, stock: 41, onOrder: 0, min: 20, pack: 10, lt: 21 },
  { code: 'CS-EAR-001', name: 'ที่อุดหูโฟม', cat: 'PPE', unit: 'คู่', price: 4, avg3: 400, stock: 1200, onOrder: 0, min: 300, pack: 200, lt: 14 },
  { code: 'CS-DSC-010', name: 'ใบเจียร 4 นิ้ว', cat: 'งานขัด/เจียร', unit: 'ใบ', price: 22, avg3: 150, stock: 90, onOrder: 0, min: 100, pack: 25, lt: 10 },
  { code: 'CS-TAP-003', name: 'เทปผ้า 2 นิ้ว', cat: 'บรรจุ/ติดป้าย', unit: 'ม้วน', price: 35, avg3: 25, stock: 60, onOrder: 0, min: 20, pack: 6, lt: 7 },
  { code: 'CS-OIL-002', name: 'น้ำมันกันสนิม (สเปรย์)', cat: 'เคมี/น้ำมัน', unit: 'กระป๋อง', price: 120, avg3: 12, stock: 8, onOrder: 0, min: 10, pack: 12, lt: 14 },
  { code: 'CS-MRK-001', name: 'ปากกาเพ้นท์มาร์คเกอร์', cat: 'บรรจุ/ติดป้าย', unit: 'ด้าม', price: null, avg3: null, stock: 0, onOrder: 0, min: 0, pack: 1, lt: 7 },
];

/* CC ตัวอย่าง (ระบบจริงเลือกผ่าน CostCenterSelect) — booked: ยอดจองของแต่ละ CC ต่อรายการ · null = CC ยังไม่ส่งใบจอง */
const CCS = [
  { cc: '5101', name: 'PD1 · Press Line A', booked: { 'CS-GLV-001': 120, 'CS-GLV-004': 40, 'CS-SLV-002': 15, 'CS-EAR-001': 200, 'CS-TAP-003': 10 } },
  { cc: '5102', name: 'PD1 · Press Line B', booked: { 'CS-GLV-001': 90, 'CS-GLV-004': 30, 'CS-EAR-001': 150, 'CS-DSC-010': 20 } },
  { cc: '5201', name: 'PD2 · Welding', booked: { 'CS-GLV-001': 60, 'CS-DSC-010': 160, 'CS-OIL-002': 12 } },
  { cc: '5301', name: 'PD3 · Assembly', booked: null },
  { cc: '6101', name: 'QA', booked: { 'CS-GLV-001': 10, 'CS-MRK-001': 30 } },
  { cc: '7101', name: 'Store', booked: null },
];

/* ใบตัวอย่าง = ถอดแบบจากใบจริง "รายการสั่งซื้อ Asset Usage" (JIG Maintenance ธ.ค. 2569 · user ส่งรูป 04/12)
   onHand = คงเหลือสิ้นเดือนก่อน (แผนกถือของเอง) · use = ใช้งาน/เดือน (null = "ตามหน้างาน") · isNew = เพิ่มใหม่ใน Usage */
const FORM = [
  { mat: '70016717', name: 'CABLE TIE 12" CT-310-48 "BANDEX"', eun: 'PC', price: 1.2, max: 300, min: 100, onHand: -300, use: null, q: '400' },
  { mat: '70058955', name: 'ดอกสว่าน 6.8 MM.', eun: 'PC', price: 59, max: 3, min: 1, onHand: 1, use: 2, q: '2' },
  { mat: '70000157', name: 'ดอกสว่านก้านกลม 3.5 มม.', eun: 'PC', price: 22, max: 3, min: 1, onHand: 1, use: 2, q: '2' },
  { mat: '70001614', name: 'ถ่าน ALKALINE 1.5V. (SIZE AA/ก้อนเล็ก)', eun: 'PC', price: 13.5, max: 8, min: 2, onHand: 2, use: 4, q: '4' },
  { mat: '70001333', name: 'สเปรย์หล่อลื่น 110Z/311G WD40', eun: 'CAN', price: 165, max: 3, min: 1, onHand: 4, use: null, q: '6' },
  { mat: '70001294', name: 'สีสเปรย์ สีดำ (400CC./กป.)', eun: 'CAN', price: 45, max: 3, min: 1, onHand: 3, use: null, q: '2' },
  { mat: '70001295', name: 'สีสเปรย์ สีแดง (400CC./กป.)', eun: 'CAN', price: 45, max: 3, min: 1, onHand: 4, use: null, q: '2' },
  { mat: '70066735', name: 'DRILL CHUCK A44775 449-8488 "MAKITA"', eun: 'PC', price: 810, max: 1, min: 0, onHand: 0, use: 1, q: '1', isNew: true },
];
const BUDGET = 10000;
const SIGNERS = ['ผู้จอง', 'หัวหน้าแผนก', 'ผู้จัดการแผนก', 'ผู้จัดการทั่วไป'];

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 14, boxShadow: 'var(--shadow-sm)' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: 'var(--muted)', fontWeight: 700, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '7px 10px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const btn = (primary) => ({ padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: 'pointer',
  background: primary ? 'var(--accent)' : 'var(--bg2)', color: primary ? 'var(--accent-ink)' : 'var(--text)',
  border: primary ? 'none' : '1px solid var(--border2)' });
const chip = (c) => ({ display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700,
  background: `var(--${c}-dim)`, color: `var(--${c})`, border: `1px solid var(--${c}-line)`, whiteSpace: 'nowrap' });

const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const baht = (n) => (n == null ? 'ยังไม่มีราคา' : `${Math.round(n).toLocaleString('en-US')} ฿`);
const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return `${monthsShort()[m - 1]} ${yearDisplay(y)}`; };
const dateLabel = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${monthsShort()[m - 1]} ${yearDisplay(y)}`; };

const LINE_FLAG = {
  over_max: { c: 'amber', t: (r) => `คงเหลือหลังรับ ${fmt(r.after)} เกิน MAX ${fmt(r.max)} — ใส่เหตุผล` },
  under_min: { c: 'blue', t: (r) => `หลังรับยังต่ำกว่า MIN ${fmt(r.min)}` },
};
const BUDGET_C = { ok: 'green', near: 'amber', over: 'red', no_budget: 'blue' };

function BookingTab({ win }) {
  const [qty, setQty] = useState(() => Object.fromEntries(FORM.map(r => [r.mat, r.q])));
  const [note, setNote] = useState({ '70001333': 'ใช้ทำความสะอาดจิ๊กประจำปี', '70066735': 'เพิ่มใหม่ใน Usage JIG' });
  const [step, setStep] = useState(0);   // จำนวนช่องที่เซ็นแล้ว (ตัวอย่าง)
  const rows = FORM.map(r => {
    const q = qty[r.mat] ?? '';
    const st = usageLineState({ max: r.max, min: r.min, onHand: r.onHand, qty: q });
    return { ...r, q, after: st.after, flag: st.flag, suggest: topUpQty({ max: r.max, onHand: r.onHand }) };
  });
  const filled = rows.filter(r => Number(r.q) > 0);
  const total = filled.reduce((s, r) => s + (lineValue(r.q, r.price) || 0), 0);
  const bud = budgetState(total, BUDGET);
  const needReason = rows.filter(r => r.flag === 'over_max' && !note[r.mat]?.trim());
  const locked = step > 0;
  const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ ...card, display: 'flex', gap: 22, flexWrap: 'wrap', alignItems: 'center' }}>
        <div><div style={{ fontSize: 12, color: 'var(--muted)' }}>รายการสั่งซื้อ Asset Usage ประจำเดือน</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{monthLabel(win.month)}</div></div>
        <div><div style={{ fontSize: 12, color: 'var(--muted)' }}>หน่วยงาน / Cost Center</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>2140562300 · JIG Maintenance</div></div>
        <div><div style={{ fontSize: 12, color: 'var(--muted)' }}>Cost Element · MvT</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>64211010 วัสดุสิ้นเปลืองใช้ไป-โรงงาน · 907</div></div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <span style={chip(step >= 4 ? 'green' : locked ? 'blue' : 'amber')}>
            {step >= 4 ? 'อนุมัติครบ — รอสโตร์เปิด Reservation' : locked ? `รอ${SIGNERS[step]}เซ็น` : 'ร่าง — ยังไม่ส่ง'}</span>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            ปิดรับจอง {dateLabel(win.deadline)} · {win.daysLeft > 0 ? `อีก ${win.daysLeft} วัน` : 'วันนี้วันสุดท้าย'}</div>
        </div>
      </div>

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 15 }}>รายการ</b>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>คงเหลือ = ยอดนับของแผนกสิ้นเดือนก่อน · ระบบเสนอจำนวนให้เติมถึง MAX แก้ได้</span>
          <span style={{ flex: 1 }} />
          <button style={btn(false)} disabled={locked} onClick={() => setQty(Object.fromEntries(rows.map(r => [r.mat, r.suggest == null ? r.q : String(r.suggest)])))}>↻ ใช้จำนวนที่ระบบเสนอ</button>
          <button style={btn(false)} disabled={locked} onClick={() => toast.info('ตัวอย่าง: เลือกรายการจากทะเบียน Asset Usage (เลข Material SAP)')}>＋ เพิ่มรายการ</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Itm</th><th style={th}>Material</th><th style={th}>Material Description</th>
              <th style={{ ...th, textAlign: 'right' }}>MAX</th><th style={{ ...th, textAlign: 'right' }}>MIN</th>
              <th style={{ ...th, textAlign: 'right' }}>คงเหลือ {monthsShort()[Number(win.month.slice(5)) === 1 ? 11 : Number(win.month.slice(5)) - 2]}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('ใช้งาน/เดือน')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนสั่ง')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือหลังรับ')}</th>
              <th style={th}>EUn</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('ราคา/หน่วย')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('ราคารวม')}</th>
              <th style={th}>{tr('หมายเหตุ')}</th>
            </tr></thead>
            <tbody>{rows.map((r, i) => {
              const f = r.flag && LINE_FLAG[r.flag];
              return (
                <tr key={r.mat}>
                  <td style={{ ...td, color: 'var(--muted)' }}>{i + 1}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono, monospace)', fontSize: 12 }}>{r.mat}</td>
                  <td style={td}>{r.name} {r.isNew && <span style={chip('blue')}>ใหม่</span>}</td>
                  <td style={num}>{fmt(r.max)}</td>
                  <td style={num}>{fmt(r.min)}</td>
                  <td style={{ ...num, color: r.onHand < 0 ? 'var(--red)' : undefined }}>{fmt(r.onHand)}</td>
                  <td style={{ ...num, color: 'var(--muted)' }}>{r.use == null ? 'ตามหน้างาน' : fmt(r.use)}</td>
                  <td style={num}>
                    <input value={r.q} inputMode="numeric" disabled={locked}
                      onChange={e => setQty(q => ({ ...q, [r.mat]: e.target.value.replace(/[^\d]/g, '') }))}
                      style={{ width: 70, textAlign: 'right', padding: '5px 8px', borderRadius: 8, fontSize: 13,
                        border: `1px solid ${f ? `var(--${f.c}-line)` : 'var(--border2)'}`, background: 'var(--bg2)', color: 'var(--text)' }} />
                    {r.suggest != null && String(r.suggest) !== String(r.q) && <div style={{ fontSize: 11, color: 'var(--muted)' }}>เสนอ {fmt(r.suggest)}</div>}
                  </td>
                  <td style={{ ...num, fontWeight: 700 }}>{fmt(r.after)}</td>
                  <td style={td}>{r.eun}</td>
                  <td style={num}>{money(r.price)}</td>
                  <td style={num}>{Number(r.q) > 0 ? money(lineValue(r.q, r.price)) : '—'}</td>
                  <td style={{ ...td, minWidth: 220 }}>
                    {f && <div style={{ ...chip(f.c), marginBottom: r.flag === 'over_max' ? 4 : 0 }}>{f.t(r)}</div>}
                    {(r.flag === 'over_max' || note[r.mat]) && (
                      <input value={note[r.mat] || ''} disabled={locked} placeholder={tr('หมายเหตุ / เหตุผล')}
                        onChange={e => setNote(n => ({ ...n, [r.mat]: e.target.value }))}
                        style={{ width: '100%', padding: '5px 8px', borderRadius: 8, fontSize: 12, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)' }} />
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 14 }}>รวม <b>{filled.length}</b> รายการ · <b>{money(total)} ฿</b></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 320 }}>
            <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>งบเดือนนี้ {money(BUDGET)} ฿</span>
            <div style={{ flex: 1, height: 10, borderRadius: 999, background: 'var(--bg3)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(100, (bud.pct || 0) * 100)}%`, height: '100%', background: `var(--${BUDGET_C[bud.state]})` }} />
            </div>
            <span style={chip(BUDGET_C[bud.state])}>{bud.pct == null ? 'ยังไม่ตั้งงบ' : `ใช้ ${Math.round(bud.pct * 100)}% ของงบ`}</span>
          </div>
          <span style={{ flex: 1 }} />
          {needReason.length > 0 && !locked && <span style={chip('amber')}>ใส่เหตุผลอีก {needReason.length} รายการก่อนส่ง</span>}
          <button style={btn(false)} disabled={locked} onClick={() => toast.success('ตัวอย่าง: บันทึกร่างแล้ว')}>บันทึกร่าง</button>
          <button style={{ ...btn(true), opacity: needReason.length || locked ? 0.5 : 1 }} disabled={!!needReason.length || locked}
            onClick={() => { setStep(1); toast.success('ตัวอย่าง: ส่งเข้าสายเซ็นแล้ว'); }}>ส่งเข้าสายเซ็น</button>
        </div>
      </div>

      <div style={{ ...card, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12, alignContent: 'start' }}>
        {SIGNERS.map((s, i) => {
          const done = i < step; const now = i === step && locked;
          return (
            <div key={s} style={{ border: `1px solid ${done ? 'var(--green-line)' : now ? 'var(--blue-line)' : 'var(--border)'}`, borderRadius: 10, padding: 10, textAlign: 'center',
              background: done ? 'var(--green-dim)' : now ? 'var(--blue-dim)' : 'transparent' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{s}</div>
              <div style={{ fontSize: 14, fontWeight: 700, margin: '6px 0' }}>{done ? '✓ เซ็นแล้ว' : now ? 'รอเซ็น' : '—'}</div>
              {now && i > 0 && <button style={{ ...btn(true), padding: '4px 12px' }} onClick={() => setStep(x => x + 1)}>อนุมัติ (ตัวอย่าง)</button>}
            </div>
          );
        })}
        <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--muted)' }}>
          สายเซ็นวิ่งผ่าน e-Workflow (แจ้งเตือนในแอปทีละขั้น) · อนุมัติครบแล้ว สโตร์เปิด Reservation ใน SAP แล้วกรอกเลข Reserv.No. กลับเข้าใบนี้
        </div>
      </div>
    </div>
  );
}

function SummaryTab({ win }) {
  const booked = useMemo(() => {
    const m = {};
    for (const c of CCS) for (const [k, v] of Object.entries(c.booked || {})) { m[k] = m[k] || { qty: 0, ccs: 0 }; m[k].qty += v; m[k].ccs += 1; }
    return m;
  }, []);
  const notBooked = CCS.filter(c => !c.booked);
  const today = getWorkDate();
  const monthStart = `${win.month}-01`;
  const rows = ITEMS.map(it => {
    const b = booked[it.code] || { qty: 0, ccs: 0 };
    const order = suggestOrderQty({ booked: b.qty, minQty: it.min, stock: it.stock, onOrder: it.onOrder, packQty: it.pack });
    const orderBy = addDaysStr(monthStart, -it.lt);
    return { ...it, b, order, orderBy, late: orderBy && orderBy < today };
  });
  const toOrder = rows.filter(r => r.order > 0);
  const value = toOrder.reduce((s, r) => s + (lineValue(r.order, r.price) || 0), 0);

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12, alignContent: 'start' }}>
        {[
          ['เดือนที่รวมยอด', monthLabel(win.month), `ปิดรับจอง ${dateLabel(win.deadline)}`],
          ['CC ที่ส่งใบจองแล้ว', `${CCS.length - notBooked.length} / ${CCS.length}`, notBooked.length ? `ยังไม่ส่ง: ${notBooked.map(c => c.cc).join(', ')}` : 'ครบทุก CC'],
          ['รายการที่ต้องสั่ง', `${toOrder.length} รายการ`, `จากทั้งหมด ${ITEMS.length} รายการในทะเบียน`],
          ['มูลค่าที่ต้องสั่ง', `${fmt(Math.round(value))} ฿`, rows.some(r => r.order > 0 && r.price == null) ? 'ไม่รวมรายการที่ยังไม่มีราคา' : 'คิดจากราคาในทะเบียน'],
        ].map(([a, b, c]) => (
          <div key={a} style={card}><div style={{ fontSize: 12, color: 'var(--muted)' }}>{a}</div>
            <div style={{ fontSize: 20, fontWeight: 800, margin: '2px 0' }}>{b}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{c}</div></div>
        ))}
      </div>

      {notBooked.length > 0 && (
        <div style={{ ...card, background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', fontSize: 13 }}>
          ⚠️ <b>{notBooked.length} CC ยังไม่ส่งใบจอง</b> ({notBooked.map(c => `${c.cc} ${c.name}`).join(' · ')})
          — ยอดจองรวมด้านล่าง<b>ยังไม่นับ</b> CC เหล่านี้ · ระบบไม่เดายอดแทน ให้ตามจองหรือสั่งเผื่อเอง
          <button style={{ ...btn(false), marginLeft: 10, padding: '4px 10px' }} onClick={() => toast.info('ตัวอย่าง: ส่งแจ้งเตือนในแอปถึงหัวหน้า CC ที่ยังไม่จอง')}><Icon glyph="🔔" size="1em" /> แจ้งเตือน CC ที่ยังไม่จอง</button>
        </div>
      )}

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <b style={{ fontSize: 15 }}>ยอดจองรวม เทียบคงคลัง</b>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>ต้องสั่ง = จองรวม + Min − คงคลัง − PR ค้างรับ (ปัดขึ้นตามแพ็ค)</span>
          <span style={{ flex: 1 }} />
          <button style={btn(true)} onClick={() => toast.success(`ตัวอย่าง: สร้างใบขอซื้อ ${toOrder.length} รายการ`)}><Icon glyph="🛒" size="1em" /> สร้างใบขอซื้อ (PR) {toOrder.length} รายการ</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('รายการ')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('จองรวม')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('จาก CC')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('ใช้จริงเฉลี่ย')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('คงคลัง')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('PR ค้างรับ')}</th>
              <th style={{ ...th, textAlign: 'right' }}>Min</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('ต้องสั่ง')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่า')}</th>
              <th style={th}>{tr('สั่งภายใน (LT)')}</th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.code} style={{ opacity: r.order > 0 ? 1 : 0.6 }}>
                <td style={td}><div style={{ fontWeight: 600 }}>{r.name} {r.cat === 'PPE' && <span style={chip('green')}>PPE</span>}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.code} · {r.unit} · แพ็คละ {r.pack}</div></td>
                <td style={{ ...num, fontWeight: 700 }}>{fmt(r.b.qty)}</td>
                <td style={num}>{r.b.ccs}</td>
                <td style={{ ...num, color: 'var(--muted)' }}>{r.avg3 == null ? 'ไม่มีประวัติ' : fmt(r.avg3)}</td>
                <td style={num}>{fmt(r.stock)}</td>
                <td style={num}>{r.onOrder ? fmt(r.onOrder) : '—'}</td>
                <td style={num}>{fmt(r.min)}</td>
                <td style={num}>{r.order > 0 ? <span style={{ ...chip('red'), fontSize: 13 }}>{fmt(r.order)}</span> : <span style={chip('green')}>พอ</span>}</td>
                <td style={num}>{r.order > 0 ? baht(lineValue(r.order, r.price)) : '—'}</td>
                <td style={td}>{r.order > 0
                  ? <span style={chip(r.late ? 'red' : 'blue')}>{r.late ? `เลยกำหนด · ` : ''}{dateLabel(r.orderBy)} ({r.lt} วัน)</span>
                  : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function StoreUsageMockup() {
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), 'booking');
  const win = bookingWindow(getWorkDate());
  return (
    <Page>
      <PageHeader title={tr('Asset Usage — วัสดุสิ้นเปลือง + PPE')} icon="📦"
        sub={<span><b style={{ color: 'var(--amber)' }}>MOCKUP</b> · ข้อมูลสมมติ ไม่บันทึกลงฐานข้อมูล</span>}
        tabs={TABS} tab={tab} onTab={setTab} />
      {tab === 'booking' ? <BookingTab win={win} /> : <SummaryTab win={win} />}
    </Page>
  );
}
