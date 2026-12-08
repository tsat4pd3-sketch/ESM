/* ══ 🔎 Breakdown — ตาราง "ตัวเลขบนแผ่นนี้มาจากอะไร" ใน popup ของบอร์ด SQDCM (2026-12-08 · คำสั่ง user)
   user: *"กดเจาะเข้าไปดูต่อได้มั้ยว่า ข้อมูลอะไรที่มาทำกราฟ เช่นบอกว่าของเสียกี่บาทแต่ไม่รู้ว่าอะไรเสียบ้าง"*
   · วาดจากผล `utils/obeyaBreakdown.js` (pure) — ไฟล์นี้ไม่คิดเลขเอง
   · อยู่ **ใต้กราฟใน popup เท่านั้น** (แผ่นในกริดไม่เปลี่ยน · กฎ 25/11 "ความสูงกราฟต้องเท่ากันทุกการ์ด")
   · แท็บกลุ่ม = `<Segmented size="sm">` ของกลาง · แถว = ป้าย · แถบสัดส่วน · ค่า+หน่วย · ข้อความประกอบ · top 10 แล้ว "ดูทั้งหมด (N)"
   · 🔴 กลุ่ม "(ไม่ระบุ)" ไม่ซ่อน + เขียน "ชี้เป้าไม่ได้ X%" (กฎ CLAUDE.md "อื่นๆ/ไม่ระบุ ห้ามขึ้นอันดับ 1" — ไม่ตัดออก แต่ต้องบอก)
   · ฟอนต์ขั้นต่ำ 11px (จอ TV) · สีผ่าน token เท่านั้น */
import { useState, useMemo } from 'react';
import Segmented from './Segmented';
import { tr } from '../utils/i18n';
import { UNKNOWN } from '../utils/obeyaBreakdown';

const SHOWN = 10;
const fmt = (v, unit) => {
  if (v == null) return '—';
  const n = Number(v);
  if (unit === '%') return `${Math.round(n * 10) / 10}%`;
  return `${Math.round(n).toLocaleString()}${unit ? ` ${tr(unit)}` : ''}`;
};

export default function Breakdown({ k = 1, groups = [], title = null, empty = null }) {
  const fs = (n) => Math.max(11, Math.round(n * k));
  const list = useMemo(() => (groups || []).filter(g => g && (g.rows?.length || g.note)), [groups]);
  const [sel, setSel] = useState(null);
  const [all, setAll] = useState(false);
  const active = list.find(g => g.key === sel) || list[0] || null;
  if (!active) {
    return <div style={{ fontSize: fs(11), color: 'var(--muted)', padding: '6px 8px' }}>{empty || tr('ไม่มีข้อมูลให้เจาะในช่วงนี้')}</div>;
  }
  const rows = active.rows || [];
  const shown = all ? rows : rows.slice(0, SHOWN);
  const max = rows.reduce((m, r) => Math.max(m, Math.abs(Number(r.value) || 0)), 0);
  const barColor = active.kind === 'opp' ? 'var(--amber)' : active.kind === 'cash' ? 'var(--purple)' : 'var(--accent)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
        <span style={{ fontSize: fs(11.5), fontWeight: 800, color: 'var(--text2)' }}>🔎 {title || tr('ตัวเลขนี้มาจากอะไร')}</span>
        {list.length > 1 && (
          <Segmented size="sm" value={active.key} onChange={(v) => { setSel(v); setAll(false); }}
            options={list.map(g => ({ value: g.key, label: tr(g.title) }))} label={tr('เลือกมุมมอง')} />
        )}
      </div>
      <div style={{ fontSize: fs(10.5), color: 'var(--muted)', flexShrink: 0, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {list.length === 1 && <span>{tr(active.title)}</span>}
        {active.total != null && <span>{tr('รวม')} <b style={{ color: 'var(--text)' }}>{fmt(active.total, active.unit)}</b> · {rows.length} {tr('รายการ')}</span>}
        {active.unknownPct > 0 && <span style={{ color: 'var(--amber)' }}>{tr('ชี้เป้าไม่ได้')} {active.unknownPct}% ({UNKNOWN})</span>}
        {active.note && <span style={{ color: 'var(--amber)' }}>⚠ {tr(active.note)}</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {!rows.length ? (
          <div style={{ fontSize: fs(11), color: 'var(--muted)', padding: '4px 0' }}>{tr('ไม่มีรายการในมุมมองนี้')}</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
            <tbody>
              {shown.map((r, i) => {
                const w = max > 0 ? Math.max(2, Math.round((Math.abs(Number(r.value) || 0) / max) * 100)) : 0;
                const unknown = r.label === UNKNOWN;
                return (
                  <tr key={`${r.label}|${i}`} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '3px 6px 3px 0', width: 22, color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap' }}>{i + 1}</td>
                    <td title={r.label} style={{ padding: '3px 6px 3px 0', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      fontWeight: 600, color: unknown ? 'var(--amber)' : 'var(--text)' }}>{unknown ? tr(UNKNOWN) : r.label}</td>
                    <td style={{ padding: '3px 6px', width: '34%' }}>
                      {active.unit !== '%' && (
                        <div style={{ height: Math.max(6, Math.round(7 * k)), borderRadius: 'var(--r-xs)', background: 'var(--bg3)', overflow: 'hidden' }}>
                          <div style={{ width: `${w}%`, height: '100%', background: barColor, opacity: unknown ? 0.5 : 0.85 }} />
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '3px 0 3px 6px', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 800, color: 'var(--text)' }}>{fmt(r.value, active.unit)}</td>
                    <td style={{ padding: '3px 0 3px 8px', textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--muted)' }}>
                      {r.pct != null ? `${r.pct}%` : ''}{r.sub ? `${r.pct != null ? ' · ' : ''}${r.sub}` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.length > SHOWN && (
          <button type="button" onClick={() => setAll(a => !a)} style={{
            marginTop: 4, fontSize: fs(10.5), fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', cursor: 'pointer',
            background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)',
          }}>{all ? tr('▴ ย่อ') : `${tr('ดูทั้งหมด')} (${rows.length})`}</button>
        )}
      </div>
    </div>
  );
}

/** ใบใน popup = กราฟ (บน · สูงคงที่ ~52%) + ตารางเจาะ (ล่าง · เลื่อนได้) — แผ่นในกริดยังเป็นกราฟล้วนเหมือนเดิม
 *  ใช้เป็น children ของ <Sheet>: `{drillBody(chart, groups)}` ⇒ (k, cw, zoomedCopy) => node */
export function DrillBody({ k = 1, chart, groups, title, empty }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ flex: '0 0 52%', minHeight: 0 }}>{chart}</div>
      <div style={{ flex: 1, minHeight: 0, marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
        <Breakdown k={k} groups={groups} title={title} empty={empty} />
      </div>
    </div>
  );
}
export const drillBody = (chart, groups, opt = {}) => (k, cw, zoomedCopy) =>
  (zoomedCopy ? <DrillBody k={k} chart={chart} groups={groups} {...opt} /> : chart);
