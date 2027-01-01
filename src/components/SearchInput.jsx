import { tr } from '../utils/i18n';
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { PageToolsContext } from './Page';
import Icon from './Icon';
import useTopSearch from '../utils/useTopSearch';
/* ══ 🔍 SearchInput — ช่องค้นหาในรายการ (2026-09-24 · UI-STANDARD.md §4) ═══════════════
   เดิมมี ~60 แบบ: 🔍/🔎/ไม่มีไอคอน · "ค้นหา/ค้น/หา/พิมพ์" · "…"/"..."/"— … —" (audit 23/09)
   มาตรฐาน: ไอคอน 🔍 อยู่ในกรอบ (ไม่ใช่ในข้อความ) · placeholder = "ค้นหา <ช่องที่ค้นได้>"
   · `type="search"` (คีย์บอร์ดมือถือขึ้นปุ่มค้นหา) · ปุ่ม ✕ ล้างเมื่อมีข้อความ

   <SearchInput value={q} onChange={setQ} fields="MAT / ชื่อพาร์ท / P/N" />
   ⚠️ นี่คือช่อง "กรองรายการบนจอ" — ถ้าต้อง "เลือก 1 ค่าจากทะเบียน" ใช้ picker กลาง (SearchSelect ฯลฯ §5.1.2)
   ═══════════════════════════════════════════════════════════════════════════════════ */
/* 🔴 ที่ว่างของไอคอน 🔍 / ปุ่ม ✕ ต้องอยู่ที่ช่องเอง ห้ามพึ่ง class (2026-10-01 · user: "ทับตัวหนังสือ แทบทุกหน้า")
   กฎขนาดของแถบกรอง `.filter-bar :is(select, input:not(…)×5)` มี specificity (0,6,1) ⇒ ชนะ `.search-input input`
   (0,1,1) แล้วเขียน padding ซ้ายกลับเป็น 10px — วัดจริง 17 หน้า ไอคอนกินถึง 25px ตัวหนังสือเริ่ม 11px
   (เฉพาะช่องที่อยู่ในแถบกรอง ช่องนอกแถบไม่เป็น จึงหลุดตาตอนทำมาตรฐาน) · ตรวจซ้ำ `node audit/searchsweep.mjs` */
const ICON_PAD = { paddingLeft: 30, paddingRight: 28 };

export default function SearchInput({ value, onChange, fields, placeholder, grow = true, style, inputStyle, autoFocus, onKeyDown, ariaLabel, toToolBar = 'auto', topSearch = false }) {
  const ph = placeholder || (fields ? `${tr('ค้นหา')} ${tr(fields)}` : tr('ค้นหา'));   // 🌐 12/11: ป้าย + ช่องที่ค้นได้แปลผ่าน tr()
  /* 🔍 09/12 (user "ย้ายไปค้นหาที่แว่นขยายเหมือนกันหมด และตัดช่องค้นหาออก") — **ค่าตั้งต้น = ซ่อนเองเมื่อหัวเพจมีปุ่ม 🔍 ขวาบน**
     (ช่องซ่อน `data-tool-search` · ปุ่ม 🔍 พิมพ์ลงช่องนี้ + ส่ง Enter ต่อให้ `onKeyDown`) ⇒ ตัวกรองของหน้าทำงานเหมือนเดิมเป๊ะ
     · ไม่ซ่อนเมื่อ: หัวเพจไม่มี 🔍 (มือถือนอกหมวด/hub ของหน้าอื่น) · อยู่ในโมดัล/ช่องเลือก (`autoFocus` หรืออยู่ใต้ role=dialog) ·
       เป็นช่องที่ 2 ของแท็บ (🔍 พิมพ์ได้ช่องเดียว — ตัวแรกที่ลงทะเบียนเป็นเจ้าของ)
     · `topSearch` (01/01/70 · UI §6.89) = ช่องค้นหาหลักของหน้า ⇒ มีช่องบนสุดเมื่อไหร่ ซ่อนเสมอ ไม่ต้องรอหัวเพจลงทะเบียน
     · `toToolBar={true|false}` = หน้าสั่งเองตรงๆ (แบบเดิม 09/12 รอบแรก) */
  const viaTop = useTopSearch(topSearch);
  const ctx = useContext(PageToolsContext);
  const boxId = useId();
  const elRef = useRef(null);
  const [inModal, setInModal] = useState(false);
  const auto = toToolBar === 'auto';
  const addSearchBox = ctx?.addSearchBox;
  useLayoutEffect(() => {
    if (!auto || autoFocus || !addSearchBox) return undefined;
    const m = !!elRef.current?.closest('[role="dialog"], .modal, .modal-overlay');
    setInModal(m);
    return m ? undefined : addSearchBox(boxId);
  }, [auto, autoFocus, addSearchBox, boxId]);
  const hide = viaTop || (auto ? (!autoFocus && !inModal && !!ctx?.searchHosted && ctx.searchBoxOwner === boxId) : !!toToolBar);
  if (hide) {
    return <input ref={elRef} type="search" hidden data-tool-search="1" value={value ?? ''} placeholder={ph} aria-label={ariaLabel || ph}
      onKeyDown={onKeyDown} onChange={e => onChange && onChange(e.target.value)} />;
  }
  return (
    <div className={`search-input${grow ? ' grow' : ''}`} style={style}>
      <span className="search-ico" aria-hidden="true"><Icon glyph="🔍" size="1em" /></span>
      <input ref={elRef} type="search" value={value ?? ''} placeholder={ph} aria-label={ariaLabel || ph}
        autoFocus={autoFocus} onKeyDown={onKeyDown}
        onChange={e => onChange && onChange(e.target.value)} style={{ ...ICON_PAD, ...inputStyle }} />
      {value ? (
        <button type="button" className="search-clear" aria-label={tr('ล้างคำค้น')} onClick={() => onChange && onChange('')}>✕</button>
      ) : null}
    </div>
  );
}
