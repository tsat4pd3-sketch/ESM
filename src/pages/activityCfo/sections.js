/* ══ 🌍 CFO → Setting — คอลัมน์/ช่องของแต่ละส่วน (ทีม · กิจกรรม · ค่าตั้งต้น) · ใช้ตาราง/ฟอร์มของกลางจาก 5S (Table5s / FormModal) ══
   ไฟล์ข้อมูลล้วน — ป้ายเป็นไทยล้วน แปลตอนวาด · ตัวเลือกที่มาจากฐาน (EF · EF SAP) ส่งเข้ามาทาง `sectionsFor(ctx)`
   · กิจกรรม: เลือก EF จากสำเนาที่มีอยู่ (act08_ef) — สร้างสำเนา EF ใหม่จากตารางอ้างอิง (EF TGO / CFP) = รอบหน้า (หน้า Emission Factor)
   · EF ที่ถูกใช้แล้ว "ห้ามแก้ค่า" (กติกาเว็บเดิม) ⇒ หน้านี้ไม่มีช่องแก้ค่า EF เลย */
import { tr } from '../../utils/i18n';
import { CALCS, PROVIDERS, SETTING_KEYS, STATUS, TEAM_ROLES, labelOf, teamKey } from './labels.js';
import { normCa } from './elecBill.js';

const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const statusCell = (r) => tr(labelOf(STATUS, r.status));
const fmtEf = (v) => (v == null ? '-' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }));   // CFO = ทศนิยม 4 ตำแหน่ง

