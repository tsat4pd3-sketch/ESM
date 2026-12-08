/* ══ ♻️ 5S → Setting — ค่าตั้งของแต่ละส่วน (คอลัมน์ · ช่องฟอร์ม · แปลงค่า) · ไฟล์นี้ไม่มีคอมโพเนนต์ ══ */
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import { actorFields } from '../../utils/actorStamp';
import {
  AREA_TYPES, AUDIT_TEAMS, S_GROUPS, S_GROUP_LABEL, STATUS, TEAM_UNITS, isAuditorRole, labelOf, roleLabel5, rolesForUnit, teamKey,
} from './labels';
import { planRangeText, planStart, planEnd, weekOfDate } from './dash.js';

/* ผู้แก้ล่าสุด (คอลัมน์ updated_by / updated_by_name ของตาราง act02_*) */
export function stamp() {
  const a = actorFields();
  return { ...(a.updated_by_name ? { updated_by_name: a.updated_by_name } : {}), ...(a.updated_by_uid ? { updated_by: a.updated_by_uid } : {}) };
}

const num = (v) => (v === '' || v == null ? null : Number(v));
const statusCell = (r) => tr(labelOf(STATUS, r.status));

/* ── ค่าตั้งของแต่ละส่วน ─────────────────────────────────────────────────────────────── */
export const SECTIONS = {
  area: {
    dbTable: 'act02_area', key: 'act_area', yearly: false,
    select: '*', order: [['area_code', true]],
    columns: [
      { key: 'area_code', label: 'รหัส', mono: true, width: 80 },
      { key: 'act_area_name', label: 'ชื่อพื้นที่' },
      { key: 'area_type', label: 'ประเภท', render: (r) => tr(labelOf(AREA_TYPES, r.area_type)) },
      { key: 'section', label: 'ส่วนงาน' },
      { key: 'status', label: 'สถานะ', render: statusCell },
    ],
    fields: [
      { key: 'area_code', label: 'รหัส', required: true, lockOnEdit: true, placeholder: 'A01' },
      { key: 'act_area_name', label: 'ชื่อพื้นที่', required: true },
      { key: 'area_type', label: 'ประเภท', type: 'select', options: AREA_TYPES, required: true },
      { key: 'section', label: 'ส่วนงาน' },
      { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
    ],
    blank: () => ({ area_code: '', act_area_name: '', area_type: 'factory', section: '', status: 'Active' }),
    toRow: (f) => ({ area_code: f.area_code.trim().toUpperCase(), act_area_name: f.act_area_name.trim(), area_type: f.area_type, section: f.section?.trim() || null, status: f.status }),
    check: (f) => (/^[A-Za-z0-9]{1,10}$/.test(f.area_code.trim()) ? null : 'รหัสพื้นที่ใช้ตัวอักษร/ตัวเลข ไม่เกิน 10 ตัว'),
    name: (r) => `${r.area_code} ${r.act_area_name}`,
    search: (r) => `${r.area_code} ${r.act_area_name} ${r.section || ''}`,
  },

  team: {
    dbTable: 'act02_team', key: 'act_team', yearly: true,
    select: '*', order: [['role', true], ['team', true], ['employee_code', true]],
    columns: [
      { key: 'employee_code', label: 'รหัส', mono: true, width: 90 },
      { key: 'employee_name', label: 'ชื่อ', render: (r) => r.employee_name || '-' },
      { key: 'unit', label: 'ทีม', render: (r) => tr(labelOf(TEAM_UNITS, r.unit || '')) },
      { key: 'role', label: 'บทบาท', render: (r) => tr(roleLabel5(r.role, r.unit)) },
      { key: 'team', label: 'ทีมตรวจ', render: (r) => r.team || '-', width: 80 },
      { key: 'act_area', label: 'พื้นที่', render: (r, ctx) => ctx.areaName(r.act_area) },
      { key: 'status', label: 'สถานะ', render: statusCell },
    ],
    fields: [
      /* 28/11 (คำสั่ง user "ชื่อลิงก์มาจากฐานข้อมูลรายชื่อพนักงาน"): เลือกจากทะเบียน employees ผ่าน <PersonSelect> ช่องเดียว
         ⇒ เติมรหัส + ชื่อให้เอง · ห้ามพิมพ์ชื่อลอย (คนนอกทะเบียน = เพิ่มที่ทะเบียนพนักงานก่อน) */
      { key: 'employee_code', label: 'พนักงาน', type: 'person', required: true, wide: true },
      /* 29/11: เลือกทีมก่อน → บทบาทตามทีม (คณะกรรมการ: ประธาน/รองประธาน/ผู้ประสานงาน/ที่ปรึกษา · ทีมย่อย: หัวหน้าทีม/รองหัวหน้าทีม/สมาชิก) */
      { key: 'unit', label: 'ทีม', type: 'select', options: TEAM_UNITS, required: true, allowEmpty: true },
      { key: 'role', label: 'บทบาท', type: 'select', required: true, options: (f) => rolesForUnit(f.unit || '') },
      { key: 'team', label: 'ทีมตรวจ', type: 'select', options: AUDIT_TEAMS.map(t => ({ value: t, label: t })), showIf: (f) => isAuditorRole(f.role), required: true },
      { key: 'act_area', label: 'พื้นที่', type: 'area', showIf: (f) => f.role === 'owner', required: true },
      { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
    ],
    blank: (year) => ({ year, employee_code: '', employee_name: '', role: 'auditor', unit: 'audit', team: 'A', act_area: '', status: 'Active' }),
    toRow: (f) => {
      const row = {
        year: Number(f.year), employee_code: f.employee_code.trim(), employee_name: f.employee_name?.trim() || null, role: f.role,
        team: isAuditorRole(f.role) ? f.team : null, act_area: f.role === 'owner' ? f.act_area : null,
        unit: isAuditorRole(f.role) || f.role === 'owner' ? 'audit' : (f.unit || null), status: f.status,
      };
      return { ...row, team_key: teamKey(row) };
    },
    check: (f) => {
      if (!/^\d{7}$/.test(f.employee_code.trim())) return 'เลือกพนักงานจากทะเบียน (รหัส 7 หลัก)';
      return rolesForUnit(f.unit || '').some(r => r.value === f.role) ? null : 'บทบาทไม่ตรงกับทีมที่เลือก — เลือกบทบาทใหม่';
    },
    name: (r) => `${r.employee_code} ${r.employee_name || ''}`.trim(),
    search: (r, ctx) => `${r.employee_code} ${r.employee_name || ''} ${tr(roleLabel5(r.role, r.unit))} ${tr(labelOf(TEAM_UNITS, r.unit || ''))} ${r.team || ''} ${ctx.areaName(r.act_area)}`,
  },

  checklist: {
    dbTable: 'act02_checklist', key: 'act_checklist', yearly: true,
    select: '*', order: [['item_no', true]],
    columns: [
      { key: 'item_no', label: 'ข้อ', width: 60, align: 'right' },
      { key: 's_group', label: 'หมวด', render: (r) => `${r.s_group} ${tr(S_GROUP_LABEL[r.s_group] || '')}`, width: 140 },
      { key: 'act_checklist_name', label: 'หัวข้อตรวจ' },
      { key: 'score_max', label: 'คะแนนเต็ม', align: 'right', width: 90 },
      { key: 'status', label: 'สถานะ', render: statusCell, width: 90 },
    ],
    fields: [
      { key: 'item_no', label: 'ข้อ', type: 'number', required: true },
      { key: 's_group', label: 'หมวด', type: 'select', options: S_GROUPS.map(g => ({ value: g, label: `${g} ${S_GROUP_LABEL[g]}` })), required: true },
      { key: 'act_checklist_name', label: 'หัวข้อตรวจ', required: true, wide: true },
      { key: 'score_max', label: 'คะแนนเต็ม', type: 'number', required: true },
      { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
    ],
    blank: (year, rows) => ({ year, item_no: String(Math.max(0, ...rows.map(r => r.item_no)) + 1), s_group: '1S', act_checklist_name: '', score_max: '5', status: 'Active' }),
    toRow: (f) => ({ year: Number(f.year), item_no: num(f.item_no), s_group: f.s_group, act_checklist_name: f.act_checklist_name.trim(), score_max: num(f.score_max), status: f.status }),
    check: (f) => (num(f.item_no) >= 1 && num(f.item_no) <= 50 ? (num(f.score_max) >= 1 && num(f.score_max) <= 5 ? null : 'คะแนนเต็ม 1–5') : 'ข้อ 1–50'),
    name: (r) => `${tr('ข้อ')} ${r.item_no}`,
    search: (r) => `${r.item_no} ${r.s_group} ${r.act_checklist_name}`,
  },

  /* 05/12 รอบ 2 (คำสั่ง user): แผนตรวจ = ช่วงวันที่ (เริ่ม–สิ้นสุด) ต่อพื้นที่ต่อรอบ · เดือน/สัปดาห์ = คิดจากวันเริ่ม (trigger act02_audit_plan_dates ทำซ้ำฝั่ง DB)
     · ใครแก้ได้: act_5s:manage · ประธาน/รอง/ผู้ประสานงาน · หัวหน้า/รองหัวหน้าทีมตรวจประเมิน = ทุกทีม · หัวหน้า/รองหัวหน้าทีมตรวจ A–I = ทีมตัวเอง
       (จอเลือกทีมได้เฉพาะที่มีสิทธิ์ผ่าน `_teams` · ด่านจริง = policy act02_audit_plan_team_write) */
  plan: {
    dbTable: 'act02_audit_plan', key: 'act_audit_plan', yearly: true,
    select: '*', order: [['start_date', true], ['round', true]],
    columns: [
      { key: 'round', label: 'รอบ', align: 'right', width: 60 },
      { key: 'start_date', label: 'ช่วงวันที่ตรวจ', width: 140, render: (r) => planRangeText(r) },
      { key: 'month', label: 'เดือน', render: (r) => monthsShort()[Number(String(planStart(r)).slice(5, 7)) - 1], width: 80 },
      { key: 'act_area', label: 'พื้นที่', render: (r, ctx) => ctx.areaName(r.act_area) },
      { key: 'team', label: 'ทีมตรวจ', width: 80 },
    ],
    fields: [
      { key: 'act_area', label: 'พื้นที่', type: 'area', required: true },
      { key: 'round', label: 'รอบ', type: 'select', options: [1, 2, 3, 4, 5, 6].map(w => ({ value: String(w), label: String(w) })), required: true },
      { key: 'start_date', label: 'วันเริ่มตรวจ', type: 'date', required: true },
      { key: 'end_date', label: 'วันสิ้นสุด', type: 'date', required: true },
      { key: 'team', label: 'ทีมตรวจ', type: 'select', options: (f) => (f._teams || AUDIT_TEAMS).map(t => ({ value: t, label: t })), required: true },
    ],
    blank: (year) => ({ year, act_area: '', round: '1', team: 'A', start_date: '', end_date: '' }),
    /* แถวเก่า (ก่อนมีช่วงวันที่) เปิดแก้ = เติมช่วงจากเดือน/สัปดาห์ให้ก่อน */
    toForm: (v) => ({ ...v, start_date: v.start_date || planStart(v) || '', end_date: v.end_date || planEnd(v) || '' }),
    toRow: (f) => ({
      year: Number(f.year), act_area: f.act_area, round: num(f.round), team: f.team, start_date: f.start_date, end_date: f.end_date,
      month: Number(String(f.start_date).slice(5, 7)), week: weekOfDate(f.start_date),
    }),
    /** @param {any} f  @param {any[]} [rows] แผนของปีนี้ทั้งหมด (เช็คช่วงทับรอบอื่นของพื้นที่เดียวกัน) */
    check: (f, rows = []) => {
      const st = String(f.start_date || '');
      const en = String(f.end_date || '');
      if (en < st) return 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม';
      if (Number(st.slice(0, 4)) !== Number(f.year)) return 'วันเริ่มต้องอยู่ในปีของแผน';
      if ((new Date(`${en}T00:00:00Z`) - new Date(`${st}T00:00:00Z`)) / 86400000 > 30) return 'ช่วงตรวจยาวเกิน 31 วัน';
      if (f._teams && !f._teams.includes(f.team)) return 'ไม่มีสิทธิ์วางแผนของทีมนี้';
      const other = rows.filter(r => r.act_area === f.act_area && r.act_audit_plan !== f.act_audit_plan);
      const hit = other.find(r => planStart(r) <= en && st <= planEnd(r));
      if (hit) return `${tr('ช่วงวันที่ทับแผนรอบ')} ${hit.round} (${planRangeText(hit)})`;
      const sameRound = other.find(r => Number(r.round) === Number(f.round));
      return sameRound ? `${tr('พื้นที่นี้มีรอบ')} ${f.round} ${tr('แล้ว')} (${planRangeText(sameRound)})` : null;
    },
    name: (r, ctx) => `${ctx.areaName(r.act_area)} · ${tr('รอบ')} ${r.round} · ${planRangeText(r)}`,
    search: (r, ctx) => `${ctx.areaName(r.act_area)} ${r.team} ${planRangeText(r)} ${monthsShort()[Number(String(planStart(r)).slice(5, 7)) - 1]}`,
  },
};

/* ช่องที่ต้องกรอกยังว่าง → ข้อความ · ครบ → null */
export function missingField(cfg, value) {
  const f = cfg.fields.filter(x => (!x.showIf || x.showIf(value)) && x.required && !x.allowEmpty).find(x => String(value[x.key] ?? '').trim() === '');
  return f ? `${tr('กรอก')} "${tr(f.label)}" ${tr('ก่อน')}` : null;
}

