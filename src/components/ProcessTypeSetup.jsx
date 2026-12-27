import { useState, useEffect, useCallback } from 'react';
import { supabaseDR } from '../supabaseClient';
import { can } from '../utils/permissions';
import { loadProcessTypes } from '../utils/processTypes';
import { toast } from './Toast';
import EmojiPicker from './EmojiPicker';
import { pickUnusedColor } from '../utils/colorPick';
import { DeleteButton } from './IconButton';
import { loadProcessTypeRefs, processTypeBlockMessage } from '../utils/processTypeRefs';
import { tr } from '../utils/i18n';
import InfoMore from './InfoMore';   // ⓘ คำอธิบายพับ (UI §6.10)
import { askConfirm } from '../utils/askConfirm';
import Icon from './Icon';
import { usePageTools } from './Page';
import useRowPick from './RowPick';
import OpenCloseFilter from './OpenCloseFilter';
import BusyButton from './BusyButton';
import Field, { useFieldCheck } from './Field';

const PT_RULES = { label: { required: true } };
const slug = (t) => String(t || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/* ── ProcessTypeSetup — ตัวจัดการ master กระบวนการผลิต (process_types, DR) ─────────────
   component เดียว ใช้ได้หลายจุด (Daily Report ⚙️ + หน้า /process-setup ในหมวดตั้งค่าฯ)
   process_type เป็น master กลาง — แก้ที่นี่แล้วทุกจุดที่ tag เครื่อง/สินค้า/ประเภท DT ใช้ทันที
   (ห้าม hardcode รายชื่อกระบวนการที่อื่น อ่านผ่าน src/utils/processTypes.js เสมอ)
*/
const inputStyle = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box',
};
const saveBtnStyle = { background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const cancelBtnStyle = { background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer' };
export default function ProcessTypeSetup({ role }) {
  const canEdit = can('daily_report', 'setup', role);
  const [items, setItems] = useState([]);
  const [closed, setClosed] = useState(false);   // 🔀 กรองแค่ เปิด/ปิด (UI §6.73)
  const [editing, setEditing] = useState(null); // 'new' | key
  const [busyKey, setBusyKey] = useState(null);  // กำลังนับการใช้งานของแถวนี้อยู่
  const [form, setForm] = useState(null);
  /* key ใหม่ = ที่กรอก หรือสร้างจากชื่อ — ชื่อไทยล้วนสร้างไม่ได้ ต้องกรอกเอง · ห้ามซ้ำ (upsert จะทับของเดิม) */
  const keyCross = useCallback((v) => {
    if (editing !== 'new' || !v.label?.trim()) return {};
    const key = slug(v.key) || slug(v.label);
    if (!key) return { key: { level: 'error', msg: tr("กรอก key ภาษาอังกฤษ (เช่น laser_cutting)") } };
    return items.some(i => i.key === key) ? { key: { level: 'error', msg: `key "${key}" ${tr("มีอยู่แล้ว")}` } } : {};
  }, [editing, items]);
  const fc = useFieldCheck(editing ? form : null, PT_RULES, keyCross);
  const [saving, setSaving] = useState(false);

  const load = async () => setItems([...await loadProcessTypes(true)]);
  useEffect(() => { load(); }, []);

  const openEdit = (item) => {
    setEditing(item ? item.key : 'new');
    // สร้างใหม่ default สีที่ยังไม่ซ้ำกับกระบวนการที่มี (ผู้ใช้เปลี่ยนทับได้)
    setForm(item ? { ...item } : { key: '', label: '', icon: '🏭', color: pickUnusedColor(items.map(i => i.color)), sort_order: items.length + 1, is_active: true });
  };
  const handleSave = async () => {
    if (!fc.attempt()) return;
    const key = editing === 'new' ? (slug(form.key) || slug(form.label)) : form.key;
    setSaving(true);
    const { error } = await supabaseDR.from('process_types').upsert({
      key, label: form.label.trim(), icon: form.icon || null, color: form.color || null,
      sort_order: Number(form.sort_order) || 0, is_active: !!form.is_active,
    }, { onConflict: 'key' });
    setSaving(false);
    if (error) { toast.error((tr('บันทึกไม่สำเร็จ') + ': ') + error.message + (' (' + tr('ยัง apply migration process_types ไม่ครบ') + '?)')); return; }
    toast.success(tr("บันทึกกระบวนการแล้ว — มีผลทุกจุดที่ใช้ทันที"));
    setEditing(null); load();
  };
  /* 🔴 fail-closed ก่อนลบ (QC audit 2026-10-06) — `process_types.key` จับคู่ด้วย**ข้อความ ไม่ผูก FK**
     เดิมมีแค่ข้อความเตือนใน confirm แล้วลบให้เลย โดย**ไม่เคยนับปลายทาง** ⇒ ค่าที่ tag ไว้กำพร้าเงียบ
     ที่อันตรายสุด = `break_policies.process_type` (สูตรเวลาพัก) ⇒ นับพักผิด ⇒ %A/%P ของกะนั้นเพี้ยน
     กฎ: CLAUDE.md §Database Schema *"นับไม่ครบ = ห้ามลบ (fail-closed)"* · ตัวนับ `utils/processTypeRefs.js` */
  const handleDelete = async (it) => {
    setBusyKey(it.key);
    const refs = await loadProcessTypeRefs(supabaseDR, it.key);
    setBusyKey(null);
    const block = processTypeBlockMessage(it.label || it.key, refs);
    if (block) { toast.error(block); return; }
    if (!await askConfirm(`${tr("ลบกระบวนการ")} "${it.label}"?\n${tr("ตรวจแล้วไม่มีเครื่องจักร/สินค้า/สูตรพัก/ขั้นตอน ที่ tag ค่านี้อยู่")}`)) return;
    const { error } = await supabaseDR.from('process_types').delete().eq('key', it.key);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("ลบแล้ว")); load();
  };

  const shown = items.filter(it => (it.is_active === false) === closed);
  const pick = useRowPick(shown, it => it.key);
  const hosted = usePageTools(canEdit ? [
    { key: 'add', label: 'เพิ่มกระบวนการ', onClick: () => openEdit() },
    pick.tool('edit', it => openEdit(it)),
    pick.tool('delete', it => handleDelete(it), { disabled: busyKey != null, why: 'กำลังตรวจว่ามีอะไรใช้กระบวนการนี้อยู่…' }),
  ].filter(Boolean) : null);
  const byPick = hosted && pick.on;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <OpenCloseFilter closed={closed} onChange={setClosed} />
        {canEdit && !hosted && <button onClick={() => openEdit()} style={saveBtnStyle}>{tr('+ เพิ่มกระบวนการ')}</button>}
      </div>
      <InfoMore label={tr('กระบวนการที่ตั้งไว้ที่นี่ใช้ที่ไหนบ้าง')} id="pts-usage" size={12} style={{ marginBottom: 16 }}>
        {tr("กระบวนการที่ตั้งไว้ที่นี่ถูกใช้ร่วมกันทั้งระบบ: tag เครื่องจักร (ตั้งค่าผังไลน์) · สินค้า (Product Master) · ประเภท Downtime/งานเสีย/นโยบายพัก — ไลน์เห็นประเภทตามกระบวนการของเครื่อง/สินค้าที่มีจริงในไลน์")}
      </InfoMore>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {shown.map(it => (
          <div key={it.key} {...(canEdit && byPick ? pick.row(it, openEdit) : null)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
            <span style={{ fontSize: 20 }}>{it.icon || <><Icon glyph="🏭" size="1em" /></>}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: it.color || 'var(--text)' }}>{tr(it.label)}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 8, fontFamily: 'monospace' }}>{it.key}</span>
            </div>
            {canEdit && !byPick && <>
              <button onClick={() => openEdit(it)} className="tbtn" style={{ ...cancelBtnStyle, padding: '5px 12px' }}><Icon glyph="✏️" size="1em" /></button>
              {/* ตรวจปลายทางก่อนลบเสมอ (fail-closed) — ระหว่างนับ ปิดปุ่มไว้ไม่ให้กดซ้ำ */}
              <DeleteButton onClick={() => handleDelete(it)} disabled={busyKey === it.key}
                title={busyKey === it.key ? tr('กำลังตรวจว่ามีอะไรใช้กระบวนการนี้อยู่…') : tr('ลบกระบวนการนี้ (ตรวจการใช้งานก่อนเสมอ)')} />
            </>}
          </div>
        ))}
      </div>

      {editing && form && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
          <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 18, width: 'min(96vw, 560px)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 12 }}>{editing === 'new' ? <><Icon glyph="➕" size="1em" /> {tr("เพิ่มกระบวนการ")}</> : `${tr("แก้ไข")} ${form.label}`}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                <Field label={tr('ชื่อกระบวนการ')} fc={fc} name="label">
                  <input value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder={tr('เช่น Laser Cutting')} style={inputStyle} />
                </Field>
                <Field label={tr('ไอคอน (emoji)')}>
                  <EmojiPicker value={form.icon || ''} onChange={v => setForm(f => ({ ...f, icon: v }))} style={inputStyle} />
                </Field>
              </div>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
                <Field fc={fc} name="key" label={editing === 'new' ? tr('key (อังกฤษ — เว้นว่าง = สร้างจากชื่อ)') : tr('key (แก้ไม่ได้ — ผูกกับข้อมูลที่ tag แล้ว)')}>
                  <input value={form.key || ''} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} disabled={editing !== 'new'}
                    placeholder="laser_cutting" style={{ ...inputStyle, fontFamily: 'monospace', opacity: editing !== 'new' ? 0.55 : 1 }} />
                </Field>
                <Field label={tr('สี')}>
                  <input type="color" value={form.color || '#8b5cf6'} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} style={{ ...inputStyle, padding: 2, height: 34 }} />
                </Field>
                <Field label={tr('ลำดับ')}>
                  <input type="number" value={form.sort_order} onChange={e => setForm(f => ({ ...f, sort_order: e.target.value }))} style={inputStyle} />
                </Field>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text)' }}>
                <input type="checkbox" checked={form.is_active !== false} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} style={{ width: 'auto' }} />
                {tr('ใช้งานอยู่')}
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button onClick={() => setEditing(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
                <BusyButton bare onClick={handleSave} busy={saving} style={saveBtnStyle}><><Icon glyph="💾" size="1em" /> {tr('บันทึก')}</></BusyButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
