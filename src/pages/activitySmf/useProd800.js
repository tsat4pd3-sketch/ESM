/* ══ 📑 ตัวโหลดหน้า Production-Summary + Dies Change Time Standard ของจุด OEE (1 ไลน์ · ช่วงวันที่) — 06/12 · loop smf01 ══
   · DR (anon): production_sessions ของไลน์ในช่วง (กะที่ปิดแล้ว/รอปิด) → prod_orders / downtime_logs / defect_logs ผ่าน fetchByIds
   · OEE รายพาร์ท = `computeSessionOee().byProduct` ทีละกะ (ตัวเดียวกับ /oee-analytics — อาร์กิวเมนต์ชุดเดียวกับ `aggregateByProduct`)
   · มาตรฐานเปลี่ยนแม่พิมพ์ = `press_setup_rules` + `die_sets` → `setupMinutes()` (prod800.js)
   · 09/12 ถอดเพดาน 31 วัน — ใช้ช่วงที่ตัวกรองบอกเต็ม (user: ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน · ช้าได้ ห้ามตัด) · กะดึงครบทุกหน้า (fetchAllPages)
   · กะที่ยังเปิด = ไม่อยู่ในรายงาน Production-Summary / Summary Overall (ดูที่ Line Monitor OEE) + เขียนบอกจำนวน · BREAKDOWN รวมกะเปิดด้วย */
import { useCallback, useState } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { SESSION_STATUSES_REAL } from '../../utils/sessionStatus';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { loadBreakPolicies, loadCtKanban, loadCtProducts } from '../../utils/oeeMasters';
import { loadAffectsLanes } from '../../utils/affectsLanes';
import { loadLinesRes } from '../../utils/useProductionLines';
import { loadProductsMaster } from '../../utils/useProducts';
import { computeSessionOee, QBIN_EMBED, readCtSnapshot } from '../../utils/oee';
import { resolveSetupRule } from '../../utils/pressSetup';
import { useLiveBoard } from '../../utils/useLiveBoard';
import { useLatestRequest } from '../../utils/useLatestRequest';
import { breakdownRows, dieChangeRows, sortRange, summaryRows, timeSummary } from './prod800.js';

const SESS_COLS = 'id, line_name, work_date, shift, status, start_time, end_time, shift_min, ct_snapshot, break_snapshot, close_input_snapshot';
const DT_COLS = 'id, session_id, started_at, ended_at, duration_min, machine_no, mat_no, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min, six_big_loss)';
const ORD_COLS = 'id, session_id, status, qty, qty_ok, qty_actual, qty_target, mat_no, opened_at, confirmed_at, stopped_at';
const DEF_COLS = `id, session_id, prod_order_id, qty_ng, qty_suspect, qty_repair, is_trial, prod_orders(mat_no), excl_from_q, dr_defect_types(name_th, excl_from_q), ${QBIN_EMBED}`;

