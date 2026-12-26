/* 📊 แท็บ "ภาพรวม" ของกลุ่ม Production ในหน้า /products (2026-12-24 · คำสั่ง user · UI §6.73)
   *"หน้า Edit คือจัดการข้อมูล ห้ามมีแสดง สถานะ รวม คงเหลือ ขาด"* ⇒ ความครบ · ยอดผลิตสะสม · ขั้นตอน (OP)
   ที่ต้องแก้ ย้ายจากหน้าทะเบียนมาอยู่ที่นี่ที่เดียว · ดูอย่างเดียว ชิปความครบกดแล้วพาไปแท็บที่ต้องเติม */
import { useMemo } from 'react';
import StdOverview from '../../components/StdOverview';
import InfoMore from '../../components/InfoMore';
import RowFold from '../../components/RowFold';
import { RegTable, regTd, regTh } from '../../components/RegistryTable';
import { opDoubleCountRisk } from '../../utils/opLink';
import { toneVar } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';

const key = (m) => String(m || '').trim().toUpperCase();

/**
 * @param items        dr_products ทั้งหมด (ตัดปิดใช้งาน/rev เก่าเอง)
 * @param readyOf      (item) => ผล productReadiness
 * @param hasComponent (item) => ขั้นนี้มีสูตรของตัวเอง หรือมีสูตรในชื่ออื่น
 * @param qtyOf        (item) => { text, tone } ป้ายยอดผลิตสะสม
 * @param renderReady  (item, ready) => ชิปความครบ
 * @param onOpenBom    (item) => เปิดสูตรของขั้นที่ยังไม่ผูก component
 */
export default function ProductOverview({ items, bomRows, readyOf, hasComponent, qtyOf, renderReady, onOpenBom }) {
  /* 🔩 OP ที่ยอดถูกนับซ้ำจริง = ในสูตรของขั้นมีของที่มีใบผลิตของตัวเอง (เกณฑ์ 2026-09-16) */
  const riskOf = useMemo(() => {
    const counted = new Set(items.filter(i => i.is_active && !i.is_operation && i.mat_no).map(i => key(i.mat_no)));
    const bomOf = new Map();
    for (const b of bomRows) { if (!bomOf.has(b.product_id)) bomOf.set(b.product_id, []); bomOf.get(b.product_id).push(b.mat_no); }
    const out = new Map();
    items.filter(i => i.is_active).forEach(i => {
      const r = opDoubleCountRisk(i, bomOf.get(i.id) || [], (m) => counted.has(key(m)));
      if (r) out.set(i.id, r);
    });
    return out;
  }, [items, bomRows]);

  const rows = items.filter(i => i.is_active && !i.superseded_by).map(i => {
    const ready = readyOf(i);
    const risk = riskOf.get(i.id);
    const noComp = !!i.is_operation && !hasComponent(i);
    const todo = [
      risk ? `${tr('ยอดถูกนับซ้ำกับ')} ${risk.candidates.join(' / ')}` : null,
      noComp ? tr('ขั้นตอน (OP) ยังไม่ผูก component') : null,
    ].filter(Boolean).join(' · ');
    return { i, ready, noComp, todo, rank: todo ? 0 : ready.missingRequired.length ? 1 : ready.missing.length ? 2 : 3 };
  }).sort((a, b) => a.rank - b.rank || String(a.i.mat_no || '').localeCompare(String(b.i.mat_no || '')));

  const need = rows.filter(r => r.ready.missingRequired.length > 0).length;
  const wait = rows.filter(r => !r.ready.missingRequired.length && r.ready.missing.length > 0).length;
  const noComp = rows.filter(r => r.noComp).length;
  const unit = tr('รายการ');

  return (
    <StdOverview heading={<>{tr('ความครบและยอดผลิตรายสินค้า')} <InfoMore label={tr('ลำดับที่ต้องทำ')} size={11.5}>
      Material Master → BOM → Production → Routing → Packaging → Kanban · {tr('กดชิปความครบเพื่อไปเติมได้เลย')}
    </InfoMore></>} tiles={[
      { label: 'สินค้าที่ใช้งาน', value: rows.length, unit },
      { label: 'ข้อมูลครบ', value: rows.length - need - wait, unit },
      { label: 'ยังขาด (บังคับแล้ว)', value: need, unit, ...(need ? { tone: 'bad', note: tr('ต้องเติมข้อมูล') } : null) },
      { label: 'รอ Routing/Packaging', value: wait, unit, ...(wait ? { tone: 'warn', note: tr('อนาคตบังคับ') } : null) },
      { label: 'OP ที่ยอดถูกนับซ้ำ', value: riskOf.size, unit, ...(riskOf.size ? { tone: 'bad', note: tr('ใส่พาร์ทจริงของขั้นนี้') } : null) },
      { label: 'OP ที่ยังไม่ผูก component', value: noComp, unit, ...(noComp ? { tone: 'warn', note: tr('ตัดสต๊อกของเสียไม่ได้') } : null) },
    ]}>
      <RegTable sortable minWidth={980}>
        <thead><tr>
          <th style={regTh}>MAT</th><th style={regTh}>{tr('ชื่อพาร์ท')}</th><th style={regTh}>{tr('ไลน์')}</th>
          <th style={regTh}>{tr('ความครบ')}</th><th style={regTh}>{tr('ยอดผลิต')}</th><th style={regTh}>{tr('สิ่งที่ต้องทำ')}</th>
        </tr></thead>
        <tbody>
          <RowFold rows={rows} max={50} unit={unit} colSpan={6}>{({ i, ready, noComp, todo }) => {
            const q = qtyOf(i);
            return (
              <tr key={i.id}>
                <td style={{ ...regTd, fontFamily: 'monospace', fontWeight: 700 }}>{i.mat_no || '—'}</td>
                <td className="tbl-grow" style={regTd}>{i.name || '—'}</td>
                <td style={regTd}>{i.line_name || '—'}</td>
                <td style={regTd}>{renderReady(i, ready)}</td>
                <td style={{ ...regTd, color: toneVar(q.tone) }}>{q.text}</td>
                <td style={{ ...regTd, color: 'var(--amber)', fontWeight: 600 }}>{noComp && todo ? (
                  <button type="button" className="pg-btn" style={{ minHeight: 0, height: 22, padding: '0 8px', fontSize: 11.5 }}
                    data-tip={`${tr('ตั้ง component ของ')} ${i.mat_no}`} onClick={() => onOpenBom(i)}>{todo} →</button>
                ) : todo || <span style={{ color: 'var(--muted)', fontWeight: 400 }}>—</span>}</td>
              </tr>
            );
          }}</RowFold>
          {!rows.length && <tr><td colSpan={6} style={{ ...regTd, textAlign: 'center', color: 'var(--muted)', padding: 24 }}>{tr('ยังไม่มีสินค้าที่ใช้งาน')}</td></tr>}
        </tbody>
      </RegTable>
    </StdOverview>
  );
}
