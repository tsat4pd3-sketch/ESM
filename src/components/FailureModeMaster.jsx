/* ══ 🔧 ทะเบียนอาการเสีย + ประเภทงานที่บังคับเลือก — แท็บตั้งค่าของ /mtn-repair (2026-12-10) ══
   กฎ = utils/failureModes.js · ตาราง DR `mtn_failure_modes` + `mtn_repair_types.requires_failure_mode`
   🔴 ไม่มีปุ่มลบ — รหัสถูกอ้างจากใบซ่อมด้วยข้อความ ⇒ เลิกใช้ = ปิด (is_active=false) ใบเก่ายังโชว์ชื่อได้
   🔴 รหัส (`key`) ตั้งครั้งเดียวตอนเพิ่ม ห้ามแก้ — แก้ได้แค่ชื่อ/คำอธิบาย/คำที่ใช้เดา */
import { useEffect, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { tr } from '../utils/i18n';
import { toast } from './Toast';
import MasterTable from './MasterTable';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { loadFailureModes } from '../lib/failureModesData';
import { FM_UNKNOWN } from '../utils/failureModes';

const box = { background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 12 };
const kw = (a) => (Array.isArray(a) ? a.join(', ') : '');
const kwArr = (s) => String(s || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean);

export default function FailureModeMaster({ canEdit = false, repairTypes = [], onReload }) {
  const [st, setSt] = useState({ rows: null, error: null, loading: true });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    loadFailureModes({ includeInactive: true }).then(r => { if (alive) setSt({ rows: r.modes, error: r.error, loading: false }); });
    return () => { alive = false; };
  }, [nonce]);
  const reload = () => setNonce(n => n + 1);

  const upd = async (id, patch, label) => {
    const ok = checkWriteRows(await supabaseDR.from('mtn_failure_modes').update(patch).eq('id', id).select('id'), label);
    if (ok) reload();
    return ok;
  };
  const add = async (d) => {
    const label = d.label.trim();
    if ((st.rows || []).some(r => r.label.trim() === label)) { toast.error(tr('มีชื่ออาการนี้แล้ว')); return false; }
    const maxSort = Math.max(0, ...(st.rows || []).filter(r => r.key !== FM_UNKNOWN).map(r => r.sort_order || 0));
    const ok = checkWrite(await supabaseDR.from('mtn_failure_modes').insert({
      key: `fm_${Date.now().toString(36)}`, label, hint: d.hint.trim() || null, keywords: kwArr(d.keywords), sort_order: maxSort + 10,
    }), tr('เพิ่มอาการเสีย'));
    if (ok) reload();
    return ok;
  };
  const save = async (d, r) => {
    if (!r) return await add(d);
    const patch = {};
    const label = d.label.trim(), hint = d.hint.trim(), words = kwArr(d.keywords);
    if (label !== r.label) patch.label = label;
    if (hint !== (r.hint || '')) patch.hint = hint || null;
    if (r.key !== FM_UNKNOWN && kw(words) !== kw(r.keywords)) patch.keywords = words;
    return !Object.keys(patch).length || await upd(r.id, patch, tr('แก้อาการเสีย'));
  };
  const toggleType = async (t) => {
    const ok = checkWriteRows(await supabaseDR.from('mtn_repair_types').update({ requires_failure_mode: !t.requires_failure_mode }).eq('id', t.id).select('id'),
      tr('ตั้งค่าประเภทงานซ่อม'));
    if (ok) onReload?.();
  };

  const rows = st.rows || [];
  const typeColMissing = repairTypes.length > 0 && !('requires_failure_mode' in repairTypes[0]);

  const intro = (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
        {tr('ช่างเลือกอาการเสียจากรายการนี้ตอนลงผลซ่อม · ระบบเดาจาก "คำที่ใช้เดา" ในข้อความสาเหตุ/วิธีแก้ แล้วเสนอให้กดเลือก (ไม่เลือกแทน)')}
        <br />{tr('ไม่มีปุ่มลบ — ใบซ่อมเก่าอ้างรหัสอยู่ · เลิกใช้ให้กดปิด')}
      </div>

      <div style={box}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>{tr('ประเภทงานที่ต้องเลือกอาการเสีย')}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{tr('เครื่องเกรด A ต้องเลือกทุกประเภทงานอยู่แล้ว · ที่ติ๊กตรงนี้ = บังคับทุกเครื่อง')}</div>
        {typeColMissing
          ? <div style={{ fontSize: 12, color: 'var(--amber)' }}>⚠ {tr('ฐานข้อมูลยังไม่มีคอลัมน์ requires_failure_mode — ต้องรัน migration ก่อน')}</div>
          : <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {repairTypes.map(t => {
                const on = !!t.requires_failure_mode;
                return (
                  <button key={t.id} type="button" disabled={!canEdit} onClick={() => toggleType(t)}
                    className="pg-btn" aria-pressed={on}
                    style={{ fontSize: 12.5, borderColor: on ? 'var(--accent)' : undefined, background: on ? 'var(--accent-dim)' : undefined,
                      color: on ? 'var(--accent)' : undefined, cursor: canEdit ? 'pointer' : 'not-allowed' }}>
                    {on ? '✓ ' : ''}{t.name}{t.prefix ? ` (${t.prefix})` : ''}
                  </button>);
              })}
            </div>}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {(!st.rows || st.error) && intro}
      {st.loading && !st.rows && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}
      {!st.loading && st.error && <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠ {tr('อ่านทะเบียนอาการเสียไม่ได้')} ({st.error}) — {tr('ถ้ายังไม่ได้รัน migration ต้องรันก่อน')}</div>}
      {/* ค้างตารางเดิมไว้ระหว่างโหลดซ้ำ — ถอดตารางทิ้ง = popup/ตัวกรองที่เปิดอยู่หายหลังบันทึก */}
      {st.rows && !st.error && (
        <MasterTable rows={rows} onRefresh={reload} canAdd={canEdit} canEdit={canEdit} addWhy="ไม่มีสิทธิ์แก้ข้อมูลหลัก"
          addTitle={tr('เพิ่มอาการเสีย')} editTitle={tr('แก้ไขอาการเสีย')} emptyText="ทะเบียนยังว่าง" note={intro}
          filter={{ all: tr('เปิดและปิดใช้'), options: [{ value: 'on', label: 'เปิดใช้' }, { value: 'off', label: 'ปิดใช้' }], apply: (l, v) => l.filter(r => !!r.is_active === (v === 'on')) }}
          cols={[
            { k: 'label', label: 'ชื่ออาการ', render: r => <b>{r.label}</b> },
            { k: 'hint', label: 'คำอธิบาย', grow: true },
            { k: 'keywords', label: 'คำที่ใช้เดา', grow: true, text: r => kw(r.keywords), render: r => kw(r.keywords) || '—' },
            { k: 'is_active', label: 'การใช้งาน', align: 'center', text: r => (r.is_active ? tr('เปิดใช้') : tr('ปิดใช้')), render: r => (r.key === FM_UNKNOWN ? tr('ต้องมีเสมอ') : r.is_active ? tr('เปิดใช้') : tr('ปิดใช้')) },
          ]}
          form={[
            { k: 'label', label: 'ชื่ออาการ', required: true, span: true, placeholder: 'เช่น สนิม/กัดกร่อน' },
            { k: 'hint', label: 'คำอธิบาย', span: true },
            { k: 'keywords', label: 'คำที่ใช้เดา (คั่นด้วย ,)', span: true, placeholder: 'สนิม, กัดกร่อน', readOnly: r => r?.key === FM_UNKNOWN },
          ]}
          draftOf={r => ({ label: r?.label || '', hint: r?.hint || '', keywords: kw(r?.keywords) })}
          onSave={save}
          rowTools={[{ key: 'active', label: r => (r && !r.is_active ? 'เปิดใช้' : 'ปิดใช้'), run: r => upd(r.id, { is_active: !r.is_active }, tr('เปิด/ปิดอาการเสีย')),
            lock: r => (r.key === FM_UNKNOWN ? tr('ต้องมีเสมอ') : null) }]} />
      )}
    </div>
  );
}
