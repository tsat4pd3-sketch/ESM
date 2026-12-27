/* 📦 ของกลางของหน้า /heijunka (แยกจาก `src/pages/HeijunkaKanban.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { matColor } from '../../utils/matPrefix';
import { ALL } from '../../utils/filterLabels';
import { STALE_DAYS } from '../../utils/pullAccumulator';
import { storeBtn } from '../../utils/storeUi';
import MatLabel from '../../components/MatLabel';
import PartCard from '../../components/PartCard';
import { RowTable } from '../../components/StatusZones';
import { tr } from '../../utils/i18n';
import { rawStage } from '../../utils/rawWithdrawStage';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ─── HEIJUNKA KANBAN — Subcomponent Part Demand ──────────────────────────
   แตกความต้องการพาร์ทย่อยจากแผนผลิตรายวัน (production_sessions + prod_orders)
   ผ่าน BOM (bom_items) → Store เห็นว่าแต่ละไลน์/กะ ต้องใช้พาร์ทอะไร เท่าไหร่
   และคิดเป็นกี่ Kanban (จาก kanban_standards.qty_per_kanban) */


export const card = {
  background: 'var(--card)', border: '1px solid var(--border)',
  borderRadius: 'var(--radius-lg)', padding: 16,
};
export const chip = (bg, color) => ({
  display: 'inline-block', fontSize: 11, fontWeight: 800, padding: '2px 8px',
  borderRadius: 10, background: bg, color, whiteSpace: 'nowrap',
});

/* 📊 กระโดดไปบอร์ด Heijunka จริงของไลน์ (หน้า Management — มุมเดียวกับที่ไลน์ผลิตเห็น:
   ใบงานบนไทม์ไลน์/สถานะสด/ดีเลย์/คาดเสร็จ) — ใช้บอร์ดตัวจริง ไม่ก๊อปมาซ้ำ (กัน drift)
   ผู้ใช้ที่ scope ไม่ถึงไลน์นั้น Management จะ fallback ไลน์แรกใน scope ตัวเองตามกติกาเดิม */
export function LineBoardLink({ line }) {
  const navigate = useNavigate();
  return (
    <button onClick={(e) => { e.stopPropagation(); navigate(`/management?line=${encodeURIComponent(line)}&view=heijunka`); }}
      title={tr('เปิดบอร์ด Heijunka ของไลน์นี้ (จอเดียวกับที่ไลน์ผลิตเห็น)')}
      style={{ padding: '2px 9px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 11, fontWeight: 700,
        background: 'var(--bg2-surf)', color: 'var(--text2)', border: '1px solid var(--border)', flexShrink: 0 }}>
      {tr("บอร์ดไลน์")}
    </button>
  );
}

/* ── 🚚 ไลน์ที่ไม่ใช้รอบ = "เบิกตอนไหนส่งตอนนั้น" (user ย้ำ 2026-09-07 · docs/STORE-PULL-LOOP-DESIGN.md §6.1)
   ⚠️ ห้ามเขียนว่า "ยังไม่ตั้งรอบ → ไปตั้ง" เหมือนงานยังทำไม่เสร็จ — โหมดนี้คือวิธีทำงานจริงของสโตร์ ไม่ใช่ของขาด
   บล็อกนี้ตอบ 2 อย่างที่สโตร์ต้องรู้ต่อไลน์: ใบที่ค้างอยู่ตอนนี้ (จากคิวเติม WIP) + ทางไปเลือกพาร์ทไปส่ง (Store Time Chart) */