/** @param {{ efs: any[], usageEfs: any[], settings: Record<string,string>, activities?: any[] }} ctx */
export function sectionsFor(ctx) {
  const efOf = new Map(ctx.efs.map(e => [e.id, e]));
  /* มิเตอร์ผูกได้เฉพาะกิจกรรม Scope 2 ที่ไม่มีสูตร (ปริมาณ = kWh ตรงๆ) — ตรงกับ act08_bill_post() */
  const acts = ctx.activities || [];
  const actOf = new Map(acts.map(a => [a.id, a]));
  const s2Opts = acts.filter(a => !a.calc && String(efOf.get(a.ef_id)?.scope_code || '').startsWith('2'))
    .map(a => ({ value: String(a.id), label: `${a.department} · ${a.name}${a.status === 'Active' ? '' : ' (ปิด)'}` }));
  const efLabel = (e) => (e ? `${e.scope_code} · ${e.name} (${fmtEf(e.kgco2e)} kgCO₂e/${e.unit})` : '-');
  const efOpts = ctx.efs.filter(e => e.status === 'Active' && e.kgco2e != null && e.scope_code !== '3-3')
    .map(e => ({ value: String(e.id), label: efLabel(e) }));
  const ef3Opts = [{ value: '', label: '— ไม่คิด 3-3 —' }, ...ctx.efs.filter(e => e.status === 'Active' && e.scope_code === '3-3').map(e => ({ value: String(e.id), label: efLabel(e) }))];
  const usageOpts = [{ value: '', label: '—' }, ...ctx.usageEfs.filter(u => u.status === 'Active').map(u => ({ value: u.id, label: `${u.id} · ${u.name} (${u.unit || '-'})` }))];

  return {
    team: {
      dbTable: 'act08_team', key: 'act_team', yearly: true,
      select: '*', order: [['role', true], ['department', true], ['employee_code', true]],
      columns: [
        { key: 'employee_code', label: 'รหัส', mono: true, width: 90 },
        { key: 'employee_name', label: 'ชื่อ', render: (r) => r.employee_name || '-' },
        { key: 'role', label: 'บทบาท', render: (r) => tr(labelOf(TEAM_ROLES, r.role)) },
        { key: 'department', label: 'หน่วยงานที่ดูแล', render: (r) => r.department || '-' },
        { key: 'status', label: 'สถานะ', render: statusCell },
      ],
      fields: [
        { key: 'employee_code', label: 'พนักงาน', type: 'person', required: true, wide: true },
        { key: 'role', label: 'บทบาท', type: 'select', required: true, options: TEAM_ROLES },
        { key: 'department', label: 'หน่วยงานที่ดูแล', placeholder: 'เช่น PD1 / MTN', showIf: (f) => f.role === 'member' },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
      ],
      blank: (year) => ({ year, employee_code: '', employee_name: '', role: 'member', department: '', status: 'Active' }),
      toRow: (f) => {
        const row = { year: Number(f.year), employee_code: f.employee_code.trim(), employee_name: txt(f.employee_name), role: f.role,
          department: f.role === 'member' ? txt(f.department) : null, status: f.status };
        return { ...row, team_key: teamKey(row) };
      },
      check: (f) => {
        if (!/^\d{7}$/.test(f.employee_code.trim())) return 'เลือกพนักงานจากทะเบียน (รหัส 7 หลัก)';
        if (f.role === 'member' && !txt(f.department)) return 'ตัวแทนหน่วยงานต้องระบุหน่วยงานที่ดูแล';
        return null;
      },
      name: (r) => `${r.employee_code} ${r.employee_name || ''}`.trim(),
      search: (r) => `${r.employee_code} ${r.employee_name || ''} ${tr(labelOf(TEAM_ROLES, r.role))} ${r.department || ''}`,
    },

    activity: {
      dbTable: 'act08_activity', key: 'id', yearly: false,
      select: '*', order: [['department', true], ['id', true]],
      columns: [
        { key: 'id', label: 'id', align: 'right', width: 56 },
        { key: 'department', label: 'หน่วยงาน', width: 90 },
        { key: 'name', label: 'กิจกรรม' },
        { key: 'detail', label: 'รายละเอียด', render: (r) => r.detail || '-' },
        { key: 'scope', label: 'หมวด', width: 64, render: (r) => efOf.get(r.ef_id)?.scope_code || '-' },
        { key: 'ef_id', label: 'EF (kgCO₂e/หน่วย)', render: (r) => { const e = efOf.get(r.ef_id); return e ? `${e.name} · ${fmtEf(e.kgco2e)}/${e.unit}` : '-'; } },
        { key: 'calc', label: 'สูตร', render: (r) => tr(labelOf(CALCS, r.calc || '')) },
        { key: 'ef3_id', label: '3-3', width: 48, render: (r) => (r.ef3_id ? '✓' : '') },
        { key: 'status', label: 'สถานะ', render: statusCell },
      ],
      fields: [
        { key: 'department', label: 'หน่วยงาน', required: true, placeholder: 'เช่น PD1' },
        { key: 'name', label: 'ชื่อกิจกรรม', required: true },
        { key: 'detail', label: 'รายละเอียด', wide: true },
        { key: 'ef_id', label: 'Emission Factor', type: 'select', required: true, wide: true, options: efOpts },
        { key: 'calc', label: 'สูตรปริมาณ', type: 'select', allowEmpty: true, options: CALCS },
        { key: 'usage_id', label: 'Id_usage (EF SAP)', type: 'select', allowEmpty: true, options: usageOpts, showIf: (f) => f.calc === 'usage' },
        { key: 'costcenter', label: 'Cost Center', showIf: (f) => f.calc === 'usage' },
        { key: 'ef3_id', label: 'EF 3-3 (การได้มาของเชื้อเพลิง/ไฟฟ้า)', type: 'select', allowEmpty: true, wide: true, options: ef3Opts },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
      ],
      blank: () => ({ department: '', name: '', detail: '', ef_id: efOpts[0]?.value || '', calc: '', usage_id: '', costcenter: '', ef3_id: '', status: 'Active' }),
      toRow: (f) => ({
        department: f.department.trim(), name: f.name.trim(), detail: txt(f.detail), ef_id: Number(f.ef_id), gwp_code: f.gwp_code || 'AR5',
        calc: f.calc || null, usage_id: f.calc === 'usage' ? txt(f.usage_id) : null, costcenter: f.calc === 'usage' ? txt(f.costcenter) : null,
        ef3_id: f.ef3_id ? Number(f.ef3_id) : null, ef3_off: !f.ef3_id, status: f.status,
      }),
      check: (f) => {
        if (!f.ef_id) return 'เลือก Emission Factor';
        if (f.calc === 'usage' && (!txt(f.usage_id) || !txt(f.costcenter))) return 'สูตร Usage จาก SAP ต้องเลือก Id_usage และใส่ Cost Center';
        return null;
      },
      name: (r) => `${r.department} · ${r.name}`,
      search: (r) => `${r.id} ${r.code || ''} ${r.department} ${r.name} ${r.detail || ''} ${efOf.get(r.ef_id)?.name || ''} ${efOf.get(r.ef_id)?.scope_code || ''}`,
    },

    /* ⚡ ทะเบียนมิเตอร์ / บัญชีผู้ใช้ไฟฟ้า (05/12) — บิลรายเดือนจับด้วยเลข CA · kWh ไปลงกิจกรรม Scope 2 ที่ผูกไว้ */
    meter: {
      dbTable: 'act08_meter', key: 'id', yearly: false,
      select: '*', order: [['status', true], ['ca_no', true]],
      columns: [
        { key: 'ca_no', label: 'เลขผู้ใช้ไฟ (CA)', mono: true },
        { key: 'meter_no', label: 'เลขมิเตอร์', mono: true, render: (r) => r.meter_no || '-' },
        { key: 'name', label: 'ชื่อเรียก' },
        { key: 'location', label: 'ที่ตั้ง', render: (r) => r.location || '-' },
        { key: 'provider', label: 'การไฟฟ้า', width: 70, render: (r) => tr(labelOf(PROVIDERS, r.provider)) },
        { key: 'rate_type', label: 'อัตรา', render: (r) => r.rate_type || '-' },
        { key: 'activity_id', label: 'ลงกิจกรรม', render: (r) => { const a = actOf.get(r.activity_id); return a ? `${a.department} · ${a.name}` : '-'; } },
        { key: 'status', label: 'สถานะ', render: statusCell },
      ],
      fields: [
        { key: 'ca_no', label: 'เลขผู้ใช้ไฟฟ้า (CA)', required: true, placeholder: 'ตัวเลขบนบิล' },
        { key: 'meter_no', label: 'เลขมิเตอร์' },
        { key: 'name', label: 'ชื่อเรียก', required: true, placeholder: 'เช่น หม้อแปลง 1 · อาคาร A' },
        { key: 'location', label: 'ที่ตั้ง' },
        { key: 'department', label: 'หน่วยงาน' },
        { key: 'provider', label: 'การไฟฟ้า', type: 'select', required: true, options: PROVIDERS },
        { key: 'rate_type', label: 'อัตรา', placeholder: 'เช่น 3.2.2 TOU' },
        { key: 'activity_id', label: 'ลง kWh เข้ากิจกรรม (Scope 2)', type: 'select', allowEmpty: true, wide: true, options: s2Opts },
        { key: 'remark', label: 'หมายเหตุ', wide: true },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
      ],
      blank: () => ({ ca_no: '', meter_no: '', name: '', location: '', department: '', provider: 'PEA', rate_type: '', activity_id: s2Opts.length === 1 ? s2Opts[0].value : '', remark: '', status: 'Active' }),
      toRow: (f) => ({
        ca_no: normCa(f.ca_no), meter_no: txt(f.meter_no), name: f.name.trim(), location: txt(f.location), department: txt(f.department),
        provider: f.provider, rate_type: txt(f.rate_type), activity_id: f.activity_id ? Number(f.activity_id) : null, remark: txt(f.remark), status: f.status,
      }),
      check: (f, rows = []) => {
        const ca = normCa(f.ca_no);
        if (!ca) return 'ใส่เลขผู้ใช้ไฟฟ้า (CA)';
        if (rows.some(r => r.ca_no === ca && String(r.id) !== String(f.id ?? ''))) return 'เลขผู้ใช้ไฟฟ้านี้มีในทะเบียนแล้ว';
        return null;
      },
      name: (r) => `${r.ca_no} ${r.name}`,
      search: (r) => `${r.ca_no} ${r.meter_no || ''} ${r.name} ${r.location || ''} ${r.department || ''} ${r.rate_type || ''}`,
    },

    /* ค่าตั้งต้น: 1 แถว = 1 คีย์ใน act08_setting · ว่าง = ลบคีย์ (ใช้ค่าเดิมของระบบ) */
    config: {
      dbTable: 'act08_setting', key: 'key', yearly: false, virtual: true,
      columns: [
        { key: 'label', label: 'รายการ', render: (r) => tr(r.label) },
        { key: 'value', label: 'ค่า', render: (r) => (r.value === '' ? '-' : r.value) },
        { key: 'hint', label: 'หมายเหตุ', render: (r) => (r.hint ? tr(r.hint) : '') },
      ],
      fields: [
        { key: 'value', label: 'ค่า', wide: true },
      ],
      rows: () => SETTING_KEYS.map(s => ({ ...s, value: ctx.settings[s.key] ?? '' })),
      toRow: (f) => ({ key: f.key, value: String(f.value ?? '').trim() }),
      check: (f) => {
        const v = String(f.value ?? '').trim();
        if (v === '' || f.key === 's3_mag_bands') return f.key === 's3_mag_bands' && v && !/^\d+(\.\d+)?(,\d+(\.\d+)?){3}$/.test(v) ? 'ใส่ 4 ค่าคั่นด้วยจุลภาค เช่น 10,20,30,40' : null;
        if (!Number.isFinite(Number(v))) return 'ใส่เป็นตัวเลข';
        if (f.key === 'base_year' && !/^(19|20)\d{2}$/.test(v)) return 'ปีฐานเป็น ค.ศ. 4 หลัก เช่น 2025';
        return null;
      },
      name: (r) => tr(r.label),
      search: (r) => `${r.label} ${r.value}`,
    },
  };
}
