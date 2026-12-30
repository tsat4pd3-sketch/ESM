import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';

/* ══ 📐 Page — กรอบหน้ามาตรฐาน (2026-09-24 · UI-STANDARD.md §1) ═══════════════════════
   เดิมแต่ละหน้าตั้ง padding/maxWidth เอง ได้ระยะขอบ 20+ แบบ · ความกว้างสูงสุด 12 ค่า
   ⇒ กดเปลี่ยนหน้าแล้วชื่อหน้า/แถบแท็บ "กระโดด" ซ้าย-ขวา 0–78px (audit 23/09)
   หลักการ: Nielsen heuristic #4 Consistency & Standards — ตำแหน่งเดียวกันทุกหน้า

   <Page>            กว้างมาตรฐาน (max 1800px) — หน้าทั่วไป / รายการ / dashboard
   <Page width="form">   ฟอร์ม/ตั้งค่าที่อ่านเป็นคอลัมน์เดียว (max 960px)
   <Page width="narrow"> กล่องเล็กกลางจอ (max 640px)
   <Page width="full">   ผัง/บอร์ดที่ต้องใช้เต็มจอ (ไม่จำกัดความกว้าง)

   • ระยะขอบอยู่ใน index.css (`.page-content`) ปรับตามจอ มือถือ/แท็บเล็ต/TV ให้แล้ว — ห้ามใส่ padding เองที่ราก
   • Page ซ้อน Page (หน้าที่ถูกฝังเป็นแท็บใน hub) = ชั้นในไม่เพิ่มขอบ (CSS `.page-content .page-content`)

   <Hub> — ครอบ "หน้าลูก" ที่ hub ฝังไว้เป็นแท็บ (PmHub/DailyChecker/EquipmentHub/LayoutSetup)
   ⇒ `PageHeader` ของหน้าลูกรู้ตัวว่าอยู่ใน hub แล้ว**ไม่วาดชื่อหน้า/breadcrumb ซ้ำ** (หัวซ้อน 2 ชั้น)
     เหลือแค่คำอธิบาย + ปุ่ม + แท็บย่อยของตัวเอง  (1 หน้า = 1 หัวเรื่องหลัก — WCAG 1.3.1 / 2.4.6)
   ════════════════════════════════════════════════════════════════════════════════════ */
export const HubContext = createContext(false);

export function Hub({ children }) {
  return <HubContext.Provider value>{children}</HubContext.Provider>;
}

/* ══ 🧰 usePageTools — แผงลูกส่งปุ่มขึ้น Tool Bar ขวาบนของหน้า (2026-12-09 · คำสั่ง user
   *"หน้ากิจกรรม มันมี Std Tool ทำไมไม่ขยายผลมา แผน-สโตร์ และไล่ขยายหน้าอื่นๆของฟังก์ชั่นนี้"*)
   เดิมทางเดียวคือหน้าแม่ส่ง `onTools` ลงไปทีละชั้น (StockTab 09/12) ⇒ แผงที่ฝังลึก (Monitoring/SAP/คิว) ไม่มีทางส่ง
   ⇒ `<Page>` ชั้นนอกสุดถือทะเบียนปุ่ม · `PageHeader` ที่วาด Tool Bar (หัวเพจเดี่ยวแบบกะทัดรัด) ประกาศตัวเป็น "เจ้าบ้าน"
     แล้วต่อปุ่มของแผงลูกท้ายปุ่มของหน้า (คีย์ซ้ำ = ของหน้าชนะ)
   · `const hosted = usePageTools([{ key:'import', label, onClick }, …])` — คืน `true` เมื่อหน้ามี Tool Bar จริง
     ⇒ แผงลูก**ซ่อนปุ่ม/ช่องค้นหาในเนื้อหน้า**เฉพาะตอน hosted (ช่องค้นหาใช้ `<SearchInput toToolBar={hosted}>` = ช่องซ่อน
       `data-tool-search` ที่ปุ่ม 🔍 ขวาบนพิมพ์ลง) · ไม่ hosted (ฝังในหน้าอื่น/hub/มือถือนอกหมวด) = หน้าตาเดิมเป๊ะ
   · Page ซ้อน Page ใช้ทะเบียนของชั้นนอกสุด (หน้าฝัง = ปุ่มขึ้นหัวเพจจริงของหน้า)
   · ปุ่มถอดเองตอนแผงลูก unmount (เปลี่ยนแท็บ) · คลิกเรียก onClick ล่าสุดเสมอ (ไม่ค้าง closure เก่า) */
export const PageToolsContext = createContext(null);

export function usePageTools(tools) {
  const ctx = useContext(PageToolsContext);
  const id = useId();
  const ref = useRef(tools);
  ref.current = tools;
  const sig = (tools || []).filter(Boolean).map(t => [t.key, t.label, t.glyph || '', t.disabled ? 1 : 0, t.why || '', typeof t.active === 'boolean' ? String(t.active) : ''].join('\u0001')).join('\u0002');
  const setTools = ctx?.setTools;
  const dropTools = ctx?.dropTools;
  useEffect(() => {
    if (!setTools) return;
    setTools(id, (ref.current || []).filter(Boolean).map(t => ({ ...t, onClick: (e) => (ref.current || []).find(x => x && x.key === t.key)?.onClick?.(e) })));
  }, [setTools, id, sig]);
  useEffect(() => () => dropTools?.(id), [dropTools, id]);
  return !!ctx?.hosted;
}

