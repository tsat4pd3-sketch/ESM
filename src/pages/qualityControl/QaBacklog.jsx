/* 📊 "งานค้างของฝ่ายคุณภาพ" บน Dashboard คุณภาพ (24/12 · UI-CONVENTIONS §6.69)
   การ์ดที่ย้ายมาจากแท็บเคลมลูกค้า + เครื่องมือวัด · ดูอย่างเดียว · สูตรอยู่ `utils/qaBacklog.js`
   · นับทั้งทะเบียน ณ ตอนนี้ (ไม่ตามช่วงวันที่) แต่ตามตัวเลือกไลน์ของแดชบอร์ด */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import StdOverview from '../../components/StdOverview';
import NoticeBar from '../../components/NoticeBar';
import { fetchAllPages } from '../../utils/fetchByIds';
import { isOpenQaDoc } from '../../utils/qaDocStatus';
import { claimRepeatSets, isCalOverdue, isCalSoon } from '../../utils/qaBacklog';
import { REPEAT_MONTHS } from '../../utils/peLink';
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';

/** `scopeNames` = ไลน์ที่ดูได้ (null = ทั้งโรงงาน) · `lineFilter` = '' คือทุกไลน์ */
export default function QaBacklog({ scopeNames, lineFilter }) {
  const [claims, setClaims] = useState(null);   // null = กำลังโหลด/โหลดไม่ได้ ⇒ การ์ดขึ้น —
  const [insts, setInsts] = useState(null);
  const [errs, setErrs] = useState([]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [c, i] = await Promise.all([
        fetchAllPages(() => supabase.from('qa_customer_claims').select('*'), { maxPages: 100 }),
        fetchAllPages(() => supabase.from('qa_instruments').select('id, status, line_name, last_calibrated, cal_freq_months'), { maxPages: 100 }),
      ]);
      if (!alive) return;
      const bad = (r) => r.error || (r.truncated ? tr('โหลดไม่ครบ') : '');
      setClaims(bad(c) ? null : c.rows);
      setInsts(bad(i) ? null : i.rows);
      setErrs([bad(c) && `${tr('เคลมลูกค้า')}: ${bad(c)}`, bad(i) && `${tr('เครื่องมือวัด')}: ${bad(i)}`].filter(Boolean));
    })();
    return () => { alive = false; };
  }, []);

  const c = useMemo(() => {
    if (!claims) return null;
    /* ขอบเขตเดียวกับแท็บเคลม — ใบที่ไม่ระบุไลน์ทุกคนเห็น · เลือกไลน์แล้ว = เฉพาะไลน์นั้น (เหมือนการ์ด NCR) */
    const list = claims.filter(x => (lineFilter ? x.line_name === lineFilter : !scopeNames || !x.line_name || scopeNames.includes(x.line_name)));
    const open = list.filter(isOpenQaDoc), today = localDateStr();
    const rep = claimRepeatSets(list, claims);
    return {
      total: list.length, open: open.length, sure: rep.sure.size, maybe: rep.maybe.size,
      late: open.filter(x => x.due_reply_date && x.due_reply_date < today && !x.replied_at).length,
      with8d: list.filter(x => x.capa_id).length,
    };
  }, [claims, scopeNames, lineFilter]);
  const cal = useMemo(() => {
    if (!insts) return null;
    const list = lineFilter ? insts.filter(x => x.line_name === lineFilter) : insts;
    return { soon: list.filter(isCalSoon).length, over: list.filter(isCalOverdue).length };
  }, [insts, lineFilter]);

  return (
    <div>
      {errs.length > 0 && <NoticeBar tone="bad" style={{ marginBottom: 10 }}>{tr('โหลดงานค้างไม่สำเร็จ')}: {errs.join(' · ')}</NoticeBar>}
      <h2 className="std-overview-h">{tr('งานค้างของฝ่ายคุณภาพ')}
        <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}> · {tr('ทั้งทะเบียน ณ ตอนนี้ ไม่ตามช่วงวันที่')}</span></h2>
      <StdOverview tiles={[
        { label: 'เคลมที่ยังไม่ปิด', value: c && c.open, unit: tr('ใบ'), tone: c?.open ? 'warn' : undefined },
        { label: 'เคลมเลยกำหนดตอบ', value: c && c.late, unit: tr('ใบ'), note: tr('ยังไม่ได้ตอบลูกค้า'), tone: c?.late ? 'bad' : undefined },
        { label: 'เคลมซ้ำ', value: c && c.sure, unit: tr('ใบ'), tone: c?.sure ? 'bad' : undefined,
          note: c?.maybe ? `+ ${tr('อาจซ้ำอีก')} ${c.maybe} ${tr('ใบ')}` : `${tr('พาร์ท+อาการเดิมใน')} ${REPEAT_MONTHS} ${tr('เดือน')}` },
        { label: 'เคลมที่ผูก 8D แล้ว', value: c && c.with8d, unit: tr('ใบ'), note: c ? `${tr('จากทั้งหมด')} ${c.total} ${tr('ใบ')}` : undefined },
        { label: 'เครื่องมือวัดใกล้ครบสอบเทียบ', value: cal && cal.soon, unit: tr('ตัว'), note: tr('ภายใน 30 วัน'), tone: cal?.soon ? 'warn' : undefined },
        { label: 'เครื่องมือวัดเกินกำหนด', value: cal && cal.over, unit: tr('ตัว'), note: tr('รวมที่ยังไม่เคยสอบเทียบ'), tone: cal?.over ? 'bad' : undefined },
      ]} />
    </div>
  );
}
