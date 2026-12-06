/* 📋 แท็บ `SetupTab` ของหน้า /daily-report (แยกจาก `src/pages/DailyReport.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บ Live + สลับแท็บอยู่ที่ DailyReport.jsx */
import { useState, useCallback, useEffect, useMemo, useContext } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { UserContext } from '../../App';
import { canWriteLine, writeBlockText } from '../../utils/writeScope';   // 🔐 ชั้นที่ 3 — ทะเบียนสินค้าของไลน์ส่วนงานอื่น (20/10)
import { toast } from '../../components/Toast';
import { activeProcessTypes, procDisplay, procColor } from '../../utils/processTypes';
import { can } from '../../utils/permissions';
import ProcessTypeSetup from '../../components/ProcessTypeSetup';
import { SIX_BIG_LOSSES, EIGHT_WASTES } from '../../utils/oee';
import { idsForDb } from '../../utils/dtMachineFilter';
import { mbFlagOf, mbValueForDb, mbFlagMeta, MB_FLAGS } from '../../utils/dtBreakdownOwner';   // 🔧 ธง "เครื่องเสียของช่างไหม" (13/11)
import { QA_POLICIES, qaPolicyOf, qaPolicyValueForDb, qaPolicyMeta, countQaPolicyUnset } from '../../utils/dtQaPolicy';   // 🔔 นโยบาย QA ของประเภท downtime (04/12)
import { EQUIPMENT_KINDS } from '../../utils/equipmentKinds';
import { pickUnusedColor } from '../../utils/colorPick';
import CollapseCard from '../../components/CollapseCard';
import NoticeBar from '../../components/NoticeBar';         // แถบแจ้งบรรทัดเดียว (UI §6.35)
import LineSelect from '../../components/LineSelect';
import useProductionLines, { loadLinesRes } from '../../utils/useProductionLines';
import ProductSelect from '../../components/ProductSelect';
import useColumnHistory from '../../utils/useColumnHistory'; // 📜 MAT ที่เคยบันทึกใน kanban_standards — Product Master ไม่มีก็ยังเลือกซ้ำได้ (2026-09-07)
import CustomerSelect from '../../components/CustomerSelect';
import { primeBreakRuleIndex } from '../../utils/oeeMasters';
import { breakRuleFollowers, ruleDurationOf, BREAK_RULE_MAX } from '../../utils/breakLineRules';   // 🏭 ข้อยกเว้นเวลาพักรายไลน์ — กฎอยู่ที่นั่น ห้ามคิดเองในหน้า
import { invalidateTable } from '../../utils/masterInvalidate';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { loadFamilyQtyTotals, familyQtyChip } from '../../utils/familyTotals';
import { tr } from '../../utils/i18n';
import { tint, statusColor as toneColor } from '../../utils/statusTone';
import { askConfirm } from '../../utils/askConfirm';
import { Field, TimeInput24, cancelBtnStyle, inputStyle, saveBtnStyle, today } from './shared';

/* ═══════════════════════════════════════════════════════════════
   SETUP TAB
═══════════════════════════════════════════════════════════════ */
export function SetupTab({ role }) {
  const [subTab, setSubTab] = useState('downtime');
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, background: 'var(--bg2)', borderRadius: 'var(--r-md)', padding: 4, marginBottom: 20, width: 'fit-content', flexWrap: 'wrap' }}>
        {[
          { key: 'downtime',  label: tr("ประเภท Downtime") },
          { key: 'defects',   label: tr("ประเภทงานเสีย") },
          { key: 'breaks',    label: tr("นโยบายหยุดพัก") },
          { key: 'process',   label: tr("กระบวนการ") },
        ].map(t => (
          <button key={t.key} onClick={() => setSubTab(t.key)}
            style={{ padding: '6px 14px', borderRadius: 'var(--r-md)', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              background: subTab === t.key ? 'var(--accent)' : 'transparent',
              color: subTab === t.key ? '#fff' : 'var(--muted)' }}>{tr(t.label)}</button>
        ))}
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>
        {tr("การเพิ่ม/แก้ไขเครื่องจักรของไลน์ ย้ายไปอยู่ที่หน้า")} <b>{tr('ตั้งค่าผังไลน์ → เครื่องจักร')}</b> {tr("แล้ว")}
      </div>
      {subTab === 'downtime' && <DowntimeTypeSetup role={role} />}
      {subTab === 'defects'  && <DefectTypeSetup role={role} />}
      {subTab === 'breaks'   && <BreakPolicySetup role={role} />}
      {subTab === 'process'  && <ProcessTypeSetup role={role} />}
    </div>
  );
}

/* ── Defect Type Setup ── */
/* ── จัดการ master กระบวนการ (process types — data-driven, คำสั่ง user 2026-07-23) ──
   key ผูกกับค่าที่ tag ไว้ใน machines/dr_products/ประเภท DT-งานเสีย/นโยบายพัก — สร้างแล้วห้ามแก้ key
   เพิ่มกระบวนการใหม่ (เช่น Laser, Bending) → ไป tag เครื่อง/สินค้า → dropdown ทุกจุดเห็นเอง */
// ProcessTypeSetup ย้ายไป src/components/ProcessTypeSetup.jsx (ใช้ร่วม Daily Report ⚙️ + /process-setup)

