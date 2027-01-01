/* ══ 👷 TPM — ขั้น AM รายเครื่อง (/tpm?tab=am · 2026-12-09 · คำสั่ง user "ทำที่เก็บข้อมูลเลย") ══
   กรรมการ TPM ตรวจรับรองว่าเครื่องผ่าน AM ขั้นไหน (Jishu Hozen 1–7) · 1 ครั้งตรวจ = 1 แถว `tpm_am_steps` (DR)
   🔴 ขั้นปัจจุบัน = `amStepOf()` · ด่าน "ต้องผ่านขั้นก่อนหน้า" = `amStepGate()` (utils/tpmPillars.js) — ห้ามคิดในหน้า
   🔴 สิทธิ์ 3 ชั้น: page:/tpm · can('tpm','am_audit') · ชั้น ③ lineGate(ไลน์ของเครื่อง)
   🔴 ไม่มีการลบ — บันทึกผิด = ยกเลิกพร้อมเหตุผล (CHECK ฝั่ง DB ≥ 5 ตัวอักษร) · ทุกการเขียนเช็คด้วย checkWriteRows
   🔴 ตารางยังไม่ลงฐาน = บอกบนจอ (ไม่ใช่ "ยังไม่มีเครื่องที่ตรวจ")
   🔴 "ขั้น AM" (ประเมินรับรอง) ≠ "ตรวจ AM รายวัน" (`inspections`) — 10/12 user ทัก "ตรวจทุกวัน ทำไมขึ้นไม่ตรวจ"
      ⇒ โชว์คอลัมน์ AM รายวัน 30 วันคู่กัน + ป้ายใช้คำว่า "ประเมินขั้น" ห้ามใช้ "ตรวจ" ลอยๆ */
import useRowPick from '../../components/RowPick';   // ☑️ เลือกแถวแล้วสั่งจาก Tool Bar (UI §6.74)
import SortTable from '../../components/SortTable';
import { usePageTools } from '../../components/Page';
import { useMemo, useState } from 'react';
import NoticeBar from '../../components/NoticeBar';
import Segmented from '../../components/Segmented';
import { toast } from '../../components/Toast';
import { supabaseDR } from '../../supabaseClient';
import { checkWriteRows } from '../../utils/dbWrite';
import { getWorkDate } from '../../utils/workDate';
import { getActor } from '../../utils/actorStamp';
import { kindOf } from '../../utils/equipmentKinds';
import { fmtDate, fmtDateTime } from '../../utils/dateFormat';
import { AM_STEP_MAX, amStepOf, amStepGate } from '../../utils/tpmPillars';
import { tr } from '../../utils/i18n';
import BusyButton from '../../components/BusyButton';

const NOTE_MIN = 5;
const LIMIT = 300;
/* ชื่อขั้นสั้น (ป้ายในตาราง) — ชื่อเต็มอยู่ใน PILLARS ขั้นของเสา AM */
const AM_STEP_SHORT = ['ยังไม่เริ่ม', 'ทำความสะอาดเบื้องต้น', 'แก้แหล่งสกปรก', 'มาตรฐานชั่วคราว', 'ตรวจทั่วไป', 'ตรวจด้วยตนเอง', 'จัดมาตรฐาน', 'บริหารด้วยตนเอง'];

const panel = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', background: 'var(--card-surf)', padding: 14 };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, whiteSpace: 'nowrap', background: 'var(--bg2)' };
const td = { padding: '7px 10px', fontSize: 13, borderTop: '1px solid var(--border)', verticalAlign: 'middle' };
const inp = { width: '100%', padding: '8px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lbl = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 4 };
const muted = { fontSize: 12, color: 'var(--muted)' };

/** แถบ 7 ช่อง — ผ่านแล้ว = เขียว · ข้ามขั้น (บันทึกผ่านโดยขั้นก่อนหน้ายังไม่ผ่าน) = เหลือง */
function StepBar({ res }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }} aria-label={`${tr('ขั้น AM')} ${res.step}/${AM_STEP_MAX}`}>
      {Array.from({ length: AM_STEP_MAX }, (_, i) => i + 1).map(n => (
        <span key={n} style={{ width: 12, height: 10, borderRadius: 'var(--r-xs)',
          background: n <= res.step ? 'var(--green)' : res.passed.has(n) ? 'var(--amber)' : 'var(--bg3)' }} />
      ))}
    </span>
  );
}

