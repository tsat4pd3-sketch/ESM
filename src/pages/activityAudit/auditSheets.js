/* ══ 📄 แบบตรวจ + ทีม ⇄ Excel (2026-12-26 · คำสั่ง user "ต้องออกแบบเผื่อในการใส่ข้อมูลลงไป") — ตรรกะล้วน มีเทส ══
   ไฟล์ดาวน์โหลด = แม่แบบ + ข้อมูลที่มีอยู่ ⇒ แก้แล้วอัพโหลดกลับได้ · อัพโหลด = เพิ่มกับแก้เท่านั้น ไม่ลบ (แถวที่ไม่อยู่ในไฟล์คงเดิม)
   จับคู่: หัวข้อ = ลำดับหัวข้อ · ข้อตรวจ = ลำดับหัวข้อ + ลำดับข้อ · ทีม = รหัส + ทีม + บทบาท + พื้นที่
   มีแถวผิดแม้แถวเดียว = ไม่ให้บันทึก (บอกเลขแถวใน Excel ทุกข้อ) · ห้ามเดาค่าที่ไม่ชัด */
import { COMMITTEE, SUB, TEAM_STATUS, roleLabel, teamKeyOf } from '../../utils/teamRoles.js';

export const FORM_HEAD = ['ลำดับหัวข้อ', 'หัวข้อย่อย', 'ลำดับข้อ', 'ข้อตรวจ', 'คะแนนเต็ม', 'การใช้งาน', 'สัปดาห์ที่ตรวจ'];
export const TEAM_HEAD = ['รหัสพนักงาน', 'ชื่อ', 'ทีม', 'บทบาท', 'พื้นที่', 'หน่วยงาน', 'สถานะ'];
const FORM_NEED = FORM_HEAD.slice(0, 4), TEAM_NEED = ['รหัสพนักงาน', 'ทีม', 'บทบาท', 'พื้นที่'];
const OPEN = 'เปิด', CLOSED = 'ปิด';
const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => s(a) === s(b);

const headAt = (rows, need) => (rows || []).slice(0, 10).findIndex(r => Array.isArray(r) && need.every(h => r.some(c => s(c) === h)));
export const isFormSheet = (rows) => headAt(rows, FORM_NEED) >= 0;
export const isTeamSheet = (rows) => headAt(rows, TEAM_NEED) >= 0;

/** ชีทแรกที่หัวตรง → [{ n: เลขแถวใน Excel, get(หัว) }] · ไม่พบ = null */
function table(sheets, need) {
  for (const sh of sheets || []) {
    const h = headAt(sh.rows, need);
    if (h < 0) continue;
    const head = sh.rows[h].map(s);
    return sh.rows.slice(h + 1).map((r, i) => ({ n: h + 2 + i, get: (k) => { const c = head.indexOf(k); return c < 0 ? '' : s(r?.[c]); } }))
      .filter(r => head.some(k => k && r.get(k)));
  }
  return null;
}
/** ที่มาของไฟล์ (ชีท "วิธีกรอก") → { code, year } · ไม่มี = null */
export function sheetOrigin(sheets) {
  const rows = (sheets || []).flatMap(x => x.rows || []);
  const row = rows.find(r => s(r?.[0]) === 'ที่มาของไฟล์');
  return row ? { code: s(row[1]), name: s(row[2]), year: Number(row[3]) || null } : null;
}

/** "1, 7, 13-15" → [1,7,13,14,15] · อ่านไม่ได้/เลขไม่มีในปี = null */
export function weekNos(text, weeks) {
  const has = new Set(weeks.map(w => w.no)), out = new Set();
  for (const part of s(text).replace(/\s*-\s*/g, '-').split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    if (!m || (m[2] && Number(m[2]) < Number(m[1]))) return null;
    for (let n = Number(m[1]); n <= Number(m[2] || m[1]); n++) { if (!has.has(n)) return null; out.add(n); }
  }
  return [...out];
}
/** เลขสัปดาห์ของหัวข้อตามแผน เรียงตามวันที่ */
export const weeksOf = (topicId, plan, weeks) => weeks.filter(w => plan.some(p => p.week_start === w.start && p.chk_topic === topicId)).map(w => w.no);

