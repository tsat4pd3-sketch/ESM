/* ══ 📊 แดชบอร์ดใบงาน e-Workflow — ดู /workflows?tab=dash · ออกแบบ /workflow-designer?tab=dash (ชิ้น ③ · 2026-12-04 · แยก 08/12) ═══════════════════════
   user: "ออกแบบหรือสร้าง dashboard เองได้ แบบ drag&drop low code nocode" → เคาะ: การ์ดใบงาน e-Workflow ก่อน ·
         สร้างแล้วแชร์ให้ role/ส่วนงาน · จัดหน้าบนคอม ดูบนมือถือได้ · แท็บใหม่ใน /workflows
   · ผัง = ตาราง `wf_dashboards` (Main) เก็บ "ผังการ์ด" เท่านั้น · ใครเห็น/แก้ = RLS (migration 20261204b)
   · 🔴 ตัวเลขทุกการ์ดออกจาก `utils/wfDash.js` ที่เดียว — ไฟล์นี้ห้ามนับ/หารเอง
   · 🔴 นับเฉพาะใบที่ผู้ดูมีสิทธิ์เห็น (RLS wf_can_see) ⇒ จอต้องเขียนบอก · โหลดไม่ได้ = เขียนบนจอ ห้ามโชว์ "ไม่มี"
   · 🧲 ตัวจัดหน้า = แบบ §6.50 (กล่องการ์ด → ผืนงานจริง → ตั้งค่าตัวที่เลือก) · 🖥️ มือถือจัดหน้าไม่ได้ (§6.50 ข้อ 8)
   · 🏭 07/12 การ์ดข้อมูลผลิต (OEE รายไลน์ · Downtime พาเรโต) อ่าน DR `production_sessions`/`downtime_logs` · สูตร `utils/wfDashProd.js`
     (ไม่ใช่ใบงาน ⇒ ไม่กรองตามสิทธิ์ใบ — ข้อมูลผลิตเห็นทั้งโรงงานเหมือนหน้า OEE · ขอบเขตไลน์ตั้งรายการ์ด)
   · 🌡️ 07/12 การ์ด Machine Parameter อ่าน DR `sensor_readings` (รายนาที 7 วัน) / `sensor_daily` · สูตร `utils/wfDashSensor.js`
     โหลดเต็มครั้งแรก แล้วดึง "เฉพาะแถวใหม่" ทุก RATE.METER (กัน egress — ห้ามโหลดทั้งหน้าต่างซ้ำทุกนาที)
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import SortTable from './SortTable';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase, supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import TimeRangeBar from './TimeRangeBar';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Segmented from './Segmented';
import { btn, ghost, card, inp } from './NpiUi';
import { toast } from './Toast';
import useTimeRange from '../utils/useTimeRange';
import { useMergeParams } from '../utils/useTabParam';
import useIsMobile from '../utils/useIsMobile';
import { useOrgSections } from '../utils/useOrgSections';
import { canAccessPage, hasPermission } from '../utils/permissions';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import { addDaysStr, getWorkDate } from '../utils/workDate';
import { ROLE_OPTIONS, roleLabel } from '../utils/roleMeta';
import { moveItem } from '../utils/wfSchema';
import { WF_STATUS } from '../utils/wfFlow';
import { statusColor } from '../utils/statusTone';
import { axisTick, tooltipProps, CHART_MARGIN, fmtAxis } from '../utils/chartAxis';
import { chartAnim } from '../utils/motion';
import { scaleOf } from '../utils/timeRange';
import { lineScope, scopedLineNames, filterRowsByLineScope } from '../utils/sectionScope';
import { qaViewScope } from '../utils/qaViewScope';
import {
  LIBRARY_CARDS, isLegacyCard, cardMeta, OPEN_STATUSES, newCard, dashFieldsOf, cardError, defKeysNeeded, needsData, needsTasks,
  rowsForCard, statusCounts, openByStep, openByPerson, oldestOpen, leadTime, fmtHours, trendBuckets, byField,
  needsProd, needsDowntime, isProdCard, isSensorCard, pickDash, isDecoCard, TEXT_SIZES, IMAGE_FITS,
} from '../utils/wfDash';
import { SPAN_OPTIONS, HEIGHT_OPTIONS, GRID_COLS, cardSpan, cardH, chartHOf, withSpan, withH, resizeTo, normSettings, activePage, pageOfCard, cardsOfPage,
  addPage, renamePage, removePage, onPage, reorderWithin, insertInPage, filterParamsOf, hasFilterParams, paramsPatch, sameParams, addBookmark, removeBookmark,
  setDefaults, paramsText, DASH_THEMES, themeVars, mobileOrdered, mobileCards, mobileMove, mobileToggleHidden, shareUsersOf, copyOf } from '../utils/wfDashLayout';
import Icon from './Icon';
import ReorderButtons from './ReorderButtons';
import PersonSelect from './PersonSelect';
import { compressLogoImage } from '../utils/layoutImage';
import { acceptImageFile } from '../utils/acceptImageFile';
import { tr, dateLocale } from '../utils/i18n';
import ParetoChart from './ParetoChart';
import LineScopeSelect from './LineScopeSelect';
import { useProductionLinesState } from '../utils/useProductionLines';
import { SESSION_STATUSES_REAL } from '../utils/sessionStatus';
import { fireDashAlert } from '../utils/wfDashAlert';
import { DASH_TEMPLATES, draftFromTemplate, matchDash } from '../utils/wfDashTemplates';
import WfDashThumb from './WfDashThumb';
import SearchInput from './SearchInput';
import { oeeByLine, dtPareto, fmtMin, DT_CATS, inCardLines } from '../utils/wfDashProd';
import { QBIN_EMBED } from '../utils/oee';
import { CUSTOM_SOURCES, CUSTOM_DIMS, CUSTOM_MEASURES, CUSTOM_CHARTS, CUSTOM_TOPN, CUSTOM_SHIFTS, CALC_OPS, sourceOf, chartsFor, normalizeCustom,
  customAggregate, fmtCustom, CUSTOM_SORTS, CUSTOM_BETTER, SERIES_MAX, dim2Options, measure2Options, targetLevel, needsCustomDefects, needsCustomKpi, customExtraSrcs, canSeeSource, STOCK_TYPES, customSensorKinds, calcMeasuresOf, calcText,
  CALC_MAX_TERMS, CUSTOM_TCALCS, CUSTOM_MA_N, tcalcAllowed, tcalcText, calcTerms, dashAlertDue,
  drillTable, dtRollupPlan, isProdSrc, isNowSrc, isSensorSrc, extraColOptions, SENSOR_LIVE_WINS, liveWinOf, BAR_ORIENTS, canHorizontal, STACK_MODES, stackModeOf, WELL, fieldWells, M2_MODES, canCombo, AREA_STACK_MODES,
  sparkAllowed, sparkDelta, LEGEND_POS, legendPosOf, SERIES_SLOTS, seriesSlotOf, isCombo } from '../utils/wfDashCustom';
import Modal from './Modal';
import { ALL } from '../utils/filterLabels';
import { SENSOR_WINDOWS, DEFAULT_SENSOR_WIN, SENSOR_CHARTS, sensorPlan, sensorSeries, pointsOfKind, fmtSensor, isMinuteWin, sensorLimits, sensorLevel, hasLimits, gaugeMax } from '../utils/wfDashSensor';
import { mergeKinds, kindOf, SENSOR_KEEP_DAYS, SOURCE_STALE_MIN } from '../utils/integrationKinds';
import { usePolling } from '../utils/usePolling';
import { RATE } from '../utils/refreshRates';
import CustomViz, { SensorGauge, KpiSpark, SERIES_COLORS } from './WfDashCustomViz';
import { PAGE_SHIFTS, isPageShift, applyPageFilter, cardFollowsPage, crossApplies, keepOfSel, applySelToProd, drillNext, drillView, selOf,
  selStillThere, extraOfPath } from '../utils/wfDashFilter';
import usePageScope from '../utils/usePageScope';
import useOrgScope from '../utils/useOrgScope';
import { exportCardExcel, exportPng, printDashboard } from '../lib/wfDashExport';

const DT = 'application/x-wf-dash-card';   // ชนิดข้อมูลที่ลาก — กันของจากที่อื่นตกลงผืนงาน
const DASH_COLS_A = 'id, name, description, cards, share_roles, share_sections, created_by, created_by_name, updated_at';
/* 🧱 17/12 เฟส B — คอลัมน์ใหม่ settings/share_users (migration 20261217_wf_dashboards_phase_b_main) · ฐานยังไม่ลง = อ่านชุดเดิม
   แล้วปิดของที่ต้องเก็บใน settings (หลายหน้า/ตัวกรองที่บันทึก/ธีม/มือถือ/แชร์รายคน) พร้อมเขียนบอก — การ์ด/ผัง/ข้อความ/รูปยังบันทึกได้ (อยู่ใน cards) */
const DASH_COLS = `${DASH_COLS_A}, settings, share_users`;
const missingColB = (e) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /(settings|share_users)/.test(String(e.message || '')));
const INST_COLS = 'id, def_id, version_id, doc_no, title, status, current_step, created_at, updated_at, closed_at';
const EMPTY_DRAFT = { id: null, name: '', description: '', cards: [], share_roles: [], share_sections: [], share_users: [], settings: {} };
const draftOf = (d) => ({ id: d.id, name: d.name, description: d.description || '', cards: Array.isArray(d.cards) ? d.cards : [], share_roles: d.share_roles || [],
  share_sections: d.share_sections || [], share_users: shareUsersOf(d), settings: d.settings && typeof d.settings === 'object' ? d.settings : {} });
/** รูปที่ยอมให้วาด — data URL รูปที่ย่อแล้วเท่านั้น (ไม่ดึงรูปจากเว็บอื่น) */
const okImg = (src) => typeof src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(src);
const NO_PAGES = [];
const IMG_MAX_CHARS = 400_000;   // ~300KB หลังย่อ — ผังทั้งแดชบอร์ดโหลดพร้อมรายการ (กัน egress)
const bkkStart = (d) => `${d}T00:00:00+07:00`;
/** การ์ดค่าเซนเซอร์ (แบบเก่า Machine Parameter หรือการ์ด BI แหล่งเซนเซอร์) — แท็บ "สภาพเครื่อง" ใน /pm โชว์เฉพาะการ์ดพวกนี้ */
const isSensorView = (c) => isSensorCard(c) || (c?.type === 'custom' && isSensorSrc(c?.src));
/* 🔁 15/12 เฟส A — รีเฟรชอัตโนมัติ (จอ TV) · `?auto=<นาที>` แชร์ลิงก์จอได้ · ค่าเวลาจากทะเบียนกลาง RATE (ห้ามตั้งถี่กว่านี้ — egress)
   usePolling หยุดเองตอนแท็บถูกซ่อน */
const AUTO_REFRESH = [RATE.BOARD, RATE.ANALYTIC, RATE.BACKUP, RATE.SLOW].map(ms => ({ min: String(Math.round(ms / 60000)), ms }));

/* ── ข้อมูลของการ์ด (ใบงาน + ใบ + งานค้าง) ─────────────────────────────────────────────────── */
function useDashData(cards, from, to, reload) {
  const [st, setSt] = useState({ loading: true, err: '', defs: [], versions: {}, rows: [], tasks: [], names: {}, at: 0, truncated: false });
  const keys = defKeysNeeded(cards);
  const keySig = keys ? keys.join(',') : '*';
  const withData = needsData(cards);
  const withTasks = needsTasks(cards);
  useEffect(() => {
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    (async () => {
      /* wf_defs โหลดเสมอ (ตัวเลือกใบงานในแผงตั้งค่า) · ไม่มีการ์ดใบงาน (keySig '') = ไม่ดึงใบ */
      const d = await supabase.from('wf_defs').select('id, key, name, current_version_id');
      if (!alive) return;
      if (d.error) { setSt(s => ({ ...s, loading: false, err: d.error.message })); return; }
      const defs = d.data || [];
      if (keySig === '') { setSt({ loading: false, err: '', defs, versions: {}, rows: [], tasks: [], names: {}, at: Date.now(), truncated: false }); return; }
      const want = keySig === '*' ? null : defs.filter(x => keySig.split(',').includes(x.key)).map(x => x.id);
      const cols = withData ? `${INST_COLS}, data` : INST_COLS;
      const scope = (q) => (want ? q.in('def_id', want.length ? want : ['00000000-0000-0000-0000-000000000000']) : q);
      const toEx = bkkStart(addDaysStr(to, 1));
      /* ใบที่เปิดในช่วง ∪ ใบค้างตอนนี้ ∪ ใบที่อนุมัติครบในช่วง (เวลาอนุมัติ) — รวมด้วย id */
      const [a, b, c] = await Promise.all([
        fetchAllPages(() => scope(supabase.from('wf_instances').select(cols)).gte('created_at', bkkStart(from)).lt('created_at', toEx)),
        fetchAllPages(() => scope(supabase.from('wf_instances').select(cols)).in('status', OPEN_STATUSES)),
        fetchAllPages(() => scope(supabase.from('wf_instances').select(cols)).eq('status', 'approved').gte('closed_at', bkkStart(from)).lt('closed_at', toEx)),
      ]);
      if (!alive) return;
      const err = a.error || b.error || c.error;
      if (err) { setSt(s => ({ ...s, loading: false, err })); return; }
      const byId = new Map();
      [...a.rows, ...b.rows, ...c.rows].forEach(r => byId.set(r.id, r));
      const rows = [...byId.values()];
      /* เวอร์ชัน: ของใบ (ชื่อขั้นตามเวอร์ชันที่ใบเดินอยู่) + เวอร์ชันปัจจุบันของใบงาน (ช่องในฟอร์ม) */
      const vIds = [...new Set([...rows.map(r => r.version_id), ...defs.map(x => x.current_version_id)].filter(Boolean))];
      const v = await fetchByIds(vIds, (ids) => supabase.from('wf_versions').select('id, def_id, form_schema, flow_schema').in('id', ids));
      if (!alive) return;
      if (v.error) { setSt(s => ({ ...s, loading: false, err: v.error })); return; }
      let tasks = [], names = {};
      if (withTasks) {
        const openIds = rows.filter(r => OPEN_STATUSES.includes(r.status)).map(r => r.id);
        const t = await fetchByIds(openIds, (ids) => supabase.from('wf_tasks').select('id, instance_id, assignee_id, status').in('instance_id', ids).eq('status', 'open'));
        if (!alive) return;
        if (t.error) { setSt(s => ({ ...s, loading: false, err: t.error })); return; }
        tasks = t.rows;
        const p = await fetchByIds(tasks.map(x => x.assignee_id), (ids) => supabase.from('profiles').select('id, full_name').in('id', ids));
        if (!alive) return;
        names = Object.fromEntries(p.rows.map(x => [x.id, x.full_name]));   // ชื่อหาไม่เจอ = "ไม่ทราบชื่อ" (สูตรเขียนบนจอเอง)
      }
      setSt({ loading: false, err: '', defs, versions: Object.fromEntries(v.rows.map(x => [x.id, x])), rows, tasks, names, at: Date.now(), truncated: a.truncated || b.truncated || c.truncated || v.truncated });
    })();
    return () => { alive = false; };
  }, [keySig, withData, withTasks, from, to, reload]);
  return st;
}

/* ── ข้อมูลผลิต (DR) ของการ์ด OEE/Downtime — โหลดเฉพาะเมื่อมีการ์ดชนิดนั้น ─────────────────────────── */
const SESS_COLS = 'id, work_date, line_name, shift, status, shift_min, oee, oee_a, oee_p, oee_q, actual_qty, qty_ng, qty_suspect, qty_repair';
/* 🧩 การ์ดสร้างเอง แหล่ง "ของเสีย" — ชิ้น = defectQtyAll · 🧪 22/12 เฟส C: PPM ของแหล่งกะผลิตคิดจากแถวชุดนี้ด้วย `ppmFromDefects()`
   ⇒ ต้องมีธงงานทดลอง (is_trial · excl_from_q ตรึง/ทะเบียน) + ใบถัง (ผล QA ของสงสัย) ไม่งั้นแยกงานทดลอง/ของสงสัยไม่ได้ */