export default function TpmAmSteps({ data: t, machines, machinesFailed, inScope, match, canAudit, lineGate, fullName }) {
  const d = t.data;
  const byMachine = d?.amRowsByMachine || null;
  const daily = d?.dailyAmByMachine || null;
  const [view, setView] = useState('all');
  const [form, setForm] = useState(null);   // { m, rows, step, result, audited_on, note, cancelId, cancelReason }
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => (machines || [])
    .filter(m => m.is_active !== false && kindOf(m.equipment_kind) === 'machine')
    .map(m => {
      const list = byMachine ? (byMachine[m.id] || []) : [];
      return { m, list, res: amStepOf(list), day: daily ? (daily[m.id] || { n: 0, ng: 0, last: null }) : null };
    }), [machines, byMachine, daily]);
  const scoped = rows.filter(r => inScope(r.m.line_name) && match(r.m.machine_no, r.m.machine_name, r.m.line_name));
  const shown = scoped.filter(r => (view === 'done' ? r.list.length > 0 : view === 'none' ? !r.list.length : true))
    .sort((a, b) => b.res.step - a.res.step || String(a.m.machine_no).localeCompare(String(b.m.machine_no), 'th', { numeric: true }));
  const hidden = rows.length - scoped.length;
  const audited = scoped.filter(r => r.list.length).length;

  const canOpen = (r) => canAudit || r.list.length > 0;
  const pick = useRowPick(shown, r => r.m.id);
  usePageTools(byMachine ? [pick.tool('edit', r => openForm(r), { label: canAudit ? tr('ประเมินขั้น') : tr('ดูประวัติ'), disabled: !!pick.picked && !canOpen(pick.picked), why: 'เครื่องนี้ยังไม่มีประวัติ' })].filter(Boolean) : null);

  if (!d) return <div style={muted}>{t.error ? `${tr('โหลดไม่สำเร็จ')}: ${t.error}` : tr('กำลังโหลด…')}</div>;
  if (!byMachine) {
    return (
      <NoticeBar tone={d.amTableMissing ? 'warn' : 'bad'}>
        {d.amTableMissing
          ? <><b>{tr('ยังไม่ได้ลงตาราง tpm_am_steps')}</b> — {tr('ให้ admin รัน migration 20261209_tpm_am_steps_dr บนฐาน DR "Product DB" แล้วรีเฟรช')}</>
          : <>{tr('อ่านผลตรวจขั้น AM ไม่ได้')}: {d.signals?.am_step_machines?.error}</>}
      </NoticeBar>
    );
  }

  function openForm(r) { setForm({ m: r.m, rows: r.list, step: String(Math.min(AM_STEP_MAX, r.res.step + 1)), result: 'pass',
    audited_on: getWorkDate(), note: '', cancelId: null, cancelReason: '' }); }

  const save = async () => {
    const f = form;
    if (!lineGate(f.m.line_name, tr('ผลตรวจขั้น AM ของไลน์นี้'))) return;
    const g = amStepGate(f.rows, f.step, f.result);
    if (!g.ok) return toast.error(tr(g.reason));
    if (f.result === 'fail' && f.note.trim().length < NOTE_MIN) return toast.error(`${tr('ไม่ผ่าน — เขียนว่าขาดอะไร อย่างน้อย')} ${NOTE_MIN} ${tr('ตัวอักษร')}`);
    if (!f.audited_on || f.audited_on > getWorkDate()) return toast.error(tr('วันที่ตรวจต้องไม่เกินวันนี้'));
    const actor = getActor();
    setSaving(true);
    try {
      const res = await supabaseDR.from('tpm_am_steps').insert({
        machine_id: f.m.id, machine_no: f.m.machine_no, line_name: f.m.line_name || null,
        step: Number(f.step), result: f.result, audited_on: f.audited_on, note: f.note.trim() || null,
        auditor_name: fullName || actor.name || null, updated_by_name: fullName || actor.name || null, updated_by_uid: actor.uid || null,
      }).select('id');
      if (!checkWriteRows(res, tr('บันทึกผลตรวจขั้น AM'))) return;
      toast.success(`${f.m.machine_no} · ${tr('ขั้น')} ${f.step} — ${f.result === 'pass' ? tr('ผ่าน') : tr('ไม่ผ่าน')}`);
      setForm(null); t.reload();
    } finally { setSaving(false); }
  };

  const cancelRow = async () => {
    const f = form;
    if (!lineGate(f.m.line_name, tr('ผลตรวจขั้น AM ของไลน์นี้'))) return;
    if (f.cancelReason.trim().length < NOTE_MIN) return toast.error(`${tr('เขียนเหตุผลที่ยกเลิก อย่างน้อย')} ${NOTE_MIN} ${tr('ตัวอักษร')}`);
    const actor = getActor();
    setSaving(true);
    try {
      /* compare-and-swap: ยกเลิกได้เฉพาะแถวที่ยังไม่ถูกยกเลิก */
      const res = await supabaseDR.from('tpm_am_steps').update({
        cancelled_at: new Date().toISOString(), cancel_reason: f.cancelReason.trim(),
        updated_by_name: fullName || actor.name || null, updated_by_uid: actor.uid || null,
      }).eq('id', f.cancelId).is('cancelled_at', null).select('id');
      if (!checkWriteRows(res, tr('ยกเลิกผลตรวจ'), { zeroMsg: tr('ผลตรวจนี้ถูกยกเลิกไปแล้ว — รีเฟรชแล้วดูใหม่') })) return;
      toast.success(tr('ยกเลิกผลตรวจแล้ว'));
      setForm(null); t.reload();
    } finally { setSaving(false); }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {machinesFailed && <NoticeBar tone="bad">{tr('อ่านทะเบียนเครื่องไม่สำเร็จ — ลองรีเฟรช')}</NoticeBar>}
      <NoticeBar tone="info">
        <b>{tr('ขั้น AM')}</b> = {tr('กรรมการ TPM ประเมินรับรองว่าเครื่องผ่าน Jishu Hozen ขั้นไหน (1–7) — ไม่ใช่การตรวจ AM รายวัน')}
        {' · '}{tr('ผลตรวจ AM รายวันดูคอลัมน์')} <b>{tr('AM รายวัน 30 วัน')}</b>{d.dailyAmError ? ` (${tr('อ่านไม่ได้')}: ${d.dailyAmError})` : ''}
      </NoticeBar>
      {!canAudit && <NoticeBar tone="info">{tr('ดูอย่างเดียว — บันทึกผลตรวจต้องมีสิทธิ์ "TPM: บันทึกผลตรวจรับรองขั้น AM"')}</NoticeBar>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Segmented label={tr('แสดง')} size="sm" value={view} onChange={setView} options={[
          { value: 'all', label: `${tr('ทุกเครื่อง')} (${scoped.length})` },
          { value: 'done', label: `${tr('ประเมินขั้นแล้ว')} (${audited})` },
          { value: 'none', label: `${tr('ยังไม่เคยประเมินขั้น')} (${scoped.length - audited})` },
        ]} />
        <span style={muted}>
          {tr('เครื่องจักรในทะเบียน')}{hidden > 0 ? ` · ${tr('ซ่อน')} ${hidden} ${tr('เครื่องที่อยู่นอกไลน์/คำค้นที่เลือก')}` : ''}
          {shown.length > LIMIT ? ` · ${tr('แสดง')} ${LIMIT} ${tr('แรก จาก')} ${shown.length} — ${tr('เลือกไลน์หรือค้นหาเพื่อแคบลง')}` : ''}
        </span>
      </div>
      <div style={{ ...panel, padding: 0, overflowX: 'auto' }}>
        <SortTable className="m-cards tbl-line" limit={LIMIT} style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
          <thead><tr>
            {[tr('เครื่อง'), tr('ไลน์'), tr('AM รายวัน 30 วัน'), tr('ขั้น AM'), '', tr('ประเมินขั้นล่าสุด'), ...(pick.on ? [] : [''])].map((h, i) => <th key={i} style={th}>{h}</th>)}
          </tr></thead>
          <tbody>
            {shown.map(({ m, list, res, day }) => (
              <tr key={m.id} {...pick.row({ m, list, res }, canOpen({ list }) ? openForm : undefined)}>
                <td style={td}><b>{m.machine_no}</b><div style={muted}>{m.machine_name || ''}</div></td>
                <td style={td}>{m.line_name || '—'}</td>
                <td style={{ ...td, whiteSpace: 'nowrap', fontSize: 12.5 }}>
                  {!day ? <span style={muted}>{tr('อ่านไม่ได้')}</span>
                    : day.n ? <><b style={{ fontVariantNumeric: 'tabular-nums' }}>{day.n}</b> {tr('ครั้ง')}{day.ng ? <span style={{ color: 'var(--red)' }}> · NG {day.ng}</span> : ''}<div style={muted}>{tr('ล่าสุด')} {fmtDateTime(day.last)}</div></>
                    : <span style={muted}>{tr('ไม่มีใน 30 วัน')}</span>}
                </td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><b style={{ fontVariantNumeric: 'tabular-nums' }}>{res.step}</b> <span style={muted}>/ {AM_STEP_MAX} · {tr(AM_STEP_SHORT[res.step])}</span>
                  {res.gap && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('มีผลผ่านขั้น')} {res.gap} {tr('แต่ขั้นก่อนหน้ายังไม่ผ่าน — ไม่นับ')}</div>}</td>
                <td style={td}><StepBar res={res} /></td>
                <td style={{ ...td, fontSize: 12, color: 'var(--text2)' }}>
                  {res.last ? <>{tr('ขั้น')} {res.last.step} · {res.last.result === 'pass' ? tr('ผ่าน') : <span style={{ color: 'var(--red)' }}>{tr('ไม่ผ่าน')}</span>} · {fmtDate(res.last.audited_on)}{res.last.auditor_name ? ` · ${res.last.auditor_name}` : ''}</>
                    : <span style={muted}>{list.length ? '—' : tr('ยังไม่เคยประเมินขั้น')}</span>}
                </td>
                {!pick.on && <td style={{ ...td, textAlign: 'right' }}>
                  {(canAudit || list.length > 0) && <button type="button" className="pg-btn sm" onClick={() => openForm({ m, list, res })}>
                    {canAudit ? tr('ประเมินขั้น') : tr('ดูประวัติ')}</button>}
                </td>}
              </tr>
            ))}
          </tbody>
        </SortTable>
        {!shown.length && <div style={{ padding: 14, ...muted }}>{tr('ไม่มีรายการ')}</div>}
      </div>

      {form && (
        <div className="overlay">{/* ฟอร์ม — ไม่ปิดจาก backdrop (UI §5) */}
          <div className="modal" style={{ width: 'min(600px, 96vw)', display: 'grid', gap: 12 }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{tr('ขั้น AM')} — {form.m.machine_no}</h3>
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>{form.m.machine_name || ''} · {form.m.line_name || '—'} · {tr('ตอนนี้อยู่ขั้น')} <b>{amStepOf(form.rows).step}</b> / {AM_STEP_MAX}</div>
            {canAudit && <>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label><span style={lbl}>{tr('ขั้นที่ตรวจ')}</span>
                  <select value={form.step} onChange={e => setForm(f => ({ ...f, step: e.target.value }))} style={inp}>
                    {Array.from({ length: AM_STEP_MAX }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} · {tr(AM_STEP_SHORT[n])}</option>)}
                  </select></label>
                <label><span style={lbl}>{tr('วันที่ตรวจ')}</span>
                  <input type="date" value={form.audited_on} max={getWorkDate()} onChange={e => setForm(f => ({ ...f, audited_on: e.target.value }))} style={inp} /></label>
              </div>
              <div>
                <span style={lbl}>{tr('ผล')}</span>
                <Segmented label={tr('ผล')} value={form.result} onChange={v => setForm(f => ({ ...f, result: v }))}
                  options={[{ value: 'pass', label: tr('ผ่าน') }, { value: 'fail', label: tr('ไม่ผ่าน') }]} />
              </div>
              <label><span style={lbl}>{form.result === 'fail' ? `${tr('ขาดอะไร (ต้องแก้ก่อนตรวจใหม่)')} *` : tr('หมายเหตุ')}</span>
                <textarea value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} style={{ ...inp, minHeight: 64 }} /></label>
              {(() => { const g = amStepGate(form.rows, form.step, form.result); return !g.ok && <NoticeBar tone="warn">{tr(g.reason)}</NoticeBar>; })()}
              <div style={muted}>{tr('ผู้ตรวจ')}: {fullName || '—'} · {tr('บันทึกแล้วแก้ไม่ได้ — ผิดให้ยกเลิกพร้อมเหตุผลด้านล่าง')}</div>
            </>}
            {form.rows.length > 0 && (
              <div style={{ display: 'grid', gap: 6 }}>
                <span style={lbl}>{tr('ประวัติการตรวจ')} ({form.rows.length})</span>
                <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 4 }}>
                  {form.rows.map(r => (
                    <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, opacity: r.cancelled_at ? 0.55 : 1,
                      padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 'var(--r-md)',
                      background: form.cancelId === r.id ? 'var(--amber-dim)' : 'transparent' }}>
                      <span style={{ flex: 1 }}>
                        {fmtDate(r.audited_on)} · {tr('ขั้น')} {r.step} · {r.result === 'pass' ? tr('ผ่าน') : tr('ไม่ผ่าน')}{r.auditor_name ? ` · ${r.auditor_name}` : ''}
                        {r.note ? ` — ${r.note}` : ''}{r.cancelled_at ? ` · ${tr('ยกเลิก')}: ${r.cancel_reason}` : ''}
                      </span>
                      {canAudit && !r.cancelled_at && (
                        <button type="button" className="pg-btn sm" onClick={() => setForm(f => ({ ...f, cancelId: f.cancelId === r.id ? null : r.id, cancelReason: '' }))}>
                          {form.cancelId === r.id ? tr('ไม่ยกเลิก') : tr('ยกเลิกผลนี้')}</button>
                      )}
                    </div>
                  ))}
                </div>
                {form.cancelId && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <label style={{ flex: 1 }}><span style={lbl}>{tr('เหตุผลที่ยกเลิก')} *</span>
                      <input value={form.cancelReason} onChange={e => setForm(f => ({ ...f, cancelReason: e.target.value }))} style={inp} /></label>
                    <button type="button" className="pg-btn" disabled={saving} onClick={cancelRow}>{tr('ยืนยันยกเลิก')}</button>
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="pg-btn" onClick={() => setForm(null)} disabled={saving}>{tr('ปิดหน้าต่าง')}</button>
              {canAudit && <BusyButton variant="primary" onClick={save} busy={saving} busyLabel={tr('กำลังบันทึก…')}>{tr('บันทึกผลตรวจ')}</BusyButton>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
