/* ══ 📈 จุดโปรเจค OEE → แผง "OEE ไลน์ + 5 ตัวชี้วัดบริษัท" (Man Power · SPH · Downtime · Quality · SMED) — 06/12 · loop smf01 ══
   · อ่านอย่างเดียว ตัวเลขมาจากรายงานผลิต/เช็คชื่อจริง (useOeeLine) · สูตร oeeLine.js
   · ตัดสินสีเฉพาะตัวที่มีเป้าใน Obeya (kpi_definitions ของส่วนงานไลน์ · ผ่าน scoreDef) — ไม่มีเป้า = เทา "ยังไม่ตั้งเป้า" ห้ามเดาเขียว
   · ข้อมูลไม่พอ/โหลดไม่ครบ = เขียนบนจอ (dataNotes) ห้ามโชว์เหมือนปกติ */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import { scoreDef } from '../../utils/kpiSetup';
import { stdOwnOf } from '../../utils/stdManpower';
import useProductionLines from '../../utils/useProductionLines';
import useOeeLine from './useOeeLine';
import { dataNotes, lineMonthly } from './oeeLine.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16 };
const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
const TONE = { good: 'green', warn: 'amber', bad: 'red' };

/* เป้าจาก Obeya — แถว KPI ของส่วนงานไลน์ ปีนี้ (อ่านอย่างเดียว · ไม่มี = ไม่ตัดสิน) */
function useObeyaDefs(section, year) {
  const [defs, setDefs] = useState({});
  useEffect(() => {
    let alive = true;
    if (!section) { setDefs({}); return () => { alive = false; }; }
    supabase.from('kpi_definitions')
      .select('name, unit, direction, commit_value, target_value, commit_compare, target_compare, score_by_plan')
      .eq('year', year).eq('is_active', true).eq('scope_kind', 'section').eq('scope_value', section).in('name', ['OEE', 'PPM'])
      .then(({ data, error }) => { if (alive) setDefs(error ? { _error: error.message } : Object.fromEntries((data || []).map(d => [d.name, d]))); });
    return () => { alive = false; };
  }, [section, year]);
  return defs;
}

