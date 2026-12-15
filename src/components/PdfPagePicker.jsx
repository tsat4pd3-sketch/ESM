/* ══ ✂️ เลือกหน้า PDF ก่อนอัปโหลด (06/12 · loop smf01 · user "อัพโหลด PDF อ่านหน้าแล้วแสดง เพื่อให้เลือกอัพได้แค่ 5 หน้า") ══
   ใช้กับ Setting › กลยุทธ์ (ทุกกิจกรรม · `useStrategySetting`) — โชว์ภาพย่อทุกหน้า · คลิก = เลือก/เอาออก · เลือกได้ไม่เกิน `max`
   · หน้าที่ไม่ใช่ 16:9 เลือกไม่ได้ (เขียนบอกบนภาพ) · ค่าเริ่ม = หน้า 16:9 แรกๆ ไม่เกิน `max`
   · ภาพย่อวาดทีละหน้า (ไฟล์หลายสิบหน้าไม่ค้างทั้งจอ) · วาดไม่ได้ = เขียนบอกในช่อง ห้ามว่างเงียบ */
import { useEffect, useMemo, useState } from 'react';
import { tr } from '../utils/i18n';
import { renderThumb } from '../utils/strategyPdf';
import BusyButton from './BusyButton';

export default function PdfPagePicker({ pdf, pages, fileName, max = 5, busy = false, onCancel, onConfirm }) {
  const [thumbs, setThumbs] = useState({});
  const [sel, setSel] = useState(() => pages.filter(p => p.wide).slice(0, max).map(p => p.n));
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const p of pages) {
        if (!alive) return;
        let v;
        try { v = await renderThumb(pdf, p.n, 320); } catch { v = 'err'; }
        if (alive) setThumbs(t => ({ ...t, [p.n]: v }));
      }
    })();
    return () => { alive = false; };
  }, [pdf, pages]);
  const order = useMemo(() => [...sel].sort((a, b) => a - b), [sel]);
  const full = sel.length >= max;
  const wideCount = pages.filter(p => p.wide).length;
  const toggle = (n) => setSel(s => (s.includes(n) ? s.filter(x => x !== n) : s.length >= max ? s : [...s, n]));

  return (
    <div className="overlay">
      <div className="modal" role="dialog" aria-label={tr('เลือกหน้า PDF')} style={{ maxWidth: 980, width: '96vw', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ margin: 0 }}>{tr('เลือกหน้าที่จะอัปโหลด')}</h3>
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          {fileName} · {pages.length} {tr('หน้า')} · {tr('เลือกได้ไม่เกิน')} {max} {tr('หน้า (16:9 แนวนอน)')} ·{' '}
          <b style={{ color: full ? 'var(--amber)' : 'var(--accent)' }}>{tr('เลือกแล้ว')} {sel.length}/{max}</b>
          {order.length > 0 && <span> · {tr('หน้า')} {order.join(', ')}</span>}
        </div>
        {wideCount < pages.length && (
          <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('มี')} {pages.length - wideCount} {tr('หน้าที่ไม่ใช่สัดส่วน 16:9 — เลือกไม่ได้')}</div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10, alignContent: 'start', overflow: 'auto', maxHeight: '62vh', padding: 2 }}>
          {pages.map(p => {
            const on = sel.includes(p.n);
            const disabled = !p.wide || busy || (!on && full);
            const th = thumbs[p.n];
            return (
              <button key={p.n} type="button" onClick={() => toggle(p.n)} disabled={disabled} aria-pressed={on}
                title={!p.wide ? tr('หน้านี้ไม่ใช่ 16:9') : !on && full ? `${tr('เลือกครบ')} ${max} ${tr('หน้าแล้ว — เอาหน้าอื่นออกก่อน')}` : ''}
                style={{
                  position: 'relative', padding: 4, borderRadius: 'var(--r-md)', background: 'var(--bg3)', cursor: disabled ? 'not-allowed' : 'pointer',
                  border: on ? '3px solid var(--accent)' : '1px solid var(--border)', opacity: !p.wide ? 0.45 : (!on && full ? 0.7 : 1),
                  display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--text)',
                }}>
                <div style={{ width: '100%', aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: 'var(--card)' }}>
                  {th && th !== 'err' ? <img src={th} alt={`${tr('หน้า')} ${p.n}`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }} />
                    : <span style={{ fontSize: 11, color: th === 'err' ? 'var(--red)' : 'var(--muted)' }}>{th === 'err' ? tr('แสดงตัวอย่างไม่ได้') : tr('กำลังโหลด…')}</span>}
                </div>
                <div style={{ fontSize: 12, fontWeight: on ? 700 : 400 }}>
                  {tr('หน้า')} {p.n}{!p.wide ? ` · ${tr('ไม่ใช่ 16:9')}` : ''}
                </div>
                {on && (
                  <span style={{ position: 'absolute', top: 8, right: 8, minWidth: 24, height: 24, borderRadius: 12, background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {order.indexOf(p.n) + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เรียงตามเลขหน้าเดิม · ระบบสร้าง PDF ใหม่เฉพาะหน้าที่เลือก (ไฟล์ต้นฉบับไม่ถูกเก็บ)')}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="pg-btn" onClick={onCancel} disabled={busy}>{tr('ยกเลิก')}</button>
            <button type="button" className="pg-btn" onClick={() => setSel([])} disabled={busy || !sel.length}>{tr('ล้างที่เลือก')}</button>
            <BusyButton bare type="button" className="pg-btn" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }} busy={busy} busyLabel={tr('กำลังสร้าง PDF…')} disabled={!sel.length} onClick={() => onConfirm(order)}>
              {`${tr('อัปโหลด')} ${sel.length} ${tr('หน้า')}`}
            </BusyButton>
          </div>
        </div>
      </div>
    </div>
  );
}
