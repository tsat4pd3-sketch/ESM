/* ══ 🪟 <Modal> — กรอบป็อปอัพกลางทั้งระบบ (2026-12-08 · ตัวอย่างให้ user เคาะ — ใช้ก่อนที่ 100P & CR) ══
   เหตุผล: เดิม "ไม่มี modal กลาง" (UI §ร่างฟอร์ม) — ฟังก์ชัน Modal ซ้ำ 7 ที่ + `*Modal.jsx` 34 ไฟล์ · กด Esc ได้แค่ 19 ไฟล์ ·
   ถามก่อนปิดเฉพาะ MtnRepair ⇒ กติกา §5 ถูกทำซ้ำทีละหน้า และหลุดทีละหน้า · ตัวนี้รวมกติกาไว้ที่เดียว:
   · ม่าน = `.overlay` (token `--scrim` + blur · zIndex 2000 เหนือกระดิ่ง) · กล่อง = `.modal`
   · 🔴 ฟอร์ม (ค่าเริ่ม) **ไม่ปิดจาก backdrop** — ปิดได้จาก ✕ / ปุ่มใน footer / Esc · `closeOnBackdrop` เฉพาะป็อปอัพดูอย่างเดียว
   · `dirty` = กรอกไปแล้ว ⇒ ✕ / Esc ถามยืนยันก่อนทิ้ง (`askConfirm` ของกลาง) · ฟอร์มสั้น 2–3 ช่องไม่ต้องส่ง (§5 ห้ามถามพร่ำเพรื่อ)
   · `busy` = กำลังบันทึก ⇒ ปิดไม่ได้ (กันปิดกลางคัน)
   · หัว + ท้ายตรึงอยู่ในกรอบ เนื้อหาเลื่อนเองตรงกลาง ⇒ **ปุ่มบันทึกเห็นเสมอ** ไม่ต้องเลื่อนหา
   ใช้:
     <Modal title="ยอดลดรายเดือน" sub="CR ภายใน · C1 · ลดค่าไฟ" width={620} dirty={dirty} busy={busy} onClose={close}
       footer={<><button className="pg-btn" onClick={close}>ยกเลิก</button><button className="pg-btn primary" onClick={save}>บันทึก</button></>}>
       …ฟอร์ม…
     </Modal>
   ⚠️ ปุ่ม "ยกเลิก" ใน footer ที่อยากให้ถามก่อนทิ้งด้วย → ส่ง `onCancel` แทน แล้ว Modal ส่ง `requestClose` กลับให้ผ่าน render prop ไม่ได้ —
      ให้หน้าเรียก `onClose` ตรงๆ (ปุ่มยกเลิก = การกดที่ตั้งใจ) หรือใช้ปุ่ม ✕ ของ Modal
   · 08/12 กวาดทั้งระบบ: `z` (ชั้นซ้อน) · `tone` (กรอบ/หัวสี) · `hideClose` (ใบที่ต้องตอบก่อนไปต่อ) · Esc ปิดเฉพาะชั้นบนสุด */
import { useCallback, useEffect, useRef } from 'react';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';

/* Esc ปิดเฉพาะ "ตัวบนสุด" — modal ซ้อน modal (ปิดกะ → ทวน downtime) กด Esc ครั้งเดียวต้องปิดแค่ชั้นบน
   (ตัวฟังทุกตัวผูกที่ document ⇒ ตัวที่เปิดก่อนได้ยินก่อน — ไม่มีสแต็ก = ชั้นล่างปิดทั้งที่ชั้นบนยังค้าง) */
const STACK = [];
/** โทนกรอบ/หัวเรื่อง (ใบเตือน amber · ปฏิเสธ/ปิดกะ red · แก้ไข blue · ผ่าน green) — ไม่ส่ง = กรอบกลาง */
const TONES = new Set(['amber', 'red', 'blue', 'green']);

/**
 * @param {{ title: any, sub?: any, onClose: () => void, children: any, footer?: any, width?: number,
 *   dirty?: boolean, busy?: boolean, closeOnBackdrop?: boolean, confirmText?: string,
 *   z?: number, tone?: string, hideClose?: boolean }} p
 *   z = ชั้นซ้อน (ค่าเริ่ม 2000 ตาม `.overlay` · เปิดทับ modal อื่นส่ง 2100/2200) ·
 *   hideClose = ไม่มี ✕ / Esc (ต้องตอบด้วยปุ่มใน footer เท่านั้น)
 */
export default function Modal({ title, sub, onClose, children, footer, width = 560, dirty = false, busy = false, closeOnBackdrop = false, confirmText, z, tone, hideClose = false }) {
  const state = useRef({ dirty, busy, onClose });
  useEffect(() => { state.current = { dirty, busy, onClose }; });   // ค่าล่าสุดให้ตัวฟัง Esc (ผูกครั้งเดียว)
  const requestClose = useCallback(async () => {
    const s = state.current;
    if (s.busy) return;
    if (s.dirty && !await askConfirm(confirmText || tr('ปิดหน้าต่างนี้?\nข้อมูลที่กรอกไว้จะหายทั้งหมด'))) return;
    s.onClose();
  }, [confirmText]);
  useEffect(() => {
    const me = {};
    STACK.push(me);
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || STACK[STACK.length - 1] !== me) return;
      /* Esc ขณะ cursor อยู่ในช่องกรอก = ปิดลิสต์ของช่องนั้น (SearchSelect/picker ไม่ preventDefault) — ห้ามปิดทั้งฟอร์มทิ้งที่พิมพ์ไว้ */
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      if (!hideClose) requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); const i = STACK.indexOf(me); if (i >= 0) STACK.splice(i, 1); };
  }, [requestClose, hideClose]);
  const tn = TONES.has(tone) ? tone : null;
  return (
    <div className="overlay" role="presentation" style={z ? { zIndex: z } : undefined}
      /* ฟอร์ม: ไม่ปิดจาก backdrop — ห้ามเติม onClick ปิดที่ชั้นนี้ (UI §5) · ป็อปอัพดูอย่างเดียวส่ง closeOnBackdrop */
      onMouseDown={closeOnBackdrop && !hideClose ? (e) => { if (e.target === e.currentTarget) requestClose(); } : undefined}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} onMouseDown={e => e.stopPropagation()}
        style={{ width: `min(${width}px, 96vw)`, maxHeight: '92vh', padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', ...(tn ? { border: `2px solid var(--${tn}-line)` } : null) }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '18px 20px 12px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: tn ? `var(--${tn})` : 'var(--text)', lineHeight: 1.35 }}>{title}</div>
            {sub && <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 3 }}>{sub}</div>}
          </div>
          {!hideClose && <button type="button" className="pg-btn" onClick={requestClose} disabled={busy} aria-label={tr('ปิด')} title={tr('ปิด (Esc)')}
            style={{ width: 34, padding: 0, justifyContent: 'center', flexShrink: 0 }}>✕</button>}
        </div>
        {/* m-scroll-host / m-stickfoot = ตัวที่ชิป "เลื่อนลง" มือถือ (ScrollHint) เกาะ — ไม่มี CSS · จอคอมไม่ทำงาน */}
        <div className="m-scroll-host" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '16px 20px' }}>{children}</div>
        {footer && (
          <div className="m-stickfoot modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '12px 20px', borderTop: '1px solid var(--border)' }}>{footer}</div>
        )}
      </div>
    </div>
  );
}