/** ➕ ฟอร์มเพิ่มในหน้า เปิดจากปุ่ม "เพิ่ม" บน Tool Bar (UI §6.75) — ไม่มี Tool Bar = ฟอร์มเปิดค้างแบบเดิม
 *  ฟอร์มที่เปิดจากปุ่มบน: ปุ่มส่งใช้คำว่า "บันทึก" + มีปุ่ม "ยกเลิก" (`inBar`) ห้ามใช้คำว่า "เพิ่ม" ซ้ำ */
export function useAddTool(enabled, label) {
  const [open, setOpen] = useState(false);
  const inBar = usePageTools(enabled ? [{ key: 'add', label, disabled: open, why: 'กำลังเพิ่มอยู่', onClick: () => setOpen(true) }] : null);
  return { inBar, show: open || !inBar, close: () => setOpen(false) };
}

/** ถาม "หัวเพจมีปุ่ม 🔍 ขวาบนไหม" — ใช้ตัดสินซ่อนช่องค้นหาในหน้า (`<SearchInput toToolBar>`)
 *  🔴 คนละคำถามกับ `usePageTools` (มี Tool Bar) — หัวเพจที่มี `filters=` มี Tool Bar แต่ไม่มี 🔍 ⇒ ซ่อนช่อง = ค้นไม่ได้เลย */
export const useToolBarHosted = () => !!useContext(PageToolsContext)?.searchHosted;

/** ปุ่มที่อยู่ในเนื้อหน้า แต่จอคอมให้ขึ้น Tool Bar แทน — ขึ้นได้ = ไม่วาด `children` */
export function PageTool({ tools, children }) {
  return usePageTools(tools) ? null : children;
}

/** ช่องท้ายแถวตัวกรองที่รับปุ่มเฉพาะหน้าจากหัวเพจ — `StdFilterBar` / `FilterBar` วาดให้แล้ว หน้าไม่ต้องใส่ */
export function ExtraToolSlot({ onOwner, header = false, head = false }) {
  const ctx = useContext(PageToolsContext);
  const add = head ? ctx?.setHeadSlot : ctx?.addExtraSlot;   // `head` = แถวที่ 2 ที่หัวเพจวาดเอง (หน้าไม่มีแถวตัวกรองติดหัวเพจ)
  const ref = useRef(null);
  const own = !!ctx?.extraSlot && ctx.extraSlot === ref.current;
  useEffect(() => { onOwner?.(own); }, [own, onOwner]);
  useEffect(() => {
    /* แถบกรองที่หน้าวางไว้ใน `filters=` ของหัวเพจ = แถวเดียวกับหัวเพจ ⇒ หัวเพจเป็นเจ้าของช่อง (กันเส้นทางหน้าขึ้นสองที่) */
    if (!add || !ref.current || ref.current.closest('[role="dialog"], .modal, .modal-overlay') || (!header && !head && ref.current.closest('[data-ph="filters"]'))) return undefined;
    if (head) { add(ref.current); return () => add(null); }
    return add(ref.current);
  }, [add, header, head]);
  return <span ref={ref} className="extra-slot" />;
}

