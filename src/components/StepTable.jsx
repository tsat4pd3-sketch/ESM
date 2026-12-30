/* ══ 🧭 <StepTable> — ตาราง Step ของงานที่เดินเป็นขั้น (2026-12-29 · user เลือกจากภาพ "ตาราง Step") ══
   1 แถว = 1 ใบ · 1 คอลัมน์ท้าย = 1 ขั้น · เส้นหยุดตรงขั้นที่รอ พร้อมข้อความ (เช่น "41 วัน")
   หัวคอลัมน์ขั้น = ปุ่มกรอง: ชื่อขั้น · ใครทำ · ค้างกี่ใบ — กดซ้ำ = ดูทุกขั้น
   ชิ้นกลาง ไม่รู้จักโมดูลไหน: กฎว่าอยู่ขั้นไหนต้องมาจาก utils ของโมดูลนั้น (MO = `utils/moStepTable.js`)
   ใบเดียวเต็มๆ ยังใช้ <StepFlow> เหมือนเดิม

   props: cols   = [{ label, width?, noSort? }]          คอลัมน์ข้อมูลด้านซ้าย
          steps  = [{ key, label, who?, n? }]
          active, onStep(key | '')                        ขั้นที่กรองอยู่
          rows, rowKey(o), cells(o) → [<td key>…]          จำนวนต้องเท่า cols
          flow(o) → { at, skip, text, title, tone }        tone: 'good' | 'bad' | 'mute' · at = steps.length คือครบแล้ว · -1 ไม่รู้
          onOpen(o), empty (แถวตอนว่าง)
          rowProps(o) = props ของแถวแทน onOpen (หน้าที่เลือกแถวแล้วสั่งจาก Tool Bar · `useRowPick`) · pageSize/pageKey/onPage = แบ่งหน้า (SortTable) · limit = โชว์กี่แถวหลังเรียง */
import SortTable from './SortTable';
import useLang from '../utils/useLang';
import '../styles/stepTable.css';

function cls(i, last, at) {
  const L = i === 0 ? 'n' : i <= at ? 'g' : 't', R = i === last ? 'n' : i < at ? 'g' : 't';
  return `st-c st-${L}${R}`;
}

/** ช่องของ 1 ขั้น — ใช้ทั้งในตารางและแถบบนการ์ดมือถือ */
function Mark({ i, f, noneText }) {
  if (i === f.at) return <span className={`st-now st-${f.tone || 'good'}`} title={f.title}>{f.text}</span>;
  if ((f.skip || []).includes(i)) return <span className="st-none">{noneText}</span>;
  return i < f.at ? <span className="st-dot on">✓</span> : <span className="st-dot" />;
}

export function StepStrip({ steps, flow: f }) {
  const { tr } = useLang();
  const s = steps[f.at];
  return (
    <span className="st-strip" aria-label={s ? tr(s.label) : undefined}>
      {steps.map((x, i) => <span key={x.key} className={cls(i, steps.length - 1, f.at)}>
        {i === f.at ? <span className={`st-dot now st-${f.tone || 'good'}`} /> : <Mark i={i} f={{ ...f, skip: [] }} />}
      </span>)}
    </span>
  );
}

export default function StepTable({ cols, steps, active = '', onStep, rows, rowKey = (o) => o.id, cells, flow, onOpen, rowProps, limit, pageSize, pageKey, onPage, empty = null, minWidth = 1360, stepWidth = 98 }) {
  const { tr } = useLang();
  const none = tr('ไม่มี');
  return (
    <SortTable limit={limit} pageSize={pageSize} pageKey={pageKey} onPage={onPage} className="mo-list step-table" style={{ minWidth }}>
      <colgroup>
        {cols.map((c, i) => <col key={i} style={c.width ? { width: c.width } : undefined} />)}
        {steps.map(s => <col key={s.key} style={{ width: stepWidth }} />)}
      </colgroup>
      <thead><tr>
        {cols.map((c, i) => <th key={i} {...(c.noSort ? { 'data-no-sort': '' } : null)}>{tr(c.label)}</th>)}
        {steps.map(s => {
          const on = active === s.key;
          return (
            <th key={s.key} data-no-sort="" className={`st-h${on ? ' on' : ''}`}>
              <button type="button" aria-pressed={on} onClick={() => onStep?.(on ? '' : s.key)}
                title={on ? tr('กดอีกครั้งเพื่อดูทุกขั้น') : `${tr('ดูเฉพาะขั้น')} ${tr(s.label)}`}>
                <span>{tr(s.label)}</span>
                {s.who && <small>{tr(s.who)}</small>}
                {s.n != null && <b>{s.n}</b>}
              </button>
            </th>
          );
        })}
      </tr></thead>
      <tbody>
        {rows.map(o => {
          const f = flow(o);
          return (
            <tr key={rowKey(o)} {...(rowProps ? rowProps(o) : { onClick: () => onOpen?.(o), tabIndex: 0, role: 'button',
              onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen?.(o); } } })}>
              {cells(o)}
              {steps.map((s, i) => <td key={s.key} className={cls(i, steps.length - 1, f.at)}>
                {f.at < 0 && i === 0 ? <span className="st-none" title={f.title}>{f.text}</span> : <Mark i={i} f={f} noneText={none} />}
              </td>)}
            </tr>
          );
        })}
        {!rows.length && empty}
      </tbody>
    </SortTable>
  );
}
