/* ══ 👥 ผังทีมกิจกรรม (ของกลางทุกกิจกรรม · 29/11 คำสั่ง user "ส่วนทีม ต้องการแบบนี้" + สไลด์ Organization 2026) ══
   ส่วน 1 = คณะกรรมการ: สายกลาง ประธาน → รองประธาน → ผู้ประสานงาน (การ์ดซ้อนลงมา มีเส้นต่อ)
            · **ที่ปรึกษาอยู่ฝั่งขวา** เป็นป้ายเขียวมน (กี่ท่านก็ได้ตามกิจกรรม · ไม่มี = ไม่มีคอลัมน์)
   ส่วน 2 = ทีมย่อย: เส้นแนวนอน + เส้นลงแต่ละทีม · หัวทีม = แถบเขียวทึบ (ชื่อทีม · จำนวน) · ใต้แถบ = การ์ดคนเรียงเป็นตาราง
            (หัวหน้าทีม → รองหัวหน้าทีม → สมาชิก · กลุ่มย่อยมีหัวกลุ่ม) · ทีมคนเยอะได้คอลัมน์กว้างกว่า (เหมือน Work Flow ในสไลด์)
   · ข้อมูล = แถวทีมของกิจกรรมนั้น ผ่าน `buildTeamChart` · ไม่มีคน = เขียนบนจอ ห้ามซ่อนช่อง
   · สีจาก token เท่านั้น · เส้นเชื่อม = --core-grid (เส้นตารางธีม Core) */
import { Fragment } from 'react';
import { tr } from '../utils/i18n';

const card = { background: 'var(--card)', border: '1px solid var(--core-grid, var(--border))', borderRadius: 'var(--r-md)', boxShadow: 'var(--shadow-sm)' };
const line = 'var(--core-grid, var(--border))';
const initial = (name) => String(name || '?').replace(/^(นาย|นางสาว|นาง|น\.ส\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, '').trim().charAt(0) || '?';
const CHAIN_TITLES = ['รองประธาน', 'ผู้ประสานงาน', 'ผู้จัดทำ', 'สมาชิกหลัก'];

function Avatar({ name }) {
  return (
    <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 'var(--r-sm, 6px)', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--green-dim)', border: `1px solid ${line}`, color: 'var(--text2)', fontWeight: 700, fontSize: 14 }}>{initial(name)}</span>
  );
}

