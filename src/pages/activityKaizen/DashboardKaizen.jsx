/* ══ 💡 Kaizen → Dashboard + Setting › เกณฑ์ประเมิน (06/12 · loop smf01) ══
   · summary = การ์ด 4 ใบ → กราฟ % ร่วมรายส่วนงาน (StdBarChart · เป้า 100%) → กราฟใบรายเดือน → ตารางรายแผนก (กดดูรายชื่อที่ยังไม่ร่วม)
     user 06/12 "พนักงานประจำจะต้องร่วมกิจกรรม 1 เรื่องต่อคน" ⇒ % = คนประจำที่มีใบ "อนุมัติแล้ว" ÷ คนประจำ (`participation`)
     ฐานคน = ทะเบียนพนักงานที่ยังทำงาน ณ วันนี้ · อ่านทะเบียนไม่ได้ = เขียนบอก ห้ามโชว์ 0%
   · works = การ์ดผลงาน (รูปก่อน/หลัง 16:9 คู่กัน) เฉพาะใบที่อนุมัติแล้ว
   · criteria = ตารางเกรด/รางวัลตามฟอร์ม FM-QSM-039 (อ่านอย่างเดียว · ค่าอยู่ `kaizen.js` ที่เดียว) */
import { useEffect, useMemo, useState } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { bkkDateStr } from '../../utils/workDate.js';
import StdBarChart from '../../components/StdBarChart';
import { tr } from '../../utils/i18n';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { useSignedUrls } from '../activityKyt/useKyt.js';
import { BUCKET } from './labels.js';
import KaizenSheet from './KaizenSheet';
import { INELIGIBLE, MAN_HOUR_RATE, SCORE_CRITERIA, gradeRanges, isPermanentCode, participation, unitLabel } from './kaizen.js';
import Icon from '../../components/Icon';

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 8px', textAlign: 'center', whiteSpace: 'nowrap' };
const td = { padding: '5px 8px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', textAlign: 'center', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
const tdl = { ...td, textAlign: 'left', whiteSpace: 'normal' };
const pctTxt = (v) => (v == null ? '-' : `${v.toFixed(0)}%`);
const tone = (p) => (p == null ? 'var(--muted)' : p >= 100 ? 'var(--green)' : p >= 80 ? 'var(--amber)' : 'var(--red)');

function Tile({ title, value, sub, color }) {
  return (
    <div style={{ ...card, borderLeft: `5px solid ${color || 'var(--border2)'}`, gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

/* 🚀 Kaizen 2.0 เฟส 1 (08/12) — สรุปโปรเจคปรับปรุง (ตาราง improvements · DR) ต่อท้ายภาพรวม
   นับเฉพาะโปรเจคที่เปิดในปีที่เลือก · ยอด Cost Saving ไม่ทำซ้ำที่นี่ (เจ้าของ = ส่วน "โปรเจคปรับปรุง")
   อ่านไม่ได้ = เขียนบอก ห้ามโชว์ 0 */
function ProjectSummary({ year }) {
  const [st, setSt] = useState({ rows: null, err: null });
  useEffect(() => {
    let alive = true;
    setSt({ rows: null, err: null });
    supabaseDR.from('improvements').select('id,status,do_started_at,created_at')
      .gte('created_at', `${year - 1}-12-31T17:00:00Z`).lt('created_at', `${year}-12-31T17:00:00Z`).limit(1000)
      .then(({ data, error }) => { if (alive) setSt(error ? { rows: null, err: error.message } : { rows: (data || []).filter(r => bkkDateStr(Date.parse(r.created_at)).startsWith(String(year))), err: null }); });
    return () => { alive = false; };
  }, [year]);
  const head = <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}><Icon glyph="🚀" size="1em" /> {tr('โปรเจคปรับปรุง')} {yearDisplay(year)}</div>;
  if (st.err) return <div style={{ ...card, color: 'var(--red)', fontSize: 13 }}>{head}{tr('อ่านโปรเจคปรับปรุงไม่ได้')} — {st.err}</div>;
  if (!st.rows) return <div style={{ ...card, color: 'var(--muted)', fontSize: 13 }}>{head}{tr('กำลังโหลด…')}</div>;
  const r = st.rows;
  const n = (f) => r.filter(f).length;
  const mon = r.filter(x => x.status === 'monitoring');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {head}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile title={tr('เปิดโปรเจค')} value={r.length} sub={tr('ทุกสถานะ (รวมยกเลิก)')} color="var(--accent)" />
        <Tile title={tr('กำลังติดตามผล')} value={mon.length} sub={`${tr('ลงมือแก้แล้ว')} ${mon.filter(x => x.do_started_at).length} · ${tr('ยังวางแผน')} ${mon.filter(x => !x.do_started_at).length}`} color="var(--amber)" />
        <Tile title={tr('สำเร็จ')} value={n(x => x.status === 'done')} sub={tr('ปิดโปรเจคแล้ว')} color="var(--green)" />
        <Tile title={tr('ยกเลิก')} value={n(x => x.status === 'cancelled')} sub={tr('ไม่นับเป็นผลงาน')} color="var(--border2)" />
      </div>
    </div>
  );
}

function Summary({ data, year }) {
  const mS = monthsShort();
  const [open, setOpen] = useState(null);
  const p = useMemo(() => participation({ kaizens: data.kaizens, employees: data.employees }), [data]);
  const bySection = useMemo(() => {
    const m = new Map();
    for (const u of p.units) {
      const s = m.get(u.section) || { section: u.section, headcount: 0, done: 0 };
      s.headcount += u.headcount; s.done += u.done; m.set(u.section, s);
    }
    return [...m.values()].filter(s => s.headcount).sort((a, b) => a.section.localeCompare(b.section, 'th'));
  }, [p]);
  const count = (st) => data.kaizens.filter(k => k.status === st).length;
  const reward = data.kaizens.filter(k => k.status === 'approved').reduce((s, k) => s + (k.reward_baht || 0), 0);
  const monthly = mS.map((name, i) => {
    const ks = data.kaizens.filter(k => Number(String(k.kaizen_date).slice(5, 7)) === i + 1);
    return { name, value: ks.length || null, inner: ks.length ? `${ks.filter(k => k.status === 'approved').length} ${tr('อนุมัติ')}` : undefined };
  });
  const units = [...p.units].sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1) || unitLabel(a).localeCompare(unitLabel(b), 'th'));
  const notYet = (u) => data.employees.filter(e => isPermanentCode(e.employee_id_code) && (e.section || '') === u.section && (e.department || '') === u.department
    && !p.doneCodes.has(String(e.employee_id_code))).map(e => ({ ...e, pending: p.pendingCodes.has(String(e.employee_id_code)) }));

  if (data.empErr) return <div style={{ ...card, color: 'var(--red)', fontSize: 13 }}>{tr('อ่านทะเบียนพนักงานไม่ได้ — คิด % ร่วมกิจกรรมไม่ได้ (ไม่ใช่ 0%)')}</div>;
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile title={`${tr('พนักงานประจำร่วมแล้ว')} ${yearDisplay(year)}`} value={pctTxt(p.total.pct)} sub={`${p.total.done} / ${p.total.headcount} ${tr('คน (มีใบอนุมัติแล้ว)')}`} color={tone(p.total.pct)} />
        <Tile title={tr('ยังไม่ร่วม')} value={Math.max(0, p.total.headcount - p.total.done)} sub={`${tr('ในนี้ส่งแล้วรอประเมิน/แก้ไข')} ${p.total.pending} ${tr('คน')}`} color={p.total.headcount - p.total.done > 0 ? 'var(--amber)' : 'var(--green)'} />
        <Tile title={tr('ใบรอตรวจ / รอประเมิน')} value={`${count('submitted')} / ${count('checked')}`}
          sub={`${tr('รอหัวหน้างาน')} ${count('submitted')} · ${tr('รอ ผจก.')} ${count('checked')} · ${tr('ส่งกลับ')} ${count('returned')} · ${tr('ไม่เข้าเกณฑ์')} ${count('rejected')}`}
          color={count('submitted') + count('checked') ? 'var(--amber)' : undefined} />
        <Tile title={tr('ใบอนุมัติแล้ว')} value={count('approved')} sub={`${tr('รางวัลรวม')} ${reward.toLocaleString()} ${tr('บาท')} · ${tr('ทั้งหมด')} ${data.kaizens.length} ${tr('ใบ')}`} />
      </div>
      <StdBarChart title={`${tr('% พนักงานประจำที่ร่วม Kaizen รายส่วนงาน')} ${yearDisplay(year)}`} color="var(--accent)" seriesLabel={tr('% ร่วมแล้ว')} unit="%" digits={0}
        data={bySection.map(s => ({ name: s.section, value: s.headcount ? (s.done / s.headcount) * 100 : null, inner: `${s.done}/${s.headcount}` }))}
        yMax={100} yTicks={[0, 25, 50, 75, 100]} yTitle={tr('% คนประจำที่มีใบอนุมัติแล้ว (กลางแท่ง = คน/คนทั้งหมด)')} tooltipName={tr('ร่วมแล้ว')}
        targets={[{ value: 100, label: 'Target 100%', legend: `${tr('เป้า')} 100% (${tr('1 เรื่อง/คน/ปี')})` }]} />
      <StdBarChart title={`${tr('ใบ Kaizen รายเดือน')} ${yearDisplay(year)}`} color="var(--blue)" seriesLabel={tr('ใบที่ส่ง')} unit={` ${tr('ใบ')}`} digits={0}
        data={monthly} yTitle={tr('จำนวนใบ (แท่งละ 1 เดือน ตามวันที่ในใบ · กลางแท่ง = อนุมัติแล้ว)')} tooltipName={tr('ใบที่ส่ง')} />
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('การร่วม Kaizen รายแผนก')} <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--muted)' }}>{tr('คลิกแถว = ดูรายชื่อที่ยังไม่ร่วม')}</span></div>
        <div style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', maxHeight: '60vh' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left' }}>{tr('ส่วนงาน › แผนก')}</th><th style={th}>{tr('คนประจำ')}</th><th style={th}>{tr('ร่วมแล้ว')}</th>
              <th style={th}>{tr('รอประเมิน')}</th><th style={th}>{tr('ยังไม่ส่ง')}</th><th style={th}>%</th>
            </tr></thead>
            <tbody>
              {units.map(u => {
                const k = `${u.section}|${u.department}`;
                return [
                  <tr key={k} onClick={() => setOpen(open === k ? null : k)} style={{ cursor: 'pointer', background: open === k ? 'var(--bg2-surf)' : undefined }}>
                    <td style={tdl}>{open === k ? '▾ ' : '▸ '}{unitLabel(u)}</td><td style={td}>{u.headcount}</td><td style={td}>{u.done}</td>
                    <td style={td}>{u.pending}</td><td style={td}>{u.headcount - u.done - u.pending}</td>
                    <td style={{ ...td, fontWeight: 700, color: tone(u.pct) }}>{pctTxt(u.pct)}</td>
                  </tr>,
                  open === k && (
                    <tr key={`${k}-x`}><td colSpan={6} style={{ ...tdl, fontSize: 12, color: 'var(--text2)' }}>
                      {notYet(u).map(e => `${e.name || e.employee_id_code}${e.pending ? ` (${tr('รอประเมิน')})` : ''}`).join(' · ') || tr('ร่วมครบทุกคนแล้ว')}
                    </td></tr>
                  ),
                ];
              })}
              {!units.length && <tr><td colSpan={6} style={{ ...tdl, color: 'var(--muted)' }}>{tr('ไม่พบพนักงานประจำในทะเบียน')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('พนักงานประจำ = รหัส 7 หลักในทะเบียนพนักงานที่ยังทำงาน (ผู้รับเหมาไม่นับ) · ทีม/QCC = ทุกคนในทีมนับว่าร่วม · นับเฉพาะใบที่ ผจก.ต้นสังกัดอนุมัติแล้ว · สังกัดตามทะเบียนปัจจุบัน')}
      </div>
    </>
  );
}

