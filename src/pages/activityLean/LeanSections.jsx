/* ══ 🧰 เครื่องมือ Lean — จอทั้ง 8 ส่วน (Lean › VSM › Detail Bar) · 2026-12-10 ══
   ถอดจาก LEANTOOLS.xlsm ของ user — ชีท → ส่วน:
     Job Info + Demand → `takt` · Process Data + Type → `study` · OEE Data + C/O/WIP/คน-เครื่อง (VSM Input) → `proc`
     Line Balancing → `balance` · Yamazumi Chart (+ พาเรโต NVA) → `yamazumi` · Detail+ → `detail`
     standardwork → `stdwork` · Summary/Dashboard+ → `summary`
   · 🔴 ตัวเลขทุกตัวมาจาก `src/lib/leanTools.js` — **ห้ามคำนวณในไฟล์นี้** (มีแค่จัดรูปแบบ)
   · ไม่มีในเว็บ (มีของ ESM แทนแล้ว): ผัง VSM Map/Routing2/KANBAN/Store sheet → ใช้ "เอกสาร VSM" ในแถบเดียวกัน */
import { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, ReferenceLine, Legend } from 'recharts';
import { supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ProductSelect from '../../components/ProductSelect';
import LineSelect from '../../components/LineSelect';
import Segmented from '../../components/Segmented';
import ParetoChart from '../../components/ParetoChart';
import useProductionLines from '../../utils/useProductionLines';
import { classifyAbc } from '../../utils/pareto';
import { tooltipProps, CELL_BAR_FILL, axisTick } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { tr } from '../../utils/i18n';
import { printStandardWork, ALL_PROCS } from '../../lib/leanStdWorkPrint';
import {
  TYPES, CLASSES, MAX_ROUNDS, analyze, yamazumi, processDetail, fixFirst, standardWork, problems, detectType, rowCt,
  oeeOf, demandCalc, vsmBoxes, jobFromVsm, fmtSec, fmtPct, grade, LEAN_THRESHOLDS,
} from '../../lib/leanTools';
import Icon from '../../components/Icon';
import { autoCols } from '../../utils/cardGrid';
import useIsMobile from '../../utils/useIsMobile';

export const CLS_COLOR = { VA: 'var(--green)', NNVA: 'var(--amber)', NVA: 'var(--red)', '': 'var(--muted)' };
const SEV = { 3: { c: 'var(--red)', bg: 'var(--red-dim)', t: 'ปัญหา' }, 2: { c: 'var(--amber)', bg: 'var(--amber-dim)', t: 'เฝ้าระวัง' }, 1: { c: 'var(--green)', bg: 'var(--green-dim)', t: 'ดี' }, 0: { c: 'var(--blue)', bg: 'var(--blue-dim)', t: 'ข้อมูล' } };
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg, 12px)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };
const h3 = { fontSize: 14, fontWeight: 700, color: 'var(--text)', margin: 0 };
const muted = { fontSize: 12, color: 'var(--muted)' };
const th = { fontSize: 11.5, whiteSpace: 'nowrap', textAlign: 'left' };
const n1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const n0 = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const n2 = (v) => (v == null ? '—' : (Math.round(v * 100) / 100).toLocaleString('en-US'));

export function Card({ title, sub, children, style }) {
  return (
    <div data-activity-card="1" style={{ ...card, ...style }}>
      {title && <div><h3 style={h3}>{title}</h3>{sub && <div style={{ ...muted, marginTop: 2 }}>{sub}</div>}</div>}
      {children}
    </div>
  );
}

function Num({ value, onChange, disabled, width = 80, step = 'any', min }) {
  return (
    <input type="number" step={step} min={min} value={value ?? ''} disabled={disabled}
      onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
      style={{ width, padding: '4px 6px', fontSize: 13 }} />
  );
}

function Kpi({ label, value, sub, tone }) {
  return (
    <div style={{ ...card, padding: 12, gap: 4, minWidth: 0, borderTop: `3px solid ${tone || 'var(--border2)'}` }}>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: tone || 'var(--text)', lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: 'var(--text2)' }}>{sub}</div>}
    </div>
  );
}
const kpiGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10, alignContent: 'start' };
const gradeTone = (g) => (g === 1 ? 'var(--green)' : g === 2 ? 'var(--amber)' : g === 3 ? 'var(--red)' : undefined);

