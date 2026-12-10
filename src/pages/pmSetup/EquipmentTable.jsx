/* 📦 EquipmentTable ของหน้า /pm-setup (แยกจาก `src/pages/PMSetup.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { EQUIP_TYPE_LABEL } from '../../lib/pmSchedule';
import { EQUIP_STATUS_META } from '../../utils/pmEquipList';
import { tr } from '../../utils/i18n';
import { S, getPublicUrl } from './shared';
import Icon from '../../components/Icon';

// ─── EquipmentTable ───────────────────────────────────────────────────────────
/* 🗂️ อุปกรณ์ 1 ตัว = 1 บรรทัด จัดกลุ่มตามไลน์ (13/10 · UI §6.25 — JIG MTN 106 ตัว การ์ดเลื่อนหาไม่เจอ)
   แถวกดได้ = เปิดแก้ไข (เฉพาะคนมีสิทธิ์ตั้งค่า) · รูปเล็กโหลดแบบ lazy */
export function EquipmentTable({ groups, canSetup, onEdit, onDelete }) {
  const typeColor = { jig: '#3dd65c', die: '#4d9fff', machine: '#f59a3f', fixture: '#9b8de8', tool: 'var(--red)' }
  const cols = canSetup ? 8 : 7   // ต้องเท่าจำนวน <th> — ขาด 1 = แถบหัวกลุ่มไลน์ไม่เต็มแถว
  return (
    <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflow: 'auto', maxHeight: 'calc(100vh - 230px)' }}>
      <table className="rec-list" style={{ minWidth: 760 }}>
        <thead><tr>
          <th style={{ width: 44 }} aria-label={tr('รูป')}></th><th>{tr('อุปกรณ์')}</th><th>No.</th><th>{tr('ชนิด')}</th><th>{tr('เครื่อง')}</th>
          <th style={{ textAlign: 'right' }}>{tr('จุดตรวจ')}</th><th>{tr('สถานะ')}</th>{canSetup && <th aria-label={tr('คำสั่ง')}></th>}
        </tr></thead>
        <tbody>
          {groups.map(g => (
            <Fragment key={g.key}>
              <tr style={{ cursor: 'default' }}>
                <td colSpan={cols} style={{ background: 'var(--bg3)', fontWeight: 800, fontSize: 12.5, color: g.known ? 'var(--accent)' : 'var(--muted)' }}>
                  {tr(g.label)}{g.section ? <span style={{ color: 'var(--muted)', fontWeight: 600 }}> · {g.section}</span> : null}
                  <span style={{ color: 'var(--muted)', fontWeight: 600 }}> ({g.rows.length})</span>
                  {!g.known && <span style={{ color: 'var(--muted)', fontWeight: 500 }}> {tr('— ไม่อยู่ในทะเบียนไลน์ (กรองตามไลน์ไม่ได้)')}</span>}
                </td>
              </tr>
              {g.rows.map(r => {
                const j = r.jig
                const img = getPublicUrl(j.image_path)
                const st = EQUIP_STATUS_META[r.status]
                return (
                  <tr key={j.id} tabIndex={canSetup ? 0 : undefined} style={canSetup ? undefined : { cursor: 'default' }}
                    onClick={canSetup ? () => onEdit(j) : undefined}
                    onKeyDown={canSetup ? e => { if (e.key === 'Enter') onEdit(j) } : undefined}>
                    <td style={{ padding: '4px 8px' }}>
                      <div style={{ width: 36, height: 36, borderRadius: 'var(--r-md)', background: 'var(--bg2)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, opacity: img ? 1 : 0.4 }}>
                        {img ? <img src={img} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <><Icon glyph="🔩" size="1em" /></>}
                      </div>
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--text)', maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={j.name}>{j.name}</td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text2)' }}>{j.jig_no || '–'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={S.tag(typeColor[j.equipment_type] ?? '#527855')}>{EQUIP_TYPE_LABEL[j.equipment_type] ?? j.equipment_type ?? '–'}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text2)' }}>
                      {j.machine_no || '–'}{j.machine_id && <span title={tr('เชื่อมกับ Machine Master')} style={{ color: 'var(--accent)', marginLeft: 4 }}><Icon glyph="🔗" size="1em" /></span>}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: r.cpCount ? 'var(--accent)' : 'var(--muted)' }}>
                      {r.cpCount}{r.hasPins && <span title={tr('ปักหมุดบนรูปแล้ว')} style={{ marginLeft: 4 }}><Icon glyph="📍" size="1em" /></span>}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12, fontWeight: 700, color: st?.color ?? 'var(--muted)' }}>
                      {st ? `${st.icon} ${tr(st.label)}` : tr("✓ พร้อม")}
                      {r.status === 'am_pending' && <> · <Link to="/daily-checker?tab=pm" onClick={e => e.stopPropagation()} style={{ color: st.color, textDecoration: 'underline' }}>{tr('ลงทะเบียน')}</Link></>}
                    </td>
                    {canSetup && (
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button onClick={e => { e.stopPropagation(); onEdit(j) }} style={S.btnSm('var(--accent)')}>{tr('แก้ไข')}</button>
                        <button className="tbtn" onClick={e => { e.stopPropagation(); onDelete(j) }} style={{ ...S.btnSm('var(--red)'), marginLeft: 6 }}>{tr('ลบ')}</button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
