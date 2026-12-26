/* 📦 แผง Kanban Std ของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บสินค้า + สลับแท็บอยู่ที่ ProductMaster.jsx */
import { useState, useCallback, useEffect, useMemo } from 'react';
import SortTable from '../../components/SortTable';
import { supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import MatLabel from '../../components/MatLabel';
import { tr, dateLocale } from '../../utils/i18n';
import { btnPrimary, btnSecondary, inputSt } from './shared';
import BusyButton from '../../components/BusyButton';
import useRowPick from '../../components/RowPick';
import { usePageTools } from '../../components/Page';
import SearchInput from '../../components/SearchInput';

/* ─────────────────────────────────────────────────────────────────────────────
   PANEL: KANBAN STD
   ใช้ parts_master เป็นแหล่งข้อมูลเดียวสำหรับ UOM (ไม่เก็บ uom ซ้ำใน kanban_standards)
   qty_per_kanban เริ่มต้น = parts_master.qty_per_pkg (1 ใบ Kanban = 1 packaging)
   ───────────────────────────────────────────────────────────────────────────── */
const EMPTY_KBS = { mat_no: '', qty_per_kanban: '', min_qty: '', max_qty: '', lot_size: '' };

export function KanbanStdPanel({ canEdit, fullName }) {
  const [parts,     setParts]     = useState([]);
  const [standards, setStandards] = useState([]);
  const [search,    setSearch]    = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form,      setForm]      = useState(EMPTY_KBS);
  const [saving,    setSaving]    = useState(false);

  const load = useCallback(async () => {
    const [{ data: pm }, { data: ks }] = await Promise.all([
      supabaseDR.from('parts_master').select('mat_no, part_name, uom, qty_per_pkg, supplier').eq('is_active', true).order('mat_no'),
      supabaseDR.from('kanban_standards').select('*').eq('is_active', true),
    ]);
    setParts(pm || []);
    setStandards(ks || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const merged = useMemo(() => {
    const ksMap = {};
    standards.forEach(s => { ksMap[s.mat_no] = s; });
    return parts.map(p => ({ ...p, ks: ksMap[p.mat_no] || null }));
  }, [parts, standards]);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return merged;
    return merged.filter(r => r.mat_no.includes(q) || (r.part_name || '').toUpperCase().includes(q) || (r.supplier || '').toUpperCase().includes(q));
  }, [merged, search]);

  const openEdit = (row) => {
    setForm({
      mat_no: row.mat_no,
      qty_per_kanban: row.ks ? String(row.ks.qty_per_kanban) : (row.qty_per_pkg != null ? String(row.qty_per_pkg) : ''),
      min_qty: row.ks?.min_qty != null ? String(row.ks.min_qty) : '',
      max_qty: row.ks?.max_qty != null ? String(row.ks.max_qty) : '',
      lot_size: row.ks?.lot_size != null ? String(row.ks.lot_size) : '',
    });
    setShowModal(true);
  };

  const pick = useRowPick(filtered, r => r.mat_no);
  usePageTools(canEdit ? [pick.tool('edit', openEdit)].filter(Boolean) : null);
  const rowBtn = canEdit && !pick.on;

  const handleSave = async () => {
    if (!form.mat_no.trim()) { toast.error(tr("กรอก Mat No.")); return; }
    const qty = parseFloat(form.qty_per_kanban);
    if (!qty || qty <= 0) { toast.error(tr("กรอก Qty/Kanban ให้ถูกต้อง")); return; }
    const minQ = form.min_qty === '' ? null : parseInt(form.min_qty);
    const maxQ = form.max_qty === '' ? null : parseInt(form.max_qty);
    if (minQ != null && maxQ != null && maxQ < minQ) { toast.error(tr("Max ต้อง ≥ Min")); return; }
    setSaving(true);
    const { error } = await supabaseDR.from('kanban_standards').upsert({
      mat_no: form.mat_no.trim().toUpperCase(),
      qty_per_kanban: qty,
      min_qty: minQ,
      max_qty: maxQ,
      lot_size: form.lot_size === '' ? null : parseInt(form.lot_size),
      is_active: true,
      updated_by: fullName,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'mat_no' });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("บันทึก Kanban Std แล้ว"));
    setShowModal(false);
    load();
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 'clamp(16px,2vw,20px)', fontWeight: 900, fontFamily: 'var(--font-display)', color: 'var(--text)' }}>
            {tr('Kanban Std — มาตรฐาน Qty/Kanban รายพาร์ท')}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            UOM {tr("และข้อมูลพาร์ทดึงจาก Material Master โดยตรง (ไม่เก็บซ้ำ) · Qty/Kanban ตั้งต้นจาก Qty/Pkg (1 ใบ")} Kanban = 1 packaging)
          </p>
        </div>
        <SearchInput value={search} onChange={setSearch} fields="Mat No. / Part Name" grow={false} style={{ width: 220 }} />
      </div>

      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 0, overflow: 'hidden' }}>
        <div className="table-sticky" style={{ overflowX: 'auto' }}>
          <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg2)' }}>
                {/* ยุบ "Part Name + Mat No." เป็นคอลัมน์เดียว — <MatLabel> ให้ครบ Part No./ชื่อ/MAT (30/09) */}
                {[tr("ชิ้นงาน"), 'Supplier', 'UOM', 'Qty/Pkg', 'Qty/Kanban', 'Min', 'Max', 'Lot size', tr("อัปเดต")].map(h => (
                  <th key={h} style={{ padding: '9px 14px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left', whiteSpace: 'nowrap', textTransform: 'uppercase' }}>{tr(h)}</th>
                ))}
                {rowBtn && <th style={{ padding: '9px 14px', width: 80 }}></th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={rowBtn ? 10 : 9} style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่พบข้อมูล — เพิ่มพาร์ทใน Material Master ก่อน')}</td></tr>
              )}
              {filtered.map(row => {
                // ⚠️ ต้องเช็ค qty_per_kanban ด้วย — แถวที่ค่าว่างเทียบไม่ได้ (Number(undefined)=NaN ขึ้น ⚠️ มั่ว)
                const mismatch = row.ks && row.ks.qty_per_kanban != null && row.qty_per_pkg != null
                  && Number(row.ks.qty_per_kanban) !== Number(row.qty_per_pkg);
                return (
                  <tr key={row.mat_no} {...pick.row(row, canEdit ? openEdit : undefined)} style={{ opacity: row.ks ? 1 : 0.55 }}>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', maxWidth: 340 }}>
                      <MatLabel mat={row.mat_no} name={row.part_name} size={13} />
                    </td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text2)' }}>{row.supplier || '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--muted)' }}>{row.uom || '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 13, color: 'var(--text2)' }}>{row.qty_per_pkg != null ? row.qty_per_pkg.toLocaleString() : '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontWeight: 900, fontSize: 15, color: mismatch ? 'var(--amber)' : row.ks ? 'var(--accent)' : 'var(--muted)' }}>
                      {/* ⚠️ `kanban_standards.qty_per_kanban` เป็น nullable (default 0 แต่ไม่ NOT NULL)
                          แถวเดียวที่เป็น null เคยทำให้ทั้งแท็บพัง (undefined.toLocaleString) — guard เหมือนเซลล์อื่นในแถว */}
                      {row.ks?.qty_per_kanban != null ? row.ks.qty_per_kanban.toLocaleString() : '—'}
                      {mismatch && <span title={tr('ไม่ตรงกับ Qty/Pkg ใน Material Master')} style={{ marginLeft: 4 }}>⚠️</span>}
                    </td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 13, color: row.ks?.min_qty != null ? 'var(--text2)' : 'var(--muted)' }}>{row.ks?.min_qty != null ? row.ks.min_qty.toLocaleString() : '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 13, color: row.ks?.max_qty != null ? 'var(--text2)' : 'var(--muted)' }}>{row.ks?.max_qty != null ? row.ks.max_qty.toLocaleString() : '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 13, fontWeight: 700, color: row.ks?.lot_size != null ? '#7c3aed' : 'var(--muted)' }}>{row.ks?.lot_size != null ? row.ks.lot_size.toLocaleString() : '—'}</td>
                    <td style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--muted)' }}>
                      {row.ks ? (
                        <span title={row.ks.updated_by || ''}>
                          {row.ks.updated_at ? new Date(row.ks.updated_at).toLocaleDateString(dateLocale()) : '—'}
                          {row.ks.updated_by ? <span style={{ display: 'block', fontSize: 11 }}>{row.ks.updated_by}</span> : null}
                        </span>
                      ) : '—'}
                    </td>
                    {rowBtn && (
                      <td style={{ padding: '8px 14px', borderTop: '1px solid var(--border)' }}>
                        <button type="button" className="pg-btn sm" onClick={() => openEdit(row)}
                         >
                          {tr('แก้ไข')}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </SortTable>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(420px,100%)', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 16, fontFamily: 'var(--font-display)' }}>
              {tr("แก้ไข")} Kanban Std — {form.mat_no}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Qty / Kanban *</label>
                <input type="number" min="1" step="1"
                  style={{ ...inputSt, fontSize: 18, fontWeight: 900, textAlign: 'center' }}
                  value={form.qty_per_kanban}
                  onChange={e => setForm(f => ({ ...f, qty_per_kanban: e.target.value }))}
                  placeholder="0"
                  autoFocus
                />
              </div>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Min (สต็อกขั้นต่ำสโตร์)')}</label>
                  <input type="number" min="0" step="1" style={{ ...inputSt, textAlign: 'center', fontWeight: 700 }}
                    value={form.min_qty} onChange={e => setForm(f => ({ ...f, min_qty: e.target.value }))} placeholder={tr('เว้นว่าง = ไม่คุม')} />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Max (เติมขึ้นถึง)')}</label>
                  <input type="number" min="0" step="1" style={{ ...inputSt, textAlign: 'center', fontWeight: 700 }}
                    value={form.max_qty} onChange={e => setForm(f => ({ ...f, max_qty: e.target.value }))} placeholder={tr('เว้นว่าง = ไม่คุม')} />
                </div>
              </div>
              <div>
                {/* ⚠️ ข้อความเดิม "เว้นว่าง = ไม่สะสมเป็นล็อต" บอกตรงข้ามกับที่ระบบทำจริง
                    เว้นว่าง = ทริกเกอร์ `continue` ข้ามพาร์ทนี้ → demand สะสมใน accumulator เรื่อยๆ
                    แต่ไม่มีวันกลายเป็นใบสั่ง (ข้อมูลจริง 2026-08: 44 พาร์ท 1.3 ล้านชิ้นค้างแบบนี้)
                    พาร์ทพิเศษที่ "ผลิตตามสั่ง ไม่รอสะสม" → ใส่ 1 (lot-for-lot) ไม่ใช่เว้นว่าง */}
                <label style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', display: 'block', marginBottom: 4 }}>
                  {tr('Lot size — สะสม demand ครบเท่านี้ (')}<strong>{tr('ชิ้น')}</strong>{tr(') → ยิงใบสั่งผลิต + ใบเบิกวัตถุดิบอัตโนมัติ')}
                </label>
                <input type="number" min="1" step="1" style={{ ...inputSt, textAlign: 'center', fontWeight: 900, fontSize: 16 }}
                  value={form.lot_size} onChange={e => setForm(f => ({ ...f, lot_size: e.target.value }))} placeholder={tr('พาร์ทพิเศษ/ผลิตตามสั่ง → ใส่ 1')} />
                <div style={{ fontSize: 11, lineHeight: 1.6, marginTop: 4, color: 'var(--muted)' }}>
                  <b style={{ color: 'var(--text)' }}>1</b> = {tr("ผลิตตามที่สั่ง ไม่ต้องรอสะสมล็อต (lot-for-lot — ใช้กับพาร์ทพิเศษที่ไม่มีขนาดล็อตประจำ")})
                </div>
                {!String(form.lot_size || '').trim() && (
                  <div style={{ fontSize: 11, lineHeight: 1.6, marginTop: 5, color: 'var(--amber)', background: 'var(--amber)14', border: '1px solid var(--amber)44', borderRadius: 'var(--r-md)', padding: '6px 8px' }}>
                    ⚠️ <b>{tr("เว้นว่าง = ความต้องการค้างถาวร")}</b> {tr('— ระบบจะสะสม demand ของพาร์ทนี้ไปเรื่อยๆ แต่')}<b>{tr('ไม่มีวันออกใบสั่ง')}</b>
                    <div style={{ opacity: 0.85, marginTop: 2 }}>{tr('ถ้าเป็นพาร์ทที่ผลิตตามสั่ง ให้ใส่')} <b>1</b> {tr('· จุดที่ค้างอยู่ตอนนี้ดูได้ที่หน้า สายธารความต้องการ')}</div>
                  </div>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                UOM: <strong style={{ color: 'var(--text)' }}>{parts.find(p => p.mat_no === form.mat_no)?.uom || '—'}</strong> ({tr("จาก Material Master) · Min-Max คุมการเติมที่สโตร์ (ชิ้น) · Lot size = เกณฑ์ยิงใบสั่งผลิตพาร์ทย่อย (ชิ้น")})
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
              <button onClick={() => setShowModal(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={handleSave} busy={saving} style={{ ...btnPrimary, background: '#7c3aed', opacity: saving ? 0.6 : 1 }}>
                {tr('บันทึก')}
              </BusyButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
