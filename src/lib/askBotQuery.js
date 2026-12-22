/* ══ 💬 askBotQuery — "เครื่องมือ" ของแชทถามข้อมูล: คำถามที่อ่านแล้ว → ยิงฐาน → คำตอบ (2026-11-19) ══
   ใครใช้: `components/AskBot.jsx` เท่านั้น · ตอนอัปเกรดเป็น AI ให้ AI เรียกฟังก์ชันชุดนี้ต่อได้ตรงๆ

   🔴 กติกาที่ห้ามแหก
   · **รันในเบราว์เซอร์ของผู้ถาม = เห็นเท่าที่จอเห็น** — ตัดขอบเขตด้วย `lineScope()` ตัวเดียวกับทุกจอ
     ไลน์นอกขอบเขต = ไม่ตอบ + บอกว่าไม่อยู่ในขอบเขต (ห้ามเงียบ) · ตัดแถวทิ้ง = บอกจำนวนที่ซ่อน
   · **นับเฉพาะกะที่ปิดแล้ว** (ค่า stamp ตอนปิดกะ = ชุดเดียวกับ /oee-analytics แท็บแนวโน้ม/พาเรโต)
     กะที่ยังเปิด/รออนุมัติปิด **ต้องเขียนว่ามีกี่กะที่ยังไม่นับ** · ใบโมฆะ (void) ไม่นับ
   · อ่านไม่ได้ = บอกว่าอ่านไม่ได้ **ห้ามตอบ 0** (กฎเขียน DB ข้อ 12 "จอโกหก")
   · ทะเบียนไลน์อ่านผ่าน `loadProductionLines()` · ทะเบียนสินค้าผ่าน `loadProductsMaster()` (cache กลาง)
   📄 docs/modules/askbot.md */
import { supabase, supabaseDR } from '../supabaseClient';
import { loadProductionLines } from '../utils/useProductionLines';
import { loadProductsMaster } from '../utils/useProducts';
import { loadOpInfo } from '../utils/opItems';
import { lineScope } from '../utils/sectionScope';
import { getLineFamily, getAncestorNames } from '../utils/lineHierarchy';
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import { SESSION_STATUSES_LIVE, SESSION_STATUSES_REAL } from '../utils/sessionStatus';
import { loadBreakPolicies } from '../utils/oeeMasters';
import { loadAffectsLanes, affectsLanesLoadFail } from '../utils/affectsLanes';
import { QBIN_EMBED } from '../utils/oee';
import { dtOpenKind } from '../utils/downtimeRules';
import { OPEN_MO_STATUSES, MO_STATUS_LABEL } from '../utils/mtnStepPerm';
import { canAccessPage } from '../utils/permissions';
import { partCoreOf } from '../utils/partGroup';
import { CLAIM_STATUS_LABEL, CLAIM_SEVERITY_LABEL } from '../utils/claimLabels';
import { monthLabel, SOURCE_META } from '../utils/energy';
import { loadMinAlerts } from './minDemandOps';
import { releaseDueRows, openLotMats } from '../utils/kanbanReleaseDue';
import { stockState } from '../utils/spareRank';
import { CHECKIN_UNIT_COLS, logLineIdOf, logSectionOf } from '../utils/checkinUnit';
import {
  INTENTS, parseQuestion, defaultPeriod, matchSubject, oeeSummary, downtimeTop, productionTotals,
  sectionOfSubject, matchEmployees, absentRanking, absentKindOf, isPartialAbsent,
  rankLinesByOee, openDowntimeList, moOpenSummary, fourMPendingSummary, defectTop, attendanceSummary, makeShiftOf, applyHelpers,
  scrapReportSummary, SCRAP_STATUS_LABEL,
  fmtInt, fmtPct, ASK_HINTS, monthKeysBetween, electricitySummary,
  dayFromText, FOUR_M_CATS, fourMByCategory, fourMManMentions, machineStops, childLotSummary, claimsForPart, claimLotMatch,
  STOCK_KINDS, STOCK_KIND_HINTS, NEAR_MIN_RATIO, isNearMin, wantsNearMin, searchTerms, dtMatchesTerms, isHelpQuestion, followUpText, periodOnlyHints, SHIFT_LABEL, dtMonthly, oeeTrendLink, qtyMonthly, groupByMonth,
} from '../utils/askBot';
import { ALL_FROM, bucketLabel } from '../utils/timeRange';

const NOT_UNDERSTOOD = (extra = '', unanswered = 'not_understood') => ({
  unanswered,
  text: `${extra ? `${extra}\n` : ''}ยังไม่เข้าใจคำถามนี้ — ตอนนี้ถามได้แบบนี้:`,
  hints: ASK_HINTS,
});
const fail = (what, err) => ({ text: `⚠️ อ่าน${what}ไม่สำเร็จ — ยังตอบไม่ได้ (ไม่ใช่ "ไม่มีข้อมูล")\n${String(err?.message || err || '').slice(0, 120)}`.trim() });

/** ตัวไลน์ "ตัวเอง + ไลน์ลูกทั้งหมด" (ไม่เอาไลน์แม่ — ถาม 060 ต้องไม่ลากทั้งส่วนงานมาด้วย) */
function selfAndDescendants(all, name) {
  const up = new Set(getAncestorNames(all, name));
  return getLineFamily(all, name).map(l => l.name).filter(n => !up.has(n));
}

/** ไลน์ที่ผู้ถามเห็นได้ — `null` = ไม่จำกัด */
function visibleSet(ctx, lines) {
  const r = lineScope({ role: ctx.role, lineId: ctx.lineId, sections: ctx.sections || [], lines, scopeIdx: ctx.scopeIdx || null });
  return { names: r.unlimited ? null : new Set(r.names), unsure: !!r.unsure };
}

async function closedAndOpen(period, lineNames, cols) {
  const run = (statusFilter) => fetchAllPages(() => {
    let q = supabaseDR.from('production_sessions').select(period.shift && !/\bshift\b/.test(cols) ? `${cols}, shift` : cols)
      .gte('work_date', period.from).lte('work_date', period.to);
    q = statusFilter(q);
    if (period.shift) q = q.eq('shift', period.shift);      // กะเช้า/กะดึก/กะนี้ (20/11)
    if (lineNames) q = q.in('line_name', lineNames);
    return q;
  }, { orderBy: ['work_date', 'id'] });
  const [closed, open] = await Promise.all([
    run(q => q.eq('status', 'closed')),
    run(q => q.in('status', SESSION_STATUSES_LIVE)),
  ]);
  /* กรองซ้ำฝั่งเบราว์เซอร์ — ขอบเขตคือด่านความเป็นส่วนตัวของข้อมูล ห้ามพึ่งตัวกรองคิวรีชั้นเดียว
     (เจอใน harness: ตัวกรอง .in() หลุด = ไลน์นอกขอบเขตโผล่ในอันดับ OEE ต่ำสุด) */
  if (lineNames) {
    const ok = new Set(lineNames);
    for (const r of [closed, open]) r.rows = r.rows.filter(x => !('line_name' in x) || ok.has(x.line_name));
  }
  if (period.shift) for (const r of [closed, open]) r.rows = r.rows.filter(x => !('shift' in x) || x.shift === period.shift);
  return { closed, open };
}

/* คอลัมน์ downtime ชุดเดียวของแชท — `started_at/ended_at` ให้ตัดช่วงพักได้ · `planned_cap_min` ให้เพดานหยุดตามแผนทำงาน */
const DT_COLS = 'id, session_id, started_at, ended_at, duration_min, machine_no, description, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min)';

/* ยอดผลิต: กะที่ยังเปิดถูกรวมแล้ว แต่ยอดยังขยับได้ — ต้องบอก */
const liveNote = (n) => (n ? `🟢 รวมกะที่กำลังเดิน ${n} กะ — ยอดยังเพิ่มได้` : null);
const openNote = (n) => (n ? `⏳ มีกะที่ยังไม่ปิด ${n} กะในช่วงนี้ — ยังไม่นับ` : null);

