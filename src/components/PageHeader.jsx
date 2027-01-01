import { createPortal } from 'react-dom';
import { CrumbTrail } from './StdFilterBar';
import { findSearchInput, pushValue } from '../utils/pageSearch';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { MoreMark } from './InfoMore';
import { useLocation, useNavigate } from 'react-router-dom';
import { NAV_ITEMS, STICKY_TAB_GROUPS, FULL_STICKY_GROUPS, STD_LAYOUT_GROUPS, inNavGroup } from '../App';
import { useNavSubItemsStore, detailTab, setDetailBarShown } from '../utils/navSubItems';
import { publishNavTabs } from '../utils/navTabsLive';   // 🗂️ 27/11 แท็บของทุกหน้า → ข้อย่อยในแผงเมนู   // 🗂️ Detail Bar = รายการที่หน้าประกาศตอนรัน (พื้นที่ SAP)
import { useMergeParams } from '../utils/useTabParam';
import { NAV_SUB_TABS } from '../utils/navSubTabs';   // 🗂️ 24/11 หน้าที่แท็บย้ายไปเป็นข้อย่อยในแผงเมนู
import useIsMobile from '../utils/useIsMobile';
import { ExtraToolSlot, HubContext, PageToolsContext, usePageTools } from './Page';
import MobileFilterFold, { splitFilterChildren } from './MobileFilterFold';
import useLang from '../utils/useLang';   // 🌐 ชื่อหน้า/คำอธิบาย/แท็บ/breadcrumb แปลที่จุดวาด (utils/i18n.js)
import Icon, { stripIcon } from './Icon';   // ✒️ ไอคอนเส้นแทน emoji · แท็บตัด emoji นำหน้า (UI §6.36)
import TabBar from './TabBar';

import { tr } from '../utils/i18n';
import { CORE_SHELL, CORE_TOOL_KEYS, fillCoreTools } from '../utils/coreShell';   // 🧭 20/12 ต้นแบบโครง Core (?shell=core) — ปิด = เหมือนเดิมทุกพิกเซล
/* ══ 🧭 PageHeader — หัวหน้าเพจมาตรฐาน (breadcrumb + ชื่อหน้า + ปุ่ม + แท็บ) ══════════════
   ทุกหน้าควรขึ้นด้วย component นี้ ห้ามวาดหัวเรื่อง/แถบแท็บเอง
   (ดู docs/NAVIGATION-REVIEW.md — เดิมมีหัวเรื่องแค่ 22 จาก 56 หน้า และแท็บมุมโค้ง 7/8/12 ปนกัน)

   ใช้:
     const [tab, setTab] = useTabParam(['list','kpi'], 'list');
     <PageHeader title={tr('แจ้งซ่อม MTN (MO)')} icon="🛠️" sub={tr('ค้างดำเนินการ 3 ใบ')}
       actions={<button…/>} tabs={[{key:'list',label: 'รายการ MO'},…]} tab={tab} onTab={setTab} />

   • breadcrumb (หมวด › ชื่อหน้า) generate เองจาก NAV_ITEMS ตาม pathname — ไม่ต้องใส่มือ
   • เว้น paddingRight ให้พ้น 🔔 มุมขวาบนตามกติกา UI §7
   • แท็บ: แบบ "เส้นใต้" ทรงเดียวกันทั้งระบบ (2026-11-05 · UI §6.36) · เลื่อนแนวนอนได้บนมือถือ · แท็บที่ถูกเลือก = ตัวหนา + เส้น accent ใต้
     ป้ายแท็บถูกตัด emoji นำหน้าออกที่จุดวาด (`stripIcon`) — ทะเบียน `label: 'รายการ'` ในหน้าไม่ต้องแก้
   ═════════════════════════════════════════════════════════════════════════════════════════ */

/* ── 🔦 ตัวชี้แท็บที่ "ไถลตาม" + เรืองแสง (2026-09-23 · คำสั่ง user จากคลิป Navigation Tabs V2) ──
   กติกาที่ห้ามลืมถ้ามาแก้ต่อ:
   1. ป้ายแท็บเป็นข้อความไทยยาวไม่เท่ากัน (และ badge ทำให้กว้างเปลี่ยนระหว่างวัน)
      ⇒ **ห้ามคำนวณตำแหน่งจาก index × ความกว้างคงที่แบบในคลิปต้นทาง** ต้องวัดปุ่มจริงเสมอ
   2. วัด `offsetTop` ด้วย ไม่ใช่แค่ `offsetLeft` — เดสก์ท็อปแท็บ wrap ได้ ตัวชี้ต้องย้ายบรรทัดตาม
   3. ตัวชี้อยู่ใน `rowRef` ซึ่งเป็น "เนื้อหา" ของกล่องที่เลื่อนแนวนอน (มือถือ) ⇒ เลื่อนตามเองโดย
      ไม่ต้องดัก event scroll · `rowRef` ต้อง `position:relative` เพราะเป็น offsetParent ของปุ่ม
   4. เฟรมแรกห้ามให้ตัวชี้วิ่งมาจากมุมซ้าย — วัดใน useLayoutEffect (ก่อน paint) แล้วค่อยเปิด transition
   5. เพดาน Chromium 94 (จอ TV): transform/transition/box-shadow/ResizeObserver ผ่านหมด
      **ห้ามใช้ `color-mix()`** — แสงเรืองใช้ตัวแปร `--accent-glow` ใน index.css (มีทั้ง 2 ธีม)      */
/* ── 🗂 แท็บเกิน 7 = จัดเป็น "กลุ่ม 2 ชั้น" ที่มองเห็นทั้ง 2 ชั้น (2026-11-13 · user: "ยุบแท็บเกิน 7") — `tabs=[{ key, label, children:[…] }]`
   แถวบน = แท็บเดี่ยว + ชื่อกลุ่ม · แถวล่าง (`data-subtab`) = แท็บลูกของกลุ่มที่เลือก · `?tab=` ยังเป็นคีย์ลูกเดิม ⇒ ลิงก์/บุ๊กมาร์กไม่พัง
   ไม่ใช่ dropdown: ชื่อกลุ่มบอกว่าข้างในมีอะไร (title = รายชื่อลูก) และกดกลุ่มแล้วเห็นลูกทั้งหมดทันที — ยังเป็น recognition ไม่ใช่ recall
   ── 🚫 ห้ามพับแท็บเข้า dropdown (2026-10-01 · user: *"ถ้าเป็นดรอปดาว จะทำให้ user ไม่รู้ป่าว ไม่จำเป็นต้องดรอปดาวก็ได้"*) ──
   รอบ 24/09 เคยพับแท็บที่เกิน 7 เข้า "⋯ เพิ่มเติม" โดยอ้าง Miller 7±2 — **ตีความผิด**: 7±2 คือขีดของสิ่งที่ต้อง "จำ"
   แท็บที่วางอยู่บนจอคือสิ่งที่ "เห็นแล้วจำได้" (recognition) · ของที่ซ่อนอยู่ = คนไม่รู้ว่ามี (NN/g: hidden navigation
   ลดการค้นพบ) ⇒ ProductMaster 4 แท็บ (ลูกค้า/Supplier/ทบทวน CT/Export) กลายเป็นของที่ไม่มีใครเจอ
   · แท็บโชว์ครบเสมอ — เดสก์ท็อปตัดขึ้นบรรทัดใหม่ (ตัวชี้วัด offsetTop ตามได้) · มือถือเลื่อนแนวนอน
   · แท็บเยอะจนรก = แก้ที่ "ของซ้ำ/ของที่ควรเป็นหน้าแยก" (NAVIGATION-REVIEW §2.3) ไม่ใช่ซ่อน */

/* ══ 📝 คำบรรยายใต้ชื่อหน้า — ยาวเกินครึ่งบรรทัดให้พับไป tooltip (2026-11-18 · คำสั่ง user) ═════
   user 18/11: *"ข้อความสีเทาแบบนั้นอยากให้เป็น tooltip เพื่ออ่านมากกว่าโชว์มาเยอะๆแบบนี้"*
   textsweep 18/11 พบ **~30 หน้าหน้าละ 1 จุด** และทุกจุดคือ `sub=` ของคอมโพเนนต์นี้
   ⇒ แก้ที่นี่ที่เดียวจบทุกหน้า **และกันหน้าใหม่ในอนาคตไปด้วย** (ไม่ต้องไล่แก้ทีละหน้า)

   🔴 ย่อรูปแบบ ไม่ย่อความจริง:
     · ท่อนแรก = "หน้านี้คืออะไร" **อยู่บนจอเสมอ** (ตัดทิ้งไม่ได้ คนเปิดมาต้องรู้ว่ามาถูกหน้าไหม)
     · ⚠️ ทุกท่อน **อยู่บนจอเสมอ ห้ามพับ** — กฎ `components/InfoMore.jsx`
       (คำเตือนสถานะจริงซ่อนแล้วกลับไปผิดเงียบ ซึ่งโปรเจคนี้ห้ามที่สุด)
     · ท่อนที่เหลือ (ขยายความ/ที่มา) → `title=` + ⓘ ให้รู้ว่ามีของให้อ่านต่อ
     · สั้นอยู่แล้ว (≤ SUB_HEAD_MAX) = ไม่พับ ไม่ขึ้น ⓘ ให้รก — พฤติกรรมเดิมเป๊ะ
   ⚠️ จอสัมผัสชี้ไม่ได้ ⇒ ท่อนแรก + ⚠️ ต้องพอให้ใช้งานหน้าได้โดยไม่ต้องอ่าน tooltip         */
