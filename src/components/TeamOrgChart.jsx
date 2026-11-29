/* ══ 👥 ผังทีมกิจกรรม (ของกลางทุกกิจกรรม · 29/11 คำสั่ง user "ส่วนทีม ต้องการแบบนี้" — ต้นแบบหน้า "ผังหน่วยงาน" ของระบบ Core) ══
   ส่วน 1 = คณะกรรมการ: ประธาน (การ์ดบนสุด) → แถวล่าง รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
   ส่วน 2 = ทีมย่อย (เส้นต่อจากคณะกรรมการ) คอลัมน์ละทีม: การ์ดหัวทีม (ชื่อทีม · จำนวนคน · หัวหน้าทีม) → รองหัวหน้าทีม → สมาชิก
   · ข้อมูล = แถวทีมของกิจกรรมนั้น (หน้าแม่ map ให้เป็นรูปเดียวกัน) · ไม่มีคน = เขียนบนจอ ห้ามซ่อนช่อง
   · สีจาก token เท่านั้น · เส้นเชื่อม = --core-grid (เส้นตารางธีม Core) */
import { tr } from '../utils/i18n';

const card = { background: 'var(--card)', border: '1px solid var(--core-grid, var(--border))', borderRadius: 'var(--r-md)', boxShadow: 'var(--shadow-sm)' };
const line = 'var(--core-grid, var(--border))';

function Avatar({ name }) {
  const ch = String(name || '?').replace(/^(นาย|นางสาว|นาง|น\.ส\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, '').trim().charAt(0) || '?';
  return (
    <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 'var(--r-sm, 6px)', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--green-dim)', border: `1px solid ${line}`, color: 'var(--text2)', fontWeight: 700, fontSize: 14 }}>{ch}</span>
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

/**
 * @param {{ committee: { chair: any[], second: { p: any, title: string }[] }, teams: { key: string, label: string, noLead?: boolean, lead: any[], vice: any[], members: { p: any, title: string }[] }[],
 *   leadTitle?: string, viceTitle?: string, emptyText?: string }} props
 *   คนแต่ละคน = { employee_code, employee_name, sub? }
 */
export default function TeamOrgChart({ committee, teams, leadTitle = 'หัวหน้าทีม', viceTitle = 'รองหัวหน้าทีม', committeeTitle = 'คณะกรรมการ', emptyText }) {
  const total = committee.chair.length + committee.second.length + teams.reduce((s, t) => s + t.lead.length + t.vice.length + t.members.length, 0);
  if (!total) return <div style={{ ...card, padding: 16, color: 'var(--muted)', fontSize: 13 }}>{tr(emptyText || 'ยังไม่มีทีมของปีนี้ — เพิ่มที่ Setting → ทีม')}</div>;
  return (
    <div style={{ ...card, padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 0, flexShrink: 0 }}>
      {/* ── ส่วน 1: คณะกรรมการ ── */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ ...card, padding: '10px 16px', borderWidth: 2, borderColor: 'var(--green)', minWidth: 'min(100%, 420px)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{tr(committeeTitle)}</span>
          <Count n={committee.chair.length + committee.second.length} />
        </div>
        {committee.chair.length > 0 && <>
          <div style={{ width: 1, height: 14, background: line }} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: 'min(100%, 420px)' }}>
            {committee.chair.map(p => <div key={p.employee_code} style={{ flex: '1 1 260px', minWidth: 0 }}><Person p={p} title="ประธาน" strong /></div>)}
          </div>
        </>}
        {committee.second.length > 0 && <>
          <div style={{ width: 1, height: 14, background: line }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10, width: '100%', maxWidth: 1100 }}>
            {committee.second.map(({ p, title }) => <Person key={`${p.employee_code}|${title}`} p={p} title={title} />)}
          </div>
        </>}
      </div>

      {/* ── เส้นต่อลงส่วน 2 ── */}
      {teams.length > 0 && <>
        <div style={{ alignSelf: 'center', width: 1, height: 18, background: line }} />
        <div style={{ height: 1, background: line, margin: '0 4px' }} />
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${teams.length > 3 ? 260 : 320}px), 1fr))`, gap: 14, marginTop: 14, alignItems: 'start' }}>
          {teams.map(t => {
            const n = t.lead.length + t.vice.length + t.members.length;
            const head = t.lead[0];
            return (
              <div key={t.key} style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                <div style={{ ...card, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  {head ? <Avatar name={head.employee_name} /> : null}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tr(t.label)}</span>
                      <Count n={n} />
                    </div>
                    <div style={{ fontSize: 12, color: head || t.noLead ? 'var(--text2)' : 'var(--amber)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {head ? `${head.employee_name || head.employee_code} · ${tr(leadTitle)}` : t.noLead ? `${n} ${tr('คน')}` : tr('ยังไม่มีหัวหน้าทีม')}
                      {t.lead.length > 1 ? ` +${t.lead.length - 1}` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 12, marginLeft: 10, borderLeft: `1px solid ${line}` }}>
                  {t.lead.slice(1).map(p => <Person key={`l${p.employee_code}`} p={p} title={leadTitle} />)}
                  {t.vice.map(p => <Person key={`v${p.employee_code}`} p={p} title={viceTitle} />)}
                  {t.members.map(({ p, title, group }, i) => (
                    <div key={`m${p.employee_code}|${p.sub || ''}|${group || ''}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {/* กลุ่มย่อยของสมาชิก (เช่น 5ส ทีมตรวจประเมิน: สมาชิกตรวจประเมิน · สมาชิกรับผิดชอบพื้นที่) — หัวกลุ่มเมื่อเปลี่ยนกลุ่ม */}
                      {group && group !== t.members[i - 1]?.group && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginTop: i ? 6 : 0, paddingBottom: 2, borderBottom: `1px dashed ${line}` }}>
                          <span>{tr(group)}</span><Count n={t.members.filter(m => m.group === group).length} />
                        </div>
                      )}
                      <Person p={p} title={title} />
                    </div>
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
