/* 🤖 AI ช่วยร่าง 8D (D3 กักกัน · D4 สาเหตุแบบ Why-Why · D5 แก้ไขถาวร) จาก D2 ที่คนกรอก (2026-12-15)
   ใช้ที่ฟอร์ม CAPA/8D (`pages/qualityControl/CAPATab.jsx`) · 📄 docs/modules/ai-assist.md
   · ผล = กล่องข้อเสนอรายช่อง + ปุ่ม "ใช้ข้อความนี้" (คนกดเอง) · ช่องที่มีข้อความแล้ว = ถามยืนยันก่อนทับ
   · ไม่บันทึกอะไรเอง — ปุ่ม "บันทึก" ของฟอร์มเดิมยังเป็นทางเดียวที่เขียนฐาน */
import { useState } from 'react';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import { AI_BADGE } from '../utils/aiAssist';
import AiDraftButton from './AiDraftButton';

const PARTS = [['d3', 'd3_containment', 'D3'], ['d4', 'd4_root_cause', 'D4'], ['d5', 'd5_corrective', 'D5']];

export default function AiDraft8D({ detail, setDetail, disabled = false }) {
  const [prop, setProp] = useState(null);
  const problem = String(detail?.d2_problem || '').trim();
  const tooShort = problem.length < 8;

  const use = async (field, text) => {
    const cur = String(detail?.[field] || '').trim();
    if (cur && cur !== text && !(await askConfirm({ title: tr('ทับข้อความเดิมในช่องนี้?'), message: tr('ช่องนี้มีข้อความอยู่แล้ว — ข้อความเดิมจะหาย (ยังไม่บันทึกจนกว่าจะกดบันทึก)'), okLabel: tr('ทับ') }))) return;
    setDetail(f => ({ ...f, [field]: text }));
  };

  return (
    <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 8 }}>
      <div>
        <AiDraftButton task="draft8d" label="AI ช่วยร่าง D3 · D4 · D5 จาก D2"
          sends="ข้อความ D2 + เลขพาร์ท + ชื่อไลน์"
          disabled={disabled || tooShort} disabledWhy={tooShort ? 'เขียน D2 (อาการ/ปัญหา) ก่อน' : ''}
          getInput={() => ({ problem, part: detail?.part_no || '', line: detail?.line_name || '' })}
          onResult={setProp} />
      </div>
      {prop && (
        <div style={{ border: '1px dashed var(--accent)', borderRadius: 'var(--r-md)', padding: 10, display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 8 }}>
            {tr(AI_BADGE)} — {tr('ตรวจ/แก้ก่อนใช้ · ช่องที่เป็น [ระบุ] ต้องเติมเอง')}
            <button type="button" className="pg-btn" style={{ marginLeft: 'auto', padding: '2px 10px', fontSize: 12 }} onClick={() => setProp(null)}>{tr('ปิด')}</button>
          </div>
          {PARTS.map(([k, field, lab]) => (typeof prop[k] === 'string' && prop[k]) ? (
            <div key={k} style={{ display: 'grid', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                {lab}
                <button type="button" className="pg-btn" disabled={disabled} style={{ padding: '2px 10px', fontSize: 12 }}
                  onClick={() => use(field, prop[k])}>{tr('ใช้ข้อความนี้')}</button>
              </div>
              <div style={{ fontSize: 12.5, whiteSpace: 'pre-wrap', color: 'var(--text2)', background: 'var(--bg2)', borderRadius: 6, padding: 8 }}>{prop[k]}</div>
            </div>
          ) : null)}
        </div>
      )}
    </div>
  );
}