const intIn = (v, a, b) => /^\d+$/.test(v) && Number(v) >= a && Number(v) <= b;

export const formAoa = (topics, items, plan = [], weeks = []) => [FORM_HEAD, ...[...topics].sort((a, b) => a.topic_no - b.topic_no).flatMap(t => {
  const list = items.filter(i => i.chk_topic === t.chk_topic).sort((a, b) => a.item_no - b.item_no);
  /* หัวข้อที่ปิด ทุกข้อเขียน "ปิด" ไม่ได้ (จะไปปิดข้อด้วย) — หัวข้อเปิด/ปิดแก้ที่หน้าจอ ไฟล์คุมแค่ข้อตรวจ */
  const wk = weeksOf(t.chk_topic, plan, weeks).join(', ');   // เขียนที่แถวแรกของหัวข้อแถวเดียว
  return list.length ? list.map((i, k) => [t.topic_no, t.topic_name, i.item_no, i.item_name, i.score_max, i.is_open ? OPEN : CLOSED, k ? '' : wk]) : [[t.topic_no, t.topic_name, '', '', '', '', wk]];
})];

/** อ่านไฟล์แบบตรวจ เทียบกับของในระบบ → { rows, errors, topics, items, keep } · ไม่ใช่ไฟล์แบบตรวจ = null */
export function planForm(sheets, { topics, items, plan = [], weeks = [] }) {
  const list = table(sheets, FORM_NEED);
  if (!list) return null;
  const errors = [], rows = [], names = new Map(), seen = new Map(), outT = new Map(), outI = [], outW = [];
  const wkOf = new Map(), wkBy = new Map();   // หัวข้อ → { n, text } · เลขสัปดาห์ → เลขหัวข้อ
  const byNo = new Map(topics.map(t => [t.topic_no, t]));
  let prev = null;
  for (const r of list) {
    const bad = (msg) => errors.push({ n: r.n, msg });
    let tNo = r.get('ลำดับหัวข้อ'), tName = r.get('หัวข้อย่อย');
    if (!tNo && !tName && prev) { tNo = prev.no; tName = prev.name; }   // ช่องที่รวมเซลล์/เว้นไว้ = หัวข้อเดียวกับแถวบน
    if (!intIn(tNo, 1, 99)) { bad('ลำดับหัวข้อต้องเป็นเลข 1 ถึง 99'); continue; }
    if (!tName) { bad('ยังไม่ได้ใส่ชื่อหัวข้อย่อย'); continue; }
    if (tName.length > 120) { bad('ชื่อหัวข้อย่อยยาวเกิน 120 ตัวอักษร'); continue; }
    prev = { no: tNo, name: tName };
    const no = Number(tNo);
    if (names.has(no) && names.get(no) !== tName) { bad('ลำดับหัวข้อเดียวกันแต่ชื่อหัวข้อไม่เหมือนกัน'); continue; }
    if (!names.has(no)) {
      names.set(no, tName);
      const old = byNo.get(no);
      if (!old) { outT.set(no, { topic_no: no, topic_name: tName }); rows.push({ n: r.n, kind: 'add', text: `${no}. ${tName}` }); }
      else if (!same(old.topic_name, tName)) { outT.set(no, { topic_no: no, topic_name: tName }); rows.push({ n: r.n, kind: 'edit', text: `${no}. ${tName}`, was: old.topic_name }); }
    }
    const wk = r.get('สัปดาห์ที่ตรวจ');
    if (wk && wkOf.has(no) && wkOf.get(no).text !== wk) { errors.push({ n: r.n, msg: 'หัวข้อเดียวกันแต่ใส่สัปดาห์ไม่เหมือนกับแถว', ref: wkOf.get(no).n }); continue; }
    if (wk && !wkOf.has(no)) {
      wkOf.set(no, { n: r.n, text: wk });
      const nos = weekNos(wk, weeks);
      if (!nos) { bad('สัปดาห์ที่ตรวจต้องเป็นเลขสัปดาห์ของปีนี้ คั่นด้วยจุลภาค เช่น 1, 7, 13'); continue; }
      const clash = nos.find(w => wkBy.has(w));
      if (clash) { errors.push({ n: r.n, msg: 'สัปดาห์นี้ใส่ไว้กับหัวข้ออื่นแล้ว สัปดาห์', ref: clash }); continue; }
      nos.forEach(w => wkBy.set(w, no));
      const id = byNo.get(no)?.chk_topic;
      const fresh = nos.map(w => weeks.find(x => x.no === w)).filter(w => !id || !plan.some(p => p.week_start === w.start && p.chk_topic === id));
      if (fresh.length) {
        outW.push(...fresh.map(w => ({ topic_no: no, week_start: w.start })));
        rows.push({ n: r.n, kind: fresh.some(w => plan.some(p => p.week_start === w.start)) ? 'edit' : 'add', text: `${no}. ${tName} · สัปดาห์ ${fresh.map(w => w.no).join(', ')}` });
      }
    }
    const iNo = r.get('ลำดับข้อ'), iName = r.get('ข้อตรวจ'), max = r.get('คะแนนเต็ม') || '5', use = r.get('การใช้งาน') || OPEN;
    if (!iNo && !iName) continue;   // แถวที่มีแต่หัวข้อ
    if (!intIn(iNo, 1, 99)) { bad('ลำดับข้อต้องเป็นเลข 1 ถึง 99'); continue; }
    if (!iName) { bad('ยังไม่ได้ใส่ข้อตรวจ'); continue; }
    if (iName.length > 300) { bad('ข้อตรวจยาวเกิน 300 ตัวอักษร'); continue; }
    if (!intIn(max, 1, 5)) { bad('คะแนนเต็มต้องเป็น 1 ถึง 5'); continue; }
    if (use !== OPEN && use !== CLOSED) { bad('การใช้งานต้องเป็น เปิด หรือ ปิด'); continue; }
    const key = `${no}.${Number(iNo)}`;
    if (seen.has(key)) { errors.push({ n: r.n, msg: 'ลำดับข้อซ้ำกับแถว', ref: seen.get(key) }); continue; }
    seen.set(key, r.n);
    const old = byNo.has(no) && items.find(i => i.chk_topic === byNo.get(no).chk_topic && i.item_no === Number(iNo));
    const next = { topic_no: no, item_no: Number(iNo), item_name: iName, score_max: Number(max), is_open: use === OPEN };
    if (old && same(old.item_name, iName) && old.score_max === next.score_max && old.is_open === next.is_open) continue;
    outI.push(next);
    rows.push({ n: r.n, kind: old ? 'edit' : 'add', text: `${key} ${iName}`, was: old && !same(old.item_name, iName) ? old.item_name : undefined });
  }
  const keep = items.filter(i => { const t = topics.find(x => x.chk_topic === i.chk_topic); return t && !seen.has(`${t.topic_no}.${i.item_no}`); }).length;
  return { rows, errors, topics: [...outT.values()], items: outI, plan: outW, keep };
}