export default function useProd800({ lineName, from, to }) {
  const [got, setGot] = useState(null);
  const begin = useLatestRequest();
  const key = `${lineName}|${from}|${to}`;

  const load = useCallback(async () => {
    const k = `${lineName}|${from}|${to}`;
    if (!lineName) { setGot({ key: k, error: 'จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค' }); return; }
    const live = begin();
    const nowMs = Date.now();
    const rg = sortRange(from, to);
    const notes = [];
    const sessR = await fetchAllPages(() => supabaseDR.from('production_sessions').select(SESS_COLS)
      .eq('line_name', lineName).gte('work_date', rg.from).lte('work_date', rg.to)
      .in('status', SESSION_STATUSES_REAL), { orderBy: ['work_date', 'id'], maxPages: 1000 });
    if (!live()) return;
    if (sessR.error) { setGot({ key: k, error: `โหลดกะผลิตไม่ได้: ${sessR.error}` }); return; }
    if (sessR.truncated) notes.push('กะผลิตเยอะเกินเพดาน — โหลดไม่ครบ');
    const all = sessR.rows;
    const openN = all.filter(s => s.status === 'open').length;
    /* 08/12 user ตัดคำเตือน "กะที่ยังเปิด…" ออก — รายงานนับเฉพาะกะที่ปิดแล้ว (กะสดดูที่ Line Monitor OEE) · openN ยังส่งออกไปให้จออ่านได้ */
    const sessions = all.filter(s => s.status !== 'open');
    const ids = all.map(s => s.id);

    const [dtR, ordR, defR, ctProds, kstds, breaks, affects, master, linesRes, dieR, ruleR] = await Promise.all([
      fetchByIds(ids, c => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', c)),
      fetchByIds(ids, c => supabaseDR.from('prod_orders').select(ORD_COLS).in('session_id', c)),
      fetchByIds(sessions.map(s => s.id), c => supabaseDR.from('defect_logs').select(DEF_COLS).in('session_id', c)),
      loadCtProducts().catch(() => null),
      loadCtKanban().catch(() => null),
      loadBreakPolicies().catch(() => null),
      loadAffectsLanes().catch(() => ({})),
      loadProductsMaster().catch(() => null),
      loadLinesRes(),
      supabaseDR.from('die_sets').select('id, set_code, mat_no, mat_no_2, equipment_die(die_height_mm)').eq('is_active', true),
      supabaseDR.from('press_setup_rules').select('*').eq('is_active', true),
    ]);
    if (!live()) return;
    if (dtR.error || dtR.truncated) notes.push(`โหลด downtime ไม่ครบ${dtR.error ? `: ${dtR.error}` : ''}`);
    if (ordR.error || ordR.truncated) notes.push(`โหลดใบผลิตไม่ครบ${ordR.error ? `: ${ordR.error}` : ''}`);
    if (defR.error || defR.truncated) notes.push(`โหลดของเสียไม่ครบ${defR.error ? `: ${defR.error}` : ''}`);
    if (ctProds == null || kstds == null) notes.push('โหลด CT ไม่ได้ — พาร์ทที่ไม่รู้ CT จะไม่อยู่ในตาราง');
    if (breaks == null) notes.push('โหลดนโยบายพักไม่ได้ — %A อาจคลาด');
    if (master == null) notes.push('โหลดชื่อพาร์ทไม่ได้');
    if (dieR.error) notes.push(`โหลดทะเบียนแม่พิมพ์ไม่ได้ — มาตรฐานเปลี่ยนแม่พิมพ์ใช้เวลาฐานเท่านั้น: ${dieR.error.message}`);
    if (ruleR.error) notes.push(`โหลดกฎเวลาเปลี่ยนรุ่นไม่ได้: ${ruleR.error.message}`);

    /* ทะเบียนสินค้าที่ computeSessionOee ใช้ = ชื่อ/P/No/คู่ (master) + CT (ctProds) ต่อกันด้วย MAT */
    const ctBy = new Map((ctProds || []).map(p => [p.mat_no, p]));
    const prods = (master || []).map(p => ({ ...p, cycle_time_sec: ctBy.get(p.mat_no)?.cycle_time_sec ?? null }));
    for (const p of ctProds || []) if (!prods.some(x => x.mat_no === p.mat_no)) prods.push(p);
    const products = new Map(prods.map(p => [p.mat_no, p]));
    const lineFlow = (linesRes?.data || []).find(l => l.name === lineName) || {};
    const by = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.session_id)) m.set(r.session_id, []); m.get(r.session_id).push(r); } return m; };
    const dtBy = by(dtR.rows), ordBy = by(ordR.rows), defBy = by(defR.rows);

    const results = [];
    let unknownQty = 0, failed = 0;
    for (const s of sessions) {
      const os = ordBy.get(s.id) || [];
      if (!os.length) continue;
      try {
        const R = computeSessionOee({
          session: s, orders: os, downtimes: dtBy.get(s.id) || [], defects: defBy.get(s.id) || [],
          products: prods, kanbanStds: kstds || [], breakPolicies: breaks || [],
          processType: os.map(o => products.get(o.mat_no)?.process_type).find(Boolean) || null,
          lineFlow, affectsLanes: affects, endTime: s.end_time || null,
        });
        unknownQty += Number(R?.unknownQty) || 0;
        results.push({ session: s, R });
      } catch { failed++; }
    }
    if (failed) notes.push(`คิด OEE ไม่ได้ ${failed} กะ`);

    const rule = resolveSetupRule(ruleR.data || [], { lineName });
    const dies = dieChangeRows({ downtimes: dtR.rows, orders: ordR.rows, dieSets: dieR.data || [], rule, products, nowMs });
    const sessById = new Map(all.map(s => [s.id, s]));
    const closedIds = new Set(sessions.map(s => s.id));
    const breakdown = breakdownRows({ downtimes: dtR.rows, sessById, products, nowMs });
    /* 09/12 Summary Overall: ตารางสาเหตุ (loss) ต้องนับ "ชุดกะเดียวกับ" ตารางเวลา = กะที่คิด OEE ได้ (ปิดแล้ว + มีใบผลิต)
       เดิมตารางเวลานับเฉพาะกะมีใบผลิต แต่ตาราง loss นับทุกกะที่ปิด ⇒ ตัวกรองเดียวกันได้ 2 ชุดข้อมูล
       ใบ downtime ของกะที่ปิดแต่ไม่มีใบผลิต/คิดไม่ได้ = ไม่นับ + ส่งจำนวนออกไปให้จอเขียนบอก (ดูครบที่ BREAKDOWN) */
    const oeeIds = new Set(results.map(r => r.session.id));
    const breakdownOee = breakdown.filter(r => oeeIds.has(r.sessionId));
    const skipped = breakdown.filter(r => closedIds.has(r.sessionId) && !oeeIds.has(r.sessionId));
    const dtSkipped = { n: skipped.length, min: Math.round(skipped.reduce((a, r) => a + (r.min || 0), 0)) };
    /* 22/12 (user ตัดสินข้อ 9 แบบ ก) — OEE รายพาร์ทคิดสดจากข้อมูลกะ · กะเก่าที่ไม่มี CT ตรึงตอนปิดกะ (`ct_snapshot`)
       ใช้ CT ในทะเบียนวันนี้ ⇒ นับให้จอเขียนบอก (ไม่ซ่อนกะ ไม่ดัดค่า) */
    const ctLiveN = results.filter(r => !readCtSnapshot(r.session)).length;
    setGot({ key: k, range: rg, rows: summaryRows(results, products), unknownQty, dies, rule, notes, sessionsN: sessions.length, openN, nowMs,
      breakdown, breakdownOee, dtSkipped, time: timeSummary(results), oeeSessN: results.length, ctLiveN });
  }, [lineName, from, to, begin]);

  useLiveBoard(load, { tables: ['production_sessions', 'prod_orders', 'downtime_logs', 'defect_logs'], topic: 'smf-prod800' });
  return got && got.key === key ? got : null;
}
