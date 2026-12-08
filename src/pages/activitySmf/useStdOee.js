/* ══ 📈 ตัวโหลดข้อมูลจอ Std OEE ของจุดโปรเจค OEE (1 ไลน์ · 1 วันงาน · กะเช้า+ดึก) — สูตรอยู่ stdOee.js (06/12 · loop smf01) ══
   · DR (anon): production_sessions ของไลน์วันนั้น → downtime_logs / prod_orders / defect_logs ผ่าน fetchByIds
   · master ผ่าน cache กลาง (CT · คู่ RH/LH · นโยบายพัก · ของกลางที่ไม่หารเลน · ชื่อพาร์ท) — key เดียวกับจอ OEE อื่น
   · Main: เป้า OEE ของไลน์/กรุ๊ป (oee_targets · A×P×Q · ไล่สายบนแบบ LineOeeBoard) + จุดเครื่องบนรูปไลน์ (act03_site_point)
   · กะเปิด = `computeLiveOee` (อาร์กิวเมนต์ชุดเดียวกับ /line-oee) · กะปิด = ค่าที่ stamp
   · realtime ผ่าน `useLiveBoard` (เพดาน + poll ข้ามรอบ) · guard คำตอบเก่า `useLatestRequest`
   · พลาดชิ้นไหน = `partial` + ข้อความ ให้จอเขียนบอก (ห้ามโชว์ 0 เงียบ)
   🔌 ต่อ PLC (Node-RED → HTTP) ทีหลัง: เติม state/stroke ที่นี่ — จอ (stdOeePanel) ไม่ต้องเปลี่ยน */
import { useCallback, useState } from 'react';
import { supabase, supabaseDR } from '../../supabaseClient';
import { SESSION_STATUSES_REAL } from '../../utils/sessionStatus';
import { fetchByIds } from '../../utils/fetchByIds';
import { loadBreakPolicies, loadCtKanban, loadCtProducts } from '../../utils/oeeMasters';
import { loadAffectsLanes } from '../../utils/affectsLanes';
import { loadLinesRes } from '../../utils/useProductionLines';
import { loadProductsMaster } from '../../utils/useProducts';
import { getAncestorNames } from '../../utils/lineHierarchy';
import { flowModeOf, parallelUnitsOf } from '../../utils/lineTypes';
import { buildCtMap, breakIntervalsIn, computeLiveOee, computeSessionOee, ngByMatFrom, isTrialDefect, defectQty, QBIN_EMBED, shiftStartDate } from '../../utils/oee';
import { useLiveBoard } from '../../utils/useLiveBoard';
import { useLatestRequest } from '../../utils/useLatestRequest';
import { breakdownMin, dieChanges, dtIsOpen, machineStates, partRows, shiftFrame, sphOf, timelineSegments } from './stdOee.js';

const SESS_COLS = 'id, line_name, work_date, shift, status, start_time, end_time, shift_min, oee, oee_a, oee_p, oee_q, actual_qty, qty_ng, qty_suspect, qty_repair';
const DT_COLS = `id, session_id, started_at, ended_at, duration_min, machine_no, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min, six_big_loss)`;
const ORD_COLS = 'id, session_id, status, qty, qty_ok, qty_actual, qty_target, mat_no, opened_at, confirmed_at, stopped_at';
const DEF_COLS = `id, session_id, qty_ng, qty_suspect, qty_repair, is_trial, prod_orders(mat_no), excl_from_q, dr_defect_types(name_th, excl_from_q), ${QBIN_EMBED}`;
const DEFAULT_TARGET = { a: 90, p: 90, q: 99 };
const MIN = 60000;