function Tile({ icon, title, value, unit, sub, def, pick, months, d = 1 }) {
  const st = def ? scoreDef(value, def).status : 'unknown';
  const tone = TONE[st];
  return (
    <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span aria-hidden style={{ fontSize: 18 }}>{icon}</span>
        <span style={{ fontWeight: 800 }}>{title}</span>
        <div style={{ flex: 1 }} />
        {def
          ? <span style={{ fontSize: 11, fontWeight: 700, color: tone ? `var(--${tone})` : 'var(--muted)' }}>{tr('เป้า')} {fmt(def.target_value)} · {tr('Commit')} {fmt(def.commit_value)}</span>
          : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ยังไม่ตั้งเป้า')}</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 28, fontWeight: 900, color: tone ? `var(--${tone})` : 'var(--text)' }}>{fmt(value, d)}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{unit} · {tr('ทั้งปี')}</span>
      </div>
      {sub && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{sub}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
        {months.map((m, i) => {
          const v = m.v ? pick(m.v) : null;
          const t = def && v != null ? TONE[scoreDef(v, def).status] : null;
          return (
            <div key={m.k} style={{ textAlign: 'center', padding: '4px 2px', borderRadius: 'var(--r-sm, 6px)', border: `1px solid ${t ? `var(--${t}-line)` : 'var(--border)'}`, background: t ? `var(--${t}-dim)` : 'transparent' }}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{monthsShort()[i]}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: t ? `var(--${t})` : v == null ? 'var(--muted)' : 'var(--text)' }}>{fmt(v, d)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const TypeTable = ({ title, rows, empty }) => (
  <div style={panel}>
    <div style={{ fontWeight: 800, marginBottom: 8 }}>{title}</div>
    {!rows.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{empty}</div> : (
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr style={{ color: 'var(--muted)', fontSize: 12, textAlign: 'right' }}>
          <th style={{ textAlign: 'left', padding: '4px 0' }}>{tr('ประเภท')}</th><th>{tr('ครั้ง')}</th><th>{tr('นาที')}</th><th>{tr('เฉลี่ย/ครั้ง')}</th>
        </tr></thead>
        <tbody>{rows.slice(0, 10).map(r => (
          <tr key={r.type} style={{ borderTop: '1px solid var(--border)', textAlign: 'right' }}>
            <td style={{ textAlign: 'left', padding: '5px 0' }}>{tr(r.type)}</td><td>{fmt(r.n, 0)}</td><td>{fmt(r.min, 0)}</td><td>{fmt(r.avg)}</td>
          </tr>
        ))}</tbody>
      </table>
    )}
    {rows.length > 10 && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>{tr('แสดง 10 อันดับแรก จาก')} {rows.length} {tr('ประเภท')}</div>}
  </div>
);

export default function OeeLinePanel({ lineName, year }) {
  const lines = useProductionLines();
  const line = useMemo(() => (lines || []).find(l => l.name === lineName) || null, [lines, lineName]);
  const data = useOeeLine(lineName, line?.id ?? null, year);
  const defs = useObeyaDefs(line?.section || null, year);
  const r = useMemo(() => {
    if (data.loading) return null;
    const pm = data.pairMap;
    return lineMonthly({
      year, sessions: data.sessions, downtimes: data.downtimes, orders: data.orders, presence: data.presence,
      pairOf: pm ? (m) => pm[m] || null : () => null, stdOf: (sh) => stdOwnOf(line, sh),
    });
  }, [data, year, line]);

  if (data.loading) return <div style={{ ...panel, color: 'var(--muted)' }}>{tr('กำลังโหลดข้อมูลผลิตของไลน์')} {lineName}…</div>;
  if (!r?.total) {
    return <div style={{ ...panel, color: data.error ? 'var(--red)' : 'var(--muted)' }}>{data.error ? tr(data.error) : `${tr('ยังไม่มีกะผลิตของไลน์นี้ในปี')} ${year}`}</div>;
  }
  const t = r.total;
  const notes = [...(data.error ? [data.error] : []), ...(data.presenceError ? [`Man Power: ${data.presenceError}`] : []),
    ...(data.pairMap ? [] : ['โหลดทะเบียนพาร์ทคู่ไม่ได้ — SPH ยังไม่ยุบงานคู่ RH/LH (อาจสูงกว่าจริง)']), ...dataNotes({ sessions: data.sessions, total: t })];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...panel, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 800 }}>📈 {tr('OEE ไลน์')} {lineName}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{year} · {fmt(t.shifts, 0)} {tr('กะ')} · {tr('ข้อมูลจากรายงานผลิตจริง (อ่านอย่างเดียว)')}</span>
        <div style={{ flex: 1 }} />
        <Link className="pg-btn" to={`/line-oee?line=${encodeURIComponent(lineName)}`}>📟 {tr('OEE สด')}</Link>
        <Link className="pg-btn" to="/oee-analytics">📊 {tr('วิเคราะห์ OEE')}</Link>
      </div>
      {notes.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--amber)', background: 'var(--amber-dim)', borderRadius: 'var(--r-md)', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {notes.map(n => <div key={n}>⚠ {tr(n)}</div>)}
        </div>
      )}
      {defs._error && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⚠ {tr('อ่านเป้า KPI จาก Obeya ไม่ได้')}: {defs._error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile icon="📈" title="OEE" value={t.oee} unit="%" def={defs.OEE} months={r.months} pick={v => v.oee}
          sub={`A ${fmt(t.a)}% × P ${fmt(t.p)}% × Q ${fmt(t.q)}%`} />
        <Tile icon="👷" title="Man Power" value={t.mpAvg} unit={tr('คน/กะ')} months={r.months} pick={v => v.mpAvg}
          sub={`${tr('มาตรฐาน')} ${fmt(t.mpStd)} ${tr('คน/กะ')} · ${fmt(t.pcsPerManHr)} ${tr('ชิ้น/คน-ชม.')} · ${tr('มีเช็คชื่อ')} ${fmt(t.mpShifts, 0)}/${fmt(t.shifts, 0)} ${tr('กะ')}`} />
        <Tile icon="⚙️" title="SPH" value={t.sph} unit="Stroke/hr" months={r.months} pick={v => v.sph} d={0}
          sub={`${fmt(t.strokes, 0)} stroke · ${tr('เวลาเดิน')} ${fmt(t.runHr)} ${tr('ชม.')} (${tr('เวลากะ × %A')})`} />
        <Tile icon="⏱️" title="Downtime" value={t.dtMin} unit={tr('นาที')} months={r.months} pick={v => v.dtMin} d={0}
          sub={`${fmt(t.dtN, 0)} ${tr('ครั้ง')} · ${fmt(t.dtPerShift)} ${tr('นาที/กะ')}`} />
        <Tile icon="✅" title="Quality" value={t.ppm} unit="PPM" def={defs.PPM} months={r.months} pick={v => v.ppm} d={0}
          sub={`%Q ${fmt(t.q)}% · ${tr('ของเสีย')} ${fmt(t.ng, 0)} / ${tr('ผลิต')} ${fmt(t.produced, 0)} ${tr('ชิ้น')}`} />
        <Tile icon="🔄" title="SMED" value={t.smedAvg} unit={tr('นาที/ครั้ง')} months={r.months} pick={v => v.smedAvg}
          sub={`${fmt(t.smedN, 0)} ${tr('ครั้ง')} · ${tr('นานสุด')} ${fmt(t.smedMax, 0)} ${tr('นาที')} · ${tr('รวม')} ${fmt(t.smedMin, 0)} ${tr('นาที')}`} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <TypeTable title={`⏱️ ${tr('Downtime ตามประเภท (ทั้งปี)')}`} rows={r.dtTypes} empty={tr('ยังไม่มี downtime')} />
        <TypeTable title={`🔄 ${tr('SMED — กลุ่ม Setup & Adjustment')}`} rows={r.smedTypes}
          empty={tr('ยังไม่มี downtime ในกลุ่ม Setup')} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('SMED นับจากประเภท downtime ที่ทะเบียนจัดอยู่กลุ่ม "Setup & Adjustment" (6 Big Losses) — ประเภทไหนไม่ใช่การเปลี่ยนแม่พิมพ์ ย้ายกลุ่มได้ที่ทะเบียนประเภท downtime')}
        {' · '}{tr('ใส่เป้า Man Power / SPH / Downtime / SMED ได้ที่ Obeya (ตอนนี้มีเป้าเฉพาะ OEE และ PPM ของส่วนงาน)')}
      </div>
    </div>
  );
}
