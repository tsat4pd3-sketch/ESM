/* ══ 💰 100P & CR → Setting — คอลัมน์/ช่องของแต่ละส่วน (โปรเจค 100P · โปรเจค CR ภายใน · ค่าตั้งต้น) ══
   ใช้ตาราง/ฟอร์มของกลางจาก 5S (Table5s / FormModal) · ไฟล์ข้อมูลล้วน — ป้ายเป็นไทย แปลตอนวาด
   · โปรเจคผูกปี (year) · เลข Item ซ้ำได้ตามไฟล์ ⇒ คีย์ = id · ลำดับในตาราง = sort_no
   · `toForm(r)` = แปลงแถวฐาน → ค่าในฟอร์ม (เช่น progress สัดส่วน → %) · ctx.totals = ยอดลดรวมทั้งปีต่อโปรเจค */
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import { GROUPS_100P } from './p100.js';
import { STATUS, labelOf } from './labels.js';

const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const numOrNull = (v) => (v == null || String(v).trim() === '' ? null : Number(String(v).replace(/,/g, '')));
const statusCell = (r) => tr(labelOf(STATUS, r.status));
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const baht = (v) => (v == null ? '-' : nf.format(v));
const monthOpts = () => monthsShort().map((m, i) => ({ value: String(i + 1), label: m }));
const monthCell = (r) => (r.plan_month ? monthsShort()[r.plan_month - 1] : '-');
const totalCell = (r, ctx) => { const t = ctx?.totals?.get(r.id); return t == null ? '-' : baht(t); };
const toForm = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : String(v)]));
const checkNum = (f, keys) => {
  for (const k of keys) if (String(f[k] ?? '').trim() !== '' && !Number.isFinite(numOrNull(f[k]))) return 'ช่องตัวเลขใส่ได้เฉพาะตัวเลข';
  return null;
};
const common = (f, year) => ({
  year: Number(f.year || year), item_no: txt(f.item_no), name: f.name.trim(), owner: txt(f.owner),
  plan_month: f.plan_month ? Number(f.plan_month) : null, detail: txt(f.detail),
  sort_no: Number.isFinite(numOrNull(f.sort_no)) ? numOrNull(f.sort_no) : 0, status: f.status,
});
const nextSort = (rows) => rows.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0) + 1;
const SELECT = 'id, year, kind, grp_no, grp_name, item_no, name, material, material_name, owner, department, plan_month, detail, ptype, target, progress, registered, remark, sort_no, status';

