/* ═══ 📚 คลัง PFMEA กลาง — แท็บใน /pe-docs ═══
   2026-09-15 · กฎ: docs/modules/pe-core-tools.md §คลัง PFMEA
   · ดู = ทุก role · ยืนยัน/แก้ master/ตัดสินข้อเสนอ = pe:approve · (ผูก/ดึง/เสนอ อยู่ในแท็บ Flow/FMEA = pe:edit)
   · master ที่ seed ให้ = confirmed_at null → แถบเหลือง "รอ PE ยืนยันว่าเป็นกระบวนการเดียวกันจริง"
   · รับข้อเสนอ = ค่าใหม่ทับ master + version+1 (applyProposal) · พาร์ทอื่นที่ถือ version เก่าจะเห็นป้าย ⬆️ เอง */
import { useState, useMemo } from 'react';
import useRowPick from './RowPick';
import { supabase } from '../supabaseClient';
import { toast } from './Toast';
import { fmtDate } from '../utils/dateFormat';
import { rpnOf, applyProposal } from '../utils/peMaster';
import { inp, card, btn, ghost, thSt, tdSt, Field, Pill, Modal } from './NpiUi';
import Segmented from './Segmented';
import { usePageTools } from './Page';
import OpenCloseFilter from './OpenCloseFilter';
import { CheckPlus, CheckState } from './StdCheck';
import { RegTable, regTd, regTh } from './RegistryTable';
import SearchInput from './SearchInput';
import { DeleteButton } from './IconButton';

import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import Icon from './Icon';
import BusyButton from './BusyButton';
import { useFieldCheck } from './Field';

const MP_RULES = { name: { required: true } };
const ITEM_RULES = { failure_mode: { required: true } };
const REJECT_RULES = { reason: { required: true } };
const KIND_LABEL = { process: 'Process', incoming_insp: 'Incoming Insp.', storage: 'Storage', transport: 'Transport', inspection: 'Inspection', rework: 'Rework', warehouse: 'Warehouse', delivery: 'Delivery' };
const rpnColor = (v) => (v == null ? 'var(--muted)' : v >= 100 ? '#ef4444' : v >= 70 ? '#f59e0b' : '#22c55e');

