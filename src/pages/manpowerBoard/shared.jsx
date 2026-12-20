/* 📦 ของกลางของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { useCallback, useState, useEffect } from 'react';
import { clampPage } from '../../utils/boardPager';
import { shiftFromTeam, scheduleTeamFor } from '../../utils/shiftAssign';
import { ATTEND_META } from '../../utils/manpowerBoard';
import { STATUS_COLOR } from '../../utils/statusTone';
import { tr as trI18n } from '../../utils/i18n';

/* ═════════════════════════ 🧑‍🤝‍🧑 ผังกำลังคน ═════════════════════════ */
export function Counter({ label, value, sub, tone }) {
  return (
    <div style={{ textAlign: 'center', flex: '1 1 76px', minWidth: 70, padding: '4px 6px', borderRadius: 'var(--r-md)', background: 'var(--bg2-surf)', border: '1px solid var(--border)' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.15, color: tone || 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value ?? '–'}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</div>}
    </div>
  );
}

export function RoleTag({ children, nowrap }) {
  return <span style={{ display: 'inline-block', maxWidth: nowrap ? '40%' : '100%', overflowWrap: 'anywhere', flexShrink: 0,
    ...(nowrap ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : null), fontSize: 11.5, fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--r-xs)', background: 'var(--core-head)', color: 'var(--text)', border: '1px solid var(--border2)' }}>{children}</span>;
}

export function Photo({ p, size = 44 }) {
  const dim = p.attend === 'leave' || p.attend === 'absent';
  return (
    <div style={{ width: size, height: size * 1.2, borderRadius: 'var(--r-md)', overflow: 'hidden', background: 'var(--bg3)', flex: '0 0 auto',
      filter: dim ? 'grayscale(1)' : undefined, opacity: dim ? 0.55 : 1 }}>
      {p.image_url
        ? <img src={p.image_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: 'var(--muted)' }}>{(p.name || '?').slice(0, 1)}</div>}
    </div>
  );
}

export const ATTEND_TOKEN = { present: 'var(--green)', absent: 'var(--red)', leave: 'var(--amber)', unchecked: 'var(--muted)' };
export const SHIFT_TOKEN = { day: 'var(--green)', night: 'var(--blue)' };

export function AttendDot({ p }) {
  const m = ATTEND_META[p.attend];
  const label = p.attend === 'leave' && p.log?.leave_type ? `${trI18n("ลา")} (${p.log.leave_type})` : trI18n(m.label);
  return <span data-tip={label} style={{ fontSize: 11, fontWeight: 700, color: ATTEND_TOKEN[p.attend] || 'var(--muted)', whiteSpace: 'nowrap' }}>● {label}</span>;
}

/** 🤝 ป้ายคนยืมตัว (UI §6.13 — ฟ้า var(--blue) = ข้อมูลบริบท ไม่ใช่ Andon)
 *  ยืมมา = ต้นสังกัดยังเป็นที่เดิม มาช่วยเฉพาะวันนี้ · ไปช่วย = คนในสังกัดที่วันนี้ไปยืนไลน์อื่น */
export const SHIFT_TH = { day: 'กะเช้า', night: 'กะดึก' };
export function HelperTag({ p }) {
  const b = p.borrowed, l = p.lentTo;
  if (!b && !l) return null;
  const sh = (x) => (x?.shift ? ` · ${SHIFT_TH[x.shift] || x.shift}` : '');
  const text = b ? `${trI18n("ยืมจาก")} ${b.from || trI18n('ไลน์อื่น')}` : `↗ ${trI18n("ไปช่วย")} ${l.to || trI18n('ไลน์อื่น')}`;
  const title = b ? `${trI18n("มาช่วย")} ${b.to}${sh(b)} ${trI18n("เฉพาะวันนี้ — ต้นสังกัดยังเป็น")} ${b.from || trI18n('ที่เดิม')}`
    : `${trI18n("วันนี้ไปช่วย")} ${l.to}${sh(l)} — ${trI18n("ยังสังกัดแผนกนี้")}`;
  return <span data-tip={title} style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>;
}

/** การ์ด skill พนักงาน (แทนการ์ด SKILL EVALUATION CARD บนบอร์ดกระดาษ) */
/** 🎯 Top N ทักษะของคน — **ยุบชื่อทักษะซ้ำก่อนตัด** (14/10)
 *  ทะเบียน `employee_skills` ไม่มี unique(employee_id, skill_name) ⇒ คนเดียวมี 2 แถวชื่อทักษะเดียวกันได้
 *  (พบจริงตอนการ์ดคนวิ่งข้ามแผนกเริ่มวาดคนที่เดิมเป็นแค่ชิป — React เตือนคีย์ซ้ำ `SPOT`
 *   = แถบคะแนนอาจถูกวาดซ้ำ/หายไปเงียบๆ) · ลิสต์ถูกเรียงคะแนนมาก→น้อยมาแล้ว ⇒ เก็บตัวแรก = คะแนนสูงสุด */
