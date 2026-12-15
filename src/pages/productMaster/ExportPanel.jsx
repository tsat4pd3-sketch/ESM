/* 📦 แผง Export ของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บสินค้า + สลับแท็บอยู่ที่ ProductMaster.jsx */
import { useState, useEffect } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { downloadCsvDoc, csvText } from '../../utils/csvDoc';
import { tr } from '../../utils/i18n';
import { btnPrimary } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ─── CSV download helper ─────────────────────────────────────── */
/* CSV = เอกสาร ⇒ ชื่อไฟล์ผ่านทะเบียน /doc-forms (06/10 · src/utils/csvDoc.js)
   ของกลางกัน formula injection ให้ด้วย (ของเดิมในไฟล์นี้ไม่ได้กัน) */
function downloadCsv(docKey, filename, headers, rows) {
  downloadCsvDoc(docKey, filename, csvText(headers, rows.map(r => headers.map(h => r[h] ?? ''))));
}

/* ═══════════════════════════════════════════════════════════════
   EXPORT PANEL
═══════════════════════════════════════════════════════════════ */
/* 📤 ทุกตารางของหน้านี้ export ได้ (user 22/09: "ใน export ควร export ได้ทุกตาราง")
   ทะเบียนเดียวที่นี่ = **ห้ามเพิ่มปุ่ม export รายตัวกระจายในโค้ด** เพิ่มแถวใน EXPORTS แถวเดียวจบ
   · `cols` ว่าง = ดึงทุกคอลัมน์ที่ตารางมี (อ่านจากคีย์ของแถวแรก) — ตารางเพิ่มคอลัมน์แล้วไม่ต้องตามแก้
   · ⚠️ `select('*')` ที่นี่ **ยอมได้เฉพาะตอนกดปุ่ม export** (กฎ egress ข้อ 11 ห้ามใน "จอรายการ") */
const EXPORTS = [
  { key: 'parts_master',     icon: '🗂', label: 'Material Master',  order: 'mat_no',
    cols: ['mat_no','part_name','part_no','uom','qty_per_pkg','supplier','note','material_cost','standard_cost','is_active'] },
  { key: 'bom_items',        icon: '📦', label: 'BOM',           order: 'product_id',
    cols: ['product_id','parent_mat','item_no','mat_no','part_name','part_no','qty_per_unit','uom','qty_per_pkg','op_no','storage_location','source_line','supplier','is_active'] },
  { key: 'dr_products',      icon: '🔩', label: 'Production Data',      order: 'mat_no',
    cols: ['mat_no','name','code','p_no','customer','line_name','process_type','cycle_time_sec','target_per_shift','pair_mat_no','posting_mode','lot_accumulate_threshold','is_operation','op_parent_mat','op_seq','is_active'] },
  { key: 'part_routings',    icon: '🔀', label: 'Routing',       order: 'mat_no',  cols: [] },
  { key: 'product_packaging', icon: '📦', label: 'Packaging',    order: 'product_id', cols: [] },
  { key: 'container_types',  icon: '🧺', label: 'ชนิดภาชนะ',     order: 'code',    cols: [] },
  { key: 'kanban_standards', icon: '🎴', label: 'Kanban Std',    order: 'mat_no',  cols: [] },
  { key: 'customers',        icon: '🏷️', label: 'ลูกค้า',        order: 'code',    cols: [] },
  { key: 'suppliers',        icon: '🏭', label: 'Supplier',      order: 'code',    cols: [] },
];

export function ExportPanel() {
  const [busy, setBusy] = useState('');
  const [counts, setCounts] = useState({});   // key → จำนวนแถว (null = ยังไม่มีตาราง/อ่านไม่ได้)
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(/-/g, '');

  /* นับแถวด้วย head+count — ไม่ดึงข้อมูลจริง (จอนี้เปิดบ่อย ห้ามโหลดทุกตารางมากองไว้) */
  useEffect(() => {
    let alive = true;
    (async () => {
      const out = {};
      for (const e of EXPORTS) {
        const { count, error } = await supabaseDR.from(e.key).select('*', { count: 'exact', head: true });
        out[e.key] = error ? null : (count ?? 0);
      }
      if (alive) setCounts(out);
    })();
    return () => { alive = false; };
  }, []);

  const run = async (e) => {
    setBusy(e.key);
    try {
      /* เพดาน 1000 แถว/คิวรี (กฎเหล็กข้อ 5) ⇒ ต้องไล่เป็นหน้า ไม่งั้นไฟล์ขาดแบบเงียบๆ */
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseDR.from(e.key).select('*').order(e.order).range(from, from + 999);
        if (error) { toast.error(`export ${e.label} ${tr("ไม่สำเร็จ")}: ${error.message}`); return; }
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      if (!rows.length) { toast.info(`${e.label} ${tr("ยังไม่มีข้อมูล")}`); return; }
      const headers = e.cols.length ? e.cols : Object.keys(rows[0]).filter(k => k !== 'id');
      downloadCsv('csv_product_master', `${e.key}_${today}`, headers, rows);
      toast.success(`⬇️ ${e.label} ${rows.length.toLocaleString()} ${tr("แถว")}`);
    } finally { setBusy(''); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>{tr('Export ข้อมูล')}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
          CSV {tr("มี BOM หน้าไฟล์ (Excel เปิดภาษาไทยไม่เพี้ยน) · เกิน 1,000 แถวระบบไล่ดึงเป็นหน้าให้เอง ไม่ขาดกลาง")}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12, alignContent: 'start' }}>
        {EXPORTS.map(e => {
          const n = counts[e.key];
          const missing = n === null;   // ตารางยังไม่มี/อ่านไม่ได้ — บอกตรงๆ ห้ามซ่อนปุ่ม
          return (
            <div key={e.key} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 14,
              display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}><Icon glyph={e.icon} size="1em" /> {tr(e.label)}</div>
              <div style={{ fontSize: 11, color: missing ? 'var(--amber)' : 'var(--muted)', fontFamily: 'monospace', flex: 1 }}>
                {e.key}{missing ? tr(" · ⚠️ อ่านไม่ได้") : n === undefined ? tr(" · กำลังนับ…") : ` · ${n.toLocaleString()} ${tr("แถว")}`}
              </div>
              <BusyButton bare onClick={() => run(e)} busy={busy === e.key} busyLabel={tr('กำลังดึง…')} disabled={!!busy || missing || !n}
                style={{ ...btnPrimary, width: '100%', textAlign: 'center', fontSize: 12,
                  opacity: (busy || missing || !n) ? 0.5 : 1, cursor: (busy || missing || !n) ? 'not-allowed' : 'pointer' }}>
                {tr('ดาวน์โหลด CSV')}
              </BusyButton>
            </div>
          );
        })}
      </div>
    </div>
  );
}
