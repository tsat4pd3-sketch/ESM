/* ══ 🌍 CFO → Dashboard (ยกจากเว็บ TSAT4 Activity "CFO" 29/11 · loop smf01) ══════════════════════════════════════
   ส่วนย่อย: กลยุทธ์ (PDF e-book ของกลาง) · ภาพรวม · ความครบรายกิจกรรม · ทีม — แผนงานวาดที่หน้าแม่ (usePlanSetting · Gantt ดูอย่างเดียว)
   · 29/11 รอบ 2 (user "ปรับให้ดูมืออาชีพ" + ภาพเว็บเดิม): ภาพรวม = ตัวกรอง ปี · หน่วยงาน · Scope → การ์ด KPI (วงสัดส่วน + ▲▼ %)
     → กราฟรายเดือน ปีเทียบคู่ปีนี้ซ้อน Scope + กราฟสะสม ปีนี้/ปีเทียบ/เป้า (2 ใบแกน X เดียวกัน — ห้ามแกน Y 2 ข้าง) → ตารางรายเดือน
     · ความครบ = จัดกลุ่มตามหมวด + แหล่งปล่อย · ช่อง 12 เดือน · แถบ % · ปริมาณ/หน่วย/tCO₂e · บรรทัดสรุปท้าย
   · สูตรอยู่ `dash.js` (เทส) · tCO₂e คิดใน view `act08_v_entry` (สูตรเดียวกับเว็บเดิม)
   · ข้อมูลไม่พอ = เขียนบนจอ ห้ามโชว์ 0 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { dateLocale, tr } from '../../utils/i18n';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { StrategyBook } from '../../components/StrategyBook';
import useFitHeight from '../../utils/useFitHeight';
import { ACT_CODE, SCOPES, SCOPE_COLOR, TEAM_ROLES, labelOf } from './labels.js';
import { changePct, compareYearOf, cumulate, groupLabel, progressOf, summarize } from './dash.js';
import { KpiCard, MonthlyCharts } from './CfoCharts';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16 };
const Note = ({ children }) => <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{children}</div>;
/* 🔢 CFO = ทศนิยม 4 ตำแหน่งคงที่ทุกค่าที่ใช้คำนวณ (29/11 คำสั่ง user) · คั่นหลักพัน */
const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const t3 = (v) => (v == null ? '-' : nf.format(v));
/* หัวตาราง: ปิด text-transform: uppercase ของ th กลาง (index.css) — หน่วย tCO₂e / Scope ต้องเขียนตามจริง */
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border2)', whiteSpace: 'nowrap', zIndex: 1, textTransform: 'none', letterSpacing: 'normal' };
const U = <span style={{ fontWeight: 400, color: 'var(--muted)' }}> (tCO₂e)</span>;
const td = { padding: '6px 10px', fontSize: 13, color: 'var(--text)', borderBottom: '1px solid var(--border)' };
const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const monthsLong = () => Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i, 1)).toLocaleString(dateLocale(), { month: 'long', timeZone: 'UTC' }));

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
      const [cur, base, acts, efs, scopes, team] = await Promise.all([
        rowsOf(year), rowsOf(cmp.year),
        supabase.from('act08_activity').select('id, department, name, detail, ef_id, calc, status').order('department').order('id'),
        supabase.from('act08_ef').select('id, scope_code, name, unit, kind'),
        supabase.from('act08_scope').select('code, scope, name'),
        supabase.from('act08_team').select('act_team, employee_code, employee_name, role, department, status').eq('year', year),
      ]);
      if (!alive) return;
      setGot({
        key, settings, cmp, cur: cur.rows, base: base.rows, activities: acts.data || [], efs: efs.data || [], scopes: scopes.data || [], team: team.data || [],
        err: st.error?.message || cur.error || base.error || acts.error?.message || efs.error?.message || scopes.error?.message || team.error?.message || '',
      });
    })();
    return () => { alive = false; };
  }, [year, key]);
  return got.key === key ? got : null;
}

/* กรอบตารางสูงถึงก้นจอ · children = (fit) => <table> — fit = true ให้ตารางสูง 100% + แถวเติมท้ายลากเส้นคอลัมน์ (29/11 user "พื้นที่ด้านล่างว่าง") */
function FillBox({ children, min = 240 }) {
  const [ref, h] = useFitHeight(0, min);
  return <div ref={ref} style={{ ...panel, padding: 0, overflow: 'auto', ...(h != null ? { height: h } : { maxHeight: '60vh' }) }}>{children(h != null)}</div>;
}

