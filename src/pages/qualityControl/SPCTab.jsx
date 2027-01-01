/* 📦 SPCTab ของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useContext, useMemo, useState, useRef, useEffect, useCallback } from 'react';
import BusyButton from '../../components/BusyButton';
import SortTable from '../../components/SortTable';
import { ResponsiveContainer, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, ReferenceLine, Line, BarChart, Bar, Cell } from 'recharts';
import { chartAnim } from '../../utils/motion';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { qaWriteCtx } from '../../utils/qaViewScope';
import { canWriteLine, writeBlockText } from '../../utils/writeScope';
import LineSelect from '../../components/LineSelect';
import PartSelect from '../../components/PartSelect';
import InstrumentSelect from '../../components/InstrumentSelect';
import useColumnHistory from '../../utils/useColumnHistory';
import SearchSelect from '../../components/SearchSelect';
import FilterBar from '../../components/FilterBar';
import Segmented from '../../components/Segmented';
import SearchInput from '../../components/SearchInput';
import { usePageTools } from '../../components/Page';
import { ALL } from '../../utils/filterLabels';
import { fmtAxis, CELL_BAR_FILL } from '../../utils/chartAxis';
import { DeleteButton } from '../../components/IconButton';
import { tr as trI18n } from '../../utils/i18n';
import { itemAsChar, matchCharToItem, groupRowsByItem, sortPoints, POINT_FILTERS, pointPasses, CPK_OK, itemLabel } from '../../utils/qaSpcSource';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
/* 📥 CSV ค่าวัด SPC + สรุป Cp-Cpk (16/11) — CSV = เอกสาร ⇒ ชื่อไฟล์ผ่านทะเบียน /doc-forms */
import { downloadCsvDoc, csvText } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import { spcValuesFrom, qaSpcValueRows, csvStamp, QA_SPC_VALUE_HEADERS, QA_SPC_SUMMARY_HEADERS, qaSpcSummaryRows } from '../../utils/qaCsvRows';
import { askConfirm } from '../../utils/askConfirm';
import { computeSPC, mean } from '../../utils/spcCalc';   // สูตร SPC กลาง (26/11)
import { getWorkDate, getCurrentShift } from '../../utils/workDate';
import { Field, KpiCard, Modal, btnSt, cardSt, fmtD, ghostBtn, inputSt, tdSt, thSt } from './shared';
import Icon from '../../components/Icon';
import { useFieldCheck } from '../../components/Field';

/* กฎค่าผิด/ถูก (UI §6.63) */
const CHAR_RULES = { part_no: { required: true }, characteristic: { required: true } };
const charCross = (f) => (f.usl !== '' && f.lsl !== '' && Number(f.usl) <= Number(f.lsl)
  ? { usl: { level: 'error', msg: trI18n("USL ต้องมากกว่า LSL") } } : {});

/* ── SPC — สูตรย้ายไป src/utils/spcCalc.js (26/11 · ใช้ร่วมกับ SPC อุปกรณ์ AM/PM · ห้ามก๊อปสูตรกลับมา) ── */

const cpkColor = v => v == null ? 'var(--muted)' : v >= 1.67 ? '#22c55e' : v >= 1.33 ? '#4d9fff' : v >= 1.0 ? '#f59e0b' : '#ef4444';
const cpkVerdict = v => v == null ? '—' : v >= 1.67 ? 'ดีเยี่ยม' : v >= 1.33 ? 'ผ่านเกณฑ์ (≥1.33)' : v >= 1.0 ? 'เฝ้าระวัง — ต่ำกว่า 1.33' : 'ไม่ผ่าน — ต้องแก้ไข process';
const fmtNum = (v, d = 3) => v == null || !Number.isFinite(v) ? '—' : Number(v).toFixed(d);

/* ════════════════════════════════════════════════════════════════════════
   TAB 2 — SPC / Process Capability
   ════════════════════════════════════════════════════════════════════════ */
/* แหล่งค่าวัดของแท็บ SPC (13/11) — ไทยเก็บที่นี่ แปลตอนวาด (i18n §รอบ 3c) */
const SPC_SRC_SEG = [
  { value: 'sheet', label: 'จากใบตรวจ (อัตโนมัติ)' },
  { value: 'manual', label: 'จุดควบคุมที่ตั้งเอง' },
];
const EMPTY_CHAR = { part_no: '', part_name: '', line_name: '', characteristic: '', unit: 'mm', nominal: '', usl: '', lsl: '', subgroup_size: 5, gauge: '', control_method: '' };

