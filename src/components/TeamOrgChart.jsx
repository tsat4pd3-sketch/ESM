/* ══ 👥 ผังทีมกิจกรรม (ของกลางทุกกิจกรรม · 29/11 คำสั่ง user "ส่วนทีม ต้องการแบบนี้" + สไลด์ Organization 2026) ══
   ส่วน 1 = คณะกรรมการ: สายกลาง ประธาน → รองประธาน → ผู้ประสานงาน (การ์ดซ้อนลงมา มีเส้นต่อ)
            · **ที่ปรึกษาอยู่ฝั่งขวา** เป็นป้ายเขียวมน (กี่ท่านก็ได้ตามกิจกรรม · ไม่มี = ไม่มีคอลัมน์)
   ส่วน 2 = ทีมย่อย: เส้นแนวนอน + เส้นลงแต่ละทีม · หัวทีม = แถบเขียวทึบ (ชื่อทีม · จำนวน) **กดเพื่อซ่อน/ขยายสมาชิก** ·
            ใต้แถบ = การ์ดคนเรียงลงคอลัมน์เดียว (หัวหน้าทีม → รองหัวหน้าทีม → สมาชิก) · ทีมแบ่งกลุ่ม = แตกเส้นลงคอลัมน์ย่อยต่อกลุ่ม
   · 🖼️ รูปพนักงานดึงจากทะเบียนกลาง `employees.image_url` (จับคู่ `employee_id_code`) · ไม่มีรูป/รูปเสีย = ตัวอักษรย่อ
   · ข้อมูล = แถวทีมของกิจกรรมนั้น ผ่าน `buildTeamChart` · ไม่มีคน = เขียนบนจอ ห้ามซ่อนช่อง
   · สีจาก token เท่านั้น · เส้นเชื่อม = --core-grid (เส้นตารางธีม Core) */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { tr } from '../utils/i18n';
import { fetchByIds } from '../utils/fetchByIds';

const card = { background: 'var(--card)', border: '1px solid var(--core-grid, var(--border))', borderRadius: 'var(--r-md)', boxShadow: 'var(--shadow-sm)' };
const line = 'var(--core-grid, var(--border))';
const initial = (name) => String(name || '?').replace(/^(นาย|นางสาว|นาง|น\.ส\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, '').trim().charAt(0) || '?';
const CHAIN_TITLES = ['รองประธาน', 'ผู้ประสานงาน', 'ผู้จัดทำ', 'สมาชิกหลัก'];

/* 🖼️ รูปพนักงาน (29/11 user "ดึงรูปจากส่วนกลางที่อัปเดตรูปพนักงาน") */
const PhotoCtx = createContext(new Map());
function usePhotos(codes) {
  const key = [...new Set(codes.filter(Boolean))].sort().join(',');
  const [got, setGot] = useState({ key: '', map: new Map() });
  useEffect(() => {
    let alive = true;
    const ids = key ? key.split(',') : [];
    if (!ids.length) return undefined;
    fetchByIds(ids, (part) => supabase.from('employees').select('employee_id_code, image_url').in('employee_id_code', part), { orderBy: 'employee_id_code' })
      .then(({ rows }) => { if (alive) setGot({ key, map: new Map((rows || []).filter(r => r.image_url).map(r => [r.employee_id_code, r.image_url])) }); });
    return () => { alive = false; };
  }, [key]);
  return got.key === key ? got.map : new Map();
}

function Avatar({ name, code, size = 36, round = false }) {
  const url = useContext(PhotoCtx).get(code);
  const [bad, setBad] = useState(false);
  if (url && !bad) {
    return <img src={url} alt="" loading="lazy" onError={() => setBad(true)}
      style={{ width: size, height: size, borderRadius: round ? '50%' : 'var(--r-sm, 6px)', objectFit: 'cover', flexShrink: 0, border: `1px solid ${line}`, background: 'var(--bg3)' }} />;
  }
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: round ? '50%' : 'var(--r-sm, 6px)', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--green-dim)', border: `1px solid ${line}`, color: 'var(--text2)', fontWeight: 700, fontSize: 14 }}>{initial(name)}</span>
  );
}

/** การ์ดคน 1 ใบ · p = { employee_code, employee_name, sub? } · title = ตำแหน่งในกิจกรรม */
function Person({ p, title, strong = false }) {
  return (
    <div style={{ ...card, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, ...(strong ? { borderWidth: 2, borderColor: 'var(--green)' } : null) }}>
      <Avatar name={p.employee_name} code={p.employee_code} />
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
/** กลุ่มย่อยของสมาชิกในทีม (ตามลำดับที่ buildTeamChart เรียงมา) · ไม่มีกลุ่ม = [] */
const groupsOf = (t) => [...new Set(t.members.map(m => m.group).filter(Boolean))];
/** ความกว้างทีมในผัง = 1 ช่อง หรือ 1 ช่องต่อกลุ่มย่อย */
const spanOf = (t) => Math.max(1, groupsOf(t).length);
/** คนเรียงลงเป็นคอลัมน์เดียว */
const Column = ({ items, leadTitle, top = 0 }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: top }}>
    {items.map(({ p, title }) => <Person key={`${p.employee_code}|${title}|${p.sub || ''}`} p={p} title={title} strong={title === leadTitle} />)}
  </div>
);

/**
 * @param {{ committee: { chair: any[], second: { p: any, title: string }[] }, teams: { key: string, label: string, noLead?: boolean, lead: any[], vice: any[], members: { p: any, title: string, group?: string }[] }[],
 *   leadTitle?: string, viceTitle?: string, committeeTitle?: string, emptyText?: string }} props
 *   คนแต่ละคน = { employee_code, employee_name, sub? }
 */