const SUB_HEAD_MAX = 70;   // ครึ่งบรรทัดที่ 1500px — เกินนี้คือเริ่มแย่ที่กับเนื้อหา
function SubLine({ text = '', marginTop = 3 }) {
  const st = { fontSize: 12.5, color: 'var(--muted)', marginTop };
  /* 🔴 `sub` รับ JSX ได้ด้วย (18 หน้าส่งเป็น element — ชิป/ตัวหนา/ลิงก์ข้างใน เช่น FactoryMap · MtnRepair · Checkin)
        ของพวกนั้น**ห้ามแตะ**: แยกท่อนด้วยข้อความไม่ได้ และ `String(element)` = "[object Object]" บนจอ */
  if (typeof text !== 'string') return <div style={st}>{text}</div>;
  const full = text;
  if (full.length <= SUB_HEAD_MAX) return <div style={st}>{full}</div>;

  /* คั่นด้วย ` · ` เป็นหลัก — แต่หลายหน้าเขียนยาวโดยใช้ ` — ` คั่นแทน (เช่น /pe-docs)
     ซึ่งเดิมหลุดด่านนี้ไปทั้งก้อน ⇒ ถ้าแยกด้วย ` · ` แล้วยังได้ท่อนเดียว ให้ลอง ` — ` ต่อ
     🔴 ลองตามลำดับ ไม่ใช่แยกพร้อมกัน — บรรทัดที่มีทั้งคู่ (`A · B — C`) ต้องคงโครงเดิมไว้ */
  let parts = full.split(' · ').map(x => x.trim()).filter(Boolean);
  if (parts.length === 1) parts = full.split(' — ').map(x => x.trim()).filter(Boolean);
  const warns = parts.filter(x => /^[⚠🔴]/.test(x));
  const plain = parts.filter(x => !/^[⚠🔴]/.test(x));
  /* เก็บท่อนแรกๆ ไว้บนจอจนกว่าจะเต็มครึ่งบรรทัด — อย่างน้อย 1 ท่อนเสมอ */
  const head = []; let n = 0;
  for (const x of plain) { if (head.length && n + x.length > SUB_HEAD_MAX) break; head.push(x); n += x.length + 3; }
  const rest = plain.slice(head.length);
  if (!rest.length) return <div style={st}>{full}</div>;
  return (
    <div style={st} title={rest.join(' · ')}>
      {head.join(' · ')} <MoreMark text={rest.join(' · ')} />
      {warns.map((w, i) => <span key={i} style={{ color: 'var(--amber)', fontWeight: 700 }}> · {w}</span>)}
    </div>
  );
}

/* ══ 🔍 ปุ่มค้นหาท้ายแถบแท็บ — หัวเพจกะทัดรัด (หมวดใน `STICKY_TAB_GROUPS` · 24/11 คำสั่ง user) ════════════════
   user เลือก "ค้นหาข้อมูลในแท็บที่เปิดอยู่" ⇒ ปุ่มนี้ **ไม่มีตรรกะค้นหาของตัวเอง** — มันพิมพ์ลงช่องค้นหาของแท็บ
   (`<SearchInput>` = `input[type=search]`) ⇒ ตัวกรองของแต่ละแท็บทำงานเหมือนพิมพ์ที่ช่องเดิมเป๊ะ (single source)
   · แถบแท็บตรึงบนจอ ⇒ เลื่อนลึกแค่ไหนก็ค้นได้ไม่ต้องเลื่อนกลับขึ้นไปหาช่อง
   · หาช่อง: ช่อง search ตัวแรกที่มองเห็นในหน้า (นอกหัวเพจ · ไม่อยู่ในโมดัล)
   · 🔴 แท็บไม่มีช่องค้นหา = บอกบนจอว่า "แท็บนี้ไม่มีช่องค้นหา" ห้ามเปิดช่องที่พิมพ์แล้วไม่เกิดอะไร (จอโกหก)
   · พิมพ์ผ่าน native setter + event `input` (วิธีมาตรฐานให้ onChange ของ React รับค่า) */
const findTabSearch = (root) => findSearchInput(root?.parentElement, root);
/* 10/12 — "หน้านี้มีช่องให้ค้นจริงไหม" (ถามหลัง render + เฝ้าดู DOM เปลี่ยน)
   ช่องอาจมาทีหลัง (โหลดข้อมูลเสร็จ / กางแผง / สลับแท็บ) ⇒ MutationObserver แทนการเช็คครั้งเดียว
   🔴 ไม่มีช่อง = ไม่วาดปุ่ม 🔍 — เดิมวาดเสมอแล้วค่อยบอกว่าไม่มี = ปุ่มหลอก */
/* `inHeader` (24/12 · user "หน้าเดียวไม่ควรมีซ้ำ"): โครง Core มีช่องค้นหาบนแถบบนแล้ว ⇒ ช่องที่หน้าวางใน `filters=` ของหัวเพจก็นับ (ซ่อนแล้วพิมพ์ผ่านแถบบน) */
function useHasSearchTarget(rootRef, enabled, tabKey, inHeader) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!enabled) { setHas(false); return undefined; }
    const scope = rootRef.current?.parentElement;
    if (!scope) return undefined;
    const check = () => setHas(!!(inHeader ? findSearchInput(rootRef.current?.parentElement) : findTabSearch(rootRef.current)));
    check();
    const mo = new MutationObserver(check);
    mo.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-tool-search', 'style', 'class'] });
    return () => mo.disconnect();
  }, [rootRef, enabled, tabKey, inHeader]);
  return has;
}

function HeaderSearch({ rootRef, tabKey }) {
  const { tr } = useLang();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [none, setNone] = useState(false);
  const [ph, setPh] = useState('');
  const targetRef = useRef(null);
  // เปลี่ยนแท็บ = ช่องเป้าหมายเปลี่ยน ⇒ ปิดแล้วเริ่มใหม่ (ห้ามพิมพ์ค้างไปลงช่องของแท็บเก่า)
  useEffect(() => { setOpen(false); setQ(''); setNone(false); targetRef.current = null; }, [tabKey]);
  useEffect(() => { if (!none) return undefined; const id = setTimeout(() => setNone(false), 2500); return () => clearTimeout(id); }, [none]);
  const toggle = () => {
    if (open) { setOpen(false); return; }
    const el = findTabSearch(rootRef.current);
    targetRef.current = el;
    if (!el) { setNone(true); return; }
    setQ(el.value || ''); setPh(el.placeholder || tr('ค้นหา')); setNone(false); setOpen(true);
  };
  const onChange = (v) => {
    setQ(v);
    const el = targetRef.current;
    if (el && el.isConnected) pushValue(el, v);
    else { targetRef.current = null; setOpen(false); setNone(true); }   // ช่องหายไปแล้ว (แท็บถูกถอด) — บอก ไม่พิมพ์ลอย
  };
  return (
    <span data-ph="tab-search" style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
      {open && (
        <span className="search-input" style={{ width: 240 }}>
          <span className="search-ico" aria-hidden="true"><Icon glyph="🔍" size="1em" /></span>
          <input type="search" autoFocus value={q} placeholder={ph} aria-label={ph}
            onChange={e => onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') { setOpen(false); return; }
              /* 09/12 Enter ส่งต่อให้ช่องเป้าหมาย — ช่องที่รับเครื่องสแกน (ยิงรหัส + Enter) ยังทำงานเมื่อย้ายมาอยู่ 🔍 */
              if (e.key === 'Enter') { const el = targetRef.current; if (el && el.isConnected) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); }
            }}
            style={{ paddingLeft: 30, paddingRight: 28 }} />
          {q ? <button type="button" className="search-clear" aria-label={tr('ล้างคำค้น')} onClick={() => onChange('')}>✕</button> : null}
        </span>
      )}
      <button type="button" onClick={toggle} aria-pressed={open} aria-label={tr('ค้นหาข้อมูลในแท็บนี้')} title={tr('ค้นหาข้อมูลในแท็บนี้')}
        style={{ width: 30, height: 30, borderRadius: 'var(--r-md)', flexShrink: 0, cursor: 'pointer',
          border: `1px solid ${open ? 'var(--accent)' : 'var(--border2)'}`, background: open ? 'var(--accent-dim)' : 'var(--card)',
          color: open ? 'var(--accent)' : 'var(--text)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon glyph="🔍" size={15} />
      </button>
      {none && (
        <span role="status" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, whiteSpace: 'nowrap', zIndex: 60,
          fontSize: 12, padding: '6px 10px', borderRadius: 'var(--r-md)', background: 'var(--card)', border: '1px solid var(--border2)',
          color: 'var(--muted)', boxShadow: 'var(--shadow-float)' }}>{tr('แท็บนี้ไม่มีช่องค้นหา')}</span>
      )}
    </span>
  );
}

