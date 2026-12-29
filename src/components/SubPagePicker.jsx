/* ══ 🧭 SubPagePicker — ตัวเลือก "หน้าย่อย" ในแถวที่ 2 (2026-12-30 · user "ดำเนินการ" · UI §6.80) ══════════
   แท็บหลักของหน้าต้องอยู่ที่เดิมเสมอ ⇒ แท็บย่อย (หน้าลูกใน hub / แท็บในกลุ่ม `children`) ไม่แทรกในแถวแท็บอีก
   มาอยู่ถัดจากเส้นทางหน้า ซ้ายของแถวตัวกรอง ตำแหน่งเดียวทุกหน้า · ยังเป็นแถบแท็บแถวเดียว (ห้ามมีแถวที่ 2 ของแท็บ)
   · ≤5 ตัวเลือก = ปุ่มเรียง · มากกว่านั้น หรือแถวแคบจนตกบรรทัด = ช่องเลือก
     (`liftTabs="select"` = เป็นช่องเลือกเสมอ สำหรับแถวที่มีปุ่มเลือกชุดอื่นอยู่แล้ว)
   · `CrumbTrail` วาดให้แล้ว — หน้าไม่ต้องใส่เอง · ข้อมูลมาจาก `PageHeader` ผ่าน `PageToolsContext.subSets` */
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { PageToolsContext } from './Page';
import Segmented from './Segmented';
import useTightRow from '../utils/useTightRow';
import useLang from '../utils/useLang';
import { stripIcon } from './Icon';

const isOn = (a, b) => String(a) === String(b);
const text = (t, tr) => `${stripIcon(tr(t.label))}${t.badge ? ` (${t.badge})` : ''}`;

export default function SubPagePicker() {
  const { tr } = useLang();
  const ctx = useContext(PageToolsContext);
  const sets = ctx?.subSets || [];
  const slot = ctx?.extraSlot || null;
  const ref = useRef(null);
  const [own, setOwn] = useState(false);       // แถวนี้คือแถวที่ 2 ของหน้าไหม (หน้าที่มีแถวตัวกรองหลายแถว = วาดที่แถวแรกแถวเดียว)
  useLayoutEffect(() => { setOwn(!!slot && !!ref.current?.closest('.filter-bar, .ui-filter-bar')?.contains(slot)); }, [slot]);
  const tight = useTightRow(ref, own, sets.map(x => x.tabs.map(t => `${t.key}${t.label}`).join()).join('|'));

  return (
    <span ref={ref} className="sub-page" data-subpage={own && sets.length ? '1' : undefined}>
      {own && sets.map((s, i) => {
        const flat = s.tabs.flatMap(t => (Array.isArray(t.children) ? t.children : [t]));
        const pick = (k) => { const t = flat.find(x => isOn(x.key, k)); if (t) s.onTab(t.key); };
        const label = i ? tr('มุมมอง') : tr('หน้าย่อย');
        if (flat.length <= 5 && !tight && !s.select) {
          return <Segmented key={s.id} label={label} value={s.tab} onChange={pick} options={flat.map(t => ({ value: t.key, label: text(t, tr), title: t.title }))} />;
        }
        const opt = t => <option key={t.key} value={t.key}>{text(t, tr)}</option>;
        return (
          <select key={s.id} className="ui-fld" aria-label={label} value={String(s.tab ?? '')} onChange={e => pick(e.target.value)}>
            {!flat.some(t => isOn(t.key, s.tab)) && <option value={String(s.tab ?? '')}>{label}</option>}
            {s.tabs.map(t => (Array.isArray(t.children) ? <optgroup key={t.key} label={stripIcon(tr(t.label))}>{t.children.map(opt)}</optgroup> : opt(t)))}
          </select>
        );
      })}
    </span>
  );
}