function Works({ data, year, q }) {
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return data.kaizens.filter(k => k.status === 'approved')
      .filter(k => !n || `${k.reg_no} ${k.employee_name} ${unitLabel(k)} ${k.title} ${k.before_text} ${k.after_text}`.toLowerCase().includes(n))
      .sort((a, b) => String(b.kaizen_date).localeCompare(String(a.kaizen_date)));
  }, [data, q]);
  const urls = useSignedUrls(BUCKET, list.flatMap(k => [k.before_path, k.after_path]));
  return (
    <>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{list.length} {tr('ผลงานที่อนุมัติแล้ว')} · {yearDisplay(year)}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(520px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        {list.map(k => <div key={k.id} style={card}><KaizenSheet k={k} urls={urls} compact /></div>)}
      </div>
      {!list.length && <div style={{ ...card, color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีผลงาน Kaizen ที่อนุมัติแล้วในปีนี้')}</div>}
    </>
  );
}

function GradeTable({ title, method, unit }) {
  const rows = gradeRanges(method);
  return (
    <div style={card}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <tbody>
            <tr><th style={{ ...th, textAlign: 'left' }}>{tr('เกรด')}</th>{rows.map(r => <th key={r.grade} style={th}>{r.grade}</th>)}</tr>
            <tr><td style={tdl}>{unit}</td>{rows.map(r => <td key={r.grade} style={td}>{r.max == null ? `${r.min.toLocaleString()} ${tr('ขึ้นไป')}` : `${r.min.toLocaleString()} - ${r.max.toLocaleString()}`}</td>)}</tr>
            <tr><td style={tdl}>{tr('รางวัล (บาท)')}</td>{rows.map(r => <td key={r.grade} style={{ ...td, fontWeight: 700 }}>{r.reward.toLocaleString()}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Setting › เกณฑ์ประเมิน (อ่านอย่างเดียว) */
export function KaizenCriteria() {
  return (
    <>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('ตามฟอร์ม FM-QSM-039 Rev.01 ด้านหลัง · ผจก.ต้นสังกัดเลือก 1 วิธีต่อใบ · ระบบคิดเกรด/รางวัลให้ · แก้เกณฑ์ = แจ้งผู้ดูแลระบบ')}</div>
      <GradeTable title={`ก1. ${tr('ผลลัพธ์ที่คำนวณเป็นเงินได้ — ชั่วโมงทำงานที่ลดลง (Economical Kaizen)')}`} method="hours" unit={tr('จำนวน ชม. คิดต่อปีปฏิทิน')} />
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Man-Hour TSAT P.4 = {MAN_HOUR_RATE} {tr('บาท/คน/ชั่วโมง (แสดงมูลค่าเทียบตอนประเมิน)')}</div>
      <GradeTable title={`ก2. ${tr('ผลลัพธ์ที่คำนวณเป็นเงินได้ — จำนวนบาท (Economical Kaizen)')}`} method="baht" unit={tr('จำนวนบาท')} />
      <GradeTable title={`ข. ${tr('ผลลัพธ์ที่คำนวณเป็นเงินไม่ได้ (NON Economical Kaizen) — คะแนนรวม 6 หัวข้อ')}`} method="score" unit={tr('คะแนนรวม')} />
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('หัวข้อให้คะแนน (ข) · ข้อละ 0-5')}</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>{tr('หัวข้อ')}</th>{[5, 4, 3, 2, 1, 0].map(n => <th key={n} style={th}>{n}</th>)}</tr></thead>
            <tbody>
              {SCORE_CRITERIA.map(c => <tr key={c.key}><td style={{ ...tdl, fontWeight: 700 }}>{tr(c.label)}</td>{[5, 4, 3, 2, 1, 0].map(n => <td key={n} style={{ ...tdl, fontSize: 12 }}>{tr(c.levels[n])}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      </div>
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('Kaizen ที่ไม่เข้าข่าย')}</div>
        {INELIGIBLE.map(r => <div key={r.value} style={{ fontSize: 13 }}>{r.value}. {tr(r.label)}</div>)}
      </div>
    </>
  );
}

/** @param {{ sec: string, year: number, yearPick: any, data: any, q: string }} p */
export default function DashboardKaizen({ sec, year, yearPick, data, q }) {
  if (!data) return <div style={card}>{yearPick}<div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div></div>;
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('Kaizen = พนักงานประจำ 1 เรื่อง/คน/ปี · ผ่านการประเมินของ ผจก.ต้นสังกัด')}</span>
      </div>
      {data.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      {sec === 'summary' && <Summary data={data} year={year} />}
      {sec === 'summary' && <ProjectSummary year={year} />}
      {sec === 'works' && <Works data={data} year={year} q={q} />}
    </>
  );
}