/** ไม่มีข้อมูลพอ — เขียนบนจอว่าขาดอะไร (กฎความซื่อสัตย์ของจอ · ห้ามโชว์ 0) */
function Missing({ children }) {
  return <div style={{ padding: 18, border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)', color: 'var(--muted)', fontSize: 13, textAlign: 'center' }}>{children}</div>;
}

/* ═════ ① Demand & Takt (Job Info + Demand) ═════ */
export function TaktSection({ s }) {
  const { data, update, canEdit, title, setTitle } = s;
  const lines = useProductionLines();
  const isMobile = useIsMobile();
  const d = data.demand;
  const dc = demandCalc(d);
  const a = analyze(data);
  // แก้ยอด/ฐานเอง = ไม่ใช่ค่าจาก VSM แล้ว (ป้าย 🔗 หาย)
  const setDem = (patch) => update(x => ({ ...x, demand: { ...x.demand, ...patch, ...('value' in patch || 'basis' in patch ? { src: null } : null) } }));
  const setMode = (m, patch) => update(x => ({ ...x, demand: { ...x.demand, [m]: { ...x.demand[m], ...patch } } }));
  const setJob = (patch) => update(x => ({ ...x, job: { ...x.job, ...patch } }));

  /* 🔗 ดึงจากเอกสาร VSM ที่บันทึกไว้ (DR · vsm_maps) — Demand/วัน + วันทำงาน + หัวงาน ใช้ตัวเลขชุดเดียวกับ VSM */
  const [maps, setMaps] = useState(null);
  const mat = data.job.matNo;
  useEffect(() => {
    if (!mat) { setMaps(null); return undefined; }
    let alive = true;
    supabaseDR.from('vsm_maps').select('id, title, state, period_from, status, updated_at').eq('mat_no', mat).order('updated_at', { ascending: false }).limit(20)
      .then(({ data: rows, error }) => { if (alive) setMaps(error ? { err: error.message } : (rows || [])); });
    return () => { alive = false; };
  }, [mat]);
  const importVsm = async (id) => {
    const { data: m, error } = await supabaseDR.from('vsm_maps').select('id, data').eq('id', id).maybeSingle();
    if (error || !m) { toast.error(`${tr('ดึงเอกสาร VSM ไม่สำเร็จ')}${error ? `: ${error.message}` : ''}`); return; }
    const j = jobFromVsm(m.data?.model);
    update(x => ({
      ...x, vsmMapId: m.id,
      job: { ...x.job, ...Object.fromEntries(Object.entries(j.job).filter(([, v]) => v)) },
      demand: { ...x.demand, ...(j.perDay ? { basis: 'day', value: j.perDay, src: 'vsm' } : null), ...(j.workDaysMonth ? { workDaysMonth: j.workDaysMonth } : null) },
    }));
    toast.success(j.perDay ? tr('ดึง Demand/วัน จากเอกสาร VSM แล้ว — กด บันทึก') : tr('เอกสาร VSM ใบนี้ยังไม่มี Order/วัน — ดึงได้แค่หัวงาน'));
  };

  const row = (label, k, unit, fmt = n1) => (
    <tr key={k}><td style={{ fontSize: 12.5 }}>{tr(label)}</td>
      <td style={{ textAlign: 'right' }}>{fmt(dc.normal[k])}</td><td style={{ textAlign: 'right' }}>{fmt(dc.ot[k])}</td><td style={muted}>{unit}</td></tr>
  );
  const oc = a.otCheck;
  const ocTone = { ok: 'var(--green)', ot: 'var(--amber)', late: 'var(--red)', wait: 'var(--muted)' }[oc.state];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: autoCols(380), gap: 12, alignContent: 'start' }}>
      <Card title={tr('ข้อมูลงาน (Job Info)')} sub={tr('กรอกครั้งเดียว ใช้ทุกเครื่องมือ · เลือกพาร์ทจาก Product Master')}>
        <label style={muted}>{tr('ชื่องานศึกษา')}
          <input value={title} onChange={e => setTitle(e.target.value)} disabled={!canEdit} maxLength={120} style={{ width: '100%', marginTop: 4 }} /></label>
        <label style={muted}>{tr('พาร์ท (FG)')}
          <div style={{ marginTop: 4 }}><ProductSelect value={data.job.matNo} disabled={!canEdit}
            onChange={(p) => setJob({ matNo: p.mat_no || '', partNo: p.p_no || '', partName: p.name || '', customer: p.customer || '', ...(p.line_name && !data.job.line ? { line: p.line_name } : null) })} /></div></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12.5 }}>
          <div><span style={muted}>{tr('รหัสชิ้นงาน')}</span><div>{data.job.partNo || '—'}</div></div>
          <div><span style={muted}>{tr('ลูกค้า')}</span><div>{data.job.customer || '—'}</div></div>
          <div style={{ gridColumn: '1 / -1' }}><span style={muted}>{tr('ชื่อชิ้นงาน')}</span><div>{data.job.partName || '—'}</div></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={muted}>{tr('ไลน์')}<div style={{ marginTop: 4 }}><LineSelect lines={lines} value={data.job.line || ''} disabled={!canEdit} onChange={(v) => setJob({ line: v || '' })} /></div></label>
          <label style={muted}>{tr('วันที่ศึกษา')}<input type="date" value={data.job.date || ''} disabled={!canEdit} onChange={e => setJob({ date: e.target.value || null })} style={{ width: '100%', marginTop: 4 }} /></label>
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700 }}><Icon glyph="🔗" size="1em" /> {tr('ดึงจากเอกสาร VSM ที่บันทึกไว้')}</div>
          {!mat ? <div style={muted}>{tr('เลือกพาร์ทก่อน แล้วระบบจะหาเอกสาร VSM ของพาร์ทนี้ให้')}</div>
            : maps == null ? <div style={muted}>{tr('กำลังโหลด…')}</div>
            : maps.err ? <div style={{ ...muted, color: 'var(--red)' }}>{tr('โหลดเอกสาร VSM ไม่สำเร็จ')}: {maps.err}</div>
            : !maps.length ? <div style={muted}>{tr('พาร์ทนี้ยังไม่มีเอกสาร VSM ที่บันทึกไว้ — สร้างที่ "เอกสาร VSM" ในแถบเดียวกันได้ หรือกรอก Demand เอง')}</div>
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                {maps.map(m => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <span style={{ flex: 1 }}>{m.title || m.state} · {m.period_from || '—'} {data.vsmMapId === m.id && <b style={{ color: 'var(--green)' }}>✓ {tr('ใช้อยู่')}</b>}</span>
                    {canEdit && <button type="button" className="pg-btn sm" onClick={() => importVsm(m.id)}>{tr('ดึงค่า')}</button>}
                  </div>
                ))}
                <div style={muted}>{tr('ดึง: Demand/วัน · วันทำงาน/เดือน · หัวงาน — %OEE/C-O รายขั้น เลือกจับคู่ที่ "ข้อมูล Process"')}</div>
              </div>}
        </div>
      </Card>

      <Card title={tr('ยอดสั่ง & Takt Time')} sub={tr('Takt = เวลาที่ใช้ผลิตได้ต่อวัน ÷ ความต้องการต่อวัน')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={d.basis} disabled={!canEdit} onChange={e => setDem({ basis: e.target.value })} style={{ width: 'auto' }}>
            <option value="year">{tr('ยอดสั่ง/ปี')}</option><option value="week">{tr('ยอดสั่ง/สัปดาห์')}</option><option value="day">{tr('ความต้องการ/วัน')}</option>
          </select>
          <Num value={d.value} onChange={v => setDem({ value: v })} disabled={!canEdit} width={110} min={0} />
          <span style={muted}>{tr('ชิ้น')}</span>
          {d.src === 'vsm' && <span style={{ fontSize: 11.5, color: 'var(--blue)' }}><Icon glyph="🔗" size="1em" /> {tr('จากเอกสาร VSM')}</span>}
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
          <label>{tr('วันทำงาน/สัปดาห์')} <Num value={d.daysPerWeek} onChange={v => setDem({ daysPerWeek: v })} disabled={!canEdit} width={60} min={1} /></label>
          <label>{tr('วันทำงาน/เดือน')} <Num value={d.workDaysMonth} onChange={v => setDem({ workDaysMonth: v })} disabled={!canEdit} width={60} min={0} /></label>
        </div>
        <div style={{ ...kpiGrid, gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))` }}>
          <Kpi label={tr('ต่อปี')} value={n0(dc.perYear)} /><Kpi label={tr('ต่อสัปดาห์')} value={n0(dc.perWeek)} />
          <Kpi label={tr('ต่อวัน')} value={n1(dc.perDay)} /><Kpi label={tr('ต่อกะ')} value={n1(dc.perShift)} />
        </div>
        <Segmented value={d.mode} onChange={m => setDem({ mode: m })} label={tr('โหมด Takt')}
          options={[{ value: 'normal', label: tr('ไม่ทำ OT'), disabled: !canEdit }, { value: 'ot', label: tr('ทำ OT'), disabled: !canEdit }]} />
        <table>
          <thead><tr><th style={th}></th><th style={{ ...th, textAlign: 'right' }}>{tr('ไม่ทำ OT')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ทำ OT')}</th><th style={th}></th></tr></thead>
          <tbody>
            {[['ชั่วโมงทำงาน/กะ', 'hours', 'ชม.'], ['พัก/กะ', 'breakMin', 'นาที'], ['จำนวนกะ', 'shifts', 'กะ']].map(([lb, k, u]) => (
              <tr key={k}><td style={{ fontSize: 12.5 }}>{tr(lb)}</td>
                <td style={{ textAlign: 'right' }}><Num value={d.normal[k]} onChange={v => setMode('normal', { [k]: v })} disabled={!canEdit} width={70} min={0} /></td>
                <td style={{ textAlign: 'right' }}><Num value={d.ot[k]} onChange={v => setMode('ot', { [k]: v })} disabled={!canEdit} width={70} min={0} /></td>
                <td style={muted}>{tr(u)}</td></tr>
            ))}
            {row('เวลาทำงาน/วัน', 'workMin', 'นาที', n0)}
            {row('เวลาที่ใช้ผลิตได้ (AT)', 'atSec', 'วินาที/วัน', n0)}
            <tr><td style={{ fontSize: 13, fontWeight: 700 }}>{tr('Takt Time')}</td>
              <td style={{ textAlign: 'right', fontWeight: d.mode === 'normal' ? 800 : 400 }}>{n1(dc.normal.taktSec)}</td>
              <td style={{ textAlign: 'right', fontWeight: d.mode === 'ot' ? 800 : 400 }}>{n1(dc.ot.taktSec)}</td><td style={muted}>{tr('วินาที/ชิ้น')}</td></tr>
          </tbody>
        </table>
      </Card>

      <Card title={tr('ผลิตทันไหม (OT Check)')} sub={tr('เทียบ CT คอขวด (จากจับเวลา) กับ Takt ทั้ง 2 โหมด')}>
        <div style={{ fontSize: 18, fontWeight: 800, color: ocTone }}>{tr(oc.label)}</div>
        {oc.lines.map((l, i) => <div key={i} style={{ fontSize: 13 }}>{l}</div>)}
      </Card>
    </div>
  );
}

/* ═════ ② จับเวลา (Process Data) ═════ */
const newRow = (prev) => ({ process: prev?.process || '', step: prev ? (Number(prev.step) || 0) + 1 : 1, element: '', times: [], type: '', cls: '', wait: null });

/** วางจาก Excel: ช่วงคอลัมน์ A:R ของชีท Process Data (PROCESS · STEP · WORK ELEMENT · ROUND 1–10 · CT · TYPE · WAITING · WIP · VA/NNVA/NVA) */
export function parsePaste(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = line.split('\t');
    if (!c[0]?.trim() && !c[2]?.trim()) continue;
    if (/^process/i.test(c[0]?.trim()) || /กระบวนการ/.test(c[0] || '')) continue;   // แถวหัวตาราง
    const nums = c.slice(3, 13).map(v => { const n = Number(String(v || '').replace(/,/g, '')); return v?.trim() !== '' && Number.isFinite(n) ? n : null; });
    const type = (c[14] || '').trim();
    const cls = (c[17] || '').trim().toUpperCase();
    const wait = Number(c[15]);
    out.push({ process: (c[0] || '').trim(), step: (c[1] || '').trim(), element: (c[2] || '').trim(), times: nums,
      type: TYPES.includes(type) ? type : '', cls: CLASSES.includes(cls) ? cls : '', wait: c[15]?.trim() && Number.isFinite(wait) ? wait : null });
  }
  return out;
}

export function StudySection({ s }) {
  const { data, update, canEdit } = s;
  const rounds = data.rounds || 5;
  const [paste, setPaste] = useState(null);
  const skipIdx = useMemo(() => {
    const set = new Set();
    for (const n of new Set(data.rows.map(r => String(r.process || '').trim()).filter(Boolean)))
      for (const x of processDetail(data.rows, n, rounds).rows) if (x.skip) set.add(x.idx);
    return set;
  }, [data.rows, rounds]);
  const setRow = (i, patch) => update(x => ({ ...x, rows: x.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const setTime = (i, k, v) => update(x => ({ ...x, rows: x.rows.map((r, j) => { if (j !== i) return r; const t = [...(r.times || [])]; t[k] = v; return { ...r, times: t }; }) }));
  const addRow = () => update(x => ({ ...x, rows: [...x.rows, newRow(x.rows[x.rows.length - 1])] }));
  const delRow = (i) => update(x => ({ ...x, rows: x.rows.filter((_, j) => j !== i) }));
  const doPaste = () => {
    const rows = parsePaste(paste);
    if (!rows.length) { toast.error(tr('ไม่พบแถวข้อมูล — คัดลอกช่วง A:R จากชีท Process Data (ไม่ต้องมีหัวตาราง)')); return; }
    update(x => ({ ...x, rows: [...x.rows, ...rows] }));
    toast.success(`${tr('เพิ่ม')} ${rows.length} ${tr('แถว — กด บันทึก')}`);
    setPaste(null);
  };
  const unclassed = data.rows.filter(r => !CLASSES.includes(String(r.cls || '').toUpperCase()) && rowCt(r, rounds) > 0).length;

  return (
    <Card title={tr('จับเวลา (Time Study)')}
      sub={tr('1 แถว = 1 งานย่อย · CT = เฉลี่ยรอบที่แสดง · ขั้น (STEP) เลขเดียวกันใน process เดียวกัน = ทำพร้อมกัน นับเฉพาะตัวที่นานสุด (∥)')}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
        <label>{tr('จำนวนรอบที่ใช้คิด')} <select value={rounds} onChange={e => update(x => ({ ...x, rounds: Number(e.target.value) }))} disabled={!canEdit} style={{ width: 'auto' }}>
          {Array.from({ length: MAX_ROUNDS }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <span style={muted}>{tr('รอบที่เกินจำนวนนี้ ค่ายังเก็บไว้แต่ไม่นำมาคิด (เหมือน Excel)')}</span>
        <span style={{ flex: 1 }} />
        {unclassed > 0 && <span style={{ fontSize: 12, color: 'var(--amber)' }}>⚠️ {unclassed} {tr('แถวยังไม่ระบุ VA/NNVA/NVA — ไม่เข้า %VA')}</span>}
        {canEdit && <button type="button" className="pg-btn sm" onClick={() => setPaste(paste == null ? '' : null)}><Icon glyph="📋" size="1em" /> {tr('วางจาก Excel')}</button>}
      </div>
      {paste != null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={muted}>{tr('คัดลอกช่วง A:R จากชีท Process Data ของ LEANTOOLS (PROCESS · STEP · WORK ELEMENT · ROUND 1–10 · CT · TYPE · WAITING · WIP · VA/NNVA/NVA) แล้ววางที่นี่ — แถวจะต่อท้ายตาราง')}</div>
          <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={6} style={{ fontFamily: 'monospace', fontSize: 12 }} />
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="pg-btn sm primary" onClick={doPaste}>{tr('เพิ่มแถว')}</button>
            <button type="button" className="pg-btn sm" onClick={() => setPaste(null)}>{tr('ยกเลิก')}</button></div>
        </div>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ fontSize: 12.5 }}>
          <thead><tr>
            <th style={th}>{tr('Process')}</th><th style={th}>{tr('ขั้น')}</th><th style={th}>{tr('งานย่อย (Work element)')}</th>
            {Array.from({ length: rounds }, (_, k) => <th key={k} style={{ ...th, textAlign: 'right' }}>R{k + 1}</th>)}
            <th style={{ ...th, textAlign: 'right' }}>CT (s)</th><th style={th}>{tr('ประเภท')}</th><th style={th}>VA/NNVA/NVA</th><th style={{ ...th, textAlign: 'right' }}>{tr('รอ (s)')}</th><th style={th}></th>
          </tr></thead>
          <tbody>
            {data.rows.map((r, i) => {
              const ct = rowCt(r, rounds);
              const auto = detectType(r.element);
              const skip = skipIdx.has(i);
              return (
                <tr key={i} style={skip ? { opacity: 0.55 } : undefined}>
                  <td><input value={r.process || ''} disabled={!canEdit} onChange={e => setRow(i, { process: e.target.value })} style={{ width: 110, padding: '4px 6px' }} /></td>
                  <td><input value={r.step ?? ''} disabled={!canEdit} onChange={e => setRow(i, { step: e.target.value })} style={{ width: 52, padding: '4px 6px' }} /></td>
                  <td><input value={r.element || ''} disabled={!canEdit} onChange={e => setRow(i, { element: e.target.value })} style={{ width: 280, padding: '4px 6px' }} /></td>
                  {Array.from({ length: rounds }, (_, k) => <td key={k}><Num value={r.times?.[k]} onChange={v => setTime(i, k, v)} disabled={!canEdit} width={64} min={0} /></td>)}
                  <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }} title={skip ? tr('ทำพร้อมกับงานอื่นในขั้นเดียวกัน — ไม่นับเข้า CT ของ process') : undefined}>{skip && '∥ '}{n2(ct)}</td>
                  <td><select value={r.type || ''} disabled={!canEdit} onChange={e => setRow(i, { type: e.target.value })} style={{ width: 'auto', fontSize: 12 }}>
                    <option value="">{auto ? `${tr('อัตโนมัติ')}: ${auto}` : tr('— ไม่รู้ —')}</option>{TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select></td>
                  <td><select value={String(r.cls || '').toUpperCase()} disabled={!canEdit} onChange={e => setRow(i, { cls: e.target.value })}
                    style={{ width: 'auto', fontSize: 12, color: CLS_COLOR[String(r.cls || '').toUpperCase()] || 'var(--text)' }}>
                    <option value="">—</option>{CLASSES.map(c => <option key={c} value={c}>{c}</option>)}</select></td>
                  <td><Num value={r.wait} onChange={v => setRow(i, { wait: v })} disabled={!canEdit} width={60} min={0} /></td>
                  <td>{canEdit && <button type="button" className="pg-btn sm" title={tr('ลบแถว')} aria-label={tr('ลบแถว')} onClick={() => delRow(i)}>✕</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!data.rows.length && <Missing>{tr('ยังไม่มีแถวจับเวลา — กด "+ เพิ่มแถว" หรือ "วางจาก Excel"')}</Missing>}
      {canEdit && <div><button type="button" className="pg-btn sm" onClick={addRow}>+ {tr('เพิ่มแถว')}</button></div>}
      <div style={muted}>{tr('ประเภทอัตโนมัติจากคำในงานย่อย (ชุดคำเดียวกับชีท Type): Man = พนักงาน/คน · Robot = RB/Robot/โรบอท/หุ่นยนต์ · JIG · Conveyor = สายพาน · Machine = เครื่อง · Supplier = ส่งออก/ส่งกลับ — process ที่ทุกแถวเป็น Supplier ไม่นับเป็นงานในไลน์')}</div>
    </Card>
  );
}

/* ═════ ③ ข้อมูล Process (OEE Data + C/O + WIP + คน/เครื่อง) ═════ */
export function ProcSection({ s }) {
  const { data, update, canEdit } = s;
  const a = analyze(data);
  const [boxes, setBoxes] = useState(null);
  useEffect(() => {
    if (!data.vsmMapId) { setBoxes(null); return undefined; }
    let alive = true;
    supabaseDR.from('vsm_maps').select('data').eq('id', data.vsmMapId).maybeSingle()
      .then(({ data: m, error }) => { if (alive) setBoxes(error || !m ? { err: error?.message || tr('ไม่พบเอกสาร VSM') } : vsmBoxes(m.data?.model)); });
    return () => { alive = false; };
  }, [data.vsmMapId]);
  const setP = (name, patch) => update(x => ({ ...x, procs: { ...x.procs, [name]: { ...(x.procs[name] || {}), ...patch } } }));
  const applyBox = (name, key) => {
    const b = Array.isArray(boxes) ? boxes.find(x => x.key === key) : null;
    if (!b) { setP(name, { vsmBoxKey: null }); return; }
    setP(name, { vsmBoxKey: key, ...(b.oeePct != null ? { oeePct: b.oeePct } : null), ...(b.coSec != null ? { coSec: b.coSec } : null), ...(b.operators != null ? { man: b.operators } : null) });
  };
  if (!a.procs.length) return <Card title={tr('ข้อมูล Process')}><Missing>{tr('ยังไม่มี process — กรอกที่ "จับเวลา" ก่อน')}</Missing></Card>;
  return (
    <Card title={tr('ข้อมูล Process (OEE · C/O · WIP · คน/เครื่อง)')}
      sub={tr('OEE = A × P × Q (กรอก %) หรือกรอก %OEE ตรง · ช่องว่าง = ยังไม่รู้ (ไม่ตั้ง 100% ให้เอง) · WIP = ชิ้นที่ค้างรอก่อนเข้า process นี้')}>
      {Array.isArray(boxes) && <div style={{ fontSize: 12, color: 'var(--blue)' }}><Icon glyph="🔗" size="1em" /> {tr('จับคู่ process กับกล่องในเอกสาร VSM เพื่อดึง %OEE (ถ่วงเวลารับภาระจากกะจริง) · C/O · คน')}</div>}
      {boxes?.err && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('โหลดกล่องจากเอกสาร VSM ไม่สำเร็จ')}: {boxes.err}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ fontSize: 12.5 }}>
          <thead><tr>
            <th style={th}>Process</th>{Array.isArray(boxes) && <th style={th}>{tr('กล่องใน VSM')}</th>}
            <th style={th}>A %</th><th style={th}>P %</th><th style={th}>Q %</th><th style={th}>{tr('%OEE ตรง')}</th><th style={{ ...th, textAlign: 'right' }}>OEE</th>
            <th style={th}>C/O (s)</th><th style={th}>{tr('C/O ครั้ง/วัน')}</th><th style={th}>{tr('WIP ก่อนเข้า')}</th><th style={th}>{tr('คน')}</th><th style={th}>{tr('เครื่อง')}</th><th style={th}>{tr('หุ่นยนต์')}</th>
          </tr></thead>
          <tbody>
            {a.procs.map(p => {
              const c = p.cfg;
              const oee = oeeOf(c);
              return (
                <tr key={p.name}>
                  <td style={{ fontWeight: 700 }}>{p.name}</td>
                  {Array.isArray(boxes) && <td><select value={c.vsmBoxKey || ''} disabled={!canEdit} onChange={e => applyBox(p.name, e.target.value)} style={{ width: 'auto', fontSize: 12 }}>
                    <option value="">—</option>{boxes.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}</select></td>}
                  {['a', 'p', 'q'].map(k => <td key={k}><Num value={c[k]} onChange={v => setP(p.name, { [k]: v })} disabled={!canEdit} width={62} min={0} /></td>)}
                  <td><Num value={c.oeePct} onChange={v => setP(p.name, { oeePct: v })} disabled={!canEdit} width={66} min={0} /></td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: oee == null ? 'var(--muted)' : gradeTone(grade(oee, LEAN_THRESHOLDS.oee)) }}>{oee == null ? tr('ยังไม่กรอก') : `${n1(oee)}%`}</td>
                  <td><Num value={c.coSec} onChange={v => setP(p.name, { coSec: v })} disabled={!canEdit} width={70} min={0} /></td>
                  <td><Num value={c.coFreq} onChange={v => setP(p.name, { coFreq: v })} disabled={!canEdit} width={60} min={0} /></td>
                  <td><Num value={c.wipBefore} onChange={v => setP(p.name, { wipBefore: v })} disabled={!canEdit} width={66} min={0} /></td>
                  {['man', 'machine', 'robot'].map(k => <td key={k}><Num value={c[k]} onChange={v => setP(p.name, { [k]: v })} disabled={!canEdit} width={52} min={0} /></td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <label style={{ fontSize: 12.5 }}>{tr('งานสำเร็จรอส่ง (หลัง process สุดท้าย)')} <Num value={data.wipEnd} onChange={v => update(x => ({ ...x, wipEnd: v }))} disabled={!canEdit} width={80} min={0} /> {tr('ชิ้น')}</label>
      {!data.vsmMapId && <div style={muted}>{tr('อยากดึง %OEE จากกะจริง: ไปที่ Demand & Takt → "ดึงจากเอกสาร VSM ที่บันทึกไว้" ก่อน')}</div>}
    </Card>
  );
}

/* ═════ ④ Line Balance ═════ */
function CtChart({ a, height = 280 }) {
  const rows = a.procs.map(p => ({ name: p.name, ct: Math.round(p.ct * 10) / 10, over: p.over }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 16, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="name" tick={axisTick()} interval={0} />
        <YAxis width="auto" tick={axisTick()} />
        <Tooltip {...tooltipProps(12)} formatter={(v) => [`${n1(v)} s`, 'CT']} />
        <Bar {...chartAnim()} dataKey="ct" name="CT" fill={CELL_BAR_FILL} radius={[3, 3, 0, 0]}>
          {rows.map(r => <Cell key={r.name} fill={r.over ? 'var(--red)' : 'var(--accent)'} />)}
        </Bar>
        {a.tt && <ReferenceLine y={a.tt} stroke="var(--amber)" strokeDasharray="6 4" strokeWidth={2} label={{ value: `TT ${n1(a.tt)}`, position: 'insideTopRight', fill: 'var(--amber)', fontSize: 12 }} />}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BalanceSection({ s }) {
  const a = analyze(s.data);
  if (!a.procs.length) return <Card title="Line Balance"><Missing>{tr('ยังไม่มีข้อมูลจับเวลา — กรอกที่ "จับเวลา" ก่อน')}</Missing></Card>;
  const bn = a.bottleneck;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={kpiGrid}>
        <Kpi label={tr('Takt Time ที่ใช้')} value={fmtSec(a.tt)} sub={a.dc.modeText} />
        <Kpi label={tr('process ที่ช้าสุด (คอขวด)')} value={fmtSec(bn?.ct)} tone={bn?.over ? 'var(--red)' : undefined}
          sub={bn ? `${bn.name}${a.tt ? ` · ${bn.ct > a.tt ? tr('ช้ากว่า Takt') : tr('เร็วกว่า Takt')} ${n1(Math.abs(bn.ct - a.tt))} s` : ''}` : null} />
        <Kpi label={tr('process ที่เกิน Takt')} value={a.tt ? `${a.nOver} / ${a.procs.length}` : '—'} tone={a.nOver ? 'var(--red)' : 'var(--green)'} />
        <Kpi label={tr('ประสิทธิภาพสมดุลไลน์')} value={fmtPct(a.efficiency)} tone={gradeTone(grade(a.efficiency, LEAN_THRESHOLDS.lineBalance))} sub={tr('ΣCT ÷ (จำนวน process × CT สูงสุด)')} />
        <Kpi label={tr('OEE เฉลี่ย')} value={fmtPct(a.oeeAvg)} sub={`${tr('จาก')} ${a.oeeCount}/${a.procs.length} process ${tr('ที่กรอกแล้ว')}`} tone={gradeTone(grade(a.oeeAvg, LEAN_THRESHOLDS.oee))} />
        <Kpi label={tr('กำลังผลิต/วัน')} value={a.capacityDay == null ? '—' : `${n0(a.capacityDay)}`} sub={a.dc.perDay ? `${tr('ดีมานด์')} ${n0(a.dc.perDay)} · ${a.capacityDay >= a.dc.perDay ? tr('เพียงพอ') : `${tr('ขาด')} ${n0(a.dc.perDay - a.capacityDay)}`}` : tr('AT ÷ CT คอขวด')} />
        <Kpi label={tr('สถานีขั้นต่ำตามทฤษฎี')} value={a.minStations ?? '—'} sub={`ΣCT ÷ TT · ${tr('ตอนนี้')} ${a.procs.length} process`} />
      </div>
      <Card title={tr('Cycle Time เทียบ Takt Time')} sub={tr('แท่งแดง = เกิน Takt · เส้นประ = Takt Time')}><CtChart a={a} /></Card>
      <Card title={tr('ตาราง Cycle Time')}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 12.5 }}>
            <thead><tr><th style={th}>Process</th><th style={th}>{tr('ขั้น')}</th>
              {['CT (s)', 'TT (s)', 'CT − TT', 'VA (s)', 'NNVA (s)', 'NVA (s)', tr('ยังไม่ระบุ (s)'), 'OEE'].map(h => <th key={h} style={{ ...th, textAlign: 'right' }}>{h}</th>)}<th style={th}>{tr('สถานะ')}</th></tr></thead>
            <tbody>
              {a.procs.map(p => (
                <tr key={p.name}><td style={{ fontWeight: 700 }}>{p.name}</td><td>{p.steps}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{n1(p.ct)}</td><td style={{ textAlign: 'right' }}>{n1(a.tt)}</td>
                  <td style={{ textAlign: 'right', color: p.over ? 'var(--red)' : 'var(--text2)' }}>{n1(p.diff)}</td>
                  <td style={{ textAlign: 'right', color: CLS_COLOR.VA }}>{n1(p.va)}</td><td style={{ textAlign: 'right', color: CLS_COLOR.NNVA }}>{n1(p.nnva)}</td>
                  <td style={{ textAlign: 'right', color: CLS_COLOR.NVA }}>{n1(p.nva)}</td><td style={{ textAlign: 'right', color: 'var(--muted)' }}>{p.unclassified ? n1(p.unclassified) : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{p.oee == null ? '—' : `${n1(p.oee)}%`}</td>
                  <td style={{ color: p.over ? 'var(--red)' : a.tt ? 'var(--green)' : 'var(--muted)', fontWeight: 700 }}>{!a.tt ? tr('ไม่มี TT') : p.over ? `● ${tr('เกิน TT')}` : `● ${tr('ทันเวลา')}`}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ═════ ⑤ Yamazumi ═════ */
export function YamazumiSection({ s }) {
  const y = yamazumi(s.data);
  const maxSeg = y.stacks.reduce((m, p) => Math.max(m, p.segs.length), 0);
  const rows = y.stacks.map(p => {
    const r = { name: p.name };
    p.segs.forEach((g, i) => { r[`s${i}`] = Math.round(g.sec * 100) / 100; r[`c${i}`] = g.cls; r[`l${i}`] = g.label; });
    return r;
  });
  const pareto = useMemo(() => classifyAbc(y.pareto.map(x => ({ ...x, name: x.name.length > 34 ? `${x.name.slice(0, 32)}..` : x.name, full: x.name })), d => d.value), [y.pareto]);
  if (!y.procs.length) return <Card title="Yamazumi"><Missing>{tr('ยังไม่มีข้อมูลจับเวลา — กรอกที่ "จับเวลา" ก่อน')}</Missing></Card>;
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return (
      <div style={{ ...card, padding: 10, gap: 3, fontSize: 12, maxWidth: 360 }}>
        <b>{p.name}</b>
        {Array.from({ length: maxSeg }, (_, i) => p[`s${i}`] != null && (
          <div key={i}><span style={{ color: CLS_COLOR[p[`c${i}`] || ''] }}>■</span> {n2(p[`s${i}`])} s · {p[`l${i}`]}</div>))}
      </div>
    );
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Card title={tr('Yamazumi — กองเวลางานต่อ process')} sub={tr('1 ชั้น = 1 งานย่อย (งานที่ทำพร้อมกันนับตัวนานสุด) · สีตามประเภทคุณค่างาน · เส้นประ = Takt Time')}>
        <div style={{ display: 'flex', gap: 14, fontSize: 12 }}>
          {[['VA', 'เพิ่มมูลค่า'], ['NNVA', 'จำเป็นแต่ไม่เพิ่มมูลค่า'], ['NVA', 'สูญเปล่า'], ['', 'ยังไม่ระบุ']].map(([k, t]) => <span key={k}><span style={{ color: CLS_COLOR[k] }}>■</span> {k || '—'} {tr(t)}</span>)}
        </div>
        <ResponsiveContainer width="100%" height={360}>
          <BarChart data={rows} margin={{ top: 16, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" tick={axisTick()} interval={0} />
            <YAxis width="auto" tick={axisTick()} />
            <Tooltip content={tip} />
            {Array.from({ length: maxSeg }, (_, i) => (
              <Bar {...chartAnim()} key={i} dataKey={`s${i}`} stackId="y" fill={CELL_BAR_FILL} stroke="var(--card)" strokeWidth={1}>
                {rows.map(r => <Cell key={r.name} fill={CLS_COLOR[r[`c${i}`] || '']} />)}
              </Bar>
            ))}
            {y.tt && <ReferenceLine y={y.tt} stroke="var(--amber)" strokeDasharray="6 4" strokeWidth={2} label={{ value: `TT ${n1(y.tt)}`, position: 'insideTopRight', fill: 'var(--amber)', fontSize: 12 }} />}
          </BarChart>
        </ResponsiveContainer>
      </Card>
      <div style={kpiGrid}>
        <Kpi label="VA" value={fmtSec(y.sumVa)} tone="var(--green)" sub={fmtPct(y.vaPct)} />
        <Kpi label="NNVA" value={fmtSec(y.sumNnva)} tone="var(--amber)" />
        <Kpi label="NVA" value={fmtSec(y.sumNva)} tone="var(--red)" sub={fmtPct(y.nvaPct)} />
        {y.unclassified > 0 && <Kpi label={tr('ยังไม่ระบุ')} value={fmtSec(y.unclassified)} sub={tr('ไม่เข้า %VA')} />}
      </div>
      <Card title={tr('พาเรโตงานสูญเปล่า (NVA) — เป้าหมายแรกของ Kaizen')}>
        {pareto.length ? <ParetoChart rows={pareto} unit="s" /> : <Missing>{tr('ยังไม่มีงานที่ระบุเป็น NVA')}</Missing>}
      </Card>
    </div>
  );
}

/* ═════ ⑥ เจาะ Process (Detail+) ═════ */
export function DetailSection({ s }) {
  const a = analyze(s.data);
  const [pick, setPick] = useState('');
  const p = a.procs.find(x => x.name === pick) || a.bottleneck || a.procs[0];
  if (!p) return <Card title={tr('เจาะ Process')}><Missing>{tr('ยังไม่มีข้อมูลจับเวลา — กรอกที่ "จับเวลา" ก่อน')}</Missing></Card>;
  const ff = fixFirst(p, a.tt);
  const slow = p.rows.reduce((m, x) => (!m || (x.ct || 0) > (m.ct || 0) ? x : m), null);
  const slowOf = (t) => { const r = p.rows.filter(x => x.typeEff === t && x.ct > 0); return r.length ? Math.max(...r.map(x => x.ct)) : null; };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={muted}>Process</span>
        <select value={p.name} onChange={e => setPick(e.target.value)} style={{ width: 'auto' }}>{a.procs.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}</select>
      </div>
      <div style={kpiGrid}>
        <Kpi label={tr('จำนวนขั้น')} value={p.steps} />
        <Kpi label="CT" value={fmtSec(p.ct)} tone={p.over ? 'var(--red)' : undefined} sub={a.tt ? `${p.over ? tr('เกิน Takt') : tr('ทัน Takt')} (${n1(p.diff)} s)` : tr('ยังไม่มี Takt')} />
        <Kpi label={tr('ขั้นที่ช้าสุด')} value={fmtSec(slow?.ct)} sub={slow ? `${tr('ขั้น')} ${slow.step ?? '-'} · ${slow.typeEff || '-'} · ${slow.clsEff || '-'} · ${p.rawSum ? n0((slow.ct / p.ct) * 100) : '-'}% ${tr('ของ CT')}` : null} />
        {['Robot', 'Machine', 'Man', 'JIG'].map(t => <Kpi key={t} label={`${tr('ช้าสุด')} ${t}`} value={fmtSec(slowOf(t))} />)}
      </div>
      {ff && (
        <Card title={`${tr('แก้ตรงนี้ก่อน')}`} sub={tr('คะแนน = เวลา × น้ำหนัก (NVA 1.0 · NNVA 0.7 · VA 0.4 · ยังไม่ระบุ 0.7)')} style={{ borderLeft: '4px solid var(--accent)' }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('ขั้น')} {ff.row.step ?? '-'} · {ff.row.element} <span style={{ color: CLS_COLOR[ff.row.clsEff] }}>({ff.row.typeEff || '-'} · {ff.row.clsEff || tr('ยังไม่ระบุ')})</span></div>
          <div style={{ fontSize: 13 }}>
            {ff.row.clsEff === 'NVA' ? tr('ถ้าตัดขั้นตอนนี้ออกได้') : tr('ถ้าลดเวลาขั้นตอนนี้ลงครึ่งหนึ่ง')} ({tr('ลด')} {n1(ff.cut)} s) → {tr('CT ของ process เหลือประมาณ')} <b>{n1(ff.newCt)} s</b>{' '}
            {ff.meetsTakt == null ? null : ff.meetsTakt ? <b style={{ color: 'var(--green)' }}>● {tr('ทัน Takt Time')}</b> : <b style={{ color: 'var(--red)' }}>● {tr('ยังเกิน Takt อีก')} {n1(ff.overBy)} s</b>}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text2)' }}><Icon glyph="💡" size="1em" /> {ff.advice}</div>
        </Card>
      )}
      <Card title={tr('งานย่อยใน process')}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 12.5 }}>
            <thead><tr><th style={th}>{tr('ขั้น')}</th><th style={th}>{tr('งานย่อย')}</th><th style={th}>{tr('ประเภท')}</th><th style={th}>{tr('คุณค่า')}</th>
              <th style={{ ...th, textAlign: 'right' }}>CT (s)</th><th style={{ ...th, textAlign: 'right' }}>{tr('สัดส่วนของ CT')}</th></tr></thead>
            <tbody>{p.rows.map(x => (
              <tr key={x.idx} style={{ opacity: x.skip ? 0.55 : 1, background: ff?.row.idx === x.idx ? 'var(--accent-dim)' : undefined }}>
                <td>{x.step ?? ''}</td><td>{x.element}</td><td>{x.typeEff || '—'}</td><td style={{ color: CLS_COLOR[x.clsEff] }}>{x.clsEff || '—'}</td>
                <td style={{ textAlign: 'right' }}>{x.skip && '∥ '}{n2(x.ct)}</td>
                <td style={{ textAlign: 'right' }}>{x.skip ? tr('ทำพร้อมกัน') : p.ct ? `${n1(((x.ct || 0) / p.ct) * 100)}%` : '—'}</td></tr>))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ═════ ⑦ Standard Work Combination Table ═════ */
const KIND = { man: { t: 'คน (Manual)', c: 'var(--blue)', dash: '' }, auto: { t: 'เครื่อง (Auto)', c: 'var(--amber)', dash: '6 4' }, walk: { t: 'เดิน (Walk)', c: 'var(--green)', dash: '2 3' }, move: { t: 'เคลื่อนย้าย (Move)', c: 'var(--text2)', dash: '2 3' } };
export function StdWorkSection({ s }) {
  const a = analyze(s.data);
  const [pick, setPick] = useState('');
  const sw = standardWork(s.data, pick || a.procs[0]?.name);
  if (!sw.proc) return <Card title="Standard Work"><Missing>{tr('ยังไม่มีข้อมูลจับเวลา — กรอกที่ "จับเวลา" ก่อน')}</Missing></Card>;
  const span = Math.max(sw.tt || 0, sw.cycle || 0, 10) * 1.08;
  /* 🖨️ ใบพิมพ์ = process ที่เลือกอยู่ · พิมพ์ตามค่าบนจอ (ยังไม่บันทึกก็พิมพ์ได้ แต่บอกให้รู้) · ทะเบียน /doc-forms 'lean_standard_work' */
  const doPrint = async (all = false) => {
    if (s.dirty) toast.info(tr('ใบที่พิมพ์ใช้ค่าบนจอ ซึ่งยังไม่ได้บันทึก'));
    const ok = await printStandardWork({ data: s.data, procName: all ? ALL_PROCS : sw.proc.name, title: s.title });
    if (!ok) toast.error(tr('เปิดหน้าพิมพ์ไม่ได้ — เบราว์เซอร์บล็อกป็อปอัป'));
  };
  const W = 640, rowH = 24, padL = 0;
  const x = (t) => padL + (t / span) * W;
  return (
    <Card title={tr('ตารางรวมงานมาตรฐาน (Standard Work Combination Table)')}
      sub={tr('แยกคน/เครื่อง/เดิน/เคลื่อนย้ายจากคำในงานย่อย + ประเภท (ชุดคำเดียวกับ Excel) · บันไดเวลาเรียงตามขั้น · เส้นแดง = Takt')}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
        <select value={sw.proc.name} onChange={e => setPick(e.target.value)} style={{ width: 'auto' }}>{a.procs.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
        <span>Takt <b>{fmtSec(sw.tt)}</b></span>
        <span>Cycle <b style={{ color: sw.tt && sw.cycle > sw.tt ? 'var(--red)' : 'var(--green)' }}>{fmtSec(sw.cycle)}</b></span>
        <span>{tr('ปริมาณ/เดือน')} <b>{n0(sw.volumeMonth)}</b></span>
        <span>{tr('เวลาทำงาน')} <b>{sw.workHrDay == null ? '—' : `${n1(sw.workHrDay)} ${tr('ชม./วัน')}`}</b></span>
        <button type="button" className="pg-btn sm" onClick={() => doPrint(false)}><Icon glyph="🖨️" size="1em" /> {tr('พิมพ์ใบงานมาตรฐาน')}</button>
        {a.procs.length > 1 && <button type="button" className="pg-btn sm" onClick={() => doPrint(true)}><Icon glyph="🖨️" size="1em" /> {tr('พิมพ์ทุก process')} ({a.procs.length})</button>}
        {Object.entries(KIND).map(([k, v]) => <span key={k} style={{ color: v.c }}>━ {tr(v.t)}</span>)}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ fontSize: 12.5 }}>
          <thead><tr><th style={th}>#</th><th style={th}>{tr('งานย่อย')}</th>{['man', 'auto', 'walk', 'move'].map(k => <th key={k} style={{ ...th, textAlign: 'right', color: KIND[k].c }}>{tr(KIND[k].t)}</th>)}
            <th style={{ ...th, minWidth: W }}>{tr('เวลา (วินาที)')} 0 – {n0(span)}</th></tr></thead>
          <tbody>
            {sw.items.map((it, i) => (
              <tr key={i} style={{ opacity: it.skip ? 0.6 : 1 }}>
                <td>{it.no}</td><td style={{ maxWidth: 280 }}>{it.element}</td>
                {['man', 'auto', 'walk', 'move'].map(k => <td key={k} style={{ textAlign: 'right' }}>{it.kind === k ? n1(it.sec) : ''}</td>)}
                <td style={{ padding: 0 }}>
                  <svg width={W} height={rowH} style={{ display: 'block' }} aria-hidden="true">
                    {sw.tt && <line x1={x(sw.tt)} x2={x(sw.tt)} y1={0} y2={rowH} stroke="var(--red)" strokeWidth={2} />}
                    <line x1={x(it.start)} x2={x(it.start + it.sec)} y1={rowH / 2} y2={rowH / 2} stroke={KIND[it.kind].c} strokeWidth={4} strokeDasharray={KIND[it.kind].dash} />
                  </svg>
                </td>
              </tr>
            ))}
            <tr style={{ fontWeight: 700 }}><td></td><td>{tr('รวม (ทุกแถว)')}</td>{['man', 'auto', 'walk', 'move'].map(k => <td key={k} style={{ textAlign: 'right' }}>{n1(sw.totals[k])}</td>)}
              <td style={{ fontSize: 12.5 }}>CT {n1(sw.cycle)} s · TT {n1(sw.tt)} s · {sw.tt ? (sw.cycle > sw.tt ? <span style={{ color: 'var(--red)' }}>● {tr('เกิน Takt')} {n1(sw.cycle - sw.tt)} s</span> : <span style={{ color: 'var(--green)' }}>● {tr('ทัน Takt')}</span>) : tr('ไม่มี Takt')}</td></tr>
          </tbody>
        </table>
      </div>
      <div style={muted}>{tr('ใบพิมพ์ A4 แนวนอน 1 หน้า = 10 ขั้นตอน · "พิมพ์ทุก process" = ต่อกันตามลำดับไลน์ process ละหน้าใหม่ · เลขฟอร์ม/Rev/ช่องเซ็นตั้งที่ทะเบียนเอกสาร (/doc-forms)')}</div>
    </Card>
  );
}

/* ═════ ⑧ สรุป (Summary + Dashboard+) ═════ */
export function SummarySection({ s }) {
  const a = analyze(s.data);
  const probs = problems(a);
  const job = s.data.job;
  if (!a.procs.length) return <Card title={tr('สรุป')}><Missing>{tr('ยังไม่มีข้อมูลจับเวลา — เริ่มที่ "Demand & Takt" แล้ว "จับเวลา"')}</Missing></Card>;
  const bn = a.bottleneck;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 13, color: 'var(--text2)' }}>
        {[job.partNo, job.partName, job.customer, job.line && `${tr('ไลน์')} ${job.line}`, job.date].filter(Boolean).join(' · ') || tr('ยังไม่ได้กรอกข้อมูลงาน')}
      </div>
      <div style={kpiGrid}>
        <Kpi label={tr('ความต้องการ/วัน')} value={n0(a.dc.perDay)} sub={tr('ชิ้น/วัน')} />
        <Kpi label="Takt Time" value={fmtSec(a.tt)} sub={a.dc.modeText} />
        <Kpi label={tr('CT คอขวด')} value={fmtSec(bn?.ct)} tone={gradeTone(!bn || !a.tt ? 0 : bn.ct > a.tt ? 3 : bn.ct >= 0.9 * a.tt ? 2 : 1)} sub={bn && a.tt ? `${bn.name} · ${n0(bn.load)}% ${tr('ของ TT')}` : bn?.name} />
        <Kpi label="Line Balance" value={fmtPct(a.efficiency)} tone={gradeTone(grade(a.efficiency, LEAN_THRESHOLDS.lineBalance))} sub={a.efficiency == null ? null : `Balance loss ${n0(100 - a.efficiency)}%`} />
        <Kpi label={tr('PT (เวลางานรวม)')} value={fmtSec(a.ptSec)} sub={`${a.procs.length} process`} />
        <Kpi label="Lead time (PLT)" value={a.pltDays == null ? '—' : `${n2(a.pltDays)} ${tr('วัน')}`}
          sub={a.wipTotal == null ? tr('ยังไม่กรอก WIP (ข้อมูล Process)') : `WIP ${n0(a.wipTotal)} ${tr('ชิ้น')}${a.wipMissing ? ` · ${tr('ยังไม่กรอก')} ${a.wipMissing} process` : ''}`} />
        <Kpi label={tr('%VA ของ Lead time')} value={a.leadVaPct == null ? '—' : `${n2(a.leadVaPct)}%`} sub="PT ÷ (PT + PLT × AT + รอ)" />
        <Kpi label={tr('VA ของเวลางาน')} value={fmtPct(a.vaPct)} tone={gradeTone(grade(a.vaPct, LEAN_THRESHOLDS.vaPct))} sub={a.nvaPct == null ? null : `NVA ${n0(a.nvaPct)}%`} />
        <Kpi label={tr('OEE เฉลี่ย')} value={fmtPct(a.oeeAvg)} tone={gradeTone(grade(a.oeeAvg, LEAN_THRESHOLDS.oee))} sub={`${tr('เป้าหมาย')} ${LEAN_THRESHOLDS.oee[0]}% · ${a.oeeCount}/${a.procs.length} ${tr('กรอกแล้ว')}`} />
        <Kpi label={tr('C/O รวม/วัน')} value={a.coDaySec ? `${n0(a.coDaySec / 60)} ${tr('นาที')}` : '—'} />
      </div>
      <Card title={tr('ปัญหาที่พบ / จุดที่ควรดู')} sub={tr('เกณฑ์เดียวกับ Excel: Line balance ≥85 ดี · ≥70 เฝ้าระวัง · VA ≥30/≥15 · OEE ≥85/≥60 · คอขวด ≥90% ของ TT = ใกล้เต็ม')}>
        {probs.length ? probs.map(p => (
          <div key={p.i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '6px 10px', borderRadius: 'var(--r-md)', background: SEV[p.sev].bg }}>
            <b style={{ color: SEV[p.sev].c, minWidth: 64, fontSize: 12 }}>● {tr(SEV[p.sev].t)}</b><span>{p.text}</span>
          </div>)) : <Missing>{tr('ไม่พบปัญหา')}</Missing>}
      </Card>
      <Card title={tr('Cycle Time เทียบ Takt Time')}><CtChart a={a} height={240} /></Card>
    </div>
  );
}
