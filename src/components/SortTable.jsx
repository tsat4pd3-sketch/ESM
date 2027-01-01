import { Children, Fragment, cloneElement, isValidElement, useLayoutEffect, useRef, useState } from 'react';
import useLang from '../utils/useLang';
import { NO_SORT, nextSort } from '../utils/tableSort';
import RowFold, { FoldButton, ROW_FOLD_MAX } from './RowFold';
import { parseCell, compareCells } from '../utils/cellValue';
import SortArrows from './SortArrows';
import TablePager from './TablePager';
import useIsMobile from '../utils/useIsMobile';

/* 🔤 ตารางที่กดเรียงได้ทุกหัวคอลัมน์ (ui-standard §5 · 2026-12-26 · user เลือก "แก้ตารางให้ตรง UI STD")
   ใช้แทน `<table>` ตรงๆ: `<SortTable className style>` + `<thead>` แถวเดียว + `<tbody>` 1 ตัว เหมือนเดิมทุกอย่าง
   · ลูกศรขึ้น (น้อย→มาก) → ลง (มาก→น้อย) → ลำดับเดิมของหน้า · เรียงด้วยค่าจริงของช่อง (`utils/cellValue.js`) · ช่องว่างอยู่ท้าย
   · ค่าที่เห็นไม่ใช่ค่าที่ควรเรียง ⇒ ใส่ `data-sort={ค่า}` ที่ `<td>` · คอลัมน์ที่ไม่ต้องเรียง ⇒ `data-no-sort` ที่ `<th>`
   · แถวรวมท้ายตารางอยู่ท้ายเสมอ · แถวรายละเอียดใน `<Fragment>` เดียวกันเลื่อนไปกับแถวแม่ (component ที่คืน 2 แถว ⇒ ใส่ `data-detail=""` ที่ `<tr>` รายละเอียด)
   · แถวหัวกลุ่ม ⇒ `<Fragment key><tr data-group="">…</tr>{แถวของกลุ่ม}</Fragment>` — ตอนเรียงหัวกลุ่มหายไป เลิกเรียงแล้วกลับมา
   · `<RowFold>` ใน `<tbody>` ใช้ได้ตามเดิม — เรียงจากทุกแถวก่อนแล้วค่อยพับ
   · โครงที่เรียงไม่ได้ (หัว 2 ชั้น · หัวกลุ่มที่ไม่ได้ติด `data-group` · rowSpan) = เป็นตารางธรรมดาเอง ไม่ขึ้นปุ่ม
   · หน้าที่โชว์แค่ N แถวแรก ⇒ ส่งแถวมาครบแล้วใส่ `limit={N}` ห้าม `slice` เอง (เรียงจากทั้งหมดก่อน แล้วค่อยตัด)
   · `pageSize={25}` = แบ่งหน้าท้ายตาราง (UI §6.82) — เรียงจากทุกแถวก่อนแล้วค่อยตัดหน้า · `pageKey` เปลี่ยน (ตัวกรอง/คำค้น) = กลับหน้า 1 · `onPage` = เปลี่ยนหน้าแล้ว
   · กำลังพิมพ์ในช่องของตาราง = แถวไม่ขยับ จนกว่าจะออกจากช่อง */

const rowsIn = (el) => (isValidElement(el) && el.type === Fragment
  ? Children.toArray(el.props.children).reduce((a, c) => a + rowsIn(c), 0) : el.props?.['data-detail'] != null ? 0 : 1);
const isGroup = (el) => isValidElement(el) && el.props['data-group'] != null;
/** แตกลูกของ <tbody> เป็นแถวเรียงกัน (หัวกลุ่ม + แถวในกลุ่ม · แถวใน RowFold) */
function flatten(list) {
  const rows = [];
  let fold = null;
  list.forEach((el) => {
    if (isValidElement(el) && el.type === RowFold) {
      fold = el.props;
      rows.push(...Children.toArray((el.props.rows || []).map(el.props.children)));
    } else if (isValidElement(el) && el.type === Fragment && Children.toArray(el.props.children).some(isGroup)) {
      Children.toArray(el.props.children).forEach((c) => rows.push(cloneElement(c, { key: `${el.key}/${c.key}` })));
    } else rows.push(el);
  });
  return { rows, fold };
}
const TOTAL = /^(รวม|ยอดรวม|Total|Grand total)/i;

