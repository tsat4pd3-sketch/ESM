/* 🛠️ ช่อง Why-Why ของใบซ่อม MO (TPM ข้อ 5 "ปิดวงจรซ่อม" · 2026-11-27) · 📄 docs/modules/tpm.md
   ใช้ที่ฟอร์มขั้นลงผลซ่อม (ช่างกรอก) · ขั้นปิดใบ = `readOnly` ดูอย่างเดียว
   🔴 14/12 คำสั่ง user *"มันต้องถามช่างรึป่าว ไม่ใช่ถามผู้แจ้ง"* — ผู้ปิดใบ (ผจก.ฝ่ายที่แจ้ง) ไม่ได้ซ่อม ตอบสาเหตุไม่ได้
     ⇒ ห้ามวาดช่องกรอกให้ผู้ปิดใบ · ด่านเกรด A อยู่ขั้นลงผลซ่อม
   · บังคับหรือไม่ = `closeGate()` (utils/tpm.js) — เฉพาะเครื่องเกรด A · ที่นี่แค่วาดช่อง + บอกเหตุผลจากด่าน
   · ค่า: form.failure_mode · form.why_why (array) · form.prevent_action · form.prevent_note
   · 🔧 อาการเสีย = เลือกจากทะเบียน `mtn_failure_modes` (10/12) · บังคับหรือไม่ = `failureGate()` (utils/failureModes.js)
     ระบบ "เสนอ" จากข้อความสาเหตุ/วิธีแก้ได้ แต่ต้องกดเลือกเอง (ห้ามเขียนผลเดาลงใบ) · ค่าเก่าที่พิมพ์มือยังโชว์ไว้ */
import { tr } from '../utils/i18n';
import { PREVENT_ACTIONS, WHY_MIN, WHY_MAX, whyList } from '../utils/tpm';
import Icon from './Icon';
import { FM_UNKNOWN, FM_NOTE_MIN, suggestFailureModes, failureLabel } from '../utils/failureModes';
import AiDraftButton from './AiDraftButton';
import { fillEmptyWhys, asList } from '../utils/aiAssist';

const inp = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lbl = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 4 };

/** fm = { gate, modes, failed, loading, message } จาก failureGate() + useFailureModes() */
function FailureModeField({ form, set, fm }) {
  const modes = fm?.modes || [];
  const v = String(form.failure_mode || '').trim();
  const legacy = v && !modes.some(m => m.key === v);
  const sugs = !v ? suggestFailureModes(`${form.root_cause || ''} ${form.solution || ''}`, modes, 2) : [];
  const g = fm?.gate;
  const cur = modes.find(m => m.key === v);
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <label><span style={lbl}>{tr('อาการเสีย (failure mode)')}
        {g?.required && <span style={{ color: 'var(--red)' }}> *</span>}
        <span style={{ fontWeight: 600, color: g?.required ? (g.ok ? 'var(--green)' : 'var(--red)') : 'var(--muted)', marginLeft: 6 }}>{tr(g?.why || '')}</span></span>
        <select value={v} onChange={e => set('failure_mode', e.target.value)} style={inp} disabled={fm?.loading}>
          <option value="">{fm?.loading ? tr('กำลังโหลด…') : tr('— เลือกอาการ —')}</option>
          {modes.map(m => <option key={m.key} value={m.key}>{tr(m.label)}</option>)}
          {legacy && <option value={v}>{tr('(ข้อความเดิม)')} {v}</option>}
        </select></label>
      {cur?.hint && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(cur.hint)}</div>}
      {fm?.failed && !fm?.loading && (
        <div style={{ fontSize: 12, color: 'var(--amber)' }}>⚠ {tr('อ่านทะเบียนอาการเสียไม่ได้ — รอบนี้ไม่บังคับ')}{fm.message ? ` (${fm.message})` : ''}</div>
      )}
      {sugs.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {tr('ระบบเดาจากสาเหตุ/วิธีแก้ว่าอาจเป็น')}
          {sugs.map(m => (
            <button key={m.key} type="button" className="pg-btn" onClick={() => set('failure_mode', m.key)}
              style={{ padding: '3px 10px', fontSize: 12 }}>{tr(m.label)}</button>))}
          <span style={{ color: 'var(--muted)' }}>{tr('(กดเพื่อเลือก · ไม่ใช่ก็เลือกเองได้)')}</span>
        </div>
      )}
      {v === FM_UNKNOWN && (
        <label><span style={lbl}>{tr('ทำไมระบุไม่ได้')} <span style={{ color: 'var(--red)' }}>*</span>
          <span style={{ fontWeight: 600, color: 'var(--muted)', marginLeft: 6 }}>{tr('อย่างน้อย')} {FM_NOTE_MIN} {tr('ตัวอักษร')}</span></span>
          <input value={form.failure_mode_note || ''} onChange={e => set('failure_mode_note', e.target.value)} style={inp}
            placeholder={tr('เช่น เปลี่ยนทั้งชุดแล้วหาย ไม่รู้ตัวไหนเสีย / รอผู้ผลิตตรวจ')} /></label>
      )}
      {g?.required && !g.ok && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('ยังขาด')}: {g.missing.map(m => tr(m)).join(' · ')}</div>}
    </div>
  );
}

