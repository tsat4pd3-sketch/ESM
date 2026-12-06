/* ══ 🛡️ KYT → Setting › ทีม KYT รายแผนก (06/12 · คำสั่ง user "แต่ละแผนกจะแต่งตั้งทีม ทำ KYT เดือนละครั้ง") ══
   · 1 ทีม = ส่วนงาน/แผนก (เลือกจากผังองค์กร `<SectionScopeSelect pickDept>` · เก็บ orgKey แบบ employees.department)
     + ชื่อกลุ่ม + สมาชิก (เลือกจากทะเบียนพนักงาน · หัวหน้ากลุ่ม/สมาชิก) · ผูกปี — ปีใหม่กด "คัดลอกทีมจากปีที่แล้ว"
   · ลบทีมที่มีผล KYT แล้วไม่ได้ (FK restrict) ⇒ จอบอกให้ "ปิด" แทน · สมาชิกหายตามทีม (cascade)
   · เขียน = act_kyt:manage (RLS ชุดเดียวกัน) */
import { useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import PersonSelect from '../../components/PersonSelect';
import SectionScopeSelect from '../../components/SectionScopeSelect';
import { tr } from '../../utils/i18n';
import { yearDisplay } from '../../utils/dateFormat';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { Table5s } from '../activity5s/setting';
import { stamp } from '../activity5s/sections';
import { MEMBER_ROLE, STATUS, labelOf } from './labels.js';
import { unitLabel } from './kyt.js';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

const CFG = {
  key: 'id',
  columns: [
    { key: 'unit', label: 'ส่วนงาน › แผนก', render: (r) => unitLabel(r) },
    { key: 'name', label: 'ชื่อกลุ่ม' },
    { key: 'leader', label: 'หัวหน้ากลุ่ม', render: (r, ctx) => (ctx.mem.get(r.id) || []).filter(m => m.role === 'leader').map(m => m.employee_name || m.employee_code).join(', ') || '-' },
    { key: 'n', label: 'สมาชิก (คน)', align: 'right', width: 90, render: (r, ctx) => (ctx.mem.get(r.id) || []).length },
    { key: 'sent', label: 'ส่ง KYT ปีนี้', align: 'right', width: 100, render: (r, ctx) => `${ctx.sent.get(r.id) || 0} / 12` },
    { key: 'status', label: 'สถานะ', width: 80, render: (r) => tr(labelOf(STATUS, r.status)) },
  ],
};

function GroupModal({ value, onChange, onSave, onClose, busy, mode }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const members = value.members || [];
  const addMember = (p) => {
    if (!p?.employee_code) return;
    if (members.some(m => m.employee_code === p.employee_code)) { toast.info(`${p.name} ${tr('อยู่ในทีมแล้ว')}`); return; }
    set('members', [...members, { employee_code: p.employee_code, employee_name: p.name, role: members.length ? 'member' : 'leader' }]);
  };
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 620px)', maxWidth: 620, maxHeight: '94vh', overflowY: 'auto' }}>
        <h3 style={{ marginTop: 0, marginBottom: 14, fontSize: 17, color: 'var(--text)' }}>{mode === 'add' ? tr('เพิ่มทีม KYT') : tr('แก้ไขทีม KYT')}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('แผนก')} *</label>
            <SectionScopeSelect pickDept value={value.section} dept={value.department} width="100%" allLabel={tr('— เลือกส่วนงาน / แผนก —')}
              onChange={(section, info) => onChange({ ...value, section: section || '', department: info?.kind === 'department' ? (info.unit || '') : '' })} />
          </div>
          <div>
            <label style={lab}>{tr('ชื่อกลุ่ม')} *</label>
            <input style={inp} value={value.name} onChange={e => set('name', e.target.value)} placeholder={tr('เช่น กลุ่ม 1 / Press A')} />
          </div>
          <div>
            <label style={lab}>{tr('สถานะ')} *</label>
            <select style={inp} value={value.status} onChange={e => set('status', e.target.value)}>
              {STATUS.map(s => <option key={s.value} value={s.value}>{tr(s.label)}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('รายชื่อสมาชิก')} * <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({members.length} {tr('คน')})</span></label>
            <PersonSelect source="employees" allowFree={false} value="" onChange={addMember} placeholder={tr('ค้นชื่อ / รหัสพนักงาน เพื่อเพิ่มเข้าทีม…')} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
              {members.map((m, i) => (
                <div key={m.employee_code} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
                  <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text2)', minWidth: 64 }}>{m.employee_code}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{m.employee_name || '-'}</span>
                  <select style={{ ...inp, width: 'auto', padding: '3px 6px', fontSize: 12 }} value={m.role}
                    onChange={e => set('members', members.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} aria-label={tr('บทบาท')}>
                    {MEMBER_ROLE.map(r => <option key={r.value} value={r.value}>{tr(r.label)}</option>)}
                  </select>
                  <button type="button" className="pg-btn" style={{ padding: '2px 8px' }} onClick={() => set('members', members.filter((_, j) => j !== i))}
                    aria-label={tr('เอาออกจากทีม')} title={tr('เอาออกจากทีม')}>✕</button>
                </div>
              ))}
              {!members.length && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีสมาชิก — ค้นชื่อในช่องด้านบนเพื่อเพิ่ม (คนแรก = หัวหน้ากลุ่ม)')}</div>}
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('หมายเหตุ')}</label>
            <input style={inp} value={value.remark} onChange={e => set('remark', e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <button className="pg-btn" onClick={onSave} disabled={busy} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{busy ? tr('กำลังบันทึก…') : tr('บันทึก')}</button>
        </div>
      </div>
    </div>
  );
}

/** @param {{ year: number, yearPick: any, canEdit: boolean, data: any, q: string, reload: () => void, active: boolean }} p */
export default function useGroupSetting({ year, yearPick, canEdit, data, q, reload, active }) {
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => data?.groups || [], [data]);
  const ctx = useMemo(() => {
    const mem = new Map(), sent = new Map();
    for (const m of data?.members || []) mem.set(m.group_id, [...(mem.get(m.group_id) || []), m]);
    for (const k of data?.kyts || []) sent.set(k.group_id, (sent.get(k.group_id) || 0) + 1);
    return { mem, sent };
  }, [data]);
  const n = q.trim().toLowerCase();
  const shown = !n ? groups : groups.filter(g => `${unitLabel(g)} ${g.name} ${(ctx.mem.get(g.id) || []).map(m => `${m.employee_code} ${m.employee_name || ''}`).join(' ')}`.toLowerCase().includes(n));
  const current = groups.find(g => g.id === pick) || null;

  const openAdd = () => setForm({ mode: 'add', value: { section: '', department: '', name: '', status: 'Active', remark: '', members: [] } });
  const openEdit = (g) => setForm({ mode: 'edit', id: g.id, value: { section: g.section, department: g.department || '', name: g.name, status: g.status, remark: g.remark || '',
    members: (ctx.mem.get(g.id) || []).map(m => ({ employee_code: m.employee_code, employee_name: m.employee_name, role: m.role })) } });

  const save = async () => {
    const v = form.value;
    if (!v.section) { toast.error(tr('เลือกส่วนงาน / แผนก')); return; }
    if (!txt(v.name)) { toast.error(tr('ใส่ชื่อกลุ่ม')); return; }
    if (!v.members.length) { toast.error(tr('ทีมต้องมีสมาชิกอย่างน้อย 1 คน')); return; }
    const row = { year, section: v.section, department: txt(v.department), name: txt(v.name), status: v.status, remark: txt(v.remark), ...stamp() };
    setBusy(true);
    const res = form.mode === 'add'
      ? await supabase.from('act04_group').insert([row]).select('id')
      : await supabase.from('act04_group').update(row).eq('id', form.id).select('id');
    const label = form.mode === 'add' ? tr('เพิ่มทีม') : tr('บันทึกทีม');
    if (!(form.mode === 'add' ? checkWrite(res, label) : checkWriteRows(res, label))) { setBusy(false); return; }
    const gid = res.data[0].id;
    /* สมาชิก: ลบคนที่เอาออก → upsert ที่เหลือ (คีย์ group_id+employee_code = unique index คอลัมน์ล้วน) */
    const keep = new Set(v.members.map(m => m.employee_code));
    const gone = (ctx.mem.get(gid) || []).filter(m => !keep.has(m.employee_code)).map(m => m.id);
    if (gone.length) {
      const d = await supabase.from('act04_member').delete().in('id', gone).select('id');
      if (!checkWriteRows(d, tr('เอาสมาชิกออก'))) { setBusy(false); reload(); return; }
    }
    const up = await supabase.from('act04_member').upsert(v.members.map(m => ({ group_id: gid, employee_code: m.employee_code, employee_name: m.employee_name || null, role: m.role, ...stamp() })),
      { onConflict: 'group_id,employee_code' }).select('id');
    setBusy(false);
    if (!checkWrite(up, tr('บันทึกสมาชิก'))) { reload(); return; }
    toast.success(`${label} ${v.name} ${tr('แล้ว')}`);
    setForm(null); setPick(gid); reload();
  };

  const remove = async () => {
    if (!current) return;
    const sent = ctx.sent.get(current.id) || 0;
    if (sent) { toast.error(`${current.name} ${tr('มีผล KYT แล้ว')} ${sent} ${tr('เดือน — ลบไม่ได้ ให้แก้สถานะเป็น "ปิด" แทน (ผลงานเดิมยังอยู่)')}`); return; }
    if (!await askConfirm(`${tr('ลบทีม')} "${current.name}" (${unitLabel(current)}) ${tr('และรายชื่อสมาชิก')} ?`)) return;
    const res = await supabase.from('act04_group').delete().eq('id', current.id).select('id');
    if (!checkWriteRows(res, tr('ลบทีม'))) return;
    toast.success(`${tr('ลบทีม')} ${current.name} ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  /* ปีใหม่ = คัดลอกทีมที่ใช้งาน + สมาชิกของปีก่อน (ทีมชื่อซ้ำในแผนกเดียวกันข้าม) */
  const copyPrev = async () => {
    const prev = year - 1;
    const { data: pg, error } = await supabase.from('act04_group').select('id, section, department, name, sort_no, remark').eq('year', prev).eq('status', 'Active');
    if (error) { toast.error(`${tr('อ่านทีมปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!pg?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มีทีม KYT')}`); return; }
    const k = (g) => `${g.section}|${g.department || ''}|${g.name}`;
    const have = new Set(groups.map(k));
    const add = pg.filter(g => !have.has(k(g)));
    if (!add.length) { toast.info(tr('ทุกทีมของปีก่อนอยู่ในปีนี้แล้ว')); return; }
    if (!await askConfirm(`${tr('คัดลอกทีม KYT จากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${add.length} ${tr('ทีม')} (${tr('รวมรายชื่อสมาชิก')}) ?`)) return;
    setBusy(true);
    const { data: pm, error: e2 } = await supabase.from('act04_member').select('group_id, employee_code, employee_name, role').in('group_id', add.map(g => g.id));
    if (e2) { setBusy(false); toast.error(`${tr('อ่านสมาชิกปีก่อนไม่ได้')}: ${e2.message}`); return; }
    const ins = await supabase.from('act04_group').insert(add.map(g => ({ year, section: g.section, department: g.department, name: g.name, sort_no: g.sort_no, remark: g.remark, status: 'Active', ...stamp() }))).select('id, section, department, name');
    if (!checkWrite(ins, tr('คัดลอกทีม'))) { setBusy(false); return; }
    const newId = new Map(ins.data.map(g => [k(g), g.id]));
    const oldKey = new Map(add.map(g => [g.id, k(g)]));
    const mem = (pm || []).map(m => ({ group_id: newId.get(oldKey.get(m.group_id)), employee_code: m.employee_code, employee_name: m.employee_name, role: m.role, ...stamp() })).filter(m => m.group_id);
    const mi = mem.length ? await supabase.from('act04_member').insert(mem).select('id') : { data: [], error: null };
    setBusy(false);
    if (checkWrite(mi, tr('คัดลอกสมาชิก'))) toast.success(`${tr('คัดลอกแล้ว')} ${ins.data.length} ${tr('ทีม')} · ${mem.length} ${tr('คน')}`);
    reload();
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์ตั้งทีม KYT' : 'คลิกเลือกทีมในตารางก่อน';
  const tools = !active ? [] : [
    { key: 'add', label: 'เพิ่มทีม', onClick: openAdd, disabled: !(canEdit && data), why },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(canEdit && current), why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(canEdit && current), why },
    { key: 'import', label: 'คัดลอกทีมจากปีที่แล้ว', onClick: copyPrev, disabled: !(canEdit && data) || busy, why: !canEdit ? why : 'กำลังทำงาน…' },
  ];

  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{!data ? tr('กำลังโหลด…') : `${shown.length} ${tr('ทีม')}`}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('แต่ละแผนกแต่งตั้งทีม · ทีมละ 1 ครั้ง/เดือน · ปีใหม่กด 📥 คัดลอกทีมจากปีที่แล้ว')}</span>
      </div>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์ตั้งทีม KYT (สิทธิ์ "act_kyt:manage")')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={CFG} rows={shown} ctx={ctx} selected={pick} onSelect={setPick} onOpen={(g) => canEdit && openEdit(g)}
        empty={!data ? tr('กำลังโหลด…') : tr(canEdit ? 'ยังไม่มีทีม KYT ของปีนี้ — กด ➕ เพิ่มทีม หรือคัดลอกจากปีที่แล้ว' : 'ยังไม่มีทีม KYT ของปีนี้')} />
      {form && (
        <GroupModal mode={form.mode} value={form.value} busy={busy}
          onChange={(next) => setForm(f => ({ ...f, value: next }))} onSave={save} onClose={() => setForm(null)} />
      )}
    </>
  );
  return { tools, body };
}
