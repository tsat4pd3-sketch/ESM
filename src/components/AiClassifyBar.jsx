/* 🤖 แถบ "ให้ AI ช่วยเดาหมวด" ของใบที่ระบบชี้เป้าไม่ได้ (ผู้ช่วย AI ฟรี · 2026-12-15) · 📄 docs/modules/ai-assist.md
   ใช้ที่ `/mtn-analysis` (พาเรโตปัญหา) — ต่อจากชั้นเดาจากคำ (`autoCategory.js`) ที่ยังเหลือใบ "อื่นๆ/ไม่ระบุ"
   🔴 ห้ามเขียนผลลงฐาน (mtn-problem-analysis.md "ห้ามเขียนผลเดากลับฐาน") — ผลอยู่ในหน้าจอนี้จนกว่าจะโหลดใหม่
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

/** rows = ใบที่ชี้เป้าไม่ได้แต่มีข้อความ · keyOf(row) = คีย์ไม่ซ้ำ · onResult(Map key→{category,confidence,reason}) */
export default function AiClassifyBar({ rows, keyOf, textOf, categories, result, onResult }) {
  const ok = useCanAi();
  const [err, setErr] = useState('');
  const [prog, setProg] = useState('');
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

  const left = rows.length - asked.size;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, marginBottom: 8 }}>
      <BusyButton size="sm" onClick={run} disabled={!todo.length} busyLabel={`${tr('AI กำลังเดา…')} ${prog}`}>
        🤖 {`${tr('ให้ AI ช่วยเดาหมวด')} ${Math.min(left, MAX_ROWS)} ${tr('ใบ')}`}
      </BusyButton>
      <InfoMore label={tr('AI เดาหมวดยังไง')}>
        {tr('ส่งข้อความสาเหตุ/อาการของใบที่ยังชี้เป้าไม่ได้ + ชื่อหมวดที่ใช้อยู่ ไปให้ AI ฟรีของ Google (Gemini) เลือกหมวด — อาจถูกใช้ปรับปรุงโมเดล')}
        <br />{tr('AI เลือกได้เฉพาะหมวดที่มีอยู่แล้ว · ไม่แน่ใจ = ไม่เดา · ผลไม่ถูกบันทึกลงฐาน (หายเมื่อโหลดใหม่) · เจาะดูได้ในมิติ "ที่มาของหมวด"')}
      </InfoMore>
      {result && (
        <span style={{ color: 'var(--muted)' }}>
          {tr('AI เดาให้')} <b style={{ color: 'var(--text2)' }}>{done.size} {tr('ใบ')}</b>
          {result.unsure > 0 && <> · {tr('ไม่แน่ใจ/ไม่เดา')} {result.unsure} {tr('ใบ')}</>}
          {left > 0 && <> · {tr('ยังไม่ได้ส่ง')} {left} {tr('ใบ')}</>}
        </span>
      )}
      {err && <span style={{ color: 'var(--amber)' }}>⚠ {err}</span>}
    </div>
  );
}

