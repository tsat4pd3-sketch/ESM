/* ══ 🔧 ทะเบียนอาการเสีย + ประเภทงานที่บังคับเลือก — แท็บตั้งค่าของ /mtn-repair (2026-12-10) ══
   กฎ = utils/failureModes.js · ตาราง DR `mtn_failure_modes` + `mtn_repair_types.requires_failure_mode`
   🔴 ไม่มีปุ่มลบ — รหัสถูกอ้างจากใบซ่อมด้วยข้อความ ⇒ เลิกใช้ = ปิด (is_active=false) ใบเก่ายังโชว์ชื่อได้
   🔴 รหัส (`key`) ตั้งครั้งเดียวตอนเพิ่ม ห้ามแก้ — แก้ได้แค่ชื่อ/คำอธิบาย/คำที่ใช้เดา */
import { useEffect, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { tr } from '../utils/i18n';
import { toast } from './Toast';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { loadFailureModes } from '../lib/failureModesData';
import { FM_UNKNOWN } from '../utils/failureModes';

const inp = { width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box', minWidth: 0 };
const box = { background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 12 };
const kw = (a) => (Array.isArray(a) ? a.join(', ') : '');
const kwArr = (s) => String(s || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean);

export default function FailureModeMaster({ canEdit = false, repairTypes = [], onReload }) {
  const [st, setSt] = useState({ rows: null, error: null, loading: true });
  const [nonce, setNonce] = useState(0);
  const [nw, setNw] = useState({ label: '', hint: '', keywords: '' });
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
  const add = async () => {
    const label = nw.label.trim();
    if (!label) return toast.error(tr('ใส่ชื่ออาการก่อน'));
    if ((st.rows || []).some(r => r.label.trim() === label)) return toast.error(tr('มีชื่ออาการนี้แล้ว'));
    const maxSort = Math.max(0, ...(st.rows || []).filter(r => r.key !== FM_UNKNOWN).map(r => r.sort_order || 0));
    const ok = checkWrite(await supabaseDR.from('mtn_failure_modes').insert({
      key: `fm_${Date.now().toString(36)}`, label, hint: nw.hint.trim() || null, keywords: kwArr(nw.keywords), sort_order: maxSort + 10,
    }), tr('เพิ่มอาการเสีย'));
    if (ok) { setNw({ label: '', hint: '', keywords: '' }); reload(); }
  };
  const toggleType = async (t) => {
    const ok = checkWriteRows(await supabaseDR.from('mtn_repair_types').update({ requires_failure_mode: !t.requires_failure_mode }).eq('id', t.id).select('id'),
      tr('ตั้งค่าประเภทงานซ่อม'));
    if (ok) onReload?.();
  };

  const rows = st.rows || [];
  const typeColMissing = repairTypes.length > 0 && !('requires_failure_mode' in repairTypes[0]);
  const grid = { display: 'grid', gridTemplateColumns: '180px 1fr 1fr 110px', gap: 8, alignItems: 'center' };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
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

      <div style={box}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>{tr('รายการอาการเสีย')}</div>
        {st.loading && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}
        {!st.loading && st.error && <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠ {tr('อ่านทะเบียนอาการเสียไม่ได้')} ({st.error}) — {tr('ถ้ายังไม่ได้รัน migration ต้องรันก่อน')}</div>}
        {!st.loading && !st.error && (
          <div style={{ overflowX: 'auto' }}>
            <div style={{ width: 'max-content', minWidth: '100%', display: 'grid', gap: 6 }}>
              <div style={{ ...grid, fontSize: 11.5, color: 'var(--muted)', fontWeight: 700, padding: '0 4px' }}>
                <span>{tr('ชื่ออาการ')}</span><span>{tr('คำอธิบาย')}</span><span>{tr('คำที่ใช้เดา (คั่นด้วย ,)')}</span><span />
              </div>
              {canEdit && (
                <div style={grid}>
                  <input style={inp} value={nw.label} onChange={e => setNw(p => ({ ...p, label: e.target.value }))} placeholder={tr('เช่น สนิม/กัดกร่อน')} />
                  <input style={inp} value={nw.hint} onChange={e => setNw(p => ({ ...p, hint: e.target.value }))} />
                  <input style={inp} value={nw.keywords} onChange={e => setNw(p => ({ ...p, keywords: e.target.value }))} placeholder={tr('สนิม, กัดกร่อน')} />
                  <button type="button" className="pg-btn" onClick={add}>+ {tr('เพิ่ม')}</button>
                </div>
              )}
              {rows.map(r => (
                <div key={r.id} style={{ ...grid, opacity: r.is_active ? 1 : 0.55 }}>
                  <input style={inp} defaultValue={r.label} readOnly={!canEdit}
                    onBlur={canEdit ? e => { const v = e.target.value.trim(); if (v && v !== r.label) upd(r.id, { label: v }, tr('แก้ชื่ออาการ')); else e.target.value = r.label; } : undefined} />
                  <input style={inp} defaultValue={r.hint || ''} readOnly={!canEdit}
                    onBlur={canEdit ? e => { const v = e.target.value.trim(); if (v !== (r.hint || '')) upd(r.id, { hint: v || null }, tr('แก้คำอธิบาย')); } : undefined} />
                  <input style={inp} defaultValue={kw(r.keywords)} readOnly={!canEdit || r.key === FM_UNKNOWN}
                    onBlur={canEdit && r.key !== FM_UNKNOWN ? e => { const a = kwArr(e.target.value); if (kw(a) !== kw(r.keywords)) upd(r.id, { keywords: a }, tr('แก้คำที่ใช้เดา')); } : undefined} />
                  {r.key === FM_UNKNOWN
                    ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('ต้องมีเสมอ')}</span>
                    : <button type="button" className="pg-btn" disabled={!canEdit} onClick={() => upd(r.id, { is_active: !r.is_active }, tr('เปิด/ปิดอาการเสีย'))}
                        style={{ fontSize: 12 }}>{r.is_active ? tr('ปิดใช้') : tr('เปิดใช้')}</button>}
                </div>
              ))}
              {!rows.length && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ทะเบียนยังว่าง')}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
