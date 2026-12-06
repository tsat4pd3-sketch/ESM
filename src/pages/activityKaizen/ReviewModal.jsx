/* ══ 💡 Kaizen → ประเมินโดย ผจก.ต้นสังกัด (ด้านหลัง FM-QSM-039) · 06/12 · loop smf01 ══
   user 06/12: "ผ่านการตรวจประเมินจาก ผจก ต้นสังกัด" ⇒ ผลพิจารณา 3 ทาง:
     ✅ เข้าหลักเกณฑ์ → เลือกวิธีคิดเกรด (ก1 ชม. · ก2 บาท · ข คะแนน 6 หัวข้อ) → เกรด + รางวัล (`gradeOf` ที่เดียว) → อนุมัติ = ออกเลขทะเบียน (trigger)
     ❌ ไม่เข้าหลักเกณฑ์ → เหตุ 5 ข้อ "Kaizen ที่ไม่เข้าข่าย" และ/หรือเหตุผล
     ↩️ ส่งกลับแก้ไข → ต้องเขียนว่าให้แก้อะไร (ผู้เสนอแก้แล้วส่งใหม่)
   · modal นี้ = ด่านยืนยันอยู่แล้ว (เห็นใบเต็ม + กดบันทึก) ⇒ ไม่ถามซ้ำ (CLAUDE.md §ปุ่มอนุมัติ "ห้ามถามพร่ำเพรื่อ")
   · DB ตัดสินซ้ำ: act05_can_eval(section) + trigger act05_guard (ผู้ส่งเขียนช่องผลประเมินไม่ได้) */
import { useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { checkWriteRows } from '../../utils/dbWrite';
import { stamp } from '../activity5s/sections';
import { useSignedUrls } from '../activityKyt/useKyt.js';
import { BUCKET } from './labels.js';
import KaizenSheet from './KaizenSheet';
import { EVAL_METHODS, INELIGIBLE, MAN_HOUR_RATE, SCORE_CRITERIA, checkCheck, checkReview, gradeOf, scoreTotal } from './kaizen.js';
import { notifyKaizenChecked, notifyKaizenResult } from './kaizenNotify.js';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const numOrNull = (v) => (v === '' || v == null ? null : Number(v));
const CHECK_DECISIONS = [
  { value: 'checked', label: '✅ เข้าหลักเกณฑ์ — ส่ง ผจก.ประเมิน', color: 'var(--green)' },
  { value: 'rejected', label: '❌ ไม่เข้าหลักเกณฑ์', color: 'var(--red)' },
  { value: 'returned', label: '↩️ ส่งกลับให้แก้ไข', color: 'var(--blue)' },
];
const DECISIONS = [
  { value: 'approved', label: '✅ เข้าหลักเกณฑ์ — อนุมัติ', color: 'var(--green)' },
  { value: 'rejected', label: '❌ ไม่เข้าหลักเกณฑ์', color: 'var(--red)' },
  { value: 'returned', label: '↩️ ส่งกลับให้แก้ไข', color: 'var(--blue)' },
];

/** stage 'check' = หัวหน้างานตรวจ (ด้านหลัง ส่วนบน) · 'eval' = ผจก.ต้นสังกัดประเมิน
 * @param {{ k: any, stage?: 'check'|'eval', onClose: ()=>void, onSaved: (id:number)=>void }} p */
export default function ReviewModal({ k, stage = 'eval', onClose, onSaved }) {
  const isCheck = stage === 'check';
  const urls = useSignedUrls(BUCKET, [k.before_path, k.after_path]);
  const [rv, setRv] = useState(() => ({
    decision: isCheck || k.status === 'submitted' || k.status === 'checked' ? '' : k.status,
    eval_method: k.eval_method || '', hours_saved: k.hours_saved ?? '', baht_saved: k.baht_saved ?? '',
    scores: k.scores || {}, ineligible_reasons: k.ineligible_reasons || [], review_note: k.review_note || '',
    implemented: !!k.implemented_on, implemented_on: k.implemented_on || '',
  }));
  const [busy, setBusy] = useState(false);
  const set = (key, v) => setRv(x => ({ ...x, [key]: v }));
  const g = useMemo(() => (rv.eval_method ? gradeOf(rv.eval_method, rv) : null), [rv]);
  const total = scoreTotal(rv.scores);

  const save = async () => {
    const miss = isCheck ? checkCheck(rv) : checkReview(rv);
    if (miss) { toast.error(tr(miss)); return; }
    if (rv.implemented && !rv.implemented_on) { toast.error(tr('ใส่วันที่ปฏิบัติแล้ว')); return; }
    if (isCheck) {
      const note = rv.review_note.trim() || null;
      const st = stamp();
      const row = rv.decision === 'checked'
        ? { status: 'checked', check_ok: true, check_note: note, implemented_on: rv.implemented ? rv.implemented_on : null }
        : rv.decision === 'rejected'
          ? { status: 'rejected', check_ok: false, eligible: false, ineligible_reasons: rv.ineligible_reasons.length ? rv.ineligible_reasons : null, review_note: note, check_note: note }
          : { status: 'returned', review_note: note, check_note: note };
      Object.assign(row, st, st.updated_by_name ? { checked_by_name: st.updated_by_name, ...(rv.decision !== 'checked' ? { reviewed_by_name: st.updated_by_name } : {}) } : {});
      setBusy(true);
      const res = await supabase.from('act05_kaizen').update(row).eq('id', k.id).select('id');
      setBusy(false);
      if (!checkWriteRows(res, tr('บันทึกผลตรวจ Kaizen'))) return;
      if (rv.decision === 'checked') notifyKaizenChecked(k, st.updated_by_name);
      else notifyKaizenResult(k, rv.decision, { note }, st.updated_by_name);
      toast.success(rv.decision === 'checked' ? `${tr('ตรวจผ่าน — ส่ง ผจก.ประเมิน')} · ${k.title}`
        : rv.decision === 'rejected' ? `${tr('บันทึก "ไม่เข้าหลักเกณฑ์"')} · ${k.title}` : `${tr('ส่งกลับให้แก้ไข')} · ${k.title}`);
      onSaved(k.id);
      return;
    }
    const ok = rv.decision === 'approved';
    const row = {
      status: rv.decision,
      eligible: rv.decision === 'returned' ? null : ok,
      ineligible_reasons: rv.decision === 'rejected' && rv.ineligible_reasons.length ? rv.ineligible_reasons : null,
      implemented_on: ok && rv.implemented ? rv.implemented_on : null,
      eval_method: ok ? rv.eval_method : null,
      hours_saved: ok && rv.eval_method === 'hours' ? numOrNull(rv.hours_saved) : null,
      baht_saved: ok && rv.eval_method === 'baht' ? numOrNull(rv.baht_saved) : null,
      scores: ok && rv.eval_method === 'score' ? rv.scores : null,
      score_total: ok && rv.eval_method === 'score' ? total : null,
      grade: ok ? g.grade : null, reward_baht: ok ? g.reward : null,
      review_note: rv.review_note.trim() || null,
      ...stamp(),
    };
    if (row.updated_by_name) row.reviewed_by_name = row.updated_by_name;
    setBusy(true);
    const res = await supabase.from('act05_kaizen').update(row).eq('id', k.id).select('id, reg_no');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกผลประเมิน Kaizen'))) return;
    const reg = res.data[0]?.reg_no;
    notifyKaizenResult(k, rv.decision, { grade: g?.grade, reward: g?.reward, reg, note: row.review_note }, row.updated_by_name);
    toast.success(ok ? `${tr('อนุมัติ')} "${k.title}" · ${tr('เกรด')} ${g.grade} · ${tr('รางวัล')} ${g.reward} ${tr('บาท')}${reg ? ` · ${tr('เลขทะเบียน')} ${reg}` : ''}`
      : rv.decision === 'rejected' ? `${tr('บันทึก "ไม่เข้าหลักเกณฑ์"')} · ${k.title}` : `${tr('ส่งกลับให้แก้ไข')} · ${k.title}`);
    onSaved(k.id);
  };

  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 900px)', maxWidth: 900, maxHeight: '94vh', overflowY: 'auto' }}>
        <h3 style={{ marginTop: 0, marginBottom: 10, fontSize: 17, color: 'var(--text)' }}>{isCheck ? `🔎 ${tr('ตรวจ Kaizen (หัวหน้างาน)')}` : `✅ ${tr('ประเมิน Kaizen (ผจก.ต้นสังกัด)')}`}</h3>
        <KaizenSheet k={k} urls={urls} />
        <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={lab}>{tr('ผลการพิจารณา')} *</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(isCheck ? CHECK_DECISIONS : DECISIONS).map(d => (
                <button key={d.value} type="button" className="pg-btn" onClick={() => set('decision', d.value)} aria-pressed={rv.decision === d.value}
                  style={rv.decision === d.value ? { borderColor: d.color, color: d.color, fontWeight: 700, boxShadow: `inset 0 0 0 1px ${d.color}` } : undefined}>{tr(d.label)}</button>
              ))}
            </div>
          </div>

          {rv.decision === 'approved' && (
            <>
              <div>
                <label style={lab}>{tr('วิธีคิดเกรด')} *</label>
                <select style={inp} value={rv.eval_method} onChange={e => set('eval_method', e.target.value)}>
                  <option value="">{tr('— เลือก —')}</option>
                  {EVAL_METHODS.map(m => <option key={m.value} value={m.value}>{tr(m.label)}</option>)}
                </select>
              </div>
              {rv.eval_method === 'hours' && (
                <div>
                  <label style={lab}>{tr('จำนวนชั่วโมงทำงานที่ลดลง (คิดต่อปีปฏิทิน)')} *</label>
                  <input style={inp} type="number" min="0" step="any" value={rv.hours_saved} onChange={e => set('hours_saved', e.target.value)} />
                  {numOrNull(rv.hours_saved) != null && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>
                    ≈ {(numOrNull(rv.hours_saved) * MAN_HOUR_RATE).toLocaleString(undefined, { maximumFractionDigits: 0 })} {tr('บาท/ปี')} ({tr('Man-Hour TSAT P.4')} {MAN_HOUR_RATE} {tr('บาท/คน/ชม.')} · {tr('ข้อมูลประกอบ ไม่ใช้ตัดเกรด')})
                  </div>}
                </div>
              )}
              {rv.eval_method === 'baht' && (
                <div>
                  <label style={lab}>{tr('จำนวนเงินที่ลดได้ (บาท · ผู้ส่งต้องแนบหลักฐานการคำนวณ)')} *</label>
                  <input style={inp} type="number" min="0" step="any" value={rv.baht_saved} onChange={e => set('baht_saved', e.target.value)} />
                </div>
              )}
              {rv.eval_method === 'score' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 10 }}>
                  {SCORE_CRITERIA.map(c => (
                    <div key={c.key}>
                      <label style={lab}>{tr(c.label)} *</label>
                      <select style={inp} value={rv.scores[c.key] ?? ''} onChange={e => set('scores', { ...rv.scores, [c.key]: e.target.value === '' ? '' : Number(e.target.value) })}>
                        <option value="">{tr('— ให้คะแนน —')}</option>
                        {[5, 4, 3, 2, 1, 0].map(n => <option key={n} value={n}>{n} · {tr(c.levels[n])}</option>)}
                      </select>
                    </div>
                  ))}
                  <div style={{ fontSize: 13, alignSelf: 'end' }}>{tr('คะแนนรวม')}: <b>{total ?? '-'}</b> / 30</div>
                </div>
              )}
              <div style={{ fontSize: 14, padding: '8px 10px', borderRadius: 'var(--r-md)', border: `1px solid ${g ? 'var(--green)' : 'var(--border2)'}` }}>
                {g ? <>{tr('เกรด')} <b>{g.grade}</b> · {tr('รางวัล')} <b>{g.reward}</b> {tr('บาท')}</> : <span style={{ color: 'var(--muted)' }}>{rv.eval_method ? tr(checkReview(rv) || '') : tr('เลือกวิธีคิดเกรดก่อน')}</span>}
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
                <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={rv.implemented} onChange={e => set('implemented', e.target.checked)} />{tr('ปฏิบัติแล้วเมื่อวันที่')}
                </label>
                {rv.implemented && <input style={{ ...inp, width: 'auto' }} type="date" value={rv.implemented_on} onChange={e => set('implemented_on', e.target.value)} />}
                {!rv.implemented && <span style={{ color: 'var(--muted)' }}>{tr('(ไม่ติ๊ก = ยังไม่ปฏิบัติ)')}</span>}
              </div>
            </>
          )}

          {isCheck && rv.decision === 'checked' && (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input type="checkbox" checked={rv.implemented} onChange={e => set('implemented', e.target.checked)} />{tr('ปฏิบัติแล้วเมื่อวันที่')}
              </label>
              {rv.implemented && <input style={{ ...inp, width: 'auto' }} type="date" value={rv.implemented_on} onChange={e => set('implemented_on', e.target.value)} />}
              {!rv.implemented && <span style={{ color: 'var(--muted)' }}>{tr('(ไม่ติ๊ก = ยังไม่ปฏิบัติ)')}</span>}
            </div>
          )}

          {rv.decision === 'rejected' && (
            <div>
              <label style={lab}>{tr('Kaizen ที่ไม่เข้าข่าย')}</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                {INELIGIBLE.map(r => (
                  <label key={r.value} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={rv.ineligible_reasons.includes(r.value)}
                      onChange={() => set('ineligible_reasons', rv.ineligible_reasons.includes(r.value) ? rv.ineligible_reasons.filter(x => x !== r.value) : [...rv.ineligible_reasons, r.value].sort())} />
                    {r.value}. {tr(r.label)}
                  </label>
                ))}
              </div>
            </div>
          )}

          {rv.decision && (
            <div>
              <label style={lab}>{rv.decision === 'returned' ? `${tr('ให้แก้อะไร')} *` : isCheck && rv.decision === 'checked' ? tr('ความเห็นหัวหน้างาน (ส่งต่อให้ ผจก.)') : tr('ความเห็น / เหตุผล')}</label>
              <textarea style={{ ...inp, minHeight: 60, resize: 'vertical' }} value={rv.review_note} onChange={e => set('review_note', e.target.value)} />
            </div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <button className="pg-btn" onClick={save} disabled={busy || !rv.decision} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{busy ? tr('กำลังบันทึก…') : tr(isCheck ? 'บันทึกผลตรวจ' : 'บันทึกผลประเมิน')}</button>
        </div>
      </div>
    </div>
  );
}