/* ── เครื่องมือ 1: OEE ไลน์ ───────────────────────────────────────────── */
async function toolOee({ lineName, period, all, vis, chart = null }) {
  /* ไม่ระบุไลน์ (ใช้จาก "สถานการณ์" · 10/12) = ทุกไลน์ในขอบเขต · สูตรเดียวกัน */
  const names = lineName ? selfAndDescendants(all, lineName).filter(n => !vis.names || vis.names.has(n))
    : (vis.names ? [...vis.names] : null);
  /* 🔗 ขอกราฟรายเดือน (22/12 · คำสั่ง user) — กราฟมีอยู่แล้วที่แท็บแนวโน้ม ⇒ ไม่โหลดข้อมูล ไม่วาดซ้ำ แค่ส่งลิงก์ที่ตั้งตัวกรองให้ */
  if (chart === 'month') {
    const kids = lineName && names.length > 1;
    return { source: `OEE ${lineName ? `ไลน์ ${lineName}${kids ? ` (รวมไลน์ลูก ${names.length - 1} ไลน์)` : ''}` : whoText(null, vis)} · ${period.label.replace(/ · กะ.*$/, '')}`,
      text: 'กราฟ OEE รายเดือนมีอยู่แล้วที่แท็บ "แนวโน้ม" — กดปุ่มด้านล่าง (ตั้งไลน์ · ช่วงเวลา · แท่งละ 1 เดือน ไว้ให้แล้ว)',
      link: oeeTrendLink({ lineName, hasKids: kids, period }), linkLabel: 'ดูกราฟ OEE รายเดือน',
      notes: [period.shift ? 'แท็บแนวโน้มไม่ได้ตั้งกะจากลิงก์ — เลือกกะในหน้านั้นเอง' : null].filter(Boolean) };
  }
  const { closed, open } = await closedAndOpen(period, names,
    'id, work_date, line_name, shift, status, start_time, oee, oee_a, oee_p, oee_q, shift_min, actual_qty, qty_ng');
  if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
  /* น้ำหนัก wLoad ต้องหักหยุดตามแผนที่ตัดพัก+หารเลนแล้ว (ชุดเดียวกับ /oee-analytics) ⇒ ต้องมีใบ downtime + นโยบายพัก */
  const [dt, breaks, affectsBy] = await Promise.all([
    fetchByIds(closed.rows.map(x => x.id), c => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', c)),
    loadBreakPolicies().catch(() => null),
    loadAffectsLanes(),
  ]);
  if (dt.error || dt.truncated) return fail('รายการ downtime', dt.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  if (breaks == null) return fail('นโยบายเวลาพัก', 'โหลดไม่ได้ — คิดน้ำหนักกะไม่ได้ (ห้ามถือว่าไม่มีพัก)');
  const s = oeeSummary(closed.rows, dt.rows, breaks, { lines: all, affectsBy });
  const kids = lineName && names.length > 1 ? ` (รวมไลน์ลูก ${names.length - 1} ไลน์)` : '';
  const who = lineName ? `ไลน์ ${lineName}${kids}` : whoText(null, vis);
  const notes = [openNote(open.rows.length),
    s.noStamp ? `กะปิดแล้วแต่ยังไม่มีค่า OEE ${s.noStamp} กะ — ไม่นับ` : null,
    affectsLanesLoadFail() ? '⚠️ อ่านทะเบียน "เครื่องที่หยุดทั้งไลน์" ไม่ได้ — น้ำหนักกะของไลน์เครื่องขนานอาจเพี้ยนเล็กน้อย' : null].filter(Boolean);
  if (!s.n) return { source: `OEE ${who} · ${period.label}`, text: 'ยังไม่มีกะที่ปิดแล้วในช่วงนี้ — ยังคิด OEE ไม่ได้', notes, link: '/oee-analytics' };
  return {
    source: `OEE ${who} · ${period.label} · กะที่ปิดแล้ว ${s.n} กะ`,
    text: `OEE ${fmtPct(s.oee)}\nA ${fmtPct(s.a)} · P ${fmtPct(s.p)} · Q ${fmtPct(s.q)}`,
    notes, link: '/oee-analytics',
  };
}

/* ── เครื่องมือ 2: downtime สูงสุด ─────────────────────────────────────── */
async function toolDowntime({ lineName, period, all, vis, chart = null }) {
  const names = lineName ? selfAndDescendants(all, lineName).filter(n => !vis.names || vis.names.has(n))
    : (vis.names ? [...vis.names] : null);
  /* 🔗 ขอกราฟ (22/12 · คำสั่ง user "ทำแบบลิงก์ให้ downtime สูงสุดด้วย") — พาเรโต downtime นอกแผนมีอยู่แล้วที่แท็บแนวโน้ม
     /oee-analytics ⇒ ไม่โหลดข้อมูล ไม่วาดซ้ำ ส่งลิงก์ที่ตั้งไลน์/ช่วงไว้ (กดแท่งในพาเรโต = แท็บ "แนวโน้ม" รายเดือนของเรื่องนั้น) */
  if (chart === 'month') {
    const kids = lineName && names.length > 1;
    return { source: `downtime นอกแผน ${lineName ? `ไลน์ ${lineName}${kids ? ` (รวมไลน์ลูก ${names.length - 1} ไลน์)` : ''}` : whoText(null, vis)} · ${period.label.replace(/ · กะ.*$/, '')}`,
      text: 'กราฟ downtime สูงสุด (พาเรโตนอกแผนรายประเภท) มีอยู่แล้วที่แท็บ "แนวโน้ม" — กดปุ่มด้านล่าง (ตั้งไลน์ · ช่วงเวลาไว้ให้แล้ว)\nกดแท่งในพาเรโต → แท็บ "แนวโน้ม" ดูรายเดือนของเรื่องนั้น',
      link: oeeTrendLink({ lineName, hasKids: kids, period }), linkLabel: 'ดูพาเรโต downtime',
      notes: [period.shift ? 'แท็บแนวโน้มไม่ได้ตั้งกะจากลิงก์ — เลือกกะในหน้านั้นเอง' : null].filter(Boolean) };
  }
  const { closed, open } = await closedAndOpen(period, names, 'id, line_name');
  if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
  const dt = await fetchByIds(closed.rows.map(s => s.id), c => supabaseDR.from('downtime_logs')
    .select(DT_COLS).in('session_id', c));
  if (dt.error || dt.truncated) return fail('รายการ downtime', dt.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  const r = downtimeTop(dt.rows, 5);
  const who = lineName ? `ไลน์ ${lineName}` : (vis.names ? `ทุกไลน์ในขอบเขตของคุณ (${vis.names.size} ไลน์)` : 'ทุกไลน์');
  const notes = [openNote(open.rows.length),
    r.plannedExcluded ? `ไม่นับหยุดตามแผน ${r.plannedExcluded} ใบ` : null,
    r.overMin ? `หยุดตามแผนที่เกินเพดานของประเภท ${fmtInt(r.overMin)} นาที นับเป็นนอกแผนแล้ว` : null,
    r.trash.vague ? `ประเภทบอกอะไรไม่ได้ (อื่นๆ/ไม่ระบุ) ${r.trash.vague} ใบ (${r.trash.vaguePct.toFixed(0)}%) — แตกตามเครื่องให้แล้ว${r.trash.noMachine ? ` · ชี้เป้าไม่ได้เลย ${r.trash.noMachine} ใบ` : ''}` : null,
  ].filter(Boolean);
  const source = `downtime นอกแผน ${who} · ${period.label} · กะที่ปิดแล้ว ${closed.rows.length} กะ`;
  if (!r.top.length) return { source, text: 'ไม่มี downtime นอกแผนในกะที่ปิดแล้วช่วงนี้', notes, link: '/oee-analytics' };
  return {
    source,
    text: r.top.map((e, i) => `${i + 1}. ${e.name} — ${fmtInt(e.min)} นาที (${e.count} ครั้ง)`).join('\n')
      + `\nรวม ${fmtInt(r.total)} นาที · ${r.groups} หมวด`,
    notes, link: '/oee-analytics',
  };
}

/* ── เครื่องมือ 3: ยอดผลิต (ไลน์ หรือ พาร์ท) ───────────────────────────── */
/* 📊 ยอดผลิต/ของเสีย ขอกราฟรายเดือน (22/12 · user เลือก "วาดในแชท" — ไม่มีหน้าไหนมีกราฟชิ้นรายเดือน)
   คำตอบเดิมไม่เปลี่ยน แค่แยกบรรทัดแรก (ยอดรวม) → กราฟ → รายการที่เหลือ (แบบเดียวกับค้นปัญหา)
   เดือนที่ไม่มีกะเลย = `null` (ไม่มีแท่ง + เขียนบอก) ห้ามโชว์ 0 */
function withMonthChart(ans, bars, { label, unit = 'ชิ้น', emptyWhy }) {
  if (!ans || !bars) return ans;
  const [head, ...rest] = String(ans.text || '').split('\n');
  const empty = bars.filter(b => b.qty == null).map(b => b.label);
  return { ...ans, text: head, textAfter: rest.length ? rest.join('\n') : undefined,
    chart: { kind: 'month_bars', bars, series: [{ key: 'qty', label, unit }] },
    notes: ['กราฟแท่งละ 1 เดือน · เดือนของยอด = วันทำงานของกะ',
      empty.length && empty.length < bars.length ? `${emptyWhy} (ไม่มีแท่ง): ${empty.join(' · ')}` : null,
      ...(ans.notes || [])].filter(Boolean) };
}

const PROD_CHART = { label: 'ยอดผลิต', emptyWhy: 'ไม่มีกะผลิตในเดือน' };
/** ยอดผลิตรายเดือน — สูตรเดียวกับยอดรวม (`productionTotals` ยุบ OP) คิดทีละเดือน · เดือนที่ไม่มีกะเลย = null */
function prodBars(sessions, orders, opMap, period) {
  const monthOf = new Map(sessions.map(x => [x.id, x.work_date]));
  const sessBy = groupByMonth(sessions, x => x.work_date);
  const ordBy = groupByMonth(orders, o => monthOf.get(o.session_id));
  return qtyMonthly(period.from, period.to, k => (sessBy.has(k) ? productionTotals(ordBy.get(k) || [], opMap).total : null));
}

async function toolProduction({ pick, period, all, vis, products, chart = null }) {
  const nameOf = Object.fromEntries((products || []).map(p => [p.mat_no, p.name]));
  const opMap = await loadOpInfo();
  /* 🏭 ภาพรวม (09/12 · คำสั่ง user "ควรจะถามภาพรวมได้ด้วย") — ไม่ระบุไลน์/พาร์ท = ทุกไลน์ในขอบเขตผู้ถาม
     สูตรเดียวกับรายไลน์ (`productionTotals` · รวมกะที่กำลังเดิน) แล้วแตกรายไลน์ให้เห็นว่ายอดมาจากไหน */
  if (!pick) {
    const names = scopeNames(all, vis, null);
    const { closed, open } = await closedAndOpen(period, names, 'id, line_name, work_date');
    if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
    const sessions = [...closed.rows, ...open.rows];
    const od = await fetchByIds(sessions.map(s => s.id), c => supabaseDR.from('prod_orders')
      .select('id, session_id, mat_no, status, qty, qty_ok, qty_actual').in('session_id', c));
    if (od.error || od.truncated) return fail('ใบผลิต', od.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง หรือระบุไลน์');
    const t = productionTotals(od.rows, opMap);
    const lineOf = Object.fromEntries(sessions.map(s => [s.id, s.line_name || 'ไม่ระบุไลน์']));
    const byLine = {};
    for (const o of od.rows) (byLine[lineOf[o.session_id] || 'ไม่ระบุไลน์'] ||= []).push(o);
    const lines = Object.entries(byLine).map(([line, rows]) => ({ line, qty: productionTotals(rows, opMap).total }))
      .filter(r => r.qty > 0).sort((a, b) => b.qty - a.qty);
    return withMonthChart({
      source: `ยอดผลิต · ${whoText(null, vis)} · ${period.label} · ${sessions.length} กะ`,
      text: `รวม ${fmtInt(t.total)} ชิ้น` + (lines.length ? '\n' + lines.slice(0, 5)
        .map(r => `· ${r.line} — ${fmtInt(r.qty)} ชิ้น`).join('\n') : '')
        + (lines.length > 5 ? `\n· อีก ${lines.length - 5} ไลน์` : ''),
      notes: [liveNote(open.rows.length), t.noMat ? `ใบผลิตไม่ระบุ MAT ${fmtInt(t.noMat)} ชิ้น (รวมในยอดแล้ว)` : null,
        'นับเป็น "ชิ้น" — งานคู่ RH/LH นับแยกทั้ง 2 ข้าง', 'ถามรายไลน์/พาร์ทได้ เช่น "ยอดผลิต HDF1 วันนี้"'].filter(Boolean),
      link: '/oee-analytics',
    }, chart === 'month' ? prodBars(sessions, od.rows, opMap, period) : null, PROD_CHART);
  }
  if (pick.kind === 'line') {
    const names = selfAndDescendants(all, pick.name).filter(n => !vis.names || vis.names.has(n));
    const { closed, open } = await closedAndOpen(period, names, 'id, line_name, work_date');
    if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
    /* 🔴 ยอดผลิต = ยอดสะสม ⇒ รวมกะที่กำลังเดินด้วย (user ทัก 20/11: "daily report มียอดเพิ่มเรื่อยๆ แต่แชทตอบ 0")
       ต่างจาก OEE/downtime/ของเสียที่เป็นอัตรา/ค่าตอนปิดกะ — ยังนับเฉพาะกะที่ปิดแล้วเหมือนเดิม */
    const od = await fetchByIds([...closed.rows, ...open.rows].map(s => s.id), c => supabaseDR.from('prod_orders')
      .select('id, session_id, mat_no, status, qty, qty_ok, qty_actual').in('session_id', c));
    if (od.error || od.truncated) return fail('ใบผลิต', od.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
    const t = productionTotals(od.rows, opMap);
    const kids = names.length > 1 ? ` (รวมไลน์ลูก ${names.length - 1} ไลน์)` : '';
    return withMonthChart({
      source: `ยอดผลิต ไลน์ ${pick.name}${kids} · ${period.label} · ${closed.rows.length + open.rows.length} กะ`,
      text: `รวม ${fmtInt(t.total)} ชิ้น` + (t.rows.length ? '\n' + t.rows.slice(0, 5)
        .map(r => `· ${r.mat_no}${nameOf[r.mat_no] ? ` ${nameOf[r.mat_no]}` : ''} — ${fmtInt(r.produced)} ชิ้น`).join('\n') : '')
        + (t.rows.length > 5 ? `\n· อีก ${t.rows.length - 5} พาร์ท` : ''),
      notes: [liveNote(open.rows.length), t.noMat ? `ใบผลิตไม่ระบุ MAT ${fmtInt(t.noMat)} ชิ้น (รวมในยอดแล้ว)` : null,
        'นับเป็น "ชิ้น" — งานคู่ RH/LH นับแยกทั้ง 2 ข้าง'].filter(Boolean),
      link: '/oee-analytics',
    }, chart === 'month' ? prodBars([...closed.rows, ...open.rows], od.rows, opMap, period) : null, PROD_CHART);
  }

  /* พาร์ท: ทุก MAT ของสินค้าเดียวกัน (แกน p_no) · ตัดตามขอบเขตไลน์ที่ผลิต */
  const mats = pick.mats;
  const base = (st) => fetchAllPages(() => {
    let q = supabaseDR.from('prod_orders')
      .select('id, mat_no, status, qty, qty_ok, qty_actual, production_sessions!inner(work_date, status, line_name, shift)')
      .in('mat_no', mats)
      .gte('production_sessions.work_date', period.from).lte('production_sessions.work_date', period.to);
    if (period.shift) q = q.eq('production_sessions.shift', period.shift);
    return st(q);
  });
  const [cl, op] = await Promise.all([
    base(q => q.eq('production_sessions.status', 'closed')),
    base(q => q.in('production_sessions.status', SESSION_STATUSES_LIVE)),
  ]);
  if (cl.error || op.error || cl.truncated) return fail('ใบผลิต', cl.error || op.error || 'ข้อมูลเยอะเกินเพดาน');
  const inScope = (o) => (!vis.names || vis.names.has(o.production_sessions?.line_name))
    && (!period.shift || o.production_sessions?.shift === period.shift);
  /* รวมกะที่กำลังเดิน (ยอดสะสม · 20/11) */
  const all2 = [...cl.rows, ...op.rows];
  const rows = all2.filter(inScope);
  const hidden = all2.length - rows.length;
  const byMat = {}; let total = 0;
  rows.forEach(o => { const q = productionTotals([o]).total; byMat[o.mat_no] = (byMat[o.mat_no] || 0) + q; total += q; });
  const lineSet = new Set(rows.map(o => o.production_sessions?.line_name).filter(Boolean));
  const openSess = new Set(op.rows.filter(inScope).map(o => `${o.production_sessions?.line_name}|${o.production_sessions?.work_date}`));
  const madeMats = mats.filter(m => byMat[m]);   // MAT ที่ไม่มียอดในช่วงนี้ = ไม่ต้องโชว์ทีละบรรทัด (รก) แต่บอกจำนวน
  return withMonthChart({
    source: `ยอดผลิต พาร์ท ${pick.label}${pick.p_no ? ` (${pick.p_no})` : ''} · ${period.label} · ${lineSet.size} ไลน์`,
    text: `รวม ${fmtInt(total)} ชิ้น` + (madeMats.length > 1 ? '\n' + madeMats.map(m => `· ${m} — ${fmtInt(byMat[m])} ชิ้น`).join('\n') : ''),
    notes: [liveNote(openSess.size),
      hidden ? `ซ่อน ${hidden} ใบผลิตที่อยู่ไลน์นอกขอบเขตของคุณ` : null,
      mats.length > 1 ? `สินค้าเดียวกัน ${mats.length} MAT (คนละลูกค้า) รวมให้แล้ว${madeMats.length < mats.length ? ` · ไม่มียอดในช่วงนี้ ${mats.length - madeMats.length} MAT` : ''}` : null].filter(Boolean),
    link: '/product-history',
  }, chart === 'month' ? qtyMonthly(period.from, period.to, (k) => {
    const g = groupByMonth(rows, o => o.production_sessions?.work_date).get(k);
    return g ? g.reduce((a, o) => a + productionTotals([o]).total, 0) : 0;   // พาร์ท: เดือนที่ไม่มีใบ = ไม่ได้ผลิตพาร์ทนี้ (0 จริง)
  }) : null, PROD_CHART);
}

/* ══ รอบ 2 (19/11) ══════════════════════════════════════════════════════ */

/** ชื่อไลน์ที่จะยิง: ระบุไลน์ = ตัวเอง+ลูก ∩ ขอบเขต · ไม่ระบุ = ขอบเขต (null = ทั้งโรงงาน) */
const scopeNames = (all, vis, lineName) => (lineName
  ? selfAndDescendants(all, lineName).filter(n => !vis.names || vis.names.has(n))
  : (vis.names ? [...vis.names] : null));
const whoText = (lineName, vis) => (lineName ? `ไลน์ ${lineName}`
  : vis.names ? `ทุกไลน์ในขอบเขตของคุณ (${vis.names.size} ไลน์)` : 'ทุกไลน์');
const inNames = (names) => (ln) => !names || names.includes(ln);
/** ไลน์ของส่วนงาน ∩ ขอบเขตผู้ถาม (รอบ 4 · 11/12) */
const sectionScopeNames = (section, vis) => section.names.filter(n => !vis.names || vis.names.has(n));

/* ── ไลน์ไหน OEE ต่ำสุด ── */
async function toolOeeLowest({ lineName, period, all, vis }) {
  const names = scopeNames(all, vis, lineName);
  const { closed, open } = await closedAndOpen(period, names,
    'id, work_date, line_name, shift, status, start_time, oee, oee_a, oee_p, oee_q, shift_min, actual_qty, qty_ng');
  if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
  const [dt, breaks, affectsBy] = await Promise.all([
    fetchByIds(closed.rows.map(x => x.id), c => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', c)),
    loadBreakPolicies().catch(() => null),
    loadAffectsLanes(),
  ]);
  if (dt.error || dt.truncated) return fail('รายการ downtime', dt.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  if (breaks == null) return fail('นโยบายเวลาพัก', 'โหลดไม่ได้ — คิดน้ำหนักกะไม่ได้ (ห้ามถือว่าไม่มีพัก)');
  const r = rankLinesByOee(closed.rows, dt.rows, breaks, { lines: all, affectsBy });
  const source = `OEE ต่ำสุด · ${whoText(lineName, vis)} · ${period.label} · กะที่ปิดแล้ว ${closed.rows.length} กะ`;
  const notes = [openNote(open.rows.length), r.noValue.length ? `ไลน์ที่ยังไม่มีค่า OEE ${r.noValue.length} ไลน์ — ไม่ติดอันดับ` : null].filter(Boolean);
  if (!r.ranked.length) return { source, text: 'ยังไม่มีกะที่ปิดแล้วพร้อมค่า OEE ในช่วงนี้', notes, link: '/oee-analytics' };
  return {
    source,
    text: r.ranked.slice(0, 5).map((e, i) => `${i + 1}. ${e.line} — ${fmtPct(e.oee)} (A ${fmtPct(e.a)} · P ${fmtPct(e.p)} · Q ${fmtPct(e.q)} · ${e.n} กะ)`).join('\n'),
    notes, link: '/oee-analytics',
  };
}

/* ── เครื่องหยุดตอนนี้ (เกณฑ์เดียวกับไซเรน: แถวเปิดค้าง · ตัดสินด้วย dtOpenKind) ── */
async function toolDownNow({ lineName, all, vis, nowMs }) {
  const names = scopeNames(all, vis, lineName);
  const { data, error } = await supabaseDR.from('downtime_logs')
    .select('id, machine_no, started_at, ended_at, duration_min, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min), production_sessions(line_name, status)')
    .is('duration_min', null).is('ended_at', null)
    /* cap-ok: แถวเปิดค้างทั้งโรงงานมีหลักหน่วย-สิบ (ไซเรนก็ดึงชุดนี้ทั้งก้อน) */
    .limit(500);
  if (error) return fail('รายการเครื่องหยุด', error);
  const ok = inNames(names);
  const rows = (data || []).filter(d => ok(d.production_sessions?.line_name));
  const r = openDowntimeList(rows, nowMs, d => dtOpenKind(d, d.production_sessions?.status ?? null));
  const source = `เครื่องหยุดตอนนี้ · ${whoText(lineName, vis)}`;
  const notes = [r.forgotten.length ? `⚠️ ไม่ได้ปิดรายการ ${r.forgotten.length} ใบ (กะปิดไปแล้วแต่แถวยังเปิดค้าง) — ไม่นับเป็นเครื่องหยุด ต้องไปตามปิด` : null,
    (data || []).length - rows.length ? `ซ่อน ${(data || []).length - rows.length} รายการที่อยู่ไลน์นอกขอบเขต` : null].filter(Boolean);
  if (!r.open.length) return { source, text: '✅ ตอนนี้ไม่มีเครื่องหยุดค้าง', notes, link: '/dashboard' };
  return {
    source,
    text: `🔴 หยุดอยู่ ${r.open.length} รายการ\n` + r.open.slice(0, 8).map(e => `· ${e.machine} (${e.line}) — ${e.type}${e.planned ? ' · ตามแผน' : ''} · ${e.min == null ? 'ไม่ทราบเวลาเริ่ม' : `${fmtInt(e.min)} นาที`}`).join('\n')
      + (r.open.length > 8 ? `\n· อีก ${r.open.length - 8} รายการ` : ''),
    notes, link: '/dashboard',
  };
}

/* ── ใบแจ้งซ่อม MO ค้าง (ชุดสถานะเปิด = OPEN_MO_STATUSES ที่เดียว) ── */
async function toolMoOpen({ lineName, all, vis, nowMs }) {
  const names = scopeNames(all, vis, lineName);
  const res = await fetchAllPages(() => {
    let q = supabaseDR.from('mtn_orders').select('id, status, line_name, created_at').in('status', OPEN_MO_STATUSES);
    if (lineName) q = q.in('line_name', names || []);
    return q;
  });
  if (res.error || res.truncated) return fail('ใบแจ้งซ่อม', res.error || 'ใบเยอะเกินเพดาน');
  /* ไม่ระบุไลน์ + ขอบเขตจำกัด: ใบไม่มีไลน์/ไลน์นอกขอบเขต = ซ่อน แต่บอกจำนวน */
  const rows = lineName ? res.rows : res.rows.filter(o => inNames(names)(o.line_name));
  const hidden = res.rows.length - rows.length;
  const r = moOpenSummary(rows, nowMs);
  const source = `ใบแจ้งซ่อม MO ที่ยังเปิด · ${whoText(lineName, vis)}`;
  const notes = [hidden ? `ซ่อน ${hidden} ใบที่อยู่ไลน์นอกขอบเขต/ไม่ระบุไลน์` : null,
    r.unknown ? `สถานะที่ระบบไม่รู้จัก ${r.unknown} ใบ — ไม่นับ` : null].filter(Boolean);
  if (!r.total) return { source, text: '✅ ไม่มีใบ MO ค้าง', notes, link: '/mtn-repair' };
  return {
    source,
    text: `ค้างทั้งหมด ${fmtInt(r.total)} ใบ\n` + r.list.map(e => `· ${e.label} — ${e.n} ใบ${e.oldestDays != null ? ` (เก่าสุด ${e.oldestDays} วัน)` : ''}`).join('\n'),
    notes, link: '/mtn-repair',
  };
}

/* ── 4M ค้างอนุมัติ (Main) ── */
async function toolFourM({ lineName, all, vis, today }) {
  const names = scopeNames(all, vis, lineName);
  const res = await fetchAllPages(() => {
    let q = supabase.from('four_m_logs').select('id, work_date, line_name, status, created_by, description').in('status', ['pending', 'pending_qa']);
    if (lineName) q = q.in('line_name', names || []);
    return q;
  });
  if (res.error || res.truncated) return fail('ใบ 4M', res.error || 'ใบเยอะเกินเพดาน');
  /* ใบไม่ระบุไลน์ = ของกลาง ให้เห็น (แบบเดียวกับ /dept-dashboard) */
  const rows = lineName ? res.rows : res.rows.filter(f => !f.line_name || inNames(names)(f.line_name));
  const hidden = res.rows.length - rows.length;
  const r = fourMPendingSummary(rows, today);
  const source = `4M รออนุมัติ · ${whoText(lineName, vis)}`;
  const notes = [hidden ? `ซ่อน ${hidden} ใบที่อยู่ไลน์นอกขอบเขต` : null,
    r.auto ? `ในนี้เป็นใบที่ระบบสร้างเอง ([Auto]) ${r.auto} ใบ` : null].filter(Boolean);
  if (!r.total) return { source, text: '✅ ไม่มี 4M ค้างอนุมัติ', notes, link: '/event-log' };
  return {
    source,
    text: `ค้าง ${r.total} ใบ — รอหัวหน้า ${r.pending} · รอ QA ${r.pending_qa}`
      + (r.oldestDays != null ? `\nเก่าสุด ${r.oldest} (${r.oldestDays} วัน)` : '')
      + (!lineName && r.topLines.length > 1 ? '\n' + r.topLines.map(([ln, n]) => `· ${ln} — ${n} ใบ`).join('\n') : ''),
    notes, link: '/event-log',
  };
}

/* ── ของเสียสูงสุด (กะที่ปิดแล้ว · ต้อง embed QBIN ไม่งั้นบอกของสงสัยรอ QA ไม่ได้) ── */
async function toolDefect({ lineName, period, all, vis, chart = null }) {
  const names = scopeNames(all, vis, lineName);
  const { closed, open } = await closedAndOpen(period, names, 'id, line_name, work_date');
  if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
  const df = await fetchByIds(closed.rows.map(s => s.id), c => supabaseDR.from('defect_logs')
    .select(`id, session_id, qty_ng, qty_suspect, is_trial, excl_from_q, dr_defect_types(name_th, excl_from_q), ${QBIN_EMBED}`).in('session_id', c));
  if (df.error || df.truncated) return fail('รายการของเสีย', df.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  const r = defectTop(df.rows, 5);
  const source = `ของเสีย · ${whoText(lineName, vis)} · ${period.label} · กะที่ปิดแล้ว ${closed.rows.length} กะ`;
  const notes = [openNote(open.rows.length),
    r.vagueQty ? `ชี้เป้าไม่ได้ (อื่นๆ/ไม่ระบุ) ${fmtInt(r.vagueQty)} ชิ้น (${r.total ? Math.round(r.vagueQty / r.total * 100) : 0}%) — ไม่ติดอันดับ` : null,
    r.pending ? `⏳ ของสงสัยรอ QA ตัดสิน ${fmtInt(r.pending)} ชิ้น (รวมในยอดแล้ว · ยังไม่ใช่ของเสียจนกว่าจะตัดสิน)` : null].filter(Boolean);
  if (!r.total) return { source, text: 'ไม่มีของเสียในกะที่ปิดแล้วช่วงนี้', notes, link: '/qa' };
  const list = r.top.length ? r.top.map((e, i) => `${i + 1}. ${e.name} — ${fmtInt(e.qty)} ชิ้น`).join('\n') : 'ทุกรายการระบุอาการไม่ได้';
  const sum = `รวม ${fmtInt(r.total)} ชิ้น · ${r.groups} อาการ`;
  if (chart !== 'month') return { source, text: `${list}\n${sum}`, notes, link: '/qa' };
  /* 📊 กราฟรายเดือน (22/12) — สูตรเดียวกับยอดรวม (`defectTop().total`) ทีละเดือน · เดือนที่ไม่มีกะปิดเลย = null
     ขอกราฟ = ยอดรวมขึ้นก่อน → กราฟ → อันดับอาการ */
  const monthOf = new Map(closed.rows.map(x => [x.id, x.work_date]));
  const sessBy = groupByMonth(closed.rows, x => x.work_date);
  const dfBy = groupByMonth(df.rows, d => monthOf.get(d.session_id));
  const bars = qtyMonthly(period.from, period.to, k => (sessBy.has(k) ? defectTop(dfBy.get(k) || [], 0).total : null));
  return withMonthChart({ source, text: `${sum}\n${list}`, notes, link: '/qa' }, bars,
    { label: 'ของเสีย', emptyWhy: 'ไม่มีกะที่ปิดแล้วในเดือน' });
}

/* ── มาทำงานกี่คน (สูตรเดียวกับ /dept-dashboard: พนักงาน active × บันทึกเช็คชื่อของวันนั้น) ── */
async function toolAttendance({ lineName, section = null, period, all, vis }) {
  if (period.from !== period.to) return { text: `ถามจำนวนคนได้ทีละวัน — เช่น "มาทำงานกี่คน วันนี้" หรือ "เมื่อวาน"` };
  /* ส่วนงาน (11/12 · "Pd2มาทำงานกี่คน") = ทุกไลน์ในส่วนงาน ∩ ขอบเขตผู้ถาม */
  const names = section ? sectionScopeNames(section, vis) : scopeNames(all, vis, lineName);
  const nameSet = names ? new Set(names) : null;
  const idToName = Object.fromEntries(all.map(l => [l.id, l.name]));
  /* คนในส่วนงานที่ยังไม่ผูกไลน์ — นับเฉพาะผู้ถามที่เห็นทั้งโรงงาน (ไม่รู้ไลน์ = ตัดขอบเขตรายไลน์ไม่ได้) */
  const SEC_NOLINE = '__sec_noline';
  if (section && !vis.names) idToName[SEC_NOLINE] = `${section.section} (ยังไม่ผูกไลน์)`;
  const d = period.to;
  /* แยกกะ (20/11 · คำสั่ง user): กะของแต่ละคนใช้ข้อมูล 3 ชุดเดียวกับจอเช็คชื่อ — ตารางกะ · สลับกะรายคน · รวมกะ */
  const [emps, logs, hlp, sch, ovr, mrg] = await Promise.all([
    fetchAllPages(() => supabase.from('employees').select('id, line_id, team, department, section').eq('is_active', true)),
    fetchAllPages(() => supabase.from('daily_production_logs').select('id, employee_id, is_present').eq('work_date', d)),
    /* ยืมคนข้ามไลน์ — นับที่ไลน์ปลายทางเหมือน /checkin (20/11) · ระบุกะ = เฉพาะแถวของกะนั้น */
    supabase.from('line_helpers').select('employee_id, to_line_id, shift').eq('work_date', d),   // ทั้งวัน — applyHelpers กรองกะเอง
    period.shift ? supabase.from('shift_schedules').select('line_id, dept_name, day_team').eq('work_date', d) : null,
    period.shift ? supabase.from('shift_overrides').select('employee_id, shift').eq('work_date', d) : null,
    period.shift ? supabase.from('shift_merge_events').select('line_id, section, target_shift').lte('start_date', d).gte('end_date', d) : null,
  ]);
  if (emps.error || logs.error || emps.truncated || logs.truncated) return fail('ข้อมูลพนักงาน/เช็คชื่อ', emps.error || logs.error || 'ข้อมูลเยอะเกินเพดาน');
  /* อ่านตารางกะไม่ได้ ≠ "ไม่มีใครเข้ากะนี้" — ห้ามตอบเป็น 0 คน */
  const shErr = period.shift && (sch.error || ovr.error || mrg.error);
  if (shErr) return fail('ตารางกะ', shErr.message || shErr);
  /* อ่านทะเบียนยืมคนไม่ได้ = นับที่ต้นสังกัดทั้งหมด + เขียนบอก (ห้ามเงียบ · ไม่บล็อกคำตอบ) */
  const hp = hlp.error ? { emps: emps.rows, moved: 0, split: 0, otherShift: new Set() } : applyHelpers(emps.rows, hlp.data || [], { shift: period.shift || null });
  const shiftOf = period.shift ? makeShiftOf({ schedules: sch.data || [], overrides: ovr.data || [], merges: mrg.data || [], lines: all }) : null;
  const lineOf = (id) => { const n = idToName[id]; return n && (id === SEC_NOLINE || !nameSet || nameSet.has(n)) ? n : null; };
  const secNoLine = section ? hp.emps.filter(e => e.line_id == null && e.section === section.section) : [];
  const empsIn = section && !vis.names ? hp.emps.map(e => (e.line_id == null && e.section === section.section ? { ...e, line_id: SEC_NOLINE } : e)) : hp.emps;
  const r = attendanceSummary(empsIn, logs.rows, lineOf, { shift: period.shift || null, shiftOf });
  /* คนที่ถูกยืมเฉพาะอีกกะ แต่ตารางกะต้นสังกัดให้อยู่กะนี้ = ถูกนับในกะนี้ด้วย (เหมือน /checkin) — นับเฉพาะที่อยู่ในคำตอบนี้จริง */
  const dupOther = period.shift ? hp.emps.filter(e => hp.otherShift.has(e.id) && lineOf(e.line_id) && shiftOf(e) === period.shift).length : 0;
  const who = section ? `ส่วนงาน ${section.section}${vis.names ? ' (เฉพาะไลน์ในขอบเขตของคุณ)' : ''}` : whoText(lineName, vis);
  const source = `เช็คชื่อ · ${who} · ${period.label}`;
  const shiftNotes = period.shift ? [
    r.unknownShift ? `⚠️ ยังไม่รู้กะของพนักงาน ${r.unknownShift} คน (ไลน์ยังไม่ตั้งตารางกะ/ทีมไม่รู้กติกา) — ไม่นับในกะนี้${r.unknownIn ? ` · ในนี้เช็คชื่อมาแล้ว ${r.unknownIn} คน` : ''}` : null,
  ] : [];
  const helperNotes = [
    hlp.error ? '⚠️ อ่านข้อมูลยืมคนข้ามไลน์ไม่ได้ — คนที่ถูกยืมยังนับที่ไลน์ต้นสังกัด' : null,
    hp.moved ? `นับคนที่ถูกยืมไปช่วย ${hp.moved} คน ที่ไลน์ปลายทาง (เหมือนหน้าเช็คชื่อ)` : null,
    hp.split ? `${hp.split} คนถูกยืมไปคนละไลน์ในแต่ละกะ — ทั้งวันนับที่ไลน์ต้นสังกัด (ระบุกะเพื่อดูไลน์ที่ไปช่วย)` : null,
    dupOther ? `ในนี้มี ${dupOther} คนที่ถูกยืมไปช่วยอีกกะ — ยังนับในกะนี้ตามตารางกะต้นสังกัด (เหมือนหน้าเช็คชื่อ) ⇒ กะเช้า+กะดึกอาจรวมเกินยอดทั้งวัน` : null,
  ];
  if (!r.head) return { source, text: period.shift ? `ไม่พบพนักงานที่เข้า${period.shift === 'day' ? 'กะเช้า' : 'กะดึก'}ในขอบเขตนี้` : 'ไม่พบพนักงานที่ผูกกับไลน์ในขอบเขตนี้', notes: [...shiftNotes, ...helperNotes].filter(Boolean), link: '/checkin' };
  return {
    source,
    /* 11/12 user: "มาทำงาน 10 จาก 15 คน · ขาดกำลังคน 5" — ขาดกำลังคน = คนที่ยังไม่อยู่หน้างาน (แจ้งไม่มา + ยังไม่เช็ค) แยกให้เห็นทั้ง 2 กอง */
    text: `มาทำงาน ${r.in} จาก ${r.head} คน · ขาดกำลังคน ${r.head - r.in} คน`
      + (r.head - r.in ? ` (แจ้งว่าไม่มา ${r.out} · ยังไม่ได้เช็คชื่อ ${r.none})` : '')
      + (!lineName && r.lines.length > 1 ? '\n' + r.lines.slice(0, 8).map(l => `· ${l.line} — มา ${l.in}/${l.head}${l.head - l.in ? ` · ขาด ${l.head - l.in}` : ''}`).join('\n') : ''),
    notes: [period.shift ? null : '"ยังไม่ได้เช็คชื่อ" อาจเป็นคนกะดึกที่ยังไม่เข้ากะ — ระบุ "กะเช้า"/"กะดึก" เพื่อดูทีละกะ',
      section && vis.names && secNoLine.length ? `พนักงานส่วนงาน ${section.section} ที่ยังไม่ผูกไลน์ ${secNoLine.length} คน ไม่นับ (ตัดขอบเขตรายไลน์ไม่ได้)` : null,
      ...shiftNotes, ...helperNotes].filter(Boolean),
    link: '/checkin',
  };
}

/* ══ รอบ 4 (11/12) — ชื่อคน · ขาดงานบ่อย ══ ข้อมูลส่วนบุคคล ⇒ ต้องมีสิทธิ์หน้าเช็คชื่อ + อยู่ในขอบเขตไลน์ของผู้ถาม */
const CHECKIN_DENY = { text: 'บัญชีนี้ไม่มีสิทธิ์ดูหน้าเช็คชื่อ (/checkin) — ถามรายชื่อ/สถานะรายคนไม่ได้' };
/** ไลน์ (ชื่อ) ของพนักงาน อยู่ในขอบเขตที่ผู้ถามเห็นไหม — ไม่ผูกไลน์ = เห็นเฉพาะคนที่เห็นทั้งโรงงาน */
const empVisible = (lineId, idToName, vis) => (!vis.names ? true : lineId != null && vis.names.has(idToName[lineId]));
const cleanLike = (s) => String(s || '').replace(/[,()%*\\]/g, '').trim();

/* ── 👤 คนนี้มาทำงานไหม ("สุวิทชัยมาทำงานมั้ย") ── */
async function toolPerson({ subject, period, all, vis, role }) {
  if (!canAccessPage('/checkin', role)) return CHECKIN_DENY;
  const tokens = String(subject || '').split(/\s+/).map(cleanLike).filter(Boolean);
  if (!tokens.length) return null;
  const key = tokens.reduce((a, b) => (b.length > a.length ? b : a));
  const res = await fetchAllPages(() => supabase.from('employees').select('id, employee_id_code, name, line_id, section')
    .eq('is_active', true).or(`name.ilike.%${key}%,employee_id_code.ilike.%${key}%`));
  if (res.error || res.truncated) return fail('ทะเบียนพนักงาน', res.error || 'ข้อมูลเยอะเกินเพดาน');
  const idToName = Object.fromEntries(all.map(l => [l.id, l.name]));
  const hits = matchEmployees(res.rows, subject);
  if (!hits.length) return null;                                   // ไม่ใช่ชื่อคน → ผู้เรียกตอบ "ไม่พบ"
  const seen = hits.filter(e => empVisible(e.line_id, idToName, vis));
  const hidden = hits.length - seen.length;
  const hideNote = hidden ? `ซ่อน ${hidden} คนที่อยู่นอกขอบเขตของคุณ` : null;
  if (!seen.length) return { text: `พบชื่อ "${subject}" แต่อยู่นอกขอบเขตที่บัญชีนี้เห็น`, notes: [] };
  if (seen.length > 8) return { text: `ชื่อ "${subject}" ตรง ${seen.length} คน — พิมพ์ชื่อ-นามสกุลหรือรหัสพนักงานให้ชัดขึ้น`, notes: [hideNote].filter(Boolean) };
  const logs = await fetchAllPages(() => supabase.from('daily_production_logs')
    .select('employee_id, work_date, is_present, leave_type, leave_duration')
    .in('employee_id', seen.map(e => e.id)).gte('work_date', period.from).lte('work_date', period.to), { orderBy: ['work_date', 'id'] });
  if (logs.error || logs.truncated) return fail('บันทึกเช็คชื่อ', logs.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  const one = period.from === period.to;
  const lines = seen.map(e => {
    const mine = logs.rows.filter(l => l.employee_id === e.id);
    const who = `${e.name}${e.employee_id_code ? ` (${e.employee_id_code})` : ''} · ${idToName[e.line_id] || e.section || 'ไม่ผูกไลน์'}`;
    if (one) {
      const l = mine.find(x => x.is_present) || mine[0];
      const st = !l ? 'ยังไม่ได้เช็คชื่อ' : l.is_present ? 'มาทำงาน ✅' : `ไม่มา — ${absentKindOf(l)}${isPartialAbsent(l) ? ' (บางช่วง)' : ''}`;
      return `· ${who} — ${st}`;
    }
    const days = new Map();
    mine.forEach(l => { if (!days.has(l.work_date) || l.is_present) days.set(l.work_date, l); });
    const ins = [...days.values()].filter(l => l.is_present).length;
    const outs = [...days.values()].filter(l => !l.is_present);
    const kinds = {}; outs.forEach(l => { const k = absentKindOf(l); kinds[k] = (kinds[k] || 0) + 1; });
    return `· ${who} — มา ${ins} วัน · ไม่มา ${outs.length} วัน${outs.length ? ` (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(' · ')})` : ''}`;
  });
  return {
    source: `เช็คชื่อรายคน · ${period.label}`,
    text: lines.join('\n'),
    notes: [hideNote, one ? null : 'วันที่ไม่มีบันทึกเช็คชื่อไม่นับ (แยกไม่ออกว่าวันหยุด/หยุดตามกะ หรือขาด)'].filter(Boolean),
    link: '/checkin',
  };
}

/* ── 🗓️ ขาดงานบ่อย — นับทุกแบบที่ไม่มา · เกินค่าเฉลี่ยของคนที่ไม่มา · 10 อันดับ (user เคาะ 11/12) ── */
async function toolAbsentTop({ lineName, section = null, period, all, vis, role }) {
  if (!canAccessPage('/checkin', role)) return CHECKIN_DENY;
  const names = section ? sectionScopeNames(section, vis) : scopeNames(all, vis, lineName);
  const nameSet = names ? new Set(names) : null;
  const idToName = Object.fromEntries(all.map(l => [l.id, l.name]));
  const logs = await fetchAllPages(() => supabase.from('daily_production_logs')
    .select(`id, employee_id, work_date, leave_type, leave_duration, ${CHECKIN_UNIT_COLS}`)
    .eq('is_present', false).gte('work_date', period.from).lte('work_date', period.to), { orderBy: ['work_date', 'id'] });
  if (logs.error || logs.truncated) return fail('บันทึกเช็คชื่อ', logs.error || 'ข้อมูลเยอะเกินเพดาน — ลองช่วงสั้นลง');
  /* ขอบเขต = สังกัด ณ วันนั้น (ค่าที่ตรึงบนแถว ชนะทะเบียนสด · checkinUnit.js) — ไม่ตรึง = ถอยไปทะเบียนสด */
  const noStamp = logs.rows.filter(l => logLineIdOf(l) == null && !logSectionOf(l)).map(l => l.employee_id);
  const live = noStamp.length ? await fetchByIds([...new Set(noStamp)], c => supabase.from('employees').select('id, line_id, section').in('id', c)) : { rows: [] };
  if (live.error) return fail('ทะเบียนพนักงาน', live.error);
  const liveBy = Object.fromEntries(live.rows.map(e => [e.id, e]));
  const inScope = (l) => {
    const emb = { ...l, employees: liveBy[l.employee_id] };
    const lid = logLineIdOf(emb), ln = lid != null ? idToName[lid] : null;
    if (section) return ln ? nameSet.has(ln) : (!vis.names && logSectionOf(emb) === section.section);
    if (!nameSet) return true;                                     // เห็นทั้งโรงงาน
    return !!ln && nameSet.has(ln);
  };
  const rows = logs.rows.filter(inScope);
  const r = absentRanking(rows, { top: 10 });
  const who = section ? `ส่วนงาน ${section.section}` : whoText(lineName, vis);
  const source = `ไม่มาทำงาน (ลาทุกประเภท + ขาด) · ${who} · ${period.label}`;
  if (!r.people) return { source, text: 'ไม่มีบันทึกว่าไม่มาทำงานในช่วงนี้', notes: [], link: '/checkin' };
  const emps = await fetchByIds(r.top.map(p => p.employee_id), c => supabase.from('employees').select('id, name, employee_id_code, line_id').in('id', c));
  if (emps.error) return fail('ทะเบียนพนักงาน', emps.error);
  const eBy = Object.fromEntries(emps.rows.map(e => [e.id, e]));
  const mean = Math.round(r.mean * 10) / 10;
  return {
    source,
    text: `คนที่ไม่มาทำงานในช่วงนี้ ${r.people} คน · เฉลี่ย ${mean} วัน/คน — เกินค่าเฉลี่ย ${r.above} คน${r.above > r.top.length ? ` (แสดง ${r.top.length} อันดับแรก)` : ''}`
      + (r.top.length ? '\n' + r.top.map((p, i) => {
        const e = eBy[p.employee_id];
        return `${i + 1}. ${e?.name || `พนักงาน #${p.employee_id}`}${e?.employee_id_code ? ` (${e.employee_id_code})` : ''} · ${idToName[e?.line_id] || '-'} — ${p.days} วัน (${p.kinds.map(([k, n]) => `${k} ${n}`).join(' · ')})${p.partial ? ` · ในนี้ลาบางช่วง ${p.partial}` : ''}`;
      }).join('\n') : '\nไม่มีใครเกินค่าเฉลี่ย (ทุกคนไม่มาเท่าๆ กัน)'),
    notes: ['นับวันที่บันทึกว่าไม่มา (ลาทุกประเภท + ขาด) · วันที่ไม่มีบันทึกเช็คชื่อไม่นับ (แยกไม่ออกว่าวันหยุด/หยุดตามกะ หรือขาด)',
      `เกณฑ์ "บ่อย" = เกินค่าเฉลี่ย ${mean} วัน ของคนที่ไม่มาในช่วงเดียวกัน`].filter(Boolean),
    link: '/checkin',
  };
}

/* ── 🧾 ใบรายงานของเสีย ("ใบสแครป" · /scrap-report · 20/11) — ตัวเลขตามใบ ไม่ใช่รายงานผลิต ── */
async function toolScrapReport({ lineName, period, all, vis, role }) {
  /* จอนี้มีสิทธิ์ของตัวเอง (page:/scrap-report) — แชทต้องไม่เปิดทางลัดให้คนที่เข้าหน้านั้นไม่ได้ */
  if (!canAccessPage('/scrap-report', role)) return { text: 'บัญชีนี้ไม่มีสิทธิ์ดูใบรายงานของเสีย (/scrap-report) — ถาม "ของเสียสูงสุด" เพื่อดูของเสียจากรายงานผลิตแทน' };
  const names = scopeNames(all, vis, lineName);
  const rep = await fetchAllPages(() => {
    let q = supabaseDR.from('scrap_reports').select('id, report_date, line_name, status, doc_no')
      .gte('report_date', period.from).lte('report_date', period.to);
    if (lineName) q = q.in('line_name', names || []);
    return q;
  });
  if (rep.error || rep.truncated) return fail('ใบรายงานของเสีย', rep.error || 'ใบเยอะเกินเพดาน — ลองช่วงสั้นลง');
  const rows = rep.rows.filter(r => inNames(names)(r.line_name));
  const hidden = rep.rows.length - rows.length;
  const it = await fetchByIds(rows.map(r => r.id), c => supabaseDR.from('scrap_report_items')
    .select('id, report_id, mat_no, part_no, part_name, qty, confirm_qty').in('report_id', c));
  if (it.error || it.truncated) return fail('รายการในใบรายงานของเสีย', it.error || 'ข้อมูลเยอะเกินเพดาน');
  const r = scrapReportSummary(rows, it.rows, 5);
  /* ใบเป็นรายวัน ไม่แยกกะ ⇒ ป้ายช่วงตัดคำว่า "· กะ…" ออก (answerQuestion เขียนโน้ตบอกแล้ว) */
  const source = `ใบรายงานของเสีย (FM-PD2-002) · ${whoText(lineName, vis)} · ${period.label.replace(/ · กะ.*$/, '')} · ${r.reports} ใบ`;
  const st = Object.entries(r.byStatus).map(([k, v]) => `${SCRAP_STATUS_LABEL[k]} ${v}`).join(' · ');
  const notes = [
    hidden ? `ซ่อน ${hidden} ใบที่อยู่ไลน์นอกขอบเขต` : null,
    r.unknownStatus ? `ใบสถานะที่ระบบไม่รู้จัก ${r.unknownStatus} ใบ (รวมในยอดแล้ว)` : null,
    r.confirmDiffers ? `ยอดช่อง "ยืนยัน" รวม ${fmtInt(r.confirm)} ชิ้น ไม่เท่ากับ Q'TY` : null,
    'ตัวเลขตามใบ — รวมชิ้นที่ QA เบิกทดสอบ + พาร์ทย่อยที่คีย์เพิ่ม · ไม่ใช่ตัวเลขเดียวกับ "ของเสียสูงสุด" (รายงานผลิต)',
  ].filter(Boolean);
  if (!r.reports) return { source, text: 'ยังไม่มีใบรายงานของเสียในช่วงนี้', notes, link: '/scrap-report' };
  return {
    source,
    text: `${r.reports} ใบ (${st || '—'}) · รวม ${fmtInt(r.total)} ชิ้น`
      + (r.top.length ? '\n' + r.top.map((e, i) => `${i + 1}. ${e.key}${e.name && e.name !== e.key ? ` ${e.name}` : ''} — ${fmtInt(e.qty)} ชิ้น`).join('\n') : '')
      + (r.parts > r.top.length ? `\n· อีก ${r.parts - r.top.length} พาร์ท` : ''),
    notes, link: '/scrap-report',
  };
}

/* ── เครื่องมือ: ⚡ ค่าไฟ (09/12 · คำสั่ง user "ทำเรื่องค่าไฟก่อน") ─────────────────
   แหล่ง = DR `energy_monthly` (หน้า /energy · กรอกรายเดือน) — ไม่ระบุไลน์ = แถว "บิลทั้งโรงงาน" (scope_kind 'plant')
   · ระบุไลน์ = แถวรายไลน์ของไลน์นั้น + ไลน์ลูก (ในขอบเขต) · ข้อมูลเป็นรายเดือน ⇒ ช่วงที่ถามถูกขยายเป็นเดือนเต็ม (บอกบนจอ)
   · ตาราง CFO `act08_elec_bill` ยังว่าง (09/12) — ยังไม่อ่าน */
/* ช่วงที่ถามตรงเดือนเต็มไหม (ต้นเดือน → สิ้นเดือน) — ไม่ตรง = ต้องบอกว่าแสดงทั้งเดือน */
const wholeMonths = (period) => {
  const [y, m, d] = String(period.to).split('-').map(Number);
  return String(period.from).endsWith('-01') && d === new Date(Date.UTC(y, m, 0)).getUTCDate();
};
async function toolElectricity({ lineName, period, all, vis, role }) {
  if (!canAccessPage('/energy', role)) return { text: 'บัญชีนี้ไม่มีสิทธิ์ดูหน้าพลังงานไฟฟ้า (/energy)' };
  const months = monthKeysBetween(period.from, period.to);
  if (!months.length) return { text: 'อ่านช่วงเวลาไม่ออก — ลองระบุเดือน เช่น "ค่าไฟ เดือน 10"' };
  const names = lineName ? scopeNames(all, vis, lineName) : null;
  if (names && !names.length) return { text: `ไลน์ ${lineName} อยู่นอกขอบเขตที่บัญชีนี้เห็น` };
  const base = () => {
    let q = supabaseDR.from('energy_monthly').select('scope_name, month_key, qty, cost, source').eq('utility', 'electric');
    return names ? q.eq('scope_kind', 'line').in('scope_name', names) : q.eq('scope_kind', 'plant');
  };
  const { data, error } = await base().in('month_key', months);
  if (error) return fail('ข้อมูลไฟฟ้า', error);
  const rows = names ? (data || []).filter(r => names.includes(r.scope_name)) : (data || []);
  const who = lineName ? `ไลน์ ${lineName}${names.length > 1 ? ` (รวมไลน์ลูก ${names.length - 1} ไลน์)` : ''}` : 'บิลทั้งโรงงาน';
  const mLabel = months.length === 1 ? monthLabel(months[0]) : `${monthLabel(months[0])} – ${monthLabel(months[months.length - 1])}`;
  const source = `ค่าไฟ · ${who} · ${mLabel}`;
  const sum = electricitySummary(rows);
  if (sum.qty == null) {
    /* ไม่มีข้อมูลเดือนที่ถาม — บอกเดือนล่าสุดที่มี (ห้ามตอบ 0) */
    const last = await base().not('qty', 'is', null).order('month_key', { ascending: false }).limit(1);
    const lastKey = last.error ? null : last.data?.[0]?.month_key;
    return { source, link: '/energy',
      text: `ยังไม่มีข้อมูลไฟฟ้าของ${mLabel}` + (lastKey ? `\nล่าสุดที่กรอกไว้: ${monthLabel(lastKey)} — ถาม "ค่าไฟ ${monthLabel(lastKey)}"` : '') };
  }
  const costLine = {
    ok: `ค่าไฟรวม ${fmtInt(sum.cost)} บาท (${sum.rate} บาท/หน่วย)`,
    none: 'ค่าไฟ (บาท): ยังไม่ได้กรอก',
    partial: `ค่าไฟ (บาท): กรอกไม่ครบทุกเดือน/ทุกไลน์ — ยังรวมเป็นยอดเดียวไม่ได้`,
    suspect: `ค่าไฟ (บาท): ⚠️ ช่องค่าไฟรวมกรอกไว้ ${sum.cost} บาท = ${sum.rate ?? '—'} บาท/หน่วย ผิดปกติ (ปกติ 3.5–5) — น่าจะกรอกผิดช่อง/ผิดหลัก จึงไม่แสดงเป็นยอดจริง แก้ได้ที่ /energy`,
  }[sum.costState];
  const missing = months.filter(m => !sum.months.includes(m));
  const notes = [
    /* ที่มาตามแถวจริง (manual/meter/estimated) — ห้ามให้ค่ากรอกมือดูเหมือนค่าวัด (energy.js SOURCE_META) */
    `ที่มา: ${[...new Set(rows.map(r => SOURCE_META[r.source]?.label || r.source || 'ไม่ระบุ'))].join(' · ')} (รายเดือน · หน้า /energy)`,
    wholeMonths(period) ? null : 'ข้อมูลไฟเป็นรายเดือน — แสดงยอดของเดือนที่ช่วงนี้แตะ (ไม่ใช่เฉพาะวันที่ถาม)',
    missing.length ? `ยังไม่มีข้อมูล: ${missing.map(monthLabel).join(', ')}` : null,
    period.shift ? 'ข้อมูลไฟไม่แยกกะ — แสดงทั้งเดือน' : null,
  ].filter(Boolean);
  return { source, link: '/energy', notes,
    text: `ใช้ไฟ ${fmtInt(sum.qty)} kWh\n${costLine}` };
}

/* ══ รอบ 3 (10/12 · 10 คำถามจริงที่ตอบไม่ได้จาก askbot_unanswered) ═══════════════ */

/* ── 📦 ของต่ำกว่าขั้นต่ำ — 3 ทะเบียน · กฎตัดสินอยู่ของกลางเดิมทุกตัว (ห้ามคิดใหม่ที่นี่)
   หน้าไลน์ = `loadMinAlerts()` (minDemandOps · ตัวเดียวกับแผนผลิต/Daily Report)
   คัมบัง = `releaseDueRows()` (ตัวเดียวกับบอร์ดคัมบัง /heijunka) · อะไหล่ = `stockState()` (ทะเบียนอะไหล่)
   📏 "ใกล้ขั้นต่ำ" (user กำหนด 10/12) = เหนือ min แต่ไม่เกิน min × 1.2 (`isNearMin`) — แสดงเพิ่มเฉพาะคำถามที่มีคำว่า "ใกล้"
      คัมบัง: ใช้ `releaseDueRows()` ตัวเดิมกับ min × 1.2 แล้วกันตัวที่ถึง min จริงออก (ไม่เขียนกติกาคลังชุดที่ 2) */
const nearHead = (n) => `\n\n🟡 ใกล้ขั้นต่ำ (เหลือไม่เกิน ${Math.round((NEAR_MIN_RATIO - 1) * 100)}% เหนือ min) ${n} รายการ`;
const nearPart = (want, rows, line) => (!want ? ''
  : rows.length ? `${nearHead(rows.length)}\n${rows.slice(0, 8).map(line).join('\n')}${listMore(rows.length, 8)}` : `${nearHead(0)}`);
const listMore = (n, shown) => (n > shown ? `\n· อีก ${n - shown} รายการ` : '');

async function toolStockMin({ kind, lineName, all, vis, role, raw }) {
  if (!kind) {
    return { text: 'ขั้นต่ำของอะไร? ในระบบมี 3 ทะเบียนแยกกัน — เลือกได้เลย:', hints: STOCK_KIND_HINTS };
  }
  const names = scopeNames(all, vis, lineName);
  const inScope = inNames(names);
  const want = wantsNearMin(raw);
  if (kind === 'spare') {
    /* แท็บคลังอะไหล่ใน /equipment ยืมสิทธิ์หน้า /mtn-repair (EquipmentHub) */
    if (!canAccessPage('/mtn-repair', role)) return { text: 'บัญชีนี้ไม่มีสิทธิ์ดูคลังอะไหล่ (สิทธิ์หน้า /mtn-repair)' };
    const { data, error } = await supabaseDR.from('mtn_spare_parts')
      .select('code, name, unit, stock_qty, min_qty, team').eq('is_active', true).gt('min_qty', 0)
      /* cap-ok: อะไหล่ที่ตั้งขั้นต่ำมีหลักร้อย (10/12 = 321 ตัว active) */
      .limit(1000);
    if (error) return fail('ทะเบียนอะไหล่', error);
    const ratio = (p) => (Number(p.stock_qty) || 0) / Number(p.min_qty);
    const rows = (data || []).map(p => ({ ...p, st: stockState(p).key })).filter(p => p.st === 'out' || p.st === 'low')
      .sort((a, b) => ratio(a) - ratio(b));
    const near = (data || []).filter(p => isNearMin(p.stock_qty, p.min_qty)).sort((a, b) => ratio(a) - ratio(b));
    const line = (r) => `· ${r.code ? `${r.code} ` : ''}${r.name} — เหลือ ${fmtInt(Number(r.stock_qty) || 0)} / ขั้นต่ำ ${fmtInt(r.min_qty)} ${r.unit || ''}${r.team ? ` · ${r.team}` : ''}`;
    const source = `อะไหล่ช่างถึง/${want ? 'ใกล้' : 'ต่ำกว่า'}ขั้นต่ำ · ทุกทีม · ตั้งขั้นต่ำไว้ ${(data || []).length} ตัว`;
    const notes = [lineName ? 'อะไหล่แยกตามทีมช่าง ไม่แยกไลน์ — แสดงทุกทีม' : null,
      (data || []).length >= 1000 ? '⚠️ อ่านได้ 1,000 ตัวแรก — อาจไม่ครบ' : null].filter(Boolean);
    const out = rows.filter(r => r.st === 'out').length;
    const main = !rows.length ? '✅ ไม่มีอะไหล่ที่ถึงขั้นต่ำ'
      : `ถึง/ต่ำกว่าขั้นต่ำ ${rows.length} ตัว${out ? ` (หมดแล้ว ${out})` : ''}\n${rows.slice(0, 8).map(line).join('\n')}${listMore(rows.length, 8)}`;
    return { source, notes, link: '/equipment?tab=spare', text: main + nearPart(want, near, line) };
  }
  if (kind === 'line') {
    if (!canAccessPage('/production-plan', role)) return { text: 'บัญชีนี้ไม่มีสิทธิ์ดูหน้าแผนผลิต (/production-plan) ที่แสดงของถึง min' };
    const r = await loadMinAlerts();
    if (r.error) return fail('ของถึง min หน้าไลน์', r.error);
    /* ขอบเขต = ไลน์เจ้าของงาน หรือไลน์ที่ของกอง (ตัวใดตัวหนึ่งอยู่ในขอบเขต) */
    const mine = (x) => inScope(x.ownerLine) || inScope(x.line_name);
    const scoped = r.rows.filter(mine);
    const at = scoped.filter(x => x.state === 'at_min');
    const near = scoped.filter(x => x.state === 'ok' && isNearMin(x.onHand, x.min))
      .sort((a, b) => a.onHand / a.min - b.onHand / b.min);
    const unknown = scoped.filter(x => x.state === 'unknown').length;
    const line = (x) => `· ${x.mat_no}${x.part_name ? ` ${x.part_name}` : ''} @${x.line_name} — เหลือ ${fmtInt(x.onHand)} / min ${fmtInt(x.min)}${x.refillPcs != null ? ` · เติม ${fmtInt(x.refillPcs)}` : ''}`;
    const source = `ของหน้าไลน์ถึง${want ? '/ใกล้' : ''} min · ${whoText(lineName, vis)} · ตั้ง min ไว้ ${scoped.length} คู่`;
    const notes = [
      unknown ? `ตอบไม่ได้ ${unknown} คู่ (ไม่มีบัญชี/บัญชีไม่ขยับนาน — เลข 0 ไม่ได้แปลว่าของหมด)` : null,
      r.rows.length - scoped.length ? `ซ่อน ${r.rows.length - scoped.length} คู่ที่อยู่นอกขอบเขต/ไลน์ที่ไม่ได้ถาม` : null].filter(Boolean);
    const main = !at.length ? '✅ ไม่มีของหน้าไลน์ที่ถึง min'
      : `ถึง min ${at.length} คู่\n${at.slice(0, 8).map(line).join('\n')}${listMore(at.length, 8)}`;
    return { source, notes, link: '/production-plan', text: main + nearPart(want, near, line) };
  }
  /* คัมบัง */
  if (!canAccessPage('/heijunka', role)) return { text: 'บัญชีนี้ไม่มีสิทธิ์ดูบอร์ดคัมบัง (/heijunka)' };
  const [std, lots, rr] = await Promise.all([
    fetchAllPages(() => supabaseDR.from('kanban_standards').select('id, mat_no, lot_size, min_qty, max_qty').eq('is_active', true)),
    fetchAllPages(() => supabaseDR.from('child_lot_requests').select('id, child_mat_no, status').in('status', ['pending', 'producing'])),
    supabaseDR.from('stock_inflow_rules').select('match_type, match_value, dest_line_name, is_active, mode').eq('is_active', true),
  ]);
  if (std.error || std.truncated) return fail('ทะเบียนคัมบัง', std.error || 'เยอะเกินเพดาน');
  if (lots.error || lots.truncated) return fail('ใบล็อตค้าง', lots.error || 'เยอะเกินเพดาน');
  if (rr.error) return fail('กฎรับเข้าคลัง', rr.error);
  let products;
  try { products = await loadProductsMaster(); } catch (e) { return fail('ทะเบียนสินค้า', e); }
  const mats = [...new Set(std.rows.filter(s => s.min_qty != null).map(s => s.mat_no).filter(Boolean))];
  const st = await fetchByIds(mats, part => supabaseDR.from('line_stock_summary')
    .select('line_name, mat_no, qty_on_hand').in('mat_no', part), { orderBy: ['line_name', 'mat_no'] });
  if (st.error || st.truncated) return fail('ยอดคงเหลือ', st.error || 'โหลดได้ไม่ครบ');
  const idx = new Map((st.rows || []).map(r => [`${r.line_name}|${r.mat_no}`, Number(r.qty_on_hand) || 0]));
  const r = releaseDueRows({ stds: std.rows, products, rules: rr.data || [], openMats: openLotMats(lots.rows),
    stockAt: (loc, mat) => (idx.has(`${loc}|${mat}`) ? idx.get(`${loc}|${mat}`) : null) });
  /* ขอบเขต: ไลน์ผลิตของพาร์ท · ไม่รู้ไลน์ = แสดงเฉพาะตอนถามทั้งโรงงาน (ขอบเขตไม่จำกัด) */
  const ok = (x) => (x.line_name ? inScope(x.line_name) : !names);
  const due = r.due.filter(ok), queued = r.alreadyQueued.filter(ok);
  const hidden = (r.due.length + r.alreadyQueued.length) - (due.length + queued.length);
  /* ใกล้ขั้นต่ำ: ตัวเดิมกับ min × 1.2 → เหลือเฉพาะที่ยังเหนือ min จริง (min เดิมของแต่ละ MAT) */
  let near = [], nearQueued = 0;
  if (want) {
    const minOf = new Map(std.rows.filter(s => s.min_qty != null).map(s => [s.mat_no, Number(s.min_qty)]));
    const r2 = releaseDueRows({ stds: std.rows.map(s => (s.min_qty == null ? s : { ...s, min_qty: Number(s.min_qty) * NEAR_MIN_RATIO })),
      products, rules: rr.data || [], openMats: openLotMats(lots.rows),
      stockAt: (loc, mat) => (idx.has(`${loc}|${mat}`) ? idx.get(`${loc}|${mat}`) : null) });
    const pick = (x) => ok(x) && isNearMin(x.have, minOf.get(x.mat_no));
    near = r2.due.filter(pick).map(x => ({ ...x, min: minOf.get(x.mat_no) }));
    nearQueued = r2.alreadyQueued.filter(pick).length;
  }
  const line = (x) => `· ${x.mat_no}${x.part_name ? ` ${x.part_name}` : ''}${x.line_name ? ` (${x.line_name})` : ''} — เหลือ ${fmtInt(x.have)} / min ${fmtInt(x.min)}`;
  const source = `คัมบังถึง${want ? '/ใกล้' : ''}ขั้นต่ำ (ต้องปล่อยเข้าไลน์) · ${whoText(lineName, vis)}`;
  const notes = [
    nearQueued ? `ใกล้ขั้นต่ำแต่มีใบล็อตค้างอยู่แล้ว ${nearQueued} ตัว — ไม่แสดง` : null,
    queued.length ? `ถึงขั้นต่ำแต่มีใบล็อตค้างอยู่แล้ว ${queued.length} ตัว — ไม่นับเป็นต้องปล่อยเพิ่ม` : null,
    r.unknown.length ? `ไม่มีบัญชีคงเหลือ ${r.unknown.length} ตัว — ตอบไม่ได้` : null,
    r.noMin.length ? `ยังไม่ตั้ง min ${r.noMin.length} ตัว — ไม่ได้เฝ้า` : null,
    hidden ? `ซ่อน ${hidden} ตัวที่อยู่ไลน์นอกขอบเขต/ไม่ทราบไลน์` : null].filter(Boolean);
  const main = !due.length ? '✅ ไม่มีพาร์ทคัมบังที่ถึงขั้นต่ำและยังไม่มีใบ'
    : `ต้องปล่อยคัมบัง ${due.length} ตัว\n${due.slice(0, 8).map(line).join('\n')}${listMore(due.length, 8)}`;
  return { source, notes, link: '/heijunka', text: main + nearPart(want, near, line) };
}

/* ── 🔎 ค้นปัญหาจากรายละเอียด downtime (กะที่ปิดแล้ว + กำลังเดิน · ในขอบเขต) ──
   คำค้นทุกคำต้องเจอ (รายละเอียด หรือ เลขเครื่อง) · คำอังกฤษยอมรากศัพท์ ("feeder" เจอ "Feed") */
async function toolDtSearch({ keyword, period, all, vis, chart = null }) {
  if (!keyword) return { text: 'ค้นปัญหาเรื่องอะไร? พิมพ์คำต่อท้าย เช่น "ปัญหา nut feed" หรือ "ปัญหา NF-56"' };
  const terms = searchTerms(keyword);
  const names = scopeNames(all, vis, null);
  const { closed, open } = await closedAndOpen(period, names, 'id, line_name, work_date');
  if (closed.error || open.error) return fail('กะผลิต', closed.error || open.error);
  const sess = new Map([...closed.rows, ...open.rows].map(s => [s.id, s]));
  /* กรองฝั่งฐานด้วยคำที่ยาวสุด (ลดไบต์) แล้วกรองครบทุกคำฝั่งเบราว์เซอร์ */
  const lead = [...terms].sort((a, b) => b[b.length - 1].length - a[a.length - 1].length)[0];
  const pat = lead[lead.length - 1].replace(/[%_,()*]/g, '');
  const dt = await fetchByIds([...sess.keys()], c => supabaseDR.from('downtime_logs')
    .select('id, session_id, machine_no, description, duration_min, started_at')
    .in('session_id', c).or(`description.ilike.%${pat}%,machine_no.ilike.%${pat}%`));
  if (dt.error || dt.truncated) return fail('รายการ downtime', dt.error || 'เยอะเกินเพดาน — ลองช่วงสั้นลง');
  const rows = dt.rows.filter(d => dtMatchesTerms(d, terms)).map(d => ({ ...d, s: sess.get(d.session_id) }));
  const source = `ค้นปัญหา "${keyword}" · ${whoText(null, vis)} · ${period.label}`;
  if (!rows.length) return { source, text: `ไม่พบรายการ downtime ที่มีคำว่า "${keyword}" ในช่วงนี้`,
    notes: ['ค้นจากรายละเอียดที่คนพิมพ์ + เลขเครื่อง — ลองคำสั้นลง หรือขยายช่วง เช่น "เดือนที่แล้ว"'], link: '/oee-analytics' };
  const min = rows.reduce((t, d) => t + (Number(d.duration_min) || 0), 0);
  const byM = {};
  rows.forEach(d => { const k = d.machine_no || 'ไม่ระบุเครื่อง'; byM[k] = (byM[k] || 0) + 1; });
  const topM = Object.entries(byM).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const recent = [...rows].sort((a, b) => String(b.started_at || b.s?.work_date).localeCompare(String(a.started_at || a.s?.work_date))).slice(0, 5);
  /* 📊 กราฟแท่งรายเดือน (21/12) — 2 กราฟซ้อนแกน X เดียวกัน (ครั้ง · นาที) ห้ามแกน Y 2 ข้าง (UI §6.19) */
  const bars = chart === 'month' ? dtMonthly(rows, period.from, period.to) : null;
  const openN = bars ? bars.reduce((t, b) => t + b.open, 0) : 0;
  const chartNotes = bars ? [
    'กราฟแท่งละ 1 เดือน · เดือนของรายการ = วันทำงานของกะ',
    period.from === ALL_FROM ? `ระบบเริ่มเก็บข้อมูล ${bucketLabel(ALL_FROM.slice(0, 7), 'month')} — ไม่มีแท่งก่อนหน้านั้น` : null,
    openN ? `ยังไม่ปิด ${openN} รายการ — นับในจำนวนครั้ง แต่ยังไม่มีนาที` : null].filter(Boolean) : [];
  return { source, link: '/oee-analytics',
    chart: bars ? { kind: 'month_bars', bars, series: [{ key: 'count', label: 'จำนวนครั้ง', unit: 'ครั้ง' }, { key: 'min', label: 'นาทีที่หยุด', unit: 'นาที' }] } : undefined,
    /* 21/12 user: กราฟขึ้นก่อนรายการล่าสุด ⇒ ขอกราฟ = แยกรายการล่าสุดไป `textAfter` (จอวาด text → กราฟ → textAfter) */
    ...(() => {
      const head = `เจอ ${rows.length} ครั้ง · รวม ${fmtInt(min)} นาที\nเครื่องที่เจอบ่อย: ${topM.map(([m, n]) => `${m} (${n})`).join(' · ')}`;
      const list = 'ล่าสุด:\n' + recent.map(d => `· ${d.s?.work_date || ''} ${d.s?.line_name || ''} ${d.machine_no || ''} — ${String(d.description || '').slice(0, 50)}${d.duration_min != null ? ` (${fmtInt(d.duration_min)} น.)` : ' (ยังไม่ปิด)'}`).join('\n');
      return bars ? { text: head, textAfter: list } : { text: `${head}\n${list}` };
    })(),
    notes: [...chartNotes, open.rows.length ? `รวมกะที่ยังไม่ปิด ${open.rows.length} กะ` : null].filter(Boolean) };
}

/* ── 🧭 สถานการณ์ (user เคาะ 10/12: ยอดผลิต · เครื่องหยุดตอนนี้ · OEE · MO/4M ค้าง)
   เรียกเครื่องมือเดิม 5 ตัว — ตัวไหนอ่านไม่ได้ เขียนเฉพาะส่วนนั้น ส่วนอื่นยังตอบ */
async function toolOverview({ pick, lineName, period, all, vis, products, nowMs, today }) {
  const parts = [
    ['🏭 ยอดผลิต', () => toolProduction({ pick: pick?.kind === 'line' ? pick : null, period, all, vis, products })],
    ['🔴 เครื่องหยุดตอนนี้', () => toolDownNow({ lineName, all, vis, nowMs })],
    ['📈 OEE', () => toolOee({ lineName, period, all, vis })],
    ['🔧 MO ค้าง', () => toolMoOpen({ lineName, all, vis, nowMs })],
    ['📝 4M ค้าง', () => toolFourM({ lineName, all, vis, today })],
  ];
  const res = await Promise.all(parts.map(([, f]) => f().catch(e => fail('ข้อมูล', e))));
  if (!lineName) {
    /* ภาพรวมทั้งโรงงาน: OEE ต่ำสุด 1 อันดับ ช่วยชี้เป้า (ไม่ใช่ตัวเลขใหม่ — มาจาก toolOeeLowest) */
    const low = await toolOeeLowest({ lineName: null, period, all, vis }).catch(() => null);
    const first = low?.text && /^1\. /.test(low.text) ? low.text.split('\n')[0].replace(/^1\. /, '') : null;
    if (first) res[2] = { ...res[2], text: `${res[2].text}\nต่ำสุด: ${first}` };
  }
  return {
    source: `สถานการณ์ · ${lineName ? `ไลน์ ${lineName}` : whoText(null, vis)} · ${period.label}`,
    text: parts.map(([h], i) => `${h}\n${res[i].text}`).join('\n\n'),
    notes: ['เครื่องหยุด/MO/4M = สถานะ ณ ตอนนี้ · ยอดผลิต/OEE = ตามช่วงที่ถาม · OEE นับเฉพาะกะที่ปิดแล้ว',
      ...res.flatMap((r, i) => (r.notes || []).map(n => `${parts[i][0].split(' ')[0]} ${n}`))],
    link: '/dashboard',
  };
}

/* ══ 🔎 สอบกลับพาร์ท + วัน (14/12 · คำสั่ง user "ลูกค้าบอกว่างาน 060 วันที่ 7/12/26 มีปัญหา") ══
   ตอบแยกกะ: ยอดผลิต · ของผิดปกติ · 4M (Man/Machine/Material/Method) — **ชุดย่อของ /order-trace**
   (หน้านั้นลึกกว่า: รายใบ · timeline · skill fit · PPE) ⇒ ท้ายคำตอบชี้ไปหน้านั้นเสมอ
   🔴 ขอบเขต: ใบผลิตของไลน์นอกขอบเขตผู้ถาม = ตัดทิ้ง + บอกจำนวน (กรองที่ตัวใบ — ไลน์มาจากกะของใบ)
   🔴 ชื่อคน = ข้อมูลส่วนบุคคล ⇒ ต้องมีสิทธิ์ /checkin (เหมือนคำถามรายคน · รอบ 4) · ไม่มีสิทธิ์ = บอกแค่จำนวน
   🔴 "ใครผลิต" = คนที่เช็คชื่อแล้วลงจุดงาน (`assigned_line`) ของไลน์นั้น — ไม่ใช่พนักงานสังกัดไลน์
      (คนสาย Apron สังกัดไลน์แม่ แต่ลงจุดงานที่ Line 60/61 · วัด 14/12) ⇒ ไม่ได้ลงจุดงาน = ไม่ขึ้น (เขียนบอก)
   🔴 อ่านก้อนไหนไม่ได้ = เขียนว่าอ่านไม่ได้ที่หัวข้อนั้น ห้ามตอบว่า "ไม่มี" */
const SHIFT_ICON = { day: '☀️', night: '🌙' };
const listNames = (arr, n) => arr.slice(0, n).join(', ') + (arr.length > n ? ` และอีก ${arr.length - n}` : '');
/* 📮 เคลมลูกค้าของพาร์ท (Main `qa_customer_claims`) — กรองหยาบฝั่ง server (แกน ilike / MAT ตรงตัว) แล้วจับซ้ำด้วย `claimsForPart()` */
const CLAIM_MAX = 200;
async function loadClaimsFor({ cores = [], mats = [] }) {
  const cs = [...new Set(cores)].filter(c => /^[A-Z0-9]+$/.test(c || ''));          // partCoreOf คืน A-Z0-9 ล้วน · `mat:` ไม่เข้า
  const ms = [...new Set(mats)].filter(m => /^[A-Za-z0-9-]+$/.test(m || ''));
  const ors = [...cs.map(c => `part_no.ilike.%${c}%`), ...(ms.length ? [`part_no.in.(${ms.join(',')})`] : [])];
  if (!ors.length) return { data: [] };
  return supabase.from('qa_customer_claims')
    .select('claim_no, claim_date, customer, customer_ref, part_no, line_name, category, severity, defect_desc, qty_claim, lot_ref, prod_date, prod_no, status')
    .or(ors.join(',')).order('claim_date', { ascending: false }).limit(CLAIM_MAX);
}
function claimSection(r, { canClaims, vis, claimKey, d, prodNos = [] }) {
  const H = '📮 เคลมลูกค้าของพาร์ทนี้ (ทุกช่วง)';
  if (!canClaims) return { text: `${H}: ดูได้เฉพาะบัญชีที่มีสิทธิ์หน้า QA (/qa)` };
  if (!r || r.error) return { text: `${H}: อ่านทะเบียนเคลมไม่ได้${r?.error?.message ? ` (${r.error.message})` : ''}` };
  const hit = claimsForPart(r.data || [], claimKey);
  const inScope = hit.filter(c => !vis?.names || !c.line_name || vis.names.has(c.line_name));
  const hidden = hit.length - inScope.length;
  /* 🎯 ตรงวัน/ใบก่อน แล้วค่อยใหม่→เก่า (r.data เรียงวันเคลมใหม่ก่อนแล้ว · sort คงลำดับเดิมเมื่อ rank เท่ากัน) */
  const live = inScope.filter(c => c.status !== 'cancelled')
    .map(c => ({ c, m: claimLotMatch(c, { d, prodNos }) })).sort((a, b) => a.m.rank - b.m.rank);
  const cancelled = inScope.length - live.length;
  const notes = [
    hidden ? `ซ่อนเคลม ${hidden} ใบที่อยู่ไลน์นอกขอบเขตของคุณ` : null,
    cancelled ? `ไม่นับเคลมที่ยกเลิก (เปิดผิด) ${cancelled} ใบ` : null,
    (r.data || []).length >= CLAIM_MAX ? `ทะเบียนเคลมเกิน ${CLAIM_MAX} ใบ — แสดงเฉพาะล่าสุด` : null,
    claimKey.noMaster ? 'อ่านทะเบียนสินค้าไม่ได้ — จับเคลมด้วยเลข MAT อย่างเดียว (เคลมที่ลงเป็นเลขพาร์ทอาจไม่ขึ้น)' : null,
  ];
  if (!live.length) return { text: `${H}: ไม่มีเคลมในทะเบียน`, notes };
  const SHOW = 5;
  const rows = live.slice(0, SHOW).map(({ c, m }) => `• ${m.tag && m.rank <= 2 ? `${m.tag} · ` : ''}${c.claim_no} · ${c.claim_date} · ${c.customer}${c.customer_ref ? ` (${c.customer_ref})` : ''} · ${String(c.defect_desc || '').slice(0, 60)}`
    + ` · ${fmtInt(c.qty_claim || 0)} ชิ้น · ${CLAIM_SEVERITY_LABEL[c.severity] || c.severity} · ${CLAIM_STATUS_LABEL[c.status] || c.status}`
    + `${c.line_name ? ` · ${c.line_name}` : ''}${c.lot_ref ? ` · อ้างล็อต ${c.lot_ref}` : ''}${m.tag && m.rank > 2 ? ` · ${m.tag}` : ''}`);
  if (live.length > SHOW) rows.push(`… อีก ${live.length - SHOW} ใบ`);
  const hits = live.filter(x => x.m.rank <= 1).length;
  const anyRef = live.some(({ c }) => c.prod_date || c.prod_no || c.lot_ref);
  notes.push(hits ? `🎯 ${hits} ใบอ้างวันผลิตตรงกับที่สอบกลับ (ตามช่องวันผลิต/เลขใบผลิต หรือที่แกะได้จาก Lot ในใบเคลม)` : null,
    anyRef ? 'เคลมที่ไม่มีป้าย 🎯 = ประวัติของพาร์ท ยืนยันไม่ได้ว่ามาจากวัน/ใบนี้'
      : 'เคลมในทะเบียนไม่ได้อ้างวันผลิต/เลขใบผลิต — เป็นประวัติของพาร์ท ยืนยันไม่ได้ว่ามาจากวัน/ใบนี้ · QA กรอกได้ที่ใบเคลม (หน้า QA แท็บเคลมลูกค้า)');
  return { text: `${H}: ${live.length} ใบ\n${rows.join('\n')}`, notes };
}

async function toolTrace({ pick, period, all, vis, role }) {
  if (period.from !== period.to) return { text: 'สอบกลับได้ทีละวัน — ระบุวันผลิต เช่น "สอบกลับ 060 วันที่ 7/12/26"' };
  const d = period.from;
  const od = await fetchAllPages(() => {
    let q = supabaseDR.from('prod_orders')
      .select('id, prod_no, mat_no, status, qty, qty_ok, qty_actual, session_id, production_sessions!inner(id, work_date, status, line_name, shift)')
      .in('mat_no', pick.mats).eq('production_sessions.work_date', d)
      .in('production_sessions.status', SESSION_STATUSES_REAL);
    if (period.shift) q = q.eq('production_sessions.shift', period.shift);
    return q;
  });
  if (od.error || od.truncated) return fail('ใบผลิต', od.error || 'ข้อมูลเยอะเกินเพดาน');
  const okLine = (ln) => !vis.names || vis.names.has(ln);
  const orders = od.rows.filter(o => okLine(o.production_sessions?.line_name) && (!period.shift || o.production_sessions?.shift === period.shift));
  const hidden = od.rows.length - orders.length;
  const source = `สอบกลับ พาร์ท ${pick.label}${pick.p_no ? ` (${pick.p_no})` : ''} · ${period.label}`;
  const hiddenNote = hidden ? `ซ่อน ${hidden} ใบผลิตที่อยู่ไลน์นอกขอบเขตของคุณ` : null;
  if (!orders.length) {
    return { source, text: `ไม่พบใบผลิตของพาร์ทนี้ในวันที่ ${d}${period.shift ? ` (${SHIFT_LABEL[period.shift]})` : ''}`,
      notes: [hiddenNote, 'ลองวันก่อน/หลัง — วันที่ปั๊มบนชิ้นงานอาจเป็นวันทำงานที่ต่างจากวันปฏิทิน (กะดึกหลังเที่ยงคืนนับเป็นวันก่อนหน้า)'].filter(Boolean),
      link: '/order-trace' };
  }
  return traceReport({ orders, d, source, hiddenNote, all, vis, role, claimKey: { cores: [pick.core], mats: pick.mats } });
}

/* ใบ select ร่วมของ 2 ทางสอบกลับ (พาร์ท+วัน · เลขใบผลิต) */
const TRACE_ORDER_COLS = 'id, prod_no, mat_no, status, qty, qty_ok, qty_actual, session_id, production_sessions!inner(id, work_date, status, line_name, shift)';

/**
 * 🔎 สอบกลับจากเลขใบผลิต (14/12 · คำสั่ง user) — `prod_no` ไม่ unique (ใบคัมบังวนใช้หลายวัน)
 * ⇒ เจอหลายวัน = ให้เลือกวัน (ปุ่ม) ห้ามเดา · วันเดียว = รายงานแบบเดียวกับสอบกลับพาร์ท แต่เฉพาะใบนี้
 */
async function toolTraceOrder({ prodNo, period, shift, all, vis, role }) {
  const od = await fetchAllPages(() => {
    let q = supabaseDR.from('prod_orders').select(TRACE_ORDER_COLS)
      .eq('prod_no', prodNo).in('production_sessions.status', SESSION_STATUSES_REAL);
    if (period) q = q.gte('production_sessions.work_date', period.from).lte('production_sessions.work_date', period.to);
    if (shift) q = q.eq('production_sessions.shift', shift.key);
    return q;
  });
  if (od.error || od.truncated) return fail('ใบผลิต', od.error || 'ข้อมูลเยอะเกินเพดาน');
  const okLine = (ln) => !vis.names || vis.names.has(ln);
  const rows = od.rows.filter(o => okLine(o.production_sessions?.line_name) && (!shift || o.production_sessions?.shift === shift.key));
  const hidden = od.rows.length - rows.length;
  const hiddenNote = hidden ? `ซ่อน ${hidden} รายการที่อยู่ไลน์นอกขอบเขตของคุณ` : null;
  const when = [period?.label, shift?.label].filter(Boolean).join(' · ');
  const source = `สอบกลับใบผลิต ${prodNo}${when ? ` · ${when}` : ''}`;
  if (!rows.length) {
    return { source, text: `ไม่พบใบผลิต ${prodNo}${when ? ` ในช่วง ${when}` : ''}`,
      notes: [hiddenNote, 'ต้องพิมพ์เลขให้ตรงทุกหลัก (รวม 0 ข้างหน้า) · ค้นแบบบางส่วน/สแกนได้ที่หน้าสอบกลับ'].filter(Boolean),
      link: `/order-trace?q=${encodeURIComponent(prodNo)}` };
  }
  const byDay = new Map();
  for (const o of rows) {
    const d = o.production_sessions.work_date;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(o);
  }
  if (byDay.size > 1) {
    const days = [...byDay.keys()].sort().reverse();
    const MAX = 8;
    const shiftsOf = (os) => [...new Set(os.map(o => o.production_sessions.shift))];
    const lines = days.map(d => {
      const os = byDay.get(d);
      return `• ${d} ${shiftsOf(os).map(x => SHIFT_LABEL[x] || x).join('+')} · ${[...new Set(os.map(o => o.production_sessions.line_name))].join(', ')} · MAT ${[...new Set(os.map(o => o.mat_no))].join(', ')} · ${fmtInt(productionTotals(os).total)} ชิ้น`;
    });
    return { source,
      text: `ใบผลิต ${prodNo} ถูกใช้ผลิต ${days.length} วัน (ใบคัมบังวนใช้ซ้ำ) — งานที่มีปัญหาผลิตวันไหน? (แตะเพื่อเลือก)\n${lines.join('\n')}`,
      hints: days.slice(0, MAX).map(d => {
        const sh = shiftsOf(byDay.get(d));
        return `สอบกลับใบผลิต ${prodNo} วันที่ ${d}${shift ? ` ${shift.label}` : sh.length === 1 ? ` ${SHIFT_LABEL[sh[0]] || ''}` : ''}`.trim();
      }),
      notes: [hiddenNote, days.length > MAX ? `ปุ่มแสดง ${MAX} วันล่าสุด — วันอื่นพิมพ์เอง เช่น "สอบกลับใบผลิต ${prodNo} วันที่ ${days[days.length - 1]}"` : null,
        'ดูวันผลิตได้จากป้าย/วันที่ปั๊มบนชิ้นงาน (กะดึกหลังเที่ยงคืนนับเป็นวันทำงานก่อนหน้า)'].filter(Boolean),
      link: `/order-trace?q=${encodeURIComponent(prodNo)}` };
  }
  const [d, orders] = [...byDay.entries()][0];
  const mats = [...new Set(orders.map(o => o.mat_no).filter(Boolean))];
  /* แกนพาร์ทของ MAT ใบนี้ (จับเคลม) — ทะเบียนสินค้าอ่านไม่ได้ = จับด้วย MAT อย่างเดียว + บอกบนจอ */
  let products = null;
  try { products = await loadProductsMaster(); } catch { products = null; }
  const cores = (products || []).filter(p => mats.includes(p.mat_no)).map(p => partCoreOf(p.p_no)).filter(Boolean);
  return traceReport({ orders, d, hiddenNote, all, vis, role, prodNo, claimKey: { cores, mats, noMaster: !products },
    source: `สอบกลับใบผลิต ${prodNo}${mats.length ? ` (MAT ${mats.join(', ')})` : ''} · วันที่ ${d}${shift ? ` · ${shift.label}` : ''}` });
}

/** เนื้อรายงานสอบกลับ (แยกกะ · 4M) — `orders` = ใบที่สอบกลับ (วันเดียวกันทั้งชุด) · `prodNo` = มาจากเลขใบผลิต */
async function traceReport({ orders, d, source, hiddenNote, all, vis, role, prodNo = null, claimKey = null }) {
  /* กะของใบชุดนี้ (1 กะ = 1 แถว production_sessions) */
  const sessBy = new Map();
  for (const o of orders) { const s = o.production_sessions; if (s?.id) sessBy.set(s.id, s); }
  const sessions = [...sessBy.values()].sort((a, b) => (a.shift === b.shift ? String(a.line_name).localeCompare(String(b.line_name)) : a.shift === 'day' ? -1 : 1));
  const sessIds = sessions.map(s => s.id);
  const orderIds = new Set(orders.map(o => o.id));
  const lineNames = [...new Set(sessions.map(s => s.line_name).filter(Boolean))];
  const famNames = [...new Set(lineNames.flatMap(n => selfAndDescendants(all, n)))];
  const famIds = all.filter(l => famNames.includes(l.name)).map(l => l.id);
  const canNames = canAccessPage('/checkin', role);

  const canClaims = canAccessPage('/qa', role);
  const [dfR, dtR, lotR, fmR, wsId, wsName, clR] = await Promise.all([
    fetchByIds(sessIds, c => supabaseDR.from('defect_logs')
      .select(`id, session_id, prod_order_id, qty_ng, qty_suspect, qty_repair, is_trial, excl_from_q, description, dr_defect_types(name_th, excl_from_q), ${QBIN_EMBED}`).in('session_id', c)),
    fetchByIds(sessIds, c => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', c)),
    fetchByIds(orders.map(o => o.prod_no).filter(Boolean), c => supabaseDR.from('child_lot_requests')
      .select('source_prod_no, child_mat_no, lot_qty, status').eq('work_date', d).in('source_prod_no', c)),   // prod_no วนใช้หลายวัน ⇒ ต้องตรึงวัน
    /* ทั้งวันทุกไลน์ — ใบของไลน์นี้ใช้ทั้งก้อน · ใบไลน์อื่นใช้เฉพาะ 4M Man ที่พาดพิงชื่อคนในกะ (ย้ายจุด/ข้ามไลน์ · แบบ /order-trace) */
    supabase.from('four_m_logs').select('id, category, status, description, line_name').eq('work_date', d),
    famIds.length ? supabase.from('workstations').select('id, station_name').in('line_id', famIds) : Promise.resolve({ data: [] }),
    supabase.from('workstations').select('id, station_name').in('line_name', famNames),
    canClaims && claimKey ? loadClaimsFor(claimKey) : Promise.resolve(null),
  ]);
  /* MO ที่เปิดจากใบ downtime ของกะเหล่านี้ (ผูกตรง `source_downtime_id` · แบบเดียวกับ /order-trace) */
  const dtRows = dtR.error || dtR.truncated ? [] : dtR.rows;
  const moR = dtRows.length ? await fetchByIds(dtRows.map(x => x.id), c => supabaseDR.from('mtn_orders')
    .select('source_downtime_id, mo_no, status, machine_no').in('source_downtime_id', c)) : { rows: [] };
  /* คนที่ลงจุดงานของไลน์นี้ในวันนั้น */
  const wsErr = wsId.error || wsName.error;
  const stations = Object.fromEntries([...(wsId.data || []), ...(wsName.data || [])].map(w => [String(w.id), w.station_name]));
  const wsKeys = Object.keys(stations);
  const plR = wsKeys.length && !wsErr ? await fetchByIds(wsKeys, c => supabase.from('daily_production_logs')
    .select('employee_id, assigned_line, shift, is_present').eq('work_date', d).in('assigned_line', c)) : { rows: [] };
  const presentLogs = (plR.rows || []).filter(l => l.is_present);
  const empR = canNames && presentLogs.length ? await fetchByIds([...new Set(presentLogs.map(l => l.employee_id))],
    c => supabase.from('employees').select('id, name').in('id', c)) : { rows: [] };
  const nameOf = Object.fromEntries((empR.rows || []).map(e => [e.id, e.name]));

  const notes = [hiddenNote];
  const blocks = sessions.map(s => {
    const os = orders.filter(o => o.session_id === s.id);
    const t = productionTotals(os);
    const live = s.status !== 'closed';
    const lines = [`${SHIFT_ICON[s.shift] || '•'} ${SHIFT_LABEL[s.shift] || s.shift || 'ไม่ระบุกะ'} · ${s.line_name}${live ? ' (กะยังไม่ปิด — ตัวเลขยังเปลี่ยนได้)' : ''}`];
    /* ① ผลิตไปเท่าไหร่ */
    lines.push(`📊 ผลิต ${fmtInt(t.total)} ชิ้น · ${os.length} ใบ` + (t.rows.length > 1 ? ` (${t.rows.map(r => `${r.mat_no} ${fmtInt(r.produced)}`).join(' · ')})` : ''));
    /* ② ของผิดปกติ — ของเสียของใบพาร์ทนี้ + ใบที่ไม่ผูกใบผลิต (อาจเป็นของพาร์ทนี้ · บอกแยก) */
    if (dfR.error || dfR.truncated) lines.push('⚠️ ของผิดปกติ: อ่านไม่ได้');
    else {
      const mine = dfR.rows.filter(x => x.session_id === s.id && orderIds.has(x.prod_order_id));
      const loose = dfR.rows.filter(x => x.session_id === s.id && !x.prod_order_id);
      const r = defectTop(mine, 3);
      lines.push(r.total ? `⚠️ ของผิดปกติ ${fmtInt(r.total)} ชิ้น — ${r.top.map(e => `${e.name} ${fmtInt(e.qty)}`).join(' · ') || 'ระบุอาการไม่ได้'}`
        + (r.pending ? ` · ของสงสัยรอ QA ${fmtInt(r.pending)} ชิ้น` : '') : `⚠️ ของผิดปกติ: ไม่มีของเสีย/ของสงสัยที่ลงใน${prodNo ? 'ใบนี้' : 'ใบพาร์ทนี้'}`);
      const lq = defectTop(loose, 3).total;
      if (lq) lines.push(`   ↳ ของเสียในกะที่ไม่ได้ผูกใบผลิต ${fmtInt(lq)} ชิ้น (อาจเป็นของ${prodNo ? 'ใบนี้' : 'พาร์ทนี้'})`);
    }
    /* ③ Machine — เครื่องหยุดนอกแผน + MO */
    if (dtR.error || dtR.truncated) lines.push('⚙️ Machine: อ่านใบเครื่องหยุดไม่ได้');
    else {
      const rows = dtRows.filter(x => x.session_id === s.id);
      const m = machineStops(rows, 4);
      lines.push(m.count ? `⚙️ Machine: หยุดนอกแผน ${m.count} ครั้ง ${fmtInt(m.total)} นาที — ${m.top.map(e => `${e.machine} ${fmtInt(e.min)} น.${e.why.length ? ` (${e.why.join(', ')})` : ''}`).join(' · ')}${m.machines > 4 ? ` · อีก ${m.machines - 4} เครื่อง` : ''}`
        : '⚙️ Machine: ไม่มีเครื่องหยุดนอกแผน');
      if (m.planned) lines.push(`   ↳ หยุดตามแผน ${m.planned} ครั้ง ${fmtInt(m.plannedMin)} นาที (setup/5ส/รอของ ฯลฯ)`);
      const ids = new Set(rows.map(x => x.id));
      const mos = (moR.rows || []).filter(x => ids.has(x.source_downtime_id));
      if (moR.error || moR.truncated) lines.push('   ↳ ใบแจ้งซ่อม: อ่านไม่ได้');
      else if (mos.length) lines.push(`   ↳ แจ้งซ่อม ${mos.length} ใบ: ${mos.map(x => `${x.mo_no} ${x.machine_no || ''} (${MO_STATUS_LABEL[x.status] || x.status})`.replace(/\s+\(/, ' (')).join(' · ')}`);
    }
    /* ④ Man — คนที่ลงจุดงานของไลน์นี้ในกะนี้ */
    if (wsErr || plR.error || plR.truncated) lines.push('👷 Man: อ่านข้อมูลเช็คชื่อ/จุดงานไม่ได้');
    else {
      const ppl = presentLogs.filter(l => !l.shift || !s.shift || l.shift === s.shift);
      if (!ppl.length) lines.push('👷 Man: ไม่พบคนที่เช็คชื่อแล้วลงจุดงานของไลน์นี้');
      else if (!canNames) lines.push(`👷 Man: ${ppl.length} คน (ดูรายชื่อต้องมีสิทธิ์หน้าเช็คชื่อ)`);
      else {
        lines.push(`👷 Man: ${ppl.length} คน — ${listNames(ppl.map(l => `${nameOf[l.employee_id] || 'ไม่ทราบชื่อ'} (${stations[String(l.assigned_line)] || 'จุดไม่ทราบ'})`), 10)}`);
        const hits = fourMManMentions(fmR.error ? [] : (fmR.data || []), ppl.map(l => nameOf[l.employee_id]));
        if (hits.length) lines.push(`   ↳ 🔀 4M Man วันนั้นที่พาดพิงคนในกะ: ${hits.slice(0, 3).map(h => `${String(h.description || '').slice(0, 70)} [${h.line_name || '-'} · ${h.statusLabel}]`).join(' · ')}`);
      }
    }
    /* ⑤ Material — ล็อตลูกที่ใบชุดนี้สั่ง */
    if (lotR.error || lotR.truncated) lines.push('📦 Material: อ่านล็อตลูกไม่ได้');
    else {
      const pn = new Set(os.map(o => o.prod_no));
      const c = childLotSummary(lotR.rows.filter(x => pn.has(x.source_prod_no)));
      lines.push(c.mats.length ? `📦 Material: ล็อตลูกที่ใบเหล่านี้สั่ง — ${c.mats.slice(0, 4).map(m => `${m.mat} ${m.lots} ล็อต (${fmtInt(m.qty)})`).join(' · ')}`
        : '📦 Material: ไม่มีล็อตลูกที่ผูกกับใบเหล่านี้');
    }
    return lines.join('\n');
  });

  /* ⑥ 4M change ของวันนั้น (ใบ 4M ไม่แยกกะ ⇒ แสดงทั้งวันครั้งเดียว) — Method มาจากที่นี่ที่เดียว */
  let fm;
  if (fmR.error) fm = '🔁 4M change วันนี้: อ่านไม่ได้';
  else {
    const fam = new Set(famNames);
    const g = fourMByCategory((fmR.data || []).filter(x => fam.has(x.line_name)));
    const rows = FOUR_M_CATS.map(c => (g[c.key].length
      ? `${c.label}: ${g[c.key].length} ใบ — ${g[c.key].slice(0, 3).map(x => `${String(x.description || '').slice(0, 60)} [${x.statusLabel}]`).join(' · ')}`
      : `${c.label}: ไม่มีใบเปลี่ยน`));
    if (g.other.length) rows.push(`อื่นๆ: ${g.other.length} ใบ`);
    fm = `🔁 4M change ทั้งวัน (${lineNames.join(', ')}):\n${rows.join('\n')}`;
  }
  const cl = claimKey ? claimSection(clR, { canClaims, vis, claimKey, d, prodNos: orders.map(o => o.prod_no) }) : null;
  notes.push('Method = ใบ 4M change เท่านั้น — ระบบยังไม่มีบันทึกการเปลี่ยนวิธีทำงานแบบอื่น',
    '"ใครผลิต" = คนที่เช็คชื่อแล้วลงจุดงานของไลน์นี้ · ไม่ได้ลงจุดงาน = ไม่ขึ้น',
    prodNo ? 'Machine/Man/4M = ทั้งกะของไลน์ที่ผลิตใบนี้ (ระบบไม่ได้ผูกรายใบ) · ยอดผลิต/ของเสีย/ล็อตลูก = ของใบนี้'
      : 'ดูรายใบ/timeline/สกิล/PPE ละเอียดที่หน้าสอบกลับ (ลิงก์ด้านล่าง = ใบแรกของวัน)');
  const first = prodNo ? { prod_no: prodNo } : [...orders].sort((a, b) => String(a.prod_no).localeCompare(String(b.prod_no)))[0];
  return {
    source: `${source} · ${sessions.length} กะ`,
    text: `${blocks.join('\n\n')}\n\n${fm}${cl ? `\n\n${cl.text}` : ''}`,
    notes: [...notes, ...(cl?.notes || [])].filter(Boolean),
    link: first?.prod_no ? `/order-trace?prod=${encodeURIComponent(first.prod_no)}` : '/order-trace',
  };
}

/**
 * ตอบคำถาม — คืน `{ text, source?, notes?, hints?, choices?, link? }`
 * @param {string} text  ข้อความที่พิมพ์
 * @param {object} ctx   `UserContext` ของผู้ถาม (role/lineId/sections/scopeIdx)
 * @param {string} today วันทำงาน (`getWorkDate()`) — ส่งเข้ามาเพื่อให้เทสตรึงได้
 * @param {object} [forced] ตัวเลือกที่คนกดเลือกจากรอบก่อน (ไลน์/พาร์ท) — ข้ามขั้นค้นชื่อ
 */
export async function answerQuestion(text, ctx, today, forced = null, { shiftNow = null, prev = null } = {}) {
  if (isHelpQuestion(text)) return { text: 'ถามได้แบบนี้ (แตะเพื่อลอง):', hints: ASK_HINTS };
  const q = parseQuestion(text, today, { shiftNow });
  if (!q.intent) {
    /* "ของเมื่อวาน" — ต่อคำถามก่อนหน้าด้วยช่วงใหม่ (10/12) · ไม่ใช่คำถามต่อ = ไม่เข้าใจเหมือนเดิม */
    const f = followUpText(prev, text, today, { shiftNow });
    if (f) {
      const a = await answerQuestion(f, ctx, today, null, { shiftNow });
      return a.unanswered ? a : { ...a, notes: [`↪️ ต่อจากคำถามก่อนหน้า = "${f}"`, ...(a.notes || [])] };
    }
    const ph = periodOnlyHints(text, today, { shiftNow });
    if (ph) return { text: 'ต้องการดูเรื่องไหนของช่วงนี้? (แตะเพื่อเลือก)', hints: ph };
    /* ชื่อไลน์ + ช่วง แต่ไม่บอกเรื่อง ("ไลน์ 060 เมื่อวันที่ 7/12/26") = ถามกลับ — ต้องเป็นชื่อไลน์จริงตัวเดียว */
    if (q.subject && (q.period || q.shift || dayFromText(text, today))) {
      let lines = [];
      try { lines = await loadProductionLines(); } catch { lines = []; }
      const m = matchSubject(q.subject, { lines, kinds: ['line'] });
      const phs = m.pick ? periodOnlyHints(text, today, { shiftNow, allowSubject: true }) : null;
      if (phs) return { text: `ต้องการดูเรื่องไหนของไลน์ ${m.pick.name} ช่วงนี้? (แตะเพื่อเลือก)`, hints: phs };
    }
    return NOT_UNDERSTOOD();
  }
  if (q.error) return { text: q.error };
  /* 🔎 เลขใบผลิต — ไม่ต้องค้นชื่อไลน์/พาร์ท · ช่วง/กะ (ถ้าบอก) ใช้กรองวัน · ไม่บอก = ทุกวันแล้วให้เลือก */
  if (q.intent === 'trace_order') {
    if (!q.prodNo) return NOT_UNDERSTOOD();
    let all;
    try { all = await loadProductionLines(); } catch (e) { return fail('ทะเบียนไลน์', e); }
    if (!all?.length) return fail('ทะเบียนไลน์', 'ทะเบียนว่าง');
    return toolTraceOrder({ prodNo: q.prodNo, period: q.period, shift: q.shift, all, vis: visibleSet(ctx, all), role: ctx.role });
  }
  const meta = INTENTS.find(i => i.key === q.intent);
  /* คำถาม "สถานะตอนนี้" (เครื่องหยุด/MO/4M) ไม่มีช่วงเวลา — พิมพ์ช่วงมาก็ไม่ใช้ แต่ต้องบอก */
  const timeless = !meta.defaultPeriod && q.intent !== 'trace';
  /* 🔎 สอบกลับต้องมีวันผลิต — ไม่บอก = ถามกลับ (ห้ามเดาเป็นวันนี้) */
  if (q.intent === 'trace' && !q.period) return { text: 'สอบกลับต้องระบุวันผลิตด้วย เช่น "สอบกลับ 060 วันที่ 7/12/26" (วัน/เดือน/ปี)' };
  const basePeriod = timeless ? null : (q.period || defaultPeriod(q.periodDefault, today));
  /* กะติดไปกับช่วง: ป้ายบอก "· กะเช้า" ทุกคำตอบ + closedAndOpen กรอง shift ให้ */
  const period = basePeriod && q.shift
    ? { ...basePeriod, label: `${basePeriod.label} · ${q.shift.label}`, shift: q.shift.key } : basePeriod;
  const periodNote = timeless ? ((q.period || q.shift) ? 'คำถามนี้ดูสถานะ ณ ตอนนี้ — ไม่ได้ใช้ช่วงเวลา/กะที่ระบุ' : null)
    : (q.period ? null : `ไม่ได้ระบุช่วงเวลา — ใช้ "${basePeriod.label}"`);

  let all, products = [];
  try { all = await loadProductionLines(); } catch (e) { return fail('ทะเบียนไลน์', e); }
  if (!all?.length) return fail('ทะเบียนไลน์', 'ทะเบียนว่าง');
  const vis = visibleSet(ctx, all);

  /* 🗓️ ขาดงานบ่อย ไม่บอกช่วง = ถามกลับ (user เคาะ 11/12 "ถามกลับว่าเอาช่วงเวลาไหน") — "บ่อย" ไม่มีความหมายถ้าไม่รู้ช่วง */
  if (q.intent === 'absent_top' && !q.period) {
    const base = String(text || '').trim();
    return { text: 'ต้องการดูช่วงไหน?', hints: [`${base} สัปดาห์นี้`, `${base} เดือนนี้`, `${base} เดือนที่แล้ว`] };
  }

  let pick = forced;
  /* รอบ 4 (11/12): คำถามเรื่องคน — คำที่เหลืออาจเป็น "ส่วนงาน" (PD2) หรือ "ชื่อคน" ไม่ใช่ชื่อไลน์
     ลำดับ: ส่วนงาน (ตรงเป๊ะ) → ไลน์ → (เฉพาะ attendance) ชื่อพนักงาน */
  const PEOPLE = q.intent === 'attendance' || q.intent === 'absent_top';
  const section = !pick && q.subject && PEOPLE ? sectionOfSubject(all, q.subject) : null;
  if (section && vis.names && !sectionScopeNames(section, vis).length) {
    return { text: `ส่วนงาน ${section.section} อยู่นอกขอบเขตที่บัญชีนี้เห็น — ถามได้เฉพาะไลน์ในขอบเขต (ตั้งที่ /add-user)` };
  }
  let personSubject = null;
  /* ค้นปัญหา: คำที่เหลือคือ "คำค้น" ไม่ใช่ชื่อไลน์ — ข้ามขั้นค้นชื่อ */
  if (!pick && !section && q.subject && q.intent !== 'dt_search') {
    const kinds = q.intent === 'production' ? ['line', 'part'] : q.intent === 'trace' ? ['part'] : ['line'];
    if (kinds.includes('part')) {
      try { products = await loadProductsMaster(); } catch (e) { return fail('ทะเบียนสินค้า', e); }
    }
    const m = matchSubject(q.subject, { lines: all, products, kinds });
    if (m.choices.length) return { text: `"${q.subject}" ตรงหลายรายการ — เลือกตัวที่หมายถึง:`, choices: m.choices, more: m.more, retext: text };
    if (!m.pick && q.intent === 'attendance') personSubject = q.subject;
    else if (!m.pick && q.intent === 'trace') return NOT_UNDERSTOOD(`ไม่พบพาร์ท/MAT "${q.subject}" — สอบกลับต้องใช้เลขพาร์ทหรือ MAT`, 'not_found');
    else if (!m.pick) return NOT_UNDERSTOOD(`ไม่พบ${kinds.includes('part') ? 'ไลน์หรือพาร์ท' : PEOPLE ? 'ไลน์หรือส่วนงาน' : 'ไลน์'}ชื่อ "${q.subject}"`, 'not_found');
    else pick = m.pick;
  }
  /* "มาทำงานกี่คน" วันนี้ ไม่บอกกะ = กะนี้ (user 11/12 "มาทำงาน 10 จาก 15 คนของกะนี้") — ถามรายคนไม่ตัดกะ */
  let attendPeriod = period, attendNote = null;
  if (q.intent === 'attendance' && !personSubject && !q.shift && (shiftNow === 'day' || shiftNow === 'night')
      && period.from === today && period.to === today) {
    attendPeriod = { ...period, label: `${period.label} · กะนี้ (${SHIFT_LABEL[shiftNow]})`, shift: shiftNow };
    attendNote = `ไม่ได้ระบุกะ — นับเฉพาะกะนี้ (${SHIFT_LABEL[shiftNow]}) · ดูอีกกะพิมพ์ "กะเช้า"/"กะดึก"`;
  }
  /* ยอดผลิตต้องมีชื่อพาร์ทกำกับ MAT — กดเลือกจากปุ่ม (forced) จะข้ามขั้นค้นชื่อที่โหลดทะเบียนไว้
     โหลดไม่ได้ = ยังตอบยอดได้ แค่ไม่มีชื่อกำกับ (ยอดมาจากใบผลิต ไม่ได้พึ่งทะเบียนสินค้า) */
  if ((q.intent === 'production' || q.intent === 'overview') && !products.length) {
    try { products = await loadProductsMaster(); } catch { products = []; }
  }

  if (meta.needSubject && !pick) {
    if (q.intent === 'trace') return { text: 'ระบุเลขพาร์ทหรือ MAT ด้วย เช่น "สอบกลับ 060 วันที่ 7/12/26"' };
    return { text: `ระบุ${q.intent === 'production' ? 'ไลน์หรือพาร์ท' : 'ไลน์'}ด้วย เช่น "${q.intent === 'oee' ? 'oee HDF1 วันนี้' : 'ยอดผลิต HDF1 เดือนนี้'}"` };
  }
  if (pick?.kind === 'line' && vis.names && !vis.names.has(pick.name)
      && !selfAndDescendants(all, pick.name).some(n => vis.names.has(n))) {
    return { text: `ไลน์ ${pick.name} อยู่นอกขอบเขตที่บัญชีนี้เห็น — ถามได้เฉพาะไลน์ในขอบเขต (ตั้งที่ /add-user)` };
  }

  const lineName = pick?.kind === 'line' ? pick.name : null;
  const nowMs = Date.now();
  let ans;
  try {
    switch (q.intent) {
      case 'oee':           ans = await toolOee({ lineName, period, all, vis, chart: q.chart }); break;
      case 'oee_lowest':    ans = await toolOeeLowest({ lineName, period, all, vis }); break;
      case 'downtime_top':  ans = await toolDowntime({ lineName, period, all, vis, chart: q.chart }); break;
      case 'down_now':      ans = await toolDownNow({ lineName, all, vis, nowMs }); break;
      case 'mo_open':       ans = await toolMoOpen({ lineName, all, vis, nowMs }); break;
      case 'fourm_pending': ans = await toolFourM({ lineName, all, vis, today }); break;
      case 'defect_top':    ans = await toolDefect({ lineName, period, all, vis, chart: q.chart }); break;
      case 'scrap_report':  ans = await toolScrapReport({ lineName, period, all, vis, role: ctx.role }); break;
      case 'attendance':    ans = personSubject
        ? await toolPerson({ subject: personSubject, period, all, vis, role: ctx.role })
        : await toolAttendance({ lineName, section, period: attendPeriod, all, vis }); break;
      case 'absent_top':    ans = await toolAbsentTop({ lineName, section, period, all, vis, role: ctx.role }); break;
      case 'electricity':   ans = await toolElectricity({ lineName, period, all, vis, role: ctx.role }); break;
      case 'stock_min':     ans = await toolStockMin({ kind: q.stockKind, lineName, all, vis, role: ctx.role, raw: String(text).toLowerCase() }); break;
      case 'dt_search':     ans = await toolDtSearch({ keyword: q.keyword, period, all, vis, chart: q.chart }); break;
      case 'trace':         ans = await toolTrace({ pick, period, all, vis, role: ctx.role }); break;
      case 'overview':      ans = await toolOverview({ pick, lineName, period, all, vis, products, nowMs, today }); break;
      default:              ans = await toolProduction({ pick, period, all, vis, products, chart: q.chart });
    }
  } catch (e) { return fail('ข้อมูล', e); }
  if (!ans) return NOT_UNDERSTOOD(`ไม่พบไลน์ ส่วนงาน หรือพนักงานชื่อ "${q.subject}"`, 'not_found');
  const notes = [...(ans.notes || []), periodNote, attendNote,
    q.viaScrap ? 'ℹ️ "สแครป" = ของเสียจากรายงานผลิต · ตัวเลขตามใบ scrap report พิมพ์ "ใบสแครป"' : null,
    q.shift && q.intent === 'scrap_report' ? 'ใบรายงานของเสียเป็นรายวัน ไม่แยกกะ — แสดงทั้งวัน' : null,
    vis.unsure ? '⚠️ ระบบตัดขอบเขตไลน์ของบัญชีนี้ได้ไม่ชัด — ตัวเลขอาจรวมไลน์นอกขอบเขต' : null].filter(Boolean);
  /* `asked` = คำถามที่ตอบได้ ให้จอจำไว้ต่อคำถาม "ของเมื่อวาน" */
  return { ...ans, notes, asked: text };
}

/**
 * 📝 เก็บคำถามที่แชทตอบไม่ได้ (ทาง ข · 19/11) → `askbot_unanswered` (Main)
 * ไว้ดูว่าหน้างานพิมพ์คำไหนจริง แล้วเพิ่มคำพ้อง/เครื่องมือจากของจริง · 📄 docs/modules/askbot.md
 * 🔴 การบันทึกเป็นของเสริม — ล้มต้องไม่กวนคนถาม (ไม่ toast) แต่ **ห้ามกลืนเงียบ** ⇒ console.warn
 *    ไม่ต่อ `.select()` เพราะคนถามส่วนใหญ่ไม่มีสิทธิ์อ่านตาราง (select policy = askbot:review)
 */
export async function logUnanswered(question, reason, role) {
  const q = String(question || '').trim().slice(0, 300);
  if (!q || !['not_understood', 'not_found'].includes(reason)) return;
  const { error } = await supabase.from('askbot_unanswered').insert({ question: q, reason, role: role || null });
  if (error) console.warn('[askbot] บันทึกคำถามที่ตอบไม่ได้ไม่สำเร็จ:', error.message);
}