export default function TeamOrgChart({ committee, teams, leadTitle = 'หัวหน้าทีม', viceTitle = 'รองหัวหน้าทีม', committeeTitle = 'คณะกรรมการ', emptyText }) {
  /* ทีมย่อยกดแถบเขียว = ซ่อน/ขยายสมาชิก (29/11 user) · ค่าเริ่ม = ขยายทุกทีม */
  const [closed, setClosed] = useState(() => new Set());
  const toggle = (k) => setClosed(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const codes = useMemo(() => [
    ...committee.chair.map(p => p.employee_code), ...committee.second.map(x => x.p.employee_code),
    ...teams.flatMap(t => [...t.lead, ...t.vice].map(p => p.employee_code).concat(t.members.map(m => m.p.employee_code))),
  ], [committee, teams]);
  const photos = usePhotos(codes);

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
    <PhotoCtx.Provider value={photos}>
      <div style={{ ...card, padding: 20, display: 'flex', flexDirection: 'column', gap: 0, flexShrink: 0 }}>
        {/* ── ส่วน 1: คณะกรรมการ (กลาง · เรียงต่อลงมา) + ที่ปรึกษา (ขวา) ── */}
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
                  <Avatar name={p.employee_name} code={p.employee_code} size={34} round />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 11, fontWeight: 700, opacity: 0.9 }}>{tr('ที่ปรึกษา')}{p.sub ? ` · ${p.sub}` : ''}</span>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.employee_name || p.employee_code}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── ส่วน 2: เส้นต่อ + ทีมย่อย (แถบเขียวกดซ่อน/ขยาย + การ์ดสมาชิก) ── */}
        {teams.length > 0 && <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 4 }}>
            <button type="button" className="pg-btn" style={{ fontSize: 12, padding: '2px 10px' }} onClick={() => setClosed(new Set())}>▾ {tr('ขยายทุกทีม')}</button>
            <button type="button" className="pg-btn" style={{ fontSize: 12, padding: '2px 10px' }} onClick={() => setClosed(new Set(teams.map(t => t.key)))}>▸ {tr('ย่อทุกทีม')}</button>
          </div>
          <Stub />
          {/* ทีมเรียงเป็นแถวเดียว (29/11 user "เรียงเป็นแถว ไม่ต้องขยายออกข้าง") · สมาชิกเรียงลงเป็นคอลัมน์ใต้ทีม ·
              ทีมที่สมาชิกแบ่งกลุ่ม (5ส ตรวจประเมิน) = กว้าง 1 ช่องต่อกลุ่ม แตกเส้นลงเป็นคอลัมน์ย่อย */}
          <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${teams.reduce((s, t) => s + spanOf(t), 0)}, minmax(170px, 1fr))`, columnGap: 14, alignItems: 'start',
            borderTop: `1px solid ${line}` }}>
            {teams.map(t => {
              const groups = groupsOf(t);
              const head = [...t.lead.map(p => ({ p, title: leadTitle })), ...t.vice.map(p => ({ p, title: viceTitle }))];
              const n = head.length + t.members.length;
              const shut = closed.has(t.key);
              return (
                <div key={t.key} style={{ gridColumn: `span ${spanOf(t)}`, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <Stub />
                  <button type="button" onClick={() => toggle(t.key)} aria-expanded={!shut} title={tr(shut ? 'กดเพื่อขยายดูสมาชิก' : 'กดเพื่อซ่อนสมาชิก')}
                    style={{ background: 'var(--green)', color: 'var(--card)', padding: '7px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderRadius: 'var(--r-sm, 6px)', border: 'none', cursor: 'pointer', width: '100%', textAlign: 'left' }}>
                    <span style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shut ? '▸' : '▾'} {tr(t.label)}</span>
                    <span style={{ fontSize: 12, fontWeight: 800, padding: '0 8px', borderRadius: 999, background: 'var(--card)', color: 'var(--green)' }}>{n}</span>
                  </button>
                  {!t.lead.length && !t.noLead && <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 6 }}>{tr('ยังไม่มีหัวหน้าทีม')}</div>}
                  {shut ? (
                    t.lead[0] ? <div style={{ marginTop: 8 }}><Person p={t.lead[0]} title={leadTitle} strong /></div> : null
                  ) : (
                    <>
                      {head.length > 0 && <Column items={head} leadTitle={leadTitle} top={8} />}
                      {groups.length ? (
                        <>
                          <Stub />
                          {/* เส้นแตกลงกลุ่มย่อย (กลางคอลัมน์แรก → กลางคอลัมน์สุดท้าย) */}
                          <div style={{ height: 1, background: line, marginInline: `calc(100% / ${groups.length * 2})` }} />
                          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))`, columnGap: 10, alignItems: 'start' }}>
                            {groups.map(g => {
                              const list = t.members.filter(m => m.group === g);
                              return (
                                <div key={g} style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                                  <Stub />
                                  <div style={{ ...card, padding: '5px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--text)', background: 'var(--green-dim)' }}>
                                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tr(g)}</span><Count n={list.length} />
                                  </div>
                                  <Column items={list} leadTitle={leadTitle} top={6} />
                                </div>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        t.members.length > 0 && <Column items={t.members} leadTitle={leadTitle} top={head.length ? 6 : 8} />
                      )}
                      {n === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 0' }}>{tr('ยังไม่มีสมาชิก')}</div>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          </div>
        </>}
      </div>
    </PhotoCtx.Provider>
  );
}