const WIP_ST_SHORT = { pending: 'รอหยิบ', preparing: 'กำลังจัด', delivered: 'ส่งแล้ว รอไลน์รับ' };
export function OnDemandLineBlock({ lineName, lineMap, wipRequests = [], onGoChart, onGoQueue }) {
  const groupOf = (ln) => lineMap?.[ln]?.parent_line_name || ln;
  const tickets = wipRequests.filter(w => groupOf(w.line_name) === lineName);
  const byStatus = tickets.reduce((m, w) => { m[w.status] = (m[w.status] || 0) + 1; return m; }, {});
  const linkBtn = (label, fn) => (
    <button onClick={fn} style={{ background: 'none', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '4px 10px', cursor: 'pointer', fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', fontFamily: 'var(--font-body)' }}>{label}</button>
  );
  return (
    <div style={{ padding: '10px 14px', background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>{tr('ส่งตามคำขอ')}</span>
      <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('เบิกตอนไหนส่งตอนนั้น — ไลน์นี้ไม่ใช้รอบ')}</span>
      {tickets.length
        ? <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--blue)' }}>
            {tr("ใบค้าง")} {tickets.length} · {Object.entries(byStatus).map(([s, n]) => `${WIP_ST_SHORT[s] || s} ${n}`).join(' · ')}
          </span>
        : <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('ยังไม่มีใบส่งค้าง')}</span>}
      <span style={{ flex: 1 }} />
      {onGoChart && linkBtn(tr("☑ เลือกพาร์ทไปส่ง → Store Time Chart"), onGoChart)}
      {onGoQueue && linkBtn(tr("ใบเบิก-ส่งเข้าไลน์"), onGoQueue)}
    </div>
  );
}

/* การ์ด 1 ใบของตัวสะสม demand */
function AccCard({ a, fmt }) {
  const pct = a.pct == null ? null : Math.min(100, a.pct);
  const done = a.pct != null && a.pct >= 100;
  return (
    <div style={{ background: 'var(--bg2-surf)', border: `1px solid ${done ? 'var(--green-line)' : 'var(--border)'}`, borderRadius: 'var(--r-md)', padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontFamily: 'monospace', fontWeight: 800, color: matColor(a.child_mat_no), fontSize: 13 }}>{a.child_mat_no}</span>
        {/* ค้างนาน = สัญญาณว่าของไม่ไหลแล้ว ห้ามปล่อยให้ดูเหมือนแถวปกติ */}
        {a.stale && <span title={`${tr("ไม่ขยับเกิน")} ${STALE_DAYS} ${tr("วัน")}`} style={{ fontSize: 11, fontWeight: 800, color: 'var(--amber)' }}>⏳</span>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
        <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--text)' }}>{fmt(a.pending_qty)}</span>
        <span style={{ fontSize: 11, color: a.lot ? 'var(--muted)' : 'var(--amber)', fontWeight: a.lot ? 400 : 800 }}>
          {a.lot ? `/ ${fmt(a.lot)} ${tr("ล็อต")}` : tr("ยังไม่ตั้ง lot")}
        </span>
      </div>
      {a.lot && (
        <>
          <div style={{ height: 6, background: 'var(--bg3)', borderRadius: 'var(--r-xs)', overflow: 'hidden', marginTop: 6 }}>
            <div style={{ width: `${pct}%`, height: '100%', background: done ? 'var(--green)' : '#7c3aed' }} />
          </div>
          {/* บอก % ตรงๆ — แถบอย่างเดียวเทียบข้ามการ์ดด้วยสายตาไม่ได้ */}
          <div style={{ fontSize: 11, fontWeight: 700, color: done ? 'var(--green)' : 'var(--muted)', marginTop: 3 }}>
            {done ? `${tr("ครบล็อตแล้ว")} (${Math.round(a.pct)}%)` : `${Math.round(a.pct)}% ${tr("ของล็อต")}`}
          </div>
        </>
      )}
    </div>
  );
}

/* 3 กลุ่มของตัวสะสม demand — ยุบได้ แต่ **หัวกลุ่มบอกจำนวนเสมอ ห้ามซ่อนเงียบ** */
function AccGroup({ title, hint, color, rows, fmt, defaultOpen, cap = 0 }) {
  const [open, setOpen] = useState(defaultOpen);
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  /* เพดานการ์ด: โชว์ "ใกล้ครบที่สุด" ก่อน — ที่เหลือกดดูได้
     (เดิมเทกองทั้ง 98 ใบ = แผง ② ที่ต้องลงมือจริงหลุดใต้จอ)
     ⚠️ ปุ่มต้องบอกจำนวนที่เหลือเสมอ ห้ามตัดทิ้งเงียบ */
  const shown = cap > 0 && !all ? rows.slice(0, cap) : rows;
  const hidden = rows.length - shown.length;
  return (
    <div style={{ marginBottom: 12 }}>
      <button onClick={() => setOpen(o => !o)} className="tbtn"
        style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', background: 'transparent', border: 'none', padding: '4px 0', cursor: 'pointer', fontFamily: 'var(--font-body)' }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{open ? '▾' : '▸'}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color }}>{title}</span>
        <span style={{ fontSize: 12, fontWeight: 900, color }}>{rows.length}</span>
        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>{hint}</span>
      </button>
      {open && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, alignContent: 'start', marginTop: 8 }}>
          {shown.map(a => <AccCard key={a.child_mat_no} a={a} fmt={fmt} />)}
        </div>
      )}
      {open && hidden > 0 && (
        <button className="tbtn" onClick={() => setAll(true)}
          style={{ marginTop: 8, padding: '5px 12px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 800, cursor: 'pointer', background: 'var(--bg2-surf)', color: 'var(--text2)', border: '1px solid var(--border)', fontFamily: 'var(--font-body)' }}>
          {tr('ดูอีก')} {hidden} {tr('รายการที่เหลือ')}
        </button>
      )}
    </div>
  );
}

