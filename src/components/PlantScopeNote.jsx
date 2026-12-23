/* 🏭 แถบบอก "แผงนี้กำลังดูโรงงานไหน" — ใช้คู่กับ plantScope() (utils/orgUpper.js · 23/12)
 * ยังไม่เลือกโรงงาน = บอกให้เลือกก่อน (ไม่ปนข้ามโรงงาน) · เลือกแล้ว = บอกว่าซ่อนของโรงงานอื่นกี่รายการ
 * 🔴 กรองแล้วต้องเขียนบนจอว่าซ่อนกี่รายการ (กฎความซื่อสัตย์ของจอ) — ห้ามกรองเงียบ */
import { tr } from '../utils/i18n';

const box = { fontSize: 12, color: 'var(--muted)', padding: '10px 12px', background: 'var(--bg3-surf)',
  border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)' };

export default function PlantScopeNote({ scope, hidden = 0 }) {
  if (!scope || scope.mode === 'all') return null;
  if (scope.mode === 'plant') {
    if (!hidden) return null;
    return (
      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
        {tr('เฉพาะโรงงาน')} <b>{scope.node?.name}</b> · {tr('ซ่อนของโรงงานอื่น')} {hidden} {tr('รายการ')}
      </div>
    );
  }
  return (
    <div style={box}>
      {scope.mode === 'upper'
        ? <>{tr('กำลังเลือก')} <b>{scope.node?.name}</b> {tr('(ชั้นเหนือโรงงาน) — คลิกโรงงานในผังด้านบนเพื่อดูรายการของโรงงานนั้น')}</>
        : tr('คลิกโรงงานในผังด้านบนก่อน — รายการแยกตามโรงงาน ไม่โชว์ปนกันข้ามโรงงาน')}
      {hidden > 0 && <> · {tr('มีทั้งหมด')} {hidden} {tr('รายการ')}</>}
    </div>
  );
}