function cellOf(td) {
  if (!td) return null;
  if (td.dataset.sort != null) return parseCell(td.dataset.sort);
  const f = td.querySelector('input, select');
  if (f && !td.innerText.trim()) return parseCell(f.type === 'checkbox' ? Number(f.checked) : f.value);
  if (f?.tagName === 'SELECT') return parseCell(f.selectedOptions[0]?.text);
  return parseCell(td.innerText);
}

/** อ่านโครงจากจอจริง — คืน null ถ้าเรียงไม่ได้ · ไม่งั้น { cols: คอลัมน์ที่กดได้, lead: แถวแม่ของแต่ละรายการ, tail: จำนวนแถวท้ายที่ตรึง } */
function inspect(table, shown) {
  const head = table.tHead?.rows, body = table.tBodies;
  if (head?.length !== 1 || body.length !== 1) return null;
  const ths = [...head[0].cells], trs = [...body[0].rows].filter((r) => r.dataset.detail == null);
  if (ths.some((h) => h.colSpan > 1)) return null;
  const lead = [];
  let at = 0;
  shown.forEach((el) => { lead.push(trs[at]); at += rowsIn(el); });
  if (at !== trs.length) return null;
  if (trs.some((r) => [...r.cells].some((d) => d.rowSpan > 1))) return null;
  const heads = shown.map(isGroup);
  const plain = (r) => r.cells.length === ths.length && !TOTAL.test(r.cells[0]?.innerText.trim() || '');
  let tail = 0;
  while (tail < lead.length && !heads[lead.length - 1 - tail] && !plain(lead[lead.length - 1 - tail])) tail++;
  if ((tail === lead.length && tail > 1) || lead.slice(0, lead.length - tail).some((r, i) => !heads[i] && !plain(r))) return null;
  // คอลัมน์รูป/ปุ่มล้วน ไม่มีค่าให้เรียง
  const data = lead.filter((r, i) => r && !heads[i] && plain(r));
  const art = (i) => data.length > 0 && data.every((r) => r.cells[i].dataset.sort == null && !r.cells[i].innerText.trim() && !r.cells[i].querySelector('input, select')) && data.some((r) => r.cells[i].querySelector('img, svg, button'));
  const cols = ths.map((h, i) => !art(i) && !('noSort' in h.dataset) && !h.onclick && h.innerText.trim() && h.innerText.trim() !== '#'
    && !h.querySelector('input, select, button:not([data-auto-sort])'));
  return { cols, lead, tail };
}

const M_PAGE = 25;   // 📱 ตารางการ์ด (`m-cards`) บนมือถือแบ่งหน้าเสมอ — การ์ดสูง ไม่งั้นเลื่อนไม่จบ (UI §6.83)

