import { useRef, useState } from 'react';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import ImageCropModal from '../components/ImageCropModal';
import SectionScopeSelect from '../components/SectionScopeSelect';
import useTabParam from '../utils/useTabParam';
import useProductionLines from '../utils/useProductionLines';
import { acceptImageFile } from '../utils/acceptImageFile';
import { toast } from '../components/Toast';
import tsLogo from '../assets/TS logo.png';

/* ══ 📘 สร้าง WI การใช้โปรแกรม — MOCKUP (2026-12-01 · คำสั่ง user "ทำเป็นฟังก์ชันในโปรแกรมมาดูก่อน") ══════
   ต้นแบบ = ใบ WORK INSTRUCTION "ขั้นตอนการบันทึก Check PM เครื่องจักรผ่าน Application ESM" (หน่วยงาน Hydroform)
   โครงใบ 3 ส่วน: หัวกระดาษ (เรื่อง/หน่วยงาน/ช่องเซ็น/S-Q) · กล่องขั้นตอน ①..⑧ (รูปหน้าจอ + กรอบแดง n.k) ·
   ตารางล่าง (ลำดับ | ขั้นตอน | เวลา | จุดสำคัญ | S/Q) + รวม Actual time

   ⚠️ เป็นตัวอย่างหน้าจอให้ user เคาะ ไม่ใช่ระบบจริง — **ไม่เขียน DB · ไม่อัปโหลด storage** (รูปอยู่ใน state · รีเฟรช = หาย)
      ยังไม่มี route/เมนู · ยังไม่ขึ้นทะเบียน /doc-forms (เลขฟอร์ม/Rev ของจริงต้องอ่านจาก `doc_forms` ห้าม hardcode)
   · 1 ขั้นตอน = แหล่งข้อมูลเดียวของทั้ง "กล่องภาพ" และ "แถวตาราง" ⇒ ลำดับ/เลขกรอบไม่มีวันไม่ตรงกัน
   · กรอบแดงเก็บเป็น % ของรูป ⇒ ย่อ/ขยายรูปบนใบพิมพ์แล้วกรอบยังอยู่จุดเดิม
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */

const TABS = [
  { key: 'edit', label: '✏️ แก้ไขขั้นตอน' },
  { key: 'preview', label: '🖨️ ตัวอย่างใบ WI' },
];

let uid = 100;
const mk = (text) => ({ id: ++uid, text, box: null });
const step = (head, marks, detail, minutes, keyPoint, S, Q) => ({
  id: ++uid, head, image: null, marks: marks.map(mk), detail, minutes, keyPoint, S, Q,
});

