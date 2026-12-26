/* 📋 ป๊อปอัป "อุปกรณ์ที่ยังตั้งค่าไม่ครบ" ของจอตั้งค่าจุดตรวจ (2026-12-25)
   จอตั้งค่า = หน้าจัดการข้อมูล ไม่มีคอลัมน์/ตัวกรองสถานะ (UI §6.73) ⇒ ตัวกรอง ไม่มีจุดตรวจ · ยังไม่ลงทะเบียน AM ·
   ไลน์นอกทะเบียน ที่เคยอยู่บนหน้า ย้ายมาอยู่ที่นี่ เปิดจากเมนู ⋯ · กติกาตัดสินสถานะอยู่ `utils/pmEquipList.js` ที่เดียว */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/Modal';
import Segmented from '../../components/Segmented';
import RowFold from '../../components/RowFold';
import { RegTable, regTd, regTh } from '../../components/RegistryTable';
import { EQUIP_STATUS_META, filterEquipRows } from '../../utils/pmEquipList';
import { tr } from '../../utils/i18n';

/**
 * @param rows     แถวจาก PMSetup พร้อม `status` (equipStatusOf)
 * @param checksAm ทีมนี้ต้องลงทะเบียน AM ไหม (และอ่านทะเบียนสำเร็จ)
 * @param onOpen   (jig) => เปิดฟอร์มแก้ไข · ไม่ส่ง = ดูอย่างเดียว
 */
export function EquipmentTodo({ rows, checksAm, onOpen, onClose }) {
  const lists = useMemo(() => {
    const of = (status) => filterEquipRows(rows, { status }).rows;
    return { no_cp: of('no_cp'), am_pending: of('am_pending'), no_line: of('no_line') };
  }, [rows]);
  const options = [
    { value: 'no_cp', label: `${tr('ไม่มีจุดตรวจ')} (${lists.no_cp.length})` },
    ...(checksAm ? [{ value: 'am_pending', label: `${tr('ยังไม่ลงทะเบียน AM')} (${lists.am_pending.length})` }] : []),
    { value: 'no_line', label: `${tr('ไลน์นอกทะเบียน')} (${lists.no_line.length})` },
  ];
  const [view, setView] = useState(() => options.find(o => lists[o.value].length)?.value || 'no_cp');
  const shown = lists[view];
  return (
    <Modal title={tr('อุปกรณ์ที่ยังตั้งค่าไม่ครบ')} width={560} onClose={onClose}
      footer={<button type="button" className="pg-btn" onClick={onClose}>{tr('ปิด')}</button>}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <Segmented value={view} onChange={setView} options={options} />
        {view === 'am_pending' && <Link to="/daily-checker?tab=pm" style={{ color: 'var(--accent)', fontSize: 12.5 }}>{tr('ไปลงทะเบียน')}</Link>}
      </div>
      {!shown.length ? <div style={{ fontSize: 13, color: 'var(--muted)', padding: 12 }}>{tr('ไม่มีรายการ')}</div> : (
        <RegTable sortable minWidth={0}>
          <thead><tr><th style={regTh}>No.</th><th style={regTh}>{tr('อุปกรณ์')}</th><th style={regTh}>{tr('ไลน์')}</th></tr></thead>
          <tbody>
            <RowFold rows={shown} max={50} unit={tr('รายการ')} colSpan={3}>{({ jig, status }) => {
              const open = onOpen ? () => onOpen(jig) : undefined;
              return (
                <tr key={jig.id} tabIndex={open ? 0 : undefined} style={{ cursor: open ? 'pointer' : 'default' }}
                  data-tip={status ? tr(EQUIP_STATUS_META[status].label) : undefined}
                  onClick={open} onKeyDown={open && (e => { if (e.key === 'Enter') open(); })}>
                  <td style={regTd}>{jig.jig_no || jig.machine_no || '—'}</td>
                  <td className="tbl-grow" style={{ ...regTd, width: '55%', fontWeight: 700 }}>{jig.name}</td>
                  <td className="tbl-grow" style={{ ...regTd, width: '30%' }}>{jig.line_name || '—'}</td>
                </tr>
              );
            }}</RowFold>
          </tbody>
        </RegTable>
      )}
    </Modal>
  );
}