function DefectTypeSetup({ role }) {
  const canEdit = can('daily_report', 'setup', role);
  const [items, setItems]     = useState([]);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving]   = useState(false);
  const emptyForm = { name_th: '', color: 'var(--red)', process_type: '', sort_order: 0, is_active: true, excl_from_q: false };
  const [form, setForm]       = useState(emptyForm);

  const load = useCallback(async () => {
    const { data } = await supabaseDR.from('dr_defect_types').select('*').order('sort_order');
    setItems(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openEdit = (item = null) => {
    setEditing(item?.id || 'new');
    setForm(item
      ? { name_th: item.name_th, color: item.color, process_type: item.process_type || '', sort_order: item.sort_order, is_active: item.is_active, excl_from_q: item.excl_from_q === true }
      // สร้างใหม่ default สีที่ยังไม่ซ้ำกับประเภทที่มี (ผู้ใช้เปลี่ยนทับได้)
      : { ...emptyForm, color: pickUnusedColor(items.map(i => i.color)), sort_order: items.length + 1 });
  };

  const handleSave = async () => {
    if (!form.name_th) { toast.error(tr("กรอกชื่อประเภท")); return; }
    setSaving(true);
    const payload = { ...form, process_type: form.process_type || null, sort_order: parseInt(form.sort_order) || 0 };
    const { error } = editing === 'new'
      ? await supabaseDR.from('dr_defect_types').insert(payload)
      : await supabaseDR.from('dr_defect_types').update(payload).eq('id', editing);
    if (!error) invalidateTable('dr_defect_types');   // ล้าง cache master ทุกคีย์ของตารางนี้ (2026-09-15)
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("บันทึกสำเร็จ"));
    setEditing(null);
    load();
  };

  const handleDelete = async (id) => {
    if (!await askConfirm(tr("ลบประเภทนี้?"))) return;
    const { error } = await supabaseDR.from('dr_defect_types').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    invalidateTable('dr_defect_types');
    load();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{items.length} {tr('ประเภท')}</div>
        {canEdit && <button onClick={() => openEdit()} style={saveBtnStyle}>{tr('+ เพิ่มประเภทงานเสีย')}</button>}
      </div>

      <NoticeBar tone="bad" style={{ marginBottom: 16 }}>
        {tr("ประเภทงานเสียนี้จะใช้เมื่อกด")} <strong>{tr('บันทึกงานเสีย')}</strong> {tr("ในหน้า Live — แยกจาก Downtime เพื่อให้ติดตามคุณภาพได้ละเอียด")}
      </NoticeBar>

      {items.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีประเภทงานเสีย')}</div>}

      {[
        ...activeProcessTypes().map(pt => ({ key: pt.key, label: `${pt.icon || ''} ${pt.label}`.trim(), color: pt.color || 'var(--muted)' })),
        { key: 'common',          label: tr("Common (ทุกกระบวนการ)"), color: 'var(--muted)' },
        { key: null,              label: tr("ยังไม่กำหนดกระบวนการ"),   color: 'var(--muted)' },
      ].map(pg => {
        const pgItems = items.filter(i => (i.process_type || null) === pg.key);
        if (pgItems.length === 0) return null;
        return (
          <div key={pg.key || 'none'} style={{ marginBottom: 16, border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
            <div style={{ padding: '8px 14px', background: 'var(--bg2)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: pg.color }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{tr(pg.label)}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>{pgItems.length} {tr('รายการ')}</span>
            </div>
            <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {pgItems.map(item => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', borderLeft: `4px solid ${item.color}`, opacity: item.is_active ? 1 : 0.45 }}>
                  <div style={{ width: 12, height: 12, borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{item.name_th}</div>
                    {!item.is_active && <div style={{ fontSize: 11, color: 'var(--red)' }}>{tr('(ปิดใช้)')}</div>}
                    {item.excl_from_q && <div style={{ fontSize: 11, color: 'var(--blue)', fontWeight: 700 }}>{tr('งานทดลอง — ไม่นับเข้า %Q')}</div>}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>#{item.sort_order}</div>
                  {canEdit && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => openEdit(item)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '4px 12px', fontSize: 12, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>
                      <button className="tbtn" onClick={() => handleDelete(item.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 15 }}>✕</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {editing && (
        <div className="overlay" style={{ zIndex: 2000 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,380px)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20, color: 'var(--text)' }}>
              {editing === 'new' ? tr("+ เพิ่มประเภทงานเสีย") : tr("แก้ไขประเภทงานเสีย")}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={tr('ชื่อประเภท *')}>
                <input autoFocus value={form.name_th} onChange={e => setForm(f => ({ ...f, name_th: e.target.value }))} placeholder={tr('เช่น มิติไม่ได้')} style={inputStyle} />
              </Field>
              <Field label={tr('กระบวนการ')}>
                <select value={form.process_type} onChange={e => setForm(f => ({ ...f, process_type: e.target.value }))} style={inputStyle}>
                  <option value="">{tr('ยังไม่กำหนด (แสดงทุกไลน์)')}</option>
                  {activeProcessTypes().map(pt => <option key={pt.key} value={pt.key}>{`${pt.icon || ''} ${pt.label}`.trim()}</option>)}
                  <option value="common">{tr('Common (ทุกกระบวนการ)')}</option>
                </select>
              </Field>
              <Field label={tr('สี')}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))}
                    style={{ width: 44, height: 36, borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', cursor: 'pointer', background: 'none' }} />
                  <input value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} placeholder="var(--red)" style={{ ...inputStyle, flex: 1 }} />
                </div>
              </Field>
              <Field label={tr('ลำดับ')}>
                <input type="number" min="0" value={form.sort_order} onChange={e => setForm(f => ({ ...f, sort_order: e.target.value }))} style={inputStyle} />
              </Field>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
              </label>
              {/* งานทดลอง — ของเสียจากลองแม่พิมพ์/ลองงานใหม่ ไม่ควรฉุด OEE ของไลน์ (2026-08-17) */}
              <div style={{ padding: '9px 11px', borderRadius: 'var(--r-md)', border: `1px solid ${form.excl_from_q ? 'var(--blue)' : 'var(--border)'}`,
                background: form.excl_from_q ? 'var(--blue-dim)' : 'var(--bg2)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.excl_from_q} onChange={e => setForm(f => ({ ...f, excl_from_q: e.target.checked }))} style={{ width: 'auto', margin: 0 }} />
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: form.excl_from_q ? 'var(--blue)' : 'var(--text)' }}>{tr('งานทดลอง — ไม่นับเข้า %Q')}</span>
                </label>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.6 }}>
                  {tr("ติ๊กแล้ว ของเสียประเภทนี้จะไม่ถูกนับใน %Q ของ OEE ทุกจอ แต่ยังนับใน \"มูลค่าของเสียทั้งหมด")}"
                  <br />{tr("ประเภททั่วไปไม่ต้องติ๊ก — พนักงานติ๊ก 🧪 รายครั้งในฟอร์มบันทึกงานเสียได้อยู่แล้ว")}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
              <button onClick={handleSave} disabled={saving} style={{ ...saveBtnStyle, opacity: saving ? 0.6 : 1 }}>{saving ? '...' : tr('บันทึก')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── 🏭 ข้อยกเว้นเวลาพัก "รายไลน์" (`break_line_rules` · 20/10) ───────────────────────
   feedback หน้างาน: *"บางไลน์เค้าทำ5สก่อนเลิกงานแค่ 10นาที หรือ5นาทีก็มี"*
   · ค่ากลางของนโยบายยังเป็นตัวตั้ง — ที่นี่ตั้ง **เฉพาะไลน์ที่ต่าง**
   · ตั้งที่ไลน์แม่ = ไลน์ลูกได้ตามกันหมด (กฎไล่สายอยู่ `utils/breakLineRules.js` ที่เดียว)
   · 0 นาที = ไลน์นี้ไม่มีพักรายการนี้ — ต้องเขียนบนจอให้ชัด ไม่ใช่ปล่อยให้ดูเหมือนค่าว่าง */
function BreakLineRules({ policy, lines, canEdit, onClose }) {
  const [rows, setRows] = useState(null);      // null = ยังโหลด · [] = ไม่มีข้อยกเว้นจริงๆ
  const [err, setErr] = useState(null);        // 🔴 โหลดไม่ได้ ≠ "ไม่มีข้อยกเว้น" — ต้องเขียนบนจอ
  const [addLine, setAddLine] = useState('');
  const [addMin, setAddMin] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabaseDR.from('break_line_rules')
      .select('id, line_name, duration_min').eq('policy_id', policy.id).order('line_name');
    if (error) { setErr(error.message); setRows([]); return; }
    setErr(null); setRows(data || []);
  }, [policy.id]);
  useEffect(() => { load(); }, [load]);

  /* ใครได้ตามใคร — ใช้ตัวกลางตัวเดียวกับที่สูตร OEE ใช้ (ห้ามไล่สายเองในหน้า) */
  const followers = useMemo(
    () => breakRuleFollowers((rows || []).map(r => ({ ...r, policy_id: policy.id })), lines, policy.id),
    [rows, lines, policy.id]);

  const centralMin = Number(policy.duration_min) || 0;
  const afterSave = () => { invalidateTable('break_line_rules'); primeBreakRuleIndex(); load(); };

  const handleAdd = async () => {
    const ln = String(addLine || '').trim();
    if (!ln) { toast.error(tr("เลือกไลน์ก่อน")); return; }
    const d = ruleDurationOf({ duration_min: addMin });
    if (d === null) { toast.error(`${tr("กรอกนาที")} 0–${BREAK_RULE_MAX} (0 = ${tr("ไลน์นี้ไม่มีพักรายการนี้")})`); return; }
    setBusy(true);
    /* upsert บนคีย์ (policy_id, line_name) = unique index คอลัมน์ล้วน (ไม่ใช่ expression/partial) */
    const ok = checkWrite(await supabaseDR.from('break_line_rules')
      .upsert({ policy_id: policy.id, line_name: ln, duration_min: d, updated_at: new Date().toISOString() },
              { onConflict: 'policy_id,line_name' }), tr("บันทึกข้อยกเว้นเวลาพักรายไลน์"));
    setBusy(false);
    if (!ok) return;
    toast.success(`${ln} → ${d} ${tr("นาที")}`);
    setAddLine(''); setAddMin('');
    afterSave();
  };

  const handleRemove = async (r) => {
    if (!await askConfirm(`${tr("เอาข้อยกเว้นของ")} ${r.line_name} ${tr("ออก?\\nไลน์นี้ (และไลน์ลูกที่ได้ตามมัน) จะกลับไปใช้ค่ากลาง")} ${centralMin} ${tr("นาที")}`)) return;
    const ok = checkWriteRows(await supabaseDR.from('break_line_rules').delete().eq('id', r.id).select('id'),
      tr("ลบข้อยกเว้นเวลาพักรายไลน์"));
    if (!ok) return;
    afterSave();
  };

  const chip = { fontSize: 11, padding: '2px 7px', borderRadius: 20, fontWeight: 700 };
  return (
    <div className="overlay" style={{ zIndex: 2100 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 22, width: 'min(96vw,560px)', maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>{tr('ไลน์ไหนพักไม่เท่าค่ากลาง')}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--text2)' }}>{policy.name_th}</strong> {tr('· ค่ากลาง')}{' '}
          <strong style={{ color: 'var(--green)' }}>{centralMin} {tr('นาที')}</strong> {tr("ใช้กับทุกไลน์ที่ไม่ได้ตั้งไว้ที่นี่")}
          <br />{tr('💡 ตั้งที่')} <strong style={{ color: 'var(--text2)' }}>{tr('ไลน์แม่')}</strong> {tr("ครั้งเดียว ไลน์ลูกใต้มันได้ตามกันหมด — ถ้าไลน์ลูกตั้งเองไว้ ตัวเองชนะแม่")}
        </div>

        {err && (
          <NoticeBar tone="bad" style={{ marginTop: 12, marginBottom: 0 }}>
            {tr("อ่านข้อยกเว้นรายไลน์ไม่สำเร็จ")} — <strong>{tr('ยังบอกไม่ได้ว่ามีไลน์ไหนตั้งไว้บ้าง')}</strong> ({err})
          </NoticeBar>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14 }}>
          {rows === null && <div style={{ textAlign: 'center', padding: 20, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>}
          {rows !== null && rows.length === 0 && !err && (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--muted)', fontSize: 13 }}>
              {tr("ยังไม่มีไลน์ไหนตั้งต่างจากค่ากลาง — ทุกไลน์พัก")} {centralMin} {tr("นาที")}
            </div>
          )}
          {(rows || []).map(r => {
            const kids = followers.get(String(r.line_name).trim()) || [];
            const known = lines.some(l => l.name === r.line_name);
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 13px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{r.line_name}</span>
                    <span style={{ ...chip, background: 'var(--green-dim)', color: 'var(--green)' }}>
                      {r.duration_min === 0 ? tr("ไม่มีพักรายการนี้") : `${r.duration_min} ${tr("นาที")}`}
                    </span>
                    {!known && (
                      <span style={{ ...chip, background: 'var(--red-dim)', color: 'var(--red)' }}>
                        ⚠ {tr("ไม่มีไลน์นี้ในทะเบียน")}
                      </span>
                    )}
                  </div>
                  {kids.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
                      ↳ {tr("ไลน์ลูกที่ได้ตามด้วย")} ({kids.length}): {kids.join(' · ')}
                    </div>
                  )}
                  {!known && (
                    <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4, lineHeight: 1.5 }}>
                      {tr("ชื่อนี้ไม่ตรงทะเบียนไลน์")} — <strong>{tr('ใช้ได้เฉพาะชื่อตรงตัว ไลน์ลูกไม่ได้ตามมัน')}</strong> ({tr("ไลน์ถูกเปลี่ยนชื่อ/ลบ")}?)
                    </div>
                  )}
                </div>
                {canEdit && (
                  <button className="tbtn" onClick={() => handleRemove(r)}
                    style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>✕</button>
                )}
              </div>
            );
          })}
        </div>

        {canEdit && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 8 }}>{tr('+ เพิ่มไลน์ที่พักไม่เท่าค่ากลาง')}</div>
            <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 110px auto', gap: 8, alignItems: 'center' }}>
              <LineSelect lines={lines} value={addLine} onChange={setAddLine} placeholder={tr('— เลือกไลน์ —')} style={inputStyle} />
              <input type="number" min="0" max={BREAK_RULE_MAX} value={addMin} placeholder={tr('นาที')}
                onChange={e => setAddMin(e.target.value)}
                style={{ ...inputStyle, fontWeight: 800, fontSize: 16, textAlign: 'center' }} />
              <button onClick={handleAdd} disabled={busy} style={{ ...saveBtnStyle, opacity: busy ? 0.6 : 1 }}>{busy ? '...' : tr('เพิ่ม')}</button>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6, lineHeight: 1.5 }}>
              {tr("ใส่")} <strong style={{ color: 'var(--text2)' }}>0</strong> = {tr("ไลน์นี้ไม่มีพักรายการนี้เลย · ไลน์ที่ตั้งไว้แล้ว ใส่ซ้ำได้ = แก้ค่าเดิม")}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button onClick={onClose} style={cancelBtnStyle}>{tr('ปิด')}</button>
        </div>
      </div>
    </div>
  );
}

/* ── Break Policy Setup ── */
function BreakPolicySetup({ role }) {
  const canEdit = can('daily_report', 'setup', role);
  const allLines = useProductionLines();            // ทะเบียนไลน์ (ลำดับชั้น) — ให้ <LineSelect> + การไล่สายแม่-ลูก
  const [items, setItems]   = useState([]);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  /* 🏭 จำนวนไลน์ที่ตั้งต่างจากค่ากลาง ต่อนโยบาย — อ่านไม่ได้ = ต้องเขียนบนจอ ห้ามโชว์ 0 */
  const [lineRuleCount, setLineRuleCount] = useState({});
  const [lineRuleErr, setLineRuleErr] = useState(false);
  const [rulesFor, setRulesFor] = useState(null);   // นโยบายที่กำลังเปิดแผงข้อยกเว้นรายไลน์
  const emptyForm = { name_th: '', name_en: '', shift: 'both', start_time: '08:00', duration_min: 10, duration_min_holiday: '', process_type: 'common', ot_scope: 'always', anchor: 'clock', offset_min: 20, sort_order: 0, is_active: true };
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    const { data } = await supabaseDR.from('break_policies').select('*').order('sort_order');
    setItems(data || []);
    const { data: lr, error: lrErr } = await supabaseDR.from('break_line_rules').select('policy_id');
    if (lrErr) { setLineRuleErr(true); setLineRuleCount({}); return; }   // อ่านไม่ได้ ≠ ไม่มีข้อยกเว้น
    const by = {};
    (lr || []).forEach(r => { by[r.policy_id] = (by[r.policy_id] || 0) + 1; });
    setLineRuleErr(false); setLineRuleCount(by);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openEdit = (item = null) => {
    setEditing(item?.id || 'new');
    setForm(item
      ? { name_th: item.name_th, name_en: item.name_en || '', shift: item.shift, start_time: (item.start_time || '08:00').slice(0,5), duration_min: item.duration_min, duration_min_holiday: item.duration_min_holiday ?? '', process_type: item.process_type, ot_scope: item.ot_scope || 'always', anchor: item.anchor || 'clock', offset_min: item.offset_min ?? item.duration_min ?? 20, sort_order: item.sort_order, is_active: item.is_active }
      : { ...emptyForm, sort_order: items.length + 1 });
  };

  const handleSave = async () => {
    /* ด่านชั้น 2 — ทะเบียนของกลางทั้งโรงงาน (ไม่มีเจ้าของรายหน่วย) ⇒ ด่าน = คีย์สิทธิ์เดียวกับปุ่ม
       (ซ่อนปุ่มไม่ใช่ด่าน · QC audit §7.4 · 20/10) */
    if (!canEdit) { toast.error(tr("แก้นโยบายหยุดพักต้องมีสิทธิ์ daily_report:setup")); return; }
    if (!form.name_th) { toast.error(tr("กรอกชื่อ")); return; }
    const dur = parseInt(form.duration_min);
    if (!(dur > 0)) { toast.error(tr("ระยะเวลาต้องมากกว่า 0")); return; }
    const byEnd = form.anchor === 'shift_end';
    const off = parseInt(form.offset_min);
    /* 🔴 พักท้ายกะต้องจบไม่เกินเวลาเลิกกะ ⇒ "เริ่มก่อนเลิกกะ" ต้องไม่น้อยกว่าความยาวพัก
       ตั้งผิด = พักล้นออกนอกกะ แล้วถูกตัดทิ้งเงียบๆ (ฐานเวลา %A/%P เพี้ยนโดยไม่มีใครเห็น)
       — มี CHECK ฝั่ง DB กันอีกชั้น แต่ต้องบอกเหตุผลที่จอด้วย ไม่ใช่ปล่อยให้เด้ง error ดิบ */
    if (byEnd && !(off > 0)) { toast.error(tr("กรอก \"เริ่มก่อนเลิกกะ (นาที)\" ให้มากกว่า 0")); return; }
    if (byEnd && off < dur) { toast.error(`${tr("พักยาว")} ${dur} ${tr("นาที แต่เริ่มก่อนเลิกกะแค่")} ${off} ${tr("นาที — พักจะล้นเลยเวลาเลิกกะ")}`); return; }
    setSaving(true);
    /* เก็บเฉพาะช่องที่ "โหมดนั้นใช้จริง" — อีกช่องต้องเป็น null ไม่ใช่ค่าค้างจากโหมดก่อน
       (ค่าค้าง = คนอ่านทะเบียนแล้วเข้าใจผิดว่าพักเริ่มกี่โมง) */
    /* 🏖️ ช่องวันหยุด: ว่าง = null (ใช้ค่าปกติทุกวัน) — ห้ามเขียน 0 แทนว่าง
       เพราะ 0 แปลว่า "วันหยุดไม่พักเลย" ซึ่งเป็นคนละความหมาย */
    const holRaw = String(form.duration_min_holiday ?? '').trim();
    const hol = holRaw === '' ? null : parseInt(holRaw);
    if (hol !== null && !(hol >= 0)) { toast.error(tr("นาทีพักวันหยุดต้องเป็นตัวเลข 0 ขึ้นไป (เว้นว่าง = ใช้ค่าปกติ)")); setSaving(false); return; }
    if (hol !== null && byEnd && off < hol) { toast.error(`${tr("วันหยุดพัก")} ${hol} ${tr("นาที แต่เริ่มก่อนเลิกกะแค่")} ${off} ${tr("นาที — พักจะล้นเลยเวลาเลิกกะ")}`); setSaving(false); return; }
    const payload = {
      ...form, duration_min: dur, sort_order: parseInt(form.sort_order) || 0,
      duration_min_holiday: hol,
      start_time: byEnd ? null : form.start_time,
      offset_min: byEnd ? off : null,
      updated_at: new Date().toISOString(),
    };
    const ok = checkWrite(editing === 'new'
      ? await supabaseDR.from('break_policies').insert(payload)
      : await supabaseDR.from('break_policies').update(payload).eq('id', editing), tr("บันทึกนโยบายหยุดพัก"));
    if (ok) invalidateTable('break_policies');   // ล้าง cache master ทุกคีย์ของตารางนี้ (2026-09-15)
    setSaving(false);
    if (!ok) return;
    toast.success(tr("บันทึกสำเร็จ"));
    setEditing(null);
    load();
  };

  const handleDelete = async (id) => {
    if (!canEdit) { toast.error(tr("ลบนโยบายหยุดพักต้องมีสิทธิ์ daily_report:setup")); return; }
    if (!await askConfirm(tr("ลบนโยบายนี้?"))) return;
    // นับแถวที่ลบจริง — นโยบายพักเป็นฐานเวลาของ %A/%P ทั้งโรงงาน ลบไม่ติดแล้วบอกว่าลบ = จอโกหก
    if (!checkWriteRows(await supabaseDR.from('break_policies').delete().eq('id', id).select('id'), tr("ลบนโยบายหยุดพัก"))) return;
    invalidateTable('break_policies');
    load();
  };

  const SHIFT_LABEL = { day: tr("กะเช้า"), night: tr("กะดึก"), both: tr("ทั้งสองกะ") };
  /* ⚠️ พักบางรายการเกิด "อย่างใดอย่างหนึ่ง" ระหว่างวันทำโอ/ไม่ทำโอ (เช่น พักเบรค OT)
     ตั้งผิด = หักพักซ้ำ → %A ของทุกจอเพี้ยน (เคสจริง 2026-09-14) · ดู migration 20260914_break_policies_ot_scope
     🔚 20/10 — พักที่ "เลื่อนตามเวลาเลิกกะ" (5ส.) ใช้ anchor='shift_end' แทนการแตกแถวตาม ot_scope
        (แตกแถวไม่ครอบวันหยุดมาโอ 8 ชม. · ดู migration 20261020_break_policies_shift_end_anchor_dr) */
  const OT_LABEL = { always: '', ot: '🕕 เฉพาะวันทำโอ', no_ot: '🚫 เฉพาะวันไม่ทำโอ' };
  const PROC_LABEL = new Proxy({}, { get: (_, k) => procDisplay(k) }); // data-driven — master กระบวนการ

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{items.length} {tr('นโยบาย')}</div>
        {canEdit && <button onClick={() => openEdit()} style={saveBtnStyle}>{tr('+ เพิ่มนโยบาย')}</button>}
      </div>

      <NoticeBar tone="ok" style={{ marginBottom: 16 }}>
        {tr("นโยบายหยุดพักเหล่านี้จะถูก")}<strong>{tr('หักออกจากเวลากะอัตโนมัติ')}</strong>{tr("เมื่อคำนวณ OEE — ช่วยให้ค่า Availability สะท้อนเวลาทำงานจริง ไม่รวมเวลาพักที่วางแผนไว้")}
      </NoticeBar>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีนโยบาย')}</div>}
        {items.map(item => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', opacity: item.is_active ? 1 : 0.45 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{item.name_th}</span>
                {item.name_en && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{item.name_en}</span>}
                <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--amber-dim)', color: 'var(--amber)', fontWeight: 700 }}>{tr(SHIFT_LABEL[item.shift])}</span>
                <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{tr(PROC_LABEL[item.process_type])}</span>
                {OT_LABEL[item.ot_scope] && (
                  <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{tr(OT_LABEL[item.ot_scope])}</span>
                )}
                {item.anchor === 'shift_end' && (
                  <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--green-dim)', color: 'var(--green)', fontWeight: 700 }}>{tr('ท้ายกะ')}</span>
                )}
                {/* 🏭 ไลน์ที่พักไม่เท่าค่ากลาง — อ่านไม่ได้ต้องเขียนบนจอ ห้ามเงียบเป็น "ไม่มี" */}
                {lineRuleErr
                  ? <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--red-dim)', color: 'var(--red)', fontWeight: 700 }}>{tr('อ่านข้อยกเว้นรายไลน์ไม่ได้')}</span>
                  : lineRuleCount[item.id] > 0 && (
                      <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>
                        {lineRuleCount[item.id]} {tr("ไลน์ตั้งเอง")}
                      </span>
                    )}
                {!item.is_active && <span style={{ fontSize: 11, color: 'var(--red)' }}>{tr('(ปิดใช้)')}</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                {item.anchor === 'shift_end'
                  ? <>{tr('เริ่ม')} <strong style={{ color: 'var(--text2)' }}>{item.offset_min} {tr('นาทีก่อนเลิกกะ')}</strong> · </>
                  : <>{tr('เริ่ม')} {(item.start_time || '').slice(0,5)} {tr('น. ·')} </>}
                <strong style={{ color: 'var(--green)' }}>{item.duration_min} {tr('นาที')}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => setRulesFor(item)} title={tr('ตั้งว่าไลน์ไหนพักไม่เท่าค่ากลาง')}
                style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '4px 10px', fontSize: 12, cursor: 'pointer', color: 'var(--text)' }}>{tr('รายไลน์')}</button>
            </div>
            {canEdit && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => openEdit(item)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '4px 12px', fontSize: 12, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>
                <button className="tbtn" onClick={() => handleDelete(item.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 15 }}>✕</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {rulesFor && (
        <BreakLineRules policy={rulesFor} lines={allLines} canEdit={canEdit}
          onClose={() => { setRulesFor(null); load(); }} />
      )}

      {editing && (
        <div className="overlay" style={{ zIndex: 2000 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,440px)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20, color: 'var(--text)' }}>
              {editing === 'new' ? tr("+ เพิ่มนโยบายหยุดพัก") : tr("แก้ไขนโยบาย")}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={tr('ชื่อภาษาไทย *')}><input autoFocus value={form.name_th} onChange={e => setForm(f => ({ ...f, name_th: e.target.value }))} placeholder={tr('เช่น พักกินข้าว')} style={inputStyle} /></Field>
              <Field label={tr('ชื่อภาษาอังกฤษ')}><input value={form.name_en} onChange={e => setForm(f => ({ ...f, name_en: e.target.value }))} placeholder={tr('เช่น Lunch Break')} style={inputStyle} /></Field>
              {/* 🔚 พักบางตัว (5ส.) เป็น "ท้ายกะ" — เวลาเลื่อนตามว่าวันนั้นเลิกกี่โมง
                  (เลิก 17:30 / 20:00 เมื่อทำโอ / 17:00 วันหยุดมาโอ 8 ชม. / 08:00 กะดึก)
                  ตั้งแบบนี้แถวเดียวครอบทุกรูปแบบวัน ไม่ต้องแตกแถวตาม ot_scope อีก */}
              <Field label={tr('ยึดเวลาจาก')}>
                <select value={form.anchor} onChange={e => setForm(f => ({ ...f, anchor: e.target.value }))} style={inputStyle}>
                  <option value="clock">{tr('เวลานาฬิกา (เริ่มเวลาเดิมทุกวัน)')}</option>
                  <option value="shift_end">{tr('ท้ายกะ (เลื่อนตามเวลาเลิกกะของวันนั้น)')}</option>
                </select>
              </Field>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {form.anchor === 'shift_end' ? (
                  <Field label={tr('เริ่มก่อนเลิกกะ (นาที)')}>
                    <input type="number" min="1" value={form.offset_min}
                      onChange={e => setForm(f => ({ ...f, offset_min: e.target.value }))}
                      style={{ ...inputStyle, fontWeight: 800, fontSize: 16, textAlign: 'center' }} />
                  </Field>
                ) : (
                  <Field label={tr('เวลาเริ่ม (HH:MM)')}>
                    <TimeInput24 value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={{ fontSize: 16 }} />
                  </Field>
                )}
                <Field label={tr('ระยะเวลา (นาที)')}>
                  <input type="number" min="1" value={form.duration_min} onChange={e => setForm(f => ({ ...f, duration_min: e.target.value }))} style={{ ...inputStyle, fontWeight: 800, fontSize: 16, textAlign: 'center' }} />
                </Field>
                {/* 🏖️ นาทีพักของ "วันที่ไม่ใช่วันทำงาน" (27/10 · คำสั่ง user: วันหยุดพักเที่ยง 50 → 60)
                    ว่าง = ใช้ค่าเดียวกับช่องซ้ายทุกวัน (พฤติกรรมเดิม) */}
                <Field label={tr('วันหยุด (นาที)')}>
                  <input type="number" min="0" placeholder={tr('เท่าเดิม')}
                    value={form.duration_min_holiday ?? ''}
                    onChange={e => setForm(f => ({ ...f, duration_min_holiday: e.target.value }))}
                    style={{ ...inputStyle, fontWeight: 800, fontSize: 16, textAlign: 'center' }} />
                </Field>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: -4, lineHeight: 1.55 }}>
                🏖️ <strong style={{ color: 'var(--text2)' }}>{tr('วันหยุด (นาที)')}</strong> = {tr("ใช้เมื่อ")}<strong style={{ color: 'var(--text2)' }}>{tr('ปฏิทินบริษัท')}</strong>{tr("บอกว่าวันนั้นไม่ใช่วันทำงาน (เสาร์-อาทิตย์ที่ไม่ได้มาร์คว่าทำงาน · วันที่มาร์ค OT×1.5 / OT×2 / ม.75) — เช่น พักเที่ยงปกติ 50 วันหยุดใส่")} 60
                <br />{tr("เว้นว่าง = ใช้เท่ากันทุกวันเหมือนเดิม · ไลน์ที่ตั้งนาทีของตัวเองไว้ที่")} <strong style={{ color: 'var(--text2)' }}>{tr('ข้อยกเว้นรายไลน์')}</strong> {tr("ยังชนะค่านี้")}
              </div>
              {form.anchor === 'shift_end' && (
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: -4, lineHeight: 1.55 }}>
                  {tr("เช่น 5ส. ตั้ง")} <strong style={{ color: 'var(--text2)' }}>{tr('เริ่มก่อนเลิกกะ 20 · ยาว 20')}</strong> →
                  {tr("กะเลิก 17:30 ได้ 17:10–17:30 · เลิก 20:00 ได้ 19:40–20:00 · วันหยุดเลิก 17:00 ได้")} 16:40–17:00
                  <br />{tr('⚠️ กะที่')}<strong style={{ color: 'var(--text2)' }}>{tr('ยังเปิดอยู่')}</strong>{tr("ยังไม่รู้เวลาเลิก ⇒ ค่าสดจะยังไม่หักพักนี้ แล้วตรงกันเองตอนปิดกะ")}
                </div>
              )}
              <Field label={tr('ใช้กับกะ')}>
                <select value={form.shift} onChange={e => setForm(f => ({ ...f, shift: e.target.value }))} style={inputStyle}>
                  <option value="both">{tr('ทั้งสองกะ')}</option>
                  <option value="day">{tr('กะเช้าเท่านั้น')}</option>
                  <option value="night">{tr('กะดึกเท่านั้น')}</option>
                </select>
              </Field>
              <Field label={tr('ใช้กับวันแบบไหน')}>
                <select value={form.ot_scope} onChange={e => setForm(f => ({ ...f, ot_scope: e.target.value }))} style={inputStyle}>
                  <option value="always">{tr('ทุกวัน (ปกติ)')}</option>
                  <option value="ot">{tr('เฉพาะวันที่ทำโอ')}</option>
                  <option value="no_ot">{tr('เฉพาะวันที่ไม่ทำโอ')}</option>
                </select>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
                  {tr("ใช้กับพักที่มี 2 รอบสลับกันระหว่างวันทำโอ/ไม่ทำโอ เช่น พักเบรค OT — ตั้งไว้แล้วระบบจะหักแค่รอบที่เกิดจริง ไม่นับซ้ำ")}
                  <br />{tr('💡 ถ้าพักนั้น')}<strong style={{ color: 'var(--text2)' }}>{tr('เลื่อนตามเวลาเลิกกะ')}</strong> ({tr("เช่น 5ส.) ให้ใช้ \"ยึดเวลาจาก → ท้ายกะ\" แทน จะได้ไม่ต้องแตกหลายแถว และครอบวันหยุดด้วย")}
                </div>
              </Field>
              <Field label={tr('ใช้กับกระบวนการ')}>
                <select value={form.process_type} onChange={e => setForm(f => ({ ...f, process_type: e.target.value }))} style={inputStyle}>
                  <option value="common">{tr('ทุกกระบวนการ')}</option>
                  {activeProcessTypes().map(pt => <option key={pt.key} value={pt.key}>{`${pt.icon || ''} ${pt.label} ${tr("เท่านั้น")}`.trim()}</option>)}
                </select>
              </Field>
              <Field label={tr('ลำดับ')}>
                <input type="number" min="0" value={form.sort_order} onChange={e => setForm(f => ({ ...f, sort_order: e.target.value }))} style={inputStyle} />
              </Field>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
              <button onClick={handleSave} disabled={saving} style={{ ...saveBtnStyle, opacity: saving ? 0.6 : 1 }}>{saving ? '...' : tr('บันทึก')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Product Setup (includes inline Kanban Standards) ── */
function ProductSetup({ role }) {
  const [items, setItems]     = useState([]);
  const [lines, setLines]     = useState([]);
  /* 🔐 ชั้นที่ 3 — แผงนี้แก้ `dr_products` ชุดเดียวกับ /products (CT · โหมดลงยอด · ลบทิ้ง)
     ⇒ ต้องมีด่านเดียวกัน ไม่งั้นปิดทาง /products แล้วยังเข้าทางนี้ได้ (audit §14 · 20/10)
     🔴 สินค้าที่ยังไม่ผูกไลน์ = ของกลาง ยังแก้ได้ตาม default (เพิ่มสินค้าใหม่ที่ยังไม่รู้ไลน์) */
  const { section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const pCtx = { role, section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx };
  const pGuard = (lineName, what) => {
    const w = canWriteLine(pCtx, lineName, lines);
    if (w.ok) return true;
    toast.error(writeBlockText(w, { what, unit: lineName || '' }));
    return false;
  };
  const [editing, setEditing] = useState(null);   // product id | 'new'
  const [ecSource, setEcSource] = useState(null); // product being EC'd
  const [form, setForm]       = useState({});
  const [saving, setSaving]   = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [familyTotals, setFamilyTotals] = useState({});
  /* 🔴 "อ่านยอดสะสมไม่ได้" ≠ "ยังไม่เคยผลิต" — ต้องเขียนบนจอ (utils/familyTotals.js) */
  const [famTotalsFail, setFamTotalsFail] = useState(false);
  // kanban state
  const [kanbanStds, setKanbanStds]       = useState([]);   // all kanban_standards
  const [kanbanEditing, setKanbanEditing] = useState(null); // std id | 'new'
  const [kanbanForm, setKanbanForm]       = useState({ product_id: '', mat_no: '', qty_per_kanban: 1, is_active: true });
  const [kanbanSaving, setKanbanSaving]   = useState(false);
  const [expandedFamilies, setExpandedFamilies] = useState({}); // family_id → bool
  // 📜 MAT ที่เคยบันทึกใน kanban_standards (DR) — แถวจาก Kanban Auto-Calc / MAT เก่าที่ Product Master ยังไม่มี ยังเลือกซ้ำได้ (product_id null) · 2026-09-07
  const kanbanMatHist = useColumnHistory(supabaseDR, 'kanban_standards', 'mat_no', { upper: true });

  const blankForm = () => ({ name: '', code: '', mat_no: '', p_no: '', customer: '', line_name: '', cycle_time_sec: '', target_per_shift: '', process_type: 'welding_assembly', is_active: true, effective_from: '' });

  const load = useCallback(async () => {
    const [{ data: pr }, lnRes, { data: stds }] = await Promise.all([
      supabaseDR.from('dr_products').select('*').order('name').order('effective_from', { ascending: false }),
      loadLinesRes(), // 2026-09-07 ครบคอลัมน์ให้ <LineSelect> (ลำดับชั้น/ปลดระวาง)
      supabaseDR.from('kanban_standards').select('*').order('mat_no'),
    ]);
  /* 🔴 30/10 — เดิมแกะแค่ `{ data }` ⇒ ทะเบียนไลน์โหลดไม่สำเร็จแล้วได้ลิสต์ว่าง **เงียบ**
     (หน้างาน PD1 แจ้ง "MO ไม่มีให้เลือกไลน์" ทั้งที่ฐานข้อมูลมีครบ) · เก็บผลทั้งก้อนไว้อ่าน error ได้ */
  const ln = lnRes?.error ? null : lnRes.data;
    setItems(pr || []);
    setLines(ln || []);
    setKanbanStds(stds || []);

    /* 📦 ยอดผลิตสะสมต่อ family — รวมฝั่ง DB ผ่าน RPC (utils/familyTotals.js)
       เดิมลาก `production_sessions` ทั้งตารางมาบวกที่นี่ ซึ่งผิด 2 ชั้น: ติดเพดาน 1,000 แถว
       (วัด 15/10 = 1,675 แถว) **และ** join ด้วย `product_id` ที่ NULL ทั้งตาราง ⇒ ยอดเป็น {} ตลอด
       · อ่านไม่ได้ = ตั้งธงให้จอเขียนบอก ห้ามปล่อยให้ดูเหมือน "ยังไม่เคยผลิต" */
    const famRes = await loadFamilyQtyTotals();
    setFamilyTotals(famRes.totals);
    setFamTotalsFail(famRes.fail);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openEdit = (item = null) => {
    setEcSource(null);
    setEditing(item?.id || 'new');
    setForm(item
      ? { name: item.name, code: item.code || '', mat_no: item.mat_no || '', p_no: item.p_no || '', customer: item.customer || '', line_name: item.line_name || '', cycle_time_sec: item.cycle_time_sec || '', target_per_shift: item.target_per_shift || '', process_type: item.process_type || 'welding_assembly', is_active: item.is_active, effective_from: item.effective_from || '' }
      : blankForm());
  };

  // Open EC modal: inherit everything from source, clear MAT/PNO for new revision
  const openEC = (item) => {
    setEcSource(item);
    setEditing('new');
    setForm({ name: item.name, code: item.code || '', mat_no: '', p_no: '', customer: item.customer || '', line_name: item.line_name || '', cycle_time_sec: item.cycle_time_sec || '', target_per_shift: item.target_per_shift || '', process_type: item.process_type || 'welding_assembly', is_active: true, effective_from: today() });
  };

  const handleSave = async () => {
    if (!form.name) { toast.error(tr("กรอกชื่อสินค้า")); return; }
    /* ชั้นที่ 3 — เช็ค 2 ฝั่ง: แถวเดิม/ต้นฉบับ EC + ไลน์ปลายทางที่กำลังจะเขียนลง (กฎ "ย้ายของ") */
    {
      const orig = editing !== 'new' ? items.find(i => i.id === editing) : null;
      if (orig && !pGuard(orig.line_name, `${tr("สินค้า")} ${orig.mat_no || orig.name}`)) return;
      if (ecSource && !pGuard(ecSource.line_name, `${tr("สินค้าต้นฉบับ")} ${ecSource.mat_no || ecSource.name}`)) return;
      if (!pGuard(form.line_name, 'สินค้าของไลน์นี้')) return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim() || null,
      mat_no: form.mat_no.trim().toUpperCase() || null,
      p_no: form.p_no.trim() || null,
      customer: form.customer.trim() || null,
      line_name: form.line_name || null,
      cycle_time_sec: form.cycle_time_sec ? parseFloat(form.cycle_time_sec) : null,
      target_per_shift: form.target_per_shift ? parseInt(form.target_per_shift) : null,
      process_type: form.process_type || 'welding_assembly',
      is_active: form.is_active,
      effective_from: form.effective_from || null,
    };

    if (editing === 'new') {
      // If this is an EC, inherit family_id from source; otherwise new family
      if (ecSource) payload.family_id = ecSource.family_id;
      const { data: inserted, error } = await supabaseDR.from('dr_products').insert(payload).select().single();
      if (error) { setSaving(false); toast.error(error.message); return; }
      // Mark old product as superseded
      if (ecSource) {
        /* นับแถว — ปิดเลขเดิมไม่ติด = พาร์ทเดียวมี 2 เลข active พร้อมกัน (CT/kanban/แผนหยิบผิดเลข) */
        checkWriteRows(await supabaseDR.from('dr_products').update({
          is_active: false,
          superseded_at: form.effective_from || today(),
          superseded_by: inserted.id,
        }).eq('id', ecSource.id).select('id'), tr("ปิดใช้งานสินค้าเลขเดิม (EC)"),
          { zeroMsg: `${tr("บันทึกเลขใหม่แล้ว แต่ปิดเลขเดิม")} ${ecSource.mat_no || ''} ${tr("ไม่ได้ (0 แถว) — ไปปิดเองที่ทะเบียนสินค้า ไม่งั้นมี 2 เลขใช้งานพร้อมกัน")}` });
      }
    } else {
      const { error } = await supabaseDR.from('dr_products').update(payload).eq('id', editing);
      if (error) { setSaving(false); toast.error(error.message); return; }
    }

    setSaving(false);
    invalidateTable('dr_products');   // ล้าง cache master ทุกคีย์ของตารางนี้ (2026-09-15)
    toast.success(ecSource ? tr("🔄 Engineering Change บันทึกสำเร็จ") : tr("บันทึกสำเร็จ"));
    setEditing(null);
    setEcSource(null);
    load();
  };

  const handleDelete = async (id) => {
    const row = items.find(i => i.id === id);
    if (!pGuard(row?.line_name, `${tr("สินค้า")} ${row?.mat_no || row?.name || ''}`)) return;   // ชั้นที่ 3
    if (!await askConfirm(tr("ลบสินค้านี้?"))) return;
    const { error } = await supabaseDR.from('dr_products').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    invalidateTable('dr_products');
    load();
  };

  const canEdit = can('daily_report', 'setup', role);

  // ── Kanban CRUD ──────────────────────────────────────────────
  const openKanbanEdit = (std = null, defaultProductId = '') => {
    setKanbanEditing(std?.id || 'new');
    setKanbanForm(std
      ? { product_id: std.product_id || '', mat_no: std.mat_no || '', qty_per_kanban: std.qty_per_kanban || 1, is_active: std.is_active }
      : { product_id: defaultProductId, mat_no: '', qty_per_kanban: 1, is_active: true });
  };

  const handleKanbanSave = async () => {
    if (!kanbanForm.mat_no.trim()) { toast.error(tr("กรอก MAT.NO ก่อน")); return; }
    if (!kanbanForm.qty_per_kanban || Number(kanbanForm.qty_per_kanban) < 1) { toast.error(tr("Qty ต้องมากกว่า 0")); return; }
    // 2026-09-07 MAT.NO นอก Product Master → ถามยืนยัน (เดิมบล็อกแข็ง — user สั่ง: ทะเบียนไม่มีต้องยังใช้ค่าที่เคยบันทึกได้)
    //   บันทึกได้แต่ product_id = null (สแกนเปิดใบ join ด้วย mat_no ยังใช้ได้เมื่อเพิ่มสินค้าทีหลัง)
    const matched = items.find(i => String(i.mat_no || '').trim().toUpperCase() === kanbanForm.mat_no.trim().toUpperCase());
    if (!matched && !await askConfirm(`MAT.NO ${kanbanForm.mat_no.trim().toUpperCase()} ${tr("ไม่มีใน Product Master — จะบันทึกโดยไม่ผูกสินค้า (product_id ว่าง) ใช้ค่านี้ต่อหรือไม่")}?`)) return;
    setKanbanSaving(true);
    const payload = {
      product_id: kanbanForm.product_id || matched?.id || null,
      mat_no: kanbanForm.mat_no.trim().toUpperCase(),
      qty_per_kanban: parseInt(kanbanForm.qty_per_kanban),
      is_active: kanbanForm.is_active,
    };
    const { error } = kanbanEditing === 'new'
      ? await supabaseDR.from('kanban_standards').insert(payload)
      : await supabaseDR.from('kanban_standards').update(payload).eq('id', kanbanEditing);
    if (!error) invalidateTable('kanban_standards');   // ล้าง cache master ทุกคีย์ของตารางนี้ (2026-09-15)
    setKanbanSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("บันทึกสำเร็จ"));
    setKanbanEditing(null);
    load();
  };

  const handleKanbanDelete = async (id) => {
    if (!await askConfirm(tr("ลบ Kanban Standard นี้?"))) return;
    const { error } = await supabaseDR.from('kanban_standards').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    invalidateTable('kanban_standards');
    load();
  };

  // Group by family_id
  const families = [];
  const seen = new Set();
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'th'));
  sorted.forEach(item => {
    if (!seen.has(item.family_id)) {
      seen.add(item.family_id);
      families.push({ family_id: item.family_id, members: [] });
    }
    families.find(f => f.family_id === item.family_id).members.push(item);
  });
  // Each family: sort by effective_from desc (latest first)
  families.forEach(f => f.members.sort((a, b) => (b.effective_from || '0000') > (a.effective_from || '0000') ? 1 : -1));

  const visibleFamilies = showHistory ? families : families.filter(f => f.members.some(m => m.is_active));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>{families.length} {tr('รายการ (')}{items.filter(i => i.is_active).length} {tr("ใช้งาน")})</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, color: 'var(--muted)' }}>
            <input type="checkbox" checked={showHistory} onChange={e => setShowHistory(e.target.checked)} />
            {tr('แสดงประวัติ EC')}
          </label>
        </div>
        {canEdit && <button onClick={() => openEdit()} style={saveBtnStyle}>{tr('+ เพิ่มสินค้า')}</button>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {visibleFamilies.map(({ family_id, members }) => {
          const active   = members.find(m => m.is_active && !m.superseded_by);
          const archived = members.filter(m => !m.is_active || m.superseded_by);
          const qtyChip  = familyQtyChip(familyTotals, family_id, famTotalsFail);
          const item = active || members[0];
          return (
            <div key={family_id} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
              {/* Active revision header */}
              <div style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{item.name}</div>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-pill)',
                      background: `${tint(procColor(item.process_type, 'var(--green)'), 'dim')}`,
                      color: procColor(item.process_type, 'var(--green)') }}>
                      {procDisplay(item.process_type)}
                    </span>
                    {members.length > 1 && (
                      <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>
                        {members.length} revisions
                      </span>
                    )}
                    {!active && <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--bg3)', color: 'var(--muted)', fontWeight: 700 }}>{tr('ปิดใช้งาน')}</span>}
                  </div>

                  {/* Current MAT.NO / P.NO */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                    {/* ลำดับ Part No. → MAT (UI §6.21) */}
                    {item.p_no   && <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: 'var(--blue)' }}>{item.p_no}</span>}
                    {item.mat_no && <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text2)' }}>MAT {item.mat_no}</span>}
                    {item.customer && <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)' }}>{item.customer}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {item.line_name && `📍 ${item.line_name}`}
                    {item.cycle_time_sec && ` · CT ${item.cycle_time_sec}s`}
                    {item.target_per_shift && ` · Target ${item.target_per_shift}/${tr("กะ")}`}
                    {item.effective_from && ` · ${tr("ใช้ตั้งแต่")} ${item.effective_from}`}
                  </div>

                  {/* Family cumulative total — 3 สถานะ ห้ามยุบ (เดิม `totalQty > 0 &&` ซ่อน "ยังไม่เคยผลิต" กับ "อ่านไม่ได้" ทิ้งเหมือนกัน) */}
                  <div style={{ marginTop: 6, fontSize: 12, color: toneColor(qtyChip.tone), fontWeight: qtyChip.tone === 'good' ? 700 : 600 }}>
                    {qtyChip.tone === 'good' ? qtyChip.text.replace('ยอดสะสม', 'ยอดสะสมทั้ง family:') : qtyChip.text}
                  </div>
                </div>

                {canEdit && (
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {active && (
                      <button onClick={() => openEC(active)} title={tr('Engineering Change — สร้าง revision ใหม่')} style={{ background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-md)', padding: '4px 10px', fontSize: 11, cursor: 'pointer', color: 'var(--blue)', fontWeight: 700 }}>EC</button>
                    )}
                    <button onClick={() => openEdit(item)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '4px 10px', fontSize: 12, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>
                    <button onClick={() => handleDelete(item.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 14 }}>✕</button>
                  </div>
                )}
              </div>

              {/* Revision history (archived) */}
              {showHistory && archived.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', background: 'var(--bg2)', padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, marginBottom: 2 }}>{tr('ประวัติ Revision')}</div>
                  {archived.map(rev => (
                    <div key={rev.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: 'var(--muted)', opacity: 0.75 }}>
                      {/* ลำดับ Part No. → MAT (UI §6.21) */}
                      {rev.p_no && <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>{rev.p_no}</span>}
                      <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>MAT {rev.mat_no || '—'}</span>
                      <span style={{ color: 'var(--border2)' }}>{rev.effective_from || '?'} → {rev.superseded_at || '?'}</span>
                      <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'var(--bg3)', color: 'var(--muted)' }}>superseded</span>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Kanban Standards (inline) ── */}
              {(() => {
                const familyProductIds = new Set(members.map(m => m.id));
                const stds = kanbanStds.filter(s => s.product_id && familyProductIds.has(s.product_id));
                const isExpanded = expandedFamilies[family_id] !== false; // default open
                return (
                  <div style={{ borderTop: '1px solid var(--border)' }}>
                    <button
                      onClick={() => setExpandedFamilies(prev => ({ ...prev, [family_id]: !isExpanded }))}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px', background: 'var(--bg2)', border: 'none', cursor: 'pointer', color: 'var(--text2)', fontSize: 12, fontWeight: 700 }}>
                      <span>Kanban Standards ({stds.length})</span>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{isExpanded ? '▲' : '▼'}</span>
                    </button>
                    {isExpanded && (
                      <div style={{ padding: '8px 12px', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {stds.length === 0 && (
                          <div style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 4px' }}>{tr('ยังไม่มี Kanban Standard')}</div>
                        )}
                        {stds.map(std => {
                          const linkedProd = members.find(m => m.id === std.product_id);
                          const isOldRev = linkedProd && !linkedProd.is_active;
                          return (
                            <div key={std.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', opacity: std.is_active ? 1 : 0.5 }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: isOldRev ? 'var(--muted)' : 'var(--blue)' }}>{std.mat_no}</span>
                                  {isOldRev && <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'var(--bg3)', color: 'var(--muted)' }}>{tr('rev เก่า')}</span>}
                                  {!std.is_active && <span style={{ fontSize: 11, color: 'var(--red)' }}>{tr('ปิด')}</span>}
                                </div>
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--blue)', lineHeight: 1 }}>{std.qty_per_kanban}</span>
                                <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 3 }}>{tr('ชิ้น/ใบ')}</span>
                              </div>
                              {canEdit && (
                                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                  <button onClick={() => openKanbanEdit(std)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '3px 8px', fontSize: 11, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>
                                  <button onClick={() => handleKanbanDelete(std.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 13 }}>✕</button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {canEdit && (
                          <button
                            onClick={() => openKanbanEdit(null, active?.id || members[0]?.id || '')}
                            style={{ alignSelf: 'flex-start', marginTop: 2, background: 'var(--blue-dim)', border: '1px dashed var(--blue-line)', borderRadius: 'var(--r-md)', padding: '4px 12px', fontSize: 11, color: 'var(--blue)', cursor: 'pointer', fontWeight: 700 }}>
                            {tr('+ เพิ่ม MAT.NO')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* Add / Edit / EC modal */}
      {editing && (
        <div className="overlay" style={{ zIndex: 2000 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: `1px solid ${ecSource ? 'var(--blue-line)' : 'var(--border2)'}`, borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,480px)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4, color: 'var(--text)' }}>
              {ecSource ? '🔄 Engineering Change' : editing === 'new' ? tr("+ เพิ่มสินค้า") : tr("แก้ไขสินค้า")}
            </div>
            {ecSource && (
              <div style={{ fontSize: 12, color: 'var(--blue)', marginBottom: 16, padding: '8px 12px', background: 'var(--blue-dim)', borderRadius: 'var(--r-md)', border: '1px solid var(--blue-dim)' }}>
                {tr("ต่อจาก")}: <strong>{ecSource.p_no || ecSource.mat_no}</strong> {ecSource.p_no && `/ MAT ${ecSource.mat_no}`}<br/>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('MAT.NO เดิมจะถูก mark เป็น superseded อัตโนมัติ')}</span>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={tr('ชื่อสินค้า / Model *')}><input autoFocus value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={inputStyle} /></Field>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label={ecSource ? tr('MAT.NO ใหม่ (SAP) *') : 'MAT.NO (SAP)'}>
                  <input value={form.mat_no} onChange={e => setForm(f => ({ ...f, mat_no: e.target.value.toUpperCase() }))} placeholder={tr('เช่น 10100399')} style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 700, borderColor: ecSource ? 'var(--blue-line)' : undefined }} />
                </Field>
                <Field label={ecSource ? tr('P.NO ใหม่ *') : 'P.NO'}>
                  <input value={form.p_no} onChange={e => setForm(f => ({ ...f, p_no: e.target.value }))} placeholder={tr('เช่น RC3B16E061BB')} style={{ ...inputStyle, borderColor: ecSource ? 'var(--blue-line)' : undefined }} />
                </Field>
              </div>
              {ecSource && (
                <Field label={tr('วันที่มีผล (effective_from) *')}>
                  <input type="date" value={form.effective_from} onChange={e => setForm(f => ({ ...f, effective_from: e.target.value }))} style={inputStyle} />
                </Field>
              )}
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="Customer">
                  {/* 2026-09-07 เลือกจากรายชื่อลูกค้าที่มีใน Product Master (CustomerSelect) — พิมพ์ลูกค้าใหม่ได้แต่ติดป้าย ไม่ให้สะกดแตกเป็นคนละลูกค้า */}
                  <CustomerSelect value={form.customer || ''} onChange={({ customer }) => setForm(f => ({ ...f, customer }))} placeholder={tr('เช่น FORD')} inputStyle={inputStyle} />
                </Field>
                <Field label={tr('รหัสสินค้า (Code)')}><input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder={tr('เช่น HDF-001')} style={inputStyle} /></Field>
              </div>
              <Field label={tr('ประเภทกระบวนการ *')}>
                <select value={form.process_type} onChange={e => setForm(f => ({ ...f, process_type: e.target.value }))} style={inputStyle}>
                  {activeProcessTypes().map(pt => <option key={pt.key} value={pt.key}>{`${pt.icon || ''} ${pt.label}`.trim()}</option>)}
                </select>
              </Field>
              <Field label={tr('ไลน์ผลิตหลัก')}>
                <LineSelect lines={lines} value={form.line_name} placeholder={tr('ไม่ระบุ')} style={inputStyle}
                  onChange={v => setForm(f => ({ ...f, line_name: v }))} />
              </Field>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label={tr('Cycle Time (วินาที)')}><input type="number" min="0" step="0.1" value={form.cycle_time_sec} onChange={e => setForm(f => ({ ...f, cycle_time_sec: e.target.value }))} placeholder={tr('เช่น 45.5')} style={inputStyle} /></Field>
                <Field label={tr('Target ต่อกะ (ชิ้น)')}><input type="number" min="0" value={form.target_per_shift} onChange={e => setForm(f => ({ ...f, target_per_shift: e.target.value }))} placeholder={tr('เช่น 500')} style={inputStyle} /></Field>
              </div>
              {!ecSource && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                  <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
                </label>
              )}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => { setEditing(null); setEcSource(null); }} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
              <button onClick={handleSave} disabled={saving} style={{ ...saveBtnStyle, opacity: saving ? 0.6 : 1, background: ecSource ? 'var(--blue)' : undefined }}>
                {saving ? '...' : ecSource ? tr('บันทึก EC') : tr('บันทึก')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Kanban Standard modal ── */}
      {kanbanEditing && (
        <div className="overlay" style={{ zIndex: 2100 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,380px)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20, color: 'var(--text)' }}>
              {kanbanEditing === 'new' ? tr("+ เพิ่ม MAT.NO / Kanban Standard") : tr("แก้ไข Kanban Standard")}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="MAT.NO *">
                  {/* 2026-09-07 เลือกจาก Product Master (ไม่ allowFree) + กลุ่ม 📜 MAT ที่เคยบันทึกไว้ (product_id ว่าง) · เซ็ต product_id คู่กับ mat_no */}
                  <ProductSelect products={items} value={kanbanForm.mat_no} placeholder={tr('เช่น 10100335')} history={kanbanMatHist}
                    lines={items.find(i => i.id === kanbanForm.product_id)?.line_name ? [items.find(i => i.id === kanbanForm.product_id).line_name] : undefined}
                    inputStyle={{ ...inputStyle, fontWeight: 700 }}
                    onChange={({ mat_no, id }) => setKanbanForm(f => ({ ...f, mat_no, product_id: id || '' }))} />
                </Field>
                <Field label="Qty / Kanban Card *">
                  <input type="number" min="1" value={kanbanForm.qty_per_kanban}
                    onChange={e => setKanbanForm(f => ({ ...f, qty_per_kanban: e.target.value }))}
                    style={{ ...inputStyle, fontSize: 18, fontWeight: 800, textAlign: 'center' }} />
                </Field>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={kanbanForm.is_active} onChange={e => setKanbanForm(f => ({ ...f, is_active: e.target.checked }))} />
                <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => setKanbanEditing(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
              <button onClick={handleKanbanSave} disabled={kanbanSaving || !kanbanForm.mat_no}
                style={{ ...saveBtnStyle, opacity: (kanbanSaving || !kanbanForm.mat_no) ? 0.5 : 1 }}>
                {kanbanSaving ? '...' : tr('บันทึก')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Downtime Type Setup ── */
function DowntimeTypeSetup({ role }) {
  const [items, setItems]   = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm]     = useState({ name_th: '', name_en: '', category: 'unplanned', process_type: 'welding_assembly', color: 'var(--red)', sort_order: 0, is_active: true, six_big_loss: '', waste_type: '' });
  const [saving, setSaving] = useState(false);
  /* 🤖 ประเภทเครื่องที่ DT นี้เกิดได้ (09/11) — กรองช่องเลือกเครื่องในฟอร์ม Downtime · ไม่ติ๊ก = ทุกเครื่อง */
  const [mtypes, setMtypes] = useState({ rows: [], err: '' });
  useEffect(() => {
    let alive = true;
    supabaseDR.from('machine_types').select('id, label, sort_order, is_active').order('sort_order').then(({ data, error }) => {
      if (alive) setMtypes({ rows: data || [], err: error?.message || '' });
    });
    return () => { alive = false; };
  }, []);

  const load = useCallback(async () => {
    const { data } = await supabaseDR.from('dr_downtime_types').select('*').order('category').order('sort_order');
    setItems(data || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openEdit = (item = null) => {
    setEditing(item?.id || 'new');
    setForm(item
      ? { name_th: item.name_th, name_en: item.name_en || '', category: item.category, planned_cap_min: item.planned_cap_min ?? '', process_type: item.process_type || 'welding_assembly', color: item.color, sort_order: item.sort_order, is_active: item.is_active, six_big_loss: item.six_big_loss || '', waste_type: item.waste_type || '', machine_type_ids: item.machine_type_ids || [], equipment_kinds: item.equipment_kinds || [], mb_flag: mbFlagOf(item), qa_flag: qaPolicyOf(item) }
      // สร้างใหม่ default สีที่ยังไม่ซ้ำกับประเภทที่มี (ผู้ใช้เปลี่ยนทับได้)
      : { name_th: '', name_en: '', category: 'unplanned', planned_cap_min: '', process_type: 'welding_assembly', color: pickUnusedColor(items.map(i => i.color)), sort_order: items.length + 1, is_active: true, six_big_loss: '', waste_type: '', machine_type_ids: [], equipment_kinds: [], mb_flag: 'unset', qa_flag: 'unset' });
  };

  const handleSave = async () => {
    if (!form.name_th) { toast.error(tr("กรอกชื่อประเภท")); return; }
    setSaving(true);
    // ค่าว่าง = ยังไม่จัดหมวด Lean → เก็บเป็น null (ห้ามเก็บ '' — จะกลายเป็นถังใหม่ในหน้าวิเคราะห์)
    /* 🔧 ธง "ของช่างไหม" — `mb_flag` เป็นคีย์บนจอ ต้องแปลงเป็น boolean/null ก่อนลงฐาน
         🔴 ยังไม่ระบุ = null ห้ามเก็บ false (false = ตัดสินแล้วว่าไม่ใช่ของช่าง คนละเรื่อง) */
    const { mb_flag, qa_flag, ...rest } = form;
    /* 🧾 เพดานหยุดตามแผน — ว่าง = null (ไม่มีเพดาน) · หมวดนอกแผนไม่เก็บเพดานไว้ให้สับสน
       🔴 ห้ามเก็บ '' (จะกลายเป็น 0 = "ทั้งใบเป็นนอกแผน" ซึ่งคนละความหมายกับ "ไม่ได้ตั้ง") */
    const capNum = parseInt(form.planned_cap_min, 10);
    const planned_cap_min = form.category === 'planned' && Number.isFinite(capNum) && capNum >= 0 ? capNum : null;
    const payload = { ...rest, planned_cap_min, six_big_loss: form.six_big_loss || null, waste_type: form.waste_type || null, machine_type_ids: idsForDb(form.machine_type_ids), equipment_kinds: idsForDb(form.equipment_kinds), is_machine_breakdown: mbValueForDb(mb_flag), qa_policy: qaPolicyValueForDb(qa_flag) };
    const { error } = editing === 'new'
      ? await supabaseDR.from('dr_downtime_types').insert(payload)
      : await supabaseDR.from('dr_downtime_types').update(payload).eq('id', editing);
    if (!error) invalidateTable('dr_downtime_types');   // ล้าง cache master ทุกคีย์ของตารางนี้ (2026-09-15)
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("บันทึกสำเร็จ"));
    setEditing(null);
    load();
  };

  const handleDelete = async (id) => {
    if (!await askConfirm(tr("ลบประเภทนี้?"))) return;
    const { error } = await supabaseDR.from('dr_downtime_types').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    invalidateTable('dr_downtime_types');
    load();
  };

  const canEdit = can('daily_report', 'setup', role);

  const processGroups = [
    ...activeProcessTypes().map(pt => ({ key: pt.key, label: `${pt.icon || ''} ${pt.label}`.trim(), color: pt.color || 'var(--muted)' })),
    { key: 'common',          label: 'Common (ทุกประเภท)', color: 'var(--muted)' },
  ];

  function DowntimeRow({ item }) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', borderLeft: `4px solid ${item.color}`, opacity: item.is_active ? 1 : 0.5 }}>
        <div style={{ width: 12, height: 12, borderRadius: '50%', background: item.color, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{item.name_th}</div>
          {item.name_en && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{item.name_en}</div>}
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)', background: item.category === 'unplanned' ? 'var(--red-dim)' : 'var(--blue-dim)', borderRadius: 'var(--r-xs)', padding: '2px 6px' }}>
          {item.category === 'unplanned' ? tr("⚠ นอกแผน") : tr("📋 ในแผน")}
        </div>
        {/* 🔧 ธง "ของช่างไหม" (13/11) — ต้องเห็นจากลิสต์ ไม่ต้องเปิดทีละใบ
            🔴 "ยังไม่ระบุ" ต้องเด่นกว่า 2 อันแรก เพราะมันคือ "งานที่ยังไม่ได้ทำ" ไม่ใช่ค่าปกติ
            🔴 ประเภท `planned` ไม่เข้า KPI ช่างอยู่แล้ว ⇒ ไม่ต้องติ๊ก ไม่ต้องทวง */}
        {item.category !== 'planned' && (() => {
          const fl = mbFlagOf(item);
          const meta = { yes: { ic: '🔧', bg: 'var(--red-dim)', fg: 'var(--red)' },
                         no: { ic: '🚫', bg: 'var(--green-dim)', fg: 'var(--green)' },
                         unset: { ic: '❓', bg: 'var(--amber-dim)', fg: 'var(--amber)' } }[fl];
          return (
            <div title={tr(mbFlagMeta(fl).hint)}
              style={{ fontSize: 11, fontWeight: fl === 'unset' ? 800 : 600, color: meta.fg, background: meta.bg,
                       borderRadius: 'var(--r-xs)', padding: '2px 6px', whiteSpace: 'nowrap' }}>
              {meta.ic} {tr(mbFlagMeta(fl).short)}
            </div>
          );
        })()}
        {/* 🔔 นโยบาย QA (04/12) — โชว์เฉพาะประเภทที่แจ้ง QA · "ยังไม่ระบุ" นับรวมที่หัวรายการ (ไม่ติดชิปทุกแถว) */}
        {(() => {
          const qp = qaPolicyOf(item);
          if (qp !== 'notify' && qp !== 'hold') return null;
          return (
            <div title={tr(qaPolicyMeta(qp).hint)}
              style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue)', background: 'var(--blue-dim)',
                       borderRadius: 'var(--r-xs)', padding: '2px 6px', whiteSpace: 'nowrap' }}>
              {qaPolicyMeta(qp).icon} {tr(qaPolicyMeta(qp).short)}
            </div>
          );
        })()}
        <div style={{ fontSize: 11, color: 'var(--muted)' }}>#{item.sort_order}</div>
        {canEdit && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => openEdit(item)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '3px 10px', fontSize: 12, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>
            <button onClick={() => handleDelete(item.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 14 }}>✕</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontSize: 14, color: 'var(--muted)' }}>
          {items.length} {tr('ประเภท')}
          {/* 🔧 ตัวนับงานที่ยังไม่ได้ทำ (13/11) — ธง "ของช่างไหม" ยังไม่ติ๊กกี่ประเภท
              🔴 ประเภท `planned` ไม่เข้า KPI ช่าง ⇒ ไม่นับ ไม่ทวง
              🔴 นับ 0 = ครบแล้ว ⇒ ไม่โชว์ป้ายเลย (ห้ามโชว์ป้ายเหลืองค้างไว้) */}
          {(() => {
            const todo = items.filter(i => i.category !== 'planned' && mbFlagOf(i) === 'unset').length;
            if (!todo) return null;
            return (
              <span title={tr('ติ๊กเพื่อแยกมุมมองใน KPI ช่าง — ประเภทในแผนไม่ต้องติ๊ก')}
                style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: 'var(--amber)',
                         background: 'var(--amber-dim)', borderRadius: 'var(--r-xs)', padding: '2px 7px' }}>
                ❓ {todo} {tr('ประเภทที่ยังไม่ติ๊กธง "ของช่างไหม"')}
              </span>
            );
          })()}
          {/* 🔔 นโยบาย QA ยังไม่ระบุกี่ประเภท (04/12) — 0 = ไม่โชว์ป้าย · นับเฉพาะประเภทที่ยังใช้งาน */}
          {(() => {
            const qaTodo = countQaPolicyUnset(items);
            if (!qaTodo) return null;
            return (
              <span title={tr('ยังไม่ระบุ = ระบบทำเหมือนเดิม (ไม่แจ้ง QA ไม่ล็อก)')}
                style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: 'var(--amber)',
                         background: 'var(--amber-dim)', borderRadius: 'var(--r-xs)', padding: '2px 7px' }}>
                ❓ {qaTodo} {tr('ประเภทที่ยังไม่ระบุนโยบาย QA')}
              </span>
            );
          })()}
        </div>
        {canEdit && <button onClick={() => openEdit()} style={saveBtnStyle}>{tr('+ เพิ่มประเภท')}</button>}
      </div>

      {processGroups.map(pg => {
        const pgItems = items.filter(i => i.process_type === pg.key);
        if (pgItems.length === 0) return null;
        const upItems = pgItems.filter(i => i.category === 'unplanned');
        const plItems = pgItems.filter(i => i.category === 'planned');
        return (
          /* 📏 พับตามกระบวนการ (2026-10-13 · ด่าน lengthsweep) — ฐานจริง 13/10 มี **86 ประเภท**
             กางหมดพร้อมกัน = แท็บตั้งค่ายาว ~5,000px (วัดบน mock ได้ 13,727px = 12.7 เท่าของจอ)
             · หัวกลุ่มยังโชว์จุดสี + ชื่อกระบวนการ + จำนวนรายการเหมือนเดิม **พับก็ยังเห็นจำนวน**
             · พับเป็น default: คนเข้ามาแก้ประเภทของกระบวนการเดียว ไม่ได้มาอ่าน 86 แถว */
          <CollapseCard key={pg.key} id={`dt_${pg.key}`} storePrefix="dr" defaultOpen={false}
            count={pgItems.length} style={{ marginBottom: 12 }}
            title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: pg.color, display: 'inline-block' }} />{tr(pg.label)}</span>}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {upItems.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--red)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{tr('⚠ นอกแผน (')}{upItems.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{upItems.map(i => <DowntimeRow key={i.id} item={i} />)}</div>
                </div>
              )}
              {plItems.length > 0 && (
                <div style={{ marginTop: upItems.length > 0 ? 10 : 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{tr('ในแผน (')}{plItems.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{plItems.map(i => <DowntimeRow key={i.id} item={i} />)}</div>
                </div>
              )}
            </div>
          </CollapseCard>
        );
      })}

      {editing && (
        <div className="overlay" style={{ zIndex: 2000 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,440px)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20, color: 'var(--text)' }}>{editing === 'new' ? tr('+ เพิ่มประเภท Downtime') : tr('แก้ไขประเภท')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={tr('ชื่อไทย *')}><input value={form.name_th} onChange={e => setForm(f => ({ ...f, name_th: e.target.value }))} style={inputStyle} /></Field>
              <Field label={tr('ชื่ออังกฤษ')}><input value={form.name_en} onChange={e => setForm(f => ({ ...f, name_en: e.target.value }))} style={inputStyle} /></Field>
              <Field label={tr('กระบวนการ')}>
                <select value={form.process_type} onChange={e => setForm(f => ({ ...f, process_type: e.target.value }))} style={inputStyle}>
                  {activeProcessTypes().map(pt => <option key={pt.key} value={pt.key}>{`${pt.icon || ''} ${pt.label}`.trim()}</option>)}
                  <option value="common">{tr('Common (ทุกกระบวนการ)')}</option>
                </select>
              </Field>
              <Field label={tr('หมวดหมู่ (ใช้คิด OEE)')}>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={inputStyle}>
                  <option value="unplanned">{tr('นอกแผน (Unplanned)')}</option>
                  <option value="planned">{tr('ในแผน (Planned)')}</option>
                </select>
              </Field>
              {/* 🧾 เพดานของ "หยุดตามแผน" — เกินเพดาน = นับเป็นนอกแผน (oee.js dtPlannedSplit · 16/11)
                  🔴 เพดานอยู่ในทะเบียน **ห้าม hardcode ในโค้ด** · ว่าง = ไม่มีเพดาน = พฤติกรรมเดิม */}
              {form.category === 'planned' && (
                <Field label={tr('เพดานนาทีต่อใบ (เกินกว่านี้นับเป็นนอกแผน)')}>
                  <input type="number" min="0" max="1440" inputMode="numeric"
                    value={form.planned_cap_min ?? ''}
                    onChange={e => setForm(f => ({ ...f, planned_cap_min: e.target.value }))}
                    placeholder={tr('ว่าง = ไม่มีเพดาน')} style={inputStyle} />
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 }}>
                    {tr('เช่น เปลี่ยนรุ่นมาตรฐาน 30 นาที — ใบที่ใช้ 60 นาที จะนับเป็นในแผน 30 + นอกแผน 30')}
                    <br />{tr('ว่างไว้ = ไม่จำกัด (ทั้งใบนับเป็นหยุดตามแผน เหมือนเดิม)')}
                  </div>
                </Field>
              )}
              {/* แกน Lean — แยกจาก category ที่ใช้คิด OEE โดยตั้งใจ (ดู src/utils/oee.js §6)
                  ตอบคนละคำถาม: "เวลาที่เสียไปเป็นความสูญเปล่าประเภทไหน แก้ด้วยเครื่องมืออะไร" */}
              <Field label={tr('6 Big Losses (TPM) — สำหรับวิเคราะห์ ไม่กระทบ OEE')}>
                <select value={form.six_big_loss} onChange={e => setForm(f => ({ ...f, six_big_loss: e.target.value }))} style={inputStyle}>
                  <option value="">{tr('— ยังไม่จัดหมวด —')}</option>
                  {SIX_BIG_LOSSES.map(l => <option key={l.key} value={l.key}>{l.icon} {tr(l.label)} {tr('(กระทบ')} {l.oee})</option>)}
                </select>
              </Field>
              <Field label={tr('8 Wastes (Lean) — สำหรับวิเคราะห์ ไม่กระทบ OEE')}>
                <select value={form.waste_type} onChange={e => setForm(f => ({ ...f, waste_type: e.target.value }))} style={inputStyle}>
                  <option value="">{tr('— ยังไม่จัดหมวด —')}</option>
                  {EIGHT_WASTES.map(w => <option key={w.key} value={w.key}>{w.icon} {tr(w.label)}</option>)}
                </select>
              </Field>
              <Field label={tr('เกิดกับเครื่องประเภทไหน (กรองช่องเลือกเครื่องตอนลง Downtime · ไม่ติ๊ก = ทุกเครื่อง)')}>
                {/* ชนิดอุปกรณ์ (แม่พิมพ์/จิ๊ก/…) — OR กับประเภทเครื่องด้านล่าง · แม่พิมพ์ส่วนใหญ่ไม่มีประเภทเครื่อง ต้องติ๊กที่นี่ */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginBottom: 6 }}>
                  {EQUIPMENT_KINDS.map(k => {
                    const on = (form.equipment_kinds || []).includes(k.key);
                    return (
                      <label key={k.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--text)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={on} onChange={() => setForm(f => {
                          const cur = f.equipment_kinds || [];
                          return { ...f, equipment_kinds: on ? cur.filter(x => x !== k.key) : [...cur, k.key] };
                        })} />
                        {k.icon} {tr(k.label)} {tr('(ทั้งชนิด)')}
                      </label>
                    );
                  })}
                </div>
                {mtypes.err ? <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('โหลดทะเบียนประเภทเครื่องไม่สำเร็จ (')}{mtypes.err}) — {tr("ค่าที่ติ๊กไว้เดิมจะไม่ถูกแก้")}</div> : (
                  <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--ctl-r)', padding: '6px 8px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 10px' }}>
                    {mtypes.rows.filter(t => t.is_active !== false || (form.machine_type_ids || []).includes(t.id)).map(t => {
                      const on = (form.machine_type_ids || []).includes(t.id);
                      return (
                        <label key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text)', cursor: 'pointer' }}>
                          <input type="checkbox" checked={on} onChange={() => setForm(f => {
                            const cur = f.machine_type_ids || [];
                            return { ...f, machine_type_ids: on ? cur.filter(x => x !== t.id) : [...cur, t.id] };
                          })} />
                          {tr(t.label)}
                        </label>
                      );
                    })}
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
                  {(form.machine_type_ids || []).length + (form.equipment_kinds || []).length
                    ? `${tr("ติ๊ก")} ${(form.equipment_kinds || []).length} ${tr("ชนิด")} + ${(form.machine_type_ids || []).length} ${tr("ประเภทเครื่อง (เข้าข้อใดข้อหนึ่ง = ขึ้นในลิสต์")})`
                    : tr("ไม่ติ๊ก = เกิดได้กับทุกเครื่อง (เช่น Sensor / ระบบลม)")}
                </div>
              </Field>
              {/* 🔧 ธง "เครื่องเสียที่ช่างรับผิดชอบไหม" (13/11 · คำสั่ง user "ติดธงในทะเบียนประเภท downtime")
                  🔴 3 สถานะ ห้ามยุบเหลือ 2 — "ยังไม่ระบุ" ≠ "ไม่ใช่ของช่าง"
                  🔴 **คนละแกนกับ `category`/`six_big_loss`/`equipment_kinds`** บนตารางเดียวกัน ห้ามเอามาแทนกัน
                  🔴 ธงนี้ **ไม่แตะเลข KPI ที่ส่งกลุ่ม** (ยังนับไลน์หยุดเต็มเหมือนเดิม) ให้อีกมุมคู่กันเท่านั้น */}
              <Field label={tr('เป็นเครื่องเสียที่ช่างรับผิดชอบไหม')}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {MB_FLAGS.map(fl => {
                    const on = (form.mb_flag || 'unset') === fl.key;
                    return (
                      <button key={fl.key} type="button" onClick={() => setForm(f => ({ ...f, mb_flag: fl.key }))}
                        title={tr(fl.hint)}
                        style={{ fontSize: 12, fontWeight: 700, padding: '5px 11px', cursor: 'pointer',
                                 borderRadius: 'var(--ctl-r)', border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`,
                                 background: on ? 'var(--accent-dim)' : 'var(--card)',
                                 color: on ? 'var(--accent-ink)' : 'var(--text2)' }}>
                        {tr(fl.label)}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.6 }}>
                  {tr(mbFlagMeta(form.mb_flag || 'unset').hint)}
                  <div>{tr('ใช้แยกมุมมองใน KPI ช่างเท่านั้น — ไม่กระทบ Machine Break Down / MTBF / MTTR ที่ส่งกลุ่ม')}</div>
                </div>
              </Field>
              {/* 🔔 นโยบาย QA (04/12 · คำสั่ง user) — 4 สถานะห้ามยุบ · "ยังไม่ระบุ" ≠ "ไม่เกี่ยว QA"
                  เจ้าของกฎ src/utils/dtQaPolicy.js · เฟส 1 = แค่ตั้งค่า (แจ้งเตือน/ล็อกปิด ยังไม่ทำงาน) */}
              <Field label={tr('นโยบาย QA เมื่อลงดาวไทม์ประเภทนี้')}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {QA_POLICIES.map(qp => {
                    const on = (form.qa_flag || 'unset') === qp.key;
                    return (
                      <button key={qp.key} type="button" onClick={() => setForm(f => ({ ...f, qa_flag: qp.key }))}
                        title={tr(qp.hint)}
                        style={{ fontSize: 12, fontWeight: 700, padding: '5px 11px', cursor: 'pointer',
                                 borderRadius: 'var(--ctl-r)', border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`,
                                 background: on ? 'var(--accent-dim)' : 'var(--card)',
                                 color: on ? 'var(--accent-ink)' : 'var(--text2)' }}>
                        {qp.icon} {tr(qp.label)}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.6 }}>
                  {tr(qaPolicyMeta(form.qa_flag || 'unset').hint)}
                  <div>{tr('ตอนนี้เป็นการตั้งค่าล่วงหน้า — การแจ้ง QA และการล็อกปิดดาวไทม์ยังไม่เปิดใช้')}</div>
                </div>
              </Field>
              <Field label={tr('สี')}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))}
                    style={{ width: 44, height: 36, borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', cursor: 'pointer', background: 'none' }} />
                  <input value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} placeholder="var(--red)" style={{ ...inputStyle, flex: 1 }} />
                </div>
              </Field>
              <Field label={tr('ลำดับ')}>
                <input type="number" min="0" value={form.sort_order} onChange={e => setForm(f => ({ ...f, sort_order: parseInt(e.target.value) || 0 }))} style={inputStyle} />
              </Field>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
              <button onClick={handleSave} disabled={saving} style={{ ...saveBtnStyle, opacity: saving ? 0.6 : 1 }}>{saving ? '...' : tr('บันทึก')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
