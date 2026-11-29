/* ══ 🌍 CFO → Dashboard (ยกจากเว็บ TSAT4 Activity "CFO" 29/11 · loop smf01) ══════════════════════════════════════
   ส่วนย่อย: กลยุทธ์ (PDF e-book ของกลาง) · ภาพรวม (tCO₂e ต่อ Scope เทียบปีฐาน + รายเดือน + รายหมวด) ·
   ความครบรายกิจกรรม (เดือนที่บันทึก / ถึงกำหนด) · ทีม — แผนงานวาดที่หน้าแม่ (usePlanSetting · Gantt)
   · สูตรอยู่ `dash.js` (เทส) · tCO₂e คิดใน view `act08_v_entry` (สูตรเดียวกับเว็บเดิม)
   · ข้อมูลไม่พอ = เขียนบนจอ (ยังไม่มีข้อมูลปีเทียบ / ยังไม่มีกิจกรรม) ห้ามโชว์ 0 */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { StrategyBook } from '../../components/StrategyBook';
import StdBarChart from '../../components/StdBarChart';
import useFitHeight from '../../utils/useFitHeight';
import { ACT_CODE, SCOPES, TEAM_ROLES, labelOf } from './labels.js';
import { changePct, compareYearOf, progressOf, summarize } from './dash.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16 };
const Note = ({ children }) => <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{children}</div>;
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const t3 = (v) => (v == null ? '-' : nf.format(v));
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', zIndex: 1 };
const td = { padding: '6px 10px', fontSize: 13, color: 'var(--text)', borderBottom: '1px solid var(--border)' };
const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