export function AccumulatorGroups({ groups, fmt }) {
  const { ready, waiting, noLot, staleCount } = groups;
  return (
    <>
      <AccGroup defaultOpen rows={ready} fmt={fmt} color="var(--green)"
        title={tr('🟢 ครบล็อตแล้ว — ออกใบสั่งผลิตได้')} hint={tr('ระบบจะออกใบให้เองรอบถัดไปที่ demand เข้า')} />
      <AccGroup defaultOpen rows={waiting} fmt={fmt} color="#7c3aed" cap={12}
        title={tr('🟣 กำลังสะสม')} hint={tr('เรียงตาม % ของล็อต — ใกล้ครบอยู่บนสุด')} />
      {/* ยังไม่ตั้ง lot = **ไม่มีวันครบ ไม่มีวันออกใบ** — เป็นงานตั้งค่า ไม่ใช่งานรอ
          ยุบไว้เพราะไม่ใช่งานประจำวันของสโตร์ แต่หัวกลุ่มยังบอกจำนวน + ทางแก้เสมอ */}
      <AccGroup rows={noLot} fmt={fmt} color="var(--amber)" defaultOpen={false}
        title={tr('⚠️ ยังไม่ตั้งขนาดล็อต — สะสมไปก็ไม่ออกใบ')} hint={tr('ตั้ง lot ที่ /products แท็บ Kanban Std ก่อน')} />
      {staleCount > 0 && (
        <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 700 }}>
          ⏳ {staleCount} {tr('รายการไม่ขยับเกิน')} {STALE_DAYS} {tr("วัน — demand ค้างที่ของอาจไม่ไหลแล้ว")}
        </div>
      )}
    </>
  );
}

/* ─── Pull Board — ตัวสะสม demand + ใบสั่งผลิตล็อต + ใบเบิกวัตถุดิบ ───────────── */
/* 🗣️ คำบนการ์ดเขียนจาก **มุมสโตร์** — คนกดคือสโตร์ ไม่ใช่คนผลิต (02/10 · คำสั่ง user)
   เดิมเขียน "▶ เริ่มผลิต / ✔ ผลิตเสร็จ" ซึ่งเป็นมุมของไลน์ผลิต แต่หน้านี้บ้านจริงคือสโตร์
   (เมนู Logistic - Planning & Store) ⇒ หน้างานสโตร์งงว่า "เริ่มผลิต" คืออะไร เขาไม่ได้ผลิตงาน
   📊 หลักฐานว่าสับสนจริง: ตอนเจอปัญหามีใบค้างสถานะ "กำลังผลิต" 9 ใบ ตั้งแต่ 2 ก.ย.–1 ต.ค.
      = มีคนกดขั้นแรกแล้วไม่มีใครกดปิด
   ⚠️ สิ่งที่ปุ่มทำจริง (ดู `advanceLot`) — ขั้นที่ 2 **เติมสต็อก child เข้าสโตร์ + ตัดวัตถุดิบ
      ตามใบเบิก** ⇒ เป็นเหตุการณ์ของสโตร์เต็มตัว คำว่า "รับของเข้าสโตร์" จึงตรงกับของจริง
   🔴 ห้ามเปลี่ยนกลับไปใช้คำฝั่งผลิตโดยไม่ถาม user — ไลน์ผลิตเป็นคนทำของ แต่**สโตร์เป็นคนบันทึก** */
export const LOT_STATUS = {
  pending:   { label: 'รอปล่อยเข้าไลน์', color: 'var(--amber)', bg: 'var(--amber-dim)',  border: 'var(--amber-line)', next: 'producing', nextLabel: 'ปล่อยเข้าไลน์' },
  producing: { label: 'อยู่ที่ไลน์ผลิต',  color: 'var(--blue)', bg: 'var(--blue-dim)',  border: 'var(--blue-line)', next: 'done',      nextLabel: 'รับของเข้าสโตร์' },
  done:      { label: 'รับเข้าสโตร์แล้ว', color: 'var(--green)', bg: 'var(--green-dim)',   border: 'var(--green-line)', next: null,        nextLabel: null },
};
/* ── ⓪ ถึงจุดต้องปล่อยคัมบัง — สต็อก ≤ ขั้นต่ำ (2026-10-26 · feedback สโตร์) ──────────────
   สโตร์: *"ให้แสดงรายการที่สต็อกต่ำกว่าหรือเท่ากับค่า min เพื่อให้สโตร์ทราบถึงสถานะงานที่จะต้องปล่อยคัมบังเข้าไลน์"*
   🔴 จอนี้ **เสนออย่างเดียว ไม่สร้างใบให้เอง** (ระบบเสนอ คนตัดสิน) — ใบล็อตยังมาจากทางเดิมเท่านั้น
   🔴 กฎความซื่อสัตย์: อ่านยอดไม่ได้/ไม่ได้ตั้ง min/ไม่รู้ไลน์ **ต้องเขียนบนจอ ห้ามกลืนเป็น "ไม่มีอะไรต้องปล่อย"** */
