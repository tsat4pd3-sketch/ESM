/* ══ 🗓️ Smart Factory › Setting › ปฏิทินไลน์ — วันหยุด "รายไลน์" ทับปฏิทินบริษัท (07/12 · คำสั่ง user · loop smf01) ══
   user: "ปฏิทินวันหยุด ซึ่งบางไลน์หยุดบางไลน์ ไม่หยุด จะต้องออกแบบให้ซัพพอร์ต" · เคาะ: ทับรายไลน์ ใช้กับผลิต/OEE ก่อน
   · กดวัน = สลับ "ไลน์นี้ต่างจากบริษัท" (บริษัททำงาน → ไลน์หยุด / บริษัทหยุด → ไลน์ทำงาน) · กดซ้ำ = กลับไปตามบริษัท
   · ตัดสินผลผ่าน `lineDayState()` (utils/lineCalendar.js) ที่เดียว · ปฏิทินบริษัทแก้ที่ /company-calendar (ไม่แตะที่นี่)
   · เขียน = act_smf:manage (RLS คีย์เดียวกัน) · ทุกการเขียนผ่าน checkWrite/checkWriteRows */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import LineSelect from '../../components/LineSelect';
import { toast } from '../../components/Toast';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { loadCompanyCalendar, DAY_TYPE_META } from '../../utils/companyCalendar';
import { indexLineCalendar, lineDayState, loadLineCalendar } from '../../utils/lineCalendar';
import { useProductionLinesState } from '../../utils/useProductionLines';
import { getWorkDate } from '../../utils/workDate';
import { weekdaysShort } from '../../utils/dateFormat';
import { stamp } from '../activity5s/sections';
import BusyButton from '../../components/BusyButton';