function usePageToolsHost() {
  const [reg, setReg] = useState({});
  const [hosts, setHosts] = useState(0);
  const [searchHosts, setSearchHosts] = useState(0);
  const setTools = useCallback((id, list) => setReg(r => ({ ...r, [id]: list })), []);
  const dropTools = useCallback((id) => setReg(r => { if (!(id in r)) return r; const n = { ...r }; delete n[id]; return n; }), []);
  const addHost = useCallback(() => { setHosts(n => n + 1); return () => setHosts(n => Math.max(0, n - 1)); }, []);
  const addSearchHost = useCallback(() => { setSearchHosts(n => n + 1); return () => setSearchHosts(n => Math.max(0, n - 1)); }, []);
  /* 🗂️ 09/12 แท็บชั้นแรกของหน้าขึ้นแถวเดียวกับ Tool Bar (คำสั่ง user "ตามแนะนำ" · UI §6.8.1) — หัวเพจใน hub ที่ส่ง `liftTabs`
     ฝากแท็บไว้ที่นี่ · หัวเพจเดี่ยวที่ไม่มีแถบแท็บของตัวเอง (`addTabHost`) วาดให้ในแถว 2 · ช่องเดียว: ตัวแรกที่ฝากได้ไป ตัวอื่นวาดที่เดิม */
  /* 🔍 09/12 (user "ย้ายไปค้นหาที่แว่นขยายเหมือนกันหมด และตัดช่องค้นหาออก") — `<SearchInput>` ทุกตัวลงทะเบียนที่นี่ · ตัวแรก = เจ้าของปุ่ม 🔍
     (ซ่อนตัวเองแล้วให้ 🔍 พิมพ์ลง) · ตัวถัดไปในแท็บเดียวกันยังวาดในหน้า (🔍 พิมพ์ได้ช่องเดียว — ซ่อนหมด = ช่องที่ 2 ค้นไม่ได้) */
  const [searchBoxes, setSearchBoxes] = useState([]);
  const addSearchBox = useCallback((id) => { setSearchBoxes(a => (a.includes(id) ? a : [...a, id])); return () => setSearchBoxes(a => a.filter(x => x !== id)); }, []);
  /* 🧰 25/12 ที่วางปุ่มเฉพาะหน้าในแถวตัวกรอง (UI §6.74) — แถวแรกของหน้าได้ก่อน */
  const [slots, setSlots] = useState([]);
  const addExtraSlot = useCallback((el) => { setSlots(a => [...a, el]); return () => setSlots(a => a.filter(x => x !== el)); }, []);
  const [hubTabsReg, setHubTabsReg] = useState({});
  const [tabHosts, setTabHosts] = useState([]);
  const [headSlot, setHeadSlot] = useState(null);
  const setHubTabs = useCallback((id, v) => setHubTabsReg(r => ({ ...r, [id]: v })), []);
  const dropHubTabs = useCallback((id) => setHubTabsReg(r => { if (!(id in r)) return r; const n = { ...r }; delete n[id]; return n; }), []);
  const addTabHost = useCallback((h) => { setTabHosts(a => [...a, h]); return () => setTabHosts(a => a.filter(x => x !== h)); }, []);
  const lifts = useMemo(() => {
    const all = Object.keys(hubTabsReg).map(id => ({ id, ...hubTabsReg[id] }));
    const kids = all.filter(x => !x.own), explicit = kids.filter(x => x.explicit);
    return { own: all.filter(x => x.own), kids: explicit.length ? explicit : kids.slice(0, 1) };
  }, [hubTabsReg]);
  const hubTabs = lifts.kids[0] || null;
  /* 🧭 30/12 ชุด "หน้าย่อย" ที่ไปอยู่แถวที่ 2 (`SubPagePicker`) — หัวเพจมีแท็บเอง = ทุกชุดที่ฝากมา · ไม่มี = ชุดแรกเป็นแถบแท็บหลัก ที่เหลือลงแถว 2 */
  const subSets = useMemo(() => (tabHosts.some(h => h.multi) ? [...lifts.own, ...(tabHosts.some(h => h.own) ? lifts.kids : lifts.kids.slice(1))] : []), [tabHosts, lifts]);
  return useMemo(() => ({ setTools, dropTools, addHost, addSearchHost, list: Object.values(reg).flat(), hosted: hosts > 0, searchHosted: searchHosts > 0,
    setHubTabs, dropHubTabs, addTabHost, hubTabs, subSets, tabHosted: tabHosts.length > 0, addSearchBox, searchBoxOwner: searchBoxes[0] ?? null, addExtraSlot, setHeadSlot, pageSlot: slots[0] ?? null, extraSlot: headSlot ?? slots[0] ?? null }),
    [setTools, dropTools, addHost, addSearchHost, reg, hosts, searchHosts, setHubTabs, dropHubTabs, addTabHost, hubTabs, subSets, tabHosts, addSearchBox, searchBoxes, addExtraSlot, slots, headSlot]);
}

const WIDTHS = { wide: '', form: ' page-form', narrow: ' page-narrow', full: ' page-full' };

/* `top="flush"` (27/11 · มาตรฐานหน้ากิจกรรม · คำสั่ง user "Header ขยับขึ้นตรงแถวค้นหา Main bar เพื่อเพิ่มพื้นที่")
   = ลดขอบบนของหน้าให้หัวเพจตรงกับแถวบนสุดของ Main bar (จอคอม · มือถือไม่เปลี่ยน เพราะปุ่ม ☰ ลอยอยู่บนสุด) */
export default function Page({ width = 'wide', top, className = '', style, children }) {
  /* หน้าที่ตั้ง `gap` ที่ราก (flex column) ⇒ ระยะใต้ PageHeader = marginBottom 12 + gap = ซ้อน 2 ชั้น
     แถบกรองลงมาต่ำกว่าหน้าอื่น 12–15px (stdsweep 24/09) ⇒ ให้ gap เป็นตัวเว้นระยะตัวเดียว */
  const st = style && style.gap != null ? { '--ph-mb': '0px', ...style } : style;
  const parentTools = useContext(PageToolsContext);
  const toolsHost = usePageToolsHost();
  const box = (
    <div className={`page-content${WIDTHS[width] ?? ''}${top === 'flush' ? ' page-flush-top' : ''}${className ? ` ${className}` : ''}`} style={st}>
      {children}
    </div>
  );
  return parentTools ? box : <PageToolsContext.Provider value={toolsHost}>{box}</PageToolsContext.Provider>;
}