export function ReleaseDueSection({ due, fmt }) {
  const sub = { fontSize: 11, color: 'var(--muted)' };
  if (due === null) return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', marginBottom: 6, fontFamily: 'var(--font-display)' }}>
        ⓪ <Icon glyph="📉" size="1em" /> {tr("ถึงจุดต้องปล่อยคัมบัง (สต็อก ≤ ขั้นต่ำ")})
      </div>
      <div style={sub}>{tr('กำลังอ่านยอดคงเหลือ… หรืออ่านไม่สำเร็จ —')} <b>{tr('ยังสรุปไม่ได้ว่าต้องปล่อยอะไรบ้าง')}</b> {tr('(ไม่ใช่ว่าไม่มี)')}</div>
    </div>
  );
  const { due: rows, alreadyQueued, unknown, noMin, noLine } = due;
  const note = [
    unknown.length ? `${unknown.length} พาร์ทไม่มีแถวสต็อก = เช็คไม่ได้ (ไม่ใช่ของหมด)` : null,
    noMin.length ? `${noMin.length} พาร์ทยังไม่ตั้งขั้นต่ำ = ระบบไม่เฝ้า` : null,
    noLine.length ? `${noLine.length} พาร์ทไม่รู้ว่าไลน์ไหนผลิต` : null,
    alreadyQueued.length ? `${alreadyQueued.length} พาร์ทถึงจุดแล้วแต่มีใบล็อตค้างอยู่` : null,
  ].filter(Boolean);
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', marginBottom: 6, fontFamily: 'var(--font-display)' }}>
        ⓪ <Icon glyph="📉" size="1em" /> {tr("ถึงจุดต้องปล่อยคัมบัง (สต็อก ≤ ขั้นต่ำ")}) <span style={{ color: 'var(--muted)', fontWeight: 600 }}>· {rows.length} {tr('พาร์ท')}</span>
      </div>
      {rows.length === 0 ? (
        <div style={sub}>{tr('ยังไม่มีพาร์ทไหนถึงขั้นต่ำ')}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: 10, alignContent: 'start' }}>
          {rows.map(r => {
            const out = r.have <= 0;
            return (
              <div key={r.mat_no} style={{ padding: '9px 11px', borderRadius: 'var(--r-md)',
                background: out ? 'var(--red-dim)' : 'var(--amber-dim)',
                border: `1px solid ${out ? 'var(--red-line)' : 'var(--amber-line)'}` }}>
                <MatLabel mat={r.mat_no} name={r.part_name} size={12.5} />
                <div style={{ fontSize: 11.5, color: out ? 'var(--red)' : 'var(--text2)', fontWeight: out ? 800 : 400, marginTop: 3 }}>
                  {tr("เหลือ")} {fmt(r.have)} {tr('/ ขั้นต่ำ')} {fmt(r.min)}{r.shortage > 0 ? ` · ${tr("ขาด")} ${fmt(r.shortage)}` : ''}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  {r.line_name ? <><Icon glyph="🏭" size="1em" /> {r.line_name} · </> : null}{<><Icon glyph="📍" size="1em" /> {tr('ยอดที่')}</>} {r.loc}
                  {r.suggestQty != null ? <> {tr('· เสนอปล่อย')} <b>{fmt(r.suggestQty)}</b></> : <> · <i>{tr('ยังไม่ตั้งสูงสุด/ขนาดล็อต')}</i></>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {note.length > 0 && <div style={{ ...sub, marginTop: 7, lineHeight: 1.7 }}>⚠️ {note.join(' · ')}</div>}
    </div>
  );
}

/* ─── Unified Store Board — ตู้ Kanban รวมของทุกสโตร์ ─────────────────────────
   หน้างานจริงมีหลายสโตร์แยกกัน แต่ละสโตร์มี "ของ" และ "ปลายทาง" ต่างกัน:
   🏭 Store FG (parent 100) → ไลน์ประกอบ · Store Child (200 ผลิตเอง) → ปล่อยเข้าไลน์ แล้วรับของกลับ
   🛒 จัดซื้อ (300/500 ซื้อ supplier) → รับเข้าสโตร์ · Rack Center (ภาชนะ+packaging) → ทุกไลน์
   ทุกสโตร์ใช้การ์ดหน้าตาเดียวกัน: สถานะ → ปลายทาง → ปุ่มขยับสถานะ ────────────── */
export const STORE_TABS = [
  /* 📋 27/12 ตารางรวมใบทุกชนิดของทิศนั้น — เฉพาะหน้า Store (opsStores) · /heijunka ยังดูรายตู้เหมือนเดิม */
  { key: 'all',      icon: '📋', label: 'ทุกใบ', desc: 'ใบทุกชนิดในตารางเดียว — เลือกแถวแล้วกด แก้ไข', inOnly: true, outOnly: true },
  /* 16/11 (คำสั่ง user "ไม่มี FG เข้าไลน์") — ตู้นี้จริงๆ คือรอบส่งคัมบังเข้าไลน์ ไม่ใช่ FG · key 'fg' คงเดิม (identifier/URL ?store=fg) */
  { key: 'fg',       icon: '🚚', label: 'รอบส่งคัมบังเข้าไลน์', desc: 'รอบส่งชิ้นส่วนเข้าไลน์ตามคัมบัง (ไม่มี FG เข้าไลน์)' },
  // คำอธิบายต้องบอกว่า "สโตร์ทำอะไร" ไม่ใช่ "ไลน์ทำอะไร" — คนอ่านคือสโตร์
  /* 🗂️ 04/11 (คำสั่ง user) — เลิกแท็บ "คิวเติม WIP" · ใบเบิก-ส่งเข้าไลน์ไปอยู่ตู้ตามเลขพาร์ท (`storeOfMat`)
     1xx → Store FG · 2xx → Store Semi Part (เดิม Store Child) · 3xx → สโตร์ภายนอก (ใหม่) · 5xx → Raw Mat · อื่นๆ → ไม่เข้ากลุ่ม */
  { key: 'child',    icon: '🔧', label: 'Store Semi Part', desc: 'ชิ้นส่วน 2xx — ส่งเข้าไลน์ · ปล่อยใบล็อตให้ไลน์ผลิต แล้วรับของกลับเข้าสโตร์' },
  { key: 'ext',      icon: '🏪', label: 'Store Purchase Part / สโตร์ภายนอก', desc: 'ชิ้นส่วนซื้อ 3xx → ส่งเข้าไลน์' },
  // 📋 04/11 (คำสั่ง user) — แจ้งล่วงหน้าตั้งแต่ไลน์เปิดใบ (เดิมรู้ตอนปิดใบ = ผลิตจบแล้ว) · อ่านอย่างเดียว
  { key: 'open',     icon: '📋', label: 'งานที่ไลน์เปิดอยู่', desc: 'ไลน์เปิดใบผลิตแล้ว → ชิ้นส่วนที่ต้องเตรียมส่ง (แจ้งล่วงหน้า)' },
  { key: 'purchase', icon: '🛒', label: 'จัดซื้อ',       desc: 'ของซื้อ (300/500) → รับเข้าสโตร์' },
  { key: 'raw',      icon: '🧱', label: 'Store Raw Mat', desc: 'วัตถุดิบ 5xx → ส่งเข้าไลน์ · จ่ายตามใบเบิกของใบล็อต' },
  // ⚠️ แท็บนี้เป็นกระจกอ่านอย่างเดียวของหน้า /rack-center — ป้ายต้องบอกตั้งแต่บนแท็บ
  //    (เดิมชื่อ 'Rack Center' ซ้ำกับเมนูเป๊ะ คนกดเข้ามาแล้วทำงานต่อไม่ได้โดยไม่รู้ล่วงหน้า)
  { key: 'rack',     icon: '📦', label: 'ภาชนะ (ดูอย่างเดียว)', desc: 'ภาชนะ + Packaging → ทุกไลน์ · จัดการที่ ภาชนะ & Packaging' },
  /* 📥 ขาเข้า (05/11 · คำสั่ง user "แยกขาออก/ขาเข้า") — โผล่เฉพาะ /line-stock?tab=in (opsStores) ไม่โผล่ในจอดู */
  { key: 'lots',     icon: '🔧', label: 'ใบล็อตผลิต Semi Part', desc: 'พื้นที่ผลิต → สโตร์ · ปล่อยใบให้ไลน์ผลิต แล้วรับของกลับเข้าสโตร์', inOnly: true },
  { key: 'receipts', icon: '📥', label: 'รอรับเข้า (ไลน์ปิดใบผลิต)', desc: 'พื้นที่ผลิต → สโตร์/W/H · นับของจริงแล้วกดรับ', inOnly: true },
  { key: 'plating_in', icon: '🧪', label: 'รับกลับจากร้านชุบ', desc: 'ร้านชุบ → สโตร์ · นับรับต่อใบ', inOnly: true },
  /* 🧾 24/11 (คำสั่ง user "ย้ายกล่องไลน์ใช้ของแล้วไปเป็นแท็บย่อย") — เดิมเป็นกล่องเหนือแท็บย่อยของแท็บส่งของ
     (ดันลำดับ แท็บ→แถบกรอง→เนื้อหา) · ตัวเลขค้าง + เกิน 1 กะ ขึ้นบนแท็บแทน · โผล่เฉพาะตอนมีรายการ */
  { key: 'gap',      icon: '🧾', label: 'ไลน์ใช้แล้ว ยังไม่ลงจ่าย', desc: 'ไลน์ถูกตัดจนติดลบ แต่ STORE ในระบบยังมีของ — ยืนยันว่าจ่ายไปแล้ว / ไม่ได้จ่าย', outOnly: true },
  // ตะกร้ารับท้าย — ใบเบิกที่เลขพาร์ทไม่เข้ากลุ่ม 1/2/3/5 (ห้ามหายจากจอ · โผล่เฉพาะตอนมีใบ)
  { key: 'other',    icon: '❔', label: 'ไม่เข้ากลุ่ม',  desc: 'ใบเบิกที่เลขพาร์ทไม่ใช่ 1xx/2xx/3xx/5xx — ตรวจเลขพาร์ท' },
  // 🧪 งานชุบภายนอก (13/10) — ร้านชุบทำหน้าที่เหมือนไลน์ผลิต (2xx ก่อนชุบ → 2xx หลังชุบ) แต่ไม่ยืนยันยอดเอง
  //    สโตร์ส่งออก แล้วนับรับคืนต่อใบ · จอ/กฎ = components/PlatingBoard.jsx + utils/plating.js
  { key: 'plating',  icon: '🧪', label: 'งานชุบ',        desc: 'ส่งงานก่อนชุบไปร้าน → รอรับงานหลังชุบกลับเข้าสโตร์' },
];
// ของซื้อจาก supplier (300 child ซื้อ / 500 raw) — 2 สเต็ป: สั่งซื้อ → รับเข้า (เติม stock)
export const PURCHASE_STATUS = {
  pending:  { label: 'รอสั่งซื้อ',  color: 'var(--amber)', bg: 'var(--amber-dim)', border: 'var(--amber-line)', next: 'ordered',  nextLabel: 'สั่งซื้อแล้ว' },
  ordered:  { label: 'รอของเข้า',   color: 'var(--blue)', bg: 'var(--blue-dim)', border: 'var(--blue-line)', next: 'received', nextLabel: '✅ รับเข้าสโตร์' },
  received: { label: 'รับเข้าแล้ว',  color: 'var(--green)', bg: 'var(--green-dim)',  border: 'var(--green-line)',  next: null,       nextLabel: null },
  // ใบที่ถูกยกเลิก (เช่นล้างใบขยะจากบั๊ก lot_size) — ปกติถูกกรองออกตั้งแต่ query แล้ว
  // แต่ต้องมี meta กันหลุด: เดิม fallback ไป pending ทำใบยกเลิกโชว์เป็น "🆕 รอสั่งซื้อ" + มีปุ่มเดินต่อ
  cancelled: { label: 'ยกเลิกแล้ว', color: 'var(--muted)', bg: 'rgba(100,116,139,0.1)', border: 'rgba(100,116,139,0.3)', next: null, nextLabel: null },
};
export const PURCHASE_FILTERS = [
  { key: '',  label: ALL.type },
  { key: '3', label: 'Child ซื้อ (3xxxxxxx)' },
  { key: '5', label: 'Raw Mat (5xxxxxxx)' },
];
export const WIP_STATUS = {
  pending:   { label: 'เรียกแล้ว',   color: 'var(--amber)', bg: 'var(--amber-dim)', border: 'var(--amber-line)', next: 'เริ่มเตรียม' },
  preparing: { label: 'กำลังเตรียม', color: 'var(--blue)', bg: 'var(--blue-dim)', border: 'var(--blue-line)', next: '✅ ส่งเติมแล้ว' },
  delivered: { label: 'เติมแล้ว',    color: 'var(--green)', bg: 'var(--green-dim)',  border: 'var(--green-line)', next: null },
};
/* 🗂️ โซนตามสถานะของคิวสโตร์ (2026-10-02 · feedback หน้างาน "แถบสี/ป้ายสถานะไม่สะดุดตา อยากแยกโซน")
   ลำดับ = **งานในมือก่อนงานใหม่** (ของที่สแกนหยิบ/ตัดสต็อกแล้วต้องไปถึงไลน์ก่อน ค่อยเริ่มใบใหม่)
   โซน "เสร็จแล้ว" ใส่เฉพาะตอนกด "รวมที่เสร็จแล้ว" — ป้าย/สีอ่านจาก *_STATUS ตัวเดิม ห้ามประกาศซ้ำ */
const zoneOf = (meta, statuses, hint) => ({ key: statuses[0], statuses, label: meta.label, get color() { return meta.color; }, hint });
export const WIP_ZONES = (withDone) => [
  zoneOf(WIP_STATUS.preparing, ['preparing'], 'หยิบแล้ว · ตัดสต็อกแล้ว → ถึงไลน์แล้วสแกนจุดส่ง'),
  zoneOf(WIP_STATUS.pending, ['pending'], 'ไลน์/แผนเรียกแล้ว → กดเริ่มเตรียม สแกนพาร์ท'),
  ...(withDone ? [zoneOf(WIP_STATUS.delivered, ['delivered'], 'ส่งถึงไลน์แล้ว')] : []),
];
export const LOT_ZONES = (withDone) => [
  zoneOf(LOT_STATUS.producing, ['producing'], 'ไลน์กำลังทำอยู่ → ของกลับมาเมื่อไหร่ กดรับเข้าสโตร์'),
  zoneOf(LOT_STATUS.pending, ['pending'], 'ครบล็อตแล้ว รอสโตร์ปล่อยงานให้ไลน์'),
  ...(withDone ? [zoneOf(LOT_STATUS.done, ['done'], 'ของเข้าสโตร์แล้ว · สต็อกขึ้นให้อัตโนมัติ')] : []),
];
/* ของซื้อ: งานในมือ (สั่งแล้ว รอของเข้า → สโตร์ต้องรับ) ก่อนงานใหม่ (ยังไม่ได้สั่ง → จัดซื้อต้องสั่ง)
   แถวของแท็บนี้ = กลุ่ม "พาร์ท × สถานะ" จากวิว v_purchase_open_summary (ไม่ใช่รายใบ) */
export const PUR_ZONES = (withDone) => [
  zoneOf(PURCHASE_STATUS.ordered, ['ordered'], 'จัดซื้อสั่งแล้ว → ของมาถึงสโตร์ กดรับเข้าสโตร์'),
  zoneOf(PURCHASE_STATUS.pending, ['pending'], 'ของในสโตร์ไม่พอต่อแผนผลิต → จัดซื้อสั่งแล้วกดสั่งซื้อแล้ว'),
  ...(withDone ? [zoneOf(PURCHASE_STATUS.received, ['received'], 'ของเข้าสโตร์แล้ว')] : []),
];
/* 🧱 08/12 (คำสั่ง user "ทำงานเหมือนด้านบน") — ใบเบิกวัตถุดิบของใบล็อต 3 ขั้นเหมือนใบเบิก-ส่งเข้าไลน์
   โซนตาม `rawStage()` (utils/rawWithdrawStage.js) · statusOf ของ StatusZones ต้องส่ง rawStage */
export const RAW_ZONES = (withDone) => [
  zoneOf(WIP_STATUS.preparing, ['preparing'], 'หยิบแล้ว · ตัดสต็อกแล้ว → ถึงไลน์แล้วสแกนจุดส่ง'),
  zoneOf(WIP_STATUS.pending, ['pending'], 'ล็อตเปิดแล้ว → กดเริ่มเตรียม สแกนวัตถุดิบ'),
  ...(withDone ? [{ key: 'delivered', statuses: ['delivered', 'done'], label: 'ส่งถึงไลน์แล้ว / จ่ายแล้ว', color: 'var(--green)', hint: '' }] : []),
];
/* ═══ QueueCard — การ์ดคิวงานสโตร์ = `<PartCard>` + คำศัพท์ของคิว (2026-09-25)

   หน้าตา/กติกาทั้งหมดอยู่ที่ `src/components/PartCard.jsx` แล้ว (UI §6.23) —
   ตัวนี้เหลือหน้าที่เดียว: แปลงพร็อพเดิมของคิวสโตร์ (statusLabel/statusColor/…) ไปเป็นรูปของ PartCard
   **ห้ามวาดหน้าตาการ์ดเพิ่มที่นี่** เจอปัญหาหน้าตา ให้แก้ที่ PartCard เพื่อให้ทุกจอได้เหมือนกัน

   `showImg` = "การ์ดใบนี้เป็นของชิ้นงาน" (มี mat) — การ์ดรอบส่ง/ภาชนะไม่ใช่ จึงไม่มีช่องรูป
   แยกจาก `img` เพราะ "ไม่มีรูป" (ต้องขึ้นกล่องให้ไปเพิ่มรูป) กับ "ไม่ใช่ชิ้นงาน" คนละเรื่องกัน */
export function QueueCard({ code, name, qty, unit, qtyLabel = 'จำนวน', destination, destLabel = 'ปลายทาง', statusLabel, statusColor, statusBg, statusBorder,
                     actionLabel, onAction, busy, meta, rows, img, showImg, footerExtra = null }) {
  return (
    <PartCard
      code={code} name={name} img={img} showImg={showImg} matTone={matColor(code)}
      status={{ label: statusLabel, color: statusColor, bg: statusBg, border: statusBorder }}
      metric={{ label: qtyLabel, value: qty, unit }}
      aside={destination ? { label: destLabel, value: destination } : null}
      rows={rows} note={meta}
      footer={(actionLabel || footerExtra)
        ? (
          /* 🔴 ปุ่มลงมือ = `storeBtn` เท่านั้น (สูง 44px · พื้น accent ทึบ · UI §6.24)
             เดิมพื้น alpha .10 บนพื้นเข้ม = "ดูบาง หายาก" ตาม feedback หน้างาน 25/09 */
          <>
            {actionLabel && (
              <BusyButton bare onClick={onAction} disabled={busy} style={storeBtn('primary', { width: '100%', opacity: busy ? 0.55 : 1 })}>
                {actionLabel}
              </BusyButton>
            )}
            {footerExtra}
          </>
        ) : null} />
  );
}
export const RACK_STATUS = {
  requested: { label: 'เรียกแล้ว', color: 'var(--amber)', bg: 'var(--amber-dim)', border: 'var(--amber-line)', next: 'เริ่มเตรียม' },
  preparing: { label: 'กำลังเตรียม', color: 'var(--blue)', bg: 'var(--blue-dim)', border: 'var(--blue-line)', next: 'จัดส่งแล้ว' },
  delivered: { label: 'จัดส่งแล้ว', color: 'var(--blue)', bg: 'var(--blue-dim)', border: 'var(--blue-line)', next: '✅ ยืนยันรับ' },
  received:  { label: 'รับแล้ว', color: 'var(--green)', bg: 'var(--green-dim)', border: 'var(--green-line)', next: null },
};
/* ⚠️ กฎของบอร์ดสโตร์ (2026-08-25 · user: "ใช้งานยากมาก · ดูรก · ระบบ filter ก็ไม่ดี")
   1. **ตัวเลขบนแท็บต้องเท่ากับจำนวนการ์ดที่เห็น** — เดิมแท็บนับเฉพาะงานค้าง แต่ลิสต์ render ทุกแถวที่โหลดมา
      (Store Child แท็บบอก 58 แต่การ์ด 163 ใบ · จัดซื้อบอก 12 แต่การ์ด 300 ใบ) = ต้นเหตุหลักของ "ดูรก"
      → default โชว์เฉพาะงานค้าง + ปุ่ม "รวมที่เสร็จแล้ว" สลับได้ และ**ต้องบอกจำนวนที่ซ่อนเสมอ**
   2. **มีช่องค้นหาทุกแท็บ** — คิวจริงหลักร้อยใบ ไม่มีช่องค้นก็หาของไม่เจอ
   3. **ของซื้อจัดกลุ่มตามพาร์ท** — trigger ออกใบละล็อต พาร์ทเดียวได้ 300+ ใบเหมือนกันเป๊ะ
      โชว์แยกใบ = กำแพงการ์ดที่อ่านไม่ได้ · จัดกลุ่มแล้วเหลือ ~10 แถวและตอบโจทย์ "ต้องสั่งอะไรบ้าง" ตรงกว่า  */
export const isDoneRow = {
  child:    (r) => r.status === 'done',
  purchase: (r) => r.status === 'received',
  raw:      (r) => ['delivered', 'done'].includes(rawStage(r)),   // 08/12 — ส่งถึงไลน์แล้ว = จบฝั่งสโตร์ (เหมือน wip)
  wip:      (r) => r.status === 'delivered',
  rack:     (r) => r.status === 'received',
  pkg:      (r) => r.status === 'issued',
};
export const matchQ = (q, ...fields) => {
  if (!q) return true;
  const s = q.trim().toLowerCase();
  return fields.some(f => String(f ?? '').toLowerCase().includes(s));
};

/* การ์ดกริดเดิม หรือแถวตาราง (pro · 19/11) — ลูกเป็น QueueCard ชุดเดิม เปลี่ยนแค่การวาง */
export function CardsOrRows({ table, style, children }) {
  if (table) return <div style={style}><RowTable>{children}</RowTable></div>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(330px, 100%), 1fr))', gap: 12, ...style }}>{children}</div>;
}
