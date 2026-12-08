/* 📐 กล่องข้อมูลหัว popup + ความกว้าง popup มาตรฐาน (2026-12-08 · คำสั่ง user — ตัวอย่างที่ popup สแกนสโตร์ รอ user เคาะ)
   "Popup อยากได้ขนาด Std เท่ากันทุกหน้า · กล่องสี สัดส่วนเท่ากัน · ต่อแถว 1 หรือ 2 คอลัมน์ ห้ามเกิน ถ้าเป็นฟังก์ชันที่ต้องคีย์ข้อมูล"
   · กล่องในแถวเดียวกันกว้างเท่ากัน + สูงเท่ากัน (grid 1fr 1fr · stretch)
   · `wide: true` = กินเต็มแถว (เช่นชื่อพาร์ทยาว) · จำนวนกล่องเป็นคี่ ⇒ กล่องสุดท้ายกินเต็มแถว ไม่ปล่อยช่องโหว่
   · จอ ≤ 480px = 1 คอลัมน์
   ⚠️ ของกลาง `<Modal>` ทั้งระบบเป็นงานที่ loop หลักจองอยู่ — ตัวนี้คือต้นแบบให้รวมเข้าไปเมื่อ user เคาะแล้ว */
import useIsMobile from '../utils/useIsMobile';
import { tr } from '../utils/i18n';

/** ความกว้าง popup ฟอร์ม/คีย์ข้อมูล มาตรฐาน */
export const MODAL_W = 'min(640px, 96vw)';

const TONE = {
  neutral: { bg: 'var(--bg3)', label: 'var(--muted)', value: 'var(--text)' },
  blue:    { bg: 'var(--blue-dim)', label: 'var(--blue)', value: 'var(--blue)' },
  green:   { bg: 'var(--green-dim)', label: 'var(--green)', value: 'var(--green)' },
  amber:   { bg: 'var(--amber-dim)', label: 'var(--amber)', value: 'var(--amber)' },
};

/** items: [{ label (ไทย · แปลตอนวาดที่นี่ — ห้ามส่ง tr() มา ด่าน i18n-map-label-at-declaration), value, sub?, tone?: 'neutral'|'blue'|'green'|'amber', wide?, big? }] */
export default function InfoBoxes({ items = [], style }) {
  const mobile = useIsMobile();
  const list = items.filter(Boolean);
  // นับตำแหน่งในแถวเพื่อให้กล่องสุดท้ายของชุดคี่กินเต็มแถว
  let col = 0;
  const spans = list.map((it, i) => {
    if (it.wide) { col = 0; return true; }
    const lastOdd = col === 0 && list.slice(i + 1).every(x => x.wide);
    col = col === 0 ? 1 : 0;
    return lastOdd;
  });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1fr 1fr', gap: 8, alignItems: 'stretch', ...style }}>
      {list.map((it, i) => {
        const t = TONE[it.tone] || TONE.neutral;
        return (
          <div key={i} style={{ gridColumn: spans[i] ? '1 / -1' : undefined, background: t.bg, borderRadius: 'var(--r-md)', padding: '8px 12px', minWidth: 0 }}>
            <div style={{ fontSize: 11, color: t.label }}>{tr(it.label)}</div>
            <div style={{ fontSize: it.big ? 20 : 15, fontWeight: 900, color: t.value, overflowWrap: 'anywhere' }}>{it.value ?? '—'}</div>
            {it.sub ? <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{it.sub}</div> : null}
          </div>
        );
      })}
    </div>
  );
}