/** ขั้นปิดใบ — แสดงสิ่งที่ช่างกรอกไว้ ไม่มีช่องกรอก (ผู้ปิดใบไม่ได้ซ่อม) */
function WhyWhyReadOnly({ form, fm }) {
  const whys = whyList(form.why_why).filter(Boolean);
  const fmv = String(form.failure_mode || '').trim();
  const pa = PREVENT_ACTIONS.find(p => p.key === form.prevent_action);
  const empty = !fmv && !whys.length && !form.prevent_action;
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 10, display: 'grid', gap: 6, fontSize: 12.5, color: 'var(--text2)' }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
        <Icon glyph="🔁" size="1em" /> {tr('ป้องกันเกิดซ้ำ (Why-Why) — ช่างเป็นผู้กรอก')}
      </div>
      {empty ? <div style={{ color: 'var(--amber)' }}>{tr('ช่างยังไม่ได้กรอก')}</div> : <>
        <div><b>{tr('อาการเสีย')}:</b> {fmv ? tr(failureLabel(fmv, fm?.modes || [])) : '—'}{form.failure_mode_note ? ` · ${form.failure_mode_note}` : ''}</div>
        {whys.length > 0 && <div><b>{tr('ทำไม-ทำไม')}:</b> {whys.map((w, i) => `${i + 1}. ${w}`).join('  →  ')}</div>}
        <div><b>{tr('ป้องกันเกิดซ้ำโดย')}:</b> {pa ? tr(pa.label) : '—'}{form.prevent_note ? ` · ${form.prevent_note}` : ''}</div>
      </>}
    </div>
  );
}

export default function WhyWhyFields({ form, set, gate, grade, fm = null, readOnly = false }) {
  if (readOnly) return <WhyWhyReadOnly form={form} fm={fm} />;
  const whys = whyList(form.why_why);
  const rows = Array.from({ length: Math.min(WHY_MAX, Math.max(WHY_MIN, whys.length + (whys[whys.length - 1] ? 1 : 0))) }, (_, i) => whys[i] || '');
  const setWhy = (i, v) => { const next = [...rows]; next[i] = v; set('why_why', next); };
  const tone = gate?.required ? (gate.ok ? 'var(--green)' : 'var(--red)') : 'var(--border)';
  return (
    <div style={{ border: `1px solid ${tone}`, borderRadius: 'var(--r-md)', padding: 10, display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 800 }}>
        <Icon glyph="🔁" size="1em" /> {tr('ป้องกันเกิดซ้ำ (Why-Why)')}
        <span style={{ fontWeight: 600, fontSize: 12, color: gate?.required ? 'var(--red)' : 'var(--muted)', marginLeft: 6 }}>
          {grade.loading ? tr('กำลังอ่านเกรดเครื่อง…') : tr(gate?.why || '')}
        </span>
      </div>
      {gate?.required && !gate.ok && (
        <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('ยังขาด')}: {gate.missing.map(m => tr(m)).join(' · ')}</div>
      )}
      <FailureModeField form={form} set={set} fm={fm} />
      <div>
        <span style={{ ...lbl, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {tr('ทำไม-ทำไม (ไล่จากอาการไปถึงต้นเหตุ อย่างน้อย')} {WHY_MIN} {tr('ชั้น)')}
          {/* 🤖 AI ร่าง Why-Why จากสาเหตุ/วิธีแก้ (15/12) — เติมเฉพาะช่องว่าง ไม่ทับที่ช่างเขียน · ข้อเสนอเท่านั้น ยังไม่บันทึก */}
          <AiDraftButton task="whywhy" label="AI ช่วยร่าง (เติมช่องที่ว่าง)" sends="สาเหตุ + วิธีแก้ + อาการเสียที่เลือก"
            disabled={!String(form.root_cause || '').trim()} disabledWhy="กรอกสาเหตุก่อน"
            getInput={() => ({ root_cause: form.root_cause || '', solution: form.solution || '', symptom: failureLabel(String(form.failure_mode || ''), fm?.modes || []) || '' })}
            onResult={r => {
              set('why_why', fillEmptyWhys(rows, asList(r?.whys).filter(w => typeof w === 'string'), WHY_MAX));
              if (typeof r?.prevent === 'string' && r.prevent && !String(form.prevent_note || '').trim()) set('prevent_note', r.prevent);
            }} />
        </span>
        <div style={{ display: 'grid', gap: 6 }}>
          {rows.map((w, i) => (
            <input key={i} value={w} onChange={e => setWhy(i, e.target.value)} style={inp} placeholder={`${tr('ทำไม')} ${i + 1}`} />
          ))}
        </div>
      </div>
      <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8 }}>
        <label><span style={lbl}>{tr('ป้องกันเกิดซ้ำโดย')}</span>
          <select value={form.prevent_action || ''} onChange={e => set('prevent_action', e.target.value)} style={inp}>
            <option value="">{tr('— เลือก —')}</option>
            {PREVENT_ACTIONS.map(p => <option key={p.key} value={p.key}>{tr(p.label)}</option>)}
          </select></label>
        <label><span style={lbl}>{form.prevent_action === 'none' ? tr('เหตุผลที่ไม่ต้องทำเพิ่ม') : tr('ทำอะไร (แผน/จุดตรวจ/OPL ไหน)')}</span>
          <input value={form.prevent_note || ''} onChange={e => set('prevent_note', e.target.value)} style={inp} /></label>
      </div>
    </div>
  );
}
