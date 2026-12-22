/* ══ 🖼️ WfDashThumb — ภาพย่อผังการ์ดของแดชบอร์ด (หน้ารายการ · 2026-12-22 · user "แต่ละใบมีภาพย่อ · ผังการ์ดย่อด้านขวา") ══
   วาดจาก "ผังที่บันทึก" เท่านั้น — กล่องตามความกว้าง (12 ช่อง `cardSpan`) / สูง (`cardH`) จริง + ไอคอนชนิดกราฟ + ชื่อการ์ด
   · 🔴 ไม่โหลดข้อมูลของการ์ด (หน้ารายการเปิดเร็ว · ไม่กิน egress ตามจำนวนแดชบอร์ด) — ไม่มีตัวเลขจริงในภาพย่อ
   · หลายหน้า = วาดหน้าแรก + เขียนบอกว่ามีกี่หน้า · การ์ดเยอะเกินกรอบ = ตัดล่าง (เขียนบอกจำนวนการ์ดไว้ที่แถวอยู่แล้ว) */
import Icon from './Icon';
import { cardSpan, cardH, normSettings, cardsOfPage, activePage, GRID_COLS } from '../utils/wfDashLayout';
import { cardMeta } from '../utils/wfDash';
import { tr } from '../utils/i18n';

const CHART_GLYPH = { bar: '📊', pareto: '📊', pie: '📊', scatter: '📊', line: '📈', area: '📈', table: '📋', gauge: '📟', matrix: '📋', waterfall: '📊', hist: '📊', treemap: '🧱', box: '📦' };
/** ความสูงกล่องในภาพย่อ (px) — ตั้งสูงไว้ = ย่อ 1/8 · ไม่ตั้ง = ประมาณตามชนิด (ตัวเลข/ข้อความเตี้ย · กราฟสูง) */
function boxH(c) {
  const h = cardH(c);
  if (h) return Math.max(16, Math.min(60, Math.round(h / 8)));
  if (c?.type === 'text' || (c?.type === 'custom' && c.chart === 'kpi')) return 18;
  return 30;
}
function glyphOf(c) {
  if (c?.type === 'custom') return c.chart === 'kpi' ? null : CHART_GLYPH[c.chart] || '📊';
  return cardMeta(c?.type)?.icon || '📊';
}

export default function WfDashThumb({ cards = [], settings = null, width = 200 }) {
  const st = normSettings(settings);
  const pages = st.pages || [];
  const list = cardsOfPage(Array.isArray(cards) ? cards : [], pages, activePage(pages, ''));
  return (
    <div aria-hidden="true" style={{ width, maxWidth: '100%', boxSizing: 'border-box', padding: 5, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', position: 'relative' }}>
      {!list.length ? (
        <div style={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--muted)' }}>{tr('ยังไม่มีการ์ด')}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`, gap: 3, alignContent: 'start', maxHeight: 96, overflow: 'hidden' }}>
          {list.map(c => {
            const g = glyphOf(c);
            return (
              <div key={c.id} style={{ gridColumn: `span ${cardSpan(c)}`, height: boxH(c), minWidth: 0, borderRadius: 3, background: 'var(--bg3)', border: '1px solid var(--border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', overflow: 'hidden' }}>
                {g ? <Icon glyph={g} size={12} /> : <span style={{ fontSize: 11, fontWeight: 800, lineHeight: 1 }}>123</span>}
              </div>
            );
          })}
        </div>
      )}
      {pages.length > 1 && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{tr('หน้าแรกจาก')} {pages.length} {tr('หน้า')}</div>}
    </div>
  );
}