export function SPCTab({ lineObjs, canRecord, canManage, canExport = false, partOpts = [], instruments = [] }) {
  const { fullName, role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  /* 🔐 จุดควบคุม SPC ผูกไลน์ ⇒ ลงค่าวัด/ลบค่าวัด/แก้ spec ได้เฉพาะไลน์ส่วนงานตัวเอง (audit 15/10)
     เดิม `loadChars()` ดึงทุกไลน์ ⇒ เลือกจุดของไลน์อื่นแล้วลงค่าทับ Cpk ของเขาได้
     ขา QA ถือ `scope:all_units` จึงไม่กระทบ */
  // ✍️ QA ใหญ่สุด — คนฝ่ายคุณภาพแก้ได้ทุกไลน์ (utils/qaViewScope.qaWriteCtx · 19/10)
  const wctx = useMemo(() => qaWriteCtx({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx }, lineObjs),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, lineObjs]);
  // 📜 ค่าที่เคยบันทึกใน qa_characteristics (Main) — พาร์ท/เกจที่ทะเบียนยังไม่มี ยังเลือกซ้ำได้ ไม่หายเงียบ (2026-09-07)
  const partHist = useColumnHistory(supabase, 'qa_characteristics', 'part_no', { upper: true });
  const gaugeHist = useColumnHistory(supabase, 'qa_characteristics', 'gauge');
  const [chars, setChars] = useState([]);
  const [selId, setSelId] = useState(null);
  const [rows, setRows] = useState([]);          // measurements ของ characteristic ที่เลือก
  const [limitN, setLimitN] = useState(25);      // จำนวน subgroup ล่าสุดที่ใช้คำนวณ
  const [charModal, setCharModal] = useState(null); // null | { ...form }
  const charFc = useFieldCheck(charModal, CHAR_RULES, charCross);
  const [readings, setReadings] = useState([]);  // ค่าที่กำลังกรอก
  const measBusyRef = useRef(false);              // กันแตะบันทึกเบิ้ล = subgroup ซ้ำ ⇒ Cp/Cpk เพี้ยน (audit handheld 2026-10-20)
  const [loading, setLoading] = useState(false);
  /* 📋 แหล่งค่าวัด (13/11) — 'sheet' = ค่าที่ QA กรอกในใบตรวจ (อ่านตรง ไม่คัดลอก · utils/qaSpcSource)
     'manual' = จุดควบคุมที่ตั้งเอง + กรอกค่าที่แท็บนี้ (qa_measurements · ของเดิม) */
  const [src, setSrc] = useState('sheet');
  const [items, setItems] = useState([]);
  const [itemsErr, setItemsErr] = useState(null);
  const [itemId, setItemId] = useState(null);
  const [partId, setPartId] = useState(null);
  const [partRes, setPartRes] = useState({ part: null, byItem: new Map(), err: null, loading: true });
  const [pointQ, setPointQ] = useState('');
  const [pointFilter, setPointFilter] = useState('all');
  /* 🔗 30/11 (คำสั่ง user "แก้ให้ลิ้งกันทั้งหมดเลย") — ไลน์ที่กรอง = ขอบเขตของหน้า (URL ชุดกลาง)
     แท็บของหน้านี้ unmount เมื่อสลับ ⇒ เดิมกรองไลน์ไว้แล้วสลับแท็บ = หาย ต้องเลือกใหม่ทุกครั้ง */
  const pageScope = usePageScope();
  const partLine = pageScope.lineName;               // กรองชิ้นงานตามไลน์ ('' = ทุกไลน์)
  const [manualPart, setManualPart] = useState('');  // โหมดตั้งเอง: กรองจุดควบคุมตามพาร์ท

  const selItem = items.find(i => i.id === itemId) || null;
  const sel = src === 'sheet' ? itemAsChar(selItem) : (chars.find(c => c.id === selId) || null);
  const selWrite = canWriteLine(wctx, sel?.line_name, lineObjs);
  const isSheet = src === 'sheet';
  // จุดควบคุมที่ตั้งเองซ้ำกับจุดในใบตรวจ ⇒ ชี้ไปกราฟจากใบตรวจ (ค่าจริงอยู่ที่นั่น)
  const matchedItem = !isSheet && sel ? matchCharToItem(sel, items) : null;

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.from('qa_inspection_items')
        .select('id, part_id, balloon_no, characteristic, unit, nominal, lsl, usl, is_active, qa_parts(part_no, part_name, line_name)')
        .eq('item_type', 'variable').eq('is_active', true).limit(1000);
      if (!alive) return;
      if (error) { setItemsErr(error.message); return; }
      const list = (data || []).filter(i => i.qa_parts)
        .sort((a, b) => (a.qa_parts.part_no || '').localeCompare(b.qa_parts.part_no || '')
          || String(a.balloon_no || '').localeCompare(String(b.balloon_no || ''), undefined, { numeric: true }));
      setItems(list);
      setItemsErr((data || []).length >= 1000 ? 'จุดตรวจเกิน 1,000 จุด — ลิสต์อาจไม่ครบ' : null);
      setPartId(prev => prev && list.some(i => i.part_id === prev) ? prev : (list[0]?.part_id ?? null));
    })();
    return () => { alive = false; };
  }, []);

  const loadChars = useCallback(async () => {
    const { data } = await supabase.from('qa_characteristics').select('*').order('part_no').order('characteristic');
    setChars(data || []);
    setSelId(prev => prev && (data || []).some(c => c.id === prev) ? prev : (data?.[0]?.id ?? null));
  }, []);
  useEffect(() => { loadChars(); }, [loadChars]);

  /* 🔴 stale-response: สลับค่าที่ควบคุมเร็วๆ แล้วคำตอบเก่ามาทีหลัง = กราฟของอีกตัวทับ (db-write-rules ข้อ 4) */
  const rowsReq = useRef(0);
  const loadRows = useCallback(async (source, charId, n) => {
    const req = ++rowsReq.current;
    if (!charId) { setRows([]); return; }
    setLoading(true);
    const { data, error } = await supabase.from('qa_measurements')
      .select('id, work_date, shift, readings, operator_name, note, created_at')
      .eq('characteristic_id', charId)
      .order('work_date', { ascending: false }).order('created_at', { ascending: false })
      .limit(n);
    if (req !== rowsReq.current) return;
    if (error) toast.error(`${trI18n("โหลดค่าที่วัดไม่สำเร็จ")}: ${error.message}`);
    setRows((data || []).reverse()); // เรียงเก่า→ใหม่สำหรับกราฟ
    setLoading(false);
  }, []);
  useEffect(() => { if (src === 'manual') loadRows('manual', selId, limitN); }, [src, selId, limitN, loadRows]);

  /* 🎛️ ตัวกรอง (13/11 · user "ควรกรองชิ้นงานได้ และกรองจุด") — ชิ้นงาน → ตารางสรุปทุกจุดของชิ้นงานนั้น → กดจุดดูกราฟ */
  const partOpts2 = useMemo(() => {
    const m = new Map();
    for (const i of items) {
      const cur = m.get(i.part_id) || { id: i.part_id, p: i.qa_parts, n: 0 };
      cur.n += 1; m.set(i.part_id, cur);
    }
    return [...m.values()].map(x => ({
      id: x.id, label: x.p.part_no, name: x.p.part_name || '', line: x.p.line_name || '', n: x.n,
    })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }, [items]);
  /* 🔽 เลือกชิ้นงาน (15/11 "เลือกยาก" → 16/11 "ไม่ใช่การ์ดรกๆ เอาเป็นดรอปดาวเลือก") — ไลน์ → ดรอปดาวน์ค้นหาได้ในแถบกรอง */
  const partLineSet = useMemo(() => new Set(partOpts2.map(p => p.line).filter(Boolean)), [partOpts2]);
  const partLineObjs = useMemo(() => lineObjs.filter(l => partLineSet.has(l.name)), [lineObjs, partLineSet]);
  const partSelOpts = useMemo(() => partOpts2
    .filter(p => !partLine || p.line === partLine || p.id === partId)
    .map(p => ({
      id: p.id, label: p.label, lead: p.label, title: p.name || '—',
      sub: `${p.line || trI18n('ไม่ระบุไลน์')} · ${p.n} ${trI18n('จุดวัดค่า')}`,
      keywords: `${p.name} ${p.line}`,
    })), [partOpts2, partLine, partId]);
  const pickPart = (id) => { setPartId(id); setItemId(null); setPointQ(''); };
  // โหมดตั้งเอง: พาร์ทของจุดควบคุม + จุดที่ผ่านตัวกรองพาร์ท
  const manualParts = useMemo(() => [...new Set(chars.map(c => c.part_no).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [chars]);
  const shownChars = useMemo(() => chars.filter(c => !manualPart || c.part_no === manualPart), [chars, manualPart]);
  const partItems = useMemo(() => items.filter(i => i.part_id === partId), [items, partId]);
  // ผลตรวจทั้งชิ้นงานโหลดครั้งเดียว (ทุกหน้า · ไม่ชนเพดาน 1000) แล้วแตกรายจุด — ตารางสรุปกับกราฟใช้ชุดเดียวกัน
  useEffect(() => {
    if (!partId) { setPartRes({ part: null, byItem: new Map(), err: null, loading: false }); return; }
    let alive = true;
    setPartRes({ part: partId, byItem: new Map(), err: null, loading: true });
    (async () => {
      const { rows, error, truncated } = await fetchAllPages(() => supabase.from('qa_inspection_results')
        .select('id, item_id, values_json, judgement, recorded_by, recorded_at, qa_inspection_sheets!inner(part_id, work_date, shift, round_no, inspector_name)')
        .eq('qa_inspection_sheets.part_id', partId).eq('item_type', 'variable'));
      if (!alive) return;
      setPartRes({ part: partId, byItem: groupRowsByItem(rows), loading: false,
        err: error ? `${trI18n("โหลดค่าจากใบตรวจไม่สำเร็จ")}: ${error}` : truncated ? 'ค่าวัดของชิ้นงานนี้เยอะเกินเพดาน — แสดงไม่ครบ' : null });
    })();
    return () => { alive = false; };
  }, [partId]);
  const pointStats = useMemo(() => sortPoints(partItems.map(it => {
    const rws = (partRes.byItem.get(it.id) || []).slice(-limitN);
    const r = rws.length ? computeSPC(rws, itemAsChar(it)) : null;
    const last = rws.length ? rws[rws.length - 1] : null;
    return { it, balloon: it.balloon_no, n: rws.length, mean: r?.xbarbar ?? null, cpk: r?.cpk ?? null,
      oos: r?.oos || 0, last: last?.readings?.[0] ?? null, lastDate: last?.work_date || null,
      /* 📥 ช่องเพิ่มสำหรับไฟล์ CSV สรุป (16/11) — จอยังโชว์แค่ 4 ช่องเดิม แต่ไฟล์เอาไปทำรายงาน
         ⇒ ค่าที่คิดไม่ได้ต้องเป็น null (ไฟล์เขียนช่องว่าง) ห้าม 0 */
      cp: r?.cp ?? null, pp: r?.pp ?? null, ppk: r?.ppk ?? null,
      sigmaWithin: r?.sigmaWithin ?? null, sigmaOverall: r?.sigmaOverall ?? null };
  })), [partItems, partRes, limitN]);
  const pointCounts = useMemo(() => Object.fromEntries(POINT_FILTERS.map(f => [f.value, pointStats.filter(s => pointPasses(s, f.value)).length])), [pointStats]);
  const shownPoints = useMemo(() => {
    const q = pointQ.trim().toLowerCase();
    return pointStats.filter(s => pointPasses(s, pointFilter)
      && (!q || `${s.it.balloon_no || ''} ${s.it.characteristic || ''}`.toLowerCase().includes(q)));
  }, [pointStats, pointFilter, pointQ]);
  // ชิ้นงานเปลี่ยน/จุดที่เลือกไม่อยู่ในชิ้นงาน ⇒ เลือกจุดที่แย่สุดที่มีค่าให้เอง (ตารางเรียงแย่สุดก่อนแล้ว)
  useEffect(() => {
    // ⚠️ รอผลของชิ้นงานนี้จริงก่อน — เลือกตอนยังโหลดไม่เสร็จ = ได้จุดแรกแทนจุดที่แย่สุด
    if (!isSheet || partRes.loading || partRes.part !== partId) return;
    if (itemId && partItems.some(i => i.id === itemId)) return;
    setItemId((pointStats.find(s => s.n) || pointStats[0])?.it.id ?? null);
  }, [isSheet, partRes.loading, partRes.part, partId, partItems, pointStats, itemId]);
  /* กราฟ/ตารางค่าของจุดที่เลือก = ชุดเดียวกับตารางสรุป (ไม่ยิงคิวรีซ้ำ)
     🔴 derive ตรงๆ ห้ามส่งผ่าน state `rows` ร่วมกับโหมดตั้งเอง (15/11 · เจอใน harness): สลับโหมดแล้ว
        render รอบแรกยังเป็นค่าวัดของอีกโหมด ⇒ วาดผิดชุด/จอพัง (`readings[0]` ของแถวคนละรูป) */
  const sheetRows = useMemo(() => (partRes.byItem.get(itemId) || []).slice(-limitN), [partRes, itemId, limitN]);
  const viewRows = isSheet ? sheetRows : rows;
  const viewLoading = isSheet ? partRes.loading : loading;

  useEffect(() => {
    setReadings(Array(sel?.subgroup_size || 1).fill(''));
  }, [selId, sel?.subgroup_size]);

  const spcRaw = useMemo(() => sel ? computeSPC(viewRows, sel) : null, [viewRows, sel]);
  // แถวที่จำนวนค่าวัดไม่ตรง n ถูกตัดออกจากการคำนวณ (ค่าคงที่ SPC ผูกกับ n คงที่ —
  // กลุ่มไม่เท่ากันทำ Cpk เฟ้อแบบ false pass) · allExcluded = ตัดหมดทุกแถว → ไม่มีอะไรคำนวณได้
  const spc = spcRaw && !spcRaw.allExcluded ? spcRaw : null;
  const spcExcluded = spcRaw?.excluded || 0;

  const hist = useMemo(() => {
    if (!spc || spc.all.length < 2) return [];
    const lo = Math.min(...spc.all, ...(spc.lsl != null ? [spc.lsl] : []));
    const hi = Math.max(...spc.all, ...(spc.usl != null ? [spc.usl] : []));
    if (hi <= lo) return [];
    const bins = 12, w = (hi - lo) / bins;
    const arr = Array.from({ length: bins }, (_, i) => ({
      x: +(lo + (i + 0.5) * w).toFixed(3), from: lo + i * w, to: lo + (i + 1) * w, count: 0,
    }));
    spc.all.forEach(v => {
      const i = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / w)));
      arr[i].count += 1;
    });
    return arr;
  }, [spc]);

  const saveChar = async () => {
    const f = charModal;
    if (!charFc.attempt()) return;
    /* 🔐 ด่านซ้ำตอนเขียนจริง — ไลน์ปลายทางมาจากฟอร์ม (เปลี่ยนได้) */
    const wc = canWriteLine(wctx, f.line_name, lineObjs);
    if (!wc.ok) { toast.info(writeBlockText(wc, { what: trI18n("จุดควบคุมของไลน์นี้") })); return; }
    const payload = {
      part_no: f.part_no.trim(), part_name: f.part_name.trim() || null, line_name: f.line_name || null,
      characteristic: f.characteristic.trim(), unit: f.unit.trim() || null,
      nominal: f.nominal === '' ? null : Number(f.nominal),
      usl: f.usl === '' ? null : Number(f.usl),
      lsl: f.lsl === '' ? null : Number(f.lsl),
      subgroup_size: Number(f.subgroup_size) || 1,
      gauge: f.gauge.trim() || null, control_method: f.control_method.trim() || null,
      // สวิตช์ ใช้งาน/ปิดใช้งาน ในโมดัล — เดิมไม่ได้ส่งค่า ⇒ กดบันทึกแล้วไม่เปลี่ยนจริง (audit 19/10)
      ...(f.id ? { is_active: !!f.is_active } : {}),
    };
    const { error } = f.id
      ? await supabase.from('qa_characteristics').update(payload).eq('id', f.id)
      : await supabase.from('qa_characteristics').insert({ ...payload, created_by: fullName || null });
    if (error) { toast.error(`${trI18n("บันทึกไม่สำเร็จ")}: ${error.message}`); return; }
    toast.success(trI18n("บันทึกจุดควบคุมแล้ว ✓"));
    setCharModal(null);
    loadChars();
  };

  const saveMeasurement = async () => {
    if (measBusyRef.current) return;
    measBusyRef.current = true;
    try { await saveMeasurementInner(); } finally { measBusyRef.current = false; }
  };
  const saveMeasurementInner = async () => {
    if (!sel) return;
    if (!selWrite.ok) { toast.info(writeBlockText(selWrite, { what: trI18n("ผลวัดของไลน์นี้") })); return; }
    const vals = readings.map(v => Number(v));
    if (readings.some(v => v === '' || !Number.isFinite(Number(v)))) { toast.error(`${trI18n("กรอกค่าวัดให้ครบ")} ${sel.subgroup_size} ${trI18n("ค่า")}`); return; }
    const { error } = await supabase.from('qa_measurements').insert({
      characteristic_id: sel.id, work_date: getWorkDate(), shift: getCurrentShift(),
      readings: vals, operator_name: fullName || null, created_by: fullName || null,
    });
    if (error) { toast.error(`${trI18n("บันทึกไม่สำเร็จ")}: ${error.message}`); return; }
    toast.success(trI18n("บันทึกผลวัดแล้ว ✓"));
    setReadings(Array(sel.subgroup_size).fill(''));
    loadRows('manual', sel.id, limitN);
  };

  const delMeasurement = async (id) => {
    if (!selWrite.ok) { toast.info(writeBlockText(selWrite, { what: trI18n("ผลวัดของไลน์นี้") })); return; }
    if (!await askConfirm(trI18n("ลบผลวัดชุดนี้?"))) return;
    const { error } = await supabase.from('qa_measurements').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    toast.success(trI18n("ลบแล้ว"));
    loadRows('manual', selId, limitN);
  };

  const dot = (key) => (props) => {
    const { cx, cy, payload } = props;
    const bad = key === 'xbar' ? (payload.oocX || payload.run) : payload.oocR;
    return <circle key={props.index} cx={cx} cy={cy} r={bad ? 4.5 : 2.8} fill={bad ? 'var(--red)' : 'var(--blue)'} stroke={bad ? '#fff' : 'none'} strokeWidth={bad ? 1 : 0} />;
  };

  const violations = spc ? spc.points.filter(p => p.oocX || p.oocR || p.run) : [];

  /* ── 📥 CSV ค่าวัด + สรุป Cp-Cpk (16/11 · feedback ประชุม "export ผลตรวจเป็น CSV … และ SPC") ──
     🔴 egress = 0 คิวรีเพิ่ม — ใช้ชุดข้อมูลเดียวกับที่กราฟ/ตารางบนจอคิดอยู่แล้ว
        (โหมดใบตรวจ = `partRes.byItem` ที่ `fetchAllPages` ดึงมา · โหมดตั้งเอง = `rows`)
     🔴 ไฟล์ = หน้าต่างเดียวกับจอ (ล่าสุด N ค่า/จุด) ⇒ ติด `lastN` ไว้ที่ชื่อไฟล์ ไม่ให้เข้าใจว่าเป็นทั้งหมด
     🔴 โหลดมาไม่ครบ (error/ชนเพดาน) = ถามก่อนดาวน์โหลด + ติด "ไม่ครบ" ที่ชื่อไฟล์ ห้ามส่งไฟล์ขาดเงียบๆ */
  useEffect(() => { loadDocForms().catch(() => { /* ไม่ได้เลขฟอร์ม = ชื่อไฟล์เดิม ไม่ล้ม */ }); }, []);
  const partLabel = partOpts2.find(o => o.id === partId)?.label || '';
  const askIfPartial = async () => {
    if (!isSheet || !partRes.err) return true;
    toast.error(`${trI18n("ข้อมูลไม่ครบ")}: ${partRes.err}`);
    return await askConfirm(`⚠️ ${partRes.err}\n\n${trI18n("ไฟล์ที่ได้จะไม่ครบ (ชื่อไฟล์จะติดคำว่า \"ไม่ครบ\")\\nดาวน์โหลดต่อไหม")}?`);
  };
  const partialTag = () => (isSheet && partRes.err ? 'ไม่ครบ' : '');

  const exportSpcValues = async () => {
    const groups = isSheet
      ? partItems
        .map(it => ({ point: itemAsChar(it), values: spcValuesFrom((partRes.byItem.get(it.id) || []).slice(-limitN)) }))
        .filter(g => g.values.length)
      : (sel ? [{ point: sel, values: spcValuesFrom(rows) }] : []);
    const csvRows = qaSpcValueRows(groups);
    if (!csvRows.length) { toast.info(trI18n('ยังไม่มีค่าวัดให้ส่งออก')); return; }
    if (!await askIfPartial()) return;
    const name = isSheet
      ? csvStamp(['qa_spc_values', partLabel, `last${limitN}`, partialTag()])
      : csvStamp(['qa_spc_values', sel?.part_no, sel?.characteristic, `last${limitN}`]);
    downloadCsvDoc('csv_qa_spc_values', name, csvText(QA_SPC_VALUE_HEADERS, csvRows));
    toast.success(`${trI18n("ส่งออก")} ${csvRows.length.toLocaleString()} ${trI18n("ค่าวัด จาก")} ${groups.length} ${trI18n("จุด")} ✓`);
  };

  const exportSpcSummary = async () => {
    const stats = pointStats.map(st => ({
      point: itemAsChar(st.it),
      n: st.n, mean: st.mean, sigmaWithin: st.sigmaWithin, sigmaOverall: st.sigmaOverall,
      cp: st.cp, cpk: st.cpk, pp: st.pp, ppk: st.ppk, oos: st.oos, last: st.last, lastDate: st.lastDate,
    }));
    if (!stats.length) { toast.info(trI18n('ชิ้นงานนี้ยังไม่มีจุดวัดค่าแบบตัวเลข')); return; }
    if (!await askIfPartial()) return;
    downloadCsvDoc('csv_qa_spc_summary', csvStamp(['qa_spc_summary', partLabel, `last${limitN}`, partialTag()]),
      csvText(QA_SPC_SUMMARY_HEADERS, qaSpcSummaryRows(stats)));
    toast.success(`${trI18n("ส่งออกสรุป")} ${stats.length} ${trI18n("จุด")} ✓`);
  };

  const hosted = usePageTools(canExport ? [
    { key: 'export', label: 'CSV ค่าวัด', onClick: () => exportSpcValues() },
    isSheet && { key: 'cpk', label: 'CSV สรุป Cpk', glyph: '⬇️', onClick: () => exportSpcSummary() },
  ].filter(Boolean) : null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* 🎛️ แถบกรอง (13/11) — แหล่งค่าวัด → ชิ้นงาน → แสดงจุดแบบไหน → ค้นจุด · ตารางสรุปจุดอยู่ข้างล่าง */}
      <FilterBar>
        <Segmented label={trI18n('แหล่งค่าวัด')} value={src} onChange={setSrc} options={SPC_SRC_SEG} />
        {isSheet ? (
          <>
            <LineSelect lines={partLineObjs} value={partLine} onChange={(v) => pageScope.setLineName(v, partLineObjs)} placeholder={ALL.line} includeSupport />
            {/* 🔽 เลือกชิ้นงาน = ดรอปดาวน์ค้นหาได้ (16/11 · user "ไม่ใช่การ์ดรกๆ เอาเป็นดรอปดาวเลือก") — กรองตามไลน์ที่เลือกข้างหน้า */}
            <SearchSelect topSearch value={partId || ''} options={partSelOpts} style={{ minWidth: 'min(300px, 100%)' }}
              placeholder={trI18n('— เลือกชิ้นงาน (พิมพ์ค้นเลขพาร์ท/ชื่อ) —')}
              emptyText={partOpts2.length ? trI18n('ไม่มีพาร์ทที่ตรงตัวกรอง') : trI18n('ยังไม่มีพาร์ทที่ตั้งจุดวัดค่าไว้ (ตั้งที่ /qa-setup)')}
              onChange={({ id }) => { if (id) pickPart(id); }} />
            <Segmented label={trI18n('แสดง')} value={pointFilter} onChange={setPointFilter}
              options={POINT_FILTERS.map(f => ({ ...f, label: `${trI18n(f.label)} ${pointCounts[f.value] ?? 0}` }))} />
            <SearchInput value={pointQ} onChange={setPointQ} fields={trI18n("เลขบอลลูน / ชื่อจุด")} />
          </>
        ) : (
          <>
          <select value={manualPart} onChange={e => {
            const v = e.target.value; setManualPart(v);
            const first = chars.find(c => !v || c.part_no === v);
            if (first && !(selId && chars.some(c => c.id === selId && (!v || c.part_no === v)))) setSelId(first.id);
          }} aria-label={trI18n('พาร์ท')}>
            <option value="">{trI18n('ทุกพาร์ท')} ({chars.length})</option>
            {manualParts.map(pn => <option key={pn} value={pn}>{pn} ({chars.filter(c => c.part_no === pn).length})</option>)}
          </select>
          <select value={selId || ''} onChange={e => setSelId(e.target.value || null)} aria-label={trI18n('จุดควบคุม')}>
            {chars.length === 0 && <option value="">{trI18n('— ยังไม่มีจุดควบคุม กด "+ เพิ่มจุดควบคุม" —')}</option>}
            {shownChars.map(c => (
              <option key={c.id} value={c.id}>
                {c.part_no} · {c.characteristic}{c.unit ? ` (${c.unit})` : ''}{c.is_active ? '' : trI18n(" [ปิดใช้งาน]")}
              </option>
            ))}
          </select>
          </>
        )}
        <select value={limitN} onChange={e => setLimitN(Number(e.target.value))} aria-label={trI18n('จำนวนค่าล่าสุดที่ใช้คำนวณ')}>
          {(isSheet ? [25, 50, 100, 200] : [25, 50, 100]).map(n => <option key={n} value={n}>{trI18n('ล่าสุด')} {n} {isSheet ? trI18n('ค่า') : trI18n('กลุ่ม')}</option>)}
        </select>
        <span className="spacer" />
        {/* 📥 ปุ่ม export อยู่หลัง spacer ตามลำดับมาตรฐานของแถบกรอง (UI-STANDARD §3 ข้อ 1) */}
        {canExport && !hosted && (
          <>
            <button style={ghostBtn} onClick={exportSpcValues}
              title={trI18n('ค่าวัดทุกค่า 1 แถว = 1 ค่า (วันงาน/กะ/รอบ/ชิ้น + LSL-USL) — เอาไปทำกราฟควบคุมใน Excel ได้ตรงๆ')}>
              {trI18n('CSV ค่าวัด')}
            </button>
            {isSheet && (
              <button style={ghostBtn} onClick={exportSpcSummary}
                title={trI18n('สรุปทุกจุดวัดของชิ้นงานนี้ (n / Mean / σ / Cp / Cpk / Pp / Ppk / ค่าหลุด spec) — ช่องว่าง = คิดไม่ได้ ไม่ใช่ 0')}>
                {trI18n('CSV สรุป Cpk')}
              </button>
            )}
          </>
        )}
        {canManage && !isSheet && (
          <>
            <button style={btnSt()} onClick={() => setCharModal({ ...EMPTY_CHAR })}>{trI18n('+ เพิ่มจุดควบคุม')}</button>
            {sel && <button style={ghostBtn} onClick={() => setCharModal({
              ...sel,
              nominal: sel.nominal ?? '', usl: sel.usl ?? '', lsl: sel.lsl ?? '',
              part_name: sel.part_name || '', line_name: sel.line_name || '', unit: sel.unit || '',
              gauge: sel.gauge || '', control_method: sel.control_method || '',
            })}>{trI18n('แก้ไข')}</button>}
          </>
        )}
      </FilterBar>

      {isSheet && itemsErr && <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠️ {itemsErr}</div>}
      {isSheet && !itemsErr && items.length > 0 && !partOpts2.length && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีพาร์ทที่ตั้งจุดวัดค่าไว้ (ตั้งที่ /qa-setup)')}</div>
      )}

      {/* 📋 ตารางสรุปทุกจุดของชิ้นงาน — เรียงแย่สุดก่อน · กดแถว = ดูกราฟจุดนั้น */}
      {isSheet && (
        <div style={{ ...cardSt, padding: 0 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', padding: '12px 14px 8px' }}>
            <span style={{ fontWeight: 800, fontSize: 13.5 }}><Icon glyph="📋" size="1em" /> {trI18n('จุดวัดค่าของชิ้นงาน')} {partOpts2.find(o => o.id === partId)?.label || ''}</span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {trI18n('แสดง')} {shownPoints.length}/{pointStats.length} {trI18n('จุด')} · {trI18n('คิดจากค่าล่าสุด')} {limitN} {trI18n('ค่าต่อจุด')} · {trI18n('เรียงจุดที่แย่สุดขึ้นก่อน · กดแถวเพื่อดูกราฟ')}
            </span>
            {partRes.loading && <span className="filter-count">{trI18n('กำลังโหลด…')}</span>}
          </div>
          {partRes.err && <div style={{ fontSize: 12, color: 'var(--red)', padding: '0 14px 8px' }}>⚠️ {partRes.err}</div>}
          <div className="table-sticky" style={{ maxHeight: 320, overflow: 'auto' }}>
            <SortTable style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thSt}>#</th><th style={thSt}>{trI18n('จุดวัด')}</th><th style={thSt}>Spec (LSL – USL)</th>
                <th style={{ ...thSt, textAlign: 'right' }}>n</th><th style={{ ...thSt, textAlign: 'right' }}>Mean</th>
                <th style={{ ...thSt, textAlign: 'right' }}>Cpk</th><th style={{ ...thSt, textAlign: 'right' }}>{trI18n('หลุด spec')}</th>
                <th style={{ ...thSt, textAlign: 'right' }}>{trI18n('ค่าล่าสุด')}</th>
              </tr></thead>
              <tbody>
                {shownPoints.map(st => {
                  const on = st.it.id === itemId;
                  return (
                    <tr key={st.it.id} onClick={() => setItemId(st.it.id)} aria-selected={on}
                      style={{ cursor: 'pointer', background: on ? 'var(--accent-dim)' : undefined, boxShadow: on ? 'inset 3px 0 0 var(--accent)' : undefined }}>
                      <td style={{ ...tdSt, fontWeight: 700, whiteSpace: 'nowrap' }}>{st.it.balloon_no || '—'}</td>
                      <td style={tdSt}>{st.it.characteristic}{st.it.unit ? ` (${st.it.unit})` : ''}</td>
                      <td style={{ ...tdSt, whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: 12 }}>{st.it.lsl ?? '—'} – {st.it.usl ?? '—'}</td>
                      <td style={{ ...tdSt, textAlign: 'right' }}>{st.n || '—'}</td>
                      <td style={{ ...tdSt, textAlign: 'right', fontFamily: 'monospace', fontSize: 12 }}>{fmtNum(st.mean)}</td>
                      <td style={{ ...tdSt, textAlign: 'right', fontWeight: 800, color: cpkColor(st.cpk) }}
                        title={st.cpk == null ? (st.n ? trI18n("คิด Cpk ไม่ได้ (ค่าน้อยไป หรือค่าเท่ากันหมด หรือไม่มี spec)") : trI18n("ยังไม่มีค่าในใบตรวจ")) : (st.cpk < CPK_OK ? trI18n("ต่ำกว่า 1.33") : '')}>{fmtNum(st.cpk, 2)}</td>
                      <td style={{ ...tdSt, textAlign: 'right', fontWeight: st.oos ? 800 : 400, color: st.oos ? 'var(--red)' : 'var(--muted)' }}>{st.n ? st.oos : '—'}</td>
                      <td style={{ ...tdSt, textAlign: 'right', fontFamily: 'monospace', fontSize: 12 }}>{st.last ?? '—'}{st.lastDate ? <span style={{ color: 'var(--muted)', marginLeft: 6 }}>{fmtD(st.lastDate)}</span> : null}</td>
                    </tr>
                  );
                })}
                {!partRes.loading && shownPoints.length === 0 && (
                  <tr><td style={tdSt} colSpan={8}><span style={{ color: 'var(--muted)' }}>
                    {pointStats.length ? trI18n('ไม่มีจุดที่ตรงตัวกรอง — ลองเปลี่ยน "แสดง" หรือคำค้น') : trI18n('ชิ้นงานนี้ยังไม่มีจุดวัดค่าแบบตัวเลข')}
                  </span></td></tr>
                )}
              </tbody>
            </SortTable>
          </div>
        </div>
      )}
      {matchedItem && (
        <div style={{ ...cardSt, borderColor: 'var(--blue-line)', background: 'var(--blue-dim)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, flex: 1, minWidth: 220 }}>
            <Icon glyph="📋" size="1em" /> {trI18n('จุดนี้มีค่าวัดในใบตรวจอยู่แล้ว')} ({matchedItem.qa_parts.part_no} · {itemLabel(matchedItem)}) — {trI18n('ดูกราฟจากค่าจริงที่ QA กรอกได้เลย ไม่ต้องกรอกซ้ำ')}
          </span>
          <button style={btnSt()} onClick={() => { setItemId(matchedItem.id); setSrc('sheet'); }}>{trI18n('ดูกราฟจากใบตรวจ')}</button>
        </div>
      )}
      {sel && spcExcluded > 0 && (
        <div style={{ ...cardSt, borderColor: 'var(--amber-line)', background: 'var(--amber-dim)' }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--amber)', marginBottom: 4 }}>
            ⚠️ {trI18n("ตัดออก")} {spcExcluded} {trI18n("กลุ่มที่จำนวนค่าวัดไม่ตรง")} n={sel.subgroup_size}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text2)' }}>
            {trI18n("ค่าคงที่ control chart (A2/D3/D4/d2) ผูกกับขนาด subgroup คงที่ — กลุ่มที่กรอกไม่ครบ/เกินจะทำ Cpk เพี้ยน จึงไม่ถูกนำมาคำนวณ")}
            {spc ? ` (${trI18n("คำนวณจาก")} ${spc.points.length} ${trI18n("กลุ่มที่ครบ")} n)` : trI18n(" — ทุกกลุ่มถูกตัดออก จึงยังคำนวณไม่ได้")}
            {' '}{trI18n('· แก้โดยกรอกค่าวัดให้ครบ')} {sel.subgroup_size} {trI18n("ค่าต่อกลุ่ม หรือปรับ n ของจุดควบคุมให้ตรงกับที่วัดจริง")}
          </div>
        </div>
      )}

      {sel && (
        <>
          {isSheet && (
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: -4 }}>
              <Icon glyph="📈" size="1em" /> {sel.part_no} · {sel.balloon_no ? `#${sel.balloon_no} ` : ''}{sel.characteristic}{sel.unit ? ` (${sel.unit})` : ''}
              <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>{trI18n('กราฟ I-MR · 1 ค่า = 1 จุด · ค่าจากใบตรวจโดยตรง')}</span>
            </div>
          )}
          {/* สรุป spec + capability */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <KpiCard label="Spec" value={`${sel.lsl ?? '—'} / ${sel.nominal ?? '—'} / ${sel.usl ?? '—'}`} sub={`LSL / Nominal / USL ${sel.unit ? `(${sel.unit})` : ''} · n=${sel.subgroup_size}`} />
            <KpiCard label="Mean (X̄̄)" value={fmtNum(spc?.xbarbar)} sub={`σ within ${fmtNum(spc?.sigmaWithin, 4)} · σ overall ${fmtNum(spc?.sigmaOverall, 4)}`} />
            <KpiCard label="Cp" value={fmtNum(spc?.cp, 2)} color={cpkColor(spc?.cp)} />
            <KpiCard label="Cpk" value={fmtNum(spc?.cpk, 2)} color={cpkColor(spc?.cpk)} sub={cpkVerdict(spc?.cpk)} />
            <KpiCard label="Pp / Ppk" value={`${fmtNum(spc?.pp, 2)} / ${fmtNum(spc?.ppk, 2)}`} color={cpkColor(spc?.ppk)} sub="performance (overall σ)" />
            <KpiCard label={trI18n('ค่าออกนอก Spec')} value={spc ? `${spc.oos} / ${spc.all.length}` : '—'} color={spc?.oos ? 'var(--red)' : 'var(--green)'} sub={trI18n('จำนวนค่าวัดเกิน USL/LSL')} />
          </div>

          {violations.length > 0 && (
            <div style={{ ...cardSt, borderColor: 'var(--red-line)', background: 'var(--red-dim)' }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--red)', marginBottom: 4 }}>{trI18n('⚠️ พบสัญญาณผิดปกติบน control chart')} {violations.length} {trI18n('จุด')}</div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                {violations.slice(0, 6).map(p =>
                  `${trI18n("กลุ่ม")} #${p.idx} (${fmtD(p.date)}): ${[p.oocX && trI18n("X̄ เกิน control limit"), p.oocR && trI18n("R เกิน control limit"), p.run && trI18n("run ≥7 จุดข้างเดียวของ CL")].filter(Boolean).join(', ')}`
                ).join(' · ')}{violations.length > 6 ? ` · ${trI18n("และอีก")} ${violations.length - 6} ${trI18n("จุด")}` : ''}
                {trI18n(" — ตรวจสอบ process แล้วบันทึก NCR/CAPA หากยืนยันความผิดปกติ")}
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: 14 }}>
            {/* X-bar chart */}
            <div style={cardSt}>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>{sel.subgroup_size === 1 ? <><Icon glyph="📉" size="1em" /> {'Individuals (I) Chart'}</> : <><Icon glyph="📉" size="1em" /> {'X̄ Chart'}</>}</div>
              {spc ? (
                <ResponsiveContainer width="100%" height={230}>
                  <LineChart data={spc.points} margin={{ top: 6, right: 42, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="idx" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                    <YAxis width="auto" domain={['auto', 'auto']} tick={{ fontSize: 11, fill: 'var(--muted)' }} tickFormatter={v => Number(v).toFixed(2)} />
                    <Tooltip contentStyle={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }}
                      labelFormatter={i => `${trI18n("กลุ่ม")} #${i}`} />
                    <ReferenceLine y={spc.uclX} stroke="var(--red)" strokeDasharray="5 3" label={{ value: `UCL ${fmtNum(spc.uclX)}`, fontSize: 11, fill: 'var(--red)', position: 'right' }} />
                    <ReferenceLine y={spc.xbarbar} stroke="var(--green)" label={{ value: `CL ${fmtNum(spc.xbarbar)}`, fontSize: 11, fill: 'var(--green)', position: 'right' }} />
                    <ReferenceLine y={spc.lclX} stroke="var(--red)" strokeDasharray="5 3" label={{ value: `LCL ${fmtNum(spc.lclX)}`, fontSize: 11, fill: 'var(--red)', position: 'right' }} />
                    {spc.usl != null && <ReferenceLine y={spc.usl} stroke="var(--amber)" strokeDasharray="2 3" label={{ value: 'USL', fontSize: 11, fill: 'var(--amber)', position: 'right' }} />}
                    {spc.lsl != null && <ReferenceLine y={spc.lsl} stroke="var(--amber)" strokeDasharray="2 3" label={{ value: 'LSL', fontSize: 11, fill: 'var(--amber)', position: 'right' }} />}
                    <Line type="linear" dataKey="xbar" name={sel.subgroup_size === 1 ? 'X' : 'X̄'} stroke="var(--blue)" strokeWidth={2} dot={dot('xbar')} {...chartAnim()} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <div style={{ color: 'var(--muted)', fontSize: 12, padding: 30, textAlign: 'center' }}>{viewLoading ? trI18n('กำลังโหลด…') : trI18n('ยังไม่มีผลวัด')}</div>}
            </div>

            {/* R chart */}
            <div style={cardSt}>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>{sel.subgroup_size === 1 ? <><Icon glyph="📉" size="1em" /> {'Moving Range (MR) Chart'}</> : <><Icon glyph="📉" size="1em" /> {'R Chart'}</>}</div>
              {spc ? (
                <ResponsiveContainer width="100%" height={230}>
                  <LineChart data={spc.points} margin={{ top: 6, right: 42, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="idx" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                    <YAxis width="auto" domain={[0, 'auto']} tick={{ fontSize: 11, fill: 'var(--muted)' }} tickFormatter={v => Number(v).toFixed(2)} />
                    <Tooltip contentStyle={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }}
                      labelFormatter={i => `${trI18n("กลุ่ม")} #${i}`} />
                    {spc.uclR != null && <ReferenceLine y={spc.uclR} stroke="var(--red)" strokeDasharray="5 3" label={{ value: `UCL ${fmtNum(spc.uclR)}`, fontSize: 11, fill: 'var(--red)', position: 'right' }} />}
                    {spc.rbar != null && <ReferenceLine y={spc.rbar} stroke="var(--green)" label={{ value: `CL ${fmtNum(spc.rbar)}`, fontSize: 11, fill: 'var(--green)', position: 'right' }} />}
                    <Line type="linear" dataKey="range" name="R" stroke="var(--blue)" strokeWidth={2} dot={dot('range')} {...chartAnim()} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              ) : <div style={{ color: 'var(--muted)', fontSize: 12, padding: 30, textAlign: 'center' }}>—</div>}
            </div>

            {/* Histogram */}
            <div style={cardSt}>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>{trI18n('Histogram เทียบ Spec')}</div>
              {hist.length ? (
                <ResponsiveContainer width="100%" height={230}>
                  <BarChart data={hist} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="x" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                    <YAxis tickFormatter={fmtAxis} width="auto" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                    <Tooltip contentStyle={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }}
                      formatter={(v) => [v, trI18n("จำนวนค่า")]}
                      labelFormatter={(x, p) => p?.[0] ? `${fmtNum(p[0].payload.from, 3)} – ${fmtNum(p[0].payload.to, 3)}` : x} />
                    <Bar {...chartAnim()} dataKey="count" name="จำนวนค่า" fill={CELL_BAR_FILL} radius={[3, 3, 0, 0]}>
                      {hist.map((b, i) => {
                        const bad = (spc.usl != null && b.from >= spc.usl) || (spc.lsl != null && b.to <= spc.lsl);
                        return <Cell key={i} fill={bad ? 'var(--red)' : 'var(--blue)'} opacity={0.85} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div style={{ color: 'var(--muted)', fontSize: 12, padding: 30, textAlign: 'center' }}>{trI18n('ต้องมีผลวัดอย่างน้อย 2 ค่า')}</div>}
            </div>

            {/* บันทึกผลวัด + ตาราง */}
            <div style={cardSt}>
              {isSheet ? (
                <>
                  <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 4 }}><Icon glyph="📋" size="1em" /> {trI18n('ค่าจากใบตรวจ')} ({sheetRows.length} {trI18n('ค่าล่าสุด')})</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>{trI18n('อ่านอย่างเดียว — แก้/เพิ่มค่าที่แท็บใบตรวจ (Check Sheet)')}</div>
                  <div style={{ maxHeight: 290, overflowY: 'auto', overflowX: 'auto' }}>
                    <SortTable style={{ width: '100%', minWidth: 420, borderCollapse: 'collapse' }}>
                      <thead><tr>
                        <th style={thSt}>{trI18n('วันที่')}</th><th style={thSt}>{trI18n('กะ')}</th><th style={thSt}>{trI18n('รอบ/ชิ้น')}</th>
                        <th style={thSt}>{trI18n('ค่าวัด')}</th><th style={thSt}>{trI18n('ผู้ตรวจ')}</th>
                      </tr></thead>
                      <tbody>
                        {[...sheetRows].reverse().map(r => {
                          const v = r.readings?.[0];
                          const out = (sel.usl != null && v > sel.usl) || (sel.lsl != null && v < sel.lsl);
                          return (
                            <tr key={r.id}>
                              <td style={tdSt}>{fmtD(r.work_date)}</td>
                              <td style={tdSt} data-sort={r.shift === 'night' ? 2 : 1}>{r.shift === 'night' ? <><Icon glyph="🌙" size="1em" /></> : <><Icon glyph="☀️" size="1em" /></>}</td>
                              <td style={tdSt}>{r.round_no ?? '—'}/{r.piece_no}</td>
                              <td style={{ ...tdSt, fontFamily: 'monospace', fontWeight: 700, color: out ? 'var(--red)' : undefined }}>{v}</td>
                              <td style={tdSt}>{r.operator_name || '—'}</td>
                            </tr>
                          );
                        })}
                        {sheetRows.length === 0 && <tr><td style={tdSt} colSpan={5}><span style={{ color: 'var(--muted)' }}>{partRes.loading ? trI18n('กำลังโหลด…') : trI18n('จุดนี้ยังไม่มีค่าในใบตรวจ')}</span></td></tr>}
                      </tbody>
                    </SortTable>
                  </div>
                </>
              ) : (<>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}><Icon glyph="✍️" size="1em" /> {trI18n("บันทึกผลวัด (subgroup ใหม่")} · n={sel.subgroup_size})</div>
              {canRecord ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                  {readings.map((v, i) => (
                    <input key={i} type="number" step="any" value={v} placeholder={`${trI18n("ค่า")} ${i + 1}`}
                      onChange={e => setReadings(r => r.map((x, j) => j === i ? e.target.value : x))}
                      style={{ ...inputSt, width: 86 }} />
                  ))}
                  <button style={btnSt()} onClick={saveMeasurement}>{trI18n('บันทึก')}</button>
                </div>
              ) : <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>{trI18n('คุณไม่มีสิทธิ์บันทึกผลวัด (qa:record)')}</div>}

              <div style={{ maxHeight: 250, overflowY: 'auto', overflowX: 'auto' }}>
                <SortTable style={{ width: '100%', minWidth: 460, borderCollapse: 'collapse' }}>
                  <thead><tr>
                    <th style={thSt}>{trI18n('วันที่')}</th><th style={thSt}>{trI18n('กะ')}</th><th style={thSt}>{trI18n('ค่าวัด')}</th>
                    <th style={thSt}>X̄</th><th style={thSt}>{trI18n('ผู้วัด')}</th>{canManage && <th style={thSt}></th>}
                  </tr></thead>
                  <tbody>
                    {[...rows].reverse().map(r => {
                      const vals = (r.readings || []).map(Number);
                      return (
                        <tr key={r.id}>
                          <td style={tdSt}>{fmtD(r.work_date)}</td>
                          <td style={tdSt} data-sort={r.shift === 'night' ? 2 : 1}>{r.shift === 'night' ? <><Icon glyph="🌙" size="1em" /></> : <><Icon glyph="☀️" size="1em" /></>}</td>
                          <td style={{ ...tdSt, fontFamily: 'monospace', fontSize: 11.5 }}>{vals.join(', ')}</td>
                          <td style={{ ...tdSt, fontWeight: 700 }}>{fmtNum(mean(vals))}</td>
                          <td style={tdSt}>{r.operator_name || '—'}</td>
                          {canManage && <td style={tdSt}>
                            <DeleteButton onClick={() => delMeasurement(r.id)} title={trI18n('ลบ')} />
                          </td>}
                        </tr>
                      );
                    })}
                    {rows.length === 0 && <tr><td style={tdSt} colSpan={6}><span style={{ color: 'var(--muted)' }}>{trI18n('ยังไม่มีผลวัด')}</span></td></tr>}
                  </tbody>
                </SortTable>
              </div>
              </>)}
            </div>
          </div>
        </>
      )}

      {charModal && (
        <Modal title={charModal.id ? trI18n('แก้ไขจุดควบคุม') : trI18n('เพิ่มจุดควบคุม SPC')} onClose={() => setCharModal(null)}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* part_no = คีย์จัดกลุ่มลิสต์ SPC — อ่านจากทะเบียนพาร์ท (<PartSelect>) แทนพิมพ์เอง (2026-09-07) */}
            <Field label="Part No." fc={charFc} name="part_no">
              <PartSelect value={charModal.part_no} options={partOpts} history={partHist}
                onChange={({ part_no, part_name }) => setCharModal(f => ({ ...f, part_no, ...(part_name != null ? { part_name } : {}) }))} />
            </Field>
            <Field label="Part Name"><input style={inputSt} value={charModal.part_name} onChange={e => setCharModal(f => ({ ...f, part_name: e.target.value }))} /></Field>
            <Field label={trI18n('จุดควบคุม / Characteristic')} fc={charFc} name="characteristic" span><input style={inputSt} placeholder={trI18n('เช่น ความกว้างร่อง A หลังตัด')} value={charModal.characteristic} onChange={e => setCharModal(f => ({ ...f, characteristic: e.target.value }))} /></Field>
            <Field label={trI18n('ไลน์ผลิต')}>
              {/* dropdown ไลน์ = <LineSelect> เท่านั้น (ปลดระวาง/scope/ลำดับชั้นเหมือนทุกหน้า · 2026-09-07) */}
              <LineSelect lines={lineObjs} value={charModal.line_name || ''} placeholder={trI18n('— ไม่ระบุ —')} style={inputSt}
                onChange={v => setCharModal(f => ({ ...f, line_name: v }))} />
            </Field>
            <Field label={trI18n('หน่วย')}><input style={inputSt} value={charModal.unit} onChange={e => setCharModal(f => ({ ...f, unit: e.target.value }))} /></Field>
            <Field label="LSL"><input style={inputSt} type="number" step="any" value={charModal.lsl} onChange={e => setCharModal(f => ({ ...f, lsl: e.target.value }))} /></Field>
            <Field label="Nominal"><input style={inputSt} type="number" step="any" value={charModal.nominal} onChange={e => setCharModal(f => ({ ...f, nominal: e.target.value }))} /></Field>
            <Field label="USL" fc={charFc} name="usl"><input style={inputSt} type="number" step="any" value={charModal.usl} onChange={e => setCharModal(f => ({ ...f, usl: e.target.value }))} /></Field>
            <Field label={trI18n('ขนาด subgroup (n)')}>
              <select style={inputSt} value={charModal.subgroup_size} onChange={e => setCharModal(f => ({ ...f, subgroup_size: e.target.value }))}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}{n === 1 ? ' (I-MR)' : ''}</option>)}
              </select>
            </Field>
            {/* gauge เก็บรหัสจากทะเบียน qa_instruments (แท็บ 📏) — โยงจุดควบคุมกับสถานะสอบเทียบ (2026-09-07) */}
            <Field label={trI18n('เครื่องมือวัด')}>
              <InstrumentSelect value={charModal.gauge} instruments={instruments} history={gaugeHist} onChange={v => setCharModal(f => ({ ...f, gauge: v }))} />
            </Field>
            <Field label={trI18n('อ้างอิง Control Plan')} span><input style={inputSt} placeholder={trI18n('เช่น CP-HDF-001 ข้อ 12')} value={charModal.control_method} onChange={e => setCharModal(f => ({ ...f, control_method: e.target.value }))} /></Field>
            {charModal.id && (
              <Field label={trI18n('สถานะ')}>
                <select style={inputSt} value={charModal.is_active ? '1' : '0'} onChange={e => setCharModal(f => ({ ...f, is_active: e.target.value === '1' }))}>
                  <option value="1">{trI18n('ใช้งาน')}</option><option value="0">{trI18n('ปิดใช้งาน')}</option>
                </select>
              </Field>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button style={ghostBtn} onClick={() => setCharModal(null)}>{trI18n('ยกเลิก')}</button>
            <BusyButton bare style={btnSt()} onClick={saveChar}>{trI18n('บันทึก')}</BusyButton>
          </div>
        </Modal>
      )}
    </div>
  );
}