/* ตัวอย่างตั้งต้น = ถอดจากใบจริงที่ user ส่งมา (ข้อความโดยประมาณ — ไม่ใช่เอกสารทางการ) */
const SAMPLE = () => ({
  title: 'ขั้นตอนการบันทึก Check PM เครื่องจักรผ่าน Application ESM',
  section: '', unit: '',
  steps: [
    step('กดเข้า Application ESM ที่อุปกรณ์ เพื่อเข้าสู่ระบบ', [],
      'กดเปิด Application ESM ที่อุปกรณ์ เพื่อเข้าสู่ระบบ', 0.10, '', false, false),
    step('ทำการเข้าสู่ระบบโดยการกรอกข้อมูล', ['Email และ Password', 'กดปุ่ม SIGN IN'],
      'ทำการเข้าสู่ระบบ โดยกรอกข้อมูล Email และ Password (ภาพที่ 2.1) แล้วกดปุ่ม SIGN IN (ภาพที่ 2.2)', 0.40, 'ตรวจสอบข้อมูลก่อนกดปุ่ม SIGN IN', false, true),
    step('เลือกหน้าต่างไปยังหัวข้อ', ['"Production" (ฝั่งผลิต)', 'เลือกหัวข้อ "Daily Checker"', 'เลือก "บันทึกผลตรวจ AM"'],
      'เลือกหน้าต่างไปยังหัวข้อ "Production" (ภาพที่ 3.1) เลือก "Daily Checker" (ภาพที่ 3.2) แล้วเลือก "บันทึกผลตรวจ AM" (ภาพที่ 3.3)', 0.20, 'เลือกหัวข้อให้ถูกต้องตามที่กำหนด', true, true),
    step('ช่อง "ค้นหา" สามารถเลือกเครื่องจักร/ชื่อไลน์ที่ต้องการตรวจสอบ', ['ช่องค้นหา', 'หรือเลื่อนหา "เครื่องจักร" จากไลน์ที่ต้องการ'],
      'ช่อง "ค้นหา" พิมพ์ชื่อเครื่องจักร/ชื่อไลน์ (ภาพที่ 4.1) หรือเลื่อนหาเครื่องจักรจากไลน์ที่ต้องการตรวจสอบ (ภาพที่ 4.2)', 0.10, 'เลือกเครื่องจักรให้ตรงกับที่จะตรวจ', false, true),
    step('เลือกเครื่องจักรที่ต้องการตรวจเช็ค', ['เริ่มตรวจเช็คข้อแรก'],
      'เลือกเครื่องจักรที่ต้องการตรวจเช็ค แล้วเริ่มตรวจข้อที่ 1 (ภาพที่ 5.1)', 0.10, '', false, true),
    step('ตรวจเช็คเครื่องจักรตามหัวข้อที่กำหนด', ['สมบูรณ์ ให้กด "OK" แล้วกด "ข้อถัดไป"', 'ไม่สมบูรณ์ ให้กด "NG" กรอกรายละเอียด แล้วกด "ข้อถัดไป"'],
      'ตรวจเช็คตามหัวข้อ · สมบูรณ์กด "OK" (ภาพที่ 6.1) · ไม่สมบูรณ์กด "NG" และกรอกรายละเอียด (ภาพที่ 6.2) แล้วกด "ข้อถัดไป"', 0.40, 'NG ต้องกรอกรายละเอียดทุกครั้ง', true, true),
    step('เมื่อตรวจเช็คครบให้ลงข้อมูลผู้ตรวจ', ['ลงข้อมูล "รหัสพนักงานของผู้ตรวจ"', 'กด "บันทึกผลการตรวจ"'],
      'ลงรหัสพนักงานของผู้ตรวจ (ภาพที่ 7.1) แล้วกด "บันทึกผลการตรวจ" (ภาพที่ 7.2)', 0.30, 'ตรวจว่าบันทึกสำเร็จก่อนออกจากหน้า', true, true),
    step('กด "อุปกรณ์" เพื่อกลับไปยังหน้าเลือกเครื่องจักร', ['อุปกรณ์'],
      'กด "อุปกรณ์" (ภาพที่ 8.1) เพื่อกลับไปหน้าเลือกเครื่องจักรเครื่องถัดไป', 0.20, '', false, true),
  ],
});

const fmtMin = (n) => (Number(n) || 0).toFixed(2);

/* ── วงกลมเลขขั้น (เหลือง/ขอบเข้ม ตามใบจริง) ── */
const StepNo = ({ n, size = 30 }) => (
  <span style={{ width: size, height: size, borderRadius: '50%', flex: '0 0 auto', display: 'inline-flex',
    alignItems: 'center', justifyContent: 'center', background: 'var(--amber)', color: 'var(--accent-ink)',
    fontWeight: 900, fontSize: Math.max(12, size * 0.5), border: '2px solid var(--text)' }}>{n}</span>
);

/* ── รูป + กรอบแดง · `editable` = ลากบนรูปเพื่อวาดกรอบใหม่ ── */
function ShotWithMarks({ step: s, no, editable, onAddBox, height }) {
  const ref = useRef(null);
  const [draft, setDraft] = useState(null);
  const pct = (e) => {
    const r = ref.current.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  const down = (e) => { if (!editable) return; e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); const p = pct(e); setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); };
  const move = (e) => { if (draft) { const p = pct(e); setDraft(d => ({ ...d, x1: p.x, y1: p.y })); } };
  const up = () => {
    if (!draft) return;
    const box = { x: Math.min(draft.x0, draft.x1), y: Math.min(draft.y0, draft.y1), w: Math.abs(draft.x1 - draft.x0), h: Math.abs(draft.y1 - draft.y0) };
    setDraft(null);
    if (box.w > 2 && box.h > 2) onAddBox(box);   // กดจิ้มเฉยๆ ไม่นับ (กันกรอบจิ๋วโดยไม่ตั้งใจ)
  };
  const placed = s.marks.map((m, i) => ({ m, label: `${no}.${i + 1}` })).filter(x => x.m.box);
  return (
    <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      style={{ position: 'relative', display: 'inline-block', lineHeight: 0, cursor: editable ? 'crosshair' : 'default',
        touchAction: editable ? 'none' : 'auto', userSelect: 'none' }}>
      <img src={s.image} alt="" draggable={false} style={{ height, maxWidth: '100%', borderRadius: 6, display: 'block' }} />
      {placed.map(({ m, label }) => (
        <div key={m.id} style={{ position: 'absolute', left: `${m.box.x}%`, top: `${m.box.y}%`, width: `${m.box.w}%`, height: `${m.box.h}%`,
          border: '3px solid var(--red)', borderRadius: 4, pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', right: -6, bottom: -14, lineHeight: 1.2, padding: '1px 6px', borderRadius: 6,
            background: 'var(--card)', border: '2px solid var(--red)', color: 'var(--text)', fontWeight: 900, fontSize: 12 }}>{label}</span>
        </div>
      ))}
      {draft && (
        <div style={{ position: 'absolute', left: `${Math.min(draft.x0, draft.x1)}%`, top: `${Math.min(draft.y0, draft.y1)}%`,
          width: `${Math.abs(draft.x1 - draft.x0)}%`, height: `${Math.abs(draft.y1 - draft.y0)}%`, border: '2px dashed var(--red)', pointerEvents: 'none' }} />
      )}
    </div>
  );
}

