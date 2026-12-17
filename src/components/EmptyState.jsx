import Skeleton from './Skeleton';
import { tr } from '../utils/i18n';
import { ladderSteps } from '../utils/emptyFilterBlame';
import { errorText } from '../utils/emptyState';

/* ══ 🕳️ EmptyState — จอว่างต้องบอกว่า "ว่างเพราะอะไร" (2026-12-14 · ของกลาง · UI-CONVENTIONS §6.55) ══
   แทน `<div>ไม่มีข้อมูล</div>` ที่ทุกหน้าเขียนเอง — 4 ความหมาย วาดคนละแบบ:
     kind='loading'  → <Skeleton> (ยังไม่มา)
     kind='error'    → แถบแดง "อ่านข้อมูลไม่สำเร็จ" + ข้อความ error + ปุ่มลองใหม่ (ห้ามไล่ไปล้างตัวกรอง)
     kind='filtered' → กล่องเหลือง "ตัวกรองตัดออกหมด — ไม่ได้แปลว่าไม่มี" + บันไดตัวกรอง + ปุ่มปลดทีละตัว
     kind='none'     → ข้อความจาง "ไม่มี…" (ไม่มีจริง)
   ตัดสิน kind ด้วย `emptyKindOf()` (`utils/emptyState.js`) · ตัวไหนตัดทิ้งด้วย `blameEmpty()` (`utils/emptyFilterBlame.js`)
   ห้ามเขียนเกณฑ์ซ้ำในหน้า

   props:
     kind      'loading'|'error'|'filtered'|'none'|null  (null = ไม่วาด)
     unit      หน่วยที่นับ เช่น 'คน' 'ใบ' 'รายการ' (default 'รายการ')
     noneText  ข้อความกรณีไม่มีจริง (default 'ไม่มีรายการ') — ควรบอกบริบท เช่น "ยังไม่มีใครเช็คชื่อวันนี้"
     error     Error/string (kind='error') · onRetry = ปุ่ม "ลองใหม่"
     blame     ผลจาก blameEmpty(rows, filters) (kind='filtered') — ไม่ส่ง = บอกแค่ว่าซ่อนกี่รายการ
     hidden    จำนวนที่ถูกตัด (ใช้เมื่อไม่มี blame)
     onClearFilter(key) = ปลดตัวกรองตัวนั้น · "ล้างทั้งหมด" ห้ามวาดที่นี่ = ปุ่มกลางใน <FilterBar> (ด่าน 🧹)
     row + cols = วาดเป็น <tr><td colSpan> ในตาราง
     rows      จำนวนแถว Skeleton (default 3) */

const BOX = { borderRadius: 'var(--r-md)', padding: '10px 13px', fontSize: 12.5, lineHeight: 1.7, textAlign: 'left' };
const BTN = {
  height: 'var(--ctl-h)', padding: '0 11px', borderRadius: 'var(--ctl-r)', fontSize: 'var(--ctl-fs)',
  fontWeight: 700, cursor: 'pointer', background: 'var(--bg2-surf)', color: 'var(--text)', border: '1px solid var(--border2)',
};

function Body({ kind, unit, noneText, error, onRetry, blame, hidden, onClearFilter, rows }) {
  const u = tr(unit);
  if (kind === 'loading') return <Skeleton rows={rows} />;

  if (kind === 'error') {
    const msg = errorText(error);
    return (
      <div role="alert" style={{ ...BOX, background: 'var(--red-dim)', border: '1px solid var(--red-line)', color: 'var(--text2)' }}>
        <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: 13 }}>⛔ {tr('อ่านข้อมูลไม่สำเร็จ — ตัวเลขบนจอนี้ยังเชื่อไม่ได้')}</div>
        {msg && <div style={{ color: 'var(--muted)', wordBreak: 'break-word' }}>{msg}</div>}
        {onRetry && <button type="button" onClick={onRetry} style={{ ...BTN, marginTop: 6 }}>↻ {tr('ลองใหม่')}</button>}
      </div>
    );
  }

  if (kind === 'filtered') {
    const steps = blame ? ladderSteps(blame.ladder) : [];
    const culprits = blame?.culprits || [];
    const total = blame ? blame.total : hidden;
    return (
      <div role="status" style={{ ...BOX, background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--text2)' }}>
        <div style={{ fontWeight: 800, color: 'var(--text)', fontSize: 13 }}>
          {tr('ตัวกรองที่เลือกอยู่ตัดออกหมด — ไม่ได้แปลว่าไม่มี')}
          {Number.isFinite(total) && total > 0 && <> · {tr('ซ่อนอยู่')} <b>{total.toLocaleString()}</b> {u}</>}
        </div>
        {steps.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 4 }}>
            {steps.map((r, i) => (
              <span key={r.key || `all-${i}`} style={{ color: r.n === 0 ? 'var(--red)' : 'var(--text2)', fontWeight: r.n === 0 ? 800 : 400 }}>
                {i > 0 && <span style={{ color: 'var(--muted)', fontWeight: 400 }}>→ </span>}
                {tr(r.label)}{r.value ? ` "${r.value}"` : ''} <b>{r.n.toLocaleString()}</b> {u}
              </span>
            ))}
          </div>
        )}
        {culprits.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 7 }}>
            <span style={{ color: 'var(--muted)' }}>{tr('ปลดตัวใดตัวหนึ่งแล้วได้คืน:')}</span>
            {culprits.map(c => (c.removable && onClearFilter ? (
              <button key={c.key} type="button" onClick={() => onClearFilter(c.key)}
                title={`${tr('ปลดตัวกรอง')} "${tr(c.label)}" ${tr('แล้วจะเห็น')} ${c.n} ${u}`} style={BTN}>
                {tr(c.label)}{c.value ? `: ${c.value}` : ''} → {c.n.toLocaleString()} {u}
              </button>
            ) : (
              <span key={c.key} style={{ color: 'var(--muted)' }}>
                · {tr(c.label)} ({c.n.toLocaleString()} {u}) — {tr('มาจากสิทธิ์ของคุณ ปลดเองไม่ได้')}
              </span>
            )))}
          </div>
        )}
        {blame?.needsMulti && (
          <div style={{ marginTop: 6, color: 'var(--muted)' }}>
            {tr('ปลดตัวเดียวยังไม่พอ — กดปุ่ม')} <b>{tr('ล้างตัวกรอง')}</b> {tr('ในแถบด้านบนเพื่อเริ่มใหม่')}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 12.5 }}>
      {tr(noneText || 'ไม่มีรายการ')}
    </div>
  );
}

export default function EmptyState({ kind, row = false, cols = 1, unit = 'รายการ', rows = 3, ...rest }) {
  if (!kind) return null;
  const body = <Body kind={kind} unit={unit} rows={rows} {...rest} />;
  if (!row) return body;
  return <tr><td colSpan={cols} style={{ padding: kind === 'none' ? 0 : '10px 8px', whiteSpace: 'normal' }}>{body}</td></tr>;
}
