/* ══ ✅ บันทึก/แก้ไขผลตรวจ — เลือกหัวข้อย่อยได้มากกว่า 1 · ให้คะแนนครบทุกข้อจึงบันทึกได้ ·
   ข้อที่คะแนนไม่เกินเกณฑ์ = ต้องมีรูปปัญหา 16:9 + คำอธิบาย แล้วเปิด Issue ให้ผู้รับผิดชอบพื้นที่
   · รูปอัปก่อนทั้งหมด (ล้ม = ยังไม่มีอะไรถูกบันทึก) → `chk_save_audit` เขียนใบ + คะแนน + Issue ครั้งเดียว */
import { useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import { checkWrite } from '../../utils/dbWrite';
import { actorFields } from '../../utils/actorStamp';
import { localDateStr } from '../../utils/workDate';
import { yearDisplay } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { auditSummary, itemsToCheck } from './chk.js';
import { PhotoBox, areaLabel, inp, uploadPhoto } from './parts';

const chip = (on) => ({ padding: '5px 12px', borderRadius: 'var(--r-pill)', fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? 'var(--green)' : 'var(--border2)'}`, background: on ? 'var(--green-dim)' : 'var(--card)', color: on ? 'var(--green)' : 'var(--text2)', fontWeight: on ? 700 : 400 });

/** @param {{ activity: any, year: number, base: any, edit?: any, detail?: any, area?: string, topic?: string, onClose: () => void, onSaved: () => void }} p */
export default function AuditModal({ activity, year, base, edit = null, detail = null, area: area0 = '', topic = '', onClose, onSaved }) {
  const { cfg, topics, items, areas, team, rights } = base;
  const today = localDateStr();
  const [area, setArea] = useState(edit?.act_area || area0);
  const [day, setDay] = useState(edit?.audited_on || (today.startsWith(String(year)) ? today : `${year}-12-31`));
  const [picked, setPicked] = useState(() => edit?.topics || (topic ? [topic] : []));
  const people = useMemo(() => {
    const m = new Map(team.filter(t => t.role === 'auditor' || (!t.unit && ['chairman', 'vice', 'admin'].includes(t.role))).map(t => [t.employee_code, t.employee_name || '']));
    (edit?.auditors || []).forEach(a => { if (!m.has(a.code)) m.set(a.code, a.name || ''); });
    return [...m].map(([code, name]) => ({ code, name }));
  }, [team, edit]);
  const [auditors, setAuditors] = useState(() => (edit ? edit.auditors.map(a => a.code) : people.filter(p => p.code === rights.code).map(p => p.code)));
  const [scores, setScores] = useState(() => Object.fromEntries((detail?.scores || []).map(s => [s.chk_item, s.score])));
  const [notes, setNotes] = useState(() => Object.fromEntries((detail?.issues || []).map(i => [i.chk_item, { description: i.description, url: i.photo_before }])));
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState(false);
  const bodyRef = useRef(null);

  const old = edit ? { topics: edit.topics, scores: detail.scores } : null;
  const groups = itemsToCheck({ topics, items, picked, old });
  const sum = auditSummary(groups, scores, cfg);
  const missing = sum.low.filter(i => { const n = notes[i.chk_item]; return !(n?.file || n?.url) || !String(n?.description || '').trim(); });
  const choices = topics.filter(t => t.is_open || picked.includes(t.chk_topic));
  const owners = team.filter(t => t.role === 'owner' && t.act_area === area);
  const badDay = !day || day > today ? tr('วันที่ตรวจต้องไม่เกินวันนี้') : !day.startsWith(String(year)) ? `${tr('วันที่ตรวจต้องอยู่ในปี')} ${yearDisplay(year)}` : '';
  const block = [
    !area && tr('เลือกพื้นที่'), badDay, !auditors.length && tr('เลือกผู้ตรวจ'), !sum.count && tr('เลือกหัวข้อย่อย'),
    sum.todo.length > 0 && `${tr('ยังไม่ได้ประเมิน')} ${sum.todo.length} ${tr('ข้อ')}`,
    missing.length > 0 && `${tr('ขาดรูปหรือคำอธิบาย')} ${missing.length} ${tr('ข้อ')}`,
  ].filter(Boolean);
  const next = sum.todo[0] || missing[0];
  const flip = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const note = (id, patch) => setNotes(n => ({ ...n, [id]: { ...n[id], ...patch } }));

  const save = async () => {
    setBusy(true);
    try {
      const photos = {};
      for (const i of sum.low) photos[i.chk_item] = notes[i.chk_item].file ? await uploadPhoto('issue', year, notes[i.chk_item].file) : notes[i.chk_item].url;
      const low = new Set(sum.low.map(i => i.chk_item));
      const res = await supabase.rpc('chk_save_audit', { p: {
        chk_audit: edit?.chk_audit || null, activity: activity.code, act_area: area, audited_on: day, topics: picked,
        auditors: people.filter(p => auditors.includes(p.code)), by_name: actorFields().updated_by_name || null,
        scores: groups.flatMap(g => g.items).map(i => ({ item: i.chk_item, score: scores[i.chk_item], ...(low.has(i.chk_item) ? { description: notes[i.chk_item].description.trim(), photo: photos[i.chk_item] } : {}) })),
      } });
      if (!checkWrite(res, tr('บันทึกผลตรวจ'))) return;
      toast.success(`${tr('บันทึกผลตรวจแล้ว')} ${res.data?.audit_no || ''} · ${sum.percent.toFixed(2)}%${sum.low.length ? ` · Issue ${sum.low.length} ${tr('ข้อ')}` : ''}`);
      onSaved();
    } catch (e) {
      toast.error(`${tr('อัปโหลดรูปไม่สำเร็จ ยังไม่ได้บันทึก')}: ${e?.message || e}`);
    } finally { setBusy(false); }
  };

  return (
    <Modal width={560} busy={busy || cropping} onClose={onClose} title={`${tr(edit ? 'แก้ไขผลตรวจ' : 'บันทึกผลตรวจ')} ${activity.name}`} sub={edit?.audit_no}
      footer={
        <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'grid', gap: 3, minWidth: 0, fontSize: 13, color: 'var(--text2)' }}>
            <span>{tr('ตรวจแล้ว')} <b>{sum.done}/{sum.count}</b> {tr('ข้อ')} · {tr('รวม')} <b>{sum.got}/{sum.max}</b>
              {sum.pass != null && <> · <b style={{ color: sum.pass ? 'var(--green)' : 'var(--red)' }}>{sum.percent.toFixed(2)}% {tr(sum.pass ? 'ผ่าน' : 'ต้องปรับปรุง')}</b></>}
              {sum.low.length > 0 && <> · Issue <b style={{ color: 'var(--red)' }}>{sum.low.length}</b> {tr('ข้อ')}</>}</span>
            {block.length > 0 && <span style={{ fontSize: 12, color: 'var(--red)' }}>{block.join(' · ')}{' '}
              {next && <button type="button" className="pg-btn sm" onClick={() => bodyRef.current?.querySelector(`[data-item="${next.chk_item}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{tr('ไปข้อที่เหลือ')}</button>}</span>}
          </div>
          <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button>
            <BusyButton variant="primary" busy={busy} busyLabel={tr('กำลังบันทึก…')} disabled={block.length > 0} title={block.join(' · ') || undefined} onClick={save}>{tr('บันทึกผลตรวจ')}</BusyButton>
          </span>
        </div>}>
      <div ref={bodyRef} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
          <Field label={tr('พื้นที่')}>
            <select style={inp} value={area} disabled={!!edit} onChange={e => setArea(e.target.value)}>
              <option value="">{tr('เลือกพื้นที่')}</option>
              {areas.filter(a => a.status !== 'Inactive' || a.act_area === area).map(a => <option key={a.act_area} value={a.act_area}>{areaLabel(a)}</option>)}
            </select>
          </Field>
          <Field label={tr('วันที่ตรวจ')}><input type="date" style={inp} value={day} max={today} onChange={e => setDay(e.target.value)} /></Field>
        </div>
        {area && <div style={{ fontSize: 12, color: owners.length ? 'var(--text2)' : 'var(--amber)' }}>{owners.length ? `${tr('ผู้รับผิดชอบพื้นที่')}: ${owners.map(o => o.employee_name || o.employee_code).join(', ')}` : tr('พื้นที่นี้ยังไม่มีผู้รับผิดชอบในทีมปีนี้ คณะกรรมการต้องส่งผลแก้ Issue แทน')}</div>}
        <Field label={tr('ผู้ตรวจ')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {people.map(p => <button key={p.code} type="button" aria-pressed={auditors.includes(p.code)} style={chip(auditors.includes(p.code))} onClick={() => setAuditors(a => flip(a, p.code))}>{auditors.includes(p.code) ? '✓ ' : ''}{p.name || p.code}</button>)}
            {!people.length && <span style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ทีมปีนี้ยังไม่มีผู้ตรวจ ตั้งที่หน้ากิจกรรม แท็บ Setting หัวข้อ ทีม')}</span>}
          </div>
        </Field>
        <Field label={tr('หัวข้อย่อยที่จะตรวจ (เลือกได้มากกว่า 1)')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {choices.map(t => {
              const on = picked.includes(t.chk_topic);
              const n = itemsToCheck({ topics: [t], items, picked: [t.chk_topic], old })[0].items.length;
              return <button key={t.chk_topic} type="button" aria-pressed={on} disabled={!n} style={{ ...chip(on), opacity: n ? 1 : 0.55 }} onClick={() => setPicked(l => flip(l, t.chk_topic))}>{on ? '✓ ' : ''}{t.topic_name} · {n} {tr('ข้อ')}</button>;
            })}
          </div>
        </Field>
        {groups.map(g => (
          <div key={g.topic.chk_topic} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 10px', background: 'var(--bg3)', fontSize: 13, fontWeight: 700 }}>
              <span>{g.topic.topic_name}</span><span>{g.items.reduce((s, i) => s + (scores[i.chk_item] || 0), 0)}/{g.items.reduce((s, i) => s + i.score_max, 0)}</span>
            </div>
            {g.items.map(i => {
              const v = scores[i.chk_item]; const low = v && v <= cfg.issue_score; const n = notes[i.chk_item] || {};
              return (
                <div key={i.chk_item} data-item={i.chk_item} style={{ borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', flexWrap: 'wrap' }}>
                    <span style={{ width: 20, fontSize: 12, color: v ? 'var(--muted)' : 'var(--amber)', fontWeight: v ? 400 : 700 }}>{i.item_no}</span>
                    <span style={{ flex: '1 1 200px', minWidth: 0, fontSize: 13 }}>{i.item_name}</span>
                    <span role="group" aria-label={i.item_name} style={{ display: 'flex', gap: 5, marginLeft: 'auto' }}>
                      {Array.from({ length: i.score_max }, (_, k) => k + 1).map(s => {
                        const on = v === s; const tone = s <= cfg.issue_score ? 'red' : 'green';
                        return <button key={s} type="button" aria-pressed={on} onClick={() => setScores(m => ({ ...m, [i.chk_item]: s }))}
                          style={{ width: 34, height: 34, padding: 0, borderRadius: '50%', cursor: 'pointer', fontSize: 13, fontWeight: 700, border: `1px solid var(--${on ? tone : 'border2'})`, background: on ? `var(--${tone}-dim)` : 'var(--card)', color: on ? `var(--${tone})` : 'var(--text2)' }}>{s}</button>;
                      })}
                    </span>
                  </div>
                  {low && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '6px 10px 10px', background: 'var(--red-dim)' }}>
                      <PhotoBox url={n.url} file={n.file} label={tr('รูปปัญหา')} disabled={busy} onCropping={setCropping} onFile={(file) => note(i.chk_item, { file })} />
                      <label style={{ flex: '1 1 200px', minWidth: 0, fontSize: 12, color: String(n.description || '').trim() ? 'var(--muted)' : 'var(--red)' }}>{tr('อธิบายปัญหา')} *
                        <textarea rows={4} style={{ ...inp, marginTop: 4, resize: 'vertical' }} value={n.description || ''} placeholder={tr('พบอะไร ตรงไหน')} onChange={e => note(i.chk_item, { description: e.target.value })} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </Modal>
  );
}
