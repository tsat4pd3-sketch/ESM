/* 🔍 หาช่องค้นหาของหน้า + พิมพ์แทนคน — ใช้ร่วมกันระหว่างปุ่ม 🔍 (PageHeader) กับช่องค้นหาบนสุด (TopHeader) · 21/12 รวม 2 สำเนา
   · `data-tool-search` (28/11 · 09/12) = ช่องที่หน้าซ่อนไว้ให้พิมพ์จากหัวเพจ ⇒ มาก่อนเสมอ นับแม้มองไม่เห็น
   · `data-tool-search="pick"` (01/01/70) = ช่องเลือกที่เปิดลิสต์อยู่ (`<SearchSelect topSearch>`) ยืมช่องบนสุดชั่วคราว ⇒ มาก่อนทุกตัว
   · ไม่มี = ช่อง search ตัวแรกที่มองเห็น · ช่องในโมดัลและช่องบนสุดเองไม่นับ */
export const TOP_SEARCH_ID = 'core-top-search';

/** @param {Element|null} scope กล่องที่จะหา · @param {Element} [header] หัวเพจ — ช่องที่มองเห็นในนี้ไม่นับ */
export function findSearchInput(scope, header) {
  if (!scope) return null;
  const all = [...scope.querySelectorAll('input[type="search"]')]
    .filter(el => el.id !== TOP_SEARCH_ID && !el.closest('[role="dialog"], .modal, .modal-overlay'));
  return all.find(el => el.getAttribute('data-tool-search') === 'pick') || all.find(el => el.hasAttribute('data-tool-search'))
    || all.find(el => !header?.contains(el) && el.offsetParent !== null) || null;
}

/** พิมพ์ผ่าน native setter + event `input` (วิธีมาตรฐานให้ onChange ของ React รับค่า) */
export function pushValue(el, v) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (set) set.call(el, v); else el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