/** การ์ดคน 1 ใบ · p = { employee_code, employee_name, sub? } · title = ตำแหน่งในกิจกรรม */
function Person({ p, title, strong = false }) {
  return (
    <div style={{ ...card, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, ...(strong ? { borderWidth: 2, borderColor: 'var(--green)' } : null) }}>
      <Avatar name={p.employee_name} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.employee_name || p.employee_code}>{p.employee_name || p.employee_code}</div>
        <div style={{ fontSize: 12, color: 'var(--text2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {tr(title)}{p.sub ? ` · ${p.sub}` : ''} <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>{p.employee_code}</span>
        </div>
      </div>
    </div>
  );
}

const Count = ({ n }) => (
  <span style={{ fontSize: 12, fontWeight: 700, padding: '0 8px', borderRadius: 999, background: 'var(--bg3)', color: 'var(--text2)', border: `1px solid ${line}` }}>{n}</span>
);
const Stub = () => <div aria-hidden="true" style={{ width: 1, height: 14, background: line, alignSelf: 'center' }} />;

/**
 * @param {{ committee: { chair: any[], second: { p: any, title: string }[] }, teams: { key: string, label: string, noLead?: boolean, lead: any[], vice: any[], members: { p: any, title: string, group?: string }[] }[],
 *   leadTitle?: string, viceTitle?: string, committeeTitle?: string, emptyText?: string }} props
 *   คนแต่ละคน = { employee_code, employee_name, sub? }
 */
export default function TeamOrgChart({ committee, teams, leadTitle = 'หัวหน้าทีม', viceTitle = 'รองหัวหน้าทีม', committeeTitle = 'คณะกรรมการ', emptyText }) {
  const total = committee.chair.length + committee.second.length + teams.reduce((s, t) => s + t.lead.length + t.vice.length + t.members.length, 0);
  if (!total) return <div style={{ ...card, padding: 16, color: 'var(--muted)', fontSize: 13 }}>{tr(emptyText || 'ยังไม่มีทีมของปีนี้ — เพิ่มที่ Setting → ทีม')}</div>;
  const advisors = committee.second.filter(x => x.title === 'ที่ปรึกษา');
  /* สายกลาง: ประธาน → รองประธาน → ผู้ประสานงาน (ตำแหน่งอื่นของคณะกรรมการต่อท้ายสาย) */
  const chain = [
    ...(committee.chair.length ? [{ title: 'ประธาน', people: committee.chair }] : []),
    ...CHAIN_TITLES.map(title => ({ title, people: committee.second.filter(x => x.title === title).map(x => x.p) })).filter(x => x.people.length),
    ...committee.second.filter(x => x.title !== 'ที่ปรึกษา' && !CHAIN_TITLES.includes(x.title)).map(x => ({ title: x.title, people: [x.p] })),
  ];
  return (
    <div style={{ ...card, padding: 20, display: 'flex', flexDirection: 'column', gap: 0, flexShrink: 0 }}>
      {/* ── ส่วน 1: คณะกรรมการ (กลาง) + ที่ปรึกษา (ขวา) ── */}
      <div style={{ display: 'grid', gridTemplateColumns: advisors.length ? 'minmax(0, 1fr) minmax(260px, 420px) minmax(0, 1fr)' : '1fr', gap: 16, alignItems: 'start' }}>
        {advisors.length > 0 && <div />}
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', maxWidth: 420, justifySelf: 'center' }}>
          <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>
            {tr(committeeTitle)} <Count n={committee.chair.length + committee.second.length} />
          </div>
          {chain.map((lvl, i) => (
            <div key={lvl.title} style={{ display: 'flex', flexDirection: 'column' }}>
              {i > 0 && <Stub />}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {lvl.people.map(p => <Person key={`${lvl.title}|${p.employee_code}`} p={p} title={lvl.title} strong={i === 0} />)}
              </div>
            </div>
          ))}
        </div>
        {advisors.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, justifySelf: 'end', width: '100%', maxWidth: 320 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{tr('ที่ปรึกษา')} · {advisors.length}</div>
            {advisors.map(({ p }) => (
              <div key={`a${p.employee_code}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px 6px 6px', borderRadius: 999, background: 'var(--green)', color: 'var(--card)', boxShadow: 'var(--shadow-sm)' }}>
                <span style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--card)', color: 'var(--green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>{initial(p.employee_name)}</span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 700, opacity: 0.9 }}>{tr('ที่ปรึกษา')}{p.sub ? ` · ${p.sub}` : ''}</span>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.employee_name || p.employee_code}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── ส่วน 2: เส้นต่อ + ทีมย่อย (แถบเขียว + การ์ดสมาชิก) ── */}
      {teams.length > 0 && <>
        <Stub />
        <div style={{ height: 1, background: line }} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
          {teams.map(t => {
            const people = [
              ...t.lead.map(p => ({ p, title: leadTitle, group: '' })),
              ...t.vice.map(p => ({ p, title: viceTitle, group: '' })),
              ...t.members,
            ];
            const n = people.length;
            const cols = Math.min(3, Math.max(1, Math.ceil(n / 4)));      // ทีมคนเยอะ = คอลัมน์กว้าง (สูงสุด 3 คอลัมน์การ์ด)
            return (
              <div key={t.key} style={{ flex: `${cols} 1 ${cols * 190}px`, minWidth: 'min(100%, 190px)', display: 'flex', flexDirection: 'column' }}>
                <Stub />
                <div style={{ background: 'var(--green)', color: 'var(--card)', padding: '7px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderRadius: 'var(--r-sm, 6px)' }}>
                  <span style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tr(t.label)}</span>
                  <span style={{ fontSize: 12, fontWeight: 800, padding: '0 8px', borderRadius: 999, background: 'var(--card)', color: 'var(--green)' }}>{n}</span>
                </div>
                {!t.lead.length && !t.noLead && <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 6 }}>{tr('ยังไม่มีหัวหน้าทีม')}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 190px), 1fr))', gap: 6, marginTop: 8 }}>
                  {people.map(({ p, title, group }, i) => (
                    <Fragment key={`${p.employee_code}|${title}|${p.sub || ''}`}>
                      {/* หัวกลุ่มย่อยของสมาชิก (เช่น 5ส ทีมตรวจประเมิน) — เต็มความกว้างตาราง */}
                      {group && group !== people[i - 1]?.group && (
                        <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginTop: 6, paddingBottom: 2, borderBottom: `1px dashed ${line}` }}>
                          <span>{tr(group)}</span><Count n={people.filter(m => m.group === group).length} />
                        </div>
                      )}
                      <Person p={p} title={title} strong={title === leadTitle} />
                    </Fragment>
                  ))}
                  {n === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '4px 0' }}>{tr('ยังไม่มีสมาชิก')}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </>}
    </div>
  );
}