/* ══ 🧰 Tool Bar — (2026-11-25 · คำสั่ง user "ต้องอยู่ตำแหน่งดังภาพตลอด") ══
   27/11 มาตรฐาน 7 ปุ่ม: รีเฟรช · ค้นหา · Export · Import · เพิ่ม · แก้ไข · ลบ — ลำดับตายตัวตาม `TOOL_ORDER`
   08/12 (คำสั่ง user เลือกข้อแรก "ซ่อนช่องที่หน้าไม่ใช้"): **ปุ่มที่หน้าไม่ส่งมา = ไม่วาด** (เลิกช่องจาง 7 ช่องของ 27/11)
   🧭 20/12 โครง Core (`CORE_SHELL` · user "ต่อดิ"): จอคอม = **6 ปุ่มคงที่ ที่ไม่ใช้หรี่ ไม่ซ่อน** (`fillCoreTools`) ทับกติกา 08/12 · ค้นหาย้ายไปแถบบน · มือถือ/hub ยังตามกติกาเดิม
   06/12 (คำสั่ง user "ถ้าต้องใช้มากกว่า Std ก็เพิ่มเรียงต่อกันตรงขวาบน"): ปุ่มที่ key ไม่อยู่ใน 7 ปุ่ม = ต่อท้ายขวาสุด
   ตามลำดับที่หน้าส่งมา · ไอคอนจาก `glyph` · **ห้ามวางปุ่มคำสั่งในเนื้อหน้าแทน**
   09/12 (OEE รีเฟรชอัตโนมัติ): ปุ่มสลับสถานะส่ง `active:true/false` = กรอบ/พื้น accent + `aria-pressed` (ไม่ใช่สีตามชนิดปุ่ม) */
const TOOL_ORDER = ['refresh', 'search', 'export', 'import', 'clear', 'add', 'edit', 'delete'];
const TOOL_LABEL = { refresh: 'รีเฟรช', search: 'ค้นหา', export: 'ดาวน์โหลด', import: 'อัพโหลด', clear: 'ล้างตัวกรอง', add: 'เพิ่ม', edit: 'แก้ไข', delete: 'ลบ' };
/* 29/12 สีปุ่มตาม STD (`.ui-btn-brand` / `.ui-btn` / `.ui-btn-danger`): เพิ่ม = เขียวทึบ · แก้ไข = ขาวขอบเข้ม · ลบ = แดงทึบ — เปลี่ยนสีอย่างเดียว */
const TOOL_LINE = { add: 'var(--accent)', delete: 'var(--red)' };
const TOOL_BG   = { add: 'var(--accent)', delete: 'var(--red)' };
const TOOL_INK  = { add: 'var(--accent-ink)', delete: 'var(--card)' };
/* 🔼 10/12 (คำสั่ง user) — ลูกศรมองจาก "ฝั่งคนใช้" ไม่ใช่ฝั่งระบบ
   เดิม import=📥 (ถาดลง) export=📤 (ถาดขึ้น) = มุมของระบบ (ข้อมูลไหลเข้า/ออก)
   แต่คนหน้างานอ่าน 📥 ว่า "ดาวน์โหลด" ซึ่งตรงข้ามกับสิ่งที่เขากำลังทำ (เอาไฟล์ขึ้นให้ระบบ)
   ⇒ อัพโหลด = ⬆️ · ดาวน์โหลด = ⬇️ (ตรงกับแอปทั่วไป) · ห้ามสลับกลับโดยไม่ถาม user */
const TOOL_GLYPH = { refresh: '🔄', search: '🔍', export: '⬇️', import: '⬆️', clear: '🧹', add: '➕', edit: '📝', delete: '🗑️' };
/* 📱 มือถือ (25/11 "เหมือนจอคอม"): ปุ่มเหลือไอคอน (ป้ายเต็มอยู่ใน title/aria-label) — ไม่งั้น 4 ปุ่มกินทั้งแถวจน Detail Bar เหลือ 0 */
/* 🔴 10/12 (หน้างานแจ้งเช้า "ปุ่มอัพโหลดหาย" ที่ /customer-demand) — ไอคอนแทนข้อความได้เฉพาะปุ่มที่
   **ความหมายตายตัวจากคีย์** (🔄 รีเฟรช · 🔍 ค้นหา · ➕ เพิ่ม · 📝 แก้ไข · 🗑️ ลบ) ที่เหมือนกันทุกหน้า
   ปุ่มนำเข้า/ส่งออกเจาะจงไฟล์ ("นำเข้า e-SMART" · "นำเข้า EDI" · "นำเข้า SAP MB52" · "ส่งออก Excel")
   ไอคอน 📥/📤 บอกไม่ได้ว่าไฟล์อะไร ⇒ หน้างานหาปุ่มไม่เจอ = เท่ากับปุ่มหาย (title ต้องชี้ค้างถึงจะรู้)
   ⇒ **คงข้อความไว้เสมอบนจอคอม** แม้หมวดนั้นเป็น std · มือถือยังไอคอนล้วนเหมือนเดิม (แถวแคบจริง) */

/* 25/12 (คำสั่ง user "ใช้คำเดียว STD" · UI §6.74): จอคอม `oneWord` = ปุ่มคงที่โชว์คำมาตรฐานเสมอ · ชื่อเต็มที่หน้าส่งมาอยู่ในป้ายลอย */
function ToolBar({ tools, iconOnly = false, oneWord = false }) {
  const { tr } = useLang();
  /* 🔄 28/11 (คำสั่ง user "กดรีเฟรชแล้วไม่รู้ว่ากด"): ปุ่มรีเฟรชหมุน 1 รอบทุกครั้งที่กด (ทุกหน้า) */
  const [spinAt, setSpinAt] = useState(0);
  const extra = tools.filter(t => !TOOL_ORDER.includes(t.key));
  const list = [...tools.filter(t => TOOL_ORDER.includes(t.key)).sort((a, b) => TOOL_ORDER.indexOf(a.key) - TOOL_ORDER.indexOf(b.key)), ...extra];
  return (
    <span data-ph="toolbar" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap', maxWidth: '100%' }}>{/* 31/12 แถบกว้างเกินจอ (แท็บเล็ต/มือถือ) = ตกบรรทัด เดิมปุ่มท้ายหลุดขอบ */}
      {list.map(t => (
        <button key={t.key} type="button" data-tool={t.key} onClick={t.disabled ? undefined : (e) => { if (t.key === 'refresh') setSpinAt(Date.now()); t.onClick?.(e); }} disabled={!!t.disabled}
          title={tr(t.label || TOOL_LABEL[t.key]) + (t.disabled && t.why ? ` — ${tr(t.why)}` : '')} aria-label={tr(t.label || TOOL_LABEL[t.key])}
          {...(typeof t.active === 'boolean' ? { 'aria-pressed': t.active } : null)}
          className={iconOnly ? 'tool-tip-host' : undefined} data-tip={iconOnly ? tr(t.label || TOOL_LABEL[t.key]) : undefined}
          style={{ height: 30, padding: iconOnly ? '0 8px' : '0 12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 600, cursor: t.disabled ? 'default' : 'pointer',
            border: `1px solid ${t.active ? 'var(--accent)' : (TOOL_LINE[t.key] || 'var(--border2)')}`, background: t.active ? 'var(--accent-dim)' : (TOOL_BG[t.key] || 'var(--card)'),
            color: t.active ? 'var(--accent)' : (TOOL_INK[t.key] || 'var(--text)'), opacity: t.disabled ? 0.45 : 1, whiteSpace: 'nowrap' }}>
          {iconOnly && (TOOL_GLYPH[t.key] || t.glyph)
            ? <span key={t.key === 'refresh' ? spinAt : undefined} style={{ display: 'inline-flex', ...(t.key === 'refresh' && spinAt ? { animation: 'spin 0.7s ease-out 1' } : null) }}><Icon glyph={TOOL_GLYPH[t.key] || t.glyph || '📄'} size={16} /></span>
            : /* 31/12 ปุ่มเฉพาะหน้าที่ไม่มีไอคอนของตัวเอง = ชื่อปุ่ม (เดิมบนมือถือเป็นรูปเอกสารเหมือนกันทุกปุ่ม แยกไม่ออก) */ tr((oneWord && TOOL_LABEL[t.key]) || t.label || TOOL_LABEL[t.key])}</button>
      ))}
    </span>
  );
}