const areaText = (a) => (a ? `${a.area_code} ${a.act_area_name}` : '');
export const teamAoa = (team, areas) => [TEAM_HEAD, ...team.map(r => [r.employee_code, r.employee_name || '', r.unit || 'คณะกรรมการ', roleLabel(r.role, r.unit),
  areaText(areas.find(a => a.act_area === r.act_area)), r.department || '', TEAM_STATUS.find(x => x.value === r.status)?.label || ''])];

/** รหัสพนักงานในไฟล์ (ไว้ค้นทะเบียนก่อนวางแผน) · ไม่ใช่ไฟล์ทีม = null */
export const teamCodes = (sheets) => { const t = table(sheets, TEAM_NEED); return t && [...new Set(t.map(r => r.get('รหัสพนักงาน')).filter(c => /^\d{7}$/.test(c)))]; };

/** อ่านไฟล์ทีม · `people` = Map(รหัส → ชื่อในทะเบียนพนักงาน) — ชื่อในไฟล์ไว้อ่านเฉยๆ ระบบใช้ชื่อจากทะเบียน */
export function planTeam(sheets, { team, areas, people, activity, year }) {
  const list = table(sheets, TEAM_NEED);
  if (!list) return null;
  const errors = [], rows = [], save = [], seen = new Map(), had = new Map(team.map(r => [r.team_key, r]));
  for (const r of list) {
    const bad = (msg) => errors.push({ n: r.n, msg });
    const code = r.get('รหัสพนักงาน'), unitText = r.get('ทีม'), areaIn = r.get('พื้นที่'), st = r.get('สถานะ') || 'ใช้งาน';
    if (!/^\d{7}$/.test(code)) { bad('รหัสพนักงานต้องเป็นเลข 7 หลัก'); continue; }
    if (!people.has(code)) { bad('ไม่พบรหัสนี้ในทะเบียนพนักงาน'); continue; }
    if (!unitText) { bad('ยังไม่ได้ใส่ทีม (คณะกรรมการ หรือชื่อทีมย่อย)'); continue; }
    if (unitText.length > 60) { bad('ชื่อทีมยาวเกิน 60 ตัวอักษร'); continue; }
    const unit = unitText === 'คณะกรรมการ' ? null : unitText;
    const role = (unit ? SUB : COMMITTEE).find(x => x.label === r.get('บทบาท'))?.value;
    if (!role) { bad(unit ? 'บทบาทของทีมย่อยต้องเป็น หัวหน้าทีม รองหัวหน้าทีม สมาชิก ผู้ตรวจ หรือผู้รับผิดชอบพื้นที่' : 'บทบาทของคณะกรรมการต้องเป็น ประธาน รองประธาน ผู้ประสานงาน หรือที่ปรึกษา'); continue; }
    const area = areaIn ? areas.find(a => a.area_code === areaIn || same(areaText(a), areaIn)) : null;
    if (areaIn && !area) { bad('ไม่พบพื้นที่นี้ในระบบ'); continue; }
    if (role === 'owner' && !area) { bad('ผู้รับผิดชอบพื้นที่ต้องใส่พื้นที่'); continue; }
    if (role !== 'owner' && area) { bad('ใส่พื้นที่ได้เฉพาะผู้รับผิดชอบพื้นที่'); continue; }
    const status = TEAM_STATUS.find(x => x.label === st)?.value;
    if (!status) { bad('สถานะต้องเป็น ใช้งาน หรือ ปิด'); continue; }
    const row = { activity, year, employee_code: code, employee_name: people.get(code), role, unit, act_area: area?.act_area || null, department: r.get('หน่วยงาน') || null, status };
    row.team_key = teamKeyOf(row);
    if (seen.has(row.team_key)) { errors.push({ n: r.n, msg: 'ซ้ำกับแถว', ref: seen.get(row.team_key) }); continue; }
    seen.set(row.team_key, r.n);
    const old = had.get(row.team_key);
    if (old && same(old.employee_name, row.employee_name) && same(old.department, row.department) && old.status === status) continue;
    save.push(row);
    rows.push({ n: r.n, kind: old ? 'edit' : 'add', text: [code, row.employee_name, unitText, r.get('บทบาท'), areaText(area)].filter(Boolean).join(' · ') });
  }
  return { rows, errors, save, keep: team.filter(t => !seen.has(t.team_key)).length };
}
