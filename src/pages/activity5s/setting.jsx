/* ══ ♻️ 5S → Setting — ตาราง + ฟอร์มของแต่ละส่วน (ยกจากระบบ Core 27/11 · loop smf01) ══════════════════════════
   ส่วน: พื้นที่ (act02_area) · ทีม (act02_team) · หัวข้อตรวจ (act02_checklist) · แผนตรวจ (act02_audit_plan) · กลยุทธ์ = ของกลาง `useStrategySetting` (28/11 แทนเกณฑ์ผ่าน)
   · หน้า (Activity5s.jsx) ถือ state: แถวที่เลือก · ป๊อปอัป · ปี · คำค้น — ไฟล์นี้บอกว่าแต่ละส่วนมีคอลัมน์/ช่องอะไร
   · คนในทีม = เลือกจากทะเบียน employees (<PersonSelect> · 28/11) เก็บรหัส + ชื่อ snapshot (ไม่ผูก FK — แถวเก่าที่คนไม่อยู่ในทะเบียนยังอยู่ได้) */
import PersonSelect from '../../components/PersonSelect';
import LineSelect from '../../components/LineSelect';
import Modal from '../../components/Modal';
import useProductionLines from '../../utils/useProductionLines';
import useFitHeight from '../../utils/useFitHeight';
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import BusyButton from '../../components/BusyButton';
import SortTable from '../../components/SortTable';

/* ── ตาราง (คลิกแถว = เลือก · ดับเบิลคลิก = แก้ไข) ─────────────────────────────────────────── */

/* 29/11 (user "ตารางพื้นที่ด้านล่างว่าง ใช้งานไม่เต็มพื้นที่ · ทุกขนาดจอ"): กรอบตารางสูงถึงก้นจอ (useFitHeight) + แถวเติมท้าย
   ลากเส้นคอลัมน์ลงถึงก้นกรอบ (แถวข้อมูลสูง 1px = สูงตามเนื้อหา ⇒ ที่เหลือตกที่แถวเติม) · จอเตี้ยไม่พอ = ถอยไป maxHeight เดิม */
/* ตารางมาตรฐาน: ขนาด/ระยะ/พื้นหัว มาจากคลาส rec-list — เหลือแค่เส้นแบ่ง
   27/12 (ui-standard §5): กดเรียงได้ทุกหัวคอลัมน์ · ความกว้างคอลัมน์มาจากข้อมูลจริง ที่เหลือแบ่งตามสัดส่วน (ไม่ล็อก `width` รายคอลัมน์) ·
   รหัสใช้ฟอนต์เดียวกับช่องอื่น · `c.sort(row)` = ค่าที่ใช้เรียง เมื่อข้อความในช่องเรียงตรงๆ ไม่ได้ */
const thRec = { borderBottom: '1px solid var(--border)' };
const tdRec = { borderTop: '1px solid var(--border)' };

export function Table5s({ cfg, rows, ctx, selected, onSelect, onOpen, empty }) {
  const [ref, fitH] = useFitHeight(0, 200);
  return (
    <div ref={ref} className="table-sticky" style={{ overflow: 'auto', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', ...(fitH != null ? { height: fitH, maxHeight: 'none' } : { maxHeight: '66vh' }) }}>
      {/* 🗂️ 22/12 ตารางมาตรฐาน (UI §6.25 · คลาส rec-list) — คลิก = เลือก · ดับเบิลคลิก/Enter = เปิด · Space = เลือก (พฤติกรรมเมาส์เดิม) */}
      <SortTable className="m-cards rec-list" style={{ width: '100%', borderCollapse: 'collapse', height: fitH != null ? '100%' : undefined }}>
        <thead>
          <tr>{cfg.columns.map(c => <th key={c.key} style={thRec}>{tr(c.label)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const on = selected === r[cfg.key];
            return (
              <tr key={r[cfg.key]} tabIndex={0} aria-selected={on} onClick={() => onSelect(on ? null : r[cfg.key])} onDoubleClick={() => onOpen(r)}
                onKeyDown={e => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter') { e.preventDefault(); onOpen(r); }
                  else if (e.key === ' ') { e.preventDefault(); onSelect(on ? null : r[cfg.key]); }
                }}
                style={{ height: 1, cursor: 'pointer', background: on ? 'var(--bg2-surf)' : undefined, outline: on ? '1px solid var(--accent)' : undefined, opacity: r.status === 'Inactive' ? 0.55 : 1 }}>
                {cfg.columns.map(c => (
                  <td key={c.key} data-sort={c.sort?.(r)} style={{ ...tdRec, textAlign: c.align || 'left', fontVariantNumeric: c.mono ? 'tabular-nums' : undefined }}>
                    {c.render ? c.render(r, ctx) : (r[c.key] ?? '')}
                  </td>
                ))}
              </tr>
            );
          })}
          {rows.length === 0 && <tr style={{ height: 1, cursor: 'default' }}><td colSpan={cfg.columns.length} style={{ ...tdRec, color: 'var(--muted)', padding: 16 }}>{empty}</td></tr>}
          {fitH != null && rows.length > 0 && <tr aria-hidden="true" style={{ cursor: 'default' }}>{cfg.columns.map(c => <td key={c.key} style={{ borderTop: '1px solid var(--border)' }} />)}</tr>}
        </tbody>
      </SortTable>
    </div>
  );
}

/* ── ป๊อปอัปเพิ่ม / แก้ไข (ไม่ปิดเมื่อคลิกพื้นหลัง — มีช่องกรอก) ──────────────────────────── */
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };

function LineField({ value, onChange }) {
  const lines = useProductionLines();
  return <LineSelect lines={lines} value={value} onChange={onChange} includeSupport placeholder={tr('— ไม่ระบุไลน์ —')} style={inp} />;
}

export function FormModal({ cfg, mode, value, onChange, onSave, onClose, busy, areas = [] }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const shown = cfg.fields.filter(f => !f.showIf || f.showIf(value));
  return (
    <Modal title={mode === 'add' ? tr('เพิ่ม') : tr('แก้ไข')} width={560} busy={busy} onClose={onClose}
      footer={<>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <BusyButton bare className="pg-btn" onClick={onSave} busy={busy} busyLabel={tr('กำลังบันทึก…')} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{tr('บันทึก')}</BusyButton>
      </>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
          {shown.map(f => (
            <div key={f.key} style={f.wide ? { gridColumn: '1 / -1' } : undefined}>
              <label style={lab}>{tr(f.label)}{f.required ? ' *' : ''}</label>
              {f.type === 'select' ? (
                <select style={inp} value={value[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                  {!f.required && <option value="">-</option>}
                  {(typeof f.options === 'function' ? f.options(value) : f.options).map(o => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
                </select>
              ) : f.type === 'person' ? (
                /* 👤 เลือกจากทะเบียนพนักงาน (UI §5.1.2 picker กลาง) — เก็บรหัส + ชื่อ snapshot · คนเดิมที่ไม่อยู่ในทะเบียนยังโชว์ชื่อเดิม */
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* ชื่อคอลัมน์ปลายทางกำหนดได้ (codeKey/nameKey · ค่าเดิม = employee_code/employee_name) — ใช้ร่วมกับกิจกรรมอื่น เช่น เจ้าของงานในแผนงาน */}
                    <PersonSelect source="employees" allowFree={false} value={value[f.nameKey || 'employee_name'] || ''} disabled={mode === 'edit' && f.lockOnEdit}
                      onChange={(p) => onChange(v => ({ ...v, [f.codeKey || 'employee_code']: p.employee_code || '', [f.nameKey || 'employee_name']: p.employee_code ? p.name : '' }))} />
                  </div>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13, color: value[f.codeKey || 'employee_code'] ? 'var(--text)' : 'var(--muted)', minWidth: 64 }}>{value[f.codeKey || 'employee_code'] || '-'}</span>
                </div>
              ) : f.type === 'line' ? (
                /* 🏭 ไลน์ = picker กลาง (UI §5.1.2) · เก็บชื่อไลน์ · รวมหน่วยสนับสนุน (จุดติดตั้งอยู่ได้ทั้งไลน์ผลิต/โซนช่าง) */
                <LineField value={value[f.key] ?? ''} onChange={(v) => set(f.key, v)} />
              ) : f.type === 'area' ? (
                <select style={inp} value={value[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                  <option value="">-</option>
                  {areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
                </select>
              ) : f.type === 'month' ? (
                <select style={inp} value={value[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                  {monthsShort().map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
                </select>
              ) : (
                <input style={{ ...inp, fontFamily: f.key.endsWith('_code') ? 'monospace' : undefined }} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  value={value[f.key] ?? ''} disabled={mode === 'edit' && f.lockOnEdit} placeholder={f.placeholder ? tr(f.placeholder) : undefined}
                  onChange={e => set(f.key, e.target.value)} />
              )}
            </div>
          ))}
        </div>
    </Modal>
  );
}