const inp = { width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
const btn = { padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border2)', cursor: 'pointer' };
const lbl = { fontSize: 12, color: 'var(--muted)', fontWeight: 700, marginBottom: 4 };

/* ═════════════════ แท็บแก้ไข ═════════════════ */
function StepEditor({ s, no, total, onChange, onMove, onDelete, onPickImage }) {
  const set = (patch) => onChange({ ...s, ...patch });
  const setMark = (i, patch) => set({ marks: s.marks.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  /* วาดกรอบใหม่ = ผูกกับหัวข้อย่อยตัวแรกที่ยังไม่มีกรอบ · ไม่มีเหลือ = เพิ่มหัวข้อย่อยใหม่ */
  const addBox = (box) => {
    const i = s.marks.findIndex(m => !m.box);
    if (i >= 0) setMark(i, { box });
    else set({ marks: [...s.marks, { ...mk(''), box }] });
  };
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: 14, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <StepNo n={no} />
        <input style={{ ...inp, fontWeight: 700 }} value={s.head} placeholder="หัวข้อขั้นตอน (ข้อความในกล่องภาพ)" onChange={e => set({ head: e.target.value })} />
        <button style={btn} disabled={no === 1} onClick={() => onMove(-1)} title="เลื่อนขึ้น">▲</button>
        <button style={btn} disabled={no === total} onClick={() => onMove(1)} title="เลื่อนลง">▼</button>
        <button style={{ ...btn, color: 'var(--red)' }} onClick={onDelete} title="ลบขั้นตอน">✕</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) 1fr', gap: 14, alignItems: 'start' }}>
        <div>
          <div style={lbl}>รูปหน้าจอ {s.image ? '· ลากบนรูปเพื่อวาดกรอบแดง' : ''}</div>
          {s.image
            ? <ShotWithMarks step={s} no={no} editable height={360} onAddBox={addBox} />
            : <button style={{ ...btn, width: '100%', height: 160, borderStyle: 'dashed', color: 'var(--muted)' }} onClick={onPickImage}>📷 เพิ่มรูปหน้าจอ</button>}
          {s.image && (
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button style={btn} onClick={onPickImage}>เปลี่ยนรูป</button>
              <button style={btn} onClick={() => set({ image: null, marks: s.marks.map(m => ({ ...m, box: null })) })}>เอารูปออก</button>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <div style={lbl}>หัวข้อย่อย (เลขกรอบแดงบนรูป)</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {s.marks.map((m, i) => (
                <div key={m.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ minWidth: 38, textAlign: 'center', fontWeight: 900, fontSize: 12, padding: '3px 0', borderRadius: 6,
                    border: '2px solid var(--red)', color: 'var(--text)' }}>{no}.{i + 1}</span>
                  <input style={inp} value={m.text} placeholder="คำอธิบายของกรอบนี้" onChange={e => setMark(i, { text: e.target.value })} />
                  <span style={{ fontSize: 11, color: m.box ? 'var(--green)' : 'var(--muted)', whiteSpace: 'nowrap' }}>{m.box ? '● มีกรอบ' : '○ ยังไม่วาด'}</span>
                  {m.box && <button style={btn} onClick={() => setMark(i, { box: null })} title="ลบกรอบ (เก็บข้อความไว้)">ลบกรอบ</button>}
                  <button style={{ ...btn, color: 'var(--red)' }} onClick={() => set({ marks: s.marks.filter((_, k) => k !== i) })} title="ลบหัวข้อย่อย">✕</button>
                </div>
              ))}
              <button style={{ ...btn, justifySelf: 'start' }} onClick={() => set({ marks: [...s.marks, mk('')] })}>+ หัวข้อย่อย</button>
            </div>
          </div>

          <div>
            <div style={lbl}>แถวในตาราง "ขั้นตอนการปฏิบัติงาน"</div>
            <textarea style={{ ...inp, minHeight: 54, resize: 'vertical' }} value={s.detail} onChange={e => set({ detail: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr auto', gap: 10, alignItems: 'end' }}>
            <div>
              <div style={lbl}>เวลา (นาที)</div>
              <input style={inp} type="number" step="0.05" min="0" value={s.minutes} onChange={e => set({ minutes: e.target.value })} />
            </div>
            <div>
              <div style={lbl}>จุดสำคัญในการปฏิบัติงาน</div>
              <input style={inp} value={s.keyPoint} onChange={e => set({ keyPoint: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 10, paddingBottom: 6, fontSize: 13 }}>
              <label><input type="checkbox" checked={s.S} onChange={e => set({ S: e.target.checked })} /> S</label>
              <label><input type="checkbox" checked={s.Q} onChange={e => set({ Q: e.target.checked })} /> Q</label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═════════════════ แท็บตัวอย่างใบ ═════════════════ */
const cell = { border: '1px solid var(--border2)', padding: '4px 8px', fontSize: 12, verticalAlign: 'top' };

function WiSheet({ wi }) {
  const total = wi.steps.reduce((a, s) => a + (Number(s.minutes) || 0), 0);
  const unit = wi.unit || wi.section || '—';
  return (
    <div style={{ border: '2px solid var(--text)', borderRadius: 4, background: 'var(--card)', color: 'var(--text)' }}>
      {/* หัวกระดาษ */}
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 120px 100px 100px 100px', borderBottom: '2px solid var(--text)' }}>
        <div style={{ ...cell, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={tsLogo} alt="" style={{ height: 44 }} /></div>
        <div style={{ ...cell, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 2 }}>WORK INSTRUCTION</div>
          <div style={{ fontSize: 13, marginTop: 2 }}>ชื่อ: {wi.title || '—'}</div>
        </div>
        {[['หน่วยงาน', unit], ['ผู้จัดทำ', ''], ['ผู้ตรวจสอบ', ''], ['ผู้อนุมัติ', '']].map(([h, v]) => (
          <div key={h} style={{ ...cell, padding: 0, display: 'grid', gridTemplateRows: 'auto 1fr' }}>
            <div style={{ textAlign: 'center', fontWeight: 700, borderBottom: '1px solid var(--border2)', padding: 3 }}>{h}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 40, fontSize: 12 }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 18, padding: '4px 10px', fontSize: 12, borderBottom: '2px solid var(--text)', flexWrap: 'wrap' }}>
        <span><b>SAFETY SYMBOL</b> · S = SAFETY · Q = QUALITY</span>
        <span style={{ color: 'var(--muted)' }}>(เลขฟอร์ม / Rev / โลโก้ = อ่านจากทะเบียน /doc-forms ในตัวจริง)</span>
      </div>

      {/* กล่องขั้นตอน */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', alignContent: 'start' }}>
        {wi.steps.map((s, i) => (
          <div key={s.id} style={{ border: '1px solid var(--border2)', padding: 8, display: 'grid', gap: 6, alignContent: 'start' }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
              <StepNo n={i + 1} size={26} />
              <div style={{ fontSize: 12, fontWeight: 700 }}>{s.head}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              {s.image
                ? <ShotWithMarks step={s} no={i + 1} height={190} />
                : <div style={{ width: 96, height: 170, flex: '0 0 auto', border: '1px dashed var(--border2)', borderRadius: 6, display: 'flex',
                    alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>ยังไม่มีรูป</div>}
              <div style={{ display: 'grid', gap: 4, fontSize: 11 }}>
                {s.marks.map((m, k) => <div key={m.id}><b>{i + 1}.{k + 1}</b> {m.text}</div>)}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ตารางล่าง */}
      <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: '2px solid var(--text)' }}>
        <thead>
          <tr style={{ background: 'var(--green-dim)' }}>
            {['ลำดับ', 'ขั้นตอนการปฏิบัติงาน', 'เวลา (นาที)', 'จุดสำคัญในการปฏิบัติงาน', 'S/Q'].map(h => <th key={h} style={{ ...cell, fontWeight: 800 }}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {wi.steps.map((s, i) => (
            <tr key={s.id}>
              <td style={{ ...cell, textAlign: 'center', width: 50 }}>{i + 1}</td>
              <td style={cell}>{s.detail}</td>
              <td style={{ ...cell, textAlign: 'center', width: 80 }}>{fmtMin(s.minutes)}</td>
              <td style={{ ...cell, width: '28%' }}>{s.keyPoint}</td>
              <td style={{ ...cell, textAlign: 'center', width: 60 }}>{[s.Q && 'Q', s.S && 'S'].filter(Boolean).join(',')}</td>
            </tr>
          ))}
          <tr>
            <td style={{ ...cell, textAlign: 'right', fontWeight: 800 }} colSpan={2}>Actual time</td>
            <td style={{ ...cell, textAlign: 'center', fontWeight: 800 }}>{fmtMin(total)} นาที</td>
            <td style={cell} colSpan={2} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function WiBuilderMockup() {
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), 'edit');
  const lines = useProductionLines();
  const [wi, setWi] = useState(SAMPLE);
  const [cropFor, setCropFor] = useState(null);   // { stepId, file }
  const fileRef = useRef(null);
  const pickFor = useRef(null);

  const setStep = (id, next) => setWi(w => ({ ...w, steps: w.steps.map(s => (s.id === id ? next : s)) }));
  const moveStep = (i, d) => setWi(w => { const a = [...w.steps]; [a[i], a[i + d]] = [a[i + d], a[i]]; return { ...w, steps: a }; });
  const openPicker = (id) => { pickFor.current = id; fileRef.current?.click(); };

  return (
    <Page>
      <PageHeader icon="📘" title="สร้าง WI การใช้โปรแกรม (ตัวอย่าง)"
        sub="ตัวอย่างหน้าจอ — ไม่บันทึกลงระบบ · รีเฟรชแล้วข้อมูลหาย"
        tabs={TABS} tab={tab} onTab={setTab} />

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} data-wi-file
        onChange={async (e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          const f = await acceptImageFile(picked);
          if (!f) return;
          setCropFor({ stepId: pickFor.current, file: f });
        }} />
      {cropFor && (
        <ImageCropModal file={cropFor.file} aspect={9 / 16} outputSize={480} allowFull fullDefault
          fullHint="รูปหน้าจอใช้ทั้งรูป — กรอบแดงวาดทีหลังได้"
          onCancel={() => setCropFor(null)}
          onConfirm={(f) => {
            const r = new FileReader();
            r.onload = () => {
              setWi(w => ({ ...w, steps: w.steps.map(s => (s.id === cropFor.stepId ? { ...s, image: r.result, marks: s.marks.map(m => ({ ...m, box: null })) } : s)) }));
              setCropFor(null);
            };
            r.onerror = () => { toast.error('อ่านรูปไม่สำเร็จ — ลองเลือกรูปใหม่'); setCropFor(null); };
            r.readAsDataURL(f);
          }} />
      )}

      {tab === 'edit' && (
        <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: 14, display: 'grid', gridTemplateColumns: '1fr 260px', gap: 14 }}>
            <div>
              <div style={lbl}>ชื่อเรื่อง WI</div>
              <input style={inp} value={wi.title} onChange={e => setWi(w => ({ ...w, title: e.target.value }))} />
            </div>
            <div>
              <div style={lbl}>หน่วยงาน</div>
              <SectionScopeSelect lines={lines} value={wi.section} dept={wi.unit} pickDept width={260}
                allLabel="— เลือกหน่วยงาน —"
                onChange={(section, info) => setWi(w => ({ ...w, section, unit: info?.kind === 'department' ? info.unit : '' }))} />
            </div>
          </div>

          {wi.steps.map((s, i) => (
            <StepEditor key={s.id} s={s} no={i + 1} total={wi.steps.length}
              onChange={(n) => setStep(s.id, n)} onMove={(d) => moveStep(i, d)}
              onDelete={() => setWi(w => ({ ...w, steps: w.steps.filter(x => x.id !== s.id) }))}
              onPickImage={() => openPicker(s.id)} />
          ))}
          <button style={{ ...btn, justifySelf: 'start', padding: '8px 16px' }}
            onClick={() => setWi(w => ({ ...w, steps: [...w.steps, step('', [], '', 0.1, '', false, false)] }))}>+ เพิ่มขั้นตอน</button>
        </div>
      )}

      {tab === 'preview' && <WiSheet wi={wi} />}
    </Page>
  );
}
