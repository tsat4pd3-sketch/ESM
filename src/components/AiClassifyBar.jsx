/* 🤖 แถบ "ให้ AI ช่วยเดาหมวด" ของใบที่ระบบชี้เป้าไม่ได้ (ผู้ช่วย AI ฟรี · 2026-12-15) · 📄 docs/modules/ai-assist.md
   ใช้ที่ `/mtn-analysis` (พาเรโตปัญหา) — ต่อจากชั้นเดาจากคำ (`autoCategory.js`) ที่ยังเหลือใบ "อื่นๆ/ไม่ระบุ"
   🔴 ผลเดาของ AI ไม่ลงฐานเอง — โชว์บนจอก่อน (หายเมื่อโหลดใหม่) · **ลงฐานได้เมื่อคนเปิดรายการ ติ๊กรับทีละใบ แล้วกดบันทึก**
      (16/12 · user "แนะนำและทำอะไรต่อได้" + เคาะ "เดาหมวด → บันทึกลงใบ") — ติ๊กรับ = คนตัดสิน ไม่ใช่ผลเดา
      · แถวที่บันทึกได้ = `applyOf(row)` คืนค่า (ไม่ส่ง = แถบนี้แค่เสนอ) · ตัวเขียน = `onApply(items)` ของหน้าแม่
   🔴 หมวดต้องมาจาก `categories` ที่ส่งไป (หมวดที่ช่างใช้จริงในชุดนี้) · AI ห้ามตั้งหมวดใหม่ (edge กรองซ้ำ)
   · ส่งทีละชุด ≤ 40 ใบ · ต่อการกด 1 ครั้งไม่เกิน MAX_ROWS (ประหยัดโควต้าฟรี) · ต่ำกว่า CLASSIFY_MIN_CONF = ไม่โชว์ */
import { useState } from 'react';
import { tr } from '../utils/i18n';
import { classifyBatches, mergeClassify } from '../utils/aiAssist';
import { aiAssist } from '../lib/aiAssist';
import { useCanAi } from './AiDraftButton';
import InfoMore from './InfoMore';
import BusyButton from './BusyButton';

/** ต่อการกด 1 ครั้ง (3 ชุด) — Gemini free จำกัดจำนวนครั้ง/นาที · มากกว่านี้กดซ้ำได้ (ส่งเฉพาะที่ยังไม่ได้ผล) */
const MAX_ROWS = 120;

const cell = { padding: '4px 6px', verticalAlign: 'top' };

/** rows = ใบที่ชี้เป้าไม่ได้แต่มีข้อความ · keyOf(row) = คีย์ไม่ซ้ำ · onResult(Map key→{category,confidence,reason})
 *  applyOf(row) → { title, text } เมื่อแถวนี้บันทึกลงฐานได้ (null = ไม่ได้ เช่น ใบ downtime ที่ไม่มีช่องหมวด)
 *  onApply([{ row, category }]) → Promise<void> (หน้าแม่เขียน + ถามยืนยัน + โหลดใหม่) */
