import { useState, useEffect, useMemo, useContext, useCallback, useRef, Fragment } from 'react';
import { supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { inSectionScope, lineScope } from '../utils/sectionScope';
import { getLineFamilyNames } from '../utils/lineHierarchy';
import CollapseCardBase from '../components/CollapseCard';
import PageHeader from '../components/PageHeader';
import Page from '../components/Page';
import SearchInput from '../components/SearchInput';
import { ALL } from '../utils/filterLabels';
import DailyBars from '../components/DailyBars';
import DemandVsProduction, { DEMAND_BACK_DAYS } from '../components/DemandVsProduction';
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import LineSelect from '../components/LineSelect';
import useProductionLines from '../utils/useProductionLines';
import TimeRangeBar from '../components/TimeRangeBar';
import useTimeRange from '../utils/useTimeRange';
import { bucketAxis } from '../utils/timeRange';

import NoticeBar from '../components/NoticeBar';
import { tr as trI18n, dateLocale } from '../utils/i18n';
import { getWorkDate as todayStr, addDaysStr } from '../utils/workDate';
/* 📦 แผง "ผลิตเทียบความต้องการ" ย้อนคำนวณสต็อกตั้งต้นจากยอดผลิต [วันเริ่มของแถบ … วันนี้] (22/12 · user ตัดสินข้อ 7 แบบ ข)
   ⇒ ต้องมียอดผลิตถึงวันนี้ครบเสมอ แม้แถบจะจบก่อนวันนี้ (กฎ "ตัวกรองเดียวกัน ข้อมูลชุดเดียวกัน")
   · คิวรีเดียวดึง [min(from, วันนี้−N) … max(to, วันนี้)] แล้ว **ตาราง/กราฟ/สรุปของหน้า ตัดกลับเป็นช่วงของแถบ** (`inBar`) */
// ประวัติผลิตราย Product — ดูย้อนหลังว่าสินค้าตัวหนึ่งผลิตที่ไลน์ไหน/กะไหน เท่าไหร่ เสียเท่าไหร่ (2026-07-24)
// + ประวัติการแก้ master data ของสินค้านั้น (audit_log — ใครแก้ line_name/CT เมื่อไหร่)

const fmtDate = s => { if (!s) return '—'; const [, m, d] = s.split('-'); return `${+d}/${+m}`; };
const fmtDayFull = s => { if (!s) return '—'; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit' }); };
const STATUS_TH = s => s === 'confirmed' ? '✓ ปิด' : s === 'carry_over' ? '➡ ยกยอด' : s === 'cancelled' ? '✕ ยกเลิก' : s === 'open' ? '● ผลิต' : s;
const fmtDT = t => t ? new Date(t).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const AUDIT_FIELD_TH = { line_name: 'ไลน์', cycle_time_sec: 'Cycle Time', name: 'ชื่อ', p_no: 'P/N', pair_mat_no: 'คู่ RH/LH', is_active: 'สถานะใช้งาน', customer: 'ลูกค้า' };

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px' };

// Section ย่อ/ขยายได้ — ย้ายเป็น component กลาง src/components/CollapseCard.jsx (ใช้ร่วมกับ OrderTrace · 2026-07-30)
const CollapseCard = (props) => <CollapseCardBase storePrefix="ph" {...props} />;

export default function ProductHistory() {
  const { role, lineId, sections, scopeIdx } = useContext(UserContext);
  const scopeSecs = sections || [];

  const [products, setProducts] = useState([]);
  // ทะเบียนไลน์ชุดกลาง (id, name, parent_line_name, section, is_active — ครบสำหรับ <LineSelect>) (2026-09-07 แทน select เอง)
  const lines = useProductionLines();
  const [search, setSearch]     = useState('');
  const [filterLine, setFilterLine] = useState('');
  const [selMat, setSelMat]     = useState(null);   // product object
  /* โหมดรวมกลุ่ม (2026-08-19 · คำสั่ง user "บางรายการเป็น product เดียวกัน ต่างที่ปลายทางที่ส่งลูกค้า
     เลยต้องแยก mat sap") — จับกลุ่มด้วย p_no (เลขพาร์ทลูกค้า) เพราะเป็นตัวที่ลูกค้าสั่งจริง
     ⚠️ ไม่ใช่แค่ความสะดวก: ออเดอร์มักถูกบันทึกใต้ mat ตัวเดียวของกลุ่ม (ข้อมูลจริง RB3B-16E060-BA
     → ออเดอร์ 7,350 อยู่ใต้ 10100384 ทั้งหมด) ดูราย mat จึงเห็น "ขาด/เกิน" ที่ไม่จริง */
  const [groupMode, setGroupMode] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(true);  // เลือกสินค้าแล้วพับลิสต์อัตโนมัติ (ข้อมูลเยอะ)
  const [showAllDays, setShowAllDays] = useState(false); // ตารางใบผลิตแสดง 45 วันแรกก่อน
  const [openDays, setOpenDays]     = useState(() => new Set());   // drill: วัน → ไลน์·กะ → ใบ
  const [openShifts, setOpenShifts] = useState(() => new Set());
  const toggleSet = (setter, key) => setter(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  /* ⏱️ ช่วงข้อมูล = แถบกลาง (UI §6.16) · `defaultDays: 90` คงพฤติกรรมเดิมของหน้านี้
     หน้านี้แสดงรายเดือน/รายไลน์ ไม่ได้ให้เลือกขนาดถังเอง ⇒ `scales={null}` */
  const tr = useTimeRange();
  const { from, to } = tr;
  const [orders, setOrders]     = useState([]);
  const [defects, setDefects]   = useState([]);
  const [audit, setAudit]       = useState([]);
  const [loading, setLoading]   = useState(false);
  const [loadWarn, setLoadWarn] = useState('');   // โหลดไม่ครบ → แถบเตือน (ห้ามเงียบ)

  // master lists
  const loadProducts = useCallback(async () => {
    const { data } = await supabaseDR.from('dr_products').select('id, mat_no, name, p_no, line_name, cycle_time_sec, is_active')
      .not('mat_no', 'is', null).order('name');
    setProducts(data || []);
  }, []);
  useEffect(() => { loadProducts(); }, [loadProducts]);

  // ไลน์ที่อยู่ใน scope ของผู้ใช้ (leader = family ตัวเอง · role อื่น = ตาม sections · ไม่มี scope = ทั้งหมด)
  /* 🔭 ของกลาง `lineScope()` (QC audit 09/11 · กวาดรอบ 2) — สูตรที่เคยก๊อปไว้ในหน้าให้ leader
     เห็นแค่ครอบครัวไลน์ตัวเอง = แคบกว่าที่ `profiles` ตั้งไว้ (กฎ 26/10) และไม่รู้จัก `scopeIdx` */
  const scopeLineNames = useMemo(() => {
    const r = lineScope({ role, lineId, sections: scopeSecs, lines, scopeIdx });
    return r.unlimited ? null : new Set(r.names.map(n => String(n).toLowerCase()));
  }, [role, lineId, lines, scopeSecs, scopeIdx]);

  /* พี่น้องในกลุ่มเดียวกัน = p_no ตรงกัน (normalize ขีด/ช่องว่าง) · ไม่มี p_no = อยู่ตัวเดียว */
  const normPn = (v) => String(v ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const groupMats = useMemo(() => {
    if (!selMat) return [];
    const k = normPn(selMat.p_no);
    if (!k) return [selMat];
    return products.filter(p => normPn(p.p_no) === k);
  }, [selMat, products]);
  const canGroup = groupMats.length > 1;
  /* mat ที่ query จริง — โหมดกลุ่ม = ทุกตัวในกลุ่ม · โหมดเดี่ยว = ตัวที่เลือก */
  const activeMats = useMemo(
    () => (groupMode && canGroup ? groupMats : selMat ? [selMat] : []),
    [groupMode, canGroup, groupMats, selMat],
  );

  /* 🔴 stale-response guard (กฎเขียน DB ข้อ 4 · QC 05/10) — คิวรีนี้ยาว (แบ่งหน้าหลายรอบ)
     สลับสินค้า/ช่วงวันระหว่างโหลด = คำตอบของสินค้าเก่ากลับมาทีหลังแล้วเขียนทับจอใหม่ */
  const reqRef = useRef(0);
  const loadHistory = useCallback(async (mats) => {
    if (!mats?.length) return;
    const myReq = ++reqRef.current;
    const stale = () => myReq !== reqRef.current;
    setLoading(true);
    const today = todayStr();
    /* 22/12 (user ตัดสินข้อ 7 แบบ ข) แผงความต้องการผูกกับแถบ ⇒ ย้อนเริ่มที่ `from` · ต้องมียอดผลิตถึงวันนี้เสมอ (qTo) */
    const qFrom = from || addDaysStr(today, -DEMAND_BACK_DAYS);
    const qTo = to && to > today ? to : today;
    // ใบผลิตของ mat ที่เลือก (เดี่ยวหรือทั้งกลุ่ม) + join session (line/date/shift/oee)
    /* ⚠️ ต้องแบ่งหน้า — `.limit(2000)` ใช้ไม่ได้จริง PostgREST clamp ที่ 1000 เสมอ (audit 2026-09-02)
       วัดฐานจริง: ช่วง default 90 วัน มีใบผลิต **10,980 ใบ** ⇒ เดิมเห็นแค่ 9%
       ⇒ "ผลิตรวม/เป้ารวม/NG รวม" ต่ำกว่าจริงมหาศาล และ `prodByDay` ที่ป้อน <DemandVsProduction>
          ก็ขาดไปด้วย ขณะที่ฝั่ง demand ดึงครบ → สต็อกจำลองติดลบ → ขึ้น "🔴 ขาด N" ทั้งที่ผลิตครบ
          = สั่งเร่งผลิตซ้ำโดยไม่จำเป็น
       (`id` ปิดท้าย order เสมอ — `opened_at` ซ้ำกันได้เพราะสแกนรวบ ถ้าไม่มีคีย์ unique แถวจะหลุด/ซ้ำระหว่างหน้า) */
    const ordRes = await fetchAllPages(() => supabaseDR.from('prod_orders')
      .select('id, prod_no, mat_no, machine_no, qty, qty_target, qty_actual, qty_ok, status, opened_at, confirmed_at, carry_over_note, production_sessions!inner(line_name, work_date, shift, oee, status)')
      .in('mat_no', mats.map(m => m.mat_no))
      .gte('production_sessions.work_date', qFrom).lte('production_sessions.work_date', qTo),
      { orderBy: ['opened_at', 'id'] });
    // fetchAllPages เรียงขึ้นเสมอ (ต้องคงที่คู่กับ .range) — ใบล่าสุดขึ้นก่อนเป็นเรื่องการแสดงผล เรียงกลับที่นี่
    if (stale()) return;
    const ord = ordRes.rows.slice().reverse();
    const ordWarn = ordRes.error ? 'โหลดใบผลิตไม่สำเร็จ' : (ordRes.truncated ? 'ใบผลิตโหลดได้ไม่ครบ' : '');
    /* ⚠️ defect_logs **ไม่มีคอลัมน์ mat_no** — ผูกกับสินค้าผ่าน prod_order_id เท่านั้น
       เดิม .eq('mat_no', …) → 42703 → def = [] เงียบๆ → "NG รวม" ขึ้น 0 เสมอ ทุกสินค้า
       (เจอจากภาพหน้าจอจริง: 1,000 ใบ แต่ NG รวม = 0) */
    // ของเสียใช้เฉพาะแถวในช่วงของแถบ (ใบที่ดึงเพิ่มมาเพื่อแผงความต้องการไม่ต้องรู้ NG)
    const oIds = (ord || []).filter(o => { const d = o.production_sessions?.work_date; return d >= from && d <= to; }).map(o => o.id);
    /* แบ่งก้อน id อย่างเดียวไม่พอ — ต้องแบ่งหน้าด้วย (120 ใบ × ของเสียใบละหลายแถว เกิน 1000 ได้)
       ⇒ ใช้ fetchByIds ที่ทำครบ 3 ชั้น (ก้อน id + หน้า + order คงที่) ในบรรทัดเดียว */
    const defRes = await fetchByIds(oIds, (c) => supabaseDR.from('defect_logs')
      .select('prod_order_id, qty_ng, qty_suspect, dr_defect_types(name_th)')
      .in('prod_order_id', c));
    if (stale()) return;
    const def = defRes.rows;
    const defWarn = defRes.error ? 'โหลดของเสียไม่สำเร็จ' : (defRes.truncated ? 'ของเสียโหลดได้ไม่ครบ' : '');
    // audit ของแถว dr_products นี้ (best-effort — ถ้ายังไม่ apply migration audit_log จะว่าง)
    let auditRows = [];
    try {
      const { data: a } = await supabaseDR.from('audit_log')
        .select('action, actor, changed_fields, old_data, new_data, changed_at')
        .eq('table_name', 'dr_products').in('row_pk', mats.map(m => String(m.id)))
        .order('changed_at', { ascending: false }).limit(200);
      auditRows = a || [];
    } catch { auditRows = []; }
    if (stale()) return;
    setOrders(ord || []); setDefects(def); setAudit(auditRows);
    // ⚠️ โหลดไม่ครบ = ตัวเลขบนหน้านี้ต่ำกว่าจริง ต้องบอกเสมอ ห้ามให้ดูเหมือนข้อมูลครบ
    setLoadWarn([ordWarn, defWarn].filter(Boolean).join(' · '));
    setLoading(false);
  }, [from, to]);

  useEffect(() => { if (activeMats.length) loadHistory(activeMats); }, [activeMats, loadHistory]);

  // กรอง scope + รวม NG ต่อ order
  const ngByOrder = useMemo(() => {
    const m = {};
    defects.forEach(d => { m[d.prod_order_id] = (m[d.prod_order_id] || 0) + (d.qty_ng || 0) + (d.qty_suspect || 0); });
    return m;
  }, [defects]);

  /* allRows = ทุกใบที่ดึงมา (ช่วงแถบ ∪ N วันล่าสุด) — ใช้กับแผงความต้องการเท่านั้น
     rows = เฉพาะช่วงของแถบ — การ์ด/กราฟ/ตาราง/สรุปของหน้าใช้ตัวนี้ (ห้ามสลับ) */
  const allRows = useMemo(() => {
    let r = orders.map(o => ({
      ...o, line: o.production_sessions?.line_name, work_date: o.production_sessions?.work_date,
      shift: o.production_sessions?.shift, sessOee: o.production_sessions?.oee,
      produced: o.status === 'confirmed' ? (o.qty_ok ?? o.qty) : (o.qty_actual ?? 0),
      target: o.qty_target ?? o.qty, ng: ngByOrder[o.id] || 0,
    }));
    if (scopeLineNames) r = r.filter(x => scopeLineNames.has((x.line || '').toLowerCase()));
    return r;
  }, [orders, ngByOrder, scopeLineNames]);
  const rows = useMemo(() => allRows.filter(r => r.work_date >= from && r.work_date <= to), [allRows, from, to]);

  /* ผลิตแยกราย MAT — โหมดกลุ่มต้องเห็นว่าเลขไหนผลิตไปเท่าไหร่ (ไลน์เดียวกันแต่คนละปลายทาง) */
  const byMat = useMemo(() => {
    const m = {};
    rows.forEach(r => {
      const k = r.mat_no || '—';
      (m[k] = m[k] || { mat: k, produced: 0, ng: 0, orders: 0 });
      m[k].produced += r.produced || 0; m[k].ng += r.ng || 0; m[k].orders++;
    });
    return Object.values(m).sort((a, b) => b.produced - a.produced);
  }, [rows]);

  const summary = useMemo(() => {
    const produced = rows.reduce((s, r) => s + (r.produced || 0), 0);
    const target = rows.reduce((s, r) => s + (r.target || 0), 0);
    const ng = rows.reduce((s, r) => s + (r.ng || 0), 0);
    const linesUsed = [...new Set(rows.map(r => r.line).filter(Boolean))];
    const byLine = {};
    rows.forEach(r => { const k = r.line || '—'; (byLine[k] = byLine[k] || { line: k, produced: 0, ng: 0, orders: 0 }); byLine[k].produced += r.produced || 0; byLine[k].ng += r.ng || 0; byLine[k].orders++; });
    return { produced, target, ng, orders: rows.length, linesUsed, byLine: Object.values(byLine).sort((a, b) => b.produced - a.produced) };
  }, [rows]);

  // โครง drill-down: วัน → (ไลน์·กะ) → รายใบ — วันล่าสุดขึ้นบน
  const dayGroups = useMemo(() => {
    const m = new Map();
    rows.forEach(r => {
      const d = r.work_date || '—';
      if (!m.has(d)) m.set(d, { date: d, produced: 0, target: 0, ng: 0, orders: 0, shifts: new Map() });
      const g = m.get(d);
      g.produced += r.produced || 0; g.target += r.target || 0; g.ng += r.ng || 0; g.orders++;
      const sk = `${r.line || '—'}|${r.shift || ''}`;
      if (!g.shifts.has(sk)) g.shifts.set(sk, { line: r.line, shift: r.shift, produced: 0, target: 0, ng: 0, items: [] });
      const s = g.shifts.get(sk);
      s.produced += r.produced || 0; s.target += r.target || 0; s.ng += r.ng || 0; s.items.push(r);
    });
    return [...m.values()].sort((a, b) => b.date.localeCompare(a.date))
      .map(g => ({ ...g, shifts: [...g.shifts.values()].sort((a, b) => String(a.shift).localeCompare(String(b.shift)) || String(a.line).localeCompare(String(b.line))) }));
  }, [rows]);

  // trend รายวัน — แกนวันต่อเนื่อง ไม่ข้ามวัน (วันไม่ผลิต = ช่องว่างให้เห็น)
  const daily = useMemo(() => {
    const m = {};
    rows.forEach(r => { if (!r.work_date) return; (m[r.work_date] = m[r.work_date] || { d: r.work_date, produced: 0, ng: 0 }); m[r.work_date].produced += r.produced || 0; m[r.work_date].ng += r.ng || 0; });
    const keys = Object.keys(m).sort();
    if (!keys.length) return [];
    /* แกนเริ่ม "วันเริ่มของตัวกรอง" → min(สิ้นช่วง, วันนี้) — เห็นวันหยุด/วันไม่ผลิตคาตา
       🔴 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน"): เดิมเริ่มที่วันแรกที่มีข้อมูล
          ⇒ เลือกเดือนนี้แต่เพิ่งผลิตวันที่ 20 = แกนเริ่ม 20 เหมือนช่วง 1–19 ไม่อยู่ในตัวกรอง
          แกนมาจาก `bucketAxis()` ของกลาง (เติมถังว่างครบ ไม่ตัดเอง) */
    const t = todayStr();
    let end = to < t ? to : t;
    if (end < keys[keys.length - 1]) end = keys[keys.length - 1];
    const start = from < keys[0] ? from : keys[0];
    return bucketAxis(start, end, 'day').map(d => m[d] || { d, produced: 0, ng: 0, empty: true });
  }, [rows, from, to]);
  const dailyMax = Math.max(1, ...daily.map(d => (d.produced || 0) + (d.ng || 0)));
  /* ผลิตต่อวัน **แยกราย MAT** — ป้อนให้แผงเทียบความต้องการลูกค้า
     ⚠️ ห้ามยุบรวมข้าม mat: product เดียวกันที่แยกเลข SAP ตามปลายทางลูกค้า แลกของกันไม่ได้จริง
        (ยอดใน SAP จะเพี้ยน — คำสั่ง user 2026-08-19) การตัดสินพอ/ขาดต้องคิดทีละเลข */
  /* 22/12: ป้อน "วันเริ่มของแถบ → วันนี้" (user ตัดสินข้อ 7 แบบ ข · เดิม 11/12 = 30 วันล่าสุดเสมอ) — แผงย้อนคิดสต็อกตั้งต้นจากช่วงนี้
     เดิมใช้ `rows` (ช่วงแถบ) ⇒ เลือกเดือนก่อน = 30 วันล่าสุดเป็น "ผลิต 0" ⇒ สต็อกตั้งต้น/คำตัดสินผิดเงียบ */
  const prodByDay = useMemo(() => {
    const today = todayStr();
    const back = from || addDaysStr(today, -DEMAND_BACK_DAYS) || '';   // ตามแถบ (22/12 ข้อ 7 แบบ ข)
    const m = {};
    allRows.forEach(r => {
      if (!r.work_date || !r.mat_no || r.work_date < back || r.work_date > today) return;
      (m[r.mat_no] = m[r.mat_no] || {});
      m[r.mat_no][r.work_date] = (m[r.mat_no][r.work_date] || 0) + (r.produced || 0);
    });
    return m;
  }, [allRows, from]);

  // ตัวเลือกสินค้าต้อง scope ด้วย (กฎ dropdown-scope 2026-07-23) — สินค้าไลน์นอก scope ไม่โชว์ให้เลือก
  // สินค้าที่ยังไม่ระบุไลน์คงโชว์ไว้ (fail-open เฉพาะ null — ไม่ใช่ข้ามส่วนงาน)
  const scopedProducts = useMemo(() => {
    if (!scopeLineNames) return products;
    return products.filter(p => !p.line_name || scopeLineNames.has(p.line_name.trim().toLowerCase()));
  }, [products, scopeLineNames]);

  // ไลน์ที่มีสินค้าจริง (inUse) → ป้อน <LineSelect> กลาง (ลำดับชั้น/scope/ตัดปลดระวาง ทำให้เหมือนทุกหน้า — 2026-09-07 เลิกจัด optgroup เอง)
  // ชื่อที่ไม่อยู่ใน production_lines = optgroup "⚠ นอกผัง" ห้ามซ่อน (กฎ worklist — ซ่อนแล้วหาของผิดไม่เจอ)
  const lineGroups = useMemo(() => {
    const names = [...new Set(scopedProducts.map(p => (p.line_name || '').trim()).filter(Boolean))];
    const reg = new Set(lines.map(l => l.name));
    return { inUse: new Set(names.filter(n => reg.has(n))), off: names.filter(n => !reg.has(n)).sort((x, y) => x.localeCompare(y, 'th')) };
  }, [scopedProducts, lines]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = scopedProducts;
    if (filterLine) list = list.filter(p => (p.line_name || '').trim() === filterLine);
    if (q) list = list.filter(p => (p.mat_no || '').toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q) || (p.p_no || '').toLowerCase().includes(q));
    return list;
  }, [scopedProducts, filterLine, search]);

  // จัดกลุ่มตามไลน์ให้อ่านง่าย (แทน chip กองรวม) — จำกัด 300 แถวกัน DOM บวม
  const productGroups = useMemo(() => {
    const m = new Map();
    for (const p of filteredProducts.slice(0, 300)) {
      const k = (p.line_name || '').trim() || '— ไม่ระบุไลน์';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [filteredProducts]);

  const th = { textAlign: 'left', fontSize: 11, color: 'var(--muted)', fontWeight: 700, padding: '8px 10px', background: 'var(--core-head)', boxShadow: 'inset 0 -1px 0 var(--border2)', whiteSpace: 'nowrap' };
  const td = { fontSize: 12, padding: '6px 10px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };

  return (
    <Page>
      <PageHeader
        title={trI18n('ประวัติผลิต (by Product)')}
        tools={[{ key: 'refresh', onClick: () => { loadProducts(); if (activeMats.length) loadHistory(activeMats); } }]}
      />

      {/* ⚠️ โหลดไม่ครบ = ทุกตัวเลขในหน้านี้ต่ำกว่าจริง (รวมทั้งแผงเทียบความต้องการลูกค้าที่บอก "ขาด/พอ")
          ห้ามปล่อยให้ดูเหมือนข้อมูลครบ — กฎ "ห้ามล้มเหลวเงียบ" */}
      {loadWarn && (
        <NoticeBar tone="bad" style={{ marginBottom: 12 }}>
          {loadWarn} — {trI18n("ตัวเลขในหน้านี้ต่ำกว่าความจริง อย่าเพิ่งใช้ตัดสินใจ (ลองแคบช่วงวันที่ลง แล้วโหลดใหม่")})
        </NoticeBar>
      )}

      {/* ตัวเลือกสินค้า + ช่วงวันที่ — แถบกรองเดียว (UI-STANDARD 2026-09-24: ไลน์/ค้นหาเป็น children ของ TimeRangeBar
          เดิมช่องสูง 3 ขนาดในแถวเดียว + ช่องค้นหายืด 1074px) */}
      <TimeRangeBar
        scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView} style={{ marginBottom: 12 }}
      >
        {/* <LineSelect> กลาง (ลำดับชั้น + scope + ตัดปลดระวาง) — เฉพาะไลน์ที่มีสินค้าจริง · ชื่อนอกทะเบียนแยก optgroup ห้ามซ่อน (2026-09-07) */}
        <LineSelect lines={lines.filter(l => lineGroups.inUse.has(l.name))} value={filterLine} onChange={setFilterLine}
          role={role} lineId={lineId} sections={sections} placeholder={ALL.line}
          extraGroups={[{ label: trI18n("นอกผัง (ชื่อไลน์ไม่ตรงทะเบียนไลน์ผลิต)"), options: lineGroups.off.map(n => ({ value: n })) }]} />
        <SearchInput value={search} onChange={setSearch} fields={trI18n("MAT.NO / ชื่อ / P/N")} />
      </TimeRangeBar>

      <div style={{ ...card, marginBottom: 16 }}>
        {/* ผลค้นหา — ลิสต์จัดกลุ่มตามไลน์ (เลื่อนในกรอบ) · เลือกแล้วพับอัตโนมัติ กดหัวเพื่อกางเปลี่ยนสินค้า */}
        <div>
          <div onClick={() => setPickerOpen(o => !o)}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', userSelect: 'none', marginBottom: 6 }}>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {trI18n("พบ")} <b>{filteredProducts.length.toLocaleString()}</b> {trI18n('รายการ')}{filteredProducts.length > 300 ? trI18n(" · แสดง 300 แรก — พิมพ์ค้นหา/เลือกไลน์เพื่อกรองเพิ่ม") : ''}
              {pickerOpen ? trI18n(" · คลิกสินค้าเพื่อดูประวัติ") : selMat ? ` · ${trI18n("เลือกอยู่")}: ${selMat.mat_no} — ${trI18n("กดเพื่อเปลี่ยนสินค้า")}` : trI18n(" · กดเพื่อแสดงรายการ")}
            </div>
            <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{pickerOpen ? '▲' : '▼'}</span>
          </div>
          {pickerOpen && (
          <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', background: 'var(--bg2-surf)' }}>
            {productGroups.map(([line, items]) => (
              <div key={line}>
                <div style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--bg3)', padding: '5px 12px',
                  fontSize: 11, fontWeight: 800, color: 'var(--accent)', borderBottom: '1px solid var(--border2)' }}>
                  {line} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>· {items.length} {trI18n('รายการ')}</span>
                </div>
                {items.map(p => {
                  const sel = selMat?.id === p.id;
                  return (
                    <div key={p.id} onClick={() => { setSelMat(p); setPickerOpen(false); setShowAllDays(false); setOpenDays(new Set()); setOpenShifts(new Set()); }}
                      style={{ display: 'flex', gap: 12, alignItems: 'baseline', padding: '6px 12px', cursor: 'pointer',
                        borderBottom: '1px solid var(--border)',
                        background: sel ? 'var(--accent)' : 'transparent', color: sel ? 'var(--accent-ink)' : 'var(--text)' }}>
                      {/* ลำดับ Part No. → ชื่องาน → MAT (UI §6.21 · 2026-09-30) */}
                      {p.p_no && <span style={{ fontWeight: 800, fontSize: 12, fontFamily: 'ui-monospace, monospace', whiteSpace: 'nowrap', minWidth: 90 }}>{p.p_no}</span>}
                      <span style={{ fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: p.p_no ? 400 : 800 }}>{p.name}{!p.is_active && ' ⛔'}</span>
                      <span style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: sel ? 'var(--accent-ink)' : 'var(--muted)', whiteSpace: 'nowrap' }}>MAT {p.mat_no}</span>
                    </div>
                  );
                })}
              </div>
            ))}
            {!filteredProducts.length && <div style={{ padding: 16, fontSize: 12, color: 'var(--muted)' }}>{trI18n('ไม่พบสินค้า')}</div>}
          </div>
          )}
        </div>
      </div>

      {!selMat && <div style={{ ...card, textAlign: 'center', color: 'var(--muted)', padding: 40 }}>{trI18n('เลือกสินค้าด้านบนเพื่อดูประวัติ')}</div>}

      {selMat && (
        <>
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>
                  {groupMode && canGroup
                    ? <>🔗 {selMat.p_no} · {selMat.name} <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--blue)' }}>{trI18n('(รวม')} {groupMats.length} MAT SAP)</span></>
                    : <>{selMat.p_no ? `${selMat.p_no} · ` : ''}{selMat.name}</>}
                </div>
                {/* ลำดับ Part No. → ชื่องาน (บรรทัดบน) → MAT (บรรทัดล่าง) — UI §6.21 · 2026-09-30 */}
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  <span style={{ fontFamily: 'ui-monospace, monospace' }}>MAT {selMat.mat_no}</span> {trI18n('· ไลน์ปัจจุบัน')} <b>{selMat.line_name || '—'}</b> · CT {selMat.cycle_time_sec || '—'}s {!selMat.is_active && trI18n("· ⛔ ปิดใช้งาน")}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {canGroup && (
                  <button onClick={() => setGroupMode(g => !g)}
                    data-tip={`${trI18n("สินค้าที่ใช้เลขลูกค้า")} ${selMat.p_no} ${trI18n("เหมือนกัน — ต่างกันที่ปลายทางส่งลูกค้า")}`}
                    style={{ fontSize: 12, fontWeight: 700, padding: '7px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                      background: groupMode ? 'var(--blue)' : 'var(--bg2)', color: groupMode ? 'var(--accent-ink)' : 'var(--text)',
                      border: `1px solid ${groupMode ? 'var(--blue)' : 'var(--border2)'}` }}>
                    {groupMode ? `${trI18n("ดูรวมทั้งกลุ่ม")} (${groupMats.length}) — ${trI18n("กดเพื่อดูเฉพาะตัวนี้")}` : `${trI18n("ดูรวมทั้งกลุ่ม")} (${groupMats.length} MAT SAP)`}
                  </button>
                )}
                <button onClick={() => { setSelMat(null); setPickerOpen(true); setGroupMode(false); }}
                  style={{ fontSize: 12, fontWeight: 700, padding: '7px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                    background: 'var(--bg2-surf)', color: 'var(--text)', border: '1px solid var(--border2)' }}>
                  {trI18n('ปิด — เลือกสินค้าอื่น')}
                </button>
              </div>
            </div>
          </div>

          {/* โหมดกลุ่ม: เห็นว่าแต่ละเลข SAP ผลิตไปเท่าไหร่ (ไลน์เดียวกัน แต่คนละปลายทางลูกค้า) */}
          {groupMode && canGroup && byMat.length > 1 && (
            <CollapseCard id="bymat" title={trI18n('ผลิตแยกตาม MAT SAP')} count={`${byMat.length} ${trI18n("เลข")}`}>
              <div style={{ display: 'grid', gap: 7 }}>
                {byMat.map(r => {
                  const meta = groupMats.find(g => g.mat_no === r.mat);
                  return (
                    <div key={r.mat} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 190, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                        data-tip={meta?.name || undefined}>{r.mat}
                        <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {meta?.name || '—'}</span>
                      </div>
                      <div style={{ flex: 1, background: 'var(--bg2)', borderRadius: 'var(--r-md)', height: 18, overflow: 'hidden' }}>
                        <div style={{ width: `${Math.round(r.produced / Math.max(1, summary.produced) * 100)}%`, background: 'var(--accent)', height: '100%' }} />
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, width: 150, textAlign: 'right' }}>
                        {r.produced.toLocaleString()} {trI18n('ชิ้น ·')} {r.orders} {trI18n('ใบ')}{r.ng > 0 && ` · NG ${r.ng}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapseCard>
          )}

          {/* ⚠️ มีพี่น้องในกลุ่มแต่ยังดูตัวเดียว = ตัวเลขอาจไม่ใช่ภาพจริง ต้องบอก ห้ามเงียบ
              (ออเดอร์มักถูกบันทึกใต้ mat ตัวเดียวของกลุ่ม → ดูเดี่ยวเห็น "ขาด/เกิน" ที่ไม่จริง) */}
          {canGroup && !groupMode && (
            <div style={{ ...card, marginBottom: 16, borderColor: 'var(--blue-line)', background: 'var(--blue-dim)', padding: '10px 14px' }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--blue)' }}>
                {trI18n("สินค้านี้มีอีก")} {groupMats.length - 1} {trI18n('MAT SAP ที่เป็น product เดียวกัน (P/N')} {selMat.p_no})
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 3, lineHeight: 1.7 }}>
                {trI18n("แยกเลขกันที่")} <b>{trI18n('ปลายทางที่ส่งลูกค้า')}</b> — {groupMats.filter(g => g.mat_no !== selMat.mat_no).map(g => g.mat_no).join(' · ')}
                <br />{trI18n('ออเดอร์ลูกค้ามักถูกบันทึกใต้เลขเดียวของกลุ่ม →')} <b>{trI18n("ดูทีละตัวจะเห็นยอด \"ขาด/เกิน\" ที่ไม่ใช่ภาพจริง")}</b> {trI18n("กดปุ่ม 🔗 ด้านบนเพื่อดูรวม")}
              </div>
            </div>
          )}

          {/* สรุป */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(120px,100%),1fr))', gap: 10, marginBottom: 16 }}>
            {[
              { label: trI18n("จำนวนใบ"), value: summary.orders, color: 'var(--text)' },
              { label: trI18n("ผลิตได้รวม"), value: summary.produced.toLocaleString(), color: 'var(--green)' },
              { label: trI18n("เป้ารวม"), value: summary.target.toLocaleString(), color: 'var(--blue)' },
              { label: trI18n("NG รวม"), value: summary.ng.toLocaleString(), color: 'var(--red)' },
              { label: trI18n("ผลิตกี่ไลน์"), value: summary.linesUsed.length, color: 'var(--blue)' },
            ].map(s => (
              <div key={s.label} style={card}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n(s.label)}</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: s.color, lineHeight: 1.1 }}>{s.value}</div>
              </div>
            ))}
          </div>

          {/* แยกตามไลน์ */}
          {summary.byLine.length > 0 && (
            <CollapseCard id="byline" title={trI18n('ผลิตแยกตามไลน์')} count={summary.byLine.length}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {summary.byLine.map(l => (
                  <div key={l.line} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 130, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.line}</div>
                    <div style={{ flex: 1, background: 'var(--bg2)', borderRadius: 'var(--r-md)', height: 18, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.round(l.produced / Math.max(1, summary.produced) * 100)}%`, background: 'var(--accent)', height: '100%' }} />
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, width: 130, textAlign: 'right' }}>{l.produced.toLocaleString()} {trI18n('ชิ้น ·')} {l.orders} {trI18n('ใบ')}{l.ng > 0 && ` · NG ${l.ng}`}</div>
                  </div>
                ))}
              </div>
            </CollapseCard>
          )}

          {/* ── ผลิตเทียบกับความต้องการลูกค้า (2026-08-19 · คำสั่ง user) ──
              ตอบ "ผลิตพอกับที่ลูกค้าสั่งไหม · ต้องเร่งหรือชะลอ" ซึ่งเดิมดูไม่ได้เลย
              ⚠️ ไม่ผูกกับ daily.length — ไม่มีการผลิตเลย ยิ่งต้องเห็นว่าลูกค้าสั่งอยู่เท่าไหร่ */}
          <CollapseCard id="demand" title={trI18n('ผลิตเทียบกับความต้องการลูกค้า')} count={trI18n("ออเดอร์ + forecast")}>
            <DemandVsProduction products={activeMats} prodByDay={prodByDay} today={todayStr()} from={from} />
          </CollapseCard>

          {/* trend รายวัน */}
          {daily.length > 0 && (
            <CollapseCard id="daily" title={trI18n('ผลิตรายวัน')} count={`${daily.length} ${trI18n("วัน")}`}>
              {/* component กลาง — มีแกน Y + เส้น grid + ตัวเลขบนแท่ง (UI-CONVENTIONS §5.2) */}
              <DailyBars height={150} unit={trI18n(" ชิ้น")}
                data={daily.map(d => ({
                  key: d.d, label: fmtDate(d.d), empty: d.empty,
                  segs: [{ v: d.produced, color: 'var(--accent)', name: 'ผลิตดี' },
                    { v: d.ng, color: 'var(--red)', name: 'NG' }],
                }))} />
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{trI18n('■ ผลิตดี')}</span> · <span style={{ color: 'var(--red)', fontWeight: 700 }}>■ NG</span> · {trI18n("แท่งเตี้ยสีเทา = วันนั้นไม่มีการผลิต (แกนวันต่อเนื่อง ไม่ข้ามวัน) · สูงสุดในช่วง")} = {dailyMax.toLocaleString()} {trI18n("ชิ้น · ตัวเลขบนแท่ง = ผลิตดี+NG รวม")}
              </div>
            </CollapseCard>
          )}

          {/* ตารางใบผลิต — drill-down วัน → ไลน์·กะ → รายใบ (รายวันคือระดับหลัก รายใบดูเมื่อต้องเจาะ) */}
          <CollapseCard id="orders" title={trI18n('รายการใบผลิต')} count={`${dayGroups.length} ${trI18n("วัน")} · ${rows.length.toLocaleString()} ${trI18n("ใบ")}`}>
            {loading ? <div style={{ color: 'var(--muted)', fontSize: 12 }}>{trI18n('กำลังโหลด...')}</div> : rows.length === 0 ? <div style={{ color: 'var(--muted)', fontSize: 12 }}>{trI18n('ไม่มีการผลิตในช่วงนี้')}</div> : (
            <div style={{ overflowX: 'auto' }}>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>{trI18n("คลิกวันเพื่อแตกราย \"ไลน์·กะ\" · คลิกกะเพื่อแตกรายใบ")}</div>
              <table className="m-cards rec-list table-sticky" style={{ borderCollapse: 'collapse', width: '100%', minWidth: 760 }}>
                <thead><tr>
                  <th style={th}>{trI18n('วัน → ไลน์·กะ → ใบ')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>{trI18n('ใบ')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>{trI18n('เป้า')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>{trI18n('ผลิตได้')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>NG</th>
                  <th style={th}>{trI18n('สถานะ')}</th><th style={th}>{trI18n('เปิด–ปิด')}</th>
                </tr></thead>
                <tbody>
                  {(showAllDays ? dayGroups : dayGroups.slice(0, 45)).map(g => {
                    const dOpen = openDays.has(g.date);
                    return (
                      <Fragment key={g.date}>
                        <tr onClick={() => toggleSet(setOpenDays, g.date)} style={{ cursor: 'pointer' }}>
                          <td style={{ ...td, fontWeight: 800 }}>{dOpen ? '▾' : '▸'} {fmtDayFull(g.date)}</td>
                          <td style={{ ...td, textAlign: 'right' }}>{g.orders}</td>
                          <td style={{ ...td, textAlign: 'right' }}>{g.target.toLocaleString()}</td>
                          <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: 'var(--green)' }}>{g.produced.toLocaleString()}</td>
                          <td style={{ ...td, textAlign: 'right', color: g.ng ? 'var(--red)' : 'var(--muted)' }}>{g.ng || '—'}</td>
                          <td style={{ ...td, color: 'var(--muted)' }}>{g.shifts.map(s => s.shift === 'day' ? '☀️' : '🌙').join(' ')}</td>
                          <td style={td}></td>
                        </tr>
                        {dOpen && g.shifts.map(s => {
                          const sk = `${g.date}|${s.line}|${s.shift}`;
                          const sOpen = openShifts.has(sk);
                          return (
                            <Fragment key={sk}>
                              <tr onClick={() => toggleSet(setOpenShifts, sk)} style={{ cursor: 'pointer', background: 'var(--bg2)' }}>
                                <td style={{ ...td, paddingLeft: 28, fontWeight: 700 }}>{sOpen ? '▾' : '▸'} {s.shift === 'day' ? trI18n("☀️ กะเช้า") : trI18n("🌙 กะดึก")} · {s.line || '—'}</td>
                                <td style={{ ...td, textAlign: 'right' }}>{s.items.length}</td>
                                <td style={{ ...td, textAlign: 'right' }}>{s.target.toLocaleString()}</td>
                                <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: 'var(--green)' }}>{s.produced.toLocaleString()}</td>
                                <td style={{ ...td, textAlign: 'right', color: s.ng ? 'var(--red)' : 'var(--muted)' }}>{s.ng || '—'}</td>
                                <td style={td}></td><td style={td}></td>
                              </tr>
                              {sOpen && s.items.map(r => (
                                <tr key={r.id}>
                                  <td style={{ ...td, paddingLeft: 52, color: 'var(--muted)' }}>└ {r.prod_no || trI18n("ใบผลิต")}{r.machine_no ? ` · ${r.machine_no}` : ''}</td>
                                  <td style={td}></td>
                                  <td style={{ ...td, textAlign: 'right' }}>{(r.target || 0).toLocaleString()}</td>
                                  <td style={{ ...td, textAlign: 'right', color: 'var(--green)' }}>{(r.produced || 0).toLocaleString()}</td>
                                  <td style={{ ...td, textAlign: 'right', color: r.ng ? 'var(--red)' : 'var(--muted)' }}>{r.ng || '—'}</td>
                                  <td style={td}>{STATUS_TH(r.status)}</td>
                                  <td style={{ ...td, color: 'var(--muted)' }}>{fmtDT(r.opened_at)}{r.confirmed_at ? ` – ${fmtDT(r.confirmed_at)}` : ''}</td>
                                </tr>
                              ))}
                            </Fragment>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {!showAllDays && dayGroups.length > 45 && (
                <button onClick={() => setShowAllDays(true)}
                  style={{ marginTop: 8, fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                    background: 'var(--bg2-surf)', color: 'var(--text)', border: '1px solid var(--border2)' }}>
                  {trI18n('แสดงอีก')} {(dayGroups.length - 45).toLocaleString()} {trI18n('วัน (ทั้งหมด')} {dayGroups.length.toLocaleString()} {trI18n('วัน)')}
                </button>
              )}
            </div>
            )}
          </CollapseCard>

          {/* ประวัติการแก้ไขข้อมูลสินค้า (audit) — ว่าง = default พับ */}
          <CollapseCard id="audit" title={trI18n('ประวัติการแก้ไขข้อมูลสินค้า (ใครแก้อะไรเมื่อไหร่)')} count={audit.length} defaultOpen={audit.length > 0}>
            {audit.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {trI18n("ยังไม่มีประวัติ — ระบบ audit เริ่มเก็บหลัง")} apply migration <code>20260724_audit_log_dr.sql</code> ({trI18n("การแก้ไขก่อนหน้านั้นไม่ถูกบันทึก")})
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {audit.map((a, i) => (
                  <div key={i} style={{ borderLeft: '3px solid var(--accent2)', paddingLeft: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {fmtDT(a.changed_at)} · {a.action} {trI18n('· โดย')} <b>{a.actor || trI18n('(ไม่ทราบผู้แก้)')}</b>
                    </div>
                    {a.action === 'UPDATE' && (a.changed_fields || []).map(f => (
                      <div key={f} style={{ fontSize: 12 }}>
                        <b>{AUDIT_FIELD_TH[f] || f}</b>: <span style={{ color: 'var(--red)' }}>{String(a.old_data?.[f] ?? '—')}</span> → <span style={{ color: 'var(--green)' }}>{String(a.new_data?.[f] ?? '—')}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </CollapseCard>
        </>
      )}
    </Page>
  );
}