/** ช่องสถานะ 12 เดือน: บันทึกแล้ว = เขียว · ถึงกำหนดแต่ยังไม่บันทึก = แดง · ยังไม่ถึง = กรอบเปล่า */
function MonthStrip({ months, due, labels }) {
  return (
    <div style={{ display: 'flex', gap: 3 }}>
      {labels.map((m, i) => {
        const has = months.includes(i + 1);
        const tone = has ? 'green' : i + 1 <= due ? 'red' : null;
        return (
          <span key={m} title={`${m} · ${tr(has ? 'บันทึกแล้ว' : tone ? 'ยังไม่บันทึก' : 'ยังไม่ถึงกำหนด')}`}
            style={{ width: 13, height: 13, borderRadius: 3, flexShrink: 0, border: `1.5px solid ${tone ? `var(--${tone})` : 'var(--border2)'}`, background: tone ? `var(--${tone}-dim)` : 'transparent' }} />
        );
      })}
    </div>
  );
}

function PctBar({ pct }) {
  const tone = pct == null ? 'muted' : pct >= 100 ? 'green' : pct >= 50 ? 'amber' : 'red';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ width: 80, height: 10, borderRadius: 999, background: 'var(--bg3)', border: '1px solid var(--border)', overflow: 'hidden', flexShrink: 0 }}>
        {pct ? <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: `var(--${tone === 'muted' ? 'border2' : tone})` }} /> : null}
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, color: `var(--${tone})`, minWidth: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct == null ? '-' : `${pct}%`}</span>
    </div>
  );
}

