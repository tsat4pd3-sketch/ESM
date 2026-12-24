/* 📦 แผง Packaging ของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บสินค้า + สลับแท็บอยู่ที่ ProductMaster.jsx */
import { useState, useCallback, useEffect, useMemo } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import useIsMobile from '../../utils/useIsMobile';
import { masterDeleteGuard } from '../../utils/masterRefs'; // ด่านนับปลายทางก่อนลบทะเบียนที่จับคู่ด้วยข้อความ — 2026-10-18
import SimpleMasterPanel from '../../components/SimpleMasterPanel';
import SupplierSelect from '../../components/SupplierSelect';
import { useContainerCategoriesState, containerCategoryOptions, invalidateContainerCategories } from '../../utils/useContainerCategories'; // 📦 ประเภทภาชนะ (05/11)
import { registryFailText } from '../../utils/useMasterRows.js';
import { checkWrite } from '../../utils/dbWrite';
import SearchInput from '../../components/SearchInput';
import { DeleteButton } from '../../components/IconButton';
import { tr } from '../../utils/i18n';
import { askConfirm } from '../../utils/askConfirm';
import { TD, TH, btnPrimary, btnSecondary, inputSt } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ─────────────────────────────────────────────────────────────────────────────
   PANEL: PACKAGING — master กล่อง/พาเลท + link ต่อ product (เบิกจาก Rack Center)
   ───────────────────────────────────────────────────────────────────────────── */
const EMPTY_PKG_LINK = { packaging_code: '', packaging_name: '', pcs_per_pkg: 1, note: '' };
/* ประเภทภาชนะมาจากทะเบียน DR `container_categories` (05/11 — เดิม hardcode PKG_CATEGORIES ที่นี่) */
const EMPTY_PKG_MASTER = { code: '', name: '', category: 'BOX', supplier: '' };
const cardSt = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 16 };

