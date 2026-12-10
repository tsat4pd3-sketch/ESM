/* 📦 ShimRecordSection ของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import NoticeBar from '../../components/NoticeBar';
import { tr } from '../../utils/i18n';
import { pointDueStatus, shimStack, deriveShimAction } from '../../utils/fixturePoints';
import { S, SHIM_PIN_COLOR } from './shared';
import Icon from '../../components/Icon';

/* 🔩 แถวกรอกค่าชิม (Shim Record) — ชิ้นเดียวใช้ร่วม ใบเดี่ยว + ใบรวมสถานี AM (26/11 แยกออกมาจากใบเดี่ยว ไม่เปลี่ยนหน้าตา)
   points = ทุกจุดของเครื่อง (นับหัว/ถึงรอบ) · shown = จุดที่โชว์แถว · pinnedIds = จุดที่ปักบนรูปแล้ว */
export function ShimRecordSection({ points, shown, shimKinds, shimVals, setShimVals, canShim, pinnedIds, rowRefs, scrollMarginTop = 0, readOnlyNote = null }) {
  const kindOf = (code) => shimKinds.find(k => k.code === code) || { icon: '🔩', label: code || '—' }
  const dueN = points.filter(pt => pointDueStatus(pt, { currentShot: null }).due).length
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ padding: '7px 12px', borderRadius: 'var(--r-md)', marginBottom: 8, background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', fontSize: 12.5, fontWeight: 800, color: SHIM_PIN_COLOR }}>
        {tr("จุดชิม")} (Shim Record) · {points.length} {tr('จุด')}{dueN ? <span style={{ color: 'var(--red)' }}> {tr('· ถึงรอบ')} {dueN}</span> : null}
        <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)', marginTop: 2 }}>
          {tr("วัดค่าชิมรวมตอนนี้แล้วกรอกเป็น mm — บันทึกพร้อมใบตรวจนี้ลงประวัติชิมของจุด (ไม่บังคับ · จุดที่ไม่กรอก = ไม่แตะ")})
          {pinnedIds.size < points.length && <span> · {points.length - pinnedIds.size} {tr('จุดยังไม่ปักบนรูป — ปักที่ /fixture แท็บทะเบียนจุด')}</span>}
        </div>
      </div>
      {!canShim && (
        <NoticeBar tone="warn" style={{ marginBottom: 8 }}>
          {readOnlyNote || <>{tr("บัญชีนี้ดูค่าชิมได้แต่บันทึกไม่ได้ — ต้องมีสิทธิ์ fixture_shim:record (admin เปิดให้ที่")} /permissions)</>}
        </NoticeBar>
      )}
      {shown.map(pt => {
        const st = shimStack(pt)
        const due = pointDueStatus(pt, { currentShot: null })
        const v = shimVals[pt.id] ?? { mm: '', note: '' }
        const mm = v.mm === '' ? null : Number(v.mm)
        const act = deriveShimAction(pt.current_shim_mm, mm)
        const pinned = pinnedIds.has(pt.id)
        const overMax = mm != null && pt.max_shim_mm != null && mm > Number(pt.max_shim_mm)
        const k = kindOf(pt.kind_code)
        return (
          <div key={pt.id} ref={el => { rowRefs.current[`shim:${pt.id}`] = el }}
            style={{ ...S.cpRow(null), borderColor: overMax ? 'var(--red)' : mm != null ? SHIM_PIN_COLOR : 'var(--border)', scrollMarginTop }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ minWidth: 22, height: 18, padding: '0 5px', borderRadius: 'var(--r-md)', background: pinned ? SHIM_PIN_COLOR : 'var(--border2)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} title={pinned ? tr('ปักบนรูปแล้ว') : tr('ยังไม่ปักบนรูป')}>{pt.point_no}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}><Icon glyph={k.icon} size="1em" /> {tr(k.label)}{pt.name ? <span style={{ fontWeight: 500, color: 'var(--muted)' }}> · {pt.name}</span> : null}</span>
              <span style={{ fontSize: 11.5, color: 'var(--muted)', marginLeft: 'auto' }}>
                {tr("ชิมรวม")} <b style={{ color: st.level === 'over' ? 'var(--red)' : st.level === 'warn' ? 'var(--amber)' : 'var(--text)' }}>{st.current ?? '—'}</b> {tr('/ เพดาน')} {pt.max_shim_mm ?? tr("ไม่ตั้ง")} mm
                {due.level !== 'unset' && <span style={{ marginLeft: 8, color: due.due ? 'var(--red)' : due.level === 'soon' ? 'var(--amber)' : 'var(--muted)' }}>· {due.text}</span>}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 6 }}>
                {tr('ค่าชิมรวมที่วัดได้')}
                <input type="number" step="0.01" inputMode="decimal" value={v.mm} disabled={!canShim} placeholder="mm"
                  onChange={e => setShimVals(prev => ({ ...prev, [pt.id]: { ...v, mm: e.target.value } }))}
                  style={{ width: 84, textAlign: 'center', fontFamily: 'monospace' }} />
                <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>mm</span>
              </label>
              <input value={v.note} disabled={!canShim} placeholder={tr('หมายเหตุ (แผ่นที่ซ้อน/เหตุผล)')}
                onChange={e => setShimVals(prev => ({ ...prev, [pt.id]: { ...v, note: e.target.value } }))}
                style={{ flex: '1 1 160px', minWidth: 120 }} />
              {mm != null && (
                <span style={{ fontSize: 11.5, fontWeight: 700, color: overMax ? 'var(--red)' : SHIM_PIN_COLOR }}>
                  {act === 'check' ? tr("→ ยืนยันเท่าเดิม") : act === 'add' ? `→ ${tr("เพิ่ม")} +${(mm - Number(pt.current_shim_mm)).toFixed(2)} mm` : `→ ${tr("ลด")} ${(mm - Number(pt.current_shim_mm)).toFixed(2)} mm`}
                  {overMax && tr(" · เกินเพดาน — ควรเปิดใบซ่อมเปลี่ยนชิ้นส่วน")}
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
