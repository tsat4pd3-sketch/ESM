/* ══ 🌍 CFO → Edit Data → บันทึกรายเดือน (29/11 · loop smf01 · ยกจากเว็บเดิม "transaction" CFO) — คืน { tools, body } ══
   · ตัวกรอง ปี · เดือน · Scope · หน่วยงาน → ตารางกิจกรรม (จัดกลุ่มหมวด + แหล่งปล่อย) แสดงปริมาณ / tCO₂e / สถานะของเดือนนั้น
   · คลิกแถว = เลือก · ดับเบิลคลิก / ปุ่มบันทึก = ฟอร์มกรอกตามสูตรกิจกรรม (`calcQty` · บ่อเกรอะ คน×วัน · ขนส่ง ตัน×กม. · รถ กม.÷กม./ลิตร · อื่นๆ ปริมาณ)
     แสดง tCO₂e ล่วงหน้า (`tco2eOf` = สูตรเดียวกับ view act08_v_entry) · 1 กิจกรรม × 1 เดือน = 1 แถว (unique) ⇒ มีแล้ว = แก้ทับ
   · บันทึกเก็บ EF / GWP / EF 3-3 ณ ตอนนั้น (ผลย้อนหลังไม่เปลี่ยนเมื่อแก้ EF) · ยืนยันเดือน = ทั้งเดือนทุก Scope (บันทึกการปรับปรุงด้วย)
   · เดือนที่ยืนยันแล้ว แก้/ลบไม่ได้จนกว่า "เปิดให้แก้" · เขียน = สิทธิ์ act_cfo:manage (RLS) · Import SAP = รอบถัดไป */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { yearDisplay } from '../../utils/dateFormat';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { actorFields } from '../../utils/actorStamp';
import { getWorkDate } from '../../utils/workDate';
import { stamp } from '../activity5s/sections';
import { SCOPES, SCOPE_COLOR } from './labels.js';
import { groupLabel, tco2eOf } from './dash.js';
import { EntryForm, FillBox } from './editParts';
import { f4, monthKey, monthsLong, num, sel, td, th } from './editUtil.js';
import BusyButton from '../../components/BusyButton';

function useCfoEdit(year, month, tick, active) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${month}|${tick}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [acts, efs, scopes, gwp, st, ent] = await Promise.all([
        supabase.from('act08_activity').select('id, department, name, detail, ef_id, ef3_id, ef3_off, gwp_code, calc, status').eq('status', 'Active').order('department').order('id'),
        supabase.from('act08_ef').select('id, scope_code, name, unit, kind, kgco2e'),
        supabase.from('act08_scope').select('code, scope, name'),
        supabase.from('act08_gwp').select('code, ch4'),
        supabase.from('act08_setting').select('key, value'),
        supabase.from('act08_entry').select('id, activity_id, month, qty, inputs, remark, status, ef_id, ef3_id, updated_at, updated_by_name').eq('month', monthKey(year, month)),
      ]);
      if (!alive) return;
      setGot({
        key, activities: acts.data || [], efs: efs.data || [], scopes: scopes.data || [], gwp: gwp.data || [],
        settings: Object.fromEntries((st.data || []).map(r => [r.key, r.value])), entries: ent.data || [],
        err: acts.error?.message || efs.error?.message || scopes.error?.message || gwp.error?.message || st.error?.message || ent.error?.message || '',
      });
    })();
    return () => { alive = false; };
  }, [key, year, month, active]);
  return got.key === key ? got : null;
}

