/* ══ 👥 แปลงแถวทีมของกิจกรรม → โครงผังทีม (ของกลาง · ใช้คู่ <TeamOrgChart> · มีเทส `__tests__/teamChart.test.mjs`) ══
   29/11 คำสั่ง user: ทุกกิจกรรมโครงเดียวกัน
     ส่วน 1 คณะกรรมการ (unit ว่าง) = ประธาน · รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
     ส่วน 2 ทีมย่อย (unit = รหัสทีม) = หัวหน้าทีม (role chairman) · รองหัวหน้าทีม (role vice) · สมาชิก (บทบาทอื่น)
   · กิจกรรมที่เก็บ "สมาชิก" ด้วยชื่อบทบาทเฉพาะ (5S: standard/academic/pr/auditor) ส่ง `memberTitle` มาเอง */

/* ลำดับ/ป้ายของคณะกรรมการ (แถวล่างใต้ประธาน) */
export const COMMITTEE_SECOND = [
  { role: 'vice',    title: 'รองประธาน' },
  { role: 'admin',   title: 'ผู้ประสานงาน' },
  { role: 'advisor', title: 'ที่ปรึกษา' },
];

const person = (r, sub) => ({ employee_code: r.employee_code, employee_name: r.employee_name || '', sub: sub || '' });

/**
 * @param {any[]} rows  แถวทีม (เฉพาะที่ใช้งาน) · ต้องมี employee_code · employee_name · role · unit
 * @param {{ teams: { key: string, label: string, noLead?: boolean }[], unitOf?: (r:any)=>string, memberTitle?: (r:any)=>string,
 *   sub?: (r:any)=>string, committeeTitles?: Record<string,string>, memberGroup?: (r:any)=>string, groupOrder?: string[] }} opt
 *   memberGroup = กลุ่มย่อยของสมาชิกในทีม (29/11 · 5ส ทีมตรวจประเมิน = สมาชิกตรวจประเมิน + สมาชิกรับผิดชอบพื้นที่) · groupOrder = ลำดับกลุ่ม
 *   unitOf ว่าง = คณะกรรมการ · คนในทีมที่ไม่อยู่ใน `teams` = ทีม "อื่นๆ" (ห้ามหายจากจอ)
 */
export function buildTeamChart(rows, opt) {
  const unitOf = opt.unitOf || ((r) => r.unit || '');
  const sub = opt.sub || (() => '');
  const memberTitle = opt.memberTitle || (() => 'สมาชิก');
  const memberGroup = opt.memberGroup || (() => '');
  const gRank = (r) => { const i = (opt.groupOrder || []).indexOf(memberGroup(r)); return i < 0 ? 99 : i; };
  const titles = { ...Object.fromEntries(COMMITTEE_SECOND.map(c => [c.role, c.title])), ...(opt.committeeTitles || {}) };
  const order = Object.fromEntries(COMMITTEE_SECOND.map((c, i) => [c.role, i]));
  const byName = (a, b) => String(a.employee_code).localeCompare(String(b.employee_code));

  const com = rows.filter(r => !unitOf(r));
  const committee = {
    chair: com.filter(r => r.role === 'chairman').sort(byName).map(r => person(r, sub(r))),
    second: com.filter(r => r.role !== 'chairman')
      .sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || byName(a, b))
      .map(r => ({ p: person(r, sub(r)), title: titles[r.role] || memberTitle(r) })),
  };
  const known = new Set(opt.teams.map(t => t.key));
  const extra = [...new Set(rows.map(unitOf).filter(u => u && !known.has(u)))];
  const defs = [...opt.teams, ...extra.map(u => ({ key: u, label: u }))];
  const teams = defs.map(t => {
    const list = rows.filter(r => unitOf(r) === t.key);
    return {
      key: t.key, label: t.label, noLead: !!t.noLead,   // กลุ่มที่ไม่ใช่ทีม (เช่น ผู้รับผิดชอบพื้นที่ 5ส) = ไม่เตือนว่าไม่มีหัวหน้า
      lead: list.filter(r => r.role === 'chairman').sort(byName).map(r => person(r, sub(r))),
      vice: list.filter(r => r.role === 'vice').sort(byName).map(r => person(r, sub(r))),
      members: list.filter(r => r.role !== 'chairman' && r.role !== 'vice')
        .sort((a, b) => gRank(a) - gRank(b) || String(sub(a)).localeCompare(String(sub(b)), 'th', { numeric: true }) || byName(a, b))
        .map(r => ({ p: person(r, sub(r)), title: memberTitle(r), group: memberGroup(r) })),
    };
  });
  return { committee, teams };
}