export function sectionsFor() {
  return {
    p100: {
      dbTable: 'act01_project', key: 'id', yearly: true, kind: '100P',
      select: SELECT, order: [['sort_no', true], ['id', true]],
      columns: [
        { key: 'item_no', label: 'Item', width: 56, render: (r) => r.item_no || '-' },
        { key: 'grp', label: 'หมวด', render: (r) => r.grp_name || '-' },
        { key: 'name', label: 'Project Name' },
        { key: 'material', label: 'Material', mono: true, render: (r) => r.material || '-' },
        { key: 'material_name', label: 'Material Name', render: (r) => r.material_name || '-' },
        { key: 'owner', label: 'Responsibility', render: (r) => r.owner || '-' },
        { key: 'plan_month', label: 'Action Plan', width: 70, render: monthCell },
        { key: 'registered', label: 'Regjst', width: 60, render: (r) => (r.registered ? 'Done' : '-') },
        { key: 'total', label: 'ยอดลดรวมปีนี้ (บาท)', align: 'right', render: totalCell },
        { key: 'status', label: 'สถานะ', render: statusCell },
      ],
      fields: [
        { key: 'grp_no', label: 'หมวด', type: 'select', allowEmpty: true, options: GROUPS_100P.map(g => ({ value: g.value, label: `${g.value}. ${g.label}` })) },
        { key: 'item_no', label: 'Item', placeholder: 'เช่น 1.12' },
        { key: 'name', label: 'Project Name', required: true, wide: true },
        { key: 'material', label: 'Material (MAT)' },
        { key: 'material_name', label: 'Material Name' },
        { key: 'owner', label: 'Responsibility', placeholder: 'เช่น PD1 / ชื่อผู้รับผิดชอบ' },
        { key: 'plan_month', label: 'Action Plan (เดือน)', type: 'select', allowEmpty: true, options: monthOpts() },
        { key: 'registered', label: 'Regjst', type: 'select', required: true, options: [{ value: 'false', label: 'ยังไม่ขึ้นทะเบียน' }, { value: 'true', label: 'Done' }] },
        { key: 'detail', label: 'Implement Detail', wide: true },
        { key: 'sort_no', label: 'ลำดับในตาราง', type: 'number' },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
      ],
      blank: (year, rows) => ({ year, kind: '100P', grp_no: '', item_no: '', name: '', material: '', material_name: '', owner: '', plan_month: '', registered: 'false', detail: '', sort_no: String(nextSort(rows)), status: 'Active' }),
      toForm,
      toRow: (f, year) => {
        const g = GROUPS_100P.find(x => x.value === f.grp_no);
        return { ...common(f, year), kind: '100P', grp_no: txt(f.grp_no), grp_name: g ? g.label : txt(f.grp_name),
          material: txt(f.material), material_name: txt(f.material_name), registered: f.registered === 'true' };
      },
      check: (f) => checkNum(f, ['sort_no']),
      name: (r) => `${r.item_no ? `${r.item_no} · ` : ''}${r.name}`,
      search: (r) => `${r.item_no || ''} ${r.grp_name || ''} ${r.name} ${r.material || ''} ${r.material_name || ''} ${r.owner || ''} ${r.detail || ''}`,
    },

    cr: {
      dbTable: 'act01_project', key: 'id', yearly: true, kind: 'CR',
      select: SELECT, order: [['sort_no', true], ['id', true]],
      columns: [
        { key: 'item_no', label: 'Item', width: 56, render: (r) => r.item_no || '-' },
        { key: 'name', label: 'Project Name' },
        { key: 'ptype', label: 'Type', render: (r) => r.ptype || '-' },
        { key: 'owner', label: 'Responsibility', render: (r) => r.owner || '-' },
        { key: 'department', label: 'Department', render: (r) => r.department || '-' },
        { key: 'plan_month', label: 'Action Plan', width: 70, render: monthCell },
        { key: 'progress', label: 'Actual Status', align: 'right', render: (r) => (r.progress == null ? '-' : `${nf.format(r.progress * 100)}%`) },
        { key: 'target', label: 'Target (บาท)', align: 'right', render: (r) => baht(r.target) },
        { key: 'total', label: 'Actual ปีนี้ (บาท)', align: 'right', render: totalCell },
        { key: 'status', label: 'สถานะ', render: statusCell },
      ],
      fields: [
        { key: 'item_no', label: 'Item', placeholder: 'เช่น 15' },
        { key: 'ptype', label: 'Type', placeholder: 'เช่น IMPROVE' },
        { key: 'name', label: 'Project Name', required: true, wide: true },
        { key: 'owner', label: 'Responsibility', placeholder: 'ชื่อผู้รับผิดชอบ' },
        { key: 'department', label: 'Department', placeholder: 'เช่น MTN / PE' },
        { key: 'plan_month', label: 'Action Plan (เดือน)', type: 'select', allowEmpty: true, options: monthOpts() },
        { key: 'progress_pct', label: 'Actual Status (%)', type: 'number', placeholder: 'เช่น 100' },
        { key: 'target', label: 'Target Cost Saving (บาท)', type: 'number' },
        { key: 'detail', label: 'Implement Detail', wide: true },
        { key: 'remark', label: 'Remark', wide: true },
        { key: 'sort_no', label: 'ลำดับในตาราง', type: 'number' },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
      ],
      blank: (year, rows) => ({ year, kind: 'CR', item_no: String(nextSort(rows)), ptype: 'IMPROVE', name: '', owner: '', department: '', plan_month: '', progress_pct: '', target: '', detail: '', remark: '', sort_no: String(nextSort(rows)), status: 'Active' }),
      toForm: (r) => ({ ...toForm(r), progress_pct: r.progress == null ? '' : String(Math.round(r.progress * 10000) / 100) }),
      toRow: (f, year) => ({
        ...common(f, year), kind: 'CR', ptype: txt(f.ptype), department: txt(f.department),
        progress: numOrNull(f.progress_pct) == null ? null : numOrNull(f.progress_pct) / 100, target: numOrNull(f.target), remark: txt(f.remark),
      }),
      check: (f) => checkNum(f, ['progress_pct', 'target', 'sort_no']) || (numOrNull(f.progress_pct) < 0 ? 'Actual Status ติดลบไม่ได้' : null),
      name: (r) => `${r.item_no ? `${r.item_no} · ` : ''}${r.name}`,
      search: (r) => `${r.item_no || ''} ${r.name} ${r.ptype || ''} ${r.owner || ''} ${r.department || ''} ${r.detail || ''} ${r.remark || ''}`,
    },

    /* 🔗 08/12 เป้า = นิยาม KPI ระดับ ทั้งโรงงาน (100P + CR · สูตร p100_pct) แหล่งเดียว — ที่นี่อ่านอย่างเดียว · act01_setting เลิกใช้
       (user: "ปกติ เป้าหมาย จะเป็น 100P+CR ระดับโรงงาน" · "ค่าต้อง single source") */
    config: {
      key: 'key', yearly: true, virtual: true, readonly: true,
      columns: [
        { key: 'label', label: 'รายการ', render: (r) => tr(r.label) },
        { key: 'value', label: 'ค่า', render: (r) => r.value },
        { key: 'hint', label: 'หมายเหตุ', render: (r) => (r.hint ? tr(r.hint) : '') },
      ],
      rows: (def) => [
        { key: 'target', label: 'เป้า 100P + CR (% ของยอดขาย)', value: def?.target_value == null ? tr('ยังไม่ตั้ง') : `${def.target_value}%`,
          hint: def ? `KPI ทั้งโรงงาน · ${def.name}` : 'ตั้งที่ KPI → ขอบเขต ทั้งโรงงาน · ที่มาของตัวเลข = 🧮 สูตร 100P %' },
        { key: 'commit', label: 'Commitment (ขั้นเหลือง)', value: def?.commit_value == null ? '-' : `${def.commit_value}%`, hint: def?.commit_value == null ? 'ว่าง = ไม่มีขั้นเหลือง' : '' },
        { key: 'plan', label: 'ตัดสินแบบสะสมตามแผน', value: def?.score_by_plan ? tr('ใช่') : '-',
          hint: def?.score_by_plan ? 'หน้านี้ไม่มีแผนรายเดือนให้เทียบ — ดูผลผ่าน/ไม่ผ่านที่ KPI' : '' },
      ],
      name: (r) => tr(r.label),
      search: (r) => `${r.label} ${r.value}`,
    },
  };
}
