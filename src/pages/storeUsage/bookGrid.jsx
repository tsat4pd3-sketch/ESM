/* ══ 📋 Store Usage › จองรอบเดือน › ตารางกรอก (29/12 · คำสั่ง user "เขาจะก๊อปข้อมูลวางบนตาราง SAP … ออกแบบการจองให้ใกล้เคียง") ══
   หน้าตาตาม SAP Create Reservation: ลำดับ · Material · จำนวน · หน่วย — วางจาก Excel ที่ช่องไหนก็ลงตั้งแต่แถวนั้น
   · ชื่อ/หน่วย/ยอดยกมา/MAX ระบบเติมให้จากเลข MAT · แถวที่ใช้ไม่ได้ขึ้นเหตุผลที่แถวนั้น ไม่ทิ้งเงียบ
   · กติกาแกะ/จับคู่ = `parseGridPaste` `resolveGrid` (src/utils/storeUsage.js · มีเทส)
   ช่อง Material เป็นช่องพิมพ์ตรง (ไม่ใช่ picker) โดยตั้งใจ เพราะต้องวางทีละหลายแถว — ค้นด้วยชื่อใช้มุมมอง "รายการของหน่วยงาน" */
import { useRef, useState } from 'react';
import { padGrid, parseGridPaste } from '../../utils/storeUsage';
import { tr } from '../../utils/i18n';
import { card, inp, td, num, th, fmt, muted, Chip, Notice } from './suUi';

const BAD = { no_mat: 'ยังไม่ใส่เลข MAT', no_qty: 'ยังไม่ใส่จำนวน', bad_qty: 'จำนวนไม่ถูกต้อง', unknown: 'ไม่มีเลข MAT นี้ในทะเบียน' };
const cell = { ...inp, width: '100%', boxSizing: 'border-box', padding: '4px 6px', background: 'var(--bg)' };
const colName = (i) => String.fromCharCode(65 + (i % 26));

/** @param {{ rows, info, itemOf:(id)=>object, known:string[], editable:boolean, onRows:(rows)=>void, pick, statusOf:(r)=>node, onAddDept:(item)=>void }} p
 *  rows = แถวดิบ · info = ผล `resolveGrid().rows` · itemOf = แถวข้อมูลของรายการในหน่วยงาน */
export default function BookGrid({ rows, info, itemOf, known, editable, onRows, pick, statusOf, onAddDept }) {
  const box = useRef(null);
  const [last, setLast] = useState(null);   // การวางล่าสุด { text, col, at, before, after, res } — ให้เปลี่ยนคอลัมน์จำนวน / เลิกวางได้
  const put = (i, o) => { onRows(padGrid(rows.map((r, x) => (x === i ? { ...r, ...o } : r)))); };
  const drop = (text, col, at, before, qtyCol = null) => {
    const res = parseGridPaste(text, col, known, qtyCol);
    const next = [...before];
    res.rows.forEach((r, x) => { next[at + x] = { ...(next[at + x] || { mat: '', qty: '' }), ...r }; });
    const after = padGrid(next);
    setLast({ text, col, at, before, after, res });
    onRows(after);
  };
  const onPaste = (e, col, at) => {
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!editable || !/[\t\n\r]/.test(text.trim())) return;   // ค่าเดียว = วางในช่องตามปกติ
    e.preventDefault();
    drop(text, col, at, rows);
  };
  const go = (e, col, i) => {
    const d = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    box.current?.querySelector(`input[data-cell="${col}-${i + d}"]`)?.focus();
  };
  const box1 = (col, i, r, bad, extra) => (
    <input data-cell={`${col}-${i}`} value={r[col]} disabled={!editable} autoComplete="off" spellCheck={false} onChange={e => put(i, { [col]: e.target.value })} onPaste={e => onPaste(e, col, i)} onKeyDown={e => go(e, col, i)}
      aria-label={`${tr(col === 'mat' ? 'Material' : 'จำนวน')} ${tr('แถว')} ${i + 1}`} style={{ ...cell, ...extra, ...(bad ? { borderColor: 'var(--red)' } : null) }} />
  );
  const res = last && last.after === rows ? last.res : null;   // แก้ตารางต่อแล้ว = เลิกเสนอ (กดทีหลังจะทับที่แก้)
  const status = (r, x, it) => {
    if (x.state === 'empty') return null;
    if (BAD[x.state]) return <Chip tone="bad">{tr(BAD[x.state])}</Chip>;
    if (x.state === 'wait') return <span style={muted}>{tr('กำลังตรวจเลข MAT…')}</span>;
    if (x.state === 'zero') return <span style={muted}>{tr('จำนวน 0 ไม่จอง')}</span>;
    if (x.state === 'not_dept') return <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Chip tone="warn">{tr('หน่วยงานยังไม่มีรายการนี้')}</Chip>{editable && <button type="button" className="pg-btn sm" onClick={() => onAddDept(x.it)}>{tr('เพิ่มเข้าหน่วยงาน')}</button>}</span>;
    if (x.dupOf) return <Chip tone="warn">{tr('ซ้ำ รวมยอดกับแถว')} {x.dupOf}</Chip>;
    return it && statusOf(it);
  };
  return (
    <>
      {res && (
        <Notice tone="info">
          <span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <b>{tr('วางแล้ว')} {res.rows.length} {tr('แถว')}</b>
            {res.noQty > 0 && <span>{tr('ข้ามแถวที่ไม่มีจำนวน')} {res.noQty}</span>}
            {res.qtyCols.length > 1 && <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap' }}>{tr('จำนวนมาจากคอลัมน์')}
              <select value={res.qtyCol ?? ''} onChange={e => drop(last.text, last.col, last.at, last.before, Number(e.target.value))} style={{ ...inp, padding: '3px 6px' }}>
                {res.qtyCols.map(c => <option key={c.i} value={c.i}>{c.label || `${tr('คอลัมน์ที่')} ${c.i + 1} (${colName(c.i)})`}</option>)}
              </select></label>}
            <button type="button" className="pg-btn sm" onClick={() => onRows(last.before)}>{tr('เลิกการวางนี้')}</button>
          </span>
        </Notice>)}
      <div ref={box} className="card" style={{ ...card, padding: 0, overflow: 'auto' }}>
        <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{[['#', 44], ['Material', 150], ['จำนวน', 100], ['หน่วย', 60], ['รายการ'], ['ยกมา', 70], ['MAX', 70], ['สถานะ', 250]].map(([h, w]) => <th key={h} style={{ ...th, textAlign: 'center', width: w, minWidth: w }}>{tr(h)}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const x = info[i] || { state: 'empty' }, c = x.id ? itemOf(x.id) : null, it = c?.it || x.it;
              return (
                <tr key={i} {...pick.row({ i })}>
                  <td style={{ ...td, textAlign: 'center', color: 'var(--muted)', background: 'var(--bg2)' }}>{i + 1}</td>
                  <td style={{ ...td, padding: 3 }}>{box1('mat', i, r, ['no_mat', 'unknown'].includes(x.state))}</td>
                  <td style={{ ...td, padding: 3 }}>{box1('qty', i, r, ['no_qty', 'bad_qty'].includes(x.state), { textAlign: 'right' })}</td>
                  <td style={{ ...td, textAlign: 'center' }}>{it?.uom || ''}</td><td style={td} title={it?.name || undefined}>{it?.name || ''}</td>
                  <td style={num}>{c ? fmt(c.have) : ''}</td><td style={num}>{c ? fmt(c.max) : ''}</td>
                  <td style={{ ...td, textAlign: 'center' }}>{status(r, x, c)}</td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
