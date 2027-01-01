/* ══ 🗂️ RegistryTable — หน้าตาตาราง "ทะเบียนอุปกรณ์" ชุดเดียว (2026-12-14 · คำสั่ง user) ═══════
   ที่มา: user *"machine list, die list, jig list ควรจะขึ้นตารางแบบ spare part และใช้ระบบกรองให้เหมือนกัน"*
          *"ตอนนี้ tool bar 4 หน้านี้มั่วมาก"* — แท็บใน `/equipment` เดิมวาดคนละแบบ (การ์ดลอย/กลุ่มพับ/ตาราง)

   ต้นแบบ = แท็บคลังอะไหล่ (`SparePartMaster`) — ยกสไตล์ออกมาไว้ที่นี่ที่เดียว ⇒ 4 แท็บหน้าตาเดียวกันเป๊ะ
   ลำดับบนจอ: `<FilterBar>` (ตัวกรองซ้าย · `spacer` · จำนวน/ปุ่มคำสั่งขวา) → `<RegStatRow>` → `<RegTable>`

   · `RegStat`  ชิปตัวเลขสรุป (ป้ายเล็ก + ตัวเลข) · `color` = ขอบ+ตัวเลข ใช้เฉพาะเมื่อมีความหมาย (หมด/ค้าง)
   · `RegTable` กรอบตาราง หัวตารางติดจอ (`.table-sticky`) · `minWidth` กันคอลัมน์บีบจนอ่านไม่ออก · `oneLine` = ข้อความยาวแถวเดียว ตัด … (UI §6.71)
   · `RegSortTh` หัวคอลัมน์ที่กดเรียงได้ (ลูกศรขึ้น → ลง → ลำดับเดิม · ui-standard §5 · คู่กับ `utils/tableSort.js`)
   · `regTh` / `regTd` สไตล์ช่อง — ห้ามตั้งค่าใหม่ในหน้า (แก้ที่นี่ = เปลี่ยนทั้ง 4 แท็บ) */

import useLang from '../utils/useLang';
import { nextSort } from '../utils/tableSort';
import SortTable from './SortTable';
import SortArrows from './SortArrows';

export const regTh = { textAlign: 'left', padding: '8px 8px', fontSize: 11.5, fontWeight: 800, color: 'var(--text2)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)' };
export const regTd = { padding: '7px 8px', fontSize: 12.5, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
/** ปุ่มไอคอนท้ายแถว (📜 ✏️ …) — คู่กับ `<DeleteButton>` · `className="tbtn"` ให้ hover เหมือนแท็บคลังอะไหล่ */
export const regIconBtn = { background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 8, padding: '5px 9px', fontSize: 12, fontWeight: 600, cursor: 'pointer' };

export function RegStat({ label, value, color, title }) {
  return (
    <div title={title} style={{ background: 'var(--bg3-surf)', border: `1px solid ${color || 'var(--border)'}`, borderRadius: 'var(--r-md)', padding: '6px 11px', minWidth: 78 }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color: color || 'var(--text)' }}>{value}</div>
    </div>
  );
}

/** `sort` / `onSort` = state `{ key, dir }` ของตาราง · `k` = คีย์ใน getters ของ `sortRows` */
export function RegSortTh({ k, sort, onSort, align = 'left', tip, children }) {
  const { tr } = useLang();
  const dir = sort.key === k ? sort.dir : 0;
  return (
    <th style={{ ...regTh, textAlign: align }} data-tip={tip} aria-sort={dir === 1 ? 'ascending' : dir === -1 ? 'descending' : 'none'}>
      <button type="button" className={`ui-sort-btn${dir ? ' sorted' : ''}`} onClick={() => onSort(nextSort(sort, k))}>
        <span>{children}</span>
        <SortArrows dir={dir} />
      </button>
    </th>
  );
}

export function RegStatRow({ children }) {
  return <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 12 }}>{children}</div>;
}

/** `cards` = มือถือวาดเป็นการ์ดต่อแถว (UI §6.83)
    `sortable` = ทุกหัวคอลัมน์กดเรียงได้เอง (`<SortTable>`) — ตารางที่ใช้ `RegSortTh` อยู่แล้วไม่ต้องใส่ */
export function RegTable({ minWidth = 1080, oneLine = true, sortable = false, cards = false, children }) {
  const Table = sortable ? SortTable : 'table';
  return (
    <div className="table-sticky" style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
      <Table className={[oneLine && 'tbl-line', cards && 'm-cards'].filter(Boolean).join(' ') || undefined} style={{ width: '100%', borderCollapse: 'collapse', minWidth }}>{children}</Table>
    </div>
  );
}
