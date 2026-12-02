/* ══ ♻️ 5S → Edit Data → ฟอร์มใบตรวจ (29/11 · loop smf01 · ยกจากเว็บเดิม) ══════════════════════════════════════
   ประเภท (Self / Committee) → พื้นที่ → วันที่ตรวจ → ทีม (Committee: A–I) → ผู้ตรวจ (เลือกจากทีมของปี) → ให้คะแนน 25 ข้อ แยก ส1–ส5
   · คะแนนรวม / % / ผล คิดสด (`scoreSummary` · เกณฑ์ pass_self / pass_committee ของปี) · ครบทุกข้อจึงบันทึกได้
   · ผู้รับตรวจ = เจ้าของพื้นที่ (ตั้งที่ Setting → ทีม) · Committee ผูกแผนตรวจของพื้นที่/ทีม/เดือนนั้นให้เอง
   · บันทึก: ใบใหม่ = เลขที่ต่อจากเลขสูงสุดของวันนั้น · แก้ไข = อัปเดตหัวใบ + ลบคะแนนเดิมแล้วใส่ใหม่ (ลบล้ม = หยุด)
   · ข้อที่ได้ ≤ 3 ต้องเปิด Issue (รูป + รายละเอียด) = รอบถัดไป — ตอนนี้เตือนบนฟอร์ม */
import { useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { AUDIT_TEAMS, S_GROUPS, S_GROUP_LABEL } from './labels';
import { stamp } from './sections';
import { auditPrefix, nextAuditNo, scoreSummary } from './dash.js';

const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const pad = (n) => String(n).padStart(2, '0');
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toLocal = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/**
 * @param {{ year: number, edit: any|null, ctx: { areas: any[], checklist: any[], team: any[], plans: any[], pass: any, scoresOf: (id:string)=>Record<string,number> }, onClose: ()=>void, onSaved: ()=>void }} p
 */
export function AuditForm({ year, edit, ctx, onClose, onSaved }) {
  const [type, setType] = useState(edit?.audit_type || 'SELF');
  const [area, setArea] = useState(edit?.act_area || ctx.areas[0]?.act_area || '');
  const [at, setAt] = useState(edit ? toLocal(edit.audited_at) : nowLocal());
  const [team, setTeam] = useState(edit?.team || 'A');
  const [auditors, setAuditors] = useState(() => new Set(edit?.auditors || []));
  const [scores, setScores] = useState(() => (edit ? ctx.scoresOf(edit.act_audit) : {}));
  const [busy, setBusy] = useState(false);
  const areaRow = ctx.areas.find(a => a.act_area === area);
  const owners = ctx.team.filter(m => m.role === 'owner' && m.act_area === area);
  /* ผู้ตรวจที่เลือกได้: Self = เจ้าของพื้นที่ · Committee = ผู้ตรวจของทีมนั้น (+ คนที่เลือกไว้เดิม) */
  const candidates = useMemo(() => {
    const base = type === 'COMMITTEE' ? ctx.team.filter(m => m.role === 'auditor' && m.team === team) : owners;
    const seen = new Map(base.map(m => [m.employee_code, m.employee_name || '']));
    for (const c of auditors) if (!seen.has(c)) seen.set(c, ctx.team.find(m => m.employee_code === c)?.employee_name || '');
    return [...seen.entries()].map(([code, name]) => ({ code, name }));
  }, [type, team, owners, ctx.team, auditors]);
  const passPct = type === 'COMMITTEE'
    ? (ctx.pass[areaRow?.area_type]?.committee ?? ctx.pass.committee)
    : (ctx.pass[areaRow?.area_type]?.self ?? ctx.pass.self);
  const sum = scoreSummary(ctx.checklist, scores, passPct);
  const low = ctx.checklist.filter(i => scores[i.act_checklist] != null && Number(scores[i.act_checklist]) <= 3).length;
  const toggle = (code) => setAuditors(s => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });

  const save = async () => {
    if (!area) { toast.error(tr('เลือกพื้นที่')); return; }
    if (!auditors.size) { toast.error(tr('เลือกผู้ตรวจอย่างน้อย 1 คน')); return; }
    if (sum.done < sum.count) { toast.error(`${tr('ให้คะแนนยังไม่ครบ')} ${sum.done}/${sum.count} ${tr('ข้อ')}`); return; }
    setBusy(true);
    const iso = new Date(at).toISOString();
    const month = Number(at.slice(5, 7));
    const plan = type === 'COMMITTEE' ? ctx.plans.find(p => p.act_area === area && p.team === team && p.month === month) : null;
    const head = {
      year, audit_type: type, act_area: area, act_audit_plan: plan?.act_audit_plan || null, team: type === 'COMMITTEE' ? team : null,
      auditors: [...auditors], receivers: owners.map(o => o.employee_code), audited_at: iso,
      total_score: sum.total, percent_score: sum.percent, result: sum.result, status: 'COMPLETED', ...stamp(),
    };
    let id = edit?.act_audit;
    if (edit) {
      const res = await supabase.from('act02_audit').update(head).eq('act_audit', id).select('act_audit');
      if (!checkWriteRows(res, tr('บันทึกใบตรวจ'))) { setBusy(false); return; }
      const del = await supabase.from('act02_audit_score').delete().eq('act_audit', id);
      if (!checkWrite(del, tr('ล้างคะแนนเดิม'))) { setBusy(false); return; }        // ลบล้ม = หยุด ห้ามใส่ซ้ำ
    } else {
      const prefix = auditPrefix(type, areaRow?.area_code || '', at);
      const ex = await supabase.from('act02_audit').select('audit_no').like('audit_no', `${prefix}%`);
      if (ex.error) { setBusy(false); toast.error(`${tr('อ่านเลขที่ใบตรวจไม่ได้')}: ${ex.error.message}`); return; }
      const res = await supabase.from('act02_audit').insert([{ ...head, audit_no: nextAuditNo(prefix, (ex.data || []).map(r => r.audit_no)) }]).select('act_audit, audit_no');
      if (!checkWrite(res, tr('บันทึกใบตรวจ'))) { setBusy(false); return; }
      id = res.data[0].act_audit;
    }
    const rows = ctx.checklist.map(i => ({ act_audit: id, act_checklist: i.act_checklist, score: Number(scores[i.act_checklist]) }));
    const sc = await supabase.from('act02_audit_score').insert(rows).select('act_checklist');
    setBusy(false);
    if (!checkWrite(sc, tr('บันทึกคะแนน'))) return;
    toast.success(`${tr('บันทึกใบตรวจ')} ${areaRow?.area_code || ''} · ${sum.percent.toFixed(2)}% ${tr('แล้ว')}`);
    onSaved();
  };

  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 760px)', maxWidth: 760, maxHeight: '94vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>{/* ลูกทุกตัว flexShrink 0 — กล่องหมวดห้ามถูกบีบ (ข้อซ้อนกัน) */}
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{tr(edit ? 'แก้ไขใบตรวจ' : 'บันทึกใบตรวจ 5ส')} {edit ? <span style={{ fontFamily: 'monospace', fontSize: 13, color: 'var(--muted)' }}>{edit.audit_no}</span> : null}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 10 }}>
          <label><span style={lab}>{tr('ประเภทการตรวจ')}</span>
            <select style={inp} value={type} onChange={e => { setType(e.target.value); setAuditors(new Set()); }} disabled={!!edit}>
              <option value="SELF">Self Audit</option><option value="COMMITTEE">Committee Audit</option>
            </select>
          </label>
          <label><span style={lab}>{tr('พื้นที่')}</span>
            <select style={inp} value={area} onChange={e => { setArea(e.target.value); if (type === 'SELF') setAuditors(new Set()); }} disabled={!!edit}>
              {ctx.areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
            </select>
          </label>
          <label><span style={lab}>{tr('วันที่ตรวจ')}</span>
            <input style={inp} type="datetime-local" value={at} onChange={e => setAt(e.target.value)} />
          </label>
          {type === 'COMMITTEE' && (
            <label><span style={lab}>{tr('ทีมตรวจ')}</span>
              <select style={inp} value={team} onChange={e => { setTeam(e.target.value); setAuditors(new Set()); }}>
                {AUDIT_TEAMS.map(t => <option key={t} value={t}>{tr('ทีม')} {t}</option>)}
              </select>
            </label>
          )}
        </div>
        <div>
          <span style={lab}>{tr('ผู้ตรวจ')} <span style={{ color: 'var(--muted)' }}>· {tr('ผู้รับตรวจ')}: {owners.map(o => o.employee_name || o.employee_code).join(', ') || tr('ยังไม่มีเจ้าของพื้นที่ (ตั้งที่ Setting → ทีม)')}</span></span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {candidates.length ? candidates.map(c => {
              const on = auditors.has(c.code);
              return (
                <button key={c.code} type="button" onClick={() => toggle(c.code)}
                  style={{ padding: '4px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? 'var(--green)' : 'var(--border2)'}`, background: on ? 'var(--green-dim)' : 'var(--card)', color: on ? 'var(--green)' : 'var(--text2)', fontWeight: on ? 700 : 400 }}>
                  {on ? '✓ ' : ''}{c.name || c.code} <span style={{ fontFamily: 'monospace', opacity: 0.7 }}>{c.code}</span>
                </button>
              );
            }) : <span style={{ fontSize: 12, color: 'var(--amber)' }}>{tr(type === 'COMMITTEE' ? 'ทีมนี้ยังไม่มีผู้ตรวจ (ตั้งที่ Setting → ทีม)' : 'พื้นที่นี้ยังไม่มีเจ้าของพื้นที่ (ตั้งที่ Setting → ทีม)')}</span>}
          </div>
        </div>

        {S_GROUPS.map((g, gi) => {
          const items = ctx.checklist.filter(i => i.s_group === g);
          if (!items.length) return null;
          const got = items.reduce((s, i) => s + (Number(scores[i.act_checklist]) || 0), 0);
          const max = items.reduce((s, i) => s + Number(i.score_max || 5), 0);
          return (
            <div key={g} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg3)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                <span>{tr("ส")}{gi + 1} {tr(S_GROUP_LABEL[g])}</span><span style={{ color: 'var(--text2)' }}>{got}/{max}</span>
              </div>
              {items.map(i => (
                <div key={i.act_checklist} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderTop: '1px solid var(--border)' }}>
                  <span style={{ width: 26, fontSize: 12, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>{i.item_no}</span>
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--text)' }}>{i.act_checklist_name}</span>
                  <span style={{ display: 'flex', gap: 4 }}>
                    {Array.from({ length: Number(i.score_max || 5) }, (_, k) => k + 1).map(v => {
                      const on = Number(scores[i.act_checklist]) === v;
                      const tone = v <= 3 ? 'red' : 'green';
                      return (
                        <button key={v} type="button" onClick={() => setScores(s => ({ ...s, [i.act_checklist]: v }))}
                          style={{ width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', fontSize: 13, fontWeight: 700, border: `1px solid ${on ? `var(--${tone})` : 'var(--border2)'}`, background: on ? `var(--${tone}-dim)` : 'var(--card)', color: on ? `var(--${tone})` : 'var(--text2)' }}>{v}</button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
        {!ctx.checklist.length && <div style={{ fontSize: 13, color: 'var(--amber)' }}>{tr('ยังไม่มีหัวข้อตรวจของปีนี้ — เพิ่มที่ Setting → หัวข้อตรวจ')}</div>}

        <div style={{ position: 'sticky', bottom: -1, background: 'var(--card)', borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text2)' }}>
            {tr('ให้คะแนนแล้ว')} {sum.done}/{sum.count} · {tr('รวม')} <b style={{ color: 'var(--text)' }}>{sum.total}/{sum.max}</b> · <b style={{ color: 'var(--text)' }}>{sum.percent.toFixed(2)}%</b>
            {sum.result && <> · <b style={{ color: sum.result === 'PASS' ? 'var(--green)' : 'var(--red)' }}>{tr(sum.result === 'PASS' ? 'ผ่าน' : 'ต้องปรับปรุง')}</b></>}
            <span style={{ color: 'var(--muted)' }}> ({tr('เกณฑ์')} {Number(passPct).toFixed(2)}%)</span>
            {low > 0 && <span style={{ color: 'var(--amber)' }}> · {low} {tr('ข้อได้ ≤ 3 — เปิด Issue (รอบถัดไป)')}</span>}
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
            <button className="pg-btn primary" onClick={save} disabled={busy}>{busy ? tr('กำลังบันทึก…') : tr('บันทึกผลตรวจ')}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