const pad = (n) => String(n).padStart(2, '0');
const sel = { width: 'auto', padding: '5px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };

/** @param {{ canEdit: boolean, defaultLine?: string }} props */
export default function LineCalendarSetting({ canEdit, defaultLine = '' }) {
  const linesSt = useProductionLinesState();
  const lines = linesSt.rows || [];
  const [sp, setSp] = useSearchParams();
  const lineName = sp.get('line') || defaultLine;   // ผูก URL (?line=) — ลิงก์ตรงไปไลน์ได้
  const setLineName = (v) => { const n = new URLSearchParams(sp); if (v) n.set('line', v); else n.delete('line'); setSp(n, { replace: true }); };
  const [month, setMonth] = useState(getWorkDate().slice(0, 7));
  const [company, setCompany] = useState({ map: null, err: '' });
  const [cal, setCal] = useState({ key: '', rows: [], err: '' });
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);

  const [y, m] = month.split('-').map(Number);
  const nDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${month}-01`, to = `${month}-${pad(nDays)}`;
  const line = lines.find(l => l.name === lineName) || null;

  useEffect(() => {
    let alive = true;
    loadCompanyCalendar().then(map => { if (alive) setCompany({ map, err: '' }); }).catch(e => { if (alive) setCompany({ map: null, err: e?.message || String(e) }); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    loadLineCalendar(supabase, from, to).then(r => { if (alive) setCal({ key: `${from}|${tick}`, ...r }); });
    return () => { alive = false; };
  }, [from, to, tick]);

  const index = useMemo(() => indexLineCalendar(cal.rows), [cal.rows]);
  const days = useMemo(() => Array.from({ length: nDays }, (_, i) => `${month}-${pad(i + 1)}`), [month, nDays]);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();   // ช่องว่างหน้าวันที่ 1 (อาทิตย์ = 0)
  const loaded = cal.key === `${from}|${tick}`;
  const ownRows = line ? cal.rows.filter(r => r.line_id === line.id) : [];

  const toggle = async (date) => {
    if (!canEdit || !line || busy || !loaded || cal.err) return;
    const own = index.get(`${line.id}|${date}`);
    setBusy(true);
    let ok;
    if (own) {
      ok = checkWriteRows(await supabase.from('line_calendar').delete().eq('id', own.id).select('id'), tr('ลบวันของไลน์'));
    } else {
      const st = lineDayState({ lineName, date, index, lines, dayTypeMap: company.map });
      const dayType = st.working === false ? 'working' : 'off';
      ok = checkWrite(await supabase.from('line_calendar').insert([{ line_id: line.id, work_date: date, day_type: dayType, ...stamp() }]), tr('บันทึกวันของไลน์'));
    }
    setBusy(false);
    if (ok) { toast.success(tr('บันทึกปฏิทินไลน์แล้ว')); setTick(t => t + 1); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14 }}>🗓️ {tr('ปฏิทินวันหยุดรายไลน์')}</b>
        <LineSelect lines={lines} value={lineName} onChange={setLineName} placeholder={tr('— เลือกไลน์ —')} style={sel} />
        <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} aria-label={tr('เดือน')} style={sel} />
        <Link className="pg-btn" to="/company-calendar">{tr('ปฏิทินบริษัท')} ↗</Link>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('กดวัน = ไลน์นี้ต่างจากบริษัท (บริษัททำงาน → ไลน์หยุด · บริษัทหยุด → ไลน์ทำงาน) · กดซ้ำ = กลับไปตามบริษัท · ไลน์ลูกที่ไม่ได้ตั้ง = ตามไลน์แม่')}
        {' · '}{tr('ใช้กับจอผลิต / Smart OEE · ค่าแรง OT / เช็คชื่อ ยังใช้ปฏิทินบริษัท')}
      </div>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล Smart Factory (สิทธิ์ "act_smf:manage")')}</div>}
      {linesSt.loadFail && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('โหลดทะเบียนไลน์ไม่ได้')}</div>}
      {company.err && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('โหลดปฏิทินบริษัทไม่ได้')}: {company.err}</div>}
      {cal.err && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('โหลดปฏิทินไลน์ไม่ได้')}: {cal.err}</div>}
      {!line ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('เลือกไลน์ก่อน')}</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, maxWidth: 760 }}>
            {weekdaysShort().map(w => <div key={w} style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textAlign: 'center' }}>{w}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
            {days.map(d => {
              const st = lineDayState({ lineName, date: d, index, lines, dayTypeMap: company.map });
              const ct = company.map?.get?.(d);
              const off = st.working === false;
              const differs = st.source === 'line' || st.source === 'parent';
              const tone = differs ? (off ? 'amber' : 'green') : null;
              return (
                <BusyButton bare key={d} onClick={() => toggle(d)} disabled={!canEdit || busy || !loaded || !!cal.err}
                  title={`${d} · ${tr('บริษัท')}: ${st.company == null ? tr('ไม่รู้') : st.company ? tr('ทำงาน') : tr(DAY_TYPE_META[ct]?.label || 'วันหยุด')}${st.source === 'parent' ? ` · ${tr('ตามไลน์แม่')}` : ''}`}
                  style={{ minHeight: 58, padding: 4, textAlign: 'left', borderRadius: 'var(--r-sm, 6px)', cursor: canEdit ? 'pointer' : 'default',
                    border: `1px solid ${tone ? `var(--${tone}-line)` : 'var(--border)'}`, background: tone ? `var(--${tone}-dim)` : off ? 'var(--bg3)' : 'var(--card)', color: 'var(--text)' }}>
                  {/* ⏳ busy ตัวเดียวคุมทั้งตาราง ⇒ ส่งเป็น disabled · วงหมุนขึ้นเฉพาะช่องที่กด แทนบรรทัดสถานะ (UI §6.58 ข้อ 6, 11) */}
                  {(on) => (<>
                  <div style={{ fontSize: 13, fontWeight: 800, color: off ? 'var(--muted)' : 'var(--text)' }}>{Number(d.slice(8))}</div>
                  <div style={{ fontSize: 11, color: tone ? `var(--${tone})` : 'var(--muted)', fontWeight: differs ? 700 : 400 }}>
                    {on ? <span className="busy-spin" aria-hidden="true" />
                      : <>{st.working == null ? '–' : off ? tr('หยุด') : tr('ทำงาน')}{st.source === 'parent' ? ` · ${tr('แม่')}` : st.source === 'line' ? ` · ${tr('ไลน์')}` : ''}</>}
                  </div>
                  </>)}
                </BusyButton>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--text2)' }}>
            <span><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', verticalAlign: 'middle' }} /> {tr('ไลน์หยุด (บริษัททำงาน)')}</span>
            <span><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: 'var(--green-dim)', border: '1px solid var(--green-line)', verticalAlign: 'middle' }} /> {tr('ไลน์ทำงาน (บริษัทหยุด)')}</span>
            <span><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: 'var(--bg3)', border: '1px solid var(--border)', verticalAlign: 'middle' }} /> {tr('หยุดตามบริษัท')}</span>
            <span style={{ color: 'var(--muted)' }}>{tr('เดือนนี้ตั้งเฉพาะไลน์นี้')} {ownRows.length} {tr('วัน')}</span>
          </div>
        </>
      )}
    </div>
  );
}