/** @param {{ sec: string, tab: string, year: number, yearPick: any, canEdit: boolean, tick: number, q: string, reload: () => void, onLoaded?: (err:string)=>void }} p */
export default function useEditCfo({ sec, tab, year, yearPick, canEdit, tick, q, reload, onLoaded }) {
  const active = tab === 'edit' && sec === 'entry';
  const today = getWorkDate();
  const [month, setMonth] = useState(() => (Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : 12));
  const [scopeF, setScopeF] = useState(0);
  const [dept, setDept] = useState('');
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const data = useCfoEdit(year, month, tick, active);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);

  const rows = useMemo(() => {
    if (!data) return [];
    const ef = new Map(data.efs.map(e => [e.id, e]));
    const sc = new Map(data.scopes.map(s => [s.code, s]));
    const ch4 = new Map(data.gwp.map(g => [g.code, Number(g.ch4)]));
    const ent = new Map(data.entries.map(e => [e.activity_id, e]));
    return data.activities.map(a => {
      const e = ef.get(a.ef_id) || {};
      const e3 = a.ef3_off ? null : ef.get(a.ef3_id);
      const entry = ent.get(a.id) || null;
      const r = {
        ...a, entry, kgco2e: Number(e.kgco2e), unit: e.unit || '', source: e.name || '', kind: e.kind || '', scope_code: e.scope_code || '',
        scope: sc.get(e.scope_code)?.scope ?? null, scope_name: sc.get(e.scope_code)?.name || '', gwpCh4: ch4.get(a.gwp_code) ?? 28, kg3: e3 ? Number(e3.kgco2e) : 0,
      };
      return { ...r, t: entry ? tco2eOf({ qty: Number(entry.qty), calc: a.calc, kgco2e: r.kgco2e, gwpCh4: r.gwpCh4, kg3: r.kg3 }) : null };
    });
  }, [data]);
  const depts = useMemo(() => [...new Set(rows.map(r => r.department || ''))].sort((a, b) => a.localeCompare(b)), [rows]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(r => (!scopeF || r.scope === scopeF) && (!dept || r.department === dept)
    && (!needle || `${r.department} ${r.name} ${r.detail || ''} ${r.source}`.toLowerCase().includes(needle)))
    .sort((a, b) => (a.scope ?? 9) - (b.scope ?? 9) || String(a.scope_code ?? '').localeCompare(String(b.scope_code ?? ''), 'en', { numeric: true }) || String(a.kind ?? '').localeCompare(String(b.kind ?? '')) || String(a.department ?? '').localeCompare(String(b.department ?? '')) || a.id - b.id);
  const current = rows.find(r => r.id === pick) || null;
  const done = data ? data.entries.length : 0;
  const confirmed = data ? data.entries.filter(e => e.status === 'CONFIRMED').length : 0;
  const mL = monthsLong();

  const remove = async () => {
    if (!current?.entry) return;
    if (current.entry.status === 'CONFIRMED') { toast.error(tr('เดือนนี้ยืนยันแล้ว — กด "เปิดให้แก้" ก่อน')); return; }
    if (!await askConfirm(`${tr('ลบข้อมูล')} ${current.department} · ${current.name} ${tr('เดือน')} ${mL[month - 1]} ?`)) return;
    const res = await supabase.from('act08_entry').delete().eq('id', current.entry.id).select('id');
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(tr('ลบข้อมูลเดือนนี้แล้ว'));
    reload();
  };
  /* ยืนยัน / เปิดให้แก้ ทั้งเดือน (ทุก Scope) + บันทึกการปรับปรุง (act08_revision) */
  const setMonthStatus = async (status) => {
    const n = status === 'CONFIRMED' ? done - confirmed : confirmed;
    if (!n) { toast.info(tr(status === 'CONFIRMED' ? 'ไม่มีรายการที่ต้องยืนยัน' : 'ไม่มีรายการที่ยืนยันแล้ว')); return; }
    const verb = status === 'CONFIRMED' ? 'ยืนยัน' : 'เปิดให้แก้';
    if (!await askConfirm(`${tr(verb)} ${tr('ข้อมูลเดือน')} ${mL[month - 1]} ${yearDisplay(year)} ${n} ${tr('รายการ (ทุก Scope)')} ?`)) return;
    setBusy(true);
    const res = await supabase.from('act08_entry').update({ status, ...stamp() }).eq('month', monthKey(year, month)).neq('status', status).select('id');
    if (checkWriteRows(res, tr(verb))) {
      const by = actorFields().updated_by_name || '-';
      const log = await supabase.from('act08_revision').insert([{ area: status === 'CONFIRMED' ? 'ยืนยันข้อมูล' : 'เปิดให้แก้', ref: monthKey(year, month).slice(0, 7), detail: `${verb} ${res.data.length} รายการ`, by }]).select('id');
      checkWrite(log, tr('บันทึกการปรับปรุง'));
      toast.success(`${tr(verb)} ${res.data.length} ${tr('รายการแล้ว')}`);
    }
    setBusy(false);
    reload();
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์บันทึก CFO' : 'คลิกเลือกกิจกรรมในตารางก่อน';
  const tools = active ? [
    { key: 'add', label: 'บันทึก', onClick: () => current && setForm(current), disabled: !(canEdit && current), why },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && setForm(current), disabled: !(canEdit && current?.entry), why: current && !current.entry ? 'เดือนนี้ยังไม่มีข้อมูล — กดบันทึก' : why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(canEdit && current?.entry), why: current && !current.entry ? 'เดือนนี้ยังไม่มีข้อมูล' : why },
  ] : [];

  const groups = [];
  for (const r of shown) {
    const g = groupLabel(r);
    if (!groups.length || groups[groups.length - 1].label !== g) groups.push({ label: g, rows: [] });
    groups[groups.length - 1].rows.push(r);
  }
  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <select style={sel} value={month} onChange={e => { setMonth(Number(e.target.value)); setPick(null); }} aria-label={tr('เดือน')}>
          {mL.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
        <select style={sel} value={scopeF} onChange={e => setScopeF(Number(e.target.value))} aria-label="Scope">
          <option value={0}>{tr('ทุก Scope')}</option>
          {SCOPES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select style={sel} value={dept} onChange={e => setDept(e.target.value)} aria-label={tr('หน่วยงาน')}>
          <option value="">{tr('ทุกหน่วยงาน')}</option>
          {depts.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>
          {data ? `${tr('บันทึกแล้ว')} ${done}/${rows.length} · ${tr('ยืนยันแล้ว')} ${confirmed}` : tr('กำลังโหลด…')}
        </span>
        {canEdit && data && <>
          <BusyButton disabled={busy || done === confirmed} onClick={() => setMonthStatus('CONFIRMED')} title={tr('ยืนยันข้อมูลทั้งเดือน (ทุก Scope) — แก้/ลบไม่ได้จนกว่าจะเปิด')}>✔ {tr('ยืนยันเดือนนี้')}</BusyButton>
          <BusyButton disabled={busy || !confirmed} onClick={() => setMonthStatus('DRAFT')}>↺ {tr('เปิดให้แก้')}</BusyButton>
        </>}
      </div>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์บันทึกข้อมูล CFO (สิทธิ์ "act_cfo:manage")')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <FillBox>{(fit) => (
        <table style={{ width: '100%', borderCollapse: 'collapse', height: fit ? '100%' : undefined }}>
          <thead><tr>
            <th style={th}>{tr('หน่วยงาน')}</th><th style={th}>{tr('กิจกรรม')}</th><th style={th}>{tr('รายละเอียด')}</th>
            <th style={{ ...th, ...num }}>EF <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(kgCO₂e/{tr('หน่วย')})</span></th>
            <th style={{ ...th, ...num }}>{tr('ปริมาณ')}</th><th style={th}>{tr('หน่วย')}</th>
            <th style={{ ...th, ...num }}>tCO₂e</th><th style={th}>{tr('สถานะ')}</th>
          </tr></thead>
          <tbody>
            {groups.map(g => (
              <Fragment key={g.label}>
                <tr style={{ height: 1 }}><td colSpan={8} style={{ ...td, fontWeight: 700, background: 'var(--bg3)', color: SCOPE_COLOR[(g.rows[0].scope || 1) - 1] }}>
                  {g.label} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 12 }}>· {g.rows.filter(r => r.entry).length}/{g.rows.length} {tr('บันทึกแล้ว')}</span>
                </td></tr>
                {g.rows.map(r => {
                  const on = pick === r.id;
                  const st = r.entry?.status;
                  return (
                    <tr key={r.id} onClick={() => setPick(on ? null : r.id)} onDoubleClick={() => canEdit && setForm(r)}
                      style={{ height: 1, cursor: 'pointer', background: on ? 'var(--accent-dim)' : undefined, boxShadow: on ? 'inset 3px 0 0 var(--accent)' : undefined }}>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.department}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.name}</td>
                      <td style={{ ...td, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={[r.detail, r.source].filter(Boolean).join(' · ')}>{r.detail || '-'}</td>
                      <td style={{ ...td, ...num, color: 'var(--text2)' }}>{f4(r.kgco2e)}</td>
                      <td style={{ ...td, ...num, fontWeight: 600 }}>{r.entry ? f4(Number(r.entry.qty)) : '-'}</td>
                      <td style={{ ...td, color: 'var(--text2)' }}>{r.unit}</td>
                      <td style={{ ...td, ...num, fontWeight: 700 }}>{r.t ? f4(r.t.total) : '-'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 600, color: st === 'CONFIRMED' ? 'var(--green)' : st ? 'var(--blue)' : 'var(--muted)' }}>
                        {tr(st === 'CONFIRMED' ? 'ยืนยันแล้ว' : st ? 'ร่าง' : 'ยังไม่บันทึก')}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            {!shown.length && <tr style={{ height: 1 }}><td colSpan={8} style={{ ...td, color: 'var(--muted)', padding: 16 }}>{data ? tr('ไม่มีกิจกรรมตามตัวกรอง') : tr('กำลังโหลด…')}</td></tr>}
            {fit && shown.length > 0 && <tr aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <td key={i} />)}</tr>}
          </tbody>
        </table>
      )}</FillBox>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('คลิกแถว = เลือก · ดับเบิลคลิก = บันทึก/แก้ไขเดือนนี้ · tCO₂e รวมบรรทัด 3-3 (การได้มาของเชื้อเพลิง/ไฟฟ้า) แล้ว · Import SAP = รอบถัดไป')}
      </div>
      {form && data && (
        <EntryForm key={`${form.id}|${month}`} row={form} ctx={data} year={year} month={month} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />
      )}
    </>
  );
  return { tools, body };
}