export default function AiClassifyBar({ rows, keyOf, textOf, categories, result, onResult, applyOf, onApply }) {
  const ok = useCanAi();
  const [err, setErr] = useState('');
  const [prog, setProg] = useState('');
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(() => new Set());   // คีย์ที่คนเอาติ๊กออก
  if (!ok || !rows?.length || (categories?.length || 0) < 2) return null;

  const done = result?.map || new Map();
  const asked = result?.asked || new Set();
  const todo = rows.filter(r => !asked.has(keyOf(r))).slice(0, MAX_ROWS);

  const run = async () => {
    if (!todo.length) return;
    setErr('');
    const { batches } = classifyBatches(todo, { idOf: keyOf, textOf });
    const map = new Map(done), nextAsked = new Set(asked);
    let unsure = result?.unsure || 0;
    for (let i = 0; i < batches.length; i++) {
      setProg(`${i + 1}/${batches.length}`);
      const r = await aiAssist('classify', { items: batches[i], categories });
      if (!r.ok) { setErr(r.error); break; }
      const m = mergeClassify(r.result);
      m.map.forEach((v, k) => map.set(k, v));
      unsure += m.unsure;
      batches[i].forEach(x => nextAsked.add(x.id));
    }
    setProg('');
    onResult({ map, unsure, asked: nextAsked });
  };

  // แถวที่ AI เดาแล้ว + บันทึกลงฐานได้ (ตามลำดับเดิมของจอ)
  const appl = (applyOf && onApply) ? rows.map(r => {
    const g = done.get(keyOf(r));
    const a = g ? applyOf(r) : null;
    return a ? { row: r, key: keyOf(r), guess: g, ...a } : null;
  }).filter(Boolean) : [];
  const picked = appl.filter(x => !off.has(x.key));
  const viewOnly = done.size - appl.length;
  const toggle = (k, on) => setOff(prev => { const n = new Set(prev); if (on) n.delete(k); else n.add(k); return n; });
  const apply = async () => {
    await onApply(picked.map(x => ({ row: x.row, category: x.guess.category })));
  };

  const left = rows.length - asked.size;
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 8, fontSize: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <BusyButton size="sm" onClick={run} disabled={!todo.length} busyLabel={`${tr('AI กำลังเดา…')} ${prog}`}>
          🤖 {`${tr('ให้ AI ช่วยเดาหมวด')} ${Math.min(left, MAX_ROWS)} ${tr('ใบ')}`}
        </BusyButton>
        <InfoMore label={tr('AI เดาหมวดยังไง')}>
          {tr('ส่งข้อความสาเหตุ/อาการของใบที่ยังชี้เป้าไม่ได้ + ชื่อหมวดที่ใช้อยู่ ไปให้ AI ฟรีของ Google (Gemini) เลือกหมวด — อาจถูกใช้ปรับปรุงโมเดล')}
          <br />{tr('AI เลือกได้เฉพาะหมวดที่มีอยู่แล้ว · ไม่แน่ใจ = ไม่เดา · ผลเดายังไม่ลงฐาน (หายเมื่อโหลดใหม่) จนกว่าคนเปิดรายการ ติ๊กรับ แล้วกดบันทึก · ย้อนได้ที่ /ai-assist › ป้ายทะเบียนที่อาจซ้ำ › ประวัติ')}
        </InfoMore>
        {result && (
          <span style={{ color: 'var(--muted)' }}>
            {tr('AI เดาให้')} <b style={{ color: 'var(--text2)' }}>{done.size} {tr('ใบ')}</b>
            {result.unsure > 0 && <> · {tr('ไม่แน่ใจ/ไม่เดา')} {result.unsure} {tr('ใบ')}</>}
            {left > 0 && <> · {tr('ยังไม่ได้ส่ง')} {left} {tr('ใบ')}</>}
          </span>
        )}
        {appl.length > 0 && (
          <button type="button" className="pg-btn" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => setOpen(o => !o)}>
            {open ? tr('ซ่อนรายการ') : `${tr('ตรวจแล้วบันทึกลงใบ')} (${appl.length})`}
          </button>
        )}
        {err && <span style={{ color: 'var(--amber)' }}>⚠ {err}</span>}
      </div>
      {open && appl.length > 0 && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 8, background: 'var(--card-surf)', display: 'grid', gap: 6 }}>
          <div style={{ maxHeight: 360, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ color: 'var(--muted)', textAlign: 'left' }}>
                <th style={cell}>{tr('รับ')}</th><th style={cell}>{tr('ใบ')}</th><th style={cell}>{tr('ข้อความในใบ')}</th>
                <th style={cell}>{tr('หมวดที่ AI เดา')}</th><th style={cell}>{tr('เหตุผล')}</th>
              </tr></thead>
              <tbody>{appl.map(x => (
                <tr key={x.key} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={cell}><input type="checkbox" checked={!off.has(x.key)} onChange={e => toggle(x.key, e.target.checked)} /></td>
                  <td style={{ ...cell, whiteSpace: 'nowrap' }}>{x.title}</td>
                  <td style={{ ...cell, color: 'var(--text2)' }}>{String(x.text || '').slice(0, 120)}</td>
                  <td style={{ ...cell, fontWeight: 700 }}>{x.guess.category} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{Math.round((x.guess.confidence || 0) * 100)}%</span></td>
                  <td style={{ ...cell, color: 'var(--muted)' }}>{x.guess.reason || ''}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <BusyButton size="sm" onClick={apply} disabled={!picked.length} busyLabel={tr('กำลังบันทึก…')}>
              {`${tr('บันทึกหมวดลงใบซ่อม')} ${picked.length} ${tr('ใบ')}`}
            </BusyButton>
            <span style={{ color: 'var(--muted)' }}>
              {tr('เอาติ๊กออกใบที่ AI เดาผิด')}{viewOnly > 0 && <> · {tr('อีก')} {viewOnly} {tr('ใบเป็นรายการ downtime (ไม่มีช่องหมวด) — โชว์บนจออย่างเดียว')}</>}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