/** ช่วงเวลาที่กะกินจริง (ms) — เริ่มด้วยกติกาเดียวกับ computeLiveOee (`shiftStartDate`) · จบ = end_time → shift_min → (กะเปิด) ตอนนี้ */
function sessionSpan(s, nowMs) {
  if (!s?.start_time || !s.work_date) return null;
  const hm = String(s.start_time).slice(0, 5);
  const st = new Date(`${shiftStartDate(s.work_date, hm, s.shift)}T${hm}:00`).getTime();
  if (!Number.isFinite(st)) return null;
  let en = null, known = false;
  if (s.end_time) {
    en = new Date(`${shiftStartDate(s.work_date, hm, s.shift)}T${String(s.end_time).slice(0, 5)}:00`).getTime();
    if (Number.isFinite(en) && en <= st) en += 86400000;
    known = Number.isFinite(en);
  }
  if (!known && Number(s.shift_min) > 0) { en = st + Number(s.shift_min) * MIN; known = true; }
  if (!known) en = s.status === 'open' ? nowMs : st;
  return { st, en: Math.max(st, en), endKnown: known };
}

export default function useStdOee({ lineName, workDate, siteId }) {
  const [got, setGot] = useState(null);
  const begin = useLatestRequest();

  const load = useCallback(async () => {
    if (!lineName || !workDate) { setGot({ key: `${lineName}|${workDate}`, error: 'จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค' }); return; }
    const live = begin();
    const nowMs = Date.now();
    const notes = [];
    const { data: sess, error: e1 } = await supabaseDR.from('production_sessions').select(SESS_COLS)
      .eq('line_name', lineName).eq('work_date', workDate).in('status', SESSION_STATUSES_REAL).order('id');
    if (!live()) return;
    if (e1) { setGot({ key: `${lineName}|${workDate}`, error: `โหลดกะผลิตไม่ได้: ${e1.message}` }); return; }
    const sessions = sess || [];
    const ids = sessions.map(s => s.id);

    const [dtR, ordR, defR, prods, kstds, breaks, affects, master, linesRes, ptR] = await Promise.all([
      fetchByIds(ids, c => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', c)),
      fetchByIds(ids, c => supabaseDR.from('prod_orders').select(ORD_COLS).in('session_id', c)),
      fetchByIds(ids, c => supabaseDR.from('defect_logs').select(DEF_COLS).in('session_id', c)),
      loadCtProducts().catch(() => null),
      loadCtKanban().catch(() => null),
      loadBreakPolicies().catch(() => null),
      loadAffectsLanes().catch(() => ({})),
      loadProductsMaster().catch(() => null),
      loadLinesRes(),
      siteId ? supabase.from('act03_site_point').select('act_point, machine_no, label, kind, x, y, sort_no').eq('act_site', siteId).order('sort_no').order('machine_no') : Promise.resolve({ data: [] }),
    ]);
    if (!live()) return;
    if (dtR.error || dtR.truncated) notes.push(`โหลด downtime ไม่ครบ${dtR.error ? `: ${dtR.error}` : ''}`);
    if (ordR.error || ordR.truncated) notes.push(`โหลดใบผลิตไม่ครบ${ordR.error ? `: ${ordR.error}` : ''}`);
    if (defR.error || defR.truncated) notes.push(`โหลดของเสียไม่ครบ${defR.error ? `: ${defR.error}` : ''}`);
    if (prods == null || kstds == null) notes.push('โหลด CT ไม่ได้ — %P / SPH เป้า อาจว่าง');
    if (breaks == null) notes.push('โหลดนโยบายพักไม่ได้ — ไทม์ไลน์ไม่แสดงช่วงพัก');
    if (master == null) notes.push('โหลดชื่อพาร์ทไม่ได้');
    if (ptR.error) notes.push(`โหลดจุดเครื่องไม่ได้: ${ptR.error.message}`);

    /* เป้า OEE: ตั้งที่ไลน์/กรุ๊ป (oee_targets) — ไลน์ลูกไล่ขึ้นสายบน · ไม่มี = มาตรฐาน 90×90×99 + เขียนบอก */
    const lines = linesRes?.data || [];
    const tgNames = [lineName, ...getAncestorNames(lines, lineName)];
    const tg = await supabase.from('oee_targets').select('group_name, target_a, target_p, target_q').in('group_name', tgNames);
    if (!live()) return;
    if (tg.error) notes.push(`โหลดเป้า OEE ไม่ได้ — ใช้เป้ามาตรฐาน: ${tg.error.message}`);
    const tgBy = Object.fromEntries((tg.data || []).map(r => [r.group_name, r]));
    const tgName = tgNames.find(n => tgBy[n]) || null;
    const t = tgName ? tgBy[tgName] : null;
    const target = {
      a: Number(t?.target_a) || DEFAULT_TARGET.a, p: Number(t?.target_p) || DEFAULT_TARGET.p, q: Number(t?.target_q) || DEFAULT_TARGET.q,
      from: tgName, isDefault: !tgName,
    };
    target.oee = Math.round((target.a * target.p * target.q) / 1e2) / 1e2;

    const ctMap = buildCtMap({ kanbanStds: kstds || [], products: prods || [] });
    const pairMap = prods ? {} : null;
    const procByMat = {};
    (prods || []).forEach(p => { procByMat[p.mat_no] = p.process_type; if (p.pair_mat_no) pairMap[p.mat_no] = p.pair_mat_no; });
    const pairOf = (m) => pairMap?.[m] || null;
    /* ทะเบียนสินค้าของ computeSessionOee = ชื่อ/P/No/คู่ (master) + CT ต่อด้วย MAT — ชุดเดียวกับ useProd800 */
    const ctProdBy = new Map((prods || []).map(p => [p.mat_no, p]));
    const sessProducts = (master || []).map(p => ({ ...p, cycle_time_sec: ctProdBy.get(p.mat_no)?.cycle_time_sec ?? null, pair_mat_no: ctProdBy.get(p.mat_no)?.pair_mat_no ?? p.pair_mat_no ?? null }));
    for (const p of prods || []) if (!sessProducts.some(x => x.mat_no === p.mat_no)) sessProducts.push(p);
    const nowHm = new Date(nowMs).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false });
    const products = new Map((master || []).map(p => [p.mat_no, p]));
    const lineCfg = lines.find(l => l.name === lineName) || null;
    const by = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.session_id)) m.set(r.session_id, []); m.get(r.session_id).push(r); } return m; };
    const dtBy = by(dtR.rows), ordBy = by(ordR.rows), defBy = by(defR.rows);

    const shifts = {};
    for (const sh of ['day', 'night']) {
      const frame = shiftFrame(workDate, sh);
      const list = sessions.filter(s => (s.shift === 'night' ? 'night' : 'day') === sh);
      const s = list.find(x => x.status === 'open') || list[list.length - 1] || null;
      const dts = list.flatMap(x => dtBy.get(x.id) || []);
      const spans = list.map(x => sessionSpan(x, nowMs)).filter(Boolean);
      const bands = (breaks || []).length ? spans.flatMap(sp => breakIntervalsIn({
        // กะที่ยังไม่รู้เวลาเลิก = ไม่วางพักที่ผูกปลายกะ (ห้ามเดาเวลาเลิก · กติกาเดียวกับ computeLiveOee)
        policies: sp.endKnown ? breaks : breaks.filter(p => p.anchor !== 'shift_end'),
        startMs: sp.st, endMs: sp.en, workDate, shift: sh, shiftEndMs: sp.endKnown ? sp.en : null,
        processType: (ordBy.get(s?.id) || []).map(o => procByMat[o.mat_no]).find(Boolean) || null, lineName,
      })) : [];
      const tl = timelineSegments({ frame, spans, downtimes: dts, breaks: bands, nowMs });
      if (!s) { shifts[sh] = { frame, session: null, timeline: tl.segs, noTime: tl.noTime }; continue; }

      const orders = ordBy.get(s.id) || [];
      const defects = defBy.get(s.id) || [];
      const sdts = dtBy.get(s.id) || [];
      let k;
      if (s.status === 'open') {
        const lv = computeLiveOee({
          session: s, orders, downtimes: sdts, ctMap, workDate, nowMs,
          ngQty: defects.filter(d => !isTrialDefect(d)).reduce((a, d) => a + defectQty(d), 0),
          ngForP: ngByMatFrom(defects, orders),
          parallelN: parallelUnitsOf(lineCfg),
          parallelCap: flowModeOf(lineCfg?.flow_mode) === 'parallel_machine' ? parallelUnitsOf(lineCfg) : 1,
          breakPolicies: breaks || [], processType: orders.map(o => procByMat[o.mat_no]).find(Boolean) || null,
          pairMap, affectsLanes: affects,
        });
        k = { oee: lv?.oee ?? null, a: lv?.A ?? null, p: lv?.P ?? null, q: lv?.Q ?? null, runMin: lv?.runMin ?? null, loadMin: lv?.elapsedMin ?? null, live: true, matsNoCt: lv?.matsNoCt || [] };
        /* 08/12 OEE "เฉพาะงานที่กำลังผลิต" (คำสั่ง user) = สูตรปิดกะตัวเดิม `computeSessionOee().byProduct` คิดแบบ "ถ้าปิดตอนนี้"
           (ใบที่เปิดอยู่ถือว่าหยุด ณ ตอนนี้ — กลไกเดียวกับฟอร์มปิดกะ) · ไม่มีสูตรใหม่ · คิดไม่ได้ = เขียนบอก ห้ามเงียบ */
        try {
          const openIds = orders.filter(o => o.status === 'open').map(o => o.id);
          const so = computeSessionOee({
            session: s, orders, downtimes: sdts, defects, products: sessProducts, kanbanStds: kstds || [], breakPolicies: breaks || [],
            processType: orders.map(o => procByMat[o.mat_no]).find(Boolean) || null, lineFlow: lineCfg || {}, affectsLanes: affects,
            endTime: nowHm, carryQtyActual: {}, matTimeOverride: {},
            carryOverDecisions: Object.fromEntries(openIds.map(id => [id, true])), carryStopTime: Object.fromEntries(openIds.map(id => [id, nowHm])),
          });
          k.byProduct = so?.byProduct || [];
        } catch (e) {
          k.byProduct = null;
          notes.push(`คิด OEE รายงานปัจจุบันไม่ได้: ${e?.message || e}`);
        }
      } else {
        const a = s.oee_a != null ? Number(s.oee_a) : null;
        k = { oee: s.oee != null ? Number(s.oee) : null, a, p: s.oee_p != null ? Number(s.oee_p) : null, q: s.oee_q != null ? Number(s.oee_q) : null,
          runMin: a != null && Number(s.shift_min) > 0 ? Math.round((Number(s.shift_min) * a) / 100) : null, loadMin: Number(s.shift_min) > 0 ? Number(s.shift_min) : null, live: false, matsNoCt: [] };
      }
      const parts = partRows({ orders, defects, ctMap, pairOf, products, downtimes: sdts, nowMs, frame });
      shifts[sh] = {
        frame, session: s, sessions: list, kpi: k, parts, sph: sphOf(parts, k.runMin),
        loadMin: k.loadMin, produced: parts.reduce((t, r) => t + (Number(r.produced) || 0), 0),
        breakdownMin: breakdownMin(sdts, nowMs), dies: dieChanges(sdts, nowMs),
        openDts: s.status === 'open' ? sdts.filter(dtIsOpen) : [], timeline: tl.segs, noTime: tl.noTime,
      };
    }
    setGot({ key: `${lineName}|${workDate}`, nowMs, shifts, target, points: ptR.data || [], notes, sessionsN: sessions.length,
      machineStatesOf: (sh) => machineStates({ points: ptR.data || [], openDowntimes: shifts[sh]?.openDts || [], live: shifts[sh]?.session?.status === 'open' }) });
  }, [lineName, workDate, siteId, begin]);

  useLiveBoard(load, { tables: ['production_sessions', 'prod_orders', 'downtime_logs', 'defect_logs'], topic: 'smf-std-oee' });
  return got && got.key === `${lineName}|${workDate}` ? got : null;
}