export function topSkills(rows, n) {
  const out = [], seen = new Set();
  for (const s of rows || []) {
    if (!s?.skill_name || seen.has(s.skill_name)) continue;
    seen.add(s.skill_name); out.push(s);
    if (out.length >= n) break;
  }
  return out;
}

/** ช่องว่าง — รู้จุดงาน (ช่องระดับจุดงาน) = เขียนชื่อจุดด้วย หัวหน้าจะได้รู้ว่าต้องหาคนลงตรงไหน */
export function EmptySlot({ station, h }) {
  return (
    <div data-tip={station ? `${trI18n("จุด")} ${station} ${trI18n("ยังขาดคนประจำ")}` : trI18n("ช่องว่าง")} style={{ border: '2px dashed var(--border2)', borderRadius: 'var(--r-md)', minHeight: h || 92, height: h,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: 4, overflow: 'hidden',
      color: 'var(--muted)', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
      {trI18n("ช่องว่าง")}
      {station && <span style={{ fontSize: 11.5, color: 'var(--text2)', overflowWrap: 'anywhere' }}>{station}</span>}
    </div>
  );
}

/** ป้ายช่องว่างของคอลัมน์ — บอกที่มาเสมอ (ตั้งเอง vs std ของไลน์) ไม่งั้นคนเถียงกันว่าเลขมาจากไหน */
export const slotText = (c) => (c.slots == null ? ''
  : c.slotSource === 'plan' ? ` · ${trI18n("ว่าง")} ${c.slots} (${trI18n("ตั้งไว้")} ${c.slotPlan} ${trI18n("ช่อง")})`
  : c.slotSource === 'station' ? ` · ${trI18n("ว่าง")} ${c.slots} (${trI18n("ตามจุดงาน")})` : ` · ${trI18n("ว่าง")} ${c.slots} (${trI18n("ตาม")} std)`);

/* ═════════════════════════ 🗺️ ผัง LAYOUT ═════════════════════════ */
/* ═════════════════════════ 🗺️ ผัง LAYOUT ═════════════════════════
   2 มุมมอง (`?lv=factory|line` · 2026-11-20 คำสั่ง user):
     factory = ผังรวมโรงงาน (กรอบไลน์ชุดเดียวกับ /factory-map) ระบายสีตามกำลังคนวันนี้ → กดกรอบ = เข้าผังไลน์
     line    = ผังรายไลน์ + แผงสรุปด้านขวา + กดหมุด = modal รายละเอียดจุดงาน
   📺 จอ TV = ผังรายไลน์วนเหมือนเดิม (ไม่มีเมาส์กดกรอบ) · สูตรต่อจุด = layoutPeople/stationSkillGaps ตัวเดิม */
export const STAFF_TONE = { good: 'var(--green)', warn: 'var(--amber)', bad: 'var(--red)', none: STATUS_COLOR.none };
export const STAFF_TEXT = { good: 'มาครบ std', warn: 'ขาด 1–2 คน / ทักษะไม่ถึง', bad: 'ขาด ≥3 คน', none: 'ตัดสินไม่ได้' };

/* ใช้ร่วมกันทั้ง 2 มุมมอง — ใครเข้ากะไหน (ตารางกะ) */
export function useShiftOfEmp(maps) {
  return useCallback((e) => (e?.team ? shiftFromTeam(scheduleTeamFor(e, maps), e.team) : null), [maps]);
}
const TV_AUTO_MS = 20_000;   // จอแขวน: วนหน้าเองให้คนเดินผ่านเห็นครบ · กดเอง/ลูกศร = นับใหม่

/** กว้างจริงของกล่อง (ResizeObserver) — 0 จนกว่าจะวัดได้ */
export function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = () => setW(cur => (Math.abs(cur - el.clientWidth) < 4 ? cur : el.clientWidth));   // โซนหน่วง กันวงจรป้อนกลับ
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [ref]);
  return w;
}

/** หน้าปัจจุบัน + วนเองทุก TV_AUTO_MS (เปลี่ยนหน้าเอง = ตั้งนาฬิกาใหม่ เพราะ effect ผูกกับ page) */
export function useAutoPage(count) {
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (!(count > 1)) return undefined;
    const t = setTimeout(() => setPage(p => (clampPage(p, count) + 1) % count), TV_AUTO_MS);
    return () => clearTimeout(t);
  }, [page, count]);
  return [page, setPage];
}
