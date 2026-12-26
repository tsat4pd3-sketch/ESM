/* ══ ✅ ตรวจประเมินตามพื้นที่ ในหน้าของแต่ละกิจกรรม (2026-12-26 · คำสั่ง user) ══
   "ตารางกลางใช้ร่วม แต่มันจะไปแสดงบนกิจกรรมนั้นๆ ไม่ใช่ไปรวม" ⇒ ไม่มีหน้ารวม · `pages/Activity.jsx` วาดตัวนี้ตามหัวข้อที่มี `audit` (`utils/activityPages.js`)
   · หัวข้อย่อย → ข้อตรวจ (กี่ข้อก็ได้) · คะแนน 1–5 · 5S ยังใช้หน้าและตารางของตัวเอง
   · สิทธิ์มาจากทีมของปี (`act_team`) ผ่าน `chk_rights` · 📄 docs/modules/activity-audit.md */
import { useState } from 'react';
import NoticeBar from '../../components/NoticeBar';
import { tr } from '../../utils/i18n';
import { Blank } from '../storeUsage/suUi';
import { loadBase, useLoad } from './useChk.js';
import { CheckTab, IssueTab, PeopleTab, ResultTab } from './tabs';
import FormTab from './FormTab';
import PlanTab from './PlanTab';

const PARTS = { check: CheckTab, issue: IssueTab, result: ResultTab, form: FormTab, plan: PlanTab };

/** @param {{ code: string, name: string, part: 'check'|'issue'|'result'|'form'|'plan'|'people', year: number, yearPick: any, tick: number, reload: () => void }} p */
export default function AuditSection({ code, name, part, year, yearPick, tick, reload }) {
  const [q, setQ] = useState('');
  const scope = `${code}|${year}`;
  const base = useLoad(part === 'people' ? null : scope, tick, () => loadBase(code, year));
  const Part = PARTS[part];
  return (
    <>
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      {part === 'people' ? <PeopleTab code={code} year={year} yearPick={yearPick} q={q} tick={tick} />
        : base.err ? <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {base.err}</NoticeBar>
          : base.data ? <Part key={scope} activity={{ code, name }} year={year} base={base.data} lead={yearPick} q={q} tick={tick} reload={reload} />
            : <Blank>{tr('กำลังโหลด…')}</Blank>}
    </>
  );
}