export default function SortTable({ limit = Infinity, pageSize: askedPageSize = 0, pageKey = '', onPage, children, ...props }) {
  const { tr } = useLang();
  const cards = useIsMobile() && / m-cards /.test(` ${props.className || ''} `);
  const ref = useRef(null);
  const [sort, setSort] = useState(NO_SORT);
  const [cols, setCols] = useState('');      // '1' = กดเรียงได้ · '0' = ไม่ได้ (ต่อคอลัมน์)
  const [order, setOrder] = useState(null);  // { sig, keys } คีย์แถวตามลำดับที่เรียงแล้ว

  const [all, setAll] = useState(false);     // กาง RowFold แล้ว
  const [size, setSize] = useState(askedPageSize || M_PAGE);
  const [at, setAt] = useState({ key: '', page: 0 });   // หน้าที่เปิดอยู่ ผูกกับตัวกรอง+การเรียงชุดนั้น

  const kids = Children.toArray(children);
  const body = kids.find((k) => k.type === 'tbody');
  const { rows, fold } = flatten(body ? Children.toArray(body.props.children) : []);
  const pageSize = askedPageSize || (cards && !fold ? M_PAGE : 0);
  const base = sort.dir ? rows.filter((el) => !isGroup(el)) : rows;
  const max = fold ? (all ? Infinity : fold.max ?? ROW_FOLD_MAX) : pageSize ? size : limit;
  const cut = base.length > max;
  const sig = cut ? `${sort.key}|${sort.dir}|${base.map((el) => el.key).join()}` : '';
  const measuring = cut && sort.dir !== 0 && order?.sig !== sig;   // วาดครบ 1 รอบเพื่ออ่านค่าทุกแถว (ก่อนขึ้นจอ)
  let shown = base;
  if (sort.dir && order) {
    const pos = new Map(order.keys.map((k, i) => [k, i]));
    shown = base.map((el, i) => [el, pos.get(el.key) ?? Infinity, i]).sort((a, b) => (a[1] === b[1] ? a[2] - b[2] : a[1] - b[1])).map((x) => x[0]);
  }
  const pKey = `${pageKey}|${sort.key}|${sort.dir}|${size}`;
  const pages = pageSize ? Math.max(1, Math.ceil(base.length / size)) : 1;
  const page = at.key === pKey ? Math.min(at.page, pages - 1) : 0;
  const from = pageSize ? page * size : 0;
  if (cut && !measuring) shown = shown.slice(from, from + max);
  const goPage = (n) => {
    setAt({ key: pKey, page: n });
    if (ref.current?.parentElement) ref.current.parentElement.scrollTop = 0;
    onPage?.(n);
  };

  // ไม่มี deps: ข้อมูลในช่องเปลี่ยนได้ทุกครั้งที่หน้าวาดใหม่ · setState เฉพาะตอนค่าเปลี่ยน จึงไม่วน
  useLayoutEffect(() => {
    const info = ref.current && base.every((r) => isValidElement(r)) ? inspect(ref.current, shown) : null;
    const next = info ? info.cols.map((c) => (c ? '1' : '0')).join('') : '';
    if (next !== cols) setCols(next);
    if (!sort.dir) { if (order) setOrder(null); return; }
    if (!info) { setSort(NO_SORT); return; }
    if (cut && !measuring) return;
    const act = document.activeElement;
    if (order && !cut && order.at === sort && act && act.matches('input, select, textarea') && ref.current.contains(act)) return;
    const home = new Map(base.map((el, i) => [el.key, i]));
    const vals = shown.map((el, i) => ({ k: el.key, i: home.get(el.key), v: i < shown.length - info.tail ? cellOf(info.lead[i].cells[sort.key]) : null }));
    const free = vals.slice(0, vals.length - info.tail).sort((a, b) => compareCells(a.v, b.v, sort.dir) || a.i - b.i);
    const keys = [...free, ...vals.slice(vals.length - info.tail).sort((a, b) => a.i - b.i)].map((x) => x.k);
    if (!order || order.sig !== sig || order.at !== sort || keys.length !== order.keys.length || keys.some((k, i) => k !== order.keys[i])) setOrder({ sig, at: sort, keys });
  });

  const foldRow = fold && rows.length > (fold.max ?? ROW_FOLD_MAX) && (
    <tr key="fold" data-detail=""><td colSpan={fold.colSpan} style={{ padding: '6px 8px' }}>
      <FoldButton all={all} total={rows.length} max={fold.max ?? ROW_FOLD_MAX} unit={fold.unit ?? tr('รายการ')} inTable onToggle={() => setAll((v) => !v)} />
    </td></tr>
  );

  let col = -1;
  const headCell = (el) => {
    if (!isValidElement(el)) return el;
    if (el.type === Fragment) return cloneElement(el, {}, Children.toArray(el.props.children).map(headCell));
    const i = ++col;
    if (cols[i] !== '1' || el.props.onClick || el.props.children == null) return el;
    const dir = sort.key === i ? sort.dir : 0;
    return cloneElement(el, { 'aria-sort': dir === 1 ? 'ascending' : dir === -1 ? 'descending' : 'none' },
      <button type="button" data-auto-sort="" className={`ui-sort-btn${dir ? ' sorted' : ''}`} onClick={() => setSort(nextSort(sort, i))}>
        <span>{el.props.children}</span>
        <SortArrows dir={dir} />
      </button>);
  };
  const headRow = (el) => (el.type === 'tr' ? cloneElement(el, {}, Children.toArray(el.props.children).map(headCell)) : el);

  return (
    <table ref={ref} {...props}>
      {kids.map((k) => (k.type === 'thead' ? cloneElement(k, {}, Children.toArray(k.props.children).map(headRow))
        : k === body ? cloneElement(k, {}, shown, foldRow) : k))}
      {pageSize > 0 && base.length > Math.min(pageSize, size) && (
        <TablePager from={from} size={size} total={base.length} page={page} pages={pages} cols={cols.length || 1} onPage={goPage}
          onSize={(n) => { setSize(n); if (ref.current?.parentElement) ref.current.parentElement.scrollTop = 0; onPage?.(0); }} />)}
    </table>
  );
}