function useCfoData(year, tick) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${tick}`;
  useEffect(() => {
    let alive = true;
    (async () => {
      const st = await supabase.from('act08_setting').select('key, value');
      const settings = Object.fromEntries((st.data || []).map(r => [r.key, r.value]));
      const cmp = compareYearOf(year, settings);
      const rowsOf = (y) => fetchAllPages(() => supabase.from('act08_v_entry')
        .select('id, month, scope, scope_code, scope_name, activity_id, qty, tco2e, tco2e_bio, separate, part, department')
        .gte('month', `${y}-01-01`).lte('month', `${y}-12-01`), { orderBy: 'id' });
      const [cur, base, acts, efs, team] = await Promise.all([
        rowsOf(year), rowsOf(cmp.year),
        supabase.from('act08_activity').select('id, department, name, detail, ef_id, calc, status').order('department').order('id'),
        supabase.from('act08_ef').select('id, scope_code, name, unit'),
        supabase.from('act08_team').select('act_team, employee_code, employee_name, role, department, status').eq('year', year),
      ]);
      if (!alive) return;
      setGot({
        key, settings, cmp, cur: cur.rows, base: base.rows, activities: acts.data || [], efs: efs.data || [], team: team.data || [],
        err: st.error?.message || cur.error || base.error || acts.error?.message || efs.error?.message || team.error?.message || '',
      });
    })();
    return () => { alive = false; };
  }, [year, key]);
  return got.key === key ? got : null;
}

function Tile({ label, value, unit, sub, tone }) {
  return (
    <div style={{ ...panel, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4, borderTop: `3px solid var(--${tone})` }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{unit}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

function FillTable({ children, min = 240 }) {
  const [ref, h] = useFitHeight(0, min);
  return <div ref={ref} style={{ ...panel, padding: 0, overflow: 'auto', ...(h != null ? { height: h } : { maxHeight: '60vh' }) }}>{children}</div>;
}

export default function DashboardCfo({ sec, year, yearPick, tick, q, onLoaded }) {
  const data = useCfoData(year, tick);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);
  const today = getWorkDate();
  const [scopeF, setScopeF] = useState(0);
  const sum = useMemo(() => (data ? summarize({ cur: data.cur, base: data.base, target: Number(data.settings.target_percent ?? 5) || 0 }) : null), [data]);
  const prog = useMemo(() => {
    if (!data) return [];
    const efScope = new Map(data.efs.map(e => [e.id, { ...e, scope: Number(String(e.scope_code).split('-')[0]) }]));
    return progressOf({ activities: data.activities.filter(a => a.status === 'Active'), efScope, rows: data.cur, year, today });
  }, [data, year, today]);
  const needle = q.trim().toLowerCase();

  if (sec === 'strategy') return <StrategyBook key={tick} code={ACT_CODE} title="CFO" />;
  const head = (extra) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {yearPick}
      {extra}
      {!data && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>}
      {data?.err && <span style={{ fontSize: 13, color: 'var(--red)' }}>{data.err}</span>}
    </div>
  );
  if (!data) return head();
  const cmpLabel = `${data.cmp.isBase ? tr('ปีฐาน') : tr('ปีก่อน')} ${yearDisplay(data.cmp.year)}`;

  if (sec === 'summary') {
    if (!data.cur.length) return <>{head()}<Note>{tr('ยังไม่มีข้อมูลรายเดือนของปีนี้ — บันทึกที่ Edit Data (รอบถัดไป) หรือย้ายข้อมูลจากเว็บเดิมก่อน')}</Note></>;
    const pctTxt = (now, was) => {
      if (!sum.hasBase) return `${tr('ยังไม่มีข้อมูล')} ${cmpLabel}`;
      const p = changePct(now, was);
      return p == null ? `${cmpLabel}: -` : `${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p)}% ${tr('เทียบ')} ${cmpLabel} (${t3(was)})`;
    };
    const mShort = monthsShort();
    const chart = sum.months.map(m => ({ name: mShort[m.month - 1], value: m.total }));
    const target = Number(data.settings.target_percent ?? 5) || 0;
    return (
      <>
        {head(<span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เทียบกับ')} {cmpLabel} · {tr('เป้าลด')} {target}%</span>)}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12, alignContent: 'start' }}>
          <Tile label={tr('รวม Scope 1+2+3')} value={t3(sum.total)} unit="tCO₂e" tone="accent" sub={pctTxt(sum.total, sum.compareTotal)} />
          {SCOPES.map((s, i) => (
            <Tile key={s.value} label={s.label} value={t3(sum.scopes[i])} unit="tCO₂e" tone={s.tone} sub={pctTxt(sum.scopes[i], sum.compareScopes[i])} />
          ))}
          <Tile label={tr('รายงานแยก (Biogenic · HCFC)')} value={t3(sum.separate)} unit="tCO₂e" tone="border2" sub={tr('ไม่รวมในยอด Scope')} />
        </div>
        <StdBarChart title={`${tr('tCO₂e รายเดือน')} ${yearDisplay(year)}`} data={chart} color="var(--green)" seriesLabel={tr('Scope 1+2+3')} digits={1} yTitle="tCO₂e" height={220} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))', gap: 12, alignContent: 'start' }}>
          <div style={{ ...panel, padding: 0, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{tr('เดือน')}</th>{SCOPES.map(s => <th key={s.value} style={{ ...th, ...num }}>{s.label}</th>)}
                <th style={{ ...th, ...num }}>{tr('รวม')}</th><th style={{ ...th, ...num }}>{cmpLabel}</th><th style={{ ...th, ...num }}>{tr('เป้า')}</th>
              </tr></thead>
              <tbody>{sum.months.map(m => (
                <tr key={m.month}>
                  <td style={td}>{mShort[m.month - 1]}</td>
                  {m.scopes.map((v, i) => <td key={i} style={{ ...td, ...num }}>{m.total == null ? '-' : t3(v)}</td>)}
                  <td style={{ ...td, ...num, fontWeight: 700 }}>{t3(m.total)}</td>
                  <td style={{ ...td, ...num, color: 'var(--muted)' }}>{t3(m.base)}</td>
                  <td style={{ ...td, ...num, color: m.total != null && m.target != null && m.total > m.target ? 'var(--red)' : 'var(--muted)' }}>{t3(m.target)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ ...panel, padding: 0, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>{tr('หมวด')}</th><th style={{ ...th, ...num }}>{yearDisplay(year)}</th><th style={{ ...th, ...num }}>{cmpLabel}</th><th style={{ ...th, ...num }}>%</th></tr></thead>
              <tbody>{sum.categories.map(c => (
                <tr key={c.key}>
                  <td style={td}>{c.label}</td>
                  <td style={{ ...td, ...num, fontWeight: 700 }}>{t3(c.tco2e)}</td>
                  <td style={{ ...td, ...num, color: 'var(--muted)' }}>{sum.hasBase ? t3(c.base) : '-'}</td>
                  <td style={{ ...td, ...num, color: 'var(--muted)' }}>{sum.total ? `${Math.round((c.tco2e / sum.total) * 1000) / 10}%` : '-'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  if (sec === 'scope') {
    const list = prog.filter(p => (!scopeF || p.scope === scopeF)
      && (!needle || `${p.department} ${p.name} ${p.detail || ''} ${p.source}`.toLowerCase().includes(needle)))
      .sort((a, b) => (a.scope ?? 9) - (b.scope ?? 9) || a.scope_code.localeCompare(b.scope_code, 'en', { numeric: true }) || a.department.localeCompare(b.department));
    const mShort = monthsShort();
    const due = list[0]?.due ?? 0;
    const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
    return (
      <>
        {head(
          <select style={sel} value={scopeF} onChange={e => setScopeF(Number(e.target.value))} aria-label={tr('Scope')}>
            <option value={0}>{tr('ทุก Scope')}</option>
            {SCOPES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>,
        )}
        {!data.activities.length ? <Note>{tr('ยังไม่มีกิจกรรม — เพิ่มที่ Setting → กิจกรรม')}</Note> : (
          <FillTable>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{tr('หมวด')}</th><th style={th}>{tr('หน่วยงาน')}</th><th style={th}>{tr('กิจกรรม')}</th>
                {mShort.map((m, i) => <th key={m} style={{ ...th, textAlign: 'center', padding: '7px 4px', opacity: i + 1 > due ? 0.5 : 1 }}>{m}</th>)}
                <th style={{ ...th, ...num }}>{tr('ครบ')}</th><th style={{ ...th, ...num }}>{tr('ปริมาณ')}</th><th style={{ ...th, ...num }}>tCO₂e</th>
              </tr></thead>
              <tbody>{list.map(p => (
                <tr key={p.id}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{p.scope_code}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{p.department}</td>
                  <td style={{ ...td, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={[p.name, p.detail, p.source].filter(Boolean).join(' · ')}>{p.name}{p.detail ? <span style={{ color: 'var(--muted)' }}> · {p.detail}</span> : null}</td>
                  {mShort.map((m, i) => {
                    const has = p.months.includes(i + 1);
                    const late = !has && i + 1 <= due;
                    return <td key={m} style={{ ...td, textAlign: 'center', padding: '6px 4px', color: has ? 'var(--green)' : late ? 'var(--red)' : 'var(--muted)' }}>{has ? '●' : late ? '○' : '·'}</td>;
                  })}
                  <td style={{ ...td, ...num, color: p.pct == null ? 'var(--muted)' : p.pct >= 100 ? 'var(--green)' : p.pct >= 50 ? 'var(--amber)' : 'var(--red)', fontWeight: 700 }}>{p.pct == null ? '-' : `${p.pct}%`}</td>
                  <td style={{ ...td, ...num }}>{p.qty ? `${nf.format(p.qty)} ${p.unit}` : '-'}</td>
                  <td style={{ ...td, ...num, fontWeight: 700 }}>{p.tco2e ? t3(p.tco2e) : '-'}</td>
                </tr>
              ))}</tbody>
            </table>
          </FillTable>
        )}
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          {list.length} {tr('กิจกรรม')} · <span style={{ color: 'var(--green)' }}>●</span> {tr('บันทึกแล้ว')} · <span style={{ color: 'var(--red)' }}>○</span> {tr('ถึงกำหนดแต่ยังไม่บันทึก')} · {tr('ไม่รวมบรรทัด 3-3 ที่คิดอัตโนมัติ')}
        </div>
      </>
    );
  }

  /* ทีม: คณะกรรมการ + ตัวแทนหน่วยงาน */
  const active = data.team.filter(m => m.status === 'Active' && (!needle || `${m.employee_code} ${m.employee_name || ''} ${m.department || ''}`.toLowerCase().includes(needle)));
  const order = { chairman: 0, vice: 1, advisor: 2, admin: 3 };
  const committee = active.filter(m => m.role !== 'member').sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
  const reps = active.filter(m => m.role === 'member').sort((a, b) => (a.department || '').localeCompare(b.department || ''));
  const Row = ({ m, right }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '3px 0' }}>
      <span><span style={{ fontFamily: 'monospace' }}>{m.employee_code}</span> {m.employee_name || ''}</span>
      <span style={{ color: 'var(--muted)', textAlign: 'right' }}>{right}</span>
    </div>
  );
  return (
    <>
      {head()}
      {!data.team.length ? <Note>{tr('ยังไม่มีทีมของปีนี้ — เพิ่มที่ Setting → ทีม')}</Note> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 12, alignContent: 'start' }}>
          <div style={panel}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>{tr('คณะกรรมการ')} · {committee.length} {tr('คน')}</div>
            {committee.length ? committee.map(m => <Row key={m.act_team} m={m} right={tr(labelOf(TEAM_ROLES, m.role))} />) : <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มี')}</div>}
          </div>
          <div style={panel}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>{tr('ตัวแทนหน่วยงาน')} · {reps.length} {tr('หน่วยงาน')}</div>
            {reps.length ? reps.map(m => <Row key={m.act_team} m={m} right={m.department} />) : <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มี')}</div>}
          </div>
        </div>
      )}
    </>
  );
}