export function PackagingPanel({ canCreate, canEdit, mayDelete, fullName }) {
  const catState = useContainerCategoriesState();   // 📦 ทะเบียนประเภทภาชนะ (05/11)
  const isMobile = useIsMobile(); // ≤768px: two-pane ยุบเป็นคอลัมน์เดียว (desktop ไม่เปลี่ยน)
  const [products, setProducts]   = useState([]);
  const [selProduct, setSelProduct] = useState(null);
  const [links, setLinks]         = useState([]);
  const [counts, setCounts]       = useState({});
  const [masters, setMasters]     = useState([]);
  const [search, setSearch]       = useState('');
  const [loading, setLoading]     = useState(false);
  const [showLink, setShowLink]   = useState(false);
  const [editLink, setEditLink]   = useState(null);
  const [linkForm, setLinkForm]   = useState(EMPTY_PKG_LINK);
  const [showMaster, setShowMaster] = useState(false);
  const [masterForm, setMasterForm] = useState(EMPTY_PKG_MASTER);
  const [editMaster, setEditMaster] = useState(null);
  const [saving, setSaving]       = useState(false);

  const loadAll = useCallback(async () => {
    const [{ data: prods }, { data: lk }, { data: ms }] = await Promise.all([
      supabaseDR.from('dr_products').select('id, name, mat_no, line_name').eq('is_active', true).order('line_name').order('name'),
      supabaseDR.from('product_packaging').select('product_id').eq('is_active', true),
      supabaseDR.from('container_types').select('*').eq('is_active', true).order('code'),
    ]);
    setProducts(prods || []); setMasters(ms || []);
    const c = {}; (lk || []).forEach(r => { c[r.product_id] = (c[r.product_id] || 0) + 1; }); setCounts(c);
  }, []);
  const loadLinks = useCallback(async (pid) => {
    if (!pid) { setLinks([]); return; }
    setLoading(true);
    const { data } = await supabaseDR.from('product_packaging').select('*').eq('product_id', pid).eq('is_active', true).order('packaging_code');
    setLoading(false); setLinks(data || []);
  }, []);
  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => { loadLinks(selProduct?.id); }, [selProduct, loadLinks]);

  const openAddLink  = () => { setEditLink(null); setLinkForm(EMPTY_PKG_LINK); setShowLink(true); };
  const openEditLink = (it) => { setEditLink(it); setLinkForm({ packaging_code: it.packaging_code, packaging_name: it.packaging_name || '', pcs_per_pkg: it.pcs_per_pkg, note: it.note || '' }); setShowLink(true); };
  const saveLink = async () => {
    if (!linkForm.packaging_code) { toast.error(tr("เลือก packaging ก่อน")); return; }
    const pcs = parseInt(linkForm.pcs_per_pkg);
    if (!pcs || pcs < 1) { toast.error(tr("จำนวนชิ้น/บรรจุภัณฑ์ ต้อง ≥ 1")); return; }
    setSaving(true);
    const payload = { packaging_code: linkForm.packaging_code, packaging_name: linkForm.packaging_name || masters.find(m => m.code === linkForm.packaging_code)?.name || null, pcs_per_pkg: pcs, note: linkForm.note.trim() || null };
    const { error } = editLink
      ? await supabaseDR.from('product_packaging').update(payload).eq('id', editLink.id)
      : await supabaseDR.from('product_packaging').insert({ ...payload, product_id: selProduct.id, created_by: fullName });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(editLink ? tr("แก้ไขแล้ว") : tr("ผูก packaging แล้ว")); setShowLink(false); loadLinks(selProduct.id); loadAll();
  };
  /* 🔴 ปุ่มลบจริง ต้องอ่าน error + นับแถว (QC audit 06/10) — RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error
     เดิมทิ้งผลทั้งก้อน ⇒ กดลบแล้ว `loadLinks()` วาดแถวเดิมกลับมา โดยไม่มีอะไรบอกว่าทำไม
     ⇒ ผู้ใช้กดซ้ำ/คิดว่าจอค้าง (pattern ที่ถูก: SimpleMasterPanel.remove) */
  const delLink = async (it) => {
    if (!await askConfirm(`${tr("ลบ")} ${it.packaging_code} ${tr("ออกจาก product นี้")}?`)) return;
    const res = await supabaseDR.from('product_packaging').update({ is_active: false }).eq('id', it.id).select('id');
    if (!checkWrite(res, tr("ลบบรรจุภัณฑ์ออกจากสินค้า"))) return;
    if (!(res.data || []).length) { toast.error(tr("ลบไม่สำเร็จ (0 แถว) — สิทธิ์เขียนไม่พอ")); return; }
    toast.success(tr("ลบแล้ว"));
    loadLinks(selProduct.id); loadAll();
  };

  const saveMaster = async () => {
    if (!masterForm.code.trim() || !masterForm.name.trim()) { toast.error(tr("กรอก code + ชื่อ")); return; }
    // 📦 ประเภทบังคับเลือกจากทะเบียน (user 05/11)
    if (!String(masterForm.category || '').trim()) { toast.error(tr("เลือกประเภทภาชนะ")); return; }
    setSaving(true);
    const payload = { code: masterForm.code.trim().toUpperCase(), name: masterForm.name.trim(), category: masterForm.category || null, supplier: (masterForm.supplier || '').trim() || null };
    const { error } = editMaster
      ? await supabaseDR.from('container_types').update(payload).eq('id', editMaster.id)
      : await supabaseDR.from('container_types').insert({ ...payload, is_active: true });
    setSaving(false);
    if (error) { toast.error(error.code === '23505' ? `code ${payload.code} ${tr("ซ้ำ")}` : error.message); return; }
    toast.success(tr("บันทึกภาชนะแล้ว")); setMasterForm(EMPTY_PKG_MASTER); setEditMaster(null); loadAll();
  };
  const delMaster = async (m) => {
    if (!await askConfirm(`${tr("ลบ")} ${m.code}?`)) return;
    const res = await supabaseDR.from('container_types').update({ is_active: false }).eq('id', m.id).select('id');
    if (!checkWrite(res, tr("ปิดใช้งานภาชนะ"))) return;
    if (!(res.data || []).length) { toast.error(tr("ลบไม่สำเร็จ (0 แถว) — สิทธิ์เขียนไม่พอ")); return; }
    toast.success(tr("ลบแล้ว"));
    loadAll();
  };

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); if (!q) return products; return products.filter(p => (p.name || '').toLowerCase().includes(q) || (p.mat_no || '').toLowerCase().includes(q) || (p.line_name || '').toLowerCase().includes(q)); }, [products, search]);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 'clamp(16px,2vw,20px)', fontWeight: 900, fontFamily: 'var(--font-display)', color: 'var(--text)' }}>Packaging</h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>{tr('ผูกภาชนะกับ product · พอ FG ผลิต → ยิงใบเบิกภาชนะไป Rack Center อัตโนมัติ · ใช้ฐานภาชนะเดียวกับ Rack Center')}</p>
        </div>
        {canEdit && <button onClick={() => setShowMaster(true)} style={{ ...btnSecondary }}>{tr('จัดการภาชนะ (Container Types) (')}{masters.length})</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(240px, 320px) 1fr', gap: 16, alignItems: 'start' }}>
        {/* product list */}
        <div style={{ ...cardSt, padding: 12 }}>
          <SearchInput value={search} onChange={setSearch} fields="product" />
          <div style={{ marginTop: 10, maxHeight: '70vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filtered.map(p => {
              const active = selProduct?.id === p.id; const n = counts[p.id] || 0;
              return (
                <div key={p.id} onClick={() => setSelProduct(p)} style={{ padding: '10px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: active ? 'rgba(61,214,92,0.1)' : 'var(--bg2)', border: `1px solid ${active ? 'rgba(61,214,92,0.4)' : 'var(--border)'}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: active ? 'var(--accent)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 'var(--r-md)', flexShrink: 0, background: n > 0 ? 'rgba(61,214,92,0.15)' : 'rgba(255,255,255,0.06)', color: n > 0 ? 'var(--accent)' : 'var(--muted)' }}>{n > 0 ? `${n} pkg` : tr("ยังไม่ผูก")}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{[p.mat_no, p.line_name].filter(Boolean).join(' · ')}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* links */}
        <div style={cardSt}>
          {!selProduct ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>{tr('← เลือก product เพื่อผูก packaging')}</div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>{selProduct.name}</div>
                {canCreate && <button onClick={openAddLink} style={{ ...btnPrimary }}>{tr('+ ผูก Packaging')}</button>}
              </div>
              {loading ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด...')}</div>
                : links.length === 0 ? <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13, background: 'var(--bg2-surf)', borderRadius: 'var(--r-md)', border: '1px dashed var(--border)' }}>{tr('ยังไม่ผูก packaging')}{canCreate && tr(" — กด \"+ ผูก Packaging\"")}</div>
                : (
                  <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr style={{ background: 'var(--bg2)' }}><TH>Code</TH><TH>{tr('ชื่อ')}</TH><TH w={140}>{tr('ชิ้น/บรรจุภัณฑ์')}</TH><TH>{tr('หมายเหตุ')}</TH>{(canEdit || mayDelete) && <TH w={90}> </TH>}</tr></thead>
                    <tbody>
                      {links.map(it => (
                        <tr key={it.id}>
                          <TD style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--amber)' }}>{it.packaging_code}</TD>
                          <TD>{it.packaging_name || '—'}</TD>
                          <TD style={{ fontWeight: 800, color: 'var(--accent)' }}>{it.pcs_per_pkg}</TD>
                          <TD style={{ color: 'var(--muted)', fontSize: 12 }}>{it.note || '—'}</TD>
                          {(canEdit || mayDelete) && <TD><div style={{ display: 'flex', gap: 6 }}>
                            {canEdit && <button type="button" className="pg-btn sm" onClick={() => openEditLink(it)}><Icon glyph="✏️" size="1em" /></button>}
                            {mayDelete && <DeleteButton onClick={() => delLink(it)} title={tr('ลบ')} />}
                          </div></TD>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
            </>
          )}
        </div>
      </div>

      {/* link modal */}
      {showLink && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(420px,100%)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 16, fontFamily: 'var(--font-display)' }}>{editLink ? <><Icon glyph="✏️" size="1em" /> {tr("แก้ไข")}</> : <><Icon glyph="➕" size="1em" /> {tr("ผูก")}</>} Packaging</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('ภาชนะ *')}</label>
                <select style={inputSt} value={linkForm.packaging_code} disabled={!!editLink}
                  onChange={e => { const m = masters.find(x => x.code === e.target.value); setLinkForm(f => ({ ...f, packaging_code: e.target.value, packaging_name: m?.name || '' })); }}>
                  <option value="">{tr('— เลือกภาชนะ (Container Types) —')}</option>
                  {masters.map(m => <option key={m.id} value={m.code}>{m.code} · {m.name}{m.category ? ` (${m.category})` : ''}</option>)}
                </select>
                {masters.length === 0 && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>{tr("ยังไม่มีภาชนะ — กด \"จัดการภาชนะ\" เพิ่มก่อน")}</div>}
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('จำนวนชิ้น FG ต่อ 1 บรรจุภัณฑ์ *')}</label>
                <input type="number" min="1" step="1" style={{ ...inputSt, textAlign: 'center', fontWeight: 900, fontSize: 16 }} value={linkForm.pcs_per_pkg} onChange={e => setLinkForm(f => ({ ...f, pcs_per_pkg: e.target.value }))} />
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{tr("เช่น 100 = 1 กล่องใส่ได้ 100 ชิ้น → ผลิต 200 ชิ้น เบิก 2 กล่อง")}</div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('หมายเหตุ')}</label>
                <input style={inputSt} value={linkForm.note} onChange={e => setLinkForm(f => ({ ...f, note: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button onClick={() => setShowLink(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={saveLink} busy={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{tr('บันทึก')}</BusyButton>
            </div>
          </div>
        </div>
      )}

      {/* master manager modal — ภาชนะ (container_types) ฐานเดียวกับ Rack Center */}
      {showMaster && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(760px,100%)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 4, fontFamily: 'var(--font-display)' }}>{tr('ภาชนะ (Container Types)')}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 12 }}>{tr('ฐานข้อมูลเดียวกับที่ Rack Center ใช้')}</div>
            {canEdit && (
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr 1fr auto', gap: 8, alignItems: 'end', marginBottom: 14 }}>
                <div><label style={{ fontSize: 11, color: 'var(--muted)' }}>Code *</label><input style={inputSt} value={masterForm.code} onChange={e => setMasterForm(f => ({ ...f, code: e.target.value }))} placeholder="BOX-A" /></div>
                <div><label style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ชื่อ *')}</label><input style={inputSt} value={masterForm.name} onChange={e => setMasterForm(f => ({ ...f, name: e.target.value }))} /></div>
                <div><label style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ประเภท')}</label>
                  {/* ทะเบียน `container_categories` — บังคับเลือก (user 05/11) · เพิ่มประเภทใหม่ได้ที่แผงด้านล่าง
                      ค่าเดิมนอกทะเบียนโชว์เป็น "ค่าเดิม" ไม่ถูกเปลี่ยนเงียบๆ */}
                  <select style={inputSt} value={masterForm.category || ''} onChange={e => setMasterForm(f => ({ ...f, category: e.target.value }))}>
                    {!masterForm.category && <option value="">{tr('— เลือก —')}</option>}
                    {containerCategoryOptions(catState.rows, masterForm.category).map(o => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
                  </select>
                  {catState.failed && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 3 }}>{registryFailText(tr("ทะเบียนประเภทภาชนะ"), catState.stale)}</div>}</div>
                <div><label style={{ fontSize: 11, color: 'var(--muted)' }}>Supplier</label>
                  {/* 2026-09-08: ทะเบียน suppliers — ผู้ขายบรรจุภัณฑ์อยู่ชนิด "อื่นๆ"/ชิ้นส่วน · พิมพ์เองได้ */}
                  <SupplierSelect value={masterForm.supplier || ''} kinds={['other', 'parts']}
                    onChange={r => setMasterForm(f => ({ ...f, supplier: r.supplier }))} inputStyle={inputSt} /></div>
                <BusyButton bare onClick={saveMaster} busy={saving} style={{ ...btnPrimary, padding: '8px 14px' }}>{editMaster ? <><Icon glyph="💾" size="1em" /></> : '+'}</BusyButton>
              </div>
            )}
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ background: 'var(--bg2)' }}><TH>Code</TH><TH>{tr('ชื่อ')}</TH><TH>{tr('ประเภท')}</TH><TH>Supplier</TH>{canEdit && <TH w={80}> </TH>}</tr></thead>
              <tbody>
                {masters.length === 0 && <tr><td colSpan={canEdit ? 5 : 4} style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีภาชนะ')}</td></tr>}
                {masters.map(m => (
                  <tr key={m.id}>
                    <TD style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--amber)' }}>{m.code}</TD>
                    <TD>{m.name}</TD><TD style={{ color: 'var(--muted)' }}>{m.category || '—'}</TD>
                    <TD style={{ color: 'var(--muted)' }}>{m.supplier || '—'}</TD>
                    {canEdit && <TD><div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="pg-btn sm" onClick={() => { setEditMaster(m); setMasterForm({ code: m.code, name: m.name, category: m.category || '', supplier: m.supplier || '' }); }}><Icon glyph="✏️" size="1em" /></button>
                      <DeleteButton onClick={() => delMaster(m)} title={tr('ลบ')} />
                    </div></TD>}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* 📦 ทะเบียนประเภทภาชนะ (05/11) — container_types.category เก็บ code นี้ */}
            <div style={{ marginTop: 16 }}>
              <SimpleMasterPanel client={supabaseDR} table="container_categories" keyCol="code" canManage={canEdit}
                onBeforeDelete={masterDeleteGuard(supabaseDR, 'container_categories')}
                stampCol="updated_by_name" stampName={fullName} onChanged={invalidateContainerCategories}
                title={tr('ประเภทภาชนะ')} maxHeight={220}
                help={tr('ตัวเลือกช่อง \'ประเภท\' ด้านบน — รหัสตัวพิมพ์ใหญ่ (เช่น BOX, RACK)')}
                fields={[
                  { key: 'name', label: tr("ชื่อประเภท"), required: true },
                  { key: 'note', label: tr("หมายเหตุ") },
                ]} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button onClick={() => { setShowMaster(false); setEditMaster(null); setMasterForm(EMPTY_PKG_MASTER); }} style={btnSecondary}>{tr('ปิด')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