export default function DashboardCfo({ sec, year, yearPick, tick, q, onLoaded }) {
  const data = useCfoData(year, tick);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);
  const today = getWorkDate();
  const [dept, setDept] = useState('');
  const [scopeF, setScopeF] = useState(0);        // ภาพรวม: 0 = ทุก Scope
  const [scopeS, setScopeS] = useState(1);        // ความครบ: เปิดที่ Scope 1 (แบบเว็บเดิม) · 0 = ทุก Scope
  const target = Number(data?.settings?.target_percent ?? 5) || 0;
  const depts = useMemo(() => (data ? [...new Set(data.activities.map(a => a.department).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : []), [data]);
  const byDept = (list) => (dept ? list.filter(r => r.department === dept) : list);
  const sum = useMemo(() => {
    if (!data) return null;
    const f = (list) => (dept ? list.filter(r => r.department === dept) : list);
    return summarize({ cur: f(data.cur), base: f(data.base), target });
  }, [data, dept, target]);
  const prog = useMemo(() => {
    if (!data) return [];
    const scopeName = new Map(data.scopes.map(s => [s.code, s.name]));
    const efScope = new Map(data.efs.map(e => [e.id, { ...e, scope: Number(String(e.scope_code).split('-')[0]), scope_name: scopeName.get(e.scope_code) || '' }]));
    return progressOf({ activities: data.activities.filter(a => a.status === 'Active'), efScope, rows: data.cur, year, today });
  }, [data, year, today]);
  const needle = q.trim().toLowerCase();

  if (sec === 'strategy') return <StrategyBook key={tick} code={ACT_CODE} title="CFO" />;
  const deptPick = (
    <select style={sel} value={dept} onChange={e => setDept(e.target.value)} aria-label={tr('หน่วยงาน')}>
      <option value="">{tr('ทุกหน่วยงาน')}</option>
      {depts.map(d => <option key={d} value={d}>{d}</option>)}
    </select>
  );
  const scopePick = (value, set, allLabel) => (
    <select style={sel} value={value} onChange={e => set(Number(e.target.value))} aria-label="Scope">
      {allLabel && <option value={0}>{tr(allLabel)}</option>}
      {SCOPES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
    </select>
  );
  const head = (extra) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {yearPick}
      {extra}
      {!data && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>}
      {data?.err && <span style={{ fontSize: 13, color: 'var(--red)' }}>{data.err}</span>}
    </div>
  );
  if (!data) return head();
  const cmpLabel = `${data.cmp.isBase ? tr('ปีฐาน') : tr('ปี')} ${yearDisplay(data.cmp.year)}`;
  const curLabel = `${tr('ปี')} ${yearDisplay(year)}`;

  if (sec === 'summary') {
    const filters = <>{deptPick}{scopePick(scopeF, setScopeF, 'ทุก Scope')}</>;
    if (!byDept(data.cur).length) return <>{head(filters)}<Note>{tr('ยังไม่มีข้อมูลรายเดือนของปีนี้')}{dept ? ` (${dept})` : ''}</Note></>;
    const mS = monthsShort();
    const mL = monthsLong();
    const scopes = scopeF ? [scopeF] : [1, 2, 3];
    const pick = (arr) => scopes.reduce((s, n) => s + arr[n - 1], 0);
    const months = sum.months.map(m => ({
      ...m,
      total: m.total == null ? null : Math.round(pick(m.scopes) * 10000) / 10000,
      base: m.base == null ? null : Math.round(pick(m.baseScopes) * 10000) / 10000,
      target: m.base == null ? null : Math.round(pick(m.baseScopes) * (1 - target / 100) * 10000) / 10000,
    }));
    const cum = cumulate(months);
    const shareOf = (v) => (sum.total ? v / sum.total : 0);
    const totRow = (k) => months.reduce((s, m) => s + (m[k] || 0), 0);
    return (
      <>
        {head(<>{filters}<span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เทียบกับ')} {cmpLabel} · {tr('เป้าลด')} {target}% · {tr('รายงานแยก (ไม่รวมยอด)')} {t3(sum.separate)} tCO₂e</span></>)}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12, alignContent: 'start' }}>
          <KpiCard title="Total Emission" value={t3(sum.total)} color="var(--text2)" share={1} ring="CO₂"
            change={sum.hasBase ? changePct(sum.total, sum.compareTotal) : null}
            note={sum.hasBase ? `${tr('เทียบ')} ${cmpLabel} (${t3(sum.compareTotal)})` : `${tr('ยังไม่มีข้อมูล')} ${cmpLabel}`} />
          {SCOPES.map((s, i) => (
            <KpiCard key={s.value} title={s.label} value={t3(sum.scopes[i])} color={SCOPE_COLOR[i]} share={shareOf(sum.scopes[i])}
              change={sum.hasBase ? changePct(sum.scopes[i], sum.compareScopes[i]) : null}
              note={`${(sum.total ? shareOf(sum.scopes[i]) * 100 : 0).toFixed(2)}% ${tr('ของทั้งหมด')}`} />
          ))}
        </div>
        <MonthlyCharts months={sum.months} cum={cum} scopes={scopes} mLabels={mS} curLabel={curLabel} cmpLabel={cmpLabel} target={target} hasBase={sum.hasBase} />
        <div style={{ ...panel, padding: 0, overflow: 'auto', flexShrink: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('เดือน')}</th>
              <th style={{ ...th, ...num }}>{cmpLabel}{U}</th><th style={{ ...th, ...num }}>{curLabel}{U}</th><th style={{ ...th, ...num }}>{tr('เป้า')}{U}</th>
              <th style={{ ...th, ...num }}>{tr('ผลต่างจากเป้า')}{U}</th>
              {scopes.map(n => <th key={n} style={{ ...th, ...num, color: SCOPE_COLOR[n - 1] }}>Scope {n}{U}</th>)}
            </tr></thead>
            <tbody>
              {months.map((m, i) => {
                const diff = m.total != null && m.target != null ? Math.round((m.total - m.target) * 10000) / 10000 : null;
                return (
                  <tr key={m.month}>
                    <td style={td}>{mL[i]}</td>
                    <td style={{ ...td, ...num, color: 'var(--text2)' }}>{t3(m.base)}</td>
                    <td style={{ ...td, ...num, fontWeight: 700 }}>{t3(m.total)}</td>
                    <td style={{ ...td, ...num, color: 'var(--text2)' }}>{t3(m.target)}</td>
                    <td style={{ ...td, ...num, fontWeight: 600, color: diff == null ? 'var(--muted)' : diff > 0 ? 'var(--red)' : 'var(--green)' }}>{diff == null ? '-' : `${diff > 0 ? '+' : ''}${nf.format(diff)}`}</td>
                    {scopes.map(n => <td key={n} style={{ ...td, ...num }}>{m.total == null ? '-' : t3(m.scopes[n - 1])}</td>)}
                  </tr>
                );
              })}
              <tr data-total="1">
                <td style={{ ...td, fontWeight: 800, background: 'var(--bg3)' }}>{tr('รวม')}</td>
                <td style={{ ...td, ...num, fontWeight: 800, background: 'var(--bg3)' }}>{sum.hasBase ? t3(Math.round(totRow('base') * 10000) / 10000) : '-'}</td>
                <td style={{ ...td, ...num, fontWeight: 800, background: 'var(--bg3)' }}>{t3(Math.round(totRow('total') * 10000) / 10000)}</td>
                <td style={{ ...td, ...num, fontWeight: 800, background: 'var(--bg3)' }}>{sum.hasBase ? t3(Math.round(totRow('target') * 10000) / 10000) : '-'}</td>
                <td style={{ ...td, background: 'var(--bg3)' }} />
                {scopes.map(n => <td key={n} style={{ ...td, ...num, fontWeight: 800, background: 'var(--bg3)' }}>{t3(sum.scopes[n - 1])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (sec === 'scope') {
    const filters = <>{scopePick(scopeS, setScopeS, 'ทุก Scope')}{deptPick}</>;
    const list = prog.filter(p => (!scopeS || p.scope === scopeS) && (!dept || p.department === dept)
      && (!needle || `${p.department} ${p.name} ${p.detail || ''} ${p.source}`.toLowerCase().includes(needle)))
      .sort((a, b) => (a.scope ?? 9) - (b.scope ?? 9) || a.scope_code.localeCompare(b.scope_code, 'en', { numeric: true })
        || (a.kind || '').localeCompare(b.kind || '') || a.department.localeCompare(b.department) || a.id - b.id);
    const groups = [];
    for (const p of list) {
      const g = groupLabel(p);
      if (!groups.length || groups[groups.length - 1].label !== g) groups.push({ label: g, rows: [] });
      groups[groups.length - 1].rows.push(p);
    }
    const mS = monthsShort();
    const due = list[0]?.due ?? 0;
    const full = list.filter(p => p.pct != null && p.pct >= 100).length;
    const total = list.reduce((s, p) => s + p.tco2e, 0);
    return (
      <>
        {head(filters)}
        {!list.length ? <Note>{data.activities.length ? tr('ไม่มีกิจกรรมตามตัวกรอง') : tr('ยังไม่มีกิจกรรม — เพิ่มที่ Setting → กิจกรรม')}</Note> : (
          <FillBox>{(fit) => (
            <table style={{ width: '100%', borderCollapse: 'collapse', height: fit ? '100%' : undefined }}>
              <thead><tr>
                <th style={th}>{tr('หน่วยงาน')}</th><th style={th}>{tr('กิจกรรม')}</th><th style={th}>{tr('รายละเอียด')}</th>
                <th style={th}>{tr('รายเดือน')} <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({mS[0]}–{mS[11]})</span></th>
                <th style={th}>{tr('ครบ')}</th>
                <th style={{ ...th, ...num }}>{tr('ปริมาณรวม')}</th><th style={th}>{tr('หน่วย')}</th><th style={{ ...th, ...num }}>tCO₂e</th>
              </tr></thead>
              <tbody>
                {groups.map(g => (
                  <Fragment key={g.label}>
                    <tr style={{ height: 1 }}><td colSpan={8} style={{ ...td, fontWeight: 700, background: 'var(--bg3)', color: SCOPE_COLOR[(g.rows[0].scope || 1) - 1] }}>
                      {g.label} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 12 }}>· {g.rows.length} {tr('กิจกรรม')} · {t3(Math.round(g.rows.reduce((s, p) => s + p.tco2e, 0) * 10000) / 10000)} tCO₂e</span>
                    </td></tr>
                    {g.rows.map(p => (
                      <tr key={p.id} style={{ height: 1 }}>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>{p.department}</td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>{p.name}</td>
                        <td style={{ ...td, maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={[p.detail, p.source].filter(Boolean).join(' · ')}>{p.detail || '-'}</td>
                        <td style={td}><MonthStrip months={p.months} due={p.due} labels={mS} /></td>
                        <td style={td}><PctBar pct={p.pct} /></td>
                        <td style={{ ...td, ...num }}>{nf.format(p.qty || 0)}</td>
                        <td style={{ ...td, color: 'var(--text2)' }}>{p.unit}</td>
                        <td style={{ ...td, ...num, fontWeight: 700 }}>{t3(p.tco2e)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                {fit && <tr aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <td key={i} />)}</tr>}
              </tbody>
            </table>
          )}</FillBox>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--text2)' }}>
          <span>
            {scopeS ? `Scope ${scopeS}` : tr('ทุก Scope')} · {list.length} {tr('กิจกรรม')} · {tr('ครบถึงเดือนปัจจุบัน')} <b style={{ color: 'var(--green)' }}>{full}</b>
            {' · '}{tr('ขาด')} <b style={{ color: list.length - full ? 'var(--red)' : 'var(--text2)' }}>{list.length - full}</b> · {tr('รวม')} <b style={{ color: 'var(--text)' }}>{t3(Math.round(total * 10000) / 10000)}</b> tCO₂e
          </span>
          <span style={{ display: 'inline-flex', gap: 12, alignItems: 'center' }}>
            {[['green', 'บันทึกแล้ว'], ['red', 'ถึงกำหนดแต่ยังไม่บันทึก'], [null, 'ยังไม่ถึงกำหนด']].map(([t, l]) => (
              <span key={l} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                <span style={{ width: 11, height: 11, borderRadius: 3, border: `1.5px solid ${t ? `var(--${t})` : 'var(--border2)'}`, background: t ? `var(--${t}-dim)` : 'transparent' }} />{tr(l)}
              </span>
            ))}
            <span>· {tr('ถึงกำหนด')} {due} {tr('เดือน')} · {tr('ไม่รวมบรรทัด 3-3 ที่คิดอัตโนมัติ')}</span>
          </span>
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