export default function PeMasterLibrary({ masters, masterItems, proposals, usage, sets, canApprove, fullName, onChanged, onOpenSet }) {
  const [sel, setSel] = useState('');
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState(false);     // หน้าจัดการ: เปิด/ปิด อย่างเดียว (UI §6.73)
  const [view, setView] = useState('manage');      // manage = ทะเบียน · review = รอยืนยัน + ข้อเสนอ
  const [reviewKey, setReviewKey] = useState('');  // แถวที่กด +
  const [mpModal, setMpModal] = useState(null);
  const [itemModal, setItemModal] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const mpFc = useFieldCheck(mpModal, MP_RULES);
  const itemFc = useFieldCheck(itemModal, ITEM_RULES);
  const rejectFc = useFieldCheck(rejectModal, REJECT_RULES);
  const [saving, setSaving] = useState(false);

  const list = useMemo(() => (masters || []).filter(m => (m.is_active === false) === closed && (!q.trim() || (m.name + ' ' + (m.family_tags || []).join(' ')).toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (usage[b.id]?.sets || 0) - (usage[a.id]?.sets || 0) || a.name.localeCompare(b.name)), [masters, q, closed, usage]);
  const cur = (masters || []).find(m => m.id === sel) || null;
  const items = useMemo(() => (masterItems || []).filter(i => i.master_process_id === sel).sort((a, b) => (a.seq || 0) - (b.seq || 0)), [masterItems, sel]);
  const pending = useMemo(() => (proposals || []).filter(p => p.status === 'proposed'), [proposals]);
  const itemById = useMemo(() => Object.fromEntries((masterItems || []).map(i => [i.id, i])), [masterItems]);
  const setById = useMemo(() => Object.fromEntries((sets || []).map(s => [s.id, s])), [sets]);

  /* แถวของหน้าตรวจ: กระบวนการที่ยังไม่ยืนยัน + ข้อเสนออัพเดทที่ค้าง */
  const nameOf = (id) => (masters || []).find(m => m.id === id)?.name || '—';
  const reviewRows = [
    ...(masters || []).filter(m => !m.confirmed_at && m.is_active !== false).map(m => ({ key: `m${m.id}`, m, title: m.name, detail: m.description || '', from: KIND_LABEL[m.kind] || m.kind, label: tr('รอยืนยัน'), tone: 'warn' })),
    ...pending.map(p => ({ key: `p${p.id}`, p, title: nameOf(p.master_process_id),
      detail: p.kind === 'improve' ? (itemById[p.master_item_id]?.failure_mode || tr('(master item หาย)')) : (p.after?.failure_mode || ''),
      from: setById[p.source_set_id]?.part_no || '—', label: p.kind === 'improve' ? tr('เสนอปรับปรุง') : tr('เสนอเพิ่มรายการ'), tone: 'warn' })),
  ].filter(x => !q.trim() || `${x.title} ${x.detail} ${x.from}`.toLowerCase().includes(q.trim().toLowerCase()));
  const reviewing = reviewKey ? reviewRows.find(x => x.key === reviewKey) : null;

  const write = async (label, fn) => {
    setSaving(true); const { error } = await fn(); setSaving(false);
    if (error) { toast.error(`${label}${tr("ไม่สำเร็จ")}: ${error.message}`); return false; }
    toast.success(`${label}${tr("แล้ว")}`); onChanged(); return true;
  };
  const confirmMaster = (m) => write('ยืนยันกระบวนการ', () => supabase.from('pe_master_processes').update({ confirmed_by: fullName || tr('ไม่ระบุชื่อ'), confirmed_at: new Date().toISOString() }).eq('id', m.id));
  const editMaster = (m) => setMpModal({ ...m, tags: (m.family_tags || []).join(', '), process_type: m.process_type || '', description: m.description || '' });
  const saveMp = async () => {
    const m = mpModal; if (!mpFc.attempt()) return;
    const row = { name: m.name.trim(), kind: m.kind, process_type: m.process_type?.trim() || null, description: m.description?.trim() || null, is_active: m.is_active !== false,
      family_tags: String(m.tags || '').split(',').map(s => s.trim()).filter(Boolean) };
    const ok = await write('บันทึกกระบวนการ', () => m.id ? supabase.from('pe_master_processes').update(row).eq('id', m.id)
      : supabase.from('pe_master_processes').insert({ ...row, key: `${row.name.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, '_').replace(/^_|_$/g, '')}__${row.kind}`, confirmed_by: fullName || null, confirmed_at: new Date().toISOString(), created_by_name: fullName || null }));
    if (ok) setMpModal(null);
  };
  const saveItem = async () => {
    const it = itemModal; if (!itemFc.attempt()) return;
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const row = { seq: Number(it.seq) || 0, requirement: it.requirement?.trim() || null, failure_mode: it.failure_mode.trim(), effects: it.effects?.trim() || null, severity: num(it.severity), classification: it.classification || null,
      causes: it.causes?.trim() || null, prevention: it.prevention?.trim() || null, occurrence: num(it.occurrence), detection_ctrl: it.detection_ctrl?.trim() || null, detection: num(it.detection), best_practice: it.best_practice?.trim() || null, is_active: it.is_active !== false };
    const ok = await write('บันทึกรายการ', () => it.id ? supabase.from('pe_master_items').update({ ...row, version: (it.version || 1) + 1 }).eq('id', it.id)
      : supabase.from('pe_master_items').insert({ ...row, master_process_id: sel, created_by_name: fullName || null }));
    if (ok) setItemModal(null);
  };
  const delItem = async (it) => { if (await askConfirm(`${tr("ลบ")} "${it.failure_mode}" ${tr("ออกจาก master? (แถวในพาร์ทที่ผูกอยู่ไม่ถูกลบ แค่หลุดจาก")} master)`)) write('ลบรายการ', () => supabase.from('pe_master_items').delete().eq('id', it.id)); };

  /* รับข้อเสนอ = ทับค่า master + version+1 (improve) หรือเพิ่มแถวใหม่ (new_item) แล้วปิดข้อเสนอ
     🔴 claim ก่อน (compare-and-swap `status='proposed'` → 'accepted' นับแถว) แล้วค่อยเขียน master (QC 05/10)
        เดิมเขียน master ก่อนแล้วค่อยปิดข้อเสนอ ⇒ กด 2 เครื่องพร้อมกัน = เพิ่มแถว/ขึ้น version ซ้ำ ·
        ปิดข้อเสนอล้ม = master ถูกแก้แล้วแต่ข้อเสนอยังค้าง (กดรับซ้ำได้) · เขียน master ล้ม = คืน claim (กฎเขียน DB ข้อ 6) */
  const accept = async (p) => {
    if (!canApprove) return;
    let m = null;
    if (p.kind === 'improve' && p.master_item_id) {
      m = itemById[p.master_item_id];
      if (!m) return toast.error(tr("ไม่พบ master item แล้ว (ถูกลบ?) — ปฏิเสธข้อเสนอนี้แทน"));
    }
    setSaving(true);
    const { data: claimed, error: eClaim } = await supabase.from('pe_master_proposals')
      .update({ status: 'accepted', decided_by: fullName || tr('ไม่ระบุชื่อ'), decided_at: new Date().toISOString() })
      .eq('id', p.id).eq('status', 'proposed').select('id');
    if (eClaim) { setSaving(false); return toast.error(`${tr("รับข้อเสนอไม่สำเร็จ")}: ${eClaim.message}`); }
    if (!claimed?.length) { setSaving(false); onChanged(); return toast.error(tr("ข้อเสนอนี้ถูกตัดสินไปแล้ว (หรือไม่มีสิทธิ์) — โหลดรายการใหม่ให้แล้ว")); }

    let err;
    if (m) {
      const next = applyProposal(m, p);
      const { id, master_process_id, created_at, created_by_name, origin_set_id, origin_item_id, updated_at, ...patch } = next; // eslint-disable-line no-unused-vars
      const { data, error } = await supabase.from('pe_master_items').update(patch).eq('id', m.id).select('id');
      err = error || (!data?.length ? { message: 'ไม่มีแถว master ถูกแก้ (ถูกลบ/ไม่มีสิทธิ์)' } : null);
    } else {
      const a = p.after || {};
      ({ error: err } = await supabase.from('pe_master_items').insert({ master_process_id: p.master_process_id, seq: (masterItems || []).filter(i => i.master_process_id === p.master_process_id).length + 1, requirement: a.requirement || null, failure_mode: a.failure_mode, effects: a.effects || null,
        severity: a.severity ?? null, classification: a.classification || null, causes: a.causes || null, prevention: a.prevention || null, occurrence: a.occurrence ?? null, detection_ctrl: a.detection_ctrl || null, detection: a.detection ?? null,
        best_practice: a.best_practice || null, origin_set_id: p.source_set_id || null, origin_item_id: p.source_item_id || null, created_by_name: fullName || null }));
    }
    if (err) {
      // เขียน master ไม่ได้ ⇒ คืนข้อเสนอเป็น "proposed" ให้ตัดสินใหม่ได้ (คืนไม่ได้ต้องบอกบนจอ ห้ามเงียบ)
      const { data: back, error: eBack } = await supabase.from('pe_master_proposals')
        .update({ status: 'proposed', decided_by: null, decided_at: null }).eq('id', p.id).eq('status', 'accepted').select('id');
      setSaving(false); onChanged();
      return toast.error(`${tr("รับข้อเสนอไม่สำเร็จ")}: ${err.message}${eBack || !back?.length ? tr(" — ⚠️ คืนสถานะข้อเสนอไม่สำเร็จ ข้อเสนอค้างเป็น \"รับแล้ว\" ทั้งที่ master ยังไม่เปลี่ยน แจ้ง admin") : ''}`);
    }
    const { data: vRows, error: eVer } = await supabase.from('pe_master_processes')
      .update({ version: ((masters.find(x => x.id === p.master_process_id)?.version) || 1) + 1 })
      .eq('id', p.master_process_id).select('id');
    setSaving(false);
    onChanged();
    if (eVer || !vRows?.length) return toast.error(`${tr("อัพเดท master แล้ว แต่ขึ้นเลข version กระบวนการไม่สำเร็จ")}${eVer ? `: ${eVer.message}` : ''} — ${tr("พาร์ทอื่นจะยังไม่เห็นป้าย ⬆️ แจ้ง")} admin`);
    toast.success(tr("อัพเดท master แล้ว — พาร์ทอื่นที่ถือเวอร์ชันเก่าจะเห็นป้าย ⬆️"));
  };
  const reject = async () => {
    const r = rejectModal; if (!rejectFc.attempt()) return;
    const ok = await write('ปฏิเสธข้อเสนอ', () => supabase.from('pe_master_proposals').update({ status: 'rejected', reject_reason: r.reason.trim(), decided_by: fullName || tr('ไม่ระบุชื่อ'), decided_at: new Date().toISOString() }).eq('id', r.id));
    if (ok) setRejectModal(null);
  };

  const openNewMp = () => setMpModal({ name: '', kind: 'process', process_type: '', tags: '', description: '', is_active: true });
  const hosted = usePageTools(view === 'manage' && canApprove ? [{ key: 'add', label: tr('เพิ่มกระบวนการ'), onClick: openNewMp }] : null);
  const pick = useRowPick(view === 'review' ? reviewRows : [], x => x.key);
  usePageTools(view === 'review' ? [pick.tool('edit', x => setReviewKey(x.key))].filter(Boolean) : null);
  const ctlDiff = (p) => {
    const b = p.before || {}, a = p.after || {};
    return ['severity', 'occurrence', 'detection'].map(k => `${k[0].toUpperCase()} ${b[k] ?? '—'}→${a[k] ?? '—'}`).join(' · ');
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <Segmented label={tr('มุมมอง')} value={view} onChange={setView} options={[{ value: 'manage', label: tr('ทะเบียน') }, { value: 'review', label: tr('ตรวจสอบ') }]} />
        <SearchInput value={q} onChange={setQ} fields={tr("กระบวนการ / tag")} style={{ minWidth: 200 }} />
        {view === 'manage' && <OpenCloseFilter closed={closed} onChange={setClosed} />}
        {view === 'manage' && canApprove && !hosted && <button style={{ ...btn(), marginLeft: 'auto' }} onClick={openNewMp}>{tr('+ กระบวนการ')}</button>}
      </div>
      {view === 'review' && (!reviewRows.length ? <div style={{ ...card, color: 'var(--muted)', fontSize: 12.5 }}>{tr('ไม่มีรายการรอตรวจ')}</div> : (
        <RegTable sortable minWidth={760}>
          <thead><tr><th style={regTh}>{tr('กระบวนการ')}</th><th style={regTh}>{tr('รายละเอียด')}</th><th style={regTh}>{tr('ที่มา')}</th><th style={regTh}>{tr('สถานะ')}</th>{!pick.on && <th style={regTh} />}</tr></thead>
          <tbody>
            {reviewRows.map(x => (
              <tr key={x.key} {...pick.row(x, y => setReviewKey(y.key))}>
                <td className="tbl-grow" style={{ ...regTd, width: '30%', fontWeight: 700 }}>{x.title}</td>
                <td className="tbl-grow" style={{ ...regTd, width: '36%' }}>{x.detail || '—'}</td>
                <td style={regTd}>{x.from}</td>
                <td style={regTd}><CheckState tone={x.tone}>{x.label}</CheckState></td>
                {!pick.on && <td className="tbl-free" style={{ ...regTd, textAlign: 'right' }}><CheckPlus name={x.title} onClick={() => setReviewKey(x.key)} /></td>}
              </tr>
            ))}
          </tbody>
        </RegTable>
      ))}
      {view === 'manage' && <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(0, 2fr)', gap: 12, alignItems: 'start' }}>
        {/* ── รายการกระบวนการมาตรฐาน ── */}
        <div style={card}>
          {!list.length && <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{(masters || []).length ? tr('ไม่มีรายการ') : tr('ทะเบียนยังว่าง — กด "+ กระบวนการ" เพื่อสร้างตัวแรก')}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {list.map(m => {
              return (
                <div key={m.id} onClick={() => setSel(m.id)} style={{ padding: '7px 9px', borderRadius: 'var(--r-md)', cursor: 'pointer', border: `1px solid ${sel === m.id ? '#4d9fff' : 'var(--border)'}`, background: sel === m.id ? 'rgba(77,159,255,0.08)' : 'var(--bg2)', }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span data-tip={m.name} style={{ fontWeight: 800, fontSize: 12.5, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
                    <Pill label={KIND_LABEL[m.kind] || m.kind} color="#64748b" small />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>v{m.version}{m.family_tags?.length ? ` · ${m.family_tags.join(', ')}` : ''}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── รายละเอียดกระบวนการที่เลือก ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {!cur ? <div style={{ ...card, color: 'var(--muted)', fontSize: 12.5 }}>{tr('เลือกกระบวนการทางซ้ายเพื่อดู failure mode มาตรฐาน และพาร์ทที่ใช้')}</div> : (
            <>
              <div style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 900 }}>{cur.name} <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>v{cur.version} · {cur.key}</span></div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
                      {KIND_LABEL[cur.kind]}{cur.process_type ? ` · ${cur.process_type}` : ''}{cur.family_tags?.length ? ` · ${tr("ตระกูล")}: ${cur.family_tags.join(', ')}` : ''}
                    </div>
                    {cur.description && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{cur.description}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {canApprove && <button style={ghost} onClick={() => editMaster(cur)}><Icon glyph="✏️" size="1em" /></button>}
                  </div>
                </div>
                {/* พาร์ทที่ใช้ */}
                <div style={{ marginTop: 8, fontSize: 11.5, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ color: 'var(--muted)' }}>{tr('ใช้ใน:')}</span>
                  {(usage[cur.id]?.setIds || []).map(sid => <button key={sid} style={{ ...ghost, padding: '2px 8px', fontSize: 11 }} onClick={() => onOpenSet?.(sid)}>{setById[sid]?.part_no || sid.slice(0, 8)}</button>)}
                  {!(usage[cur.id]?.setIds || []).length && <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่มีพาร์ทผูก')}</span>}
                </div>
              </div>

              <div style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{tr('Failure mode มาตรฐาน')}</div>
                  {canApprove && <button style={ghost} onClick={() => setItemModal({ seq: items.length + 1, failure_mode: '', requirement: '', effects: '', severity: '', classification: '', causes: '', prevention: '', occurrence: '', detection_ctrl: '', detection: '', best_practice: '', is_active: true })}>{tr('+ รายการ')}</button>}
                </div>
                {!items.length && <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{tr('ยังไม่มี — เพิ่มเอง หรือรอข้อเสนอจากพาร์ท')}</div>}
                <div style={{ overflowX: 'auto' }}>
                  <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr><th style={thSt}>#</th><th style={thSt}>Failure mode / Effects</th><th style={thSt}>Causes · Controls</th><th style={{ ...thSt, textAlign: 'center' }}>S·O·D</th><th style={{ ...thSt, textAlign: 'right' }}>RPN</th><th style={thSt}>v</th><th style={thSt}>{tr('ที่มา')}</th><th style={thSt}></th></tr></thead>
                    <tbody>{items.map(it => (
                      <tr key={it.id} style={{ opacity: it.is_active === false ? 0.5 : 1 }}>
                        <td style={tdSt}>{it.seq}</td>
                        <td style={{ ...tdSt, minWidth: 180 }}><b style={{ color: 'var(--text)' }}>{it.failure_mode}</b>{it.classification && <Pill label={it.classification} color={it.classification === 'CC' ? '#ef4444' : '#f59e0b'} small />}{it.effects && <div style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'pre-wrap' }}>{it.effects}</div>}</td>
                        <td style={{ ...tdSt, minWidth: 200, fontSize: 11.5 }}>{it.causes && <div>⚠ {it.causes}</div>}{it.prevention && <div>{it.prevention}</div>}{it.detection_ctrl && <div>{it.detection_ctrl}</div>}{it.best_practice && <div style={{ color: 'var(--green)' }}>✔ {it.best_practice}</div>}</td>
                        <td style={{ ...tdSt, textAlign: 'center', whiteSpace: 'nowrap' }}>{it.severity ?? '—'}·{it.occurrence ?? '—'}·{it.detection ?? '—'}</td>
                        <td style={{ ...tdSt, textAlign: 'right', fontWeight: 800, color: rpnColor(rpnOf(it)) }}>{rpnOf(it) ?? '—'}</td>
                        <td style={tdSt}>v{it.version}</td>
                        <td style={{ ...tdSt, fontSize: 11 }}>{it.origin_set_id ? (setById[it.origin_set_id]?.part_no || '—') : '—'}</td>
                        <td style={{ ...tdSt, whiteSpace: 'nowrap' }}>{canApprove && <><button className="tbtn" style={{ ...ghost, padding: '2px 7px' }} onClick={() => setItemModal({ ...it, severity: it.severity ?? '', occurrence: it.occurrence ?? '', detection: it.detection ?? '' })}><Icon glyph="✏️" size="1em" /></button> <DeleteButton onClick={async () => await delItem(it)} title={tr('ลบ')} /></>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>}

      {reviewing && (
        <Modal title={reviewing.title} sub={reviewing.label} width={560} busy={saving} onClose={() => setReviewKey('')}
          footer={!canApprove ? undefined : reviewing.m ? <>
            <button style={ghost} onClick={() => { setReviewKey(''); editMaster(reviewing.m); }}>{tr('แก้ไข')}</button>
            <BusyButton bare style={btn('#22c55e')} disabled={saving} onClick={async () => { if (await confirmMaster(reviewing.m)) setReviewKey(''); }}>{tr('ยืนยันกระบวนการนี้')}</BusyButton>
          </> : <>
            <button style={ghost} onClick={() => { setReviewKey(''); setRejectModal({ id: reviewing.p.id, reason: '' }); }}>{tr('ไม่รับ')}</button>
            <BusyButton bare style={btn('#22c55e')} disabled={saving} onClick={async () => { await accept(reviewing.p); setReviewKey(''); }}>{tr('รับเข้า master')}</BusyButton>
          </>}>
          {reviewing.m ? (
            <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
              <div>{KIND_LABEL[reviewing.m.kind] || reviewing.m.kind}{reviewing.m.process_type ? ` · ${reviewing.m.process_type}` : ''}{reviewing.m.family_tags?.length ? ` · ${reviewing.m.family_tags.join(', ')}` : ''}</div>
              {reviewing.m.description && <div style={{ color: 'var(--text2)' }}>{reviewing.m.description}</div>}
              <div style={{ color: 'var(--muted)' }}>{tr('ระบบจับกลุ่ม OP ชื่อเดียวกันข้ามพาร์ทให้ ตรวจว่าเป็นกระบวนการเดียวกันจริงก่อนยืนยัน')}</div>
              <div>{tr('ใช้ใน:')} {(usage[reviewing.m.id]?.setIds || []).map(sid => setById[sid]?.part_no || sid.slice(0, 8)).join(', ') || tr('ยังไม่มีพาร์ทผูก')}</div>
              {(masterItems || []).filter(i => i.master_process_id === reviewing.m.id).map(i => <div key={i.id}>{i.seq}. {i.failure_mode}</div>)}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
              <b>{reviewing.detail}</b>
              <div style={{ color: 'var(--muted)' }}>{tr('จาก')} {reviewing.from} · {fmtDate(reviewing.p.created_at)} · {reviewing.p.created_by_name || tr("ระบบ")}</div>
              <div>RPN <b style={{ color: rpnColor(reviewing.p.rpn_before) }}>{reviewing.p.rpn_before ?? '—'}</b> → <b style={{ color: rpnColor(reviewing.p.rpn_after) }}>{reviewing.p.rpn_after ?? '—'}</b>{reviewing.p.kind === 'improve' && <span style={{ color: 'var(--muted)' }}> · {ctlDiff(reviewing.p)}</span>}</div>
              {reviewing.p.after?.best_practice && <div style={{ color: 'var(--green)' }}>✔ {reviewing.p.after.best_practice}</div>}
              {reviewing.p.after?.prevention && reviewing.p.before?.prevention !== reviewing.p.after?.prevention && <div>Prevention: {reviewing.p.after.prevention}</div>}
              {reviewing.p.after?.detection_ctrl && reviewing.p.before?.detection_ctrl !== reviewing.p.after?.detection_ctrl && <div>Detection: {reviewing.p.after.detection_ctrl}</div>}
              {reviewing.p.note && <div style={{ color: 'var(--muted)' }}>{reviewing.p.note}</div>}
            </div>
          )}
        </Modal>
      )}

      {mpModal && (
        <Modal title={mpModal.id ? tr('แก้กระบวนการมาตรฐาน') : tr('เพิ่มกระบวนการมาตรฐาน')} onClose={() => setMpModal(null)} width={560}
          footer={<><button style={ghost} onClick={() => setMpModal(null)}>{tr('ยกเลิก')}</button><BusyButton bare style={btn()} busy={saving} onClick={saveMp}>{tr('บันทึก')}</BusyButton></>}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'start' }}>
            <Field label={tr('ชื่อกระบวนการ')} fc={mpFc} name="name" span={2}><input style={inp} value={mpModal.name} onChange={e => setMpModal({ ...mpModal, name: e.target.value })} placeholder="PROJECTION WELD NUT" /></Field>
            <Field label={tr('ชนิด')}><select style={inp} value={mpModal.kind} onChange={e => setMpModal({ ...mpModal, kind: e.target.value })} disabled={!!mpModal.id}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{tr(l)}</option>)}</select></Field>
            <Field label="process_type (DR)" hint={tr('key ของ process_types')}><input style={inp} value={mpModal.process_type} onChange={e => setMpModal({ ...mpModal, process_type: e.target.value })} placeholder="welding / stamping" /></Field>
            <Field label={tr('ตระกูลพาร์ท (คั่นด้วย ,)')} span={2}><input style={inp} value={mpModal.tags} onChange={e => setMpModal({ ...mpModal, tags: e.target.value })} placeholder="fender_inner, rad_support" /></Field>
            <Field label={tr('คำอธิบาย')} span={2}><textarea style={{ ...inp, minHeight: 50 }} value={mpModal.description} onChange={e => setMpModal({ ...mpModal, description: e.target.value })} /></Field>
            <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={mpModal.is_active !== false} onChange={e => setMpModal({ ...mpModal, is_active: e.target.checked })} /> {tr('ใช้งาน')}</label>
          </div>
        </Modal>
      )}
      {itemModal && (
        <Modal title={itemModal.id ? `${tr("แก้")} master: ${itemModal.failure_mode}` : tr("เพิ่ม failure mode มาตรฐาน")} onClose={() => setItemModal(null)} width={560}
          footer={<><button style={ghost} onClick={() => setItemModal(null)}>{tr('ยกเลิก')}</button><BusyButton bare style={btn()} busy={saving} onClick={saveItem}>{tr('บันทึก')}{itemModal.id ? ` (→ v${(itemModal.version || 1) + 1})` : ''}</BusyButton></>}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, alignItems: 'start' }}>
            <Field label={tr('ลำดับ')}><input type="number" style={inp} value={itemModal.seq} onChange={e => setItemModal({ ...itemModal, seq: e.target.value })} /></Field>
            <Field label="Failure mode" fc={itemFc} name="failure_mode" span={2}><input style={inp} value={itemModal.failure_mode} onChange={e => setItemModal({ ...itemModal, failure_mode: e.target.value })} /></Field>
            <Field label="Requirement" span={3}><input style={inp} value={itemModal.requirement || ''} onChange={e => setItemModal({ ...itemModal, requirement: e.target.value })} /></Field>
            <Field label="Effects" span={2}><textarea style={{ ...inp, minHeight: 48 }} value={itemModal.effects || ''} onChange={e => setItemModal({ ...itemModal, effects: e.target.value })} /></Field>
            <Field label="S (1-10)"><input type="number" min={1} max={10} style={inp} value={itemModal.severity} onChange={e => setItemModal({ ...itemModal, severity: e.target.value })} /></Field>
            <Field label="Causes" span={2}><textarea style={{ ...inp, minHeight: 48 }} value={itemModal.causes || ''} onChange={e => setItemModal({ ...itemModal, causes: e.target.value })} /></Field>
            <Field label="O (1-10)"><input type="number" min={1} max={10} style={inp} value={itemModal.occurrence} onChange={e => setItemModal({ ...itemModal, occurrence: e.target.value })} /></Field>
            <Field label="Prevention control" span={2}><textarea style={{ ...inp, minHeight: 48 }} value={itemModal.prevention || ''} onChange={e => setItemModal({ ...itemModal, prevention: e.target.value })} /></Field>
            <Field label="Class"><select style={inp} value={itemModal.classification || ''} onChange={e => setItemModal({ ...itemModal, classification: e.target.value })}><option value="">—</option><option value="CC">CC</option><option value="SC">SC</option></select></Field>
            <Field label="Detection control" span={2}><textarea style={{ ...inp, minHeight: 48 }} value={itemModal.detection_ctrl || ''} onChange={e => setItemModal({ ...itemModal, detection_ctrl: e.target.value })} /></Field>
            <Field label="D (1-10)"><input type="number" min={1} max={10} style={inp} value={itemModal.detection} onChange={e => setItemModal({ ...itemModal, detection: e.target.value })} /></Field>
            <Field label={tr('Best practice (สิ่งที่ทำแล้วดีขึ้น)')} span={3}><input style={inp} value={itemModal.best_practice || ''} onChange={e => setItemModal({ ...itemModal, best_practice: e.target.value })} /></Field>
            <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={itemModal.is_active !== false} onChange={e => setItemModal({ ...itemModal, is_active: e.target.checked })} /> {tr('ใช้งาน')}</label>
          </div>
        </Modal>
      )}
      {rejectModal && (
        <Modal title={tr('ไม่รับข้อเสนอ')} onClose={() => setRejectModal(null)} width={560}
          footer={<><button style={ghost} onClick={() => setRejectModal(null)}>{tr('ยกเลิก')}</button><BusyButton bare style={btn('#ef4444', '#fff')} busy={saving} onClick={reject}>{tr('ปฏิเสธ')}</BusyButton></>}>
          <Field label={tr('เหตุผล')} hint={tr('auditor ถามว่าทำไมไม่รับ')} fc={rejectFc} name="reason"><textarea style={{ ...inp, minHeight: 60 }} value={rejectModal.reason} onChange={e => setRejectModal({ ...rejectModal, reason: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  );
}
