/* ══ 🔗 รหัสอ้างอิงข้ามกิจกรรม (06/12 · loop smf01 · user "Kaizen กับ QCC แยกกันนะกิจกรรม แต่ถ้าจะนำกิจกรรมมาทำอีกกิจกรรม อาจจะมีเลข Code เพื่อเชื่อมโยงถึงกัน") ══
   ช่อง `ref_code` (act05_kaizen · act06_qcc) = เลขทะเบียนของใบในอีกกิจกรรม (Kaizen reg_no · QCC reg_no) — ไม่ผูก FK (เลขอาจออกทีหลัง)
   · ใต้ช่องบอกว่าเลขนี้ตรงกับใบไหน · และใบไหนอ้างถึงใบนี้ (ย้อนกลับ ด้วยเลขทะเบียนของใบนี้ `selfReg`)
   · ค้นไม่เจอ = เขียนบอก (ยังบันทึกได้) · ค้นไม่ได้ = เขียน error ห้ามเงียบ */
import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { tr } from '../utils/i18n';
import Icon from './Icon';

const SRC = [
  { tbl: 'act05_kaizen', label: 'Kaizen', cols: 'id, reg_no, title, ref_code', name: (r) => r.title || '' },
  { tbl: 'act06_qcc', label: 'QCC', cols: 'id, reg_no, group_name, topic, ref_code', name: (r) => [r.group_name, r.topic].filter(Boolean).join(' · ') },
];

const MAX_CHIPS = 5;

async function lookup(col, v, skip) {
  const res = await Promise.all(SRC.map(s => supabase.from(s.tbl).select(s.cols).eq(col, v).limit(10)));
  const bad = res.find(r => r.error);
  if (bad) throw new Error(bad.error.message);
  return res.flatMap((r, i) => (r.data || []).filter(x => !(skip && skip.tbl === SRC[i].tbl && skip.id === x.id))
    .map(x => ({ key: `${SRC[i].tbl}:${x.id}`, label: SRC[i].label, reg: x.reg_no, name: SRC[i].name(x) })));
}

/** @param {{ value: string, onChange: (v:string)=>void, ro?: boolean, selfReg?: string|null, self?: { tbl: string, id?: number }, inputStyle?: any, labelStyle?: any }} p */
export default function ActivityRefField({ value, onChange, ro = false, selfReg = null, self, inputStyle, labelStyle }) {
  const v = String(value || '').trim();
  const mine = String(selfReg || '').trim();
  const [got, setGot] = useState({ key: '', to: [], from: [], err: '' });
  const key = `${v}|${mine}`;
  const selfTable = self?.tbl || ''; const selfId = self?.id ?? null;
  useEffect(() => {
    if (!v && !mine) return undefined;
    let alive = true;
    const skip = selfTable ? { tbl: selfTable, id: selfId } : null;
    const t = setTimeout(async () => {
      try {
        const [to, from] = await Promise.all([v ? lookup('reg_no', v, skip) : [], mine ? lookup('ref_code', mine, skip) : []]);
        if (alive) setGot({ key, to, from, err: '' });
      } catch (e) { if (alive) setGot({ key, to: [], from: [], err: String(e?.message || e) }); }
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [key, v, mine, selfTable, selfId]);
  const ready = got.key === key;
  const chip = { display: 'inline-flex', gap: 6, alignItems: 'center', padding: '2px 8px', borderRadius: 999, background: 'var(--accent-dim)', color: 'var(--text)', fontSize: 12 };

  return (
    <div>
      <label style={labelStyle}>{tr('รหัสอ้างอิงกิจกรรมอื่น')} <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({tr('เลขทะเบียน Kaizen / QCC ที่เกี่ยวข้อง · ไม่บังคับ')})</span></label>
      <input style={inputStyle} value={value || ''} maxLength={60} disabled={ro} placeholder={tr('เช่น QA-26-001 หรือ QCC-TSAT-P4-005')} onChange={e => onChange(e.target.value)} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, fontSize: 12 }}>
        {(v || mine) && !ready && <span style={{ color: 'var(--muted)' }}>{tr('กำลังค้นเลขอ้างอิง…')}</span>}
        {ready && got.err && <span style={{ color: 'var(--red)' }}>{tr('ค้นเลขอ้างอิงไม่ได้')}: {got.err}</span>}
        {ready && !got.err && v && !got.to.length && <span style={{ color: 'var(--amber)' }}>{tr('ยังไม่พบเลขนี้ใน Kaizen / QCC — บันทึกได้ (อาจออกเลขทีหลัง)')}</span>}
        {ready && got.to.slice(0, MAX_CHIPS).map(r => <span key={r.key} style={chip}><Icon glyph="🔗" size="1em" /> {r.label} {r.reg || ''}{r.name ? ` · ${r.name}` : ''}</span>)}
        {ready && got.to.length > MAX_CHIPS && <span style={{ color: 'var(--muted)' }}>+{got.to.length - MAX_CHIPS} {tr('รายการ')}</span>}
        {ready && got.from.slice(0, MAX_CHIPS).map(r => <span key={`f${r.key}`} style={chip}>↩ {tr('อ้างถึงใบนี้')}: {r.label} {r.reg || tr('(ยังไม่มีเลข)')}{r.name ? ` · ${r.name}` : ''}</span>)}
        {ready && got.from.length > MAX_CHIPS && <span style={{ color: 'var(--muted)' }}>+{got.from.length - MAX_CHIPS} {tr('รายการ')}</span>}
      </div>
    </div>
  );
}