export default function PageHeader({
  title, icon, sub, actions, tabs, tab, onTab, breadcrumb = true, filters, children, tools, layout, liftTabs = false,
}) {
  /* 📐 `layout="std"` (27/11 · ต้นแบบมาตรฐานบนหน้ากิจกรรม — รอ user เคาะรูปก่อนกวาดทั้งระบบ · UI §0.1)
     Header ชิดบน (คู่กับ <Page top="flush">) → Detail Bar แถวเดียว ◀ ▶ มีเสมอ + Tool Bar 7 ปุ่มขวา → การ์ด
     · แท็บของหน้า (Dashboard/Edit Data/Setting) เปลี่ยนที่ Sub bar ⇒ ไม่วาดแถบแท็บในหน้า (ต้องมีใน `NAV_SUB_TABS` ไม่งั้นวาดตามเดิม) */
  const stdExplicit = layout === 'std';
  const isMobile = useIsMobile();
  const isTablet = useIsMobile(1024);   // แท็บเล็ต: Tool Bar เป็นไอคอนแบบมือถือ ⇒ แท็บได้ที่คืน (1/1/70)
  const { tr } = useLang();
  const inHub = useContext(HubContext);   // หน้าลูกใน hub → ไม่วาดชื่อหน้า/breadcrumb ซ้ำ (Page.jsx)
  const { pathname, search } = useLocation();
  const tabsViaMenu = stdExplicit && !!NAV_SUB_TABS[pathname];   // `layout="std"` ที่หน้าส่งเอง (กิจกรรม): แท็บเปลี่ยนที่ Sub bar · std ตามหมวด = แท็บยังอยู่ในหน้า
  const navigate = useNavigate();
  const navItem = NAV_ITEMS.find(n => n.to === pathname);
  const rawTabs = (tabs || []).filter(Boolean);
  /* 🗂 แท็บกลุ่ม: entry ที่มี `children` = กลุ่ม (คีย์กลุ่มไม่ใช่ค่าของ ?tab=) · แถวบนวาดกลุ่มเป็น 1 ปุ่ม ·
     กลุ่มที่ถือแท็บปัจจุบัน = active แล้ววาดแถวลูกใต้แถวบน · กดกลุ่ม = ไปลูกตัวแรก · badge กลุ่ม = ผลรวม badge ลูก */
  const groupOf = (k) => rawTabs.find(t => Array.isArray(t.children) && t.children.some(c => String(c.key) === String(k)));
  const activeGroup = groupOf(tab);
  const sumBadge = (kids) => { const n = kids.reduce((a, c) => a + (Number(c.badge) || 0), 0); return n || null; };
  const topTabs = rawTabs.map(t => Array.isArray(t.children)
    ? { key: `grp:${t.key}`, label: t.label, badge: t.badge ?? sumBadge(t.children), title: t.title || t.children.map(c => stripIcon(tr(c.label))).join(' · ') }
    : t);
  const topValue = activeGroup ? `grp:${activeGroup.key}` : tab;
  const onTop = (k) => { const g = String(k).startsWith('grp:') && rawTabs.find(t => Array.isArray(t.children) && `grp:${t.key}` === k); onTab && onTab(g ? g.children[0].key : k); };
  const tabList = topTabs;
  const ownTabsInPage = !!tabList.length && !tabsViaMenu;   // แถบแท็บของตัวเองวาดในหน้าไหม
  /* 📌 Detail bar ตรึงบน (24/11 · คำสั่ง user "ข้อมูลเยอะ สไลด์ขึ้นลงใช้เวลาหานาน") — เฉพาะหน้าในหมวด `STICKY_TAB_GROUPS` (App.jsx)
     · จอคอมเท่านั้น · หน้าเดี่ยวที่มีแท็บ และไม่มี `filters=` (ให้ค้างแค่แถบแท็บ ตามที่ user เลือก)
     · วิธี: ก้อนหัวเพจทั้งก้อนเป็น sticky แต่ `top` ติดลบเท่าความสูงส่วนเหนือแถบแท็บ ⇒ breadcrumb/ชื่อหน้าเลื่อนหายไป เหลือแท็บติดขอบบน
       (sticky ต้องเป็นลูกตรงของ <Page> ที่สูงเต็มหน้า — ห่อแค่แถบแท็บใน div ของหัวเพจจะเกาะได้แค่ในกล่องหัวเพจ)
     · ไม่เข้าเงื่อนไข = ไม่มี style เพิ่มเลย (หน้าอื่นเหมือนเดิมเป๊ะ) */
  /* 🗜️ 24/11 (คำสั่ง user) เงื่อนไขเดียวกันนี้ = "หัวเพจกะทัดรัด" ด้วย: ไม่มี breadcrumb · ไม่มีคำบรรยาย (`sub`) ·
     ชื่อหน้าอยู่บนสุด · แถบแท็บแถวเดียว (ล้น = ปุ่ม ◀ ▶) · ปุ่ม 🔍 ท้ายแถบ (`HeaderSearch`) */
  /* 🧩 26/11 (คำสั่ง user "ทำหน้าอื่นด้วย ให้เหมือนกัน" — เลือกแบบกะทัดรัดเป็นมาตรฐาน): หัวเพจกะทัดรัดใช้กับ **ทุกหน้าเดี่ยวบนจอคอม**
     ไม่ผูกหมวดเมนูอีกแล้ว (เดิมเฉพาะ `STICKY_TAB_GROUPS` ⇒ แผน-สโตร์หน้าตาต่างจากหน้าอื่น) · มือถือ/hub ไม่แตะ
     · หน้าที่มี `filters=` = กะทัดรัดเหมือนกัน แต่ **ไม่ตรึง** (ค้างแค่แถบแท็บทำไม่ได้เมื่อมีแถบกรองใต้แท็บ — เงื่อนไขเดิม 24/11) และไม่มีปุ่ม 🔍 (แถบกรองมีช่องค้นหาของตัวเอง) */
  /* 📱 25/11 (คำสั่ง user "ขยายผลไปขนาดหน้าจออื่น · มือถือเหมือนจอคอม") — หมวดใน `STICKY_TAB_GROUPS` (แผน-สโตร์ · กิจกรรม)
     ได้หัวเพจกะทัดรัดบนมือถือด้วย · หน้าอื่นบนมือถือยังไม่แตะ (ขอบเขตที่ user สั่ง) */
  const compact = !inHub && !!navItem && (!isMobile || inNavGroup(navItem, STICKY_TAB_GROUPS));
  /* 🗂️ 09/12 (คำสั่ง user "ตามแนะนำ" — แท็บชั้นแรกของหน้าอยู่แถวเดียวกับ Tool Bar · UI §6.8.1) — หน้าที่แท็บหลักย้ายไปเมนู
     (`tabsViaMenu`) หรือไม่มีแท็บ ⇒ แท็บชั้นแรกที่เห็นในหน้า = แท็บของหัวเพจใน hub · หัวเพจใน hub ส่ง `liftTabs` = ฝากแท็บขึ้นแถว 2
     ของหัวเพจจริง (ทะเบียนที่ `<Page>` · ช่องเดียว) · ไม่มีใครรับ (มือถือนอกหมวด/หัวเพจมีแท็บเอง) = วาดที่เดิมเป๊ะ · ชั้นลึกกว่านั้นไม่ส่ง = อยู่ในเนื้อหน้า */
  const hubCtx = useContext(PageToolsContext);
  const phId = useId();
  const onTabRef = useRef(onTab);
  onTabRef.current = onTab;
  /* 🧭 24/12 (คำสั่ง user "ทำไมมี 2 แถว") จอคอม: แท็บของหน้าลูกใน hub ไม่วาดเป็นแถบแท็บชั้นที่ 2 — 30/12 ไปเป็นตัวเลือกหน้าย่อยในแถว 2 แท็บหลักอยู่ที่เดิมเสมอ (UI §6.80)
     `liftTabs` ที่หน้าส่งเองยังได้ที่ก่อน (`explicit`) · มือถือ/`?shell=off` = แบบเดิม */
  const inlineTabs = CORE_SHELL && !isMobile;
  const wantLift = inHub && (!!liftTabs || inlineTabs) && rawTabs.length > 0;
  const liftSig = wantLift ? rawTabs.map(t => [t.key, t.label, t.badge ?? '', (t.children || []).map(c => `${c.key}:${c.label}:${c.badge ?? ''}`).join(',')].join('\u0001')).join('\u0002') + '\u0003' + String(tab ?? '') : null;
  const setHubTabs = hubCtx?.setHubTabs;
  const dropHubTabs = hubCtx?.dropHubTabs;
  const addTabHost = hubCtx?.addTabHost;
  /* 🧭 30/12 กลุ่มแท็บ (`children`) ของหัวเพจจริงบนจอคอม: แถวแท็บ = ชื่อกลุ่ม · แท็บในกลุ่ม = ตัวเลือกหน้าย่อยในแถว 2 (UI §6.80) */
  const ownGroup = !inHub && compact && inlineTabs && ownTabsInPage && activeGroup ? activeGroup : null;
  const groupSig = ownGroup ? ownGroup.children.map(c => `${c.key}\u0001${c.label}\u0001${c.badge ?? ''}`).join('\u0002') + '\u0003' + String(tab ?? '') : null;
  useLayoutEffect(() => {
    if (!setHubTabs) return;
    if (wantLift) setHubTabs(phId, { explicit: !!liftTabs, select: liftTabs === 'select', tabs: rawTabs, tab, onTab: (k) => onTabRef.current?.(k) });
    else if (ownGroup) setHubTabs(phId, { own: true, tabs: ownGroup.children, tab, onTab: (k) => onTabRef.current?.(k) });
    else dropHubTabs?.(phId);
  }, [setHubTabs, dropHubTabs, phId, liftSig, groupSig]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => dropHubTabs?.(phId), [dropHubTabs, phId]);
  const canHostTabs = !inHub && compact && (!ownTabsInPage || inlineTabs);
  useLayoutEffect(() => (canHostTabs && addTabHost ? addTabHost({ own: ownTabsInPage, multi: inlineTabs }) : undefined), [canHostTabs, addTabHost, ownTabsInPage, inlineTabs]);
  const lifted = wantLift && !!hubCtx?.tabHosted && (hubCtx.hubTabs?.id === phId || hubCtx.subSets.some(x => x.id === phId));   // (หัวเพจใน hub) แท็บของเราไปอยู่แถว 2 ของหัวเพจจริงแล้ว
  const lift = canHostTabs ? (hubCtx?.hubTabs || null) : null;                       // (หัวเพจจริง) แท็บที่รับฝากมาวาด
  const tabsInPage = ownTabsInPage || !!lift;   // แถว 2 มีแถบแท็บไหม
  /* 🧩 08/12 (คำสั่ง user "row ใต้ header หลากหลายรูปแบบมาก อยากให้มีมาตรฐานกลาง" · เลือกข้อแรกทั้ง 3 ข้อ · UI §6.8.1):
     **แถว 2 แบบเดียวทุกหน้าเดี่ยว** = [แท็บ (◀ ▶ เฉพาะตอนล้น)] … [🔍] [ปุ่มเครื่องมือที่หน้าส่งมาจริง] │ [ปุ่มคำสั่ง `actions`]
     ① ปุ่มที่หน้าไม่ใช้ = ไม่วาด (เลิกช่องจาง 7 ช่อง + ◀ ▶ จางของ std 27/11)
     ② `actions` ย้ายจากแถวชื่อหน้าลงท้ายแถว 2 (แถวชื่อหน้าไม่มีปุ่มอีก) — ยังติด `data-ph="actions"` ให้ stdsweep ตรวจ "ห้ามมีตัวกรอง"
     ③ หน้าที่มี `filters=` ก็ตรึงด้วย — แถว 2 + แถบกรองค้างบนจอด้วยกัน (เดิม 26/11 ไม่ตรึงเลย) · 🔍 ไม่มีเมื่อมี filters (แถบกรองมีช่องค้นหาเอง)
     · มือถือ (เฉพาะหมวดกะทัดรัด): แถว 2 ถือแท็บ + 🔍 · เครื่องมือ/ปุ่มคำสั่งลงแถวถัดไปชิดขวา (อยู่แถวเดียวกับแท็บ = แท็บเหลือกว้าง 0) */
  const compactSticky = compact;
  /* 📐 std ตามหมวด (27/11 · `STD_LAYOUT_GROUPS`) — เหลือแค่: ปุ่มเครื่องมือเป็นไอคอนทุกขนาดจอ · ชื่อหน้า+breadcrumb แถวเดียว · Detail Bar ขนาด sm (ดู stdOneRow/stdLine) */
  const std = stdExplicit || (compactSticky && inNavGroup(navItem, STD_LAYOUT_GROUPS));
  /* 🗂️ 26/11 (คำสั่ง user "แท็บอยู่ในหน้า · เมนูเป็นทางเข้า") — หน้าที่อยู่ในทะเบียน `NAV_SUB_TABS` **ยังวาดแถบแท็บในหน้าเสมอ**
     ข้อย่อยในแผงเมนูเป็น *ทางลัด* เข้าแท็บ (กดจากที่อื่นแล้วตกถึงแท็บนั้นเลย) ไม่ใช่ตัวสลับแท็บ
     — รอบ 24/11 เคยซ่อนแถบแท็บของหน้าพวกนี้ ⇒ สลับแท็บต้องเปิดแผง 2–3 คลิก และคนไม่เห็นว่าหน้านี้มีแท็บอะไรอีก (ถอดแล้ว · ด่าน `tabs-stay-in-page`) */
  /* 📍 Detail Bar (24/11 รอบ 4 · คำสั่ง user "ถัดจาก breadcrumb = Detail Bar: S401, S402…") — ใต้ breadcrumb
     รายการมาจากหน้า (`useNavSubItems(path, tab, query, items)` — ข้อมูลจริงของแท็บนั้น ไม่เดา) · กด = ตั้ง `?<query>=` (ตัวกรองเดียวกับช่องบนจอ)
     · ตอนนี้มีเฉพาะแท็บที่จัดกลุ่มตามพื้นที่ SAP (user เลือก "แสดงเฉพาะหน้าที่มีพื้นที่ SAP") · ไม่มีรายการ = ไม่วาดแถบ
     · แถวเดียว + ◀ ▶ เมื่อล้น (`TabBar scroller`) · ตรึงบนตอนเลื่อนจอ + ปุ่ม 🔍 ท้ายแถบ */
  /* 🗂️ 27/11 (คำสั่ง user "เมนูย่อยใน sidebar ยังมีแค่ของสโตร์"): หน้าเดี่ยวที่มีแท็บประกาศแท็บให้แผงเมนูวาดเป็นข้อย่อย (ทางลัด ?tab=)
     ทำที่ของกลางจุดเดียว — หน้าไม่ต้องขึ้นทะเบียน · hub/หน้าลูกใน hub ไม่ประกาศ (แท็บชั้นใน ไม่ใช่ของเมนู) */
  const tabSig = topTabs.map(t => `${t.key}\u0001${t.label}`).join('\u0002');
  useEffect(() => { if (!inHub && navItem && topTabs.length) publishNavTabs(pathname, rawTabs); }, [inHub, !!navItem, pathname, tabSig]);   // eslint-disable-line react-hooks/exhaustive-deps
  const navLive = useNavSubItemsStore();
  const setUrl = useMergeParams();
  const detail = compactSticky ? (navLive[`${pathname}|${tab ?? ''}`] || null) : null;
  const detailItems = detail && detail.items.length ? detail.items : null;
  const detailKey = detailItems ? `${pathname}|${tab ?? ''}` : null;
  useEffect(() => { if (!detailKey) return undefined; setDetailBarShown(detailKey, true); return () => setDetailBarShown(detailKey, false); }, [detailKey]);   // 🧹 09/12 หน้าซ่อนตัวเลือกซ้ำในแถบกรอง (`useDetailBarShown`)
  const detailCur = detailItems ? (new URLSearchParams(search).get(detail.query) || '') : '';
  /* 📌 ค้างทั้งก้อน (25/11 หมวดกิจกรรม · `FULL_STICKY_GROUPS`) — Header + Detail Bar + Tool Bar ค้างที่ขอบบน top:0
     (ไม่ใช่ top ติดลบแบบ "ค้างเฉพาะแถบ") · ต้องอยู่ในโหมดกะทัดรัดอยู่แล้ว */
  const fullSticky = compactSticky && inNavGroup(navItem, FULL_STICKY_GROUPS);
  /* 🧰 Tool Bar (25/11) — ปุ่มคำสั่งชุดมาตรฐาน ตำแหน่งตายตัวขวาของแถว 2 · หน้าส่ง `tools=[{ key, label, onClick, disabled, glyph? }]`
     · ลำดับเรียงตาม `TOOL_ORDER` เสมอ ไม่ว่าหน้าส่งมาลำดับไหน (ผู้ใช้จำตำแหน่งได้ — คำสั่ง user) · ไม่ส่ง = ไม่มี */
  const rootRef = useRef(null);
  const ownSearch = !!(tools || []).some(t => t.key === 'search');   // หน้าส่งปุ่มค้นหาเอง = ไม่วาด 🔍 กลางซ้ำ
  /* 10/12 (user: หน้านี้ไม่มีอะไรให้ค้นหา แต่มีปุ่มค้นหา) — เดิมวาด 🔍 ทุกหน้าที่หัวเพจกะทัดรัด
     แล้วค่อยไปหาช่องตอน *กด* (ไม่เจอ = ขึ้นข้อความ 2.5 วิ) ⇒ ปุ่มลอยในหน้าที่ค้นอะไรไม่ได้เลย
     ⇒ ถาม DOM ก่อนว่ามีช่องเป้าหมายจริงไหม · ไม่มี = ไม่วาดปุ่ม */
  const hasTarget = useHasSearchTarget(rootRef, compactSticky && !ownSearch, String(tab ?? ''), CORE_SHELL && !isMobile && !inHub);
  const headerSearch = compactSticky && !ownSearch && !(CORE_SHELL && !isMobile && !inHub) && hasTarget ? <HeaderSearch rootRef={rootRef} tabKey={String(tab ?? '')} /> : null;
  /* 🧰 09/12 ปุ่มจากแผงลูก (`usePageTools` · Page.jsx) ต่อท้ายปุ่มของหน้า · คีย์ซ้ำ = ของหน้าชนะ · หัวเพจนี้วาด Tool Bar = ประกาศเป็นเจ้าบ้าน */
  const pageTools = useContext(PageToolsContext);
  const addToolHost = pageTools?.addHost;
  const drawsBar = compactSticky || (!inHub && !!(tools || []).length);   // 21/12 มือถือนอกหมวดกะทัดรัดก็วาด Tool Bar (แถวชื่อหน้า) ⇒ เป็นเจ้าบ้านรับปุ่มแผงลูกด้วย ไม่งั้นรีเฟรชขึ้น 2 ปุ่ม
  useEffect(() => (drawsBar && addToolHost ? addToolHost() : undefined), [drawsBar, addToolHost]);
  const addSearchHost = pageTools?.addSearchHost;
  const hasHeaderSearch = compactSticky && !ownSearch && hasTarget;   // 09/12 มี `filters=` ก็มี 🔍 (ช่องค้นหาในแถบกรองซ่อนแล้วพิมพ์ผ่าน 🔍 เหมือนกันหมด)
  useEffect(() => (hasHeaderSearch && addSearchHost ? addSearchHost() : undefined), [hasHeaderSearch, addSearchHost]);
  const ownToolKeys = new Set((tools || []).map(t => t.key));
  const childTools = drawsBar && pageTools ? pageTools.list.filter((t, i, a) => !ownToolKeys.has(t.key) && a.findIndex(x => x.key === t.key) === i)
    .map(t => (t.key === 'clear' ? { ...t, onClick: (e) => pageTools.list.filter(x => x.key === 'clear').forEach(x => x.onClick(e)) } : t)) : [];
  /* 🧭 ต้นแบบ Core: ชื่อหน้าอยู่แถบบนแล้ว · Tool Bar ครบ 6 ปุ่มคงที่ (ที่หน้าไม่มี = หรี่) · ค้นหาย้ายไปแถบบนช่องเดียว */
  const core = CORE_SHELL && !isMobile && !inHub;
  const allTools = core ? fillCoreTools([...(tools || []), ...childTools]) : [...(tools || []), ...childTools];
  /* 25/12 (UI §6.74): แถวแท็บถือเฉพาะ 7 ปุ่มคงที่ · ปุ่มเฉพาะหน้า (`extra` + `actions`) ลงแถวเพิ่มใต้แท็บชิดขวา · หน้าไม่มีแท็บ = อยู่แถวเดียวกันได้ */
  const extraRow = core && compactSticky && tabsInPage;
  /* 🧭 หัวเพจที่ส่ง `filters` = แถวที่ 2 ของหน้า ⇒ เส้นทางหน้าอยู่ซ้ายเหมือน `StdFilterBar` · หน้าฝังใน hub ต่อท้ายด้วยชื่อหน้าตัวเอง */
  const trail = CORE_SHELL && !isMobile && !!filters;
  const trailTail = (tabs || []).find(t => t.key === tab)?.label || (inHub && typeof title === 'string' ? title : '');
  const extraTools = extraRow ? allTools.filter(t => !CORE_TOOL_KEYS.includes(t.key)) : [];
  const toolBar = compactSticky && allTools.length ? <ToolBar tools={extraRow ? allTools.filter(t => CORE_TOOL_KEYS.includes(t.key)) : allTools} iconOnly={isTablet || (std && !core)} oneWord={core} /> : null;   // std (27/11 คำสั่ง user): ไอคอนทุกขนาดจอ · ชี้ค้าง = ชื่อปุ่ม (title)
  /* 🧰 21/12 `tools` ห้ามหายเงียบเมื่อหัวเพจไม่ได้วาดแถว 2 เอง (ด่าน `tools-never-dropped`)
     · หน้าลูกใน hub = ส่งขึ้น Tool Bar ของหัวเพจแม่ (ทะเบียนเดียวกับ `usePageTools`) · แม่ไม่มี Tool Bar = วาดท้ายแถบกรองของตัวเอง
     · หน้าเดี่ยวบนมือถือนอกหมวดกะทัดรัด = วาดที่แถวชื่อหน้า · เดิม 2 กรณีนี้ไม่วาดเลย ⇒ ปุ่มเพิ่ม/รีเฟรชหายทั้งหน้า */
  const hubHosted = usePageTools(inHub ? tools : null);
  const looseBar = !compactSticky && (tools || []).length && !(inHub && hubHosted) ? <ToolBar tools={[...tools, ...childTools]} iconOnly={isMobile} /> : null;
  /* actions = ปุ่ม "คำสั่งระดับหน้า" เท่านั้น (บันทึก/เพิ่ม/พิมพ์/โหมด TV) — ห้ามใส่ตัวกรอง (select/วันที่/ขอบเขต/สเกล)
     ตัวกรองต้องอยู่ `filters` ⇒ ลงใต้แถบแท็บเสมอ (UI-STANDARD §2 ลำดับแนวตั้ง · stdsweep ตรวจ data-ph) */
  const actionsBox = actions ? <div data-ph="actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>{actions}</div> : null;
  /* กลุ่มขวาของแถว 2 (08/12): 🔍 → เครื่องมือ → เส้นคั่น → ปุ่มคำสั่ง · ว่างทั้งหมด = ไม่มี (ห้ามวาดแถวเปล่า) */
  const row2Right = compactSticky && (headerSearch || toolBar || actionsBox) ? (
    <span data-ph="row2-right" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 'auto' }}>
      {headerSearch}{toolBar}
      {actionsBox && !extraRow && (headerSearch || toolBar) && <span aria-hidden="true" style={{ width: 1, height: 20, background: 'var(--border2)', margin: '0 2px', flexShrink: 0 }} />}
      {!extraRow && actionsBox}
    </span>
  ) : null;
  const row2After = isMobile ? headerSearch : row2Right;   // ของท้ายแถบแท็บ/Detail Bar
  const row2Below = compactSticky && isMobile && (toolBar || actionsBox) ? (
    <div data-ph="toolbar-row" className="ph-chrome" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, marginTop: tabsInPage ? -4 : 8 }}>{toolBar}{actionsBox}</div>
  ) : null;
  /* ปุ่มเฉพาะหน้า: หน้ามีแถวตัวกรอง (`StdFilterBar` / `FilterBar`) = ไปต่อท้ายแถวนั้น ใต้ปุ่มเพิ่ม/แก้ไข/ลบ · ไม่มี = แถวของตัวเอง — ห้ามเกิดแถวที่ 3 (user 25/12) */
  const extraSlot = pageTools?.extraSlot || null;
  /* 🧭 30/12 มีหน้าย่อยแต่หน้าไม่มีแถวตัวกรองติดใต้หัวเพจ (ไม่มีเลย / อยู่ใต้การ์ด) ⇒ หัวเพจวาดแถวที่ 2 เอง ตำแหน่งเดิมทุกหน้า */
  const subCount = canHostTabs && inlineTabs ? hubCtx?.subSets?.length || 0 : 0;
  const pageSlot = hubCtx?.pageSlot || null;
  const [farSlot, setFarSlot] = useState(null);   // แถวตัวกรองตัวแรกของหน้าที่อยู่ห่างหัวเพจ
  useLayoutEffect(() => {
    if (!subCount || !pageSlot) return undefined;
    const check = () => {
      const root = rootRef.current, row = pageSlot.closest('.filter-bar, .ui-filter-bar') || pageSlot;
      if (root && !root.contains(row) && row.getBoundingClientRect().top - root.getBoundingClientRect().bottom > 40) setFarSlot(pageSlot);
    };
    check();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    if (rootRef.current?.parentElement) ro?.observe(rootRef.current.parentElement);
    return () => ro?.disconnect();
  }, [subCount, pageSlot]);
  const headRow = subCount > 0 && (!pageSlot || farSlot === pageSlot);
  const extraBox = extraRow && (extraTools.length || actionsBox)
    ? <span data-ph="extra" className="ph-chrome" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>{!!extraTools.length && <ToolBar tools={extraTools} />}{actionsBox}</span> : null;
  const extraHere = extraBox && !extraSlot && !filters && !headRow ? <div data-ph="extra-row" className="ph-chrome" style={{ display: 'flex' }}>{extraBox}</div> : null;
  /* 📍 25/11 ("บางหน้าไม่มี") — หน้าที่ไม่มีแท็บและไม่มีรายการ Detail Bar ก็ยังมีแถว 2 ที่ถือ 🔍/เครื่องมือ/ปุ่มคำสั่งชิดขวา
     (ห้ามเดารายการให้หน้า) ⇒ ปุ่มค้นหาอยู่ใกล้มือเสมอตอนเลื่อนจอ · 08/12 ทุกหน้าเดี่ยว ไม่ผูกหมวดแล้ว · กลุ่มขวาว่าง = ไม่มีแถว */
  /* 🐞 05/12 แท็บย้ายไปเมนู (`tabsViaMenu`) = ในหน้าไม่มีแถบแท็บ ⇒ นับเป็น "ไม่มีแท็บ" ด้วย — เดิมเช็คแค่ `!topTabs.length`
     ⇒ 5S/CFO แท็บ Edit Data (ไม่มีรายการพื้นที่) ไม่มีแถวไหนถือ Tool Bar เลย ปุ่ม เพิ่ม/แก้ไข/ลบ หายทั้งแถว (ด่าน `tools-not-orphaned-when-tabs-via-menu`) */
  const emptyDetailRow = compactSticky && (!topTabs.length || tabsViaMenu) && !lift && !detailItems && !!row2Right;
  const sticky = compactSticky && (tabsInPage || !!detailItems || fullSticky || emptyDetailRow);
  const [stickTop, setStickTop] = useState(0);
  useLayoutEffect(() => {
    if (!sticky) return undefined;
    const root = rootRef.current;
    if (!root) return undefined;
    const measure = () => { if (fullSticky) { setStickTop(0); return; } const bar = root.querySelector('[data-tabbar], [data-detailbar]'); setStickTop(bar ? -bar.offsetTop : 0); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [sticky, !!detailItems, fullSticky]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* 📐 09/12 (user ทัก "ขอบขวาของ detail กับแถว header ไม่เท่ากัน"): เดิมรากเว้นขวา 52px กัน 🔔 **ตลอดเวลา** ที่เป็น sticky
     ⇒ แถว 2 + แถบกรองสั้นกว่าเนื้อหาข้างล่าง 52px ทั้งที่ 🔔 ลอยอยู่ระดับแถวชื่อหน้า ไม่ได้ทับ
     ⇒ เว้น 52px **เฉพาะตอนก้อนค้างบนจริง** (`stuck` — แถว 2 ขึ้นไปอยู่ระดับเดียวกับ 🔔 fixed top:10) · ไม่ค้าง = ขอบขวาตรงเนื้อหา
     วัดจาก `getBoundingClientRect().top <= stickTop` ฟัง scroll แบบ capture (ตัวเลื่อนอาจเป็น window หรือ <main>) */
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!sticky) { setStuck(false); return undefined; }
    const root = rootRef.current;
    if (!root) return undefined;
    const check = () => setStuck(root.getBoundingClientRect().top <= stickTop + 0.5);
    check();
    document.addEventListener('scroll', check, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', check, { capture: true });
  }, [sticky, stickTop]);
  const bellInset = sticky && stuck && !(fullSticky && !isMobile);   // ก้อนค้างบนทับระดับ 🔔 ⇒ เว้นขวา 52
  const leafLabel = stripIcon(tr((activeGroup ? activeGroup.children : rawTabs).find(t => t.key === tab)?.label));
  const tabLabel = activeGroup ? [stripIcon(tr(activeGroup.label)), leafLabel].filter(Boolean).join(' › ') : leafLabel;

  /* แท็บ = ของกลาง <TabBar audit> (06/11) — หน้าตาเดียวกับแถบในหน้าอื่นที่ใช้ TabBar · `audit` = data-tabbar/data-tab-ind ให้ stdsweep
     แถวลูกติด `data-subtab` = ของที่อนุญาตให้คั่นระหว่างแท็บกับแถบกรอง (stdsweep §2.1) */
  /* แท็บที่รับฝากมา (`lift`) ใช้กติกากลุ่มเดียวกับแท็บของตัวเอง */
  const liftView = () => {
    const raw = (lift.tabs || []).filter(Boolean);
    const grp = raw.find(t => Array.isArray(t.children) && t.children.some(c => String(c.key) === String(lift.tab)));
    return {
      tabs: raw.map(t => Array.isArray(t.children)
        ? { key: `grp:${t.key}`, label: t.label, badge: t.badge ?? sumBadge(t.children), title: t.title || t.children.map(c => stripIcon(tr(c.label))).join(' · ') }
        : t),
      value: grp ? `grp:${grp.key}` : lift.tab,
      onChange: (k) => { const g = String(k).startsWith('grp:') && raw.find(t => Array.isArray(t.children) && `grp:${t.key}` === k); lift.onTab(g ? g.children[0].key : k); },
      group: grp || null, cur: lift.tab, on: lift.onTab,
    };
  };
  /* 🧭 24/12 (คำสั่ง user "ทำไมมี 2 แถว · ต้องมีลูกศรเลื่อน" · ui-standard §4): แท็บแถวเดียว — กลุ่มกางเป็นแท็บลูกเรียงต่อกัน
     ไม่มีแถวลูก · ◀ ▶ อยู่ท้ายแถบเสมอ (สุดทาง = จาง) · `?shell=off` = 2 ชั้นแบบเดิม */
  const oneRow = v => (CORE_SHELL && compact && v.group !== undefined
    ? { tabs: lift.tabs.filter(Boolean).flatMap(t => (Array.isArray(t.children) ? t.children : [t])), value: v.cur, onChange: v.on }
    : v);
  const renderTabs = () => { const v = lift && !ownTabsInPage ? oneRow(liftView()) : { tabs: topTabs, value: topValue, onChange: onTop, group: ownGroup ? null : activeGroup || null, cur: tab, on: onTab }; return (
    <>
      {/* 24/11: โหมดกะทัดรัด = แถวเดียว + ปุ่ม ◀ ▶ เมื่อล้น · 08/12: กลุ่มขวา (🔍/เครื่องมือ/ปุ่มคำสั่ง) ท้ายแถบ */}
      <TabBar className="ph-chrome" tabs={v.tabs} value={v.value} onChange={v.onChange} audit
        {...(compact ? { scroller: true, after: row2After, arrows: CORE_SHELL ? 'always' : undefined } : null)} />
      {row2Below}
      {v.group && (
        <div data-subtab="1" className="ph-chrome" style={{ marginTop: -4 }}>
          <TabBar size="sm" tabs={v.group.children} value={v.cur} onChange={v.on} />
        </div>
      )}
    </>
  ); };

  /* 📱 มือถือ: แถบกรอง (`filters=`) ที่มีตัวกรอง ≥2 ตัว ⇒ พับเป็นแถบเดียว · ค้นหา/ของหลัง spacer/ปุ่ม hub โชว์เสมอ
     คืน null = ไม่พับ (จอคอม หรือมีตัวกรองตัวเดียว) ⇒ ผู้เรียก render แบบเดิมเป๊ะ (docs/MOBILE-UX-STANDARD.md §2 ข้อ 3) */
  const mobileFold = (f, extraTail) => {
    if (!isMobile || !f) return null;
    const { fold, search, tail } = splitFilterChildren(f);
    if (fold.length < 2) return null;
    return <MobileFilterFold search={search} tail={extraTail ? [...tail, extraTail] : tail}>{fold}</MobileFilterFold>;
  };

  // ใน hub + ไม่มีอะไรให้โชว์ (ไม่มีคำอธิบาย/ปุ่ม/แท็บ) ⇒ ไม่วาดกล่องเปล่ากินที่ 12px
  const hubActs = looseBar || actions ? <>{looseBar}{actions}</> : null;
  if (inHub && !hubActs && (!tabList.length || lifted) && !filters) return children ?? null;

  /* ใน hub: หน้าแม่แสดงชื่อ+คำอธิบายของแท็บแล้ว ⇒ หน้าลูกไม่แสดง `sub` ซ้ำ และปุ่มคำสั่งไปอยู่ท้ายแถบกรอง
     ⇒ ลำดับใต้แท็บของแม่ = [แท็บย่อย] → [แถบกรอง … ปุ่มคำสั่ง] → เนื้อหา เหมือนหน้าเดี่ยวทุกหน้า
     (stdsweep 24/09: คำอธิบาย/แถวปุ่มของหน้าลูกแทรกระหว่างแท็บกับแถบกรอง 48–67px) */
  if (inHub) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 'var(--ph-mb, 12px)' }}>
        {!!tabList.length && !lifted && renderTabs()}
        {(filters || hubActs) && (
          <div className={`filter-bar ph-chrome${trail ? ' has-trail' : ''}`} data-ph="filters" style={{ marginBottom: 0 }}>
            {trail && <CrumbTrail crumbs={trailTail ? [{ label: trailTail }] : []} />}
            {trail && <ExtraToolSlot header />}
            {mobileFold(filters, hubActs && <span key="hub-actions" data-ph="hub-actions" style={{ display: 'contents' }}>{hubActs}</span>) || <>
            {filters}
            {hubActs && <><span className="spacer" /><span data-ph="hub-actions" style={{ display: 'contents' }}>{hubActs}</span></>}
            </>}
          </div>
        )}
        {children}
      </div>
    );
  }

  const stdOneRow = std && !isMobile && !inHub && compact;   // ชื่อหน้า + breadcrumb แถวเดียว (ดูคอมเมนต์ที่แถวชื่อหน้า)
  const stdLine = std && !isMobile && !tabsInPage;   // 28/11: Detail Bar มีเส้นใต้เฉพาะช่วงแท็บ · Tool Bar อยู่นอกเส้น
  /* breadcrumb — ปกติอยู่บนสุด · หัวเพจกะทัดรัด (24/11 · คำสั่ง user) = ใต้ชื่อหน้า เหนือแถบแท็บ */
  const crumbs = breadcrumb && navItem && !inHub ? (
        <div className="ph-chrome" style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)',
          /* 📱 มือถือโหมดกะทัดรัด: breadcrumb บรรทัดเดียว ตัด … (ชื่อหมวดยาวพับ 2 บรรทัด = หัวเพจที่ค้างบนสูงเกิน 25% จอ · ด่าน mobilesweep)
             ชื่อหน้า/แท็บยังเห็นครบ (ชื่อหน้าอยู่แถวบน · แท็บอยู่แถบแท็บ) · ชี้ดูชื่อหมวดเต็มได้ที่ title */
          ...(isMobile && compact ? { flexWrap: 'nowrap', overflow: 'hidden', whiteSpace: 'nowrap' } : null) }}>
          <button onClick={() => navigate('/')} style={{
            background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--muted)', fontSize: 12,
          }}><Icon glyph="🏠" size={12} style={{ marginRight: 4 }} />{tr('หน้าหลัก')}</button>
          <span>›</span>
          {/* มือถือโหมดกะทัดรัด: ชื่อหมวดย่อเป็น … (ชื่อหมวดยาวถูกบีบหายเมื่อแถวเดียว — ด่าน mobilesweep) · ชื่อเต็มอยู่ที่ title */}
          <span title={tr(navItem.group)}>{isMobile && compact ? '…' : tr(navItem.group)}</span>
          <span>›</span>
          <span style={{ color: 'var(--text)', fontWeight: 700 }}>{tr(navItem.label)}</span>
          {tabLabel && <><span>›</span><span style={{ color: 'var(--text2)' }}>{tabLabel}</span></>}
        </div>
  ) : null;

  /* 📍 แถว Detail Bar รายการพื้นที่ (SAP) — มีแท็บในหน้า = แถวถัดจากแท็บ (กลุ่มขวาอยู่ที่แถบแท็บแล้ว) · ไม่มีแท็บ = แถวนี้ถือกลุ่มขวาแทน */
  const detailRow = detailItems ? (
      <div data-detailbar="1" className="ph-chrome" style={stdLine ? { display: 'flex', alignItems: 'center', gap: 8 } : undefined}>
        <TabBar scroller
          tabs={[...(detail.all ? [{ key: '__all', label: tr('ทั้งหมด') }] : []), ...detailItems.map(it => detailTab(it))]}
          value={detailCur || (detail.all ? '__all' : String(detailItems[0].key))}
          onChange={(k) => setUrl({ [detail.query]: k === '__all' ? null : k }, { replace: true })}
          /* 28/11 (คำสั่ง user): std จอคอม = แท็บขนาด sm · เส้นใต้ลากเฉพาะช่วงแท็บ (◀ … ▶) **ไม่ลากใต้กลุ่มขวา** ⇒ กลุ่มขวาแยกออกนอก TabBar (ดู stdLine) */
          {...(stdLine ? { size: 'sm', style: { borderBottom: '1px solid var(--border)', flex: 1, minWidth: 0 } } : null)}
          after={stdLine || tabsInPage ? undefined : row2After} />
        {stdLine && row2After}
        {!tabsInPage && row2Below}
      </div>
  ) : null;

  return (
    /* `data-ph-root` = ก้อนหัวเพจทั้งก้อน (ชื่อ + คำอธิบาย + แถบแท็บ + filters/actions ของหัว)
       🔴 ตัวตรวจลำดับ (`audit/stdsweep.mjs`) ต้องวัด "ก้นของก้อนนี้" ไม่ใช่ก้นของ `h1`
          ไม่งั้นคำอธิบายใต้ชื่อหน้า (`sub=`) จะถูกนับเป็น "ของแทรกเหนือแถบกรอง" ทุกหน้า
          (เจอจริง 20/10: รายงาน 19 มุมมอง ซึ่งส่วนใหญ่เป็น false positive จากเหตุนี้) */
    <div data-ph-root="1" ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: stdOneRow ? 6 : 10, marginBottom: 'var(--ph-mb, 12px)',
      /* 📌 sticky: พื้นทึบกันเนื้อหาทะลุ · z ต่ำกว่าแผงเมนู (997+) / กระดิ่ง (1200) · เว้นขวาพ้น 🔔 ให้แถบแท็บ (ชื่อหน้าย้ายมาเว้นที่นี่แทน) */
      ...(sticky ? { position: 'sticky', top: stickTop, zIndex: 50, background: 'var(--bg)',
        /* 28/11: ค้างทั้งก้อน (กิจกรรม) จอคอม = Tool Bar ชิดขวาสุด — 🔔 ลอยอยู่ระดับแถวชื่อหน้า ไม่ทับแถว Tool Bar · 09/12: เว้นเฉพาะตอนค้าง (`bellInset`) */
        paddingRight: bellInset ? 52 : 0 } : null) }}>
      {!compact && !core && crumbs}

      {(!inHub || sub || actions) && !(core && compactSticky) && (
      <div className="ph-chrome" style={{
        display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
        justifyContent: 'space-between', paddingRight: (inHub || bellInset || (sticky && fullSticky)) ? 0 : 52,   // กัน 🔔 ทับ (UI §7) — ใน hub หัวของแม่กันให้แล้ว · ค้างบน = รากเว้นให้แล้ว (09/12)
      }}>
        <div style={{ minWidth: 0 }}>
          {!inHub && (
            /* 📱 มือถือ: nowrap (15/10 · handheld 360px) — `wrap` ⇒ ชื่อยาวโดนดันทั้งก้อนลงบรรทัดใหม่ เหลือไอคอนลอยบรรทัดเดียว
               (ScrapReport/AM) · nowrap = ชื่อตัดบรรทัด "ในตัวเอง" ข้างไอคอน
               🔴 จอคอม = แบบเดิมเป๊ะ (เคยใช้ทั้ง 2 จอ ⇒ ชิป MOCKUP ใน title ของ /group-overview ชิดชื่อขึ้น 9px · desktopdiff จับได้) */
            isMobile ? (
              <h2 style={{ margin: 0, fontSize: 19, display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'nowrap' }}>
                {icon && <Icon glyph={icon} size={19} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />}<span style={{ minWidth: 0 }}>{tr(title)}</span>
              </h2>
            ) : (
            stdOneRow ? (
              /* 📐 std จอคอม (27/11 · คำสั่ง user "ส่วนหัวใช้พื้นที่เปลือง ขยับขึ้นอีก"): ชื่อหน้า + breadcrumb แถวเดียว ⇒ Detail Bar / Tool Bar ขึ้นมาแถวที่ 2 */
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 20, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
                  {icon && <Icon glyph={icon} size={19} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />}{tr(title)}
                </h2>
                {crumbs}
              </div>
            ) : (
            <h2 style={{ margin: 0, fontSize: 23, display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              {icon && <Icon glyph={icon} size={22} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />}{tr(title)}
            </h2>
            ))
          )}
          {sub && !compact && <SubLine text={tr(sub)} marginTop={inHub ? 0 : 3} />}
        </div>
        {/* 08/12: หัวเพจกะทัดรัด = แถวชื่อหน้าไม่มีปุ่ม (ปุ่มคำสั่งอยู่กลุ่มขวาของแถว 2) · โหมดอื่น (มือถือหมวดทั่วไป) = ปุ่มคำสั่งท้ายแถวชื่อหน้าเหมือนเดิม */}
        {!compactSticky && looseBar}
        {!compactSticky && actionsBox}
      </div>
      )}

      {compact && !stdOneRow && !core && crumbs}

      {/* 📍 แถว 2 เมื่อไม่มีแท็บ/ไม่มีรายการ Detail Bar — ถือกลุ่มขวาอย่างเดียว (ไม่วาด ◀ ▶ จางแบบ std 27/11) · "ทั้งหมด" = ล้างตัวกรอง */}
      {emptyDetailRow && (
        <div data-detailbar="1" className="ph-chrome" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
          minHeight: 36, paddingBottom: 2, borderBottom: '1px solid var(--border)' }}>
          {row2After}
        </div>
      )}
      {emptyDetailRow && row2Below}

      {tabsInPage && renderTabs()}
      {/* 📍 Detail Bar รายการพื้นที่ SAP — ใต้แถบแท็บ (มีแท็บ) หรือเป็นแถว 2 เอง (ไม่มีแท็บ) */}
      {detailItems && detailRow}

      {/* ── ลำดับแนวตั้งตายตัวทุกหน้า: breadcrumb → ชื่อหน้า|ปุ่มคำสั่ง → แท็บ → แถบกรอง → เนื้อหา ──
          (user 24/09: "ลำดับยังโดดไปมา เดี๋ยวแท็บมาก่อนช่องค้นหา บางหน้าค้นหาอยู่บนสุดก่อนแท็บ") */}
      {extraHere}
      {headRow && <div className="ui-filter-bar ph-chrome" data-ph="subrow" style={{ margin: '6px 0 0' }}><CrumbTrail /><div className="ui-filter-group"><ExtraToolSlot head /></div></div>}
      {extraBox && extraSlot && createPortal(extraBox, extraSlot)}
      {filters && <div className={`filter-bar ph-chrome${trail ? ' has-trail' : ''}`} data-ph="filters" style={{ marginTop: 2, marginBottom: 0 }}>{trail && <CrumbTrail crumbs={trailTail ? [{ label: trailTail }] : []} />}{mobileFold(filters) || filters}{trail && <ExtraToolSlot header />}</div>}
      {children}
    </div>
  );
}
