/* ⏳ Store Raw › Issuing — "กำลังสะสม → จะต้องจ่ายเร็วๆ นี้" (2026-12-09 · คำสั่ง user)
   ดูอย่างเดียว · สูตร/กองที่พยากรณ์ไม่ได้อยู่ `utils/rawForecast.js` ที่เดียว (ห้ามคิดในหน้า)
   BOM ของพาร์ทลูก: ทะเบียนสินค้า (cache กลาง `loadProductsMaster`) → `bom_items` แบ่งก้อน `fetchByIds`
   🔴 อ่าน BOM ไม่ได้ = เขียน "ยังสรุปไม่ได้" ห้ามโชว์ลิสต์ว่าง (กฎความซื่อสัตย์ของจอ) */
import { useEffect, useMemo, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { loadProductsMaster } from '../utils/useProducts';
import { fetchByIds } from '../utils/fetchByIds';
import { buildRawForecast, isPurchasedAccMat } from '../utils/rawForecast';
import { tr } from '../utils/i18n';
import useIsMobile from '../utils/useIsMobile';

const SHOW = 8;
const key = (m) => String(m ?? '').trim().toUpperCase();

export default function RawForecastSection({ accumulator, lotSizeMap, fmt = (n) => n, q = '' }) {
  /* คีย์ string ของพาร์ทลูกที่ต้องอ่าน BOM (กฎ DB ข้อ 9 — ห้าม array ใน deps) */
  const childKey = useMemo(() => [...new Set((accumulator || [])
    .filter(r => Number(r?.pending_qty) > 0 && !isPurchasedAccMat(r?.child_mat_no))
    .map(r => key(r.child_mat_no)).filter(Boolean))].sort().join(','), [accumulator]);
  const [bom, setBom] = useState({ forKey: null, map: null, err: '' });
  const [all, setAll] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!childKey) { setBom({ forKey: '', map: {}, err: '' }); return undefined; }
    let alive = true;
    (async () => {
      try {
        const mats = new Set(childKey.split(','));
        const products = await loadProductsMaster();
        const matOfPid = {};
        for (const p of products || []) if (p?.is_active !== false && mats.has(key(p?.mat_no)) && p?.id != null) matOfPid[p.id] = key(p.mat_no);
        const r = await fetchByIds(Object.keys(matOfPid), (part) => supabaseDR.from('bom_items')
          .select('id, product_id, mat_no, part_name, qty_per_unit').eq('is_active', true).in('product_id', part));
        if (r.error || r.truncated) throw new Error(r.error || tr('BOM เยอะเกินเพดาน — โหลดได้ไม่ครบ'));
        const map = {};
        for (const b of r.rows) { const c = matOfPid[b.product_id]; if (c) (map[c] ||= []).push(b); }
        if (alive) setBom({ forKey: childKey, map, err: '' });
      } catch (e) {
        if (alive) setBom({ forKey: childKey, map: null, err: e?.message || String(e) });
      }
    })();
    return () => { alive = false; };
  }, [childKey]);

  const loading = bom.forKey !== childKey;
  const fc = useMemo(() => buildRawForecast({ accumulator, lotSizeMap: lotSizeMap || {}, bomByChild: loading ? null : bom.map }),
    [accumulator, lotSizeMap, bom.map, loading]);
  const ql = String(q || '').trim().toLowerCase();
  const items = ql ? fc.items.filter(i => [i.raw_mat_no, i.part_name, ...i.sources.map(s => s.child_mat_no)].some(v => String(v || '').toLowerCase().includes(ql))) : fc.items;
  const shown = all ? items : items.slice(0, SHOW);

  const notes = [
    fc.noLot > 0 && `${fc.noLot} ${tr('พาร์ทลูกยังไม่ตั้ง lot_size (สะสมไปไม่มีวันออกใบ)')}`,
    fc.noBom.length > 0 && `${fc.noBom.length} ${tr('พาร์ทลูกไม่มี BOM (ออกใบล็อตแต่ไม่มีใบเบิกวัตถุดิบ)')}`,
    fc.purchased > 0 && `${fc.purchased} ${tr('ของซื้อ 3xx/5xx กำลังสะสม → ไปเป็นใบสั่งซื้อ (Receiving)')}`,
  ].filter(Boolean);

  return (
    <section style={{ marginTop: 18, padding: '12px 14px', borderRadius: 10, border: '1px dashed var(--border2)', background: 'var(--bg2)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>⏳ {tr('กำลังสะสม → จะต้องจ่ายเร็วๆ นี้')}</div>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ดูอย่างเดียว · ใบเบิกจะออกเองเมื่อใบล็อตครบ (จำนวน = lot × BOM)')}</span>
      </div>
      {loading ? (
        <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '8px 0' }}>{tr('กำลังโหลด BOM ของพาร์ทลูก...')}</div>
      ) : fc.bomFailed ? (
        <div style={{ fontSize: 12.5, color: 'var(--amber)', padding: '8px 0' }}>⚠ {tr('ยังสรุปไม่ได้ — อ่าน BOM ไม่สำเร็จ')}{bom.err ? ` (${bom.err})` : ''}</div>
      ) : items.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '8px 0' }}>
          {fc.items.length === 0 ? tr('ไม่มีใบล็อตที่กำลังสะสม (ที่ตั้ง lot และมี BOM)') : `${tr('ไม่ตรงกับคำค้น')} "${q}"`}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 6 }}>
          {shown.map(it => (
            <div key={it.raw_mat_no} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(180px, 280px) minmax(90px, 130px) minmax(0, 1fr)', gap: 10, alignItems: 'start',
              padding: '8px 10px', borderRadius: 8, background: 'var(--card)', border: `1px solid ${it.ready ? 'var(--amber-line)' : 'var(--border)'}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{it.raw_mat_no}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.part_name || '—'}</div>
              </div>
              <div style={{ textAlign: isMobile ? 'left' : 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{fmt(it.qty)}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('รวมเมื่อครบทุกล็อต')}</div>
              </div>
              <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
                {it.sources.map(s => (
                  <div key={s.child_mat_no} style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700 }}>{s.child_mat_no}</span>
                    <span style={{ color: 'var(--muted)' }}>{fmt(s.pending)}/{fmt(s.lot)}</span>
                    <span style={{ fontWeight: 800, color: s.ready ? 'var(--amber)' : 'var(--blue)' }}>
                      {s.ready ? tr('ครบล็อตแล้ว') : `${Math.round(s.pct ?? 0)}%`}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>→ {tr('จ่าย')} {fmt(s.perLot)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {items.length > SHOW && (
            <button type="button" onClick={() => setAll(v => !v)}
              style={{ justifySelf: 'start', fontSize: 12, fontWeight: 700, color: 'var(--blue)', background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 0' }}>
              {all ? tr('ย่อ') : `${tr('ดูทั้งหมด')} (${items.length})`}
            </button>
          )}
        </div>
      )}
      {notes.length > 0 && !loading && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)', display: 'grid', gap: 2 }}>
          {notes.map(n => <div key={n}>· {n}</div>)}
        </div>
      )}
    </section>
  );
}
