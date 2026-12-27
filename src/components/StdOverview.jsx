/* 📊 StdOverview — หน้า "ภาพรวม" ของหน่วยงานหนึ่งตาม ui-standard §4 (2026-12-24)
   = การ์ดตัวเลข + ตารางรายการที่ต้องดูแล · **ดูอย่างเดียว** ห้ามมีช่องกรอก/ปุ่มบันทึก (มีได้แค่ปุ่มพาไปหน้าทำรายการ)
   หน้าทำรายการ (ทะเบียน/บันทึก) อยู่คนละแท็บ และห้ามมีการ์ดสรุปซ้ำ

   `label` ส่งเป็นภาษาไทยดิบ แปลที่นี่ (ด่าน i18n-map-label-at-declaration)
   <StdOverview tiles={[{ label, value, unit, note, tone, title }]} heading={tr('…')}> ตาราง </StdOverview> */
import KpiTile from './KpiTile';
import { tr } from '../utils/i18n';

export default function StdOverview({ tiles, heading, children }) {
  return (
    <>
      <div className="std-tiles">{tiles.map(t => <KpiTile key={t.label} {...t} label={tr(t.label)} />)}</div>
      {heading && <h2 className="std-overview-h">{heading}</h2>}
      {children}
    </>
  );
}
