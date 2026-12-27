import SortTable from './SortTable';
import { SLIP_KIND } from '../utils/storeSlips';
import { STORE_UNITS } from '../utils/storeUnits';
import { ageText } from '../utils/stockReceipts';
import { fmtDateTime } from '../utils/dateFormat';
import { tr } from '../utils/i18n';

/* 📋 ตารางใบงานสโตร์ 1 แถว = 1 ใบ (27/12) — ใช้ร่วม รับเข้า · จ่ายออก · งานค้างวันนี้ (แถวจาก utils/storeSlips.js)
   `rowProps(s)` = props ของแถวจากหน้า (เลือกแถว / กดไปที่ใบ) · `dir` = รวม 2 ทิศในตารางเดียว ⇒ มีคอลัมน์ "งาน" */
const TONE = { amber: 'var(--amber)', blue: 'var(--blue)', green: 'var(--green)', red: 'var(--red)' };
const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }));

export default function StoreSlipTable({ rows, rowProps = () => ({}), dir = false, place = 'ส่งไปที่', limit }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <SortTable className="tbl-line" limit={limit} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr>
            {dir && <th>{tr('งาน')}</th>}
            <th>{tr('สโตร์')}</th><th>{tr('ประเภท')}</th><th>{tr('พาร์ท')}</th><th>MAT SAP</th><th>{tr('จำนวน')}</th>
            <th>{tr(place)}</th><th>{tr('เปิดใบ')}</th><th>{tr('รอมา')}</th><th>{tr('สถานะ')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.key} {...rowProps(s)}>
              {dir && <td>{tr(s.dirLabel)}</td>}
              <td>{STORE_UNITS.find(u => u.key === s.unit)?.label || '—'}</td>
              <td>{tr(SLIP_KIND[s.kind] || s.kindLabel)}{s.slips > 1 ? ` · ${fmt(s.slips)} ${tr('ใบ')}` : ''}</td>
              <td>{s.name || '—'}</td><td>{s.mat ? <b>{s.mat}</b> : '—'}</td>
              <td data-sort={s.qty ?? ''} style={num}>{fmt(s.qty)}{s.uom ? ` ${tr(s.uom)}` : ''}</td>
              <td>{s.place || '—'}</td>
              <td data-sort={s.at || ''}>{s.at ? fmtDateTime(s.at) : '—'}</td>
              <td data-sort={s.min ?? ''} style={{ ...num, color: s.late ? 'var(--red)' : undefined, fontWeight: s.late ? 700 : undefined }}>{ageText(s.min)}</td>
              <td><span className="st-badge" style={{ color: TONE[s.tone] || 'var(--text2)' }}>{tr(s.status)}</span></td>
            </tr>
          ))}
        </tbody>
      </SortTable>
    </div>
  );
}

/** ขั้นตอนของใบในป๊อปอัป — ทำแล้ว / ทำอยู่ / ยังไม่ถึง */
export function SlipSteps({ steps, at }) {
  return (
    <ol style={{ display: 'flex', gap: 8, listStyle: 'none', margin: '0 0 14px', padding: 0 }}>
      {steps.map((label, i) => {
        const done = i < at, now = i === at;
        const c = done ? 'var(--green)' : now ? 'var(--accent)' : 'var(--border2)';
        return (
          <li key={label} aria-current={now ? 'step' : undefined} style={{ flex: 1, minWidth: 0, borderTop: `3px solid ${c}`, paddingTop: 6, fontSize: 12.5, fontWeight: now ? 800 : 600, color: done || now ? 'var(--text)' : 'var(--muted)' }}>
            {i + 1}. {tr(label)}{done ? ' ✓' : ''}
          </li>
        );
      })}
    </ol>
  );
}