const DFT_COLS = `id, session_id, qty_ng, qty_suspect, qty_repair, description, is_trial, excl_from_q, dr_defect_types(name_th, excl_from_q), prod_orders(mat_no), ${QBIN_EMBED}`;
const DT_COLS = `id, session_id, started_at, ended_at, duration_min, machine_no, description, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min, six_big_loss)`;
function useProdData(cards, from, to, reload) {
  const [st, setSt] = useState({ loading: false, err: '', sessions: [], downtimes: [], defects: [], at: 0, truncated: false });
  const want = needsProd(cards);
  const withDt = needsDowntime(cards);
  const withDef = needsCustomDefects(cards);
  /* 📦 ข้อ 17 — ช่วงยาว: ใบ downtime รวมฝั่งฐาน (แผนเป็นสตริงให้ effect เทียบได้ · '' = โหลดใบดิบ) */
  const rollPlan = withDt ? dtRollupPlan(cards, from, to) : null;
  const rollSig = rollPlan ? `${rollPlan.machine ? 'm' : ''}${rollPlan.cat ? 'c' : ''}|` : '';
  useEffect(() => {
    if (!want) { setSt({ loading: false, err: '', sessions: [], downtimes: [], defects: [], at: 0, truncated: false }); return undefined; }
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    (async () => {
      /* กะจริงในช่วง (ไม่เอาใบโมฆะ · ชุดสถานะจาก sessionStatus.js) — กะที่ยังไม่ปิดดึงมาเพื่อ "นับแยกให้เห็น" + downtime ที่เกิดในกะนั้น */
      const a = await fetchAllPages(() => supabaseDR.from('production_sessions').select(SESS_COLS)
        .gte('work_date', from).lte('work_date', to).in('status', SESSION_STATUSES_REAL));
      if (!alive) return;
      if (a.error) { setSt(s => ({ ...s, loading: false, err: a.error })); return; }
      let downtimes = [], dtTrunc = false, dtRolled = false;
      if (withDt && rollSig) {
        /* ฐานยังไม่มีฟังก์ชัน (ยังไม่รัน migration) / error = ถอยไปโหลดใบดิบแบบเดิม ไม่ขึ้น error */
        const { data, error } = await supabaseDR.rpc('wf_dash_dt_rollup', {
          p_from: from, p_to: to, p_statuses: SESSION_STATUSES_REAL, p_machine: rollSig.includes('m'), p_cat: rollSig.includes('c'),
        });
        if (!alive) return;
        if (!error && Array.isArray(data)) {
          const ids = new Set(a.rows.map(x => x.id));
          downtimes = data.filter(d => ids.has(d.session_id)); dtRolled = true;
        }
      }
      if (withDt && !dtRolled) {
        const b = await fetchByIds(a.rows.map(x => x.id), (ids) => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', ids));
        if (!alive) return;
        if (b.error) { setSt(s => ({ ...s, loading: false, err: b.error })); return; }
        downtimes = b.rows; dtTrunc = !!b.truncated;
      }
      let defects = [], defTrunc = false;
      if (withDef) {
        const f = await fetchByIds(a.rows.map(x => x.id), (ids) => supabaseDR.from('defect_logs').select(DFT_COLS).in('session_id', ids));
        if (!alive) return;
        if (f.error) { setSt(s => ({ ...s, loading: false, err: f.error })); return; }
        defects = f.rows; defTrunc = !!f.truncated;
      }
      setSt({ loading: false, err: '', sessions: a.rows, downtimes, defects, dtRolled, at: Date.now(), truncated: !!a.truncated || dtTrunc || defTrunc });
    })();
    return () => { alive = false; };
  }, [want, withDt, withDef, rollSig, from, to, reload]);
  return st;
}

/* ── ค่าเซนเซอร์ (DR) ของการ์ด Machine Parameter — โหลดเฉพาะเมื่อมีการ์ดชนิดนั้น ─────────────────────────── */
const SR_COLS = 'kind_key, point, bucket_at, value';
const SD_COLS = 'source_id, kind_key, point, day, n, v_sum, v_min, v_max';
const srKey = (r) => `${r.kind_key}|${r.point}|${r.bucket_at}`;
function useSensorData(cards, from, to, reload) {
  const EMPTY = { loading: false, err: '', kinds: null, catalog: [], minuteRows: [], dailyRows: [], at: 0, truncated: false };
  const [st, setSt] = useState(EMPTY);
  const [tick, setTick] = useState(0);
  /* 🧩 การ์ดสร้างเองแหล่ง "เซนเซอร์" = ค่ารายวัน (sensor_daily) ของชนิดที่เลือก — รวมเข้าแผนโหลดเดียวกัน */
  const cusKinds = customSensorKinds(cards);
  const want = cards.some(isSensorCard) || cards.some(c => c?.type === 'custom' && isSensorSrc(c.src));
  const plan = sensorPlan(cards);
  const kindSig = [...new Set([...plan.kinds, ...cusKinds])].sort().join(',');
  const minuteMin = plan.minuteMin;
  const daily = plan.daily || cusKinds.length > 0;
  /* ทะเบียนชนิด + จุดที่มีข้อมูล 8 วันล่าสุด (ตัวเลือกในแผงตั้งค่า) */
  useEffect(() => {
    if (!want) { setSt(EMPTY); return undefined; }
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    (async () => {
      const since = addDaysStr(getWorkDate(), -(SENSOR_KEEP_DAYS + 1));
      const [k, c] = await Promise.all([
        supabaseDR.from('integration_kinds').select('key, label, icon, unit, help, is_builtin, sort_order'),
        fetchAllPages(() => supabaseDR.from('sensor_daily').select('kind_key, point').gte('day', since), { orderBy: ['day', 'kind_key', 'point', 'source_id'] }),
      ]);
      if (!alive) return;
      const kinds = k.error ? null : mergeKinds(k.data || []).filter(x => x.custom);
      setSt(s => ({ ...s, kinds, catalog: c.rows, err: k.error?.message || c.error || '' }));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, reload]);
  /* ข้อมูลของการ์ด — โหลดเต็มเมื่อชุดการ์ด/ช่วงเปลี่ยน */
  useEffect(() => {
    if (!want || !kindSig) { setSt(s => ({ ...s, loading: false, minuteRows: [], dailyRows: [], at: 0 })); return undefined; }
    let alive = true;
    (async () => {
      const kinds = kindSig.split(',');
      const nowMs = Date.now();
      const [m, d] = await Promise.all([
        minuteMin != null
          ? fetchAllPages(() => supabaseDR.from('sensor_readings').select(SR_COLS).in('kind_key', kinds).gte('bucket_at', new Date(nowMs - minuteMin * 60_000).toISOString()),
            { orderBy: ['bucket_at', 'kind_key', 'point'] })
          : Promise.resolve({ rows: [], error: null, truncated: false }),
        daily
          ? fetchAllPages(() => supabaseDR.from('sensor_daily').select(SD_COLS).in('kind_key', kinds).gte('day', from).lte('day', to),
            { orderBy: ['day', 'kind_key', 'point', 'source_id'] })
          : Promise.resolve({ rows: [], error: null, truncated: false }),
      ]);
      if (!alive) return;
      const err = m.error || d.error || '';
      setSt(s => ({ ...s, loading: false, err: err || s.err, minuteRows: m.rows, dailyRows: d.rows, at: nowMs, truncated: !!m.truncated || !!d.truncated }));
    })();
    return () => { alive = false; };
  }, [want, kindSig, minuteMin, daily, from, to, reload]);
  /* 🔁 ทุก RATE.METER ดึงเฉพาะแถวใหม่ (ย้อน 2 นาทีเผื่อนาทีล่าสุดถูกเขียนทับ) แล้วรวม + ตัดของที่หลุดหน้าต่าง */
  usePolling(() => setTick(t => t + 1), RATE.METER, { enabled: want && !!kindSig && minuteMin != null, immediate: false });
  useEffect(() => {
    if (!tick || !st.at || minuteMin == null || !kindSig) return undefined;
    let alive = true;
    (async () => {
      const nowMs = Date.now();
      const last = st.minuteRows.reduce((mx, r) => Math.max(mx, Date.parse(r.bucket_at) || 0), 0);
      const sinceMs = Math.max(nowMs - minuteMin * 60_000, last ? last - 2 * 60_000 : 0);
      const m = await fetchAllPages(() => supabaseDR.from('sensor_readings').select(SR_COLS).in('kind_key', kindSig.split(',')).gte('bucket_at', new Date(sinceMs).toISOString()),
        { orderBy: ['bucket_at', 'kind_key', 'point'] });
      if (!alive || m.error) return;   // รอบนี้ล้ม = คงของเดิม รอบหน้าลองใหม่ (เวลาโหลดล่าสุดบนการ์ดไม่ขยับ = เห็นว่าค้าง)
      setSt(s => {
        const by = new Map(s.minuteRows.map(r => [srKey(r), r]));
        for (const r of m.rows) by.set(srKey(r), r);
        const cut = nowMs - minuteMin * 60_000;
        return { ...s, minuteRows: [...by.values()].filter(r => Date.parse(r.bucket_at) >= cut), at: nowMs };
      });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  return st;
}

/* ── 🧩 KPI (Main) ของการ์ดสร้างเองแหล่ง "KPI" — เฉพาะค่าที่กรอกไว้ (kpi_manual_entries · user 10/12 เคาะ) ──────────────
   ตัดสินสีด้วย scoreDef() (wfDashCustom) · แผนสะสมโหลดเฉพาะ KPI ที่ตัดสินตามแผน · ใครเห็นอะไร = RLS ของตาราง KPI */
const KPI_COLS = 'id, year, name, unit, section, scope_kind, scope_value, direction, target, target_value, target_compare, commitment, commit_value, commit_compare, weight, score_by_plan';
function useKpiData(cards, from, to, reload) {
  const EMPTY = { loading: false, err: '', defs: [], entries: [], plans: {}, truncated: false };
  const [st, setSt] = useState(EMPTY);
  const want = needsCustomKpi(cards);
  const y0 = Number(String(from).slice(0, 4)), y1 = Number(String(to).slice(0, 4));
  const yearSig = Number.isInteger(y0) && Number.isInteger(y1) && y1 >= y0 ? Array.from({ length: Math.min(y1 - y0 + 1, 10) }, (_, i) => y0 + i).join(',') : '';
  useEffect(() => {
    if (!want || !yearSig) { setSt(EMPTY); return undefined; }
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    (async () => {
      const years = yearSig.split(',').map(Number);
      const d = await fetchAllPages(() => supabase.from('kpi_definitions').select(KPI_COLS).in('year', years).eq('is_active', true));
      if (!alive) return;
      if (d.error) { setSt({ ...EMPTY, err: d.error }); return; }
      const e = await fetchByIds(d.rows.map(x => x.id), (ids) => supabase.from('kpi_manual_entries').select('kpi_id, month, value').in('kpi_id', ids));
      if (!alive) return;
      if (e.error) { setSt({ ...EMPTY, err: e.error }); return; }
      const byPlan = d.rows.filter(x => x.score_by_plan).map(x => x.id);
      const p = byPlan.length ? await fetchByIds(byPlan, (ids) => supabase.from('kpi_month_plans').select('kpi_id, month, plan_value').in('kpi_id', ids)) : { rows: [], error: null };
      if (!alive) return;
      if (p.error) { setSt({ ...EMPTY, err: p.error }); return; }   // ไม่มีแผน = ตัดสินผิดเกณฑ์ ⇒ ห้ามตัดสินเงียบ
      const plans = {};
      p.rows.forEach(x => { (plans[x.kpi_id] = plans[x.kpi_id] || {})[x.month] = x.plan_value != null ? Number(x.plan_value) : null; });
      setSt({ loading: false, err: '', defs: d.rows, entries: e.rows, plans, truncated: !!d.truncated || !!e.truncated || !!p.truncated });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, yearSig, reload]);
  return st;
}

/* ── 🗂️ 22/12 เฟส C ข้อ 18 — แหล่งใหม่ (แจ้งซ่อม MTN · สต็อก Store · QA NCR/เคลม · 5S · 100P) ──────────────────────
   🔐 สิทธิ์ 2 ชั้น เหมือนหน้าเจ้าของข้อมูล: ① เปิดหน้าเจ้าของไม่ได้ (`canAccessPage`) = ไม่โหลดเลย (การ์ดเขียนว่าไม่มีสิทธิ์)
   ② ขอบเขตไลน์ = ตัวกลางชุดเดียวกับหน้านั้น (MTN = `lineScope()` · Stock = `scopedLineNames()` · QA = `qaViewScope()` ใบไม่ระบุไลน์ยังเห็น)
   โหลดเฉพาะแหล่งที่มีการ์ดใช้ · select เฉพาะคอลัมน์ที่ใช้ (mtn_orders 116 คอลัมน์ — กฎเพดาน egress) */
const MO_DASH_COLS = 'id, mo_no, status, report_at, accept_at, repair_done_at, machine_no, line_name, problem_group, vendor_sent_at, vendor_back_at, vendor_trips, mttr_hold_from, mttr_hold_to';
const ST_DASH_COLS = 'id, work_date, line_name, mat_no, type, qty, status';
const NCR_DASH_COLS = 'id, ncr_no, report_date, line_name, part_no, source, severity, qty_ng, status';
const CLAIM_DASH_COLS = 'id, claim_no, claim_date, customer, line_name, part_no, severity, qty_claim, status';
function useExtraData(cards, from, to, reload, who) {
  const EMPTY = { loading: false, err: '', mtnRows: [], storeRows: [], ncrRows: [], claimRows: [], s5Rows: [], p100Rows: [], scopeNote: {}, truncated: false };
  const [st, setSt] = useState(EMPTY);
  const { role, lineId, sections, scopeIdx, lines } = who;
  const srcSig = customExtraSrcs(cards).filter(k => canSeeSource(k, (p) => canAccessPage(p, role))).join(',');
  const lineSig = (lines || []).map(l => l.name).join('|');
  useEffect(() => {
    if (!srcSig) { setSt(EMPTY); return undefined; }
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    (async () => {
      const want = new Set(srcSig.split(','));
      const out = { ...EMPTY, scopeNote: {} };
      const lineNames = (lines || []).map(l => l.name);
      const fail = (e) => { if (alive) setSt({ ...EMPTY, err: e }); };
      if (want.has('mtn')) {
        const since = new Date(`${from}T08:00:00+07:00`).toISOString(), until = new Date(`${addDaysStr(to, 1)}T08:00:00+07:00`).toISOString();
        const r = await fetchAllPages(() => supabaseDR.from('mtn_orders').select(MO_DASH_COLS).gte('report_at', since).lt('report_at', until));
        if (!alive) return; if (r.error) return fail(r.error);
        const sc = lineScope({ role, lineId, sections: sections || [], lines: lines || [], scopeIdx });
        const f = sc.unlimited ? { rows: r.rows, hidden: 0 } : filterRowsByLineScope(r.rows, { scopedNames: sc.names, lineNames });
        out.mtnRows = f.rows; out.scopeNote.mtn = { hidden: f.hidden, unsure: !!sc.unsure }; out.truncated ||= r.truncated;
      }
      if (want.has('store')) {
        const r = await fetchAllPages(() => supabaseDR.from('line_stock_transactions').select(ST_DASH_COLS).gte('work_date', from).lte('work_date', to));
        if (!alive) return; if (r.error) return fail(r.error);
        const names = scopedLineNames({ role, lineId, sections: sections || [], lines: lines || [] });
        const f = filterRowsByLineScope(r.rows, { scopedNames: names, lineNames });
        out.storeRows = f.rows; out.scopeNote.store = { hidden: f.hidden }; out.truncated ||= r.truncated;
      }
      if (want.has('qa') || want.has('claim')) {
        const v = qaViewScope(lines || [], { role, lineId, sections, scopeIdx });
        const inScope = (x) => !v.names || !x.line_name || v.names.has(x.line_name);   // ใบไม่ระบุไลน์ต้องเห็น (กติกาหน้า NCR)
        for (const [k, tbl, cols, dk] of [['qa', 'qa_ncr', NCR_DASH_COLS, 'report_date'], ['claim', 'qa_customer_claims', CLAIM_DASH_COLS, 'claim_date']]) {
          if (!want.has(k)) continue;
          const r = await fetchAllPages(() => supabase.from(tbl).select(cols).gte(dk, from).lte(dk, to));
          if (!alive) return; if (r.error) return fail(r.error);
          const rows = r.rows.filter(inScope);
          out[k === 'qa' ? 'ncrRows' : 'claimRows'] = rows; out.scopeNote[k] = { hidden: r.rows.length - rows.length }; out.truncated ||= r.truncated;
        }
      }
      if (want.has('act5s')) {
        const [a, ar] = await Promise.all([
          fetchAllPages(() => supabase.from('act02_audit').select('act_audit, audit_no, audit_type, act_area, audited_at, percent_score, status')
            .gte('audited_at', new Date(`${from}T00:00:00+07:00`).toISOString()).lt('audited_at', new Date(`${addDaysStr(to, 1)}T00:00:00+07:00`).toISOString()), { orderBy: 'act_audit' }),
          fetchAllPages(() => supabase.from('act02_area').select('act_area, act_area_name, area_type'), { orderBy: 'act_area' }),
        ]);
        if (!alive) return; if (a.error || ar.error) return fail(a.error || ar.error);
        const area = new Map(ar.rows.map(x => [x.act_area, x]));
        /* พื้นที่ที่ไม่อยู่ในทะเบียน = หน้า 5S ไม่นับ (summarize กรองด้วยทะเบียน) ⇒ ตัดออกเหมือนกัน + นับให้จอเขียน */
        out.s5Rows = a.rows.filter(x => area.has(x.act_area)).map(x => ({ ...x, area_name: area.get(x.act_area).act_area_name, area_type: area.get(x.act_area).area_type }));
        out.scopeNote.act5s = { noArea: a.rows.length - out.s5Rows.length }; out.truncated ||= a.truncated || ar.truncated;
      }
      if (want.has('act100p')) {
        const y0 = Number(String(from).slice(0, 4)), y1 = Number(String(to).slice(0, 4));
        const years = Array.from({ length: Math.max(0, Math.min(y1 - y0 + 1, 10)) }, (_, i) => y0 + i);
        const p = await fetchAllPages(() => supabase.from('act01_project').select('id, year, kind, grp_name, name, department').in('year', years));
        if (!alive) return; if (p.error) return fail(p.error);
        const sv = await fetchByIds(p.rows.map(x => x.id), (ids) => supabase.from('act01_saving').select('id, project_id, month, amount').in('project_id', ids));
        if (!alive) return; if (sv.error) return fail(sv.error);
        const proj = new Map(p.rows.map(x => [x.id, x]));
        out.p100Rows = sv.rows.filter(x => proj.has(x.project_id)).map(x => { const pj = proj.get(x.project_id); return { ...x, year: pj.year, kind: pj.kind, grp_name: pj.grp_name, name: pj.name, department: pj.department }; });
        out.truncated ||= p.truncated || sv.truncated;
      }
      setSt({ ...out, loading: false, err: '', at: Date.now() });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcSig, from, to, reload, role, lineId, scopeIdx, lineSig, (sections || []).join('|')]);
  return st;
}

/** ป้ายขอบเขตไลน์ของการ์ด */
const lineScopeLabel = (c) => (c.line || c.sec ? `${c.line || c.sec}${c.lines?.length ? ` · ${c.lines.length} ${tr('ไลน์')}` : ''}` : tr('ทุกไลน์ผลิต'));
const pct = (v) => (v == null ? '—' : `${v}%`);

/* ── การ์ด 1 ใบ ─────────────────────────────────────────────────────────────────────────── */
const row = { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '5px 0', borderTop: '1px solid var(--border)' };
const big = { fontSize: 26, fontWeight: 800, color: 'var(--text)', lineHeight: 1.1 };
const muted = { fontSize: 11.5, color: 'var(--muted)' };
const chip = { fontSize: 12, padding: '2px 8px', borderRadius: 999, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', cursor: 'pointer', whiteSpace: 'nowrap' };

function ListRows({ items, empty, unit = 'ใบ' }) {
  if (!items.length) return <div style={{ ...muted, padding: '8px 0' }}>{tr(empty)}</div>;
  return items.map((x, i) => (
    <div key={i} style={row}>
      <span style={{ color: x.stale ? 'var(--muted)' : 'var(--text2)', minWidth: 0, overflowWrap: 'anywhere' }}>
        {x.label}{x.stale && <span style={muted}> · {tr('ไม่อยู่ในตัวเลือกแล้ว')}</span>}
      </span>
      <b style={{ whiteSpace: 'nowrap' }}>{x.n} {tr(unit)}</b>
    </div>
  ));
}

function CardBody({ c, ctx }) {
  const { rows, defs, versions, from, to, scale, tasks, names, now } = ctx;
  const defIdOf = (k) => defs.find(d => d.key === k)?.id || null;
  const mine = rowsForCard(c, rows, defIdOf);
  const range = { from, to };
  switch (c.type) {
    case 'status_count': {
      const s = statusCounts(mine, range);
      return (
        <div>
          <div style={big}>{s.total} <span style={muted}>{tr('ใบ')}</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {s.items.map(x => {
              const col = statusColor(WF_STATUS[x.status]?.tone || 'none');
              return <span key={x.status} style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999, color: col, border: `1px solid ${col}` }}>{tr(WF_STATUS[x.status]?.label || x.status)} {x.n}</span>;
            })}
            {!s.items.length && <span style={muted}>{tr('ไม่มีใบที่เปิดในช่วงนี้')}</span>}
          </div>
        </div>
      );
    }
    case 'open_by_step': {
      const stepLabel = (r) => versions[r.version_id]?.flow_schema?.steps?.[r.current_step]?.label || null;
      const s = openByStep(mine, stepLabel, { withDef: !c.def, defName: (id) => defs.find(d => d.id === id)?.name });
      return <div><div style={big}>{s.total} <span style={muted}>{tr('ใบค้าง')}</span></div><ListRows items={s.items} empty="ไม่มีใบค้าง" /></div>;
    }
    case 'open_by_person': {
      const openIds = new Set(mine.filter(r => OPEN_STATUSES.includes(r.status)).map(r => r.id));
      const s = openByPerson(tasks, openIds, (id) => names[id]);
      return (
        <div>
          <div style={big}>{s.forms} <span style={muted}>{tr('ใบรอคนกด')}</span></div>
          <div style={muted}>{tr('1 ใบอาจรอหลายคน (ใครกดก่อนก็ได้) — ผลรวมรายคนจึงเกินจำนวนใบได้')}</div>
          <ListRows items={s.items} empty="ไม่มีงานค้าง" unit="งาน" />
        </div>
      );
    }
    case 'oldest_open': {
      const s = oldestOpen(mine, now, 5);
      return (
        <div>
          <div style={muted}>{tr('นับวันตั้งแต่ใบขยับขั้นล่าสุด')} · {tr('ค้างทั้งหมด')} {s.total} {tr('ใบ')}</div>
          <ListRows items={s.items.map(x => ({ label: `${x.row.doc_no || ''} ${x.row.title || ''}`.trim() || '—', n: x.days.toFixed(1) }))} empty="ไม่มีใบค้าง" unit="วัน" />
        </div>
      );
    }
    case 'lead_time': {
      const l = leadTime(mine, range);
      if (!l) return <div style={{ ...muted, padding: '8px 0' }}>{tr('ยังไม่มีใบที่อนุมัติครบในช่วงนี้ — คำนวณไม่ได้')}</div>;
      return (
        <div>
          <div style={muted}>{tr('มัธยฐาน')}</div>
          <div style={big}>{fmtHours(l.median)}</div>
          <div style={{ ...muted, marginTop: 6 }}>{tr('เฉลี่ย')} {fmtHours(l.avg)} · {tr('นานสุด')} {fmtHours(l.max)} · {tr('จาก')} {l.n} {tr('ใบ')}</div>
        </div>
      );
    }
    case 'trend': {
      const t = trendBuckets(mine, { from, to, scale });
      if (!t) return <div style={muted}>{tr('แท่งละชั่วโมงไม่รองรับ — เลือกแท่งละวันขึ้นไป')}</div>;
      /* แกน X เว้นป้ายเองเมื่อแน่น (ช่วงยาว 30+ แท่ง) — ชื่อเต็มอยู่ใน tooltip · จอต้องเขียน "แท่งละ …" */
      return (
        <div>
          <div style={muted}>{tr('แท่งละ')} 1 {tr(scaleOf(scale)?.short || scale)} · {tr('รวม')} {t.reduce((a, x) => a + x.n, 0)} {tr('ใบ')}</div>
          <ResponsiveContainer width="100%" height={ctx.chartH || 200}>
            <BarChart data={t} margin={CHART_MARGIN}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={axisTick()} interval="preserveStartEnd" minTickGap={8} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
              <YAxis width="auto" allowDecimals={false} tick={axisTick()} tickLine={false} axisLine={false} />
              <Tooltip {...tooltipProps()} formatter={(v) => [`${v} ${tr('ใบ')}`, tr('ใบเปิดใหม่')]} />
              <Bar {...chartAnim()} dataKey="n" fill="var(--accent)" fillOpacity={0.35} stroke="var(--accent)" radius={[3, 3, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }
    case 'by_field': {
      const ver = versions[defs.find(d => d.key === c.def)?.current_version_id];
      const f = dashFieldsOf(ver).find(x => x.key === c.field);
      const s = byField(mine, f, range);
      if (!s) return null;
      return (
        <div>
          <div style={muted}>{f.label || f.key} · {tr('ใบที่เปิดในช่วง')} {s.total} {tr('ใบ')}</div>
          <ListRows items={s.items} empty="ไม่มีตัวเลือก" />
          {s.blank > 0 && <div style={{ ...row, color: 'var(--amber)' }}><span>{tr('ไม่ได้กรอก')}</span><b>{s.blank} {tr('ใบ')}</b></div>}
        </div>
      );
    }
    case 'oee_line': {
      if (ctx.prodErr) return null;
      const r = oeeByLine(ctx.sessions, c, ctx.lines);
      const th = { textAlign: 'right', padding: '4px 6px', fontSize: 11.5, color: 'var(--muted)', fontWeight: 700 };
      const td = { textAlign: 'right', padding: '4px 6px', fontSize: 12.5, borderTop: '1px solid var(--border)', whiteSpace: 'nowrap' };
      return (
        <div>
          {r.total
            ? <div><div style={big}>{pct(r.total.value)} <span style={muted}>OEE · A {pct(r.total.a)} · P {pct(r.total.p)} · Q {pct(r.total.q)} · {r.total.shifts} {tr('กะ')}</span></div></div>
            : <div style={{ ...muted, padding: '8px 0' }}>{tr('ยังไม่มีกะที่ปิดแล้วในช่วงนี้ — คำนวณ OEE ไม่ได้')}</div>}
          {r.rows.length > 0 && (
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ ...th, textAlign: 'left' }}>{tr('ไลน์')}</th><th style={th}>OEE</th><th style={th}>A</th><th style={th}>P</th><th style={th}>Q</th><th style={th}>{tr('กะ')}</th></tr></thead>
                <tbody>{r.rows.map(x => (
                  <tr key={x.line}>
                    <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{x.line}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{pct(x.value)}</td><td style={td}>{pct(x.a)}</td><td style={td}>{pct(x.p)}</td><td style={td}>{pct(x.q)}</td><td style={td}>{x.shifts}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <div style={{ ...muted, marginTop: 6 }}>{tr('ค่าที่บันทึกตอนปิดกะ ถ่วงน้ำหนักตามเวลา/จำนวนผลิต')}{r.notClosed > 0 ? ` · ${tr('กะที่ยังไม่ปิด')} ${r.notClosed} ${tr('กะ ยังไม่นับ')}` : ''}</div>
        </div>
      );
    }
    case 'dt_pareto': {
      if (ctx.prodErr) return null;
      /* 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน") — ชุดกะเดียวกับการ์ด OEE: เฉพาะกะที่ปิดแล้ว (มีค่า OEE ที่บันทึก)
         เดิมพาเรโตนับ downtime ของกะที่ยังเปิดด้วย ⇒ 2 การ์ดในช่วง/ไลน์เดียวกันครอบคนละชุดกะ · กะที่ยังไม่ปิดเขียนบอกจำนวน */
      const closedSess = ctx.sessions.filter(x => x.oee != null);
      const closedIds = new Set(closedSess.map(x => x.id));
      const sessionLine = new Map(closedSess.map(x => [x.id, x.line_name]));
      const notClosed = ctx.sessions.filter(x => x.oee == null && inCardLines(c, x.line_name)).length;
      const r = dtPareto(ctx.downtimes.filter(d => closedIds.has(d.session_id)), sessionLine, c, ctx.prodAt || null);
      return (
        <div>
          <div style={big}>{fmtMin(r.totalMin)} <span style={muted}>{tr('จาก')} {r.count} {tr('ใบ')} · {tr(DT_CATS.find(x => x.key === (c.dtCat || 'all'))?.label || '')}</span></div>
          {r.items.length
            ? <ParetoChart rows={r.items} unit={tr('นาที')} height={ctx.chartH || 280} maxBars={10} showTailToggle={false} />
            : <div style={{ ...muted, padding: '8px 0' }}>{tr('ไม่มี downtime ในช่วงนี้')}</div>}
          <div style={{ ...muted, marginTop: 4 }}>
            {tr('นาทีที่เครื่องหยุดเต็ม (ไม่หักเวลาพัก)')}
            {notClosed > 0 ? ` · ${tr('กะที่ยังไม่ปิด')} ${notClosed} ${tr('กะ ยังไม่นับ')}` : ''}
            {r.open > 0 ? ` · ${tr('ใบที่ยังไม่ปิด')} ${r.open} ${tr('ใบ นับถึงตอนโหลด')}` : ''}
            {r.unknownCat > 0 ? ` · ${tr('ไม่ทราบหมวด')} ${r.unknownCat} ${tr('ใบ ไม่ถูกนับ')}` : ''}
            {r.stats.noMachine > 0 ? ` · ${tr('ชี้เป้าไม่ได้ (ไม่ระบุประเภทและเครื่อง)')} ${r.stats.noMachine} ${tr('ใบ')}` : ''}
          </div>
        </div>
      );
    }
    case 'sensor_trend': {
      if (!c.kind) return null;
      return <SensorBody c={c} ctx={ctx} />;
    }
    case 'custom': {
      if (customLoadErr(c, ctx)) return null;
      return <CustomBody c={c} ctx={ctx} />;
    }
    default: return null;
  }
}

/* 🧩 การ์ดสร้างเอง — ตัวเลข/แท่ง/เส้น/พาเรโต/ตาราง · ค่าทั้งหมดจาก customAggregate() (ไฟล์นี้ห้ามนับเอง)
   · กดแท่ง/จุด/แถว = ดูรายการข้างใน (drillTable — ค่าจากสูตรกลางตัวเดียวกับแท่ง) · ในตัวจัดหน้ากดแล้ว = เลือกการ์ด (ไม่เปิด) */
/** ข้อความ error ของข้อมูลที่การ์ดนี้ใช้ (โหลดไม่ได้ = ห้ามโชว์ตัวเลข) */
function customLoadErr(c, ctx) {
  if (isProdSrc(c.src)) return ctx.prodErr ? { what: 'โหลดข้อมูลผลิตไม่ได้', err: ctx.prodErr } : null;
  if (c.src === 'wf' || c.src === 'wf_open') return ctx.err ? { what: 'โหลดข้อมูลใบงานไม่ได้', err: ctx.err } : null;
  if (isSensorSrc(c.src)) return ctx.sensorErr ? { what: 'โหลดค่าเซนเซอร์ไม่ได้', err: ctx.sensorErr } : null;
  if (c.src === 'kpi') return ctx.kpiErr ? { what: 'โหลดค่า KPI ไม่ได้', err: ctx.kpiErr } : null;
  /* 🗂️ ข้อ 18 — เปิดหน้าเจ้าของข้อมูลไม่ได้ = ไม่โหลด/ไม่โชว์ตัวเลข (ไม่ใช่ error ของข้อมูล) */
  if (!canSeeSource(c.src, ctx.canPage)) return { what: `คุณไม่มีสิทธิ์เปิดหน้าของข้อมูล "${sourceOf(c.src)?.label || c.src}" — การ์ดนี้จึงไม่แสดงตัวเลข`, noPerm: true };
  if (sourceOf(c.src)?.page) return ctx.extraErr ? { what: `โหลดข้อมูล "${sourceOf(c.src)?.label || c.src}" ไม่ได้`, err: ctx.extraErr } : null;
  return null;
}
/** ข้อมูลที่ส่งให้สูตร (รวมตัวช่วยชื่อใบงาน/สถานะ/หน่วยเซนเซอร์) */
function customData(c, ctx) {
  return {
    sessions: ctx.sessions, downtimes: ctx.downtimes, defects: ctx.defects, lines: ctx.lines,
    wfRows: ctx.rows, defIdOf: (k) => ctx.defs.find(d => d.key === k)?.id || null, defName: (id) => ctx.defs.find(d => d.id === id)?.name || null,
    statusLabel: (st) => WF_STATUS[st]?.label || null,
    sensorDaily: ctx.sensorDaily, sensorUnit: isSensorSrc(c.src) ? (kindOf(c.kind, ctx.sensorKinds || [])?.unit || '') : '',
    sensorMinute: ctx.sensorMinute, sensorNowMs: ctx.sensorAt || null,
    /* 22/12 งานค้าง (ณ ตอนนี้) + ช่องในฟอร์ม — ชื่อขั้นตามเวอร์ชันที่ใบเดินอยู่ · ชื่อคนจาก profiles · นับวันรอถึงตอนโหลด */
    wfTasks: ctx.tasks || [], wfNowMs: ctx.now || null, personName: (id) => ctx.names?.[id] || null,
    stepLabel: (r) => ctx.versions?.[r.version_id]?.flow_schema?.steps?.[r.current_step]?.label || null,
    fieldOf: (defKey, fk) => dashFieldsOf(ctx.versions?.[ctx.defs.find(d => d.key === defKey)?.current_version_id]).find(f => f.key === fk) || null,
    kpiDefs: ctx.kpiDefs, kpiEntries: ctx.kpiEntries, kpiPlans: ctx.kpiPlans,
    mtnRows: ctx.mtnRows, storeRows: ctx.storeRows, ncrRows: ctx.ncrRows, claimRows: ctx.claimRows, s5Rows: ctx.s5Rows, p100Rows: ctx.p100Rows,
    from: ctx.from, to: ctx.to, scale: ctx.scale, nowMs: ctx.prodAt || ctx.extraAt || null,
  };
}
const mLabel = (k) => tr(CUSTOM_MEASURES[k]?.label || k);
/** 🗂️ ข้อ 18 — หมายเหตุของแหล่งใหม่: ขอบเขตที่ซ่อน · รายการที่ไม่นับ (ห้ามหายเงียบ) */
function extraNotes(c, e, r, ctx) {
  const sc = ctx.extraScope?.[c.src] || {};
  const n = r.notes || {};
  return [
    sc.hidden > 0 ? `${tr('นอกขอบเขตไลน์ของคุณ')} ${sc.hidden} ${tr('รายการ ไม่อยู่ในการ์ด (เหมือนหน้าเจ้าของข้อมูล)')}` : null,
    sc.unsure ? tr('ตัดขอบเขตไลน์ของคุณได้ไม่ชัด (ทะเบียนไลน์/ไลน์ของคุณ) — ตัวเลขอาจไม่ครบ') : null,
    c.src === 'mtn' ? tr('นับตามวันที่แจ้ง (วันทำงานตัด 08:00)') : null,
    n.ttrNone > 0 ? `${tr('ใบที่ยังวัดเวลาซ่อมไม่ได้ (ยังไม่รับงาน/ยังไม่ซ่อมเสร็จ)')} ${n.ttrNone} ${tr('ใบ ไม่อยู่ในค่าเฉลี่ย')}` : null,
    e.measure === 'mo_ttr' || e.measure2 === 'mo_ttr' ? tr('เวลาซ่อมของช่าง = รับงาน → ซ่อมเสร็จ หักช่วงรออะไหล่/ส่งภายนอก (ตัวเดียวกับหน้าวิเคราะห์ MTN)') : null,
    c.src === 'store' && e.stType ? `${tr('ประเภท')}: ${tr(STOCK_TYPES.find(t => t.key === e.stType)?.label || e.stType)}` : null,
    n.stNotApproved > 0 ? `${tr('รายการที่รออนุมัติ/ถูกปฏิเสธ')} ${n.stNotApproved} ${tr('รายการ ยังไม่เข้าสต็อก ไม่นับ')}` : null,
    n.qaCancelled > 0 ? `${tr('ใบที่ยกเลิก (เปิดผิด)')} ${n.qaCancelled} ${tr('ใบ ไม่นับ')}` : null,
    c.src === 'qa' || c.src === 'claim' ? tr('ใบที่ไม่ระบุไลน์นับด้วย (เหมือนหน้า QA)') : null,
    n.s5NotDone > 0 ? `${tr('ใบตรวจ 5S ที่ยังไม่เสร็จ')} ${n.s5NotDone} ${tr('ใบ ไม่นับ')}` : null,
    sc.noArea > 0 ? `${tr('ใบตรวจที่พื้นที่ไม่อยู่ในทะเบียน')} ${sc.noArea} ${tr('ใบ ไม่นับ (เหมือนหน้า 5S)')}` : null,
    c.src === 'act100p' ? tr('ยอดลดตามที่กรอกในหน้า 100P · % เทียบยอดขายดูที่หน้า 100P') : null,
  ];
}
const fmtOfMeasure = (meas, u) => (v) => (meas === 'dt_min' ? (v == null ? '—' : fmtMin(v)) : String(meas).startsWith('wf_lead') ? fmtHours(v) : fmtCustom(v, u === '%' ? '%' : u));
const pathText = (path) => path.map(lv => `${tr(CUSTOM_DIMS[lv.dim]?.label || lv.dim)}: ${lv.label}`).join(' › ');
/* 🔽 15/12 เฟส A — กดแท่ง/จุด/ชิ้น/แถว = "เลือก" (กรองการ์ดอื่นทั้งหน้า · กดซ้ำ = ยกเลิก) แล้วแถบใต้กราฟให้เลือกต่อ:
   เจาะลงชั้นถัดไป (ส่วนงาน → ไลน์ → เครื่อง · ปี → เดือน → วัน) หรือ ดูรายการข้างใน (ของเดิม)
   ชั้นที่เจาะอยู่ = ของผู้ดูคนนี้เท่านั้น (ไม่บันทึกลงผัง) · ในตัวจัดหน้ากดแล้ว = เลือกการ์ด (ไม่เลือกแท่ง) */
function CustomBody({ c, ctx }) {
  const [pick, setPick] = useState(null);   // ดูรายการ { key, label }
  const [path, setPath] = useState([]);     // ชั้นที่เจาะลง [{ dim, key, label, scale? }]
  const drillOk = !ctx.noDrill;
  const view = drillView(c, drillOk ? path : [], { from: ctx.from, to: ctx.to, scale: ctx.scale });
  const e = view.card;   // การ์ดของชั้นที่เห็นอยู่ (มิติ/รูปกราฟอาจต่างจากผัง)
  const data = { ...customData(e, { ...ctx, from: view.from, to: view.to, scale: view.scale }), keep: [...(ctx.keep || []), ...view.keep] };
  const r = customAggregate(e, data);
  const selKey = ctx.sel && ctx.sel.cardId === c.id ? ctx.sel.key : null;
  const rowKeys = r.rows.map(x => x.key).join('\u0001');
  /* แท่งที่เลือกหายไป (ช่วง/ตัวกรองหน้าเปลี่ยน) = ปลดตัวเลือก — ไม่งั้นการ์ดอื่นกรองด้วยกลุ่มที่มองไม่เห็นแล้ว */
  useEffect(() => {
    if (selKey != null && !selStillThere(ctx.sel, r.rows)) ctx.setSel?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ดูแค่ชุด key ของแท่ง
  }, [selKey, rowKeys]);
  /* ชั้นที่เจาะใช้ต่อไม่ได้แล้ว (ผังเปลี่ยน) = drillView ตัดให้เอง · ทุกที่ set จาก view.path จึงไม่ต้อง sync state */
  /* 📦 ข้อ 17 — ช่วงยาว ใบ downtime ที่ฐานรวมมาไม่มีรายละเอียดรายใบ ⇒ "ดูรายการ" โหลดใบดิบของกะในกลุ่มนั้นทีหลัง
     แล้วจัดกลุ่มด้วย customAggregate ตัวเดิม (กลุ่มเดียวกับแท่งเป๊ะ) */
  const rolledDrill = !!ctx.dtRolled && c.src === 'downtime';
  const pickKey = pick?.key ?? null;
  const [rawDt, setRawDt] = useState(null);   // { key, rows: null = กำลังโหลด, err, truncated }
  useEffect(() => {
    if (!rolledDrill || pickKey == null) { setRawDt(null); return undefined; }
    const src = e.measure === 'calc' ? r.partA : r;
    const g = (src?.rows || []).find(x => x.key === pickKey) || r.rows.find(x => x.key === pickKey);
    const ids = [...new Set((g?.items || []).map(x => x.s?.id).filter(Boolean))];
    let alive = true;
    setRawDt({ key: pickKey, rows: null, err: '' });
    fetchByIds(ids, (part) => supabaseDR.from('downtime_logs').select(DT_COLS).in('session_id', part)).then(b => {
      if (alive) setRawDt({ key: pickKey, rows: b.rows || [], err: b.error || '', truncated: !!b.truncated });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดใหม่เมื่อกดกลุ่มใหม่เท่านั้น
  }, [rolledDrill, pickKey]);
  /* 🔔 เฟส C ข้อ 20 — แจ้งเตือนเมื่อไม่ถึงเป้า (การ์ดที่ติ๊กไว้ · ตอนมีคนเปิดแดชบอร์ดนี้อยู่)
     ตัดสินจากค่าตัวเลขใหญ่ของการ์ดชั้นบนสุด (ตัวที่ระบายแดง) · กำลังเจาะลง/กรองข้ามการ์ดอยู่ = ไม่ตัดสิน (ค่าเป็นของมุมมองชั่วคราว)
     กันซ้ำที่ฐาน (wf_dash_alert_claim) — วันละครั้งต่อการ์ด ไม่ว่าเปิดกี่จอ */
  const alertTotal = r.total;
  const alertOk = !!ctx.dash && !view.path.length && !ctx.keep?.length
    && dashAlertDue(c, alertTotal, { ready: ctx.alertReady, to: ctx.to, today: getWorkDate() });
  useEffect(() => {
    if (!alertOk) return;
    const u = c.tcalc === 'prev_pct' ? '%' : c.measure === 'calc' ? (c.calc?.unit || '') : tr(r.unit || '');
    const f = c.tcalc === 'prev_pct' ? (v) => fmtCustom(v, '%') : fmtOfMeasure(c.measure, u);
    const mName = c.measure === 'calc' ? (c.calc?.label || calcText(c, mLabel)) : mLabel(c.measure);
    const better = tr(CUSTOM_BETTER.find(b => b.key === (c.better || 'high'))?.label || '');
    fireDashAlert({
      dashId: ctx.dash.id, cardId: c.id, day: getWorkDate(), value: alertTotal, target: Number(c.target), owner: ctx.dash.owner,
      title: `${tr('แดชบอร์ด')} ${ctx.dash.name || ''}: ${c.title || mName} ${tr('ไม่ถึงเป้า')}`,
      lines: [
        `${mName} = ${f(alertTotal)} · ${tr('เป้า')} ${f(Number(c.target))} (${better})`,
        `${tr('ช่วง')} ${ctx.from} – ${ctx.to}`,
        customScopeLabel(c, ctx),
        ctx.page?.text || '',
      ],
      link: `/workflows?tab=dash&dash=${encodeURIComponent(ctx.dash.id)}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ส่งเมื่อเงื่อนไขครบเท่านั้น (กันซ้ำใน fireDashAlert + ฐาน)
  }, [alertOk]);

  const dim = CUSTOM_DIMS[e.dim];
  if (r.notes.timeUnsupported) return <div style={{ ...muted, padding: '8px 0' }}>{tr('แท่งละชั่วโมงไม่รองรับ — เลือกแท่งละวันขึ้นไป')}</div>;
  const isCalc = e.measure === 'calc';
  const unit = e.tcalc === 'prev_pct' ? '%' : isCalc ? (e.calc?.unit || '') : tr(r.unit || '');
  const fmt = e.tcalc === 'prev_pct' ? (v) => fmtCustom(v, '%') : fmtOfMeasure(e.measure, unit);
  const fmt2 = e.measure2 ? fmtOfMeasure(e.measure2, r.unit2) : null;
  const tcTxt = e.tcalc ? tr(tcalcText(e)) : '';
  const title = `${isCalc ? (e.calc?.label || calcText(e, mLabel)) : mLabel(e.measure)}${tcTxt ? ` · ${tcTxt}` : ''}`;
  const title2 = e.measure2 && e.chart !== 'pareto' && e.chart !== 'pie' && !r.series ? mLabel(e.measure2) : '';
  const tl = (x) => ((x.vague || ['shift', 'dt_cat', 'wf_status', 'kpi_status'].includes(e.dim)) ? tr(x.label) : x.label);   // ป้ายคงที่แปลได้ · ข้อมูลจริง (ชื่อไลน์/เครื่อง) ไม่แปล
  const rowsView = r.rows.map(x => ({ ...x, label: tl(x) }));
  const kpiDef = c.src === 'kpi' && c.kpi ? (ctx.kpiDefs || []).find(d => d.id === c.kpi) : null;
  const target = e.target === '' || e.target == null ? null : Number(e.target);
  const yMin = e.yMin === '' || e.yMin == null ? null : Number(e.yMin);
  const next = drillOk ? drillNext(e, e.dim, view.scale) : null;
  const onPick = drillOk && e.chart !== 'kpi' && e.chart !== 'gauge' ? (row) => {
    if (!row || row.key == null || !(row.n > 0 || row.items?.length)) return;
    if (selKey === row.key) { ctx.setSel?.(null); return; }
    const s = selOf(e, row, view.scale, extraOfPath(view.path));
    ctx.setSel?.({ ...s, label: view.path.length ? `${pathText(view.path)} › ${row.label}` : row.label, cardTitle: c.title || title });
  } : undefined;
  const drillDown = () => {
    const row = r.rows.find(x => x.key === selKey);
    if (!row || !next) return;
    setPath([...view.path, { dim: e.dim, key: row.key, label: tl(row), scale: e.dim === 'time' ? view.scale : undefined }]);
    ctx.setSel?.(null);
  };
  const up = (n) => { setPath(view.path.slice(0, n)); if (selKey != null) ctx.setSel?.(null); };
  const notes = [
    isCalc ? `${tr('สูตร')}: ${calcText(e, mLabel)} (${tr('คิดหลังรวมกลุ่ม')})` : null,
    dim?.live ? `${tr('จุดละ')} ${r.liveStep} ${tr('นาที (เฉลี่ยในช่วง)')}` : dim?.time && !dim.month ? `${tr('แท่งละ')} 1 ${tr(scaleOf(view.scale)?.short || view.scale)}` : null,
    isNowSrc(c.src) ? tr('ณ ตอนนี้ — ไม่ขึ้นกับช่วงเวลาที่เลือก') : null,
    dim?.month ? tr(c.src === 'act100p' ? 'แท่งละ 1 เดือน (100P เก็บยอดรายเดือน)' : 'แท่งละ 1 เดือน (KPI เก็บรายเดือน)') : null,
    ...extraNotes(c, e, r, ctx),
    view.from !== ctx.from || view.to !== ctx.to ? `${tr('ช่วงที่เจาะ')} ${view.from} – ${view.to}` : null,
    r.kind === 'ratio' ? tr('ค่าที่บันทึกตอนปิดกะ ถ่วงน้ำหนักตามเวลา/จำนวนผลิต') : null,
    e.measure === 'dt_min' || e.measure2 === 'dt_min' ? tr('นาทีที่เครื่องหยุดเต็ม (ไม่หักเวลาพัก)') : null,
    e.measure === 'ng_qty' || e.measure2 === 'ng_qty' ? tr('นับของเสีย + ของสงสัย (ยังไม่หักผล QA) — %Q ดูจากแหล่ง "กะผลิต"') : null,
    e.tcalc === 'prev' || e.tcalc === 'prev_pct' ? tr('แท่งแรกไม่มีช่วงก่อนหน้าในช่วงที่เลือก = ขีด') : null,
    e.tcalc === 'ma' ? `${tr('แท่งที่ยังไม่ครบ')} ${Number(e.maN || 3)} ${tr('ช่วง = ขีด (ข้อมูลไม่พอ)')}` : null,
    r.notes.ytdFrom ? `${tr('ช่วงที่เลือกไม่ได้เริ่ม 1 ม.ค. — สะสมนับตั้งแต่')} ${r.notes.ytdFrom}` : null,
    r.notes.ppmTrial > 0 ? `${tr('PPM ไม่รวมของเสียงานทดลอง')} ${r.notes.ppmTrial.toLocaleString()} ${tr('ชิ้น')}` : null,
    r.notes.ppmPending > 0 ? `${tr('ของสงสัยที่ QA ยังไม่ตัดสิน')} ${r.notes.ppmPending.toLocaleString()} ${tr('ชิ้น ยังไม่เข้า PPM')}` : null,
    r.notes.ppmUnsure > 0 ? `${tr('ของเสียที่แยกไม่ออกว่าเป็นงานทดลองไหม')} ${r.notes.ppmUnsure.toLocaleString()} ${tr('ชิ้น นับเข้า PPM ไว้')}` : null,
    c.src === 'wf' || c.src === 'wf_open' ? tr('นับเฉพาะใบที่คุณมีสิทธิ์เห็น') : null,
    c.src === 'wf' && ['wf_approved', 'wf_lead', 'wf_lead_med', 'wf_lead_max'].includes(e.measure) ? tr('นับตามวันที่อนุมัติครบ') : null,
    ['wf_wait_max', 'wf_wait_avg'].includes(e.measure) || ['wf_wait_max', 'wf_wait_avg'].includes(e.measure2) ? tr('วันที่รอ = นับจากครั้งล่าสุดที่ใบขยับขั้น ถึงตอนโหลด') : null,
    r.notes.multiAssignee ? `${tr('1 ใบรอได้หลายคน (ใครกดก่อนก็ได้) — ยอดรายคนรวมกันมากกว่าจำนวนใบ · ใบค้างจริง')} ${r.notes.openForms} ${tr('ใบ')}` : null,
    c.src === 'sensor_live' ? `${tr('ค่ารายนาทีย้อนหลัง')} ${tr(liveWinOf(e).label)} ${tr('นับจากตอนโหลดล่าสุด (ดึงค่าใหม่ทุก 1 นาที)')}` : null,
    r.notes.stale?.length ? `${tr('ไม่มีค่าใหม่เกิน')} ${SOURCE_STALE_MIN} ${tr('นาที')}: ${r.notes.stale.join(', ')}` : null,
    r.notes.latestMulti ? tr('ค่าล่าสุดของหลายจุดรวมกันไม่ได้ — เลือกแบ่งตาม "จุด / อุปกรณ์"') : null,
    c.src === 'sensor_live' && hasLimits(e) ? `${tr('เส้นประ')}: ${[e.warnHi !== '' && e.warnHi != null ? `${tr('เตือน')} ${e.warnHi}` : '', e.limHi !== '' && e.limHi != null ? `${tr('เกินเกณฑ์')} > ${e.limHi}` : '', e.limLo !== '' && e.limLo != null ? `${tr('ต่ำกว่าเกณฑ์')} < ${e.limLo}` : ''].filter(Boolean).join(' · ')}` : null,
    c.src === 'sensor' ? tr('ค่ารายวัน (รวมทุกนาทีของวัน ÷ จำนวนนาที)') : null,
    c.src === 'kpi' ? tr('เฉพาะค่าที่กรอกไว้ในใบ KPI — ค่าที่คิดจากสูตร/ระบบ/รวมจากหน่วยลูก ดูที่ Obeya') : null,
    e.measure === 'kpi_value' && kpiDef ? `${kpiDef.name}${kpiDef.scope_value ? ` · ${kpiDef.scope_value}` : ''} · ${tr('ตัวเลขใหญ่ = เดือนล่าสุดที่มีค่า')}` : null,
    r.notes.kpiNoValue > 0 ? `${tr('KPI ที่ไม่มีค่ากรอกในช่วงนี้')} ${r.notes.kpiNoValue} ${tr('ตัว ไม่อยู่ในการ์ด')}` : null,
    r.notes.notClosed > 0 ? `${tr('กะที่ยังไม่ปิด')} ${r.notes.notClosed} ${tr('กะ ยังไม่นับ')}` : null,
    r.notes.openDt > 0 ? `${tr('ใบที่ยังไม่ปิด')} ${r.notes.openDt} ${tr('ใบ นับถึงตอนโหลด')}` : null,
    r.notes.vague > 0 ? `${tr('ชี้เป้าไม่ได้ (อื่นๆ/ไม่ระบุ)')} ${r.notes.vague} ${tr('รายการ')}${r.kind === 'sum' ? ` · ${fmt(r.notes.vagueValue)}` : ''}${e.chart === 'pareto' ? ` · ${tr('ไม่อยู่ในพาเรโต')}` : e.chart === 'pie' ? ` · ${tr('อยู่ในชิ้น "อื่นๆ"')}` : ` · ${tr('อยู่ท้ายลิสต์')}`}` : null,
    r.hidden > 0 ? `${tr('แสดง')} ${r.rows.length} ${tr('อันดับแรก · ซ่อนอีก')} ${r.hidden} ${tr('รายการ')}${e.chart === 'pie' ? ` (${tr('รวมอยู่ในชิ้น "อื่นๆ"')})` : ''}` : null,
    e.chart === 'pie' && rowsView.filter(x => !x.vague && x.value > 0).length > 5 ? tr('วงกลมแสดง 5 ชิ้นแรก ที่เหลือรวมเป็น "อื่นๆ"') : null,
    r.series?.some(s => s.other) ? `${tr('ชุดย่อยเกิน')} ${SERIES_MAX} ${tr('ชุด — ชุดท้ายๆ รวมเป็น "อื่นๆ"')}` : null,
    e.chart === 'box' && r.notes.boxScale ? `${tr('กล่อง = การกระจายของค่าราย')}${tr(scaleOf(r.notes.boxScale)?.short || r.notes.boxScale)} · ${tr('เส้นกลาง = ค่ากลาง · หนวด = ไม่เกิน 1.5×IQR · จุดแดง = ค่าผิดปกติ')}` : null,
    e.chart === 'box' && r.notes.boxNoScale ? tr('Box plot ต้องเลือกแท่งละวันขึ้นไป') : null,
    e.chart === 'waterfall' ? tr('แท่งลอย = ค่าที่เพิ่มของแต่ละกลุ่ม สะสมต่อกัน · แท่งสุดท้าย = รวม') : null,
    e.chart === 'kpi' && r.notes.sparkHour ? tr('เส้นแนวโน้มต้องเลือกแท่งละวันขึ้นไป') : null,
    e.chart === 'kpi' && r.spark ? `${tr('เส้นแนวโน้ม: แท่งละ')} 1 ${tr(scaleOf(view.scale)?.short || view.scale)} · ${tr('เทียบเฉพาะในช่วงที่เลือก')}` : null,
    target != null ? `${tr('เส้นประ = เป้า')} ${fmt(target)} (${tr(CUSTOM_BETTER.find(b => b.key === (e.better || 'high'))?.label || '')})` : null,
    c.alert && target != null ? tr('แจ้งเตือนเมื่อไม่ถึงเป้า (วันละครั้ง · ตอนมีคนเปิดแดชบอร์ดนี้)') : null,
    yMin != null && yMin > 0 && ['bar', 'area'].includes(e.chart) ? `${tr('แกนเริ่ม')} ${fmt(yMin)} ${tr('ไม่ใช่ 0 — ความสูงแท่งเทียบสัดส่วนกันไม่ได้')}` : null,
    ctx.keep?.length ? `${tr('กรองตามการ์ดอื่น')}: ${ctx.sel?.label || ''}` : null,
    onPick && r.rows.length ? tr('กดแท่ง/แถว = เลือก (กรองการ์ดอื่น) · กดซ้ำ = ยกเลิก') : null,
  ].filter(Boolean);
  const lv = targetLevel(e, r.total);
  const totalTag = e.tcalc ? tr('แท่งล่าสุด') : isCalc ? tr('สูตรของยอดรวม') : r.kind === 'sum' ? tr('รวม') : r.kind === 'last' ? tr('เดือนล่าสุด') : tr('รวมทั้งการ์ด');
  const head = e.chart === 'gauge' ? null : (
    <div style={big}>
      <span style={{ color: lv ? (lv === 'good' ? 'var(--green)' : 'var(--red)') : undefined }}>{fmt(r.total)}</span>{' '}
      <span style={muted}>{title} · {totalTag}{target != null ? ` · ${tr('เป้า')} ${fmt(target)}` : ''}{title2 && r.total2 != null ? ` · ${title2} ${fmt2(r.total2)}` : ''}</span>
    </div>
  );
  const crumbs = view.path.length > 0 && (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', fontSize: 12, margin: '2px 0 4px' }} data-noexport>
      <button type="button" className="tbtn" style={chip} onClick={() => up(view.path.length - 1)}>⬆ {tr('ขึ้นชั้น')}</button>
      <button type="button" className="tbtn" style={chip} onClick={() => up(0)}>{tr('ทั้งหมด')}</button>
      {view.path.map((lvl, i) => (
        <span key={i} style={muted}>›{' '}
          {i < view.path.length - 1
            ? <button type="button" className="tbtn" style={chip} onClick={() => up(i + 1)}>{lvl.label}</button>
            : <b style={{ color: 'var(--text)' }}>{tr(CUSTOM_DIMS[lvl.dim]?.label || lvl.dim)}: {lvl.label}</b>}
        </span>
      ))}
    </div>
  );
  const crumbText = view.path.length ? `${tr('เจาะลง')}: ${pathText(view.path)}` : '';
  let body = null;
  if (r.total == null && !r.rows.some(x => x.n > 0)) body = <div style={{ ...muted, padding: '8px 0' }}>{tr(c.src === 'wf_open' ? 'ไม่มีงานค้างตอนนี้' : c.src === 'sensor_live' ? 'ไม่มีค่าในช่วงย้อนหลังที่เลือก' : 'ไม่มีข้อมูลในช่วงนี้')}</div>;
  else if (e.chart === 'kpi' && r.spark) {
    body = <KpiSpark spark={r.spark} delta={sparkDelta(r.spark)} fmt={fmt} unit={unit} better={e.better || 'high'}
      color={seriesSlotOf(e, 0) == null ? 'var(--accent)' : SERIES_COLORS[seriesSlotOf(e, 0)]} height={ctx.chartH ? Math.max(48, ctx.chartH - 30) : 56} />;
  }
  else if (e.chart !== 'kpi') {
    const calcCols = isCalc && !r.series && !e.tcalc ? calcTerms(e).terms.map(t => ({
      label: t.m ? mLabel(t.m) : tr('ค่าคงที่'), f: t.m ? fmtOfMeasure(t.m, CUSTOM_MEASURES[t.m]?.unit) : (v) => fmtCustom(v, ''),
    })) : null;
    body = <CustomViz c={e} r={r} rows={rowsView} fmt={fmt} fmt2={fmt2} title={title} title2={title2} unit={unit} dimLabel={dim?.label || ''}
      isCalc={isCalc} calcCols={calcCols} selKey={selKey} onPick={onPick} chartH={ctx.chartH || null}
      extraCols={(r.extra || []).map(x => ({ label: mLabel(x.key), fmt: fmtOfMeasure(x.key, tr(x.unit || '')) }))} />;
  }
  /* แถบคำสั่งของแท่งที่เลือก (ใต้กราฟ) — เจาะลง · ดูรายการ · ยกเลิกเลือก */
  const selRow = selKey != null ? r.rows.find(x => x.key === selKey) : null;
  const actions = selRow && (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 6 }} data-noexport>
      <span style={{ ...muted, color: 'var(--text)', fontWeight: 700 }}>{tl(selRow)}</span>
      {next && <button type="button" className="tbtn" style={chip} onClick={drillDown}>🔽 {tr('เจาะลง')} → {tr(next.dim === 'time' ? `แท่งละ${scaleOf(next.scale)?.short || next.scale}` : CUSTOM_DIMS[next.dim]?.label || next.dim)}</button>}
      <button type="button" className="tbtn" style={chip} onClick={() => setPick({ key: selRow.key, label: tl(selRow) })}>🔎 {tr('ดูรายการ')}</button>
      <button type="button" className="tbtn" style={chip} onClick={() => ctx.setSel?.(null)}>✕ {tr('ยกเลิกเลือก')}</button>
    </div>
  );
  const exportXlsx = async () => {
    const cols = [tr(dim?.label || 'ทั้งการ์ด')];
    if (r.series) cols.push(...r.series.map(s => tr(s.label)), `${tr('รวม')} ${title}${unit ? ` (${unit})` : ''}`);
    else {
      if (isCalc && !e.tcalc) cols.push(...calcTerms(e).terms.map(t => (t.m ? mLabel(t.m) : tr('ค่าคงที่'))));
      if (e.tcalc) cols.push(`${isCalc ? (e.calc?.label || calcText(e, mLabel)) : mLabel(e.measure)} (${tr('ค่าของแท่ง')})`);
      cols.push(`${title}${unit ? ` (${unit})` : ''}`);
      if (title2) cols.push(`${title2}${r.unit2 ? ` (${tr(r.unit2)})` : ''}`);
      (r.extra || []).forEach(x => cols.push(`${mLabel(x.key)}${x.unit ? ` (${tr(x.unit)})` : ''}`));
    }
    cols.push(tr(c.src === 'session' ? 'กะ' : 'รายการ'));
    const rows = rowsView.map(x => [x.label, ...(r.series ? [...r.series.map((_, i) => x.s?.[i] ?? null), x.value]
      : [...(isCalc && !e.tcalc ? calcTerms(e).terms.map((_, i) => x.t?.[i] ?? null) : []), ...(e.tcalc ? [x.base ?? null] : []), x.value, ...(title2 ? [x.value2 ?? null] : []), ...(x.extra || (r.extra || []).map(() => null))]), x.n]);
    const total = [totalTag, ...(r.series ? [...r.series.map(() => null), r.total]
      : [...(isCalc && !e.tcalc ? calcTerms(e).terms.map(() => null) : []), ...(e.tcalc ? [r.baseTotal ?? null] : []), r.total, ...(title2 ? [r.total2 ?? null] : []), ...(r.extra || []).map(x => x.total ?? null)]), null];
    try {
      await exportCardExcel({
        title: c.title || title,
        meta: [customScopeLabel(c, ctx), `${tr('ช่วง')} ${view.from} – ${view.to}`, ctx.page?.text, ctx.keep?.length ? `${tr('กรองตามการ์ดอื่น')}: ${ctx.sel?.label}` : null, crumbText, ...notes.filter(n => !n.startsWith(tr('กดแท่ง')))].filter(Boolean),
        cols, rows, total,
      });
    } catch (err) { toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${err?.message || err}`); }
  };
  /* ดูรายการ — กลุ่มที่เลือก (คำนวณจากชุดเดียวกับแท่ง · สูตร = รายการของตัวชี้วัดตัวแรก) */
  let drill = null;
  if (pick) {
    const src = isCalc ? r.partA : r;
    const g = (src?.rows || []).find(x => x.key === pick.key) || r.rows.find(x => x.key === pick.key);
    let items = g?.items || [];
    const rawWait = rolledDrill && (!rawDt || rawDt.key !== pick.key || !rawDt.rows);
    if (rolledDrill && !rawWait) {
      const rr = customAggregate(e, { ...data, downtimes: rawDt.rows });
      const s2 = isCalc ? rr.partA : rr;
      items = ((s2?.rows || []).find(x => x.key === pick.key) || rr.rows.find(x => x.key === pick.key))?.items || [];
    }
    if (rawWait) items = [];
    const t = drillTable(e, items, { nowMs: ctx.prodAt || null, wfNowMs: ctx.now || null, defName: data.defName, statusLabel: (st) => tr(WF_STATUS[st]?.label || st) });
    const val = r.rows.find(x => x.key === pick.key)?.value;
    drill = (
      <Modal title={`${pick.label}`} sub={`${title} = ${fmt(val)} · ${tr(sourceOf(c.src)?.label || '')} · ${t.total} ${tr('รายการ')}`} width={860} closeOnBackdrop onClose={() => setPick(null)}>
        {isCalc && <div style={{ ...muted, marginBottom: 6 }}>{tr('รายการของตัวชี้วัดตัวแรกในสูตร')} ({mLabel(e.calc?.a)})</div>}
        {rawWait && <div style={muted}>{tr('กำลังโหลดรายการ…')}</div>}
        {rolledDrill && rawDt?.err ? <div style={{ ...muted, color: 'var(--red)' }}>{tr('โหลดรายการไม่สำเร็จ')}: {rawDt.err}</div> : null}
        {rolledDrill && rawDt?.truncated ? <div style={{ ...muted, color: 'var(--amber)' }}>{tr('รายการเยอะเกินเพดาน — แสดงได้ไม่ครบ')}</div> : null}
        {rawWait ? null : !t.rows.length ? <div style={muted}>{tr('ไม่มีรายการ')}</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{t.cols.map(h => <th key={h} style={{ textAlign: 'left', padding: '4px 6px', fontSize: 11.5, color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(h)}</th>)}</tr></thead>
              <tbody>{t.rows.map((row, i) => (
                <tr key={i}>{row.map((v, j) => <td key={j} style={{ padding: '4px 6px', fontSize: 12.5, borderTop: '1px solid var(--border)', overflowWrap: 'anywhere' }}>{tr(String(v))}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {t.total > t.shown && <div style={{ ...muted, marginTop: 6 }}>{tr('แสดง')} {t.shown} {tr('รายการล่าสุด · ซ่อนอีก')} {t.total - t.shown} {tr('รายการ')}</div>}
      </Modal>
    );
  }
  return (
    <div>
      {crumbs}
      {head}
      {body}
      {actions}
      {notes.length > 0 && <div style={{ ...muted, marginTop: 6 }}>{notes.join(' · ')}</div>}
      {ctx.canExport && (r.rows.length > 0 || r.total != null) && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }} data-noexport>
          <button type="button" className="tbtn" style={chip} onClick={exportXlsx} title={tr('ตัวเลขชุดที่การ์ดนี้แสดงอยู่ (รวมตัวกรอง/ชั้นที่เจาะ)')}>⬇ Excel</button>
        </div>
      )}
      {drill}
    </div>
  );
}

/* 🌡️ Machine Parameter — ค่าล่าสุดต่อจุด + เส้นแนวโน้ม (สีต่อจุดคงที่ตามลำดับชื่อ) */
const SENSOR_SERIES = ['var(--accent2)', 'var(--blue)', 'var(--green)', 'var(--amber)', 'var(--blue-line)', 'var(--red)', 'var(--muted)'];
const hhmm = (ms) => new Date(ms).toLocaleTimeString(dateLocale(), { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
const dayLbl = (ms) => new Date(ms).toLocaleDateString(dateLocale(), { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
/* ระดับเทียบเกณฑ์ — นิ่งทุกสี (ไฟสถานะบนบอร์ด ไม่ใช่ downtime เปิดค้าง · UI §2.1) · ไม่ตั้งเกณฑ์ = ไม่ตัดสิน */
const LEVEL_COLOR = { ok: 'var(--green)', warn: 'var(--amber)', alarm: 'var(--red)' };
const LEVEL_TEXT = { ok: 'ในเกณฑ์', warn: 'เตือน', alarm: 'เกินเกณฑ์' };
function SensorBody({ c, ctx }) {
  const k = kindOf(c.kind, ctx.sensorKinds || []);
  const unit = k?.unit || '';
  const s = sensorSeries(c, { minuteRows: ctx.sensorMinute, dailyRows: ctx.sensorDaily, nowMs: ctx.sensorAt || Date.now() });
  const missing = (c.points || []).filter(p => !s.points.includes(p));
  const colorOf = (p) => SENSOR_SERIES[Math.max(0, s.points.indexOf(p)) % SENSOR_SERIES.length];
  const tick = s.mode === 'minute' ? hhmm : dayLbl;
  const winLbl = SENSOR_WINDOWS.find(w => w.key === (c.win || DEFAULT_SENSOR_WIN))?.label || '';
  const lim = sensorLimits(c), limOn = hasLimits(c);
  const gauge = c.chart === 'gauge' && s.mode === 'minute';
  const gMax = gauge ? gaugeMax(c, s.stat) : null;
  const marks = [{ key: 'w', v: lim.warnHi, color: LEVEL_COLOR.warn }, { key: 'h', v: lim.limHi, color: LEVEL_COLOR.alarm }, { key: 'l', v: lim.limLo, color: LEVEL_COLOR.alarm }];
  /* สีของค่าล่าสุด: ไม่มีค่าใหม่ = เทา (ห้ามตัดสินค่าเก่า) · ตั้งเกณฑ์ = สีตามระดับ · ไม่ตั้ง = สีเส้นของจุด */
  const tone = (x) => { const lv = x.stale ? null : sensorLevel(x.value, c); return { lv, color: x.stale ? 'var(--muted)' : lv ? LEVEL_COLOR[lv] : colorOf(x.point) }; };
  return (
    <div>
      {gauge && s.latest.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8, alignContent: 'start', marginBottom: 8 }}>
          {s.latest.map(x => { const t = tone(x); return (
            <div key={x.point} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '6px 8px', textAlign: 'center', minWidth: 0 }}>
              <div style={{ ...muted, overflowWrap: 'anywhere' }}>{x.point}</div>
              <SensorGauge value={x.value} max={gMax} color={t.color} unit={unit} marks={marks} />
              <div style={{ fontSize: 11, color: x.stale ? 'var(--amber)' : t.lv ? t.color : 'var(--muted)', fontWeight: t.lv ? 700 : 400 }}>
                {x.at == null ? tr('ไม่มีค่า') : x.stale ? `⚠️ ${tr('ไม่มีค่าใหม่')} ${x.staleMin} ${tr('นาที')}` : `${t.lv ? `● ${tr(LEVEL_TEXT[t.lv])} · ` : ''}${tr('ล่าสุด')} ${hhmm(x.at)}`}
              </div>
            </div>
          ); })}
        </div>
      )}
      {!gauge && s.mode === 'minute' && s.latest.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8, alignContent: 'start', marginBottom: 8 }}>
          {s.latest.map(x => { const t = tone(x); return (
            <div key={x.point} style={{ border: '1px solid var(--border)', borderLeft: `4px solid ${colorOf(x.point)}`, borderRadius: 8, padding: '6px 10px', minWidth: 0 }}>
              <div style={{ ...muted, overflowWrap: 'anywhere' }}>{x.point}</div>
              <div style={{ ...big, color: x.stale ? 'var(--muted)' : t.lv ? t.color : 'var(--text)' }}>{fmtSensor(x.value)} <span style={muted}>{unit}</span></div>
              <div style={{ fontSize: 11, color: x.stale ? 'var(--amber)' : t.lv ? t.color : 'var(--muted)', fontWeight: t.lv ? 700 : 400 }}>
                {x.at == null ? tr('ไม่มีค่า') : x.stale ? `⚠️ ${tr('ไม่มีค่าใหม่')} ${x.staleMin} ${tr('นาที')}` : `${t.lv ? `● ${tr(LEVEL_TEXT[t.lv])} · ` : ''}${tr('ล่าสุด')} ${hhmm(x.at)}`}
              </div>
            </div>
          ); })}
        </div>
      )}
      {s.mode === 'daily' && s.stat && (
        <div style={big}>{fmtSensor(s.stat.avg)} <span style={muted}>{unit} {tr('เฉลี่ยทั้งช่วง')}</span></div>
      )}
      {gauge ? null : s.chart.length > 0 ? (
        <ResponsiveContainer width="100%" height={ctx.chartH || 220}>
          <LineChart margin={CHART_MARGIN}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tick} tick={axisTick()} minTickGap={50} allowDuplicatedCategory={false} />
            <YAxis dataKey="v" width="auto" tick={axisTick()} tickFormatter={fmtAxis} domain={['auto', 'auto']} />
            <Tooltip {...tooltipProps()} labelFormatter={(v) => (s.mode === 'minute' ? `${dayLbl(v)} ${hhmm(v)}` : dayLbl(v))} formatter={(v) => `${fmtSensor(v)} ${unit}`} />
            {s.points.length > 1 && <Legend wrapperStyle={{ fontSize: 11.5 }} />}
            {/* เส้นละชุดข้อมูล — จุดต่างกันส่งคนละนาที รวมแถวเดียวกัน = เส้นขาดเป็นจุดๆ (07/12 ข้อมูลจริง HDF01) · null = ช่วงเงียบจริง */}
            {/* เส้นเกณฑ์ (เส้นประ) — extendDomain ให้เห็นเส้นแม้ค่าจริงยังไม่ถึง */}
            {marks.filter(m => m.v != null).map(m => (
              <ReferenceLine key={m.key} y={m.v} stroke={m.color} strokeDasharray="6 4" ifOverflow="extendDomain"
                label={{ value: `${tr(m.key === 'w' ? 'เตือน' : m.key === 'h' ? 'เกณฑ์บน' : 'เกณฑ์ล่าง')} ${fmtSensor(m.v)}`, position: 'insideTopRight', fill: m.color, fontSize: 11 }} />
            ))}
            {s.lines.map(l => <Line key={l.point} data={l.data} type="monotone" dataKey="v" name={l.point} stroke={colorOf(l.point)} dot={l.data.length < 3} strokeWidth={1.6} connectNulls={false} {...chartAnim()} />)}
          </LineChart>
        </ResponsiveContainer>
      ) : <div style={{ ...muted, padding: '8px 0' }}>{tr('ยังไม่มีข้อมูลในช่วงนี้')}</div>}
      <div style={{ ...muted, marginTop: 4 }}>
        {s.mode === 'minute' ? `${tr('รายนาที ย้อนหลัง')} ${tr(winLbl)} · ${tr('อัปเดตทุก 1 นาที')}` : tr('ค่าเฉลี่ยรายวัน (รวมทุกนาทีของวัน ÷ จำนวนนาที)')}
        {s.stat ? ` · ${tr('ต่ำสุด')} ${fmtSensor(s.stat.min)} · ${tr('สูงสุด')} ${fmtSensor(s.stat.max)}${unit ? ` ${unit}` : ''}` : ''}
        {!unit && k ? ` · ${tr('ชนิดนี้ยังไม่ได้ตั้งหน่วย')}` : ''}
        {!limOn ? ` · ${tr('ยังไม่ได้ตั้งเกณฑ์ (ไม่ตัดสินสี)')}` : ''}
        {c.chart === 'gauge' && s.mode !== 'minute' ? ` · ${tr('เกจใช้กับช่วงรายนาทีเท่านั้น — รายวันแสดงเป็นกราฟเส้น')}` : ''}
        {!k && ctx.sensorKinds ? ` · ${tr('ไม่พบชนิดนี้ในทะเบียน')}` : ''}
        {missing.length > 0 ? ` · ${tr('ไม่มีข้อมูลในช่วงนี้')}: ${missing.join(', ')}` : ''}
      </div>
    </div>
  );
}

/** ป้ายขอบเขตของการ์ดสร้างเอง (ตามแหล่งข้อมูล) */
function customScopeLabel(c, ctx) {
  const src = tr(sourceOf(c.src)?.label || '—');
  if (isProdSrc(c.src)) return `${src} · ${lineScopeLabel(c)}${c.shift ? ` · ${tr(c.shift === 'day' ? 'กะเช้า' : 'กะดึก')}` : ''}`;
  if (c.src === 'wf' || c.src === 'wf_open') return `${src} · ${c.def ? (ctx.defs.find(d => d.key === c.def)?.name || c.def) : tr('ทุกใบงานที่เห็น')}`;
  if (isSensorSrc(c.src)) { const k = kindOf(c.kind, ctx.sensorKinds || []); return `${src} · ${k ? tr(k.label) : (c.kind || '—')} · ${c.points?.length ? c.points.join(', ') : tr('ทุกจุด')}${c.src === 'sensor_live' ? ` · ${tr('ล่าสุด')} ${tr(liveWinOf(c).label)}` : ''}`; }
  if (c.src === 'kpi') { const d = (ctx.kpiDefs || []).find(x => x.id === c.kpi); return `${src} · ${c.kpi ? (d ? `${d.name}${d.scope_value ? ` · ${d.scope_value}` : ''}` : tr('ไม่พบ KPI ที่เลือก')) : tr('ทุก KPI ที่เห็น')}`; }
  if (c.src === 'store') return `${src} · ${c.stType ? tr(STOCK_TYPES.find(t => t.key === c.stType)?.label || c.stType) : tr('ทุกประเภท')}`;
  return src;
}

/* 🔎 15/12 เฟส A — ตัวกรองทั้งหน้า + กรองข้ามการ์ดของการ์ดใบนี้ (ctx ที่การ์ดเห็นจริง) + ป้ายบอกว่าการ์ดไหน "ไม่ขึ้นกับ" ตัวกรอง
   (ห้ามให้คนอ่านเข้าใจว่าการ์ดใบงาน/เซนเซอร์ถูกกรองตามไลน์ — ไม่มีมิตินั้น) */
function cardCtx(c, ctx) {
  const cross = ctx.sel ? crossApplies(c, ctx.sel) : false;
  if (cross !== true) return { cctx: ctx, cross };
  if (c.type === 'custom') return { cctx: { ...ctx, keep: keepOfSel(ctx.sel) }, cross };
  if (isProdCard(c)) return { cctx: { ...ctx, ...applySelToProd(ctx, ctx.sel, ctx.lines) }, cross };
  return { cctx: ctx, cross: false };
}
/* 📝 17/12 เฟส B ข้อ 13 — การ์ดข้อความ/รูป (ไม่มีข้อมูล · ไม่มีหัวการ์ดแบบการ์ดข้อมูล) */
function DecoBody({ c, designer, fill }) {
  if (c.type === 'text') {
    const px = TEXT_SIZES.find(x => x.key === c.size)?.px || 16;
    const empty = !c.title && !c.text;
    return (
      <div style={{ textAlign: ['center', 'right'].includes(c.align) ? c.align : 'left', minWidth: 0 }}>
        {c.title && <div style={{ fontWeight: 800, fontSize: px + 4, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{c.title}</div>}
        {c.text && <div style={{ fontSize: px, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--text2)', marginTop: c.title ? 4 : 0 }}>{c.text}</div>}
        {empty && designer && <div style={muted}>{tr('ยังไม่มีข้อความ — พิมพ์ในแผงตั้งค่าด้านขวา')}</div>}
      </div>
    );
  }
  if (c.type === 'image') {
    if (!okImg(c.src)) return designer ? <div style={{ ...muted, textAlign: 'center', padding: 16 }}>{tr('ยังไม่มีรูป — อัปโหลดในแผงตั้งค่าด้านขวา')}</div> : null;
    return (
      <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 4, height: fill ? '100%' : undefined, minHeight: 0 }}>
        <img src={c.src} alt={c.caption || c.title || tr('รูป')} draggable={false}
          style={{ width: '100%', height: fill ? '100%' : 'auto', maxHeight: fill ? undefined : 260, minHeight: 0, flex: fill ? 1 : undefined,
            objectFit: c.fit === 'cover' ? 'cover' : 'contain', borderRadius: 6, display: 'block' }} />
        {c.caption && <figcaption style={{ ...muted, textAlign: 'center', overflowWrap: 'anywhere' }}>{c.caption}</figcaption>}
      </figure>
    );
  }
  return null;
}
/* `span` = กว้างกี่ช่องในกริดที่วางอยู่ (default = ของการ์ดในกริด 12 ช่อง) · `mobile` = จอมือถือ (สูงตามเนื้อหา) */
function DashCard({ c, ctx: ctx0, err, selected, onClick, dragProps, span, mobile = false }) {
  const ref = useRef(null);
  const h = mobile ? null : cardH(c);
  const box = { ...card, gridColumn: `span ${span ?? cardSpan(c)}`, minWidth: 0, cursor: onClick ? 'pointer' : 'default',
    border: `1px solid ${err ? 'var(--red)' : selected ? 'var(--accent)' : 'var(--border)'}`, boxShadow: selected ? '0 0 0 1px var(--accent)' : undefined,
    ...(h ? { height: h, overflow: 'auto', boxSizing: 'border-box' } : null) };
  if (isDecoCard(c)) {
    return (
      <div {...dragProps} onClick={onClick} ref={ref} style={{ ...box, ...(h && c.type === 'image' ? { display: 'flex', flexDirection: 'column', overflow: 'hidden' } : null) }}>
        <DecoBody c={c} designer={!!ctx0.designer} fill={!!h} />
      </div>
    );
  }
  const { cctx: ctxX, cross } = cardCtx(c, ctx0);
  const ctx = h ? { ...ctxX, chartH: chartHOf(h) } : ctxX;
  const m = cardMeta(c.type);
  const prod = isProdCard(c);
  const sensor = isSensorCard(c);
  const sKind = sensor ? kindOf(c.kind, ctx.sensorKinds || []) : null;
  const defName = c.type === 'custom' ? customScopeLabel(c, ctx)
    : sensor ? `${sKind ? tr(sKind.label) : (c.kind || '—')} · ${c.points?.length ? c.points.join(', ') : tr('ทุกจุด')}`
    : prod ? lineScopeLabel(c) : c.def ? (ctx.defs.find(d => d.key === c.def)?.name || c.def) : tr('ทุกใบงานที่เห็น');
  const cusErr = c.type === 'custom' ? customLoadErr(c, ctx) : null;
  const tags = [
    ctx.page?.active && !cardFollowsPage(c) ? { t: tr('ไม่ขึ้นกับตัวกรองหน้า'), tip: tr('การ์ดนี้ไม่มีไลน์/กะ — ตัวกรองส่วนงาน/ไลน์/กะของหน้าไม่มีผล') } : null,
    ctx.sel && cross === false ? { t: tr('ไม่ขึ้นกับตัวเลือก'), tip: `${tr('การ์ดนี้ไม่มีมิติ')} "${tr(CUSTOM_DIMS[ctx.sel.dim]?.label || ctx.sel.dim)}" — ${tr('ไม่ถูกกรองตามที่เลือก')}` } : null,
    ctx.sel && cross === true ? { t: `${tr('กรองตาม')}: ${ctx.sel.label}`, tip: tr('กรองตามแท่งที่เลือกในการ์ดอื่น'), on: true } : null,
  ].filter(Boolean);
  const title = c.title || tr(m?.label || '?');
  const savePng = async (ev) => {
    ev.stopPropagation();
    try { await exportPng(ref.current, title, getComputedStyle(ref.current).backgroundColor || getComputedStyle(document.body).backgroundColor); }
    catch (e) { toast.error(`${tr('บันทึกรูปไม่สำเร็จ')}: ${e?.message || e}`); }
  };
  const badge = sensor ? (isMinuteWin(c) ? `${tr('ล่าสุด')} ${tr(SENSOR_WINDOWS.find(w => w.key === (c.win || DEFAULT_SENSOR_WIN))?.label || '')}` : tr('ตามช่วงที่เลือก'))
    : c.type === 'custom' && isNowSrc(c.src) ? tr('ณ ตอนนี้')
    : m?.range ? tr('ตามช่วงที่เลือก') : tr('ณ ตอนนี้');
  return (
    <div {...dragProps} onClick={onClick} ref={ref} style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>{m?.icon} {title}</div>
          <div style={muted}>{defName}</div>
          {tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}>
              {tags.map(x => <span key={x.t} title={x.tip} style={{ fontSize: 11, fontWeight: 700, padding: '1px 7px', borderRadius: 999, overflowWrap: 'anywhere',
                color: x.on ? 'var(--accent)' : 'var(--muted)', border: `1px ${x.on ? 'solid' : 'dashed'} ${x.on ? 'var(--accent)' : 'var(--border2)'}` }}>{x.t}</span>)}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap', color: 'var(--muted)', border: '1px solid var(--border2)' }}>
            {badge}
          </span>
          {ctx.canExport && <button type="button" className="tbtn" style={chip} onClick={savePng} title={tr('บันทึกการ์ดนี้เป็นรูป PNG')} aria-label={tr('บันทึกเป็นรูป')} data-noexport>🖼</button>}
        </div>
      </div>
      {err ? <div style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700 }}>⚠️ {tr(err)}</div>
        : sensor && ctx.sensorErr ? <div style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700 }}>⚠️ {tr('โหลดค่าเซนเซอร์ไม่ได้ — ตัวเลขยังเชื่อไม่ได้')}: {String(ctx.sensorErr)}</div>
        : cusErr?.noPerm ? <div style={{ ...muted, padding: '8px 0' }}>{tr(cusErr.what)}</div>
        : cusErr ? <div style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700 }}>⚠️ {tr(cusErr.what)} — {tr('ตัวเลขยังเชื่อไม่ได้')}: {String(cusErr.err)}</div>
        : prod && ctx.prodErr ? <div style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700 }}>⚠️ {tr('โหลดข้อมูลผลิตไม่ได้ — ตัวเลขยังเชื่อไม่ได้')}: {String(ctx.prodErr)}</div>
        : <CardBody c={c} ctx={ctx} />}
    </div>
  );
}

/* ── ตัวจัดหน้า (คอมเท่านั้น) ───────────────────────────────────────────────────────────── */
/* 🧱 17/12 เฟส B — ผัง 12 ช่อง + ลากมุมขวาล่างปรับกว้าง/สูง (ข้อ 12) · หลายหน้า (ข้อ 11) · การ์ดข้อความ/รูป (ข้อ 13) · ธีม (ข้อ 14)
   · แชร์รายคน (ข้อ 15) · จัดหน้ามือถือแยก (ข้อ 16) · ค่าตัวกรองตั้งต้น/ชุดตัวกรอง (ข้อ 10 — จัดการที่นี่ · บันทึกชุดใหม่ที่หน้าดู ที่เห็นตัวกรองครบ)
   การ์ดเก็บเป็นลิสต์รวมทุกหน้า · ตัวจัดหน้าทำงานกับการ์ดของหน้าที่เปิด (เลือกการ์ดด้วย id ไม่ใช่ลำดับ) */
const GAP = 10;
/* 📱 22/12 รอบ 2 (user ส่งรูป "มือถือที่ไหนยาวขนาดนี้ เอาจำลองล็อกไว้แบบ 17 Pro Max · ที่เหลือเลื่อนลงเหมือนของจริง ·
   ข้างๆ เป็น tablet ได้ · คอมทำให้มีขอบสวยๆ เหมือนคอมจริง") — ขนาดจอเป็น CSS px ของเครื่องจริง ห้ามยืดตามเนื้อหา
   · โทรศัพท์ = iPhone 17 Pro Max 440×956 · แท็บเล็ต = iPad 11″ แนวตั้ง 820×1180 → **กว้างเกิน 768 = ระบบใช้ผังหน้าคอม**
     (`useIsMobile` 768) ⇒ แท็บเล็ตวาดผังหน้าคอม ดูอย่างเดียว ย่อด้วย transform ให้พอดีช่อง (กราฟวัดขนาดก่อนย่อ = ตรงของจริง) */
const PHONE = { w: 440, h: 956, label: 'iPhone 17 Pro Max' };
const TABLET = { w: 820, h: 1180, label: 'iPad 11″ แนวตั้ง' };
const BEZEL = 12;
function useBoxWidth() {
  const [w, setW] = useState(0);
  const ro = useRef(null);
  // callback ref — กล่องโผล่ตอนสลับไปโหมดมือถือ (ไม่ใช่ตอน mount) ⇒ ผูก/ถอดตัววัดตามกล่องจริง
  const ref = useCallback((el) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    ro.current = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.current.observe(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);
  return [ref, w];
}
/** กรอบเครื่อง: จอขนาดคงที่ เลื่อนในจอเหมือนเครื่องจริง · scale < 1 = ย่อทั้งเครื่อง (แท็บเล็ต) */
function DeviceFrame({ dev, scale = 1, radius, label, children }) {
  const ow = dev.w + 2 * BEZEL, oh = dev.h + 2 * BEZEL;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
      <div style={{ ...muted, fontWeight: 700 }}>{label}</div>
      <div style={{ width: ow * scale, height: oh * scale, position: 'relative' }}>
        <div aria-label={label} style={{ width: ow, height: oh, transform: scale === 1 ? undefined : `scale(${scale})`, transformOrigin: 'top left',
          boxSizing: 'border-box', border: `${BEZEL}px solid var(--border2)`, borderRadius: radius, background: 'var(--bg)', boxShadow: 'var(--shadow-sm)', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', width: dev === PHONE ? 110 : 8, height: dev === PHONE ? 30 : 8,
            borderRadius: 20, background: 'var(--border2)', zIndex: 2 }} />
          <div style={{ width: '100%', height: '100%', overflowY: 'auto', overflowX: 'hidden', boxSizing: 'border-box', padding: dev === PHONE ? '48px 10px 20px' : '28px 12px 20px' }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function Designer({ draft, setDraft, ctx, sections, onSave, onCancel, onDelete, saving, page, setPage, schemaB, userNames, onUserName }) {
  const [selId, setSelId] = useState(draft.cards[0]?.id || null);
  const [drag, setDrag] = useState(null);   // { kind:'new', type } | { kind:'move', from }
  const [over, setOver] = useState(null);
  const [layoutView, setLayoutView] = useState('desktop');   // 'desktop' | 'mobile'
  const [imgBusy, setImgBusy] = useState(false);
  const gridEl = useRef(null);
  const [devRef, devW] = useBoxWidth();
  const st = normSettings(draft.settings);
  const pages = schemaB ? st.pages : [];
  const pg = activePage(pages, page);
  const all = draft.cards;
  const cards = cardsOfPage(all, pages, pg);
  const setAll = (fn) => setDraft(d => ({ ...d, cards: typeof fn === 'function' ? fn(d.cards) : fn }));
  const setSettings = (fn) => setDraft(d => ({ ...d, settings: fn(d.settings || {}) }));
  const versionOf = (k) => ctx.versions[ctx.defs.find(d => d.key === k)?.current_version_id] || null;
  const add = (type, at = cards.length) => { const c0 = newCard(type); if (!c0) return; const c = onPage(c0, pages, pg); setAll(a => insertInPage(a, cards, at, c)); setSelId(c.id); };
  const move = (from, to) => setAll(a => reorderWithin(a, moveItem(cards, from, to)));
  const endDrag = () => { setDrag(null); setOver(null); };
  const drop = (at) => { if (drag?.kind === 'new') add(drag.type, at); else if (drag?.kind === 'move') move(drag.from, at); endDrag(); };
  const startDrag = (e, d) => { e.dataTransfer.setData(DT, '1'); e.dataTransfer.effectAllowed = d.kind === 'new' ? 'copy' : 'move'; setDrag(d); };
  const sel = cards.findIndex(c => c.id === selId);
  const cur = sel >= 0 ? cards[sel] : null;
  const dctx = { ...ctx, noDrill: true, designer: true };   // ในตัวจัดหน้า กดการ์ด = เลือกการ์ด (ไม่เปิดรายการข้างใน)
  const upCard = (patch) => setAll(a => a.map(c => (c.id === selId ? { ...c, ...patch } : c)));
  const setCardFn = (fn) => setAll(a => a.map(c => (c.id === selId ? fn(c) : c)));
  const remove = () => { const next = cards[sel + 1] || cards[sel - 1] || null; setAll(a => a.filter(c => c.id !== selId)); setSelId(next?.id || null); };
  const toggle = (key, v) => setDraft(d => ({ ...d, [key]: d[key].includes(v) ? d[key].filter(x => x !== v) : [...d[key], v] }));
  const label = { fontSize: 12, fontWeight: 700, color: 'var(--text2)', margin: '8px 0 4px' };
  /* ข้อ 12 ลากมุม — คิดช่องจากความกว้างกริดจริง · สูงเริ่มจากความสูงที่เห็นอยู่ (การ์ดยังไม่ตั้งสูง) */
  const startResize = (e, c) => {
    e.preventDefault(); e.stopPropagation();
    const g = gridEl.current;
    const wrap = e.currentTarget.parentElement;
    if (!g || !wrap) return;
    const colW = (g.clientWidth - GAP * (GRID_COLS - 1)) / GRID_COLS;
    const span = cardSpan(c), h0 = cardH(c) || wrap.offsetHeight, x0 = e.clientX, y0 = e.clientY;
    setSelId(c.id);
    const mv = (ev) => { const r = resizeTo({ span, h: h0, dx: ev.clientX - x0, dy: ev.clientY - y0, colW, gap: GAP }); setAll(a => a.map(x => (x.id === c.id ? withH(withSpan(x, r.cw), r.h) : x))); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  /* ข้อ 11 หน้า */
  const newPage = () => { const r = addPage(draft.settings || {}); setSettings(() => r.settings); setPage(r.id); };
  const delPage = async () => {
    const n = cards.length;
    if (!await askConfirm({ title: tr('ลบหน้านี้?'), message: `${pages.find(p => p.id === pg)?.name || ''} — ${n ? `${tr('การ์ดในหน้านี้')} ${n} ${tr('ใบจะถูกลบด้วย')}` : tr('หน้านี้ไม่มีการ์ด')} (${tr('มีผลเมื่อกดบันทึก')})`, okLabel: tr('ลบหน้า') })) return;
    const r = removePage(draft.settings || {}, all, pg);
    setDraft(d => ({ ...d, settings: r.settings, cards: r.cards }));
    setPage(normSettings(r.settings).pages[0]?.id || '');
  };
  /* ข้อ 13 รูป — ย่อเป็น PNG ≤ 600px (ตัวย่อโลโก้กลาง) แล้วเก็บเป็น data URL ในผัง */
  const pickImage = async (raw) => {
    const file = await acceptImageFile(raw, { allowGif: false });   // ด่านรับรูปกลาง (HEIC/ไฟล์ไม่ใช่รูป = toast บอกเหตุผลให้แล้ว)
    if (!file) return;
    setImgBusy(true);
    try {
      const { blob } = await compressLogoImage(file);
      const url = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => bad(fr.error); fr.readAsDataURL(blob); });
      if (!okImg(url)) throw new Error(tr('อ่านรูปไม่ได้'));
      if (url.length > IMG_MAX_CHARS) throw new Error(tr('รูปใหญ่เกินหลังย่อ — ลองรูปที่เล็กลง/ภาพเรียบกว่านี้'));
      upCard({ src: url });
    } catch (err) { toast.error(`${tr('ใส่รูปไม่สำเร็จ')}: ${err?.message || err}`); }
    setImgBusy(false);
  };
  const shareUsers = draft.share_users || [];
  const mobileList = mobileOrdered(cards, st.mobile);
  const hiddenM = new Set(st.mobile.hidden);

  return (
    <div>
      {!schemaB && (
        <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>
          ⚠️ {tr('ฐานข้อมูลยังไม่ได้อัปเดตสำหรับแดชบอร์ดเฟส B — หลายหน้า · ธีม · ค่าตัวกรองตั้งต้น/ชุดตัวกรอง · จัดหน้ามือถือ · แชร์รายคน ยังบันทึกไม่ได้ (การ์ด ขนาด ข้อความ รูป บันทึกได้)')}
        </div>
      )}
      <div style={{ ...card, marginBottom: 12, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
        <div>
          <div style={label}>{tr('ชื่อแดชบอร์ด')} *</div>
          <input value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} style={inp} placeholder={tr('เช่น ภาพรวมใบ 4M ส่วนงาน PD3')} />
          <div style={label}>{tr('คำอธิบาย')}</div>
          <input value={draft.description} onChange={e => setDraft(d => ({ ...d, description: e.target.value }))} style={inp} />
          {schemaB && (
            <>
              <div style={label}>{tr('ธีมสี')}</div>
              <Segmented value={st.theme} onChange={(v) => setSettings(s => ({ ...s, theme: v }))} label={tr('ธีมสี')}
                options={DASH_THEMES.map(t => ({ value: t.key, label: tr(t.label) }))} />
              <div style={{ ...muted, marginTop: 3 }}>{tr('เปลี่ยนสีหลักและชุดสีกราฟของแดชบอร์ดนี้ (ใช้สีของระบบ · สีเขียว/แดงที่บอกถึงเป้า/ไม่ถึงเป้าไม่เปลี่ยน)')}</div>
              <div style={label}>{tr('ค่าตัวกรองตั้งต้น (ตอนเปิดแดชบอร์ด)')}</div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
                <span>{tr(paramsText(st.defaults || {}, { pages, shiftLabel: (k) => tr(PAGE_SHIFTS.find(x => x.key === k)?.label || k), scaleLabel: (k) => tr(scaleOf(k)?.short || k) }))}</span>
                {st.defaults && <button type="button" className="tbtn" style={chip} onClick={() => setSettings(s => setDefaults(s, {}))}>✕ {tr('ล้างค่าตั้งต้น')}</button>}
              </div>
              <div style={label}>{tr('ชุดตัวกรองที่บันทึกไว้')}</div>
              {!st.bookmarks.length && <div style={muted}>{tr('ยังไม่มี')}</div>}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {st.bookmarks.map(b => (
                  <span key={b.id} style={{ ...chip, cursor: 'default', display: 'inline-flex', gap: 6, alignItems: 'center' }}
                    title={tr(paramsText(b.params, { pages, shiftLabel: (k) => tr(PAGE_SHIFTS.find(x => x.key === k)?.label || k), scaleLabel: (k) => tr(scaleOf(k)?.short || k) }))}>
                    {b.name}
                    <button type="button" className="tbtn" style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}
                      onClick={() => setSettings(s => removeBookmark(s, b.id))} aria-label={`${tr('ลบชุด')} ${b.name}`}>✕</button>
                  </span>
                ))}
              </div>
              <div style={{ ...muted, marginTop: 3 }}>{tr('ตั้งค่าตั้งต้น/บันทึกชุดใหม่ที่หน้าดูแดชบอร์ด: เลือกตัวกรองให้ครบ แล้วใช้ช่อง "ชุดตัวกรอง"')}</div>
            </>
          )}
        </div>
        <div>
          <div style={label}>{tr('แชร์ให้กลุ่มผู้ใช้ (role)')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {ROLE_OPTIONS.filter(r => r.value !== 'display').map(r => (
              <label key={r.value} style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
                <input type="checkbox" checked={draft.share_roles.includes(r.value)} onChange={() => toggle('share_roles', r.value)} />{roleLabel(r.value)}
              </label>
            ))}
          </div>
          <div style={label}>{tr('แชร์ให้ส่วนงาน (ตามส่วนงานบ้านของบัญชี)')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[...new Set([...sections, ...draft.share_sections])].map(s => (
              <label key={s} style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
                <input type="checkbox" checked={draft.share_sections.includes(s)} onChange={() => toggle('share_sections', s)} />{s}
              </label>
            ))}
          </div>
          {schemaB && (
            <>
              <div style={label}>{tr('แชร์ให้รายคน')}</div>
              <PersonSelect value="" allowFree={false} scan={false} placeholder={tr('ค้นชื่อคนที่จะแชร์ให้…')}
                onChange={(p) => { if (!p?.uid || shareUsers.includes(p.uid)) return; onUserName(p.uid, p.name); setDraft(d => ({ ...d, share_users: [...(d.share_users || []), p.uid] })); }} />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {shareUsers.map(u => (
                  <span key={u} style={{ ...chip, cursor: 'default', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    {userNames[u] || tr('ไม่ทราบชื่อ')}
                    <button type="button" className="tbtn" style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}
                      onClick={() => setDraft(d => ({ ...d, share_users: (d.share_users || []).filter(x => x !== u) }))} aria-label={`${tr('เลิกแชร์')} ${userNames[u] || ''}`}>✕</button>
                  </span>
                ))}
              </div>
            </>
          )}
          <div style={{ ...muted, marginTop: 6 }}>{tr('แชร์ = ให้เห็นผังการ์ด · ตัวเลขในการ์ดยังนับเฉพาะใบที่คนดูมีสิทธิ์เห็นเอง')}</div>
        </div>
      </div>

      {/* ข้อ 11 หน้า + ข้อ 16 มุมมองคอม/มือถือ */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        {pages.length > 0 && <Segmented value={pg} onChange={setPage} label={tr('หน้า')} options={pages.map(p => ({ value: p.id, label: p.name }))} />}
        {schemaB && <button type="button" className="tbtn" style={chip} onClick={newPage}>+ {tr('เพิ่มหน้า')}</button>}
        {pages.length > 0 && (
          <input value={pages.find(p => p.id === pg)?.name || ''} onChange={e => setSettings(s => renamePage(s, pg, e.target.value))}
            style={{ ...inp, width: 160 }} aria-label={tr('ชื่อหน้า')} placeholder={tr('ชื่อหน้า')} />
        )}
        {pages.length > 1 && <button type="button" className="tbtn" style={{ ...chip, color: 'var(--red)' }} onClick={delPage}>{tr('ลบหน้านี้')}</button>}
        {schemaB && (
          <span style={{ marginLeft: 'auto' }}>
            <Segmented value={layoutView} onChange={setLayoutView} label={tr('จัดหน้าสำหรับ')}
              options={[{ value: 'desktop', label: tr('หน้าคอม') }, { value: 'mobile', label: tr('หน้ามือถือ') }]} />
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '210px minmax(0, 1fr) 270px', gap: 12, alignItems: 'start' }}>
        {/* ซ้าย = กล่องการ์ด */}
        <div style={{ ...card, position: 'sticky', top: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6 }}>{tr('🧰 คลังการ์ด')}</div>
          <div style={{ ...muted, marginBottom: 8 }}>{tr('ลากไปวาง หรือคลิกเพื่อเพิ่มท้าย')}</div>
          {LIBRARY_CARDS.map(m => (
            <div key={m.type} draggable onDragStart={(e) => startDrag(e, { kind: 'new', type: m.type })} onDragEnd={endDrag}
              onClick={() => add(m.type)} title={tr(m.hint)}
              style={{ padding: '7px 9px', marginBottom: 6, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg2)', cursor: 'grab', fontSize: 12.5, fontWeight: 700 }}>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Icon glyph={m.icon} size={14} />{tr(m.label)}</span>
              <div style={{ ...muted, fontWeight: 400 }}>{tr(m.hint)}</div>
            </div>
          ))}
        </div>

        {/* กลาง = ผืนงานจริง (ข้อมูลจริง) */}
        {layoutView === 'mobile' ? (() => {
          const phoneW = PHONE.w + 2 * BEZEL, gapX = 20;
          const tabW = TABLET.w + 2 * BEZEL, tabH = TABLET.h + 2 * BEZEL, phoneH = PHONE.h + 2 * BEZEL;
          const tScale = Math.min(1, phoneH / tabH, (devW - phoneW - gapX) / tabW);
          const showTab = devW > 0 && tScale >= 0.45;   // ช่องแคบจนแท็บเล็ตอ่านไม่ออก = ไม่วาด (เขียนบอกข้างล่าง)
          return (
          <div ref={devRef} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div style={{ ...muted, textAlign: 'center' }}>{tr('ลำดับบนมือถือ — ใช้ลูกศรเรียง · ติ๊กซ่อนการ์ดที่ไม่ต้องการบนมือถือ · จอขนาดจริงของเครื่อง เลื่อนลงในจอเหมือนของจริง')}</div>
            <div style={{ display: 'flex', gap: gapX, alignItems: 'flex-start', justifyContent: 'center', width: '100%' }}>
            <DeviceFrame dev={PHONE} radius={56} label={`${PHONE.label} · ${PHONE.w}×${PHONE.h}`}>
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, alignContent: 'start', ...themeVars(st.theme) }}>
              {!mobileList.length && <div style={{ ...muted, textAlign: 'center', padding: 40 }}>{tr('หน้านี้ยังไม่มีการ์ด')}</div>}
              {mobileList.map((c, i) => (
                <div key={c.id} style={{ minWidth: 0, opacity: hiddenM.has(c.id) ? 0.45 : 1 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4, fontSize: 12 }}>
                    <ReorderButtons index={i} total={mobileList.length} label={c.title || tr('การ์ด')} onMove={(d) => setSettings(s => ({ ...s, mobile: mobileMove(normSettings(s).mobile, cards, i, i + d) }))} />
                    <label style={{ display: 'flex', gap: 5, alignItems: 'center', marginLeft: 'auto' }}>
                      <input type="checkbox" checked={hiddenM.has(c.id)} onChange={() => setSettings(s => ({ ...s, mobile: mobileToggleHidden(normSettings(s).mobile, c.id) }))} />{tr('ซ่อนบนมือถือ')}
                    </label>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
                    <DashCard c={c} span={1} mobile ctx={dctx} err={cardError(c, ctx.defs, versionOf)} selected={c.id === selId} onClick={() => setSelId(c.id)} />
                  </div>
                </div>
              ))}
            </div>
            </DeviceFrame>
            {showTab && (
              <DeviceFrame dev={TABLET} scale={tScale} radius={36} label={`${TABLET.label} · ${TABLET.w}×${TABLET.h} · ${tr('ใช้ผังหน้าคอม (ดูอย่างเดียว)')}${tScale < 1 ? ` · ${tr('ย่อ')} ${Math.round(tScale * 100)}%` : ''}`}>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`, gap: GAP, alignContent: 'start', ...themeVars(st.theme) }}>
                  {!cards.length && <div style={{ ...muted, gridColumn: '1 / -1', textAlign: 'center', padding: 40 }}>{tr('หน้านี้ยังไม่มีการ์ด')}</div>}
                  {cards.map(c => (
                    <div key={c.id} style={{ gridColumn: `span ${cardSpan(c)}`, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
                      <DashCard c={c} span={1} ctx={dctx} err={cardError(c, ctx.defs, versionOf)} selected={c.id === selId} onClick={() => setSelId(c.id)} />
                    </div>
                  ))}
                </div>
              </DeviceFrame>
            )}
            </div>
            {devW > 0 && !showTab && <div style={muted}>{tr('ช่องกลางแคบเกินไปสำหรับตัวอย่างแท็บเล็ต — ขยายหน้าต่างเพื่อดู')}</div>}
          </div>
          );
        })() : (
          /* 🖥 22/12 user "คอมทำให้มีขอบสวยๆ เหมือนคอมจริง" — กรอบจอ + ขาตั้ง (ผืนงานข้างในเหมือนเดิม: ลากวาง/ปรับขนาดได้) */
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
          <div aria-label={tr('ตัวอย่างจอคอม')} style={{ width: '100%', boxSizing: 'border-box', border: `${BEZEL}px solid var(--border2)`, borderBottomWidth: 26,
            borderRadius: 16, background: 'var(--bg)', boxShadow: 'var(--shadow-sm)', position: 'relative' }}>
            <div style={{ position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)', width: 6, height: 6, borderRadius: 3, background: 'var(--bg3)' }} />
          <div onDragOver={(e) => { if (drag) { e.preventDefault(); if (over == null) setOver(cards.length); } }} onDrop={(e) => { e.preventDefault(); drop(over ?? cards.length); }}
            style={{ minHeight: 260, padding: 8, borderRadius: 10, border: `1px dashed ${drag ? 'var(--accent)' : 'var(--border2)'}` }}>
            {!cards.length && <div style={{ ...muted, textAlign: 'center', padding: 40 }}>{tr('ลากการ์ดจากคลังมาวางที่นี่')}</div>}
            <div ref={gridEl} style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`, gap: GAP, alignContent: 'start', ...themeVars(st.theme) }}>
              {cards.map((c, i) => (
                <div key={c.id} style={{ gridColumn: `span ${cardSpan(c)}`, minWidth: 0, display: 'flex', gap: 4, position: 'relative' }}>
                  <div style={{ width: 4, borderRadius: 2, background: drag && over === i ? 'var(--accent)' : 'transparent', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
                    <DashCard c={c} span={1} ctx={dctx} err={cardError(c, ctx.defs, versionOf)} selected={c.id === selId} onClick={() => setSelId(c.id)}
                      dragProps={{
                        draggable: true, onDragStart: (e) => startDrag(e, { kind: 'move', from: i }), onDragEnd: endDrag,
                        onDragOver: (e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); const at = e.clientX < r.left + r.width / 2 ? i : i + 1; if (over !== at) setOver(at); },
                        onDrop: (e) => { e.preventDefault(); e.stopPropagation(); drop(over ?? i); },
                      }} />
                  </div>
                  {i === cards.length - 1 && <div style={{ width: 4, borderRadius: 2, background: drag && over === cards.length ? 'var(--accent)' : 'transparent', flexShrink: 0 }} />}
                  <div role="separator" aria-label={tr('ลากเพื่อปรับกว้าง/สูง')} title={tr('ลากเพื่อปรับกว้าง/สูง')} onPointerDown={(e) => startResize(e, c)}
                    style={{ position: 'absolute', right: i === cards.length - 1 ? 10 : 2, bottom: 2, width: 16, height: 16, cursor: 'nwse-resize', touchAction: 'none',
                      borderRight: '3px solid var(--muted)', borderBottom: '3px solid var(--muted)', borderRadius: '0 0 6px 0', opacity: c.id === selId ? 1 : 0.5 }} />
                </div>
              ))}
            </div>
          </div>
          </div>
          <div style={{ width: 70, height: 34, background: 'var(--border2)', clipPath: 'polygon(18% 0, 82% 0, 100% 100%, 0 100%)' }} />
          <div style={{ width: 240, maxWidth: '60%', height: 8, borderRadius: '6px 6px 2px 2px', background: 'var(--border2)' }} />
          </div>
        )}

        {/* ขวา = ตั้งค่าการ์ดที่เลือก */}
        <div className="seg-wrap" style={{ ...card, position: 'sticky', top: 8 }}>
          {!cur ? <div style={muted}>{tr('เลือกการ์ดบนผืนงานเพื่อตั้งค่า')}</div> : (
            <div>
              <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}><Icon glyph={cardMeta(cur.type)?.icon} size={14} />{tr(cardMeta(cur.type)?.label || '')}</div>
              <div style={label}>{tr('หัวการ์ด (เว้นว่าง = ใช้ชื่อชนิด)')}</div>
              <input value={cur.title || ''} onChange={e => upCard({ title: e.target.value })} style={inp} />
              {isDecoCard(cur) ? (
                cur.type === 'text' ? (
                  <>
                    <div style={label}>{tr('ข้อความ')}</div>
                    <textarea value={cur.text || ''} onChange={e => upCard({ text: e.target.value })} rows={5} style={{ ...inp, resize: 'vertical' }} aria-label={tr('ข้อความ')} placeholder={tr('คำอธิบาย / หมายเหตุ (ขึ้นบรรทัดใหม่ได้)')} />
                    <div style={label}>{tr('ขนาดตัวอักษร')}</div>
                    <Segmented value={cur.size || 'm'} onChange={(v) => upCard({ size: v })} label={tr('ขนาดตัวอักษร')} options={TEXT_SIZES.map(x => ({ value: x.key, label: tr(x.label) }))} />
                    <div style={label}>{tr('จัดวาง')}</div>
                    <Segmented value={cur.align || 'left'} onChange={(v) => upCard({ align: v })} label={tr('จัดวาง')}
                      options={[{ value: 'left', label: tr('ชิดซ้าย') }, { value: 'center', label: tr('กึ่งกลาง') }, { value: 'right', label: tr('ชิดขวา') }]} />
                  </>
                ) : (
                  <>
                    <div style={label}>{tr('รูป / โลโก้')}</div>
                    <input type="file" accept="image/*" disabled={imgBusy} onChange={e => { pickImage(e.target.files?.[0]); e.target.value = ''; }} aria-label={tr('เลือกรูป')} style={{ fontSize: 12, maxWidth: '100%' }} />
                    {imgBusy && <div style={muted}>{tr('กำลังย่อรูป...')}</div>}
                    {okImg(cur.src) && <button type="button" style={{ ...ghost, color: 'var(--red)', marginTop: 6 }} onClick={() => upCard({ src: '' })}>{tr('✕ เอารูปออก')}</button>}
                    <div style={{ ...muted, marginTop: 3 }}>{tr('ไฟล์รูป (รวมรูปจาก iPhone) · ระบบย่อให้ไม่เกิน 600px ก่อนเก็บในผัง')}</div>
                    <div style={label}>{tr('การวางรูป')}</div>
                    <Segmented value={cur.fit || 'contain'} onChange={(v) => upCard({ fit: v })} label={tr('การวางรูป')} options={IMAGE_FITS.map(x => ({ value: x.key, label: tr(x.label) }))} />
                    <div style={label}>{tr('คำบรรยายใต้รูป (ไม่บังคับ)')}</div>
                    <input value={cur.caption || ''} onChange={e => upCard({ caption: e.target.value })} style={inp} aria-label={tr('คำบรรยายใต้รูป')} />
                  </>
                )
              ) : cur.type === 'custom' ? (() => {
                const src = sourceOf(cur.src) || CUSTOM_SOURCES[0];
                const setC = (patch) => upCard(normalizeCustom({ ...cur, ...patch }));
                const charts = chartsFor(cur);
                const calc = cur.calc || {};
                const setCalc = (patch) => setC({ calc: { ...calc, ...patch } });
                const ms = calcMeasuresOf(src.key);
                /* KPI ให้เลือก = ตัวที่มีค่ากรอกไว้ (โหลดมาแล้ว) + ตัวที่การ์ดเลือกอยู่ */
                const withVal = new Set((ctx.kpiEntries || []).map(e => e.kpi_id));
                const kpiOpts = (ctx.kpiDefs || []).filter(d => withVal.has(d.id) || d.id === cur.kpi)
                  .sort((a, b) => String(a.scope_value || '').localeCompare(String(b.scope_value || ''), 'th') || String(a.name).localeCompare(String(b.name), 'th'));
                return (
                  <>
                    <div style={label}>{tr('① แหล่งข้อมูล (Data source)')}</div>
                    <select value={src.key} onChange={e => setC({ src: e.target.value })} style={inp} aria-label={tr('แหล่งข้อมูล')}>
                      {CUSTOM_SOURCES.map(x => {
                        const ok = canSeeSource(x.key, ctx.canPage);   // เปิดหน้าเจ้าของข้อมูลไม่ได้ = เลือกไม่ได้ (การ์ดเดิมที่เลือกไว้ยังเห็นค่าเดิม)
                        return <option key={x.key} value={x.key} disabled={!ok && x.key !== src.key}>{tr(x.label)}{ok ? '' : ` (${tr('ไม่มีสิทธิ์')})`}</option>;
                      })}
                    </select>
                    <div style={{ ...muted, marginTop: 3 }}>{tr(src.hint)}</div>
                    {src.page && <div style={muted}>{tr('ผู้ดูที่เปิดหน้าเจ้าของข้อมูลไม่ได้จะไม่เห็นตัวเลขการ์ดนี้ · ตัดขอบเขตไลน์เหมือนหน้าเจ้าของ')}</div>}
                    {src.prod && (
                      <>
                        <div style={label}>{tr('ไลน์ (เว้นว่าง = ทุกไลน์ผลิต)')}</div>
                        <LineScopeSelect lines={ctx.lines} section={cur.sec || ''} line={cur.line || ''} width="100%"
                          onChange={(sec, line, info) => upCard({ sec: sec || '', line: line || '', lines: (sec || line) ? (info?.lines || []) : [] })} />
                        <div style={label}>{tr('กะ')}</div>
                        <Segmented value={cur.shift || ''} onChange={(v) => setC({ shift: v })} options={CUSTOM_SHIFTS.map(k => ({ value: k, label: k ? tr(k === 'day' ? 'กะเช้า' : 'กะดึก') : ALL.shift }))} label={tr('กะ')} />
                      </>
                    )}
                    {(src.key === 'wf' || src.key === 'wf_open') && (
                      <>
                        <div style={label}>{tr('ใบงาน')}</div>
                        <select value={cur.def || ''} onChange={e => upCard({ def: e.target.value, field: '' })} style={inp} aria-label={tr('ใบงาน')}>
                          <option value="">{tr('ทุกใบงานที่เห็น')}</option>
                          {ctx.defs.map(d => <option key={d.key} value={d.key}>{d.name}</option>)}
                        </select>
                      </>
                    )}
                    {isSensorSrc(src.key) && (
                      <>
                        <div style={label}>{tr('ชนิดข้อมูล')}</div>
                        <select value={cur.kind || ''} onChange={e => upCard({ kind: e.target.value, points: [] })} style={inp} aria-label={tr('ชนิดข้อมูล')}>
                          <option value="">{tr('— เลือกชนิด —')}</option>
                          {(ctx.sensorKinds || []).map(k => <option key={k.key} value={k.key}>{k.icon} {tr(k.label)}{k.unit ? ` (${k.unit})` : ''}</option>)}
                        </select>
                        {ctx.sensorKinds === null && !ctx.sensorLoading && <div style={{ ...muted, color: 'var(--red)' }}>{tr('อ่านทะเบียนชนิดข้อมูลไม่ได้')}</div>}
                        {cur.kind && (
                          <>
                            <div style={label}>{tr('จุด/อุปกรณ์ (ไม่ติ๊ก = ทุกจุด)')}</div>
                            {(() => {
                              const pts = [...new Set([...pointsOfKind(ctx.sensorCatalog || [], cur.kind), ...(cur.points || [])])];
                              if (!pts.length) return <div style={muted}>{tr('ยังไม่มีจุดที่ส่งข้อมูลชนิดนี้ใน 8 วันล่าสุด')}</div>;
                              return pts.map(p => (
                                <label key={p} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, padding: '2px 0', overflowWrap: 'anywhere' }}>
                                  <input type="checkbox" checked={(cur.points || []).includes(p)}
                                    onChange={() => upCard({ points: (cur.points || []).includes(p) ? cur.points.filter(x => x !== p) : [...(cur.points || []), p] })} />
                                  {p}
                                </label>
                              ));
                            })()}
                          </>
                        )}
                      </>
                    )}
                    {src.key === 'store' && (
                      <>
                        <div style={label}>{tr('ประเภทการเคลื่อนไหว')}</div>
                        <select value={cur.stType || ''} onChange={e => setC({ stType: e.target.value })} style={inp} aria-label={tr('ประเภทการเคลื่อนไหว')}>
                          <option value="">{tr('ทุกประเภท (นับรายการได้ · นับชิ้นไม่ได้)')}</option>
                          {STOCK_TYPES.map(t => <option key={t.key} value={t.key}>{tr(t.label)}</option>)}
                        </select>
                      </>
                    )}
                    {src.key === 'kpi' && (
                      <>
                        <div style={label}>{tr('KPI')}</div>
                        <select value={cur.kpi || ''} onChange={e => setC({ kpi: e.target.value })} style={inp} aria-label={tr('KPI')}>
                          <option value="">{tr('ทุก KPI ที่เห็น')}</option>
                          {kpiOpts.map(d => <option key={d.id} value={d.id}>{d.scope_value ? `${d.scope_value} · ` : ''}{d.name} ({d.year})</option>)}
                        </select>
                        <div style={{ ...muted, marginTop: 3 }}>{tr('ลิสต์เฉพาะ KPI ที่มีค่ากรอกไว้ · KPI ที่คิดจากสูตร/ระบบ ดูที่ Obeya')}</div>
                      </>
                    )}
                    {src.key === 'sensor_live' && (
                      <>
                        <div style={label}>{tr('ย้อนหลัง')}</div>
                        <Segmented value={liveWinOf(cur).key} onChange={(v) => upCard({ win: v })} options={SENSOR_LIVE_WINS.map(w => ({ value: w.key, label: tr(w.label) }))} label={tr('ย้อนหลัง')} />
                        <div style={label}>{tr('เกณฑ์สี (เว้นว่าง = ไม่ตัดสินสี)')}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, alignContent: 'start' }}>
                          <input type="number" inputMode="decimal" value={cur.warnHi ?? ''} onChange={e => upCard({ warnHi: e.target.value })} style={inp} aria-label={tr('เตือนเมื่อเกิน')} placeholder={tr('เตือน >')} />
                          <input type="number" inputMode="decimal" value={cur.limHi ?? ''} onChange={e => upCard({ limHi: e.target.value })} style={inp} aria-label={tr('เกินเกณฑ์เมื่อเกิน')} placeholder={tr('แดง >')} />
                          <input type="number" inputMode="decimal" value={cur.limLo ?? ''} onChange={e => upCard({ limLo: e.target.value })} style={inp} aria-label={tr('ต่ำกว่าเกณฑ์เมื่อต่ำกว่า')} placeholder={tr('แดง <')} />
                        </div>
                        <div style={{ ...muted, marginTop: 3 }}>{tr('เหลือง = เกินค่าเตือน · แดง = เกินเกณฑ์สูง หรือต่ำกว่าเกณฑ์ต่ำ · วาดเส้นประบนกราฟ')}</div>
                      </>
                    )}
                    <div style={label}>② {tr(WELL[fieldWells(cur).dim])}</div>
                    <select value={cur.dim} onChange={e => setC({ dim: e.target.value })} style={inp} aria-label={tr(WELL[fieldWells(cur).dim])}>
                      {src.dims.map(k => <option key={k} value={k}>{tr(CUSTOM_DIMS[k].label)}</option>)}
                    </select>
                    {src.key === 'wf' && (cur.dim === 'wf_field' || cur.dim2 === 'wf_field') && (() => {
                      /* 22/12 ช่องในฟอร์ม (ตัวเลือก / ใช่-ไม่ใช่) ของเวอร์ชันปัจจุบัน — แทนการ์ดเก่า "นับใบตามค่าในช่อง" */
                      if (!cur.def) return <div style={{ ...muted, color: 'var(--amber)', marginTop: 3 }}>{tr('เลือกใบงานด้านบนก่อน (ช่องในฟอร์มแต่ละใบไม่เหมือนกัน)')}</div>;
                      const fs = dashFieldsOf(versionOf(cur.def));
                      return (
                        <>
                          <div style={label}>{tr('ช่องในฟอร์ม')}</div>
                          <select value={cur.field || ''} onChange={e => upCard({ field: e.target.value })} style={inp} aria-label={tr('ช่องในฟอร์ม')}>
                            <option value="">{tr('— เลือกช่อง —')}</option>
                            {fs.map(f => <option key={f.key} value={f.key}>{f.label || f.key}</option>)}
                          </select>
                          {!fs.length && <div style={{ ...muted, marginTop: 3 }}>{tr('ฟอร์มนี้ไม่มีช่องแบบตัวเลือก / ใช่-ไม่ใช่')}</div>}
                        </>
                      );
                    })()}
                    <div style={label}>③ {tr(WELL[fieldWells(cur).measure])}</div>
                    <select value={cur.measure} onChange={e => setC({ measure: e.target.value })} style={inp} aria-label={tr(WELL[fieldWells(cur).measure])}>
                      {src.measures.map(k => <option key={k} value={k}>{tr(CUSTOM_MEASURES[k].label)}</option>)}
                    </select>
                    {cur.measure === 'calc' && (
                      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 8, marginTop: 6 }}>
                        <div style={{ ...muted, marginBottom: 4 }}>{tr('สูตร = ตัวชี้วัด A (เครื่องหมาย) ตัวชี้วัด B หรือตัวเลข · คิดหลังรวมกลุ่ม')}</div>
                        <select value={calc.a || ''} onChange={e => setCalc({ a: e.target.value })} style={inp} aria-label={tr('ตัวชี้วัด A')}>
                          {ms.map(k => <option key={k} value={k}>{tr(CUSTOM_MEASURES[k].label)}</option>)}
                        </select>
                        <div style={{ margin: '6px 0' }}>
                          <Segmented value={calc.op || '/'} onChange={(v) => setCalc({ op: v })} options={CALC_OPS.map(o => ({ value: o.key, label: o.label }))} label={tr('เครื่องหมาย')} />
                        </div>
                        <select value={calc.b || ''} onChange={e => setCalc({ b: e.target.value })} style={inp} aria-label={tr('ตัวชี้วัด B')}>
                          <option value="">{tr('ตัวเลข (ใส่ช่องด้านล่าง)')}</option>
                          {ms.map(k => <option key={k} value={k}>{tr(CUSTOM_MEASURES[k].label)}</option>)}
                        </select>
                        {!calc.b && <input type="number" inputMode="decimal" value={calc.k ?? ''} onChange={e => setCalc({ k: e.target.value })} style={{ ...inp, marginTop: 6 }} placeholder={tr('เช่น 100')} aria-label={tr('ตัวเลข')} />}
                        {/* 🔢 22/12 เฟส C ข้อ 19 — ตัวที่ 3–4 ของสูตร (× ÷ คิดก่อน + −) */}
                        {(calc.more || []).map((t, i) => {
                          const setT = (patch) => setCalc({ more: calc.more.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                          return (
                            <div key={i} style={{ borderTop: '1px dashed var(--border)', marginTop: 8, paddingTop: 6 }}>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                                <Segmented value={t.op || '+'} onChange={(v) => setT({ op: v })} options={CALC_OPS.map(o => ({ value: o.key, label: o.label }))} label={`${tr('เครื่องหมายก่อนตัวที่')} ${i + 3}`} />
                                <button type="button" className="tbtn" style={{ fontSize: 12 }} onClick={() => setCalc({ more: calc.more.filter((_, j) => j !== i) })} aria-label={`${tr('ลบตัวที่')} ${i + 3}`}>✕</button>
                              </div>
                              <select value={t.m || ''} onChange={e => setT({ m: e.target.value })} style={{ ...inp, marginTop: 6 }} aria-label={`${tr('ตัวชี้วัดตัวที่')} ${i + 3}`}>
                                <option value="">{tr('ตัวเลข (ใส่ช่องด้านล่าง)')}</option>
                                {ms.map(k => <option key={k} value={k}>{tr(CUSTOM_MEASURES[k].label)}</option>)}
                              </select>
                              {!t.m && <input type="number" inputMode="decimal" value={t.k ?? ''} onChange={e => setT({ k: e.target.value })} style={{ ...inp, marginTop: 6 }} placeholder={tr('เช่น 100')} aria-label={`${tr('ตัวเลขตัวที่')} ${i + 3}`} />}
                            </div>
                          );
                        })}
                        {(calc.more || []).length < CALC_MAX_TERMS - 2 && (
                          <button type="button" className="tbtn" style={{ fontSize: 12, marginTop: 6 }} onClick={() => setCalc({ more: [...(calc.more || []), { op: '+', m: '', k: '' }] })}>
                            <Icon glyph="➕" size={12} /> {tr('เพิ่มตัวในสูตร')}
                          </button>
                        )}
                        {(calc.more || []).length > 0 && <div style={{ ...muted, marginTop: 3 }}>{tr('คิด × ÷ ก่อน + − (เหมือน Excel)')}</div>}
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 6, marginTop: 6, alignContent: 'start' }}>
                          <input value={calc.label || ''} onChange={e => setCalc({ label: e.target.value })} style={inp} placeholder={tr('ชื่อผลลัพธ์ (ไม่บังคับ)')} aria-label={tr('ชื่อผลลัพธ์')} />
                          <input value={calc.unit || ''} onChange={e => setCalc({ unit: e.target.value })} style={inp} placeholder={tr('หน่วย')} aria-label={tr('หน่วย')} />
                        </div>
                      </div>
                    )}
                    {/* ⏱️ 22/12 เฟส C ข้อ 19 — คิดตามเวลา (แกนเวลาเท่านั้น) */}
                    {(tcalcAllowed(cur) || cur.tcalc) && (
                      <>
                        <div style={label}>{tr('คิดตามเวลา')}</div>
                        <select value={cur.tcalc || ''} onChange={e => setC({ tcalc: e.target.value })} style={inp} aria-label={tr('คิดตามเวลา')}>
                          {CUSTOM_TCALCS.map(t => <option key={t.key} value={t.key}>{tr(t.label)}</option>)}
                        </select>
                        {cur.tcalc === 'ma' && (
                          <div style={{ marginTop: 6 }}>
                            <Segmented value={String(cur.maN || 3)} onChange={(v) => setC({ maN: Number(v) })} options={CUSTOM_MA_N.map(n => ({ value: String(n), label: `${n} ${tr('ช่วง')}` }))} label={tr('จำนวนช่วง')} />
                          </div>
                        )}
                        {cur.tcalc && <div style={{ ...muted, marginTop: 3 }}>{tr('คิดใหม่จากรายการจริงของช่วงนั้นด้วยสูตรเดิม · ตัวเลขใหญ่ = แท่งล่าสุด')}</div>}
                      </>
                    )}
                    <div style={label}>{tr('④ ชนิดแผนภูมิ (Chart type)')}</div>
                    <Segmented value={cur.chart} onChange={(v) => setC({ chart: v })} options={CUSTOM_CHARTS.filter(x => charts.includes(x.key)).map(x => ({ value: x.key, label: tr(x.label) }))} label={tr('ชนิดแผนภูมิ (Chart type)')} />
                    {canHorizontal(cur) && (
                      <div style={{ marginTop: 6 }}>
                        <Segmented value={cur.orient === 'h' ? 'h' : 'v'} onChange={(v) => setC({ orient: v })} label={tr('ทิศทาง (Orientation)')}
                          options={BAR_ORIENTS.map(x => ({ value: x.key, label: tr(x.label) }))} />
                      </div>
                    )}
                    {['bar', 'table', 'pie', 'scatter'].includes(cur.chart) && !CUSTOM_DIMS[cur.dim]?.time && (
                      <>
                        <div style={label}>{tr('N อันดับแรก (Top N)')}</div>
                        <Segmented value={String(cur.topN ?? 10)} onChange={(v) => setC({ topN: Number(v) })} options={CUSTOM_TOPN.map(n => ({ value: String(n), label: n ? `${n}` : tr('ทั้งหมด') }))} label={tr('แสดงกี่อันดับ')} />
                      </>
                    )}
                    {/* 📋 22/12 คอลัมน์เพิ่มในตาราง (เช่น OEE · A · P · Q ในตารางเดียว) */}
                    {(extraColOptions(cur).length > 0) && (
                      <>
                        <div style={label}>{tr('ค่าเพิ่มเติมในตาราง (Values)')}</div>
                        {extraColOptions(cur).map(k => (
                          <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, padding: '2px 0' }}>
                            <input type="checkbox" checked={(cur.cols || []).includes(k)}
                              onChange={() => setC({ cols: (cur.cols || []).includes(k) ? cur.cols.filter(x => x !== k) : [...(cur.cols || []), k] })} />
                            {tr(CUSTOM_MEASURES[k].label)}
                          </label>
                        ))}
                      </>
                    )}
                    {/* 🧩 15/12 เฟส A — มิติที่สอง / ตัวชี้วัดที่สอง / เรียง / เป้า / แกน / ป้ายค่า (ไม่เลือก = การ์ดเดิมเป๊ะ) */}
                    {(dim2Options(cur).length > 0 || cur.dim2) && (
                      <>
                        <div style={label}>⑤ {tr(WELL[fieldWells(cur).dim2])}</div>
                        <select value={cur.dim2 || ''} onChange={e => setC({ dim2: e.target.value })} style={inp} aria-label={tr(WELL[fieldWells(cur).dim2])}>
                          <option value="">{tr('— ไม่มี —')}</option>
                          {dim2Options({ ...cur, dim2: '' }).map(k => <option key={k} value={k}>{tr(CUSTOM_DIMS[k].label)}</option>)}
                        </select>
                        {cur.dim2 && ['bar', 'area'].includes(cur.chart) && CUSTOM_MEASURES[cur.measure]?.kind === 'sum' && (
                          <div style={{ marginTop: 6 }}>
                            <Segmented value={stackModeOf(cur)} onChange={(v) => setC({ stack: v })} label={tr('การเรียงซ้อน (Stacking)')}
                              options={(cur.chart === 'area' ? AREA_STACK_MODES : STACK_MODES).map(x => ({ value: x.key, label: tr(x.label) }))} />
                            {stackModeOf(cur) === 'pct' && <div style={{ ...muted, marginTop: 3 }}>{tr('แต่ละแท่ง = 100% ดูสัดส่วนของชุดย่อยในกลุ่มนั้น (ชี้ที่แท่งเห็นค่าจริงด้วย) · ไม่ใช้เส้นเป้า')}</div>}
                          </div>
                        )}
                        {cur.dim2 && CUSTOM_MEASURES[cur.measure]?.kind !== 'sum' && cur.chart === 'bar' && <div style={{ ...muted, marginTop: 3 }}>{tr('ตัวชี้วัดแบบสัดส่วน (เช่น OEE) วางคู่กันเสมอ — ซ้อนกันแล้วบวกกันไม่ได้')}</div>}
                      </>
                    )}
                    {(measure2Options(cur).length > 0 || cur.measure2) && (
                      <>
                        <div style={label}>⑥ {tr(WELL[fieldWells(cur).measure2])}</div>
                        <select value={cur.measure2 || ''} onChange={e => setC({ measure2: e.target.value })} style={inp} aria-label={tr(WELL[fieldWells(cur).measure2])}>
                          <option value="">{tr('— ไม่มี —')}</option>
                          {measure2Options({ ...cur, measure2: '' }).map(k => <option key={k} value={k}>{tr(CUSTOM_MEASURES[k].label)}</option>)}
                        </select>
                        {canCombo(cur) && (
                          <div style={{ marginTop: 6 }}>
                            <Segmented value={cur.m2mode === 'combo' ? 'combo' : 'split'} onChange={(v) => setC({ m2mode: v })} label={tr('วาดค่าที่ 2 แบบ')}
                              options={M2_MODES.map(x => ({ value: x.key, label: tr(x.label) }))} />
                          </div>
                        )}
                        {cur.measure2 && !(canCombo(cur) && cur.m2mode === 'combo') && <div style={{ ...muted, marginTop: 3 }}>{tr('วาดเป็นกราฟใบที่สองใต้ใบแรก แกนหมวดหมู่เดียวกัน — ไม่ใช่แกน Y รอง (Secondary y-axis) · เลือก "กระจาย (XY)" = ดูความสัมพันธ์ของ 2 ค่า')}</div>}
                        {cur.measure2 && !canCombo(cur) && ['bar', 'line', 'area'].includes(cur.chart) && <div style={{ ...muted, marginTop: 3 }}>{tr('รวมเป็นกราฟเดียว (Combo) ได้เมื่อ 2 ค่าหน่วยเดียวกัน — หน่วยต่างกันต้องใช้แกน Y สองข้าง ซึ่งระบบยังไม่เปิด')}</div>}
                        {cur.measure2 && canCombo(cur) && cur.m2mode === 'combo' && <div style={{ ...muted, marginTop: 3 }}>{tr('2 ค่าหน่วยเดียวกัน วาดบนแกน Y เดียวกัน — เทียบความสูงกันได้ตรงๆ')}</div>}
                      </>
                    )}
                    {['bar', 'table', 'pie', 'scatter'].includes(cur.chart) && !CUSTOM_DIMS[cur.dim]?.time && (
                      <>
                        <div style={label}>{tr('เรียงลำดับ (Sort)')}</div>
                        <Segmented value={cur.sort || 'auto'} onChange={(v) => setC({ sort: v })} label={tr('เรียงลำดับ')}
                          options={CUSTOM_SORTS.map(x => ({ value: x.key, label: tr(x.label) }))} />
                      </>
                    )}
                    {['kpi', 'bar', 'line', 'area', 'table', 'gauge'].includes(cur.chart) && (
                      <>
                        <div style={label}>{tr('ค่าเป้าหมาย (Target) — เว้นว่าง = ไม่มี')}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', gap: 6, alignContent: 'start' }}>
                          <input type="number" inputMode="decimal" value={cur.target ?? ''} onChange={e => upCard({ target: e.target.value })} style={inp} aria-label={tr('เป้า')} placeholder={tr('เช่น 85')} />
                          <select value={cur.better || 'high'} onChange={e => upCard({ better: e.target.value })} style={inp} aria-label={tr('ทิศของเป้า')}>
                            {CUSTOM_BETTER.map(b => <option key={b.key} value={b.key}>{tr(b.label)}</option>)}
                          </select>
                        </div>
                        {cur.target !== '' && cur.target != null && <div style={{ ...muted, marginTop: 3 }}>{tr('แท่ง/ตัวเลขเป็นสีเขียวเมื่อถึงเป้า แดงเมื่อไม่ถึง')} · {tr('ตัวอย่าง: ค่า')} {cur.target} = {tr(targetLevel(cur, Number(cur.target)) === 'good' ? 'ถึงเป้า' : 'ไม่ถึงเป้า')}</div>}
                        {cur.target !== '' && cur.target != null && (
                          <>
                            <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, fontSize: 13, cursor: 'pointer' }}>
                              <input type="checkbox" checked={!!cur.alert} onChange={e => upCard({ alert: e.target.checked })} />
                              {tr('แจ้งเตือนเมื่อไม่ถึงเป้า')}
                            </label>
                            {cur.alert && <div style={{ ...muted, marginTop: 3 }}>{tr('เช็คตอนมีคนเปิดแดชบอร์ดนี้อยู่ และช่วงที่เลือกรวมวันนี้ · ส่งวันละครั้งต่อการ์ด ผ่านระบบแจ้งเตือนเดิม (ผู้สร้างแดชบอร์ด + ผู้รับที่ตั้งในหน้าตั้งค่าแจ้งเตือน)')}</div>}
                          </>
                        )}
                      </>
                    )}
                    {['bar', 'line', 'area', 'gauge'].includes(cur.chart) && (
                      <>
                        <div style={label}>{cur.chart === 'gauge' ? tr('ค่าสูงสุดของมาตรวัด (Maximum)') : tr('ขอบเขตแกนค่า ต่ำสุด/สูงสุด (Bounds) — เว้นว่าง = อัตโนมัติ')}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: cur.chart === 'gauge' ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6, alignContent: 'start' }}>
                          {cur.chart !== 'gauge' && <input type="number" inputMode="decimal" value={cur.yMin ?? ''} onChange={e => upCard({ yMin: e.target.value })} style={inp} aria-label={tr('ค่าต่ำสุดของแกน')} placeholder={tr('ต่ำสุด')} />}
                          <input type="number" inputMode="decimal" value={cur.yMax ?? ''} onChange={e => upCard({ yMax: e.target.value })} style={inp} aria-label={tr('ค่าสูงสุดของแกน')} placeholder={tr('สูงสุด')} />
                        </div>
                      </>
                    )}
                    {['bar', 'line', 'area', 'waterfall', 'hist'].includes(cur.chart) && !cur.dim2 && (
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, marginTop: 8 }}>
                        <input type="checkbox" checked={!!cur.labels} onChange={e => upCard({ labels: e.target.checked })} />{tr('ป้ายชื่อข้อมูล (Data labels)')}
                      </label>
                    )}
                    {sparkAllowed(cur) && (
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, marginTop: 8 }}>
                        <input type="checkbox" checked={!!cur.spark} onChange={e => upCard({ spark: e.target.checked })} />{tr('เส้นแนวโน้ม + เทียบช่วงก่อน (Trend axis)')}
                      </label>
                    )}
                    {((cur.dim2 && !['table', 'matrix'].includes(cur.chart)) || cur.chart === 'pie' || isCombo(cur)) && (
                      <>
                        <div style={label}>{tr('คำอธิบายแผนภูมิ — ตำแหน่ง (Legend position)')}</div>
                        <Segmented value={legendPosOf(cur)} onChange={(v) => upCard({ legend: v })} label={tr('ตำแหน่งคำอธิบาย')}
                          options={LEGEND_POS.map(x => ({ value: x.key, label: tr(x.label) }))} />
                      </>
                    )}
                    {!['kpi', 'gauge', 'table', 'pareto', 'matrix'].includes(cur.chart) && (() => {
                      /* 🎨 22/12 ข้อ 6 สีรายชุด (Data colors) — เลือกจากพาเลตของธีมเท่านั้น · ตามลำดับในคำอธิบายแผนภูมิ */
                      const multi = cur.dim2 || ['pie', 'treemap'].includes(cur.chart);
                      const two = !multi && cur.measure2 && cur.chart !== 'scatter';
                      const names = multi ? Array.from({ length: SERIES_SLOTS }, (_, i) => `${tr('ลำดับที่')} ${i + 1}`) : two ? [tr('ค่าหลัก'), tr('ค่าที่ 2')] : [tr('สีหลัก')];
                      const setSlot = (i, v) => { const arr = Array.isArray(cur.colors) ? [...cur.colors] : []; arr[i] = v; upCard({ colors: arr }); };
                      return (
                        <>
                          <div style={label}>{tr('สีข้อมูล (Data colors)')}</div>
                          {names.map((nm, i) => (
                            <div key={i} style={{ display: 'flex', gap: 3, alignItems: 'center', marginTop: 3, minWidth: 0 }}>
                              <span style={{ fontSize: 12, flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nm}</span>
                              <button type="button" className="tbtn" onClick={() => setSlot(i, null)} aria-pressed={seriesSlotOf(cur, i) == null}
                                style={{ fontSize: 11, padding: '1px 5px', borderRadius: 6, flex: 'none', border: `1px solid ${seriesSlotOf(cur, i) == null ? 'var(--accent)' : 'var(--border)'}`, background: 'transparent', color: 'var(--text2)' }}>{tr('อัตโนมัติ')}</button>
                              {Array.from({ length: SERIES_SLOTS }, (_, k) => (
                                <button key={k} type="button" onClick={() => setSlot(i, k)} aria-label={`${nm} · ${tr('สี')} ${k + 1}`} aria-pressed={seriesSlotOf(cur, i) === k}
                                  style={{ width: 17, height: 17, flex: 'none', borderRadius: 999, background: SERIES_COLORS[k], cursor: 'pointer', border: `2px solid ${seriesSlotOf(cur, i) === k ? 'var(--text)' : 'transparent'}`, padding: 0 }} />
                              ))}
                            </div>
                          ))}
                          {multi && <div style={{ ...muted, marginTop: 3 }}>{tr('ลำดับ = ลำดับในคำอธิบายแผนภูมิ · "อื่นๆ" เป็นสีเทาเสมอ · ตั้งเป้าไว้ = สีตามเป้าชนะ')}</div>}
                        </>
                      );
                    })()}
                    {cur.chart === 'pie' && (
                      <>
                        <div style={label}>{tr('รูปวงกลม (Pie / Donut)')}</div>
                        <Segmented value={cur.hole === 'full' ? 'full' : 'donut'} onChange={(v) => upCard({ hole: v })} label={tr('รูปวงกลม')}
                          options={[{ value: 'donut', label: tr('โดนัท') }, { value: 'full', label: tr('เต็มวง') }]} />
                      </>
                    )}
                    <div style={{ ...muted, marginTop: 6 }}>{tr('ตัวชี้วัดใช้สูตรกลางของระบบ (ค่าตรงกับหน้า OEE/Downtime/ใบงาน/KPI) — เลือกได้ แต่แก้สูตรกลางไม่ได้ · ช่องสูตรคำนวณต่อจากตัวชี้วัดเหล่านี้')}</div>
                  </>
                );
              })() : isSensorCard(cur) ? (
                <>
                  <div style={label}>{tr('ชนิดข้อมูล')}</div>
                  <select value={cur.kind || ''} onChange={e => upCard({ kind: e.target.value, points: [] })} style={inp}>
                    <option value="">{tr('— เลือกชนิด —')}</option>
                    {(ctx.sensorKinds || []).map(k => <option key={k.key} value={k.key}>{k.icon} {tr(k.label)}{k.unit ? ` (${k.unit})` : ''}</option>)}
                  </select>
                  {ctx.sensorKinds === null && !ctx.sensorLoading && <div style={{ ...muted, color: 'var(--red)' }}>{tr('อ่านทะเบียนชนิดข้อมูลไม่ได้')}</div>}
                  {cur.kind && (
                    <>
                      <div style={label}>{tr('จุด/อุปกรณ์ (ไม่ติ๊ก = ทุกจุด)')}</div>
                      {(() => {
                        const pts = [...new Set([...pointsOfKind(ctx.sensorCatalog || [], cur.kind), ...(cur.points || [])])];
                        if (!pts.length) return <div style={muted}>{tr('ยังไม่มีจุดที่ส่งข้อมูลชนิดนี้ใน 8 วันล่าสุด')}</div>;
                        return pts.map(p => (
                          <label key={p} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, padding: '2px 0', overflowWrap: 'anywhere' }}>
                            <input type="checkbox" checked={(cur.points || []).includes(p)}
                              onChange={() => upCard({ points: (cur.points || []).includes(p) ? cur.points.filter(x => x !== p) : [...(cur.points || []), p] })} />
                            {p}
                          </label>
                        ));
                      })()}
                    </>
                  )}
                  <div style={label}>{tr('ช่วงที่แสดง')}</div>
                  <Segmented value={cur.win || DEFAULT_SENSOR_WIN} onChange={(v) => upCard({ win: v })} options={SENSOR_WINDOWS.map(w => ({ value: w.key, label: tr(w.key === 'range' ? 'รายวัน' : w.label) }))} label={tr('ช่วงที่แสดง')} />
                  <div style={label}>{tr('รูปแบบกราฟ')}</div>
                  <Segmented value={cur.chart || 'line'} onChange={(v) => upCard({ chart: v })} options={SENSOR_CHARTS.map(x => ({ value: x.key, label: tr(x.label) }))} label={tr('รูปแบบกราฟ')} />
                  <div style={label}>{tr('เกณฑ์สี (เว้นว่าง = ไม่ตัดสิน)')}</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, alignContent: 'start' }}>
                    {[['warnHi', 'เตือนเมื่อเกิน 🟡'], ['limHi', 'เกณฑ์บน 🔴'], ['limLo', 'เกณฑ์ล่าง 🔴'], ['gMax', 'สเกลเกจสูงสุด']].map(([f, l]) => (
                      <label key={f} style={{ fontSize: 12, minWidth: 0 }}>{tr(l)}
                        <input type="number" inputMode="decimal" value={cur[f] ?? ''} onChange={(e) => upCard({ [f]: e.target.value })} style={{ ...inp, width: '100%' }} />
                      </label>
                    ))}
                  </div>
                  <div style={{ ...muted, marginTop: 4 }}>{tr('เกณฑ์ตั้งรายการ์ด · กราฟเส้นแสดงเป็นเส้นประ · เกจไม่ใส่สเกล = ปัดจากเกณฑ์/ค่าสูงสุด ×1.25')}</div>
                </>
              ) : isProdCard(cur) ? (
                <>
                  <div style={label}>{tr('ไลน์ (เว้นว่าง = ทุกไลน์ผลิต)')}</div>
                  <LineScopeSelect lines={ctx.lines} section={cur.sec || ''} line={cur.line || ''} width="100%"
                    onChange={(sec, line, info) => upCard({ sec: sec || '', line: line || '', lines: (sec || line) ? (info?.lines || []) : [] })} />
                  {cur.type === 'dt_pareto' && (
                    <>
                      <div style={label}>{tr('หมวด downtime')}</div>
                      <Segmented value={cur.dtCat || 'all'} onChange={(v) => upCard({ dtCat: v })} options={DT_CATS.map(x => ({ value: x.key, label: tr(x.label) }))} label={tr('หมวด downtime')} />
                    </>
                  )}
                </>
              ) : (
                <>
                  <div style={label}>{tr('ใบงาน')}</div>
                  <select value={cur.def || ''} onChange={e => upCard({ def: e.target.value, field: '' })} style={inp}>
                    {!cardMeta(cur.type)?.field && <option value="">{tr('ทุกใบงานที่เห็น')}</option>}
                    {cardMeta(cur.type)?.field && <option value="">{tr('— เลือกใบงาน —')}</option>}
                    {ctx.defs.map(d => <option key={d.key} value={d.key}>{d.name}</option>)}
                  </select>
                </>
              )}
              {cardMeta(cur.type)?.field && (
                <>
                  <div style={label}>{tr('ช่องที่ใช้นับ (ตัวเลือก / ใช่-ไม่ใช่)')}</div>
                  <select value={cur.field || ''} onChange={e => upCard({ field: e.target.value })} style={inp} disabled={!cur.def}>
                    <option value="">{tr('— เลือกช่อง —')}</option>
                    {dashFieldsOf(versionOf(cur.def)).map(f => <option key={f.key} value={f.key}>{f.label || f.key}</option>)}
                  </select>
                </>
              )}
              <div style={label}>{tr('ความกว้าง')}</div>
              <select value={String(cardSpan(cur))} onChange={e => setCardFn(c => withSpan(c, Number(e.target.value)))} style={inp} aria-label={tr('ความกว้าง')}>
                {[...new Set([...SPAN_OPTIONS.map(o => o.v), cardSpan(cur)])].sort((a, b) => a - b).map(n => <option key={n} value={String(n)}>{tr(SPAN_OPTIONS.find(o => o.v === n)?.label || '') || `${n}/${GRID_COLS}`} ({n}/{GRID_COLS} {tr('ช่อง')})</option>)}
              </select>
              <div style={label}>{tr('ความสูง')}</div>
              <select value={String(cardH(cur) || 0)} onChange={e => setCardFn(c => withH(c, Number(e.target.value) || null))} style={inp} aria-label={tr('ความสูง')}>
                {[...new Set([...HEIGHT_OPTIONS, cardH(cur) || 0])].sort((x, y) => x - y).map(h => <option key={h} value={String(h)}>{h ? `${h} px` : tr('อัตโนมัติ (ตามเนื้อหา)')}</option>)}
              </select>
              <div style={{ ...muted, marginTop: 3 }}>{tr('หรือลากมุมขวาล่างของการ์ดบนผืนงานเพื่อปรับกว้าง/สูง')}</div>
              {pages.length > 1 && (
                <>
                  <div style={label}>{tr('ย้ายไปหน้า')}</div>
                  <select value={pageOfCard(cur, pages)} onChange={e => { const to = e.target.value; setAll(a => a.map(c => (c.id === selId ? { ...c, page: to } : c))); setPage(to); }} style={inp} aria-label={tr('ย้ายไปหน้า')}>
                    {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </>
              )}
              <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
                <button type="button" style={ghost} disabled={sel <= 0} onClick={() => move(sel, sel - 1)}>{tr('↑ ก่อนหน้า')}</button>
                <button type="button" style={ghost} disabled={sel >= cards.length - 1} onClick={() => move(sel, sel + 2)}>{tr('↓ ถัดไป')}</button>
                <button type="button" style={{ ...ghost, color: 'var(--red)' }} onClick={remove}>{tr('✕ ลบ')}</button>
              </div>
              <div style={{ ...muted, marginTop: 10 }}>{tr(isDecoCard(cur) ? 'การ์ดตกแต่ง — ไม่ดึงข้อมูล ไม่ขึ้นกับตัวกรอง' : isSensorCard(cur)
                ? (isMinuteWin(cur) ? 'การ์ดนี้แสดงค่ารายนาทีล่าสุด (ไม่ขึ้นกับช่วงเวลาด้านบน · เก็บรายนาที 7 วัน)' : 'การ์ดนี้แสดงค่าเฉลี่ยรายวันตามช่วงเวลาที่เลือกด้านบน')
                : cur.type === 'custom' && isNowSrc(cur.src) ? 'การ์ดนี้แสดงสถานะ ณ ตอนนี้ (ไม่ขึ้นกับช่วงเวลา)'
                : cardMeta(cur.type)?.range ? 'การ์ดนี้นับตามช่วงเวลาที่เลือกด้านบน' : 'การ์ดนี้แสดงสถานะ ณ ตอนนี้ (ไม่ขึ้นกับช่วงเวลา)')}</div>
              {isLegacyCard(cur) && <div style={{ ...muted, marginTop: 6, color: 'var(--amber)' }}>{tr('การ์ดแบบเก่า — ยังใช้ได้ตามเดิม แต่เพิ่มใหม่จากคลังไม่ได้แล้ว · ทำแบบเดียวกันได้ด้วยการ์ด BI (สร้างเอง)')}</div>}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
        {draft.id && <button type="button" style={{ ...ghost, color: 'var(--red)', marginRight: 'auto' }} onClick={onDelete} disabled={saving}>{tr('🗑️ ลบแดชบอร์ดนี้')}</button>}
        <button type="button" style={ghost} onClick={onCancel} disabled={saving}>{tr('ยกเลิก')}</button>
        <button type="button" style={btn()} onClick={onSave} disabled={saving}>{saving ? tr('กำลังบันทึก...') : tr('💾 บันทึก')}</button>
      </div>
    </div>
  );
}

/* 📋 22/12 หน้ารายการแดชบอร์ด = ตาราง `.rec-list` + ภาพย่อผังการ์ดด้านขวา (user ผ่าน session อื่น: "ไม่ user friendly"
   → ภาพย่อ · ค้นหา · แม่แบบ · "ผังการ์ดย่อด้านขวา แต่ภาพรวมยังเป็นรูปแบบตาราง") · กดทั้งแถว / Enter = เปิด
   ภาพย่อวาดจากผังที่บันทึก (`WfDashThumb`) ไม่โหลดข้อมูลการ์ด */
const shareTextOf = (d) => [d.share_roles?.length ? `${tr('role')}: ${d.share_roles.map(roleLabel).join(', ')}` : '', d.share_sections?.length ? `${tr('ส่วนงาน')}: ${d.share_sections.join(', ')}` : '', shareUsersOf(d).length ? `${tr('รายคน')} ${shareUsersOf(d).length} ${tr('คน')}` : ''].filter(Boolean).join(' · ');
function DashListTable({ rows, onOpen }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <SortTable className="rec-list" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>{tr('แดชบอร์ด')}</th>
            <th style={{ textAlign: 'right' }}>{tr('การ์ด')}</th>
            <th style={{ textAlign: 'left' }}>{tr('สร้างโดย')}</th>
            <th style={{ textAlign: 'left' }}>{tr('แชร์ให้')}</th>
            <th style={{ textAlign: 'left' }}>{tr('แก้ล่าสุด')}</th>
            <th style={{ textAlign: 'left' }}>{tr('ภาพย่อ')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(d => {
            const n = Array.isArray(d.cards) ? d.cards.length : 0;
            const share = shareTextOf(d);
            const at = d.updated_at ? new Date(d.updated_at) : null;
            return (
              <tr key={d.id} tabIndex={0} onClick={() => onOpen(d)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(d); }} title={`${tr('เปิดแดชบอร์ด')} ${d.name}`}>
                <td style={{ minWidth: 200, maxWidth: 340 }}>
                  <div style={{ fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.name}><Icon glyph="📊" size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />{d.name}</div>
                  {d.description && <div style={{ ...muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.description}</div>}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{n}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{d.created_by_name || '—'}</td>
                <td className="rec-note" title={share || ''}>{share || <span style={muted}>{tr('ยังไม่แชร์')}</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{at && !Number.isNaN(at.getTime()) ? at.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: '2-digit' }) : '—'}</td>
                <td style={{ width: 172 }}><WfDashThumb cards={d.cards} settings={d.settings} width={160} /></td>
              </tr>
            );
          })}
        </tbody>
      </SortTable>
    </div>
  );
}

/* 🧩 22/12 เลือกแม่แบบตอน "➕ สร้างแดชบอร์ด" — ทุกแม่แบบ = การ์ด BI ที่แก้ต่อได้ · ยังไม่บันทึกจนกด 💾 */
function TemplatePicker({ onPick, onClose }) {
  return (
    <Modal title={tr('สร้างแดชบอร์ด — เลือกแม่แบบ')} sub={tr('เลือกแล้วแก้ต่อได้ทุกการ์ด · ยังไม่บันทึกจนกด 💾 บันทึก')} width={760} closeOnBackdrop onClose={onClose}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, alignContent: 'start' }}>
        {DASH_TEMPLATES.map(t => {
          const cards = t.build();
          return (
            <button key={t.key} type="button" onClick={() => onPick(t.key)} className="tbtn"
              style={{ ...card, display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', minWidth: 0 }}>
              <span style={{ fontWeight: 800, fontSize: 14, display: 'inline-flex', gap: 6, alignItems: 'center' }}><Icon glyph={t.icon} size={15} />{tr(t.name)}</span>
              <WfDashThumb cards={cards} width={260} />
              <span style={muted}>{tr(t.hint)}</span>
              {cards.length > 0 && <span style={muted}>{cards.length} {tr('การ์ด')}</span>}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/* ── แท็บหลัก ───────────────────────────────────────────────────────────────────────────── */
/* `mode` (08/12 · e-Workflow แยกกลับ 2 เมนู — user เลือกข้อ 2):
     'view'   = /workflows แท็บแดชบอร์ด — ดูอย่างเดียว · คนมีสิทธิ์ออกแบบเห็นปุ่มพาไป /workflow-designer?tab=dash
     'design' = /workflow-designer แท็บออกแบบแดชบอร์ด — สร้าง/จัดหน้า/แชร์ (ตัวจัดหน้ามีที่นี่ที่เดียว)
     'sensor' = /pm?tab=condition (user "ทำแท็บสภาพเครื่องใน PM") — อ่านอย่างเดียว
   รายการ = เฉพาะแดชบอร์ดที่มีการ์ด Machine Parameter · โชว์เฉพาะการ์ดเซนเซอร์ (เขียนบอกว่าซ่อนกี่ใบ)
   · จัดหน้า/สร้าง ทำที่ e-Workflow ที่เดียว (ห้ามมีตัวจัดหน้า 2 ที่) */
export default function WfDashboardTab({ me, mode = 'view' }) {
  const onlySensor = mode === 'sensor';
  const designMode = mode === 'design';
  const { role, fullName, lineId, sections: mySections, scopeIdx } = useContext(UserContext);
  const isMobile = useIsMobile();
  const sections = useOrgSections();
  const range = useTimeRange({ finest: 'day' });
  const [sp] = useSearchParams();
  const merge = useMergeParams();
  const dashId = sp.get('dash') || '';
  const [list, setList] = useState({ loading: true, err: '', rows: [] });
  const [listReload, setListReload] = useState(0);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState(null);   // null = โหมดดู
  const [saving, setSaving] = useState(false);
  const [listQ, setListQ] = useState('');          // 🔍 22/12 ค้นในหน้ารายการ
  const [pickTpl, setPickTpl] = useState(false);   // 🧩 22/12 หน้าต่างเลือกแม่แบบตอนสร้าง
  const canDesign = hasPermission('wf:dash_design', role);
  /* 🧱 17/12 เฟส B — ฐานยังไม่รัน migration 20261217 = ไม่มีช่อง settings/share_users → ถอยไปอ่านช่องเดิม + ปิด UI ที่ต้องใช้ช่องใหม่ (ไม่พังทั้งหน้า) */
  const [schemaB, setSchemaB] = useState(true);
  const [dPage, setDPage] = useState('');   // หน้าที่เปิดในตัวจัดหน้า
  const [userNames, setUserNames] = useState({});   // uid → ชื่อ (แชร์รายคน)

  useEffect(() => {
    let alive = true;
    (async () => {
      let res = await supabase.from('wf_dashboards').select(DASH_COLS).order('name');
      let b = true;
      if (res.error && missingColB(res.error)) { b = false; res = await supabase.from('wf_dashboards').select(DASH_COLS_A).order('name'); }
      if (!alive) return;
      setSchemaB(b);
      setList({ loading: false, err: res.error?.message || '', rows: res.data || [] });
    })();
    return () => { alive = false; };
  }, [listReload]);

  const rows = useMemo(() => (onlySensor ? list.rows.filter(d => Array.isArray(d.cards) && d.cards.some(isSensorView)) : list.rows), [list.rows, onlySensor]);
  const shownRows = useMemo(() => rows.filter(d => matchDash(d, listQ)), [rows, listQ]);
  const cur = pickDash(rows, dashId, { autoFirst: onlySensor });   // 📋 17/12 ไม่มี ?dash = หน้ารายการ (แท็บเซนเซอร์เปิดอันแรกเหมือนเดิม)
  const listMode = !onlySensor && !dashId && !draft;
  const allCards = useMemo(() => (draft ? draft.cards : (Array.isArray(cur?.cards) ? cur.cards : [])), [draft, cur]);
  /* ข้อ 11 หลายหน้า · ข้อ 16 มือถือ — แท็บเซนเซอร์ (PM) ไม่ใช้หน้า/ค่าตั้งต้น (โชว์การ์ดเซนเซอร์ทุกใบเหมือนเดิม) */
  const st = useMemo(() => normSettings(schemaB ? cur?.settings : null), [cur, schemaB]);
  const pages = onlySensor ? NO_PAGES : st.pages;
  const pg = activePage(pages, sp.get('pg') || '');
  const draftPages = useMemo(() => (draft && schemaB ? normSettings(draft.settings).pages : NO_PAGES), [draft, schemaB]);
  const viewCards = useMemo(() => {
    if (onlySensor) return allCards.filter(isSensorView);
    if (draft) return cardsOfPage(draft.cards, draftPages, activePage(draftPages, dPage));
    const onPg = cardsOfPage(allCards, pages, pg);
    return isMobile ? mobileCards(onPg, st.mobile) : onPg;
  }, [allCards, onlySensor, draft, draftPages, dPage, pages, pg, isMobile, st.mobile]);
  const hiddenCards = onlySensor ? allCards.length - viewCards.length : 0;
  const data = useDashData(viewCards, range.from, range.to, reload);
  const prod = useProdData(viewCards, range.from, range.to, reload);
  const sensor = useSensorData(viewCards, range.from, range.to, reload);
  const kpi = useKpiData(viewCards, range.from, range.to, reload);
  const { rows: lineRows } = useProductionLinesState();
  const extra = useExtraData(viewCards, range.from, range.to, reload, { role, lineId, sections: mySections, scopeIdx, lines: lineRows || [] });
  const editing = !!draft;
  /* 🔎 15/12 เฟส A ① ตัวกรองทั้งหน้า — ส่วนงาน/ไลน์ (ช่องขอบเขตกลาง · UI §6.48) + กะ · อยู่ใน URL ⇒ แชร์ลิงก์ได้
     ชุดไลน์ถามดัชนีผังตัวเดียวกับ <LineScopeSelect> (ห้ามคิดเองจากชื่อ) · ตัวจัดหน้าไม่ใช้ตัวกรองนี้ (จัดผังจากข้อมูลเต็ม) */
  const scope = usePageScope();
  const { index: orgIdx, failed: orgFailed } = useOrgScope(lineRows || []);
  const pageShift = isPageShift(sp.get('shift')) ? sp.get('shift') : '';
  const pageLines = useMemo(() => {
    if (!scope.any) return null;
    if (scope.lineName) {
      const k = orgIdx?.has?.('line_group', scope.lineName) ? 'line_group' : 'line';
      const n = orgIdx ? orgIdx.lineNamesOf(k, scope.lineName) : [];
      return n.length ? n : [scope.lineName];
    }
    if (!orgIdx) return [];
    return scope.unit ? orgIdx.lineNamesOf('department', scope.unit) : orgIdx.lineNamesOf('section', scope.section);
  }, [scope.any, scope.lineName, scope.unit, scope.section, orgIdx]);
  const page = editing ? { ...prod, active: false } : applyPageFilter(prod, { lines: pageLines, shift: pageShift });
  const pageText = page.active ? `${tr('ตัวกรองหน้า')}: ${scope.lineName || scope.unit || scope.section || tr('ทั้งโรงงาน')}${pageShift ? ` · ${tr(PAGE_SHIFTS.find(x => x.key === pageShift)?.label || '')}` : ''}` : '';
  /* 🔔 เฟส C ข้อ 20 — "ข้อมูลนิ่งแล้ว" สำหรับเช็คเกณฑ์แจ้งเตือน
     ⚠️ hook โหลดข้อมูลเริ่มที่ loading:false + ข้อมูลว่าง ⇒ render แรกค่าว่างดูเหมือน "ไม่ถึงเป้า" ได้
     ⇒ พร้อม = effect โหลดของแดชบอร์ด/ช่วงนี้ทำงานไปแล้ว แล้วโหลดจบหมด · ไม่มี error · ไม่มีชุดที่ดึงไม่ครบ · ผังองค์กรพร้อม (ถ้ากรองหน้า) */
  const busy = !!(data.loading || prod.loading || kpi.loading || extra.loading || sensor.loading);
  const loadErr = !!(data.err || prod.err || kpi.err || extra.err || data.truncated || prod.truncated || kpi.truncated || extra.truncated);
  const pageReady = !scope.any || !!scope.lineName || (!!orgIdx && !orgFailed);
  /* "ติดอาวุธ" หลัง effect โหลดของ commit นี้ (อยู่หลัง hook โหลดในไฟล์ ⇒ effect มันรันก่อน และตั้ง loading:true ไปแล้วถ้าต้องโหลดใหม่)
     · ตั้งผ่าน microtask ⇒ render ถัดไปเห็นทั้ง armed และ loading ของรอบนี้พร้อมกัน
     ⚠️ เดิมใช้ "ต้องเคยเห็น loading" → ถ้าโหลดเสร็จก่อนแดชบอร์ดมา (การ์ดไม่ต้องโหลดใหม่) จะไม่พร้อมตลอด */
  const settleSig = `${cur?.id || ''}|${range.from}|${range.to}|${pg}`;
  const [armedSig, setArmedSig] = useState('');
  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => { if (live) setArmedSig(settleSig); });
    return () => { live = false; };
  }, [settleSig]);
  const settled = armedSig === settleSig && !busy;
  const alertReady = !editing && !!cur && settled && !loadErr && pageReady;
  /* ② กรองข้ามการ์ด — แท่งที่เลือก (ของผู้ดูคนนี้ ไม่ขึ้น URL) · เปลี่ยนแดชบอร์ด/เข้าตัวจัดหน้า = ล้าง */
  const selFor = `${cur?.id || ''}|${editing ? 1 : 0}|${pg}`;
  const [selState, setSelState] = useState(null);
  const sel = selState && selState.for === selFor ? selState.v : null;   // ผูกกับแดชบอร์ด/โหมด — เปลี่ยน = หลุดเอง (ไม่ setState ใน effect)
  const setSel = useCallback((v) => setSelState(v ? { for: selFor, v } : null), [selFor]);
  /* ⑨ รีเฟรชอัตโนมัติ */
  const autoMin = sp.get('auto') || '';
  const autoMs = AUTO_REFRESH.find(a => a.min === autoMin)?.ms || 0;
  const autoTick = useCallback(() => setReload(x => x + 1), []);   // ต้องคงตัว — usePolling ตั้งเวลาใหม่เมื่อ fn เปลี่ยน (การ์ดเซนเซอร์ render ทุกนาที)
  usePolling(autoTick, autoMs, { enabled: !!autoMs && !editing && !!cur, immediate: false });
  const gridRef = useRef(null);
  const ctx = { ...data, from: range.from, to: range.to, scale: range.scale, now: data.at || 0,   // เวลาที่โหลด (ใบค้างนานสุดนับถึงตอนโหลด)
    sessions: page.sessions, downtimes: page.downtimes, defects: page.defects, dtRolled: !!prod.dtRolled, prodErr: prod.err, prodAt: prod.at, lines: lineRows || [],
    page: { active: page.active, text: pageText }, sel: editing ? null : sel, setSel, canExport: !editing,
    sensorKinds: sensor.kinds, sensorCatalog: sensor.catalog, sensorMinute: sensor.minuteRows, sensorDaily: sensor.dailyRows,
    sensorAt: sensor.at, sensorErr: sensor.err, sensorLoading: sensor.loading,
    kpiDefs: kpi.defs, kpiEntries: kpi.entries, kpiPlans: kpi.plans, kpiErr: kpi.err,
    mtnRows: extra.mtnRows, storeRows: extra.storeRows, ncrRows: extra.ncrRows, claimRows: extra.claimRows, s5Rows: extra.s5Rows, p100Rows: extra.p100Rows,
    extraErr: extra.err, extraAt: extra.at || 0, extraScope: extra.scopeNote, canPage: (p) => canAccessPage(p, role),
    alertReady, dash: cur ? { id: cur.id, name: cur.name, owner: cur.created_by } : null };   // เวลาที่โหลด (ใบค้างนานสุดนับถึงตอนโหลด)
  /* แก้ได้ = ผู้สร้างที่ยังมีสิทธิ์ออกแบบ (ตรงกับ RLS) · admin แก้ของคนอื่นได้ทางฐาน (เก็บกวาด) แต่จอไม่ hardcode role (ด่าน page-no-role-eq-admin) */
  const canEditCur = designMode && !!cur && canDesign && cur.created_by === me;
  const versionOf = (k) => data.versions[data.defs.find(d => d.key === k)?.current_version_id] || null;

  /* ข้อ 10 ค่าตัวกรองตั้งต้น — เปิดแดชบอร์ด (จากรายการ/ตัวเลือก) = ใส่ค่าตั้งต้นของแดชบอร์ดนั้นลง URL
     เปิดจากลิงก์ที่ไม่มีตัวกรองเลย = ใส่ให้ครั้งเดียวต่อแดชบอร์ด · ลิงก์ที่มีตัวกรองอยู่แล้ว = ใช้ตามลิงก์ (แชร์ลิงก์ได้ตรง) */
  const defaultsOf = (d) => (schemaB && !onlySensor ? normSettings(d?.settings).defaults : null);
  const openDash = (d) => { const df = defaultsOf(d); merge({ dash: d?.id || null, ...(df ? paramsPatch(df) : {}) }); };
  const appliedRef = useRef('');
  useEffect(() => {
    if (!cur || editing || onlySensor || !schemaB || appliedRef.current === cur.id) return;
    appliedRef.current = cur.id;
    const df = st.defaults;
    const keepPg = sp.get('pg') || null;   // ลิงก์ที่ระบุแค่หน้า (?pg=) ยังได้ค่าตั้งต้น · หน้าในลิงก์ชนะ
    if (df && !hasFilterParams(sp, ['pg'])) merge({ ...paramsPatch(df), ...(keepPg ? { pg: keepPg } : {}) }, { replace: true });
  }, [cur, editing, onlySensor, schemaB, st.defaults, sp, merge]);
  /* ชุดตัวกรองที่บันทึกไว้ (bookmark) — ผู้ดูทุกคนเรียกใช้ได้ · บันทึก/ตั้งค่าตั้งต้น = เจ้าของแดชบอร์ด (สิทธิ์เดียวกับจัดหน้า) */
  const curParams = filterParamsOf(sp);
  const curBm = st.bookmarks.find(b => sameParams(b.params, curParams));
  const [bmName, setBmName] = useState(null);   // null = ไม่ได้พิมพ์ชื่อชุดใหม่
  const canEditView = !!cur && canDesign && cur.created_by === me && schemaB && !onlySensor;   // ตรงกับ RLS update (เจ้าของ)
  const saveSettings = async (next, what) => {
    const ok = checkWriteRows(await supabase.from('wf_dashboards').update({ settings: next }).eq('id', cur.id).select('id'), what);
    if (ok) { toast.success(tr('บันทึกแล้ว')); setListReload(x => x + 1); }
    return ok;
  };
  const onBookmark = async (v) => {
    if (v === '__new') { setBmName(''); return; }
    if (v === '__def') { await saveSettings(setDefaults(cur.settings || {}, curParams), tr('ตั้งค่าตัวกรองตั้งต้น')); return; }
    const b = st.bookmarks.find(x => x.id === v);
    if (b) merge(paramsPatch(b.params));
  };
  const saveBookmark = async () => {
    const r = addBookmark(cur.settings || {}, bmName || '', curParams);
    if (!r.id) { toast.error(tr('ใส่ชื่อชุดตัวกรองก่อน')); return; }
    if (await saveSettings(r.settings, tr('บันทึกชุดตัวกรอง'))) setBmName(null);
  };
  /* ข้อ 15 ทำสำเนา — สำเนาเป็นของคนกด · ไม่ติดการแชร์ของเดิม */
  const duplicate = async () => {
    const c = copyOf(cur, tr('สำเนา'));
    const { settings, share_users, ...base } = c;
    const row = { ...base, ...(schemaB ? { settings, share_users } : {}), created_by_name: fullName || null };
    setSaving(true);
    const res = await supabase.from('wf_dashboards').insert(row).select(schemaB ? DASH_COLS : DASH_COLS_A).single();
    setSaving(false);
    if (!checkWrite(res, tr('ทำสำเนาแดชบอร์ด')) || !res.data) return;
    toast.success(tr('ทำสำเนาแล้ว — แก้ต่อได้เลย'));
    setListReload(x => x + 1);
    merge({ dash: res.data.id });
    setDPage('');
    setDraft(draftOf(res.data));
  };
  /* ข้อ 15 ชื่อคนที่แชร์รายคน — อ่านจาก profiles (เฉพาะ id ที่ยังไม่รู้ชื่อ) */
  const shareIds = useMemo(() => [...new Set([...shareUsersOf(cur), ...shareUsersOf(draft)])], [cur, draft]);
  const missingNames = shareIds.filter(u => !(u in userNames)).join(',');
  useEffect(() => {
    if (!missingNames) return;
    let alive = true;
    fetchByIds(missingNames.split(','), (ids) => supabase.from('profiles').select('id, full_name').in('id', ids)).then(r => {
      if (!alive) return;
      setUserNames(m => { const n = { ...m }; missingNames.split(',').forEach(u => { if (!(u in n)) n[u] = ''; }); (r.rows || []).forEach(x => { n[x.id] = x.full_name || ''; }); return n; });
    });
    return () => { alive = false; };
  }, [missingNames]);
  const onUserName = (uid, name) => setUserNames(m => ({ ...m, [uid]: name || '' }));

  const save = async () => {
    const name = draft.name.trim();
    if (!name) { toast.error(tr('ใส่ชื่อแดชบอร์ดก่อน')); return; }
    const payload = { name, description: draft.description.trim() || null, cards: draft.cards, share_roles: draft.share_roles, share_sections: draft.share_sections,
      ...(schemaB ? { settings: draft.settings || {}, share_users: draft.share_users || [] } : {}) };
    setSaving(true);
    let ok, id = draft.id;
    if (draft.id) {
      ok = checkWriteRows(await supabase.from('wf_dashboards').update(payload).eq('id', draft.id).select('id'), tr('บันทึกแดชบอร์ด'));
    } else {
      const res = await supabase.from('wf_dashboards').insert({ ...payload, created_by_name: fullName || null }).select('id').single();
      ok = checkWrite(res, tr('สร้างแดชบอร์ด'));
      id = res.data?.id;
    }
    setSaving(false);
    if (!ok) return;
    toast.success(tr('บันทึกแล้ว'));
    setDraft(null);
    setListReload(x => x + 1);
    if (id) merge({ dash: id });
  };
  const del = async () => {
    if (!await askConfirm({ title: tr('ลบแดชบอร์ดนี้?'), message: `${draft.name} — ${tr('ลบแล้วคนที่ถูกแชร์จะไม่เห็นอีก (ใบงานไม่ถูกลบ)')}`, okLabel: tr('ลบ') })) return;
    setSaving(true);
    const ok = checkWriteRows(await supabase.from('wf_dashboards').delete().eq('id', draft.id).select('id'), tr('ลบแดชบอร์ด'));
    setSaving(false);
    if (!ok) return;
    setDraft(null);
    merge({ dash: null });
    setListReload(x => x + 1);
  };

  const pageFilterOn = !editing && !onlySensor && viewCards.some(cardFollowsPage);
  const doPrint = async () => {
    try {
      await printDashboard({ title: cur?.name || tr('แดชบอร์ด'), el: gridRef.current,
        meta: [`${tr('ช่วง')} ${range.from} – ${range.to}`, pageText, sel ? `${tr('กรองข้ามการ์ด')}: ${sel.label}` : '', `${tr('พิมพ์เมื่อ')} ${new Date().toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok' })}`].filter(Boolean) });
    } catch (e) { toast.error(`${tr('เปิดหน้าพิมพ์ไม่สำเร็จ')}: ${e?.message || e}`); }
  };
  const doPagePng = async () => {
    try { await exportPng(gridRef.current, cur?.name || 'dashboard', getComputedStyle(document.body).backgroundColor); }
    catch (e) { toast.error(`${tr('บันทึกรูปไม่สำเร็จ')}: ${e?.message || e}`); }
  };
  return (
    <div>
      {!listMode && <TimeRangeBar scale={range.scale} from={range.from} to={range.to} today={range.today} finest="day"
        onScale={range.setScale} onFrom={range.setFrom} onTo={range.setTo} onView={range.setView}
        onReload={() => setReload(x => x + 1)} loading={data.loading || prod.loading || kpi.loading} style={{ marginBottom: 12 }}
        clearKeep={['dash', 'auto']} onClear={sel ? () => setSel(null) : undefined}>
        {!editing && (
          <select value={cur?.id || ''} onChange={e => openDash(rows.find(d => d.id === e.target.value) || { id: e.target.value || null })} style={{ ...inp, width: 'auto', minWidth: 200 }} aria-label={tr('เลือกแดชบอร์ด')}>
            {!rows.length && <option value="">{tr('— ยังไม่มีแดชบอร์ด —')}</option>}
            {rows.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        {pageFilterOn && (
          <LineScopeSelect lines={lineRows || []} section={scope.section} line={scope.lineName} unit={scope.unit} index={orgIdx} onChange={scope.set} />
        )}
        {pageFilterOn && (
          <Segmented value={pageShift} onChange={(v) => merge({ shift: v || null }, { replace: true })} label={tr('กะ')}
            options={PAGE_SHIFTS.map(x => ({ value: x.key, label: x.key ? tr(x.label) : ALL.shift }))} />
        )}
        {!editing && cur && (
          <select value={autoMs ? autoMin : ''} onChange={e => merge({ auto: e.target.value || null }, { replace: true })} style={{ ...inp, width: 'auto' }}
            aria-label={tr('รีเฟรชอัตโนมัติ')} title={tr('รีเฟรชอัตโนมัติ (สำหรับจอ TV) — หยุดเองตอนไม่มีใครดูแท็บนี้')}>
            <option value="">{tr('🔁 ไม่รีเฟรชเอง')}</option>
            {AUTO_REFRESH.map(a => <option key={a.min} value={a.min}>🔁 {tr('ทุก')} {a.min} {tr('นาที')}</option>)}
          </select>
        )}
        {!editing && cur && !onlySensor && schemaB && (st.bookmarks.length > 0 || canEditView) && (
          <select value={curBm?.id || ''} onChange={e => onBookmark(e.target.value)} style={{ ...inp, width: 'auto', minWidth: 150 }}
            aria-label={tr('ชุดตัวกรอง')} title={tr('เรียกใช้ชุดตัวกรองที่บันทึกไว้ของแดชบอร์ดนี้')}>
            <option value="">{curBm ? curBm.name : tr('ชุดตัวกรอง…')}</option>
            {st.bookmarks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            {canEditView && <option value="__new">{tr('＋ บันทึกตัวกรองตอนนี้เป็นชุดใหม่…')}</option>}
            {canEditView && <option value="__def">{tr('ตั้งตัวกรองตอนนี้เป็นค่าตั้งต้น')}</option>}
          </select>
        )}
        {bmName !== null && !editing && cur && (
          <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input value={bmName} onChange={e => setBmName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveBookmark(); if (e.key === 'Escape') setBmName(null); }}
              style={{ ...inp, width: 170 }} placeholder={tr('ชื่อชุด เช่น PD3 กะเช้า')} aria-label={tr('ชื่อชุดตัวกรอง')} autoFocus />
            <button type="button" style={btn()} onClick={saveBookmark}>{tr('บันทึกชุด')}</button>
            <button type="button" style={ghost} onClick={() => setBmName(null)}>{tr('ยกเลิก')}</button>
          </span>
        )}
      </TimeRangeBar>}
      {pageFilterOn && scope.any && !scope.lineName && !orgIdx && (
        <div style={{ ...card, color: orgFailed ? 'var(--red)' : 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>
          ⚠️ {orgFailed ? `${tr('อ่านผังองค์กรไม่ได้ — กรองตามส่วนงาน/แผนกไม่ได้')}: ${orgFailed}` : tr('กำลังโหลดผังองค์กร — การ์ดข้อมูลผลิตยังว่างจนกว่าจะโหลดเสร็จ')}
        </div>
      )}
      {pageFilterOn && orgIdx && Array.isArray(pageLines) && !pageLines.length && (
        <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ขอบเขตที่เลือกไม่มีไลน์ผลิต — การ์ดข้อมูลผลิตจึงว่าง (ไม่ใช่ทั้งโรงงาน)')}</div>
      )}

      {list.err && <div style={{ ...card, color: 'var(--red)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('โหลดรายการแดชบอร์ดไม่ได้')}: {list.err}</div>}

      {!editing && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          {!listMode && !onlySensor && <button type="button" style={ghost} onClick={() => merge({ dash: null })} title={tr('กลับไปหน้ารายการแดชบอร์ดทั้งหมด')}>{tr('← รายการแดชบอร์ด')}</button>}
          <div style={{ minWidth: 0, flex: 1 }}>
            {listMode && !list.loading && !list.err && rows.length > 0 && <div style={{ fontWeight: 800, fontSize: 15 }}>{tr('แดชบอร์ดทั้งหมด')} ({rows.length})</div>}
            {cur && <div style={{ fontWeight: 800, fontSize: 15 }}>{cur.name}</div>}
            {cur?.description && <div style={muted}>{cur.description}</div>}
            {cur && <div style={muted}>{tr('สร้างโดย')} {cur.created_by_name || '—'}{cur.share_roles?.length ? ` · ${tr('แชร์ role')}: ${cur.share_roles.map(roleLabel).join(', ')}` : ''}{cur.share_sections?.length ? ` · ${tr('แชร์ส่วนงาน')}: ${cur.share_sections.join(', ')}` : ''}{shareUsersOf(cur).length ? ` · ${tr('แชร์รายคน')} ${shareUsersOf(cur).length} ${tr('คน')}` : ''}</div>}
          </div>
          {!designMode && canDesign && canAccessPage('/workflow-designer', role) && (
            <Link to={`/workflow-designer?tab=dash${cur ? `&dash=${encodeURIComponent(cur.id)}` : ''}`} style={{ ...ghost, textDecoration: 'none' }}>{tr('✎ จัดหน้า/สร้างที่ ออกแบบ e-Workflow ↗')}</Link>
          )}
          {designMode && canDesign && <button type="button" style={ghost} onClick={() => setPickTpl(true)}>{tr('➕ สร้างแดชบอร์ด')}</button>}
          {cur && viewCards.length > 0 && <button type="button" style={ghost} onClick={doPrint} title={tr('เปิดหน้าพิมพ์ทั้งหน้า — เลือก "บันทึกเป็น PDF" ได้')}>{tr('🖨 PDF')}</button>}
          {cur && viewCards.length > 0 && <button type="button" style={ghost} onClick={doPagePng} title={tr('บันทึกทั้งหน้าเป็นรูป PNG')}>{tr('🖼 รูปทั้งหน้า')}</button>}
          {designMode && canDesign && cur && !onlySensor && <button type="button" style={ghost} onClick={duplicate} disabled={saving} title={tr('คัดลอกแดชบอร์ดนี้เป็นของคุณแล้วแก้ต่อ (ไม่คัดลอกการแชร์)')}>{tr('⧉ ทำสำเนา')}</button>}
          {canEditCur && <button type="button" style={btn()} onClick={() => { setDPage(pg); setDraft(draftOf(cur)); }}>{tr('✎ จัดหน้า')}</button>}
        </div>
      )}

      {data.err && <div style={{ ...card, color: 'var(--red)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('โหลดข้อมูลใบงานไม่ได้ — ตัวเลขในการ์ดยังเชื่อไม่ได้')}: {data.err}</div>}
      {sensor.truncated && <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ค่าเซนเซอร์เยอะเกินเพดาน — การ์ด Machine Parameter โหลดได้ไม่ครบ ลองย่อช่วง/เลือกจุดน้อยลง')}</div>}
      {kpi.truncated && <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ค่า KPI เยอะเกินเพดาน — การ์ดสร้างเองแหล่ง KPI โหลดได้ไม่ครบ')}</div>}
      {extra.truncated && <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ข้อมูล MTN/Store/QA/5S/100P เยอะเกินเพดาน — การ์ดสร้างเองแหล่งนี้โหลดได้ไม่ครบ ลองย่อช่วงเวลา')}</div>}
      {prod.truncated && <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ข้อมูลผลิตเยอะเกินเพดาน — การ์ด OEE/Downtime โหลดได้ไม่ครบ ลองย่อช่วงเวลา')}</div>}
      {data.truncated && <div style={{ ...card, color: 'var(--amber)', fontWeight: 700, marginBottom: 12 }}>⚠️ {tr('ข้อมูลเยอะเกินเพดาน — โหลดได้ไม่ครบ ลองย่อช่วงเวลา')}</div>}

      {editing && isMobile && (
        <div style={{ ...card, textAlign: 'center', padding: '28px 16px' }}>
          <div style={{ fontSize: 28 }}>🖥️</div>
          <div style={{ fontWeight: 800, marginTop: 6 }}>{tr('ฟีเจอร์นี้ไม่รองรับมือถือ')}</div>
          <div style={muted}>{tr('กรุณาเปิดใช้งานบนคอมพิวเตอร์')}</div>
          <button type="button" style={{ ...ghost, marginTop: 10 }} onClick={() => setDraft(null)}>{tr('กลับไปดูแดชบอร์ด')}</button>
        </div>
      )}
      {editing && !isMobile && (
        <Designer draft={draft} setDraft={setDraft} ctx={ctx} sections={sections} saving={saving}
          onSave={save} onCancel={() => setDraft(null)} onDelete={del}
          page={dPage} setPage={setDPage} schemaB={schemaB} userNames={userNames} onUserName={onUserName} />
      )}

      {pickTpl && <TemplatePicker onClose={() => setPickTpl(false)} onPick={(k) => { setPickTpl(false); setDPage(''); setDraft(draftFromTemplate(k, EMPTY_DRAFT)); }} />}
      {listMode && !list.loading && !list.err && rows.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <SearchInput value={listQ} onChange={setListQ} fields="ชื่อ / คำอธิบาย / ผู้สร้าง / ชื่อการ์ด" />
            {listQ && <span style={muted}>{tr('พบ')} {shownRows.length} {tr('จาก')} {rows.length}</span>}
          </div>
          {shownRows.length ? <DashListTable rows={shownRows} onOpen={openDash} />
            : <div style={{ ...card, ...muted, textAlign: 'center' }}>{tr('ไม่พบแดชบอร์ดที่ตรงกับคำค้น')} "{listQ}" — {tr('มีทั้งหมด')} {rows.length} {tr('อัน')}</div>}
        </>
      )}
      {!editing && !list.loading && !list.err && !cur && !(listMode && rows.length > 0) && (
        <div style={{ ...card, textAlign: 'center', padding: '28px 16px' }}>
          <div style={{ fontWeight: 800 }}>{dashId ? tr('ไม่พบแดชบอร์ดนี้ หรือไม่ได้แชร์ให้คุณ') : onlySensor ? tr('ยังไม่มีแดชบอร์ดค่าเซนเซอร์ที่แชร์ให้คุณ') : tr('ยังไม่มีแดชบอร์ดที่คุณเห็น')}</div>
          <div style={muted}>{onlySensor ? tr('สร้างที่ ออกแบบ e-Workflow → ออกแบบแดชบอร์ด แล้วใส่การ์ด BI แหล่ง "เซนเซอร์" + แชร์ให้ role/ส่วนงาน — จะขึ้นที่แท็บนี้เอง') : !designMode ? tr('ให้ผู้ที่มีสิทธิ์ออกแบบสร้างที่ ออกแบบ e-Workflow → ออกแบบแดชบอร์ด แล้วแชร์ให้ role หรือส่วนงานของคุณ') : canDesign ? tr('กด "➕ สร้างแดชบอร์ด" เพื่อเริ่มจัดหน้า (ใช้บนคอมพิวเตอร์)') : tr('ให้ผู้ที่มีสิทธิ์ออกแบบสร้างแล้วแชร์ให้ role หรือส่วนงานของคุณ')}</div>
        </div>
      )}
      {!editing && cur && (
        <>
          {!viewCards.length && <div style={{ ...card, ...muted, textAlign: 'center' }}>{tr('แดชบอร์ดนี้ยังไม่มีการ์ด')}</div>}
          {hiddenCards > 0 && <div style={{ ...muted, marginBottom: 8 }}>{tr('ซ่อนการ์ดที่ไม่ใช่ค่าเซนเซอร์')} {hiddenCards} {tr('ใบ — ดูครบที่ ใบงานออนไลน์ → แดชบอร์ด')}</div>}
          {sel && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8, fontSize: 12.5 }}>
              <span style={{ fontWeight: 700, color: 'var(--accent)' }}>🔎 {tr('กรองข้ามการ์ด')}: {sel.label}</span>
              <span style={muted}>({tr('จากการ์ด')} {sel.cardTitle || '—'} · {tr('การ์ดที่ไม่มีมิตินี้ไม่ถูกกรอง')})</span>
              <button type="button" className="tbtn" style={chip} onClick={() => setSel(null)}>✕ {tr('ยกเลิกเลือก')}</button>
            </div>
          )}
          {pages.length > 1 && (
            <div style={{ marginBottom: 10, overflowX: 'auto', ...themeVars(st.theme) }}>
              <Segmented value={pg} onChange={(v) => merge({ pg: v === pages[0].id ? null : v })} label={tr('หน้าแดชบอร์ด')} options={pages.map(p => ({ value: p.id, label: p.name }))} />
            </div>
          )}
          <div ref={gridRef} style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : `repeat(${GRID_COLS}, minmax(0, 1fr))`, gap: 12, alignContent: 'start', opacity: data.loading || prod.loading ? 0.6 : 1, ...themeVars(st.theme) }}>
            {viewCards.map(c => <DashCard key={c.id} c={c} span={isMobile ? 1 : undefined} mobile={isMobile} ctx={ctx} err={data.loading ? null : cardError(c, data.defs, versionOf)} />)}
          </div>
        </>
      )}
      {onlySensor && cur && <div style={{ ...muted, marginTop: 12 }}>{tr('การ์ดเซนเซอร์ = ค่าเซนเซอร์เครื่องจักร (ทุกคนเห็นเลขเดียวกัน) · เก็บรายนาที 7 วัน')}</div>}
      {!onlySensor && (cur || editing) && <div style={{ ...muted, marginTop: 12 }}>🔒 {tr('ตัวเลขนับเฉพาะใบที่คุณมีสิทธิ์เห็น — คนอื่นดูแดชบอร์ดเดียวกันอาจเห็นเลขต่างกัน')}{viewCards.some(isProdCard) ? ` · ${tr('การ์ด OEE/Downtime/สร้างเอง (ข้อมูลผลิต) = ข้อมูลรายงานผลิตของไลน์ที่ตั้งในการ์ด (เหมือนหน้า OEE)')}` : ''}{viewCards.some(c => c.type === 'custom' && c.src === 'kpi') ? ` · ${tr('การ์ดแหล่ง KPI = ค่าที่กรอกไว้ในใบ KPI')}` : ''}{viewCards.some(isSensorCard) ? ` · ${tr('การ์ด Machine Parameter = ค่าเซนเซอร์เครื่องจักร (ทุกคนเห็นเลขเดียวกัน)')}` : ''}</div>}
    </div>
  );
}
