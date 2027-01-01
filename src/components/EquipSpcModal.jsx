/* 📈 หน้าต่างกราฟ SPC ของข้อเดียว — เปิดจากปุ่ม 📈 ในใบตรวจ AM/PM (26/11)
   เปิดในที่เดิม (ไม่พาไปหน้าอื่น) ⇒ พนักงาน AM ที่ไม่มีสิทธิ์เข้า PM hub ก็ดูกราฟข้อที่ตัวเองตรวจได้
   📄 docs/modules/equipment-spc.md */
import { useEffect, useState } from 'react'
import { tr } from '../utils/i18n'
import { loadSpcSeries } from '../lib/equipSpcLoad'
import { equipSpc } from '../utils/equipSpc'
import EquipSpcChart from './EquipSpcChart'
import Icon from './Icon'
import Modal from './Modal'

export default function EquipSpcModal({ cp, jigName = '', onClose }) {
  const [st, setSt] = useState({ id: null, loading: true, rows: [], err: '' })
  useEffect(() => {
    let alive = true
    setSt({ id: cp?.id, loading: true, rows: [], err: '' })
    loadSpcSeries(cp).then(r => { if (alive) setSt({ id: cp?.id, loading: false, rows: r.rows || [], err: r.ok ? '' : (r.error || 'error') }) })
    return () => { alive = false }
  }, [cp?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = st.id === cp?.id && !st.loading
  return (
    <Modal title={<><Icon glyph="📈" size="1em" /> SPC · {cp?.name}</>} sub={<>{jigName}{jigName ? ' · ' : ''}{tr('ย้อนหลัง 180 วัน')}</>} width={820} z={3200} closeOnBackdrop onClose={onClose}>
        {!ready
          ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>
          : st.err
            ? <div style={{ padding: 20, color: 'var(--amber)', fontSize: 13 }}>⚠ {tr('อ่านค่าวัดไม่สำเร็จ')} ({st.err})</div>
            : <EquipSpcChart cp={cp} result={equipSpc(cp, st.rows)} />}
    </Modal>
  )
}
