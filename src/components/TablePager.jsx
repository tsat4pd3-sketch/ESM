import useLang from '../utils/useLang';

/* 📄 แถบแบ่งหน้าท้ายตาราง (2026-12-30 · user "เลื่อนลงดูยาก เลื่อนขึ้นยาก ทำเป็นหน้าไหม" · UI §6.82)
   วาดโดย <SortTable pageSize> เท่านั้น — ค้นหา/กรอง/เรียง/ดาวน์โหลดยังทำกับทุกแถว แถบนี้แค่ตัดช่วงที่วาด */
const SIZES = [25, 50, 100];
/** เลขหน้าที่โชว์ ไม่เกิน 7 ช่อง · null = "…" */
export function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i);
  const mid = [page - 1, page, page + 1].filter(i => i > 0 && i < pages - 1);
  return [0, ...(mid[0] > 1 ? [null] : []), ...mid, ...(mid[mid.length - 1] < pages - 2 ? [null] : []), pages - 1];
}

export default function TablePager({ from, size, total, page, pages, cols, onPage, onSize }) {
  const { tr } = useLang();
  const n = (x) => Number(x).toLocaleString();
  return (
    <tfoot className="tbl-pager"><tr><td colSpan={cols}>
      <div>
        <span>{n(from + 1)}–{n(Math.min(from + size, total))} {tr('จาก')} {n(total)} {tr('รายการ')}</span>
        <label>{tr('แถวต่อหน้า')} <select value={size} onChange={e => onSize(Number(e.target.value))}>{SIZES.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <nav aria-label={tr('เลือกหน้า')}>
          <button type="button" className="pg-btn sm" disabled={page === 0} onClick={() => onPage(page - 1)}>{tr('ก่อนหน้า')}</button>
          {pageList(page, pages).map((p, i) => (p == null ? <span key={`g${i}`}>…</span>
            : <button key={p} type="button" className={`pg-btn sm${p === page ? ' primary' : ''}`} aria-current={p === page ? 'page' : undefined} onClick={() => p !== page && onPage(p)}>{p + 1}</button>))}
          <button type="button" className="pg-btn sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>{tr('ถัดไป')}</button>
        </nav>
      </div>
    </td></tr></tfoot>
  );
}
