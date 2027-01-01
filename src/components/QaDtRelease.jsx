/* ══ QaDtRelease — "ดาวไทม์รอ QA ปล่อย" ในหน้า /qa (2026-12-07 · เฟส 3) ═══════════════════
   คำสั่ง user 04/12: *"ต้องมี workflow อนุมัติให้ผลิตงานต่อได้หลังจากเกิดดาวไทม์ประเภทนี้"*
     · ปิดดาวไทม์ประเภท "รอ QA ปล่อย" ไม่ได้จนกว่า QA กดปล่อย (ข้อ 1 ก) · ปล่อยได้แต่ QA (ข้อ 2)
     · ขั้นแรก = ปล่อยพร้อมหมายเหตุ ยังไม่มีใบตรวจ (ข้อ 5)
   คำสั่ง user 07/12: ลงย้อนหลังแบบปิดแล้วได้ แต่ขึ้นคิว QA ตรวจย้อนหลังจนกว่า QA รับทราบพร้อมหมายเหตุ

   2 กอง (ตัดสินที่ `qaHoldState()` · `utils/dtQaPolicy.js` ห้ามเทียบคอลัมน์เองในหน้า):
     🔒 waiting = ไลน์ยังหยุดรอ → "ปล่อยให้ผลิตต่อ" (qa_release_kind='release')
     ⚠️ retro   = ปิดไปแล้วโดยไม่มีการปล่อย → "รับทราบย้อนหลัง" (qa_release_kind='retro')
   🔴 สิทธิ์ = `qa:dt_release` (canSeeded · seed role qa) · ชั้น ③ = `canWriteLine` ผ่าน `qaWriteCtx`
   🔴 หมายเหตุบังคับในโมดัล = ด่านอยู่แล้ว ⇒ ไม่ถาม confirmSign ซ้ำ (CLAUDE.md "ห้ามถามพร่ำเพรื่อ")
   🔴 อ่านไม่ได้ = เขียนบนจอ ห้ามโชว์ 0 · ชนเพดาน = "อย่างน้อย" · ซ่อนตามขอบเขต = บอกจำนวน
   ด่านจริงฝั่ง DB = trigger `trg_dt_qa_hold` (DR) · migration 20261207b_dt_qa_release_dr.sql */
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import EqualCols, { eqTable } from './EqualCols';
import SortTable from './SortTable';
import { Link } from 'react-router-dom';
import { supabase, supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { canSeeded } from '../utils/permissions';
import { checkWriteRows } from '../utils/dbWrite';
import { canWriteLine, writeBlockText } from '../utils/writeScope';
import { qaViewScope, qaWriteCtx } from '../utils/qaViewScope';
import { loadLinesRes } from '../utils/useProductionLines';
import { qaHoldState, DT_QA_COLS } from '../utils/dtQaPolicy';
import { fmtDateTime, fmtDate } from '../utils/dateFormat';
import { toast } from './Toast';
import SearchInput from './SearchInput';
import { usePageTools } from './Page';
import { tr } from '../utils/i18n';
import Icon from './Icon';
import BusyButton from './BusyButton';

const LIMIT = 1000;   // เพดานคิวรี (กฎเหล็กข้อ 5)
const COLS = `id, session_id, machine_no, mat_no, description, started_at, ended_at, duration_min, carry_over, reported_by_name, ${DT_QA_COLS}, dr_downtime_types(name_th), production_sessions(line_name, shift, work_date)`;

const card = {
  background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10,
  padding: 14, marginBottom: 14, boxShadow: 'var(--shadow-sm)',
};
const KIND = {
  waiting: { icon: '🔒', label: 'รอ QA ปล่อย (ไลน์ยังหยุดรอ)', btn: 'ปล่อยให้ผลิตต่อ', color: 'var(--red)', write: 'release' },
  retro:   { icon: '⚠️', label: 'ปิดไปแล้วโดยไม่มี QA ปล่อย — รอตรวจย้อนหลัง', btn: 'รับทราบย้อนหลัง', color: 'var(--amber)', write: 'retro' },
};

export default function QaDtRelease() {
  const { role, lineId, sections, fullName, scopeIdx, section: homeSection, allUnits, respCostCenters } = useContext(UserContext);
  const canRelease = canSeeded('qa', 'dt_release', role);
  const [rows, setRows] = useState(null);
  const [fail, setFail] = useState(null);
  const [capped, setCapped] = useState(false);
  const [busy, setBusy] = useState(true);
  const [lines, setLines] = useState([]);
  const [linesErr, setLinesErr] = useState('');
  const [q, setQ] = useState('');
  const [target, setTarget] = useState(null);   // { row, kind }
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    loadLinesRes().then(({ data, error }) => { if (!alive) return; setLines(data || []); setLinesErr(error?.message || ''); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;   // กัน stale-response (กฎเหล็กข้อ 4)
    setBusy(true);
    supabaseDR.from('downtime_logs').select(COLS)
      .eq('qa_policy_snap', 'hold').is('qa_release_at', null)
      .order('started_at', { ascending: true }).limit(LIMIT)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) { setFail(error.message || 'อ่านข้อมูลไม่สำเร็จ'); setRows(null); }
        else {
          setFail(null);
          setCapped((data || []).length >= LIMIT);
          setRows((data || []).filter(d => KIND[qaHoldState(d)]));   // ตัดแถวที่ส่งต่อกะออก (แถวกะใหม่รอแทน)
        }
        setBusy(false);
      });
    return () => { alive = false; };
  }, [tick]);
  const reload = useCallback(() => setTick(t => t + 1), []);

  /* 👁 ขอบเขตที่เห็น — ตัวเดียวกับทุกแท็บของ /qa (null = ทั้งโรงงาน) */
  const viewNames = useMemo(
    () => qaViewScope(lines, { role, lineId, sections, scopeIdx }).names,
    [lines, role, lineId, sections, scopeIdx],
  );

  const view = useMemo(() => {
    if (!rows) return null;
    const inScope = viewNames ? rows.filter(r => viewNames.has(r.production_sessions?.line_name)) : rows;
    const s = q.trim().toLowerCase();
    const list = !s ? inScope : inScope.filter(r => [r.production_sessions?.line_name, r.machine_no, r.mat_no, r.description, r.dr_downtime_types?.name_th]
      .some(v => String(v || '').toLowerCase().includes(s)));
    return {
      hidden: rows.length - inScope.length,
      waiting: list.filter(r => qaHoldState(r) === 'waiting'),
      retro: list.filter(r => qaHoldState(r) === 'retro'),
    };
  }, [rows, viewNames, q]);

  const open = (row) => {
    if (!canRelease) { toast.error(tr('ปล่อยดาวไทม์ได้เฉพาะ QA (สิทธิ์ qa:dt_release)')); return; }
    setNote(''); setTarget({ row, kind: qaHoldState(row) });
  };

  const save = async () => {
    if (!target || saving) return;
    const { row, kind } = target;
    if (!canRelease) { toast.error(tr('ปล่อยดาวไทม์ได้เฉพาะ QA (สิทธิ์ qa:dt_release)')); return; }
    if (!note.trim()) { toast.error(tr('ใส่หมายเหตุก่อน — QA ปล่อย/รับทราบต้องมีหมายเหตุทุกครั้ง')); return; }
    if (!String(fullName || '').trim()) { toast.error(tr('บัญชีนี้ยังไม่มีชื่อ-นามสกุลในโปรไฟล์ — ตั้งชื่อก่อนจึงปล่อยได้')); return; }
    /* 🔐 ชั้น ③ ตอนเขียนจริง — ทะเบียนไลน์ยังไม่โหลด = บล็อก (fail-closed) */
    if (!lines.length) { toast.error(tr('ยังโหลดทะเบียนไลน์ไม่เสร็จ — ยังตัดสินไม่ได้ว่าแถวนี้อยู่ในขอบเขตที่คุณดูแลไหม ลองใหม่อีกครั้ง')); return; }
    const ctx = qaWriteCtx({ role, section: homeSection, sections: sections || [], allUnits, respCostCenters, scopeIdx }, lines);
    const ln = row.production_sessions?.line_name;
    const w = canWriteLine(ctx, ln, lines, { unknownTarget: 'block' });
    if (!w.ok) { toast.error(writeBlockText(w, { what: tr('ดาวไทม์รอ QA ปล่อย'), unit: ln || tr('(ไม่ระบุไลน์)') })); return; }

    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    /* compare-and-swap: ยังไม่ถูกปล่อย (กันกดซ้ำ/คนอื่นกดไปก่อน) */
    const res = await supabaseDR.from('downtime_logs').update({
      qa_release_at: new Date().toISOString(), qa_release_by: fullName, qa_release_uid: user?.id || null,
      qa_release_note: note.trim(), qa_release_kind: KIND[kind].write,
    }).eq('id', row.id).is('qa_release_at', null).select('id');
    setSaving(false);
    const ok = checkWriteRows(res, tr(KIND[kind].btn),
      { zeroMsg: tr('บันทึกไม่สำเร็จ (0 แถว — อาจมี QA คนอื่นกดไปก่อน) · โหลดใหม่แล้วดูอีกครั้ง') });
    if (!ok) return;
    toast.success(kind === 'waiting' ? tr('✅ ปล่อยแล้ว — ไลน์ปิดดาวไทม์รายการนี้ได้') : tr('✅ รับทราบย้อนหลังแล้ว'));
    setTarget(null);
    reload();
  };

  const table = (list, kind) => (
    <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
      <div style={{ padding: '10px 12px', fontSize: 13, fontWeight: 800, color: KIND[kind].color }}>
        <Icon glyph={KIND[kind].icon} size="1em" /> {tr(KIND[kind].label)} · {list.length.toLocaleString()} {tr('รายการ')}
      </div>
      {list.length === 0 ? (
        <div style={{ padding: '0 12px 12px', fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีรายการ')}</div>
      ) : (
        <SortTable className="m-cards tbl-line" style={{ ...eqTable(1220), fontSize: 12 }}>
          <EqualCols w={[21.5, 13, 12.5, 21.5, 15, 6, 10.5]} />
          <thead>
            <tr style={{ background: 'var(--bg2)', textAlign: 'left' }}>
              {[tr('ไลน์ / กะ'), tr('ประเภท'), tr('เครื่อง / ชิ้นงาน'), tr('เวลา'), tr('รายละเอียด'), tr('ผู้ลง'), ''].map((h, i) => (
                <th key={i} style={{ padding: '7px 9px', fontWeight: 800, whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '6px 9px', whiteSpace: 'nowrap' }}>
                  <Link to="/daily-report" style={{ color: 'var(--accent)', fontWeight: 700, textDecoration: 'none' }}>{r.production_sessions?.line_name || '—'}</Link>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{fmtDate(r.production_sessions?.work_date)} · {r.production_sessions?.shift === 'night' ? tr('กะดึก') : tr('กะเช้า')}</div>
                </td>
                <td style={{ padding: '6px 9px' }}>{r.dr_downtime_types?.name_th || '—'}</td>
                <td style={{ padding: '6px 9px' }}>{[r.machine_no, r.mat_no].filter(Boolean).join(' / ') || '—'}</td>
                <td style={{ padding: '6px 9px', whiteSpace: 'nowrap' }}>
                  {r.started_at ? fmtDateTime(r.started_at) : '—'}
                  {r.ended_at && <> – {fmtDateTime(r.ended_at)}</>}
                  {r.duration_min != null && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.duration_min} {tr('นาที')}</div>}
                </td>
                <td style={{ padding: '6px 9px', maxWidth: 280 }}>{r.description || '—'}</td>
                <td style={{ padding: '6px 9px' }}>{r.reported_by_name || '—'}</td>
                <td style={{ padding: '6px 9px', whiteSpace: 'nowrap' }}>
                  <button onClick={() => open(r)} disabled={!canRelease}
                    title={canRelease ? undefined : tr('ปล่อยดาวไทม์ได้เฉพาะ QA (สิทธิ์ qa:dt_release)')}
                    style={{ fontSize: 11, fontWeight: 800, color: '#fff', background: canRelease ? KIND[kind].color : 'var(--muted)',
                             border: 'none', borderRadius: 'var(--r-md)', padding: '5px 11px', cursor: canRelease ? 'pointer' : 'not-allowed' }}>
                    {tr(KIND[kind].btn)}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </SortTable>
      )}
    </div>
  );

  const hosted = usePageTools([{ key: 'refresh', disabled: busy, onClick: () => reload() }]);

  return (
    <div>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, fontWeight: 800 }}>{tr('ดาวไทม์รอ QA ปล่อย')}</span>
          {!hosted && <button onClick={reload} disabled={busy}
            style={{ fontSize: 11, color: 'var(--accent)', background: 'none', border: 'none', cursor: busy ? 'default' : 'pointer', padding: 0, textDecoration: 'underline' }}>
            {busy ? tr('กำลังโหลด…') : tr('โหลดใหม่')}
          </button>}
          <div style={{ marginLeft: 'auto', minWidth: 190 }}>
            <SearchInput value={q} onChange={setQ} fields={tr('ไลน์ / เครื่อง / ชิ้นงาน / ประเภท')} />
          </div>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6, lineHeight: 1.6 }}>
          {tr('ประเภทดาวไทม์ที่ admin ตั้งเป็น "แจ้ง QA + รอ QA ปล่อยก่อนผลิตต่อ" — ไลน์ปิดรายการไม่ได้จนกว่า QA กดปล่อยพร้อมหมายเหตุ')}
          {' · '}{tr('สิทธิ์ qa:dt_release')}{canRelease ? ' ✓' : tr(' — บัญชีนี้ไม่มี')}
        </div>
        {fail && (
          <div style={{ fontSize: 12, color: 'var(--accent2)', marginTop: 8, lineHeight: 1.6 }}>
            ⚠️ {tr('อ่านรายการดาวไทม์ไม่สำเร็จ')}: {fail}<br />
            <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่ทราบว่ามีรายการรอกี่รายการ — ไม่ใช่ว่าไม่มี')}</span>
          </div>
        )}
        {linesErr && <div style={{ fontSize: 12, color: 'var(--accent2)', marginTop: 6 }}>⚠️ {tr('โหลดทะเบียนไลน์ไม่สำเร็จ')}: {linesErr}</div>}
        {busy && !fail && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('กำลังอ่านข้อมูล…')}</div>}
        {!busy && !fail && view && (
          <div style={{ fontSize: 12.5, marginTop: 8 }}>
            {capped && <span style={{ color: 'var(--accent2)' }}>{tr('(อย่างน้อย — ชนเพดานคิวรี นับได้ไม่ครบ)')} </span>}
            {view.hidden > 0 && <span style={{ color: 'var(--muted)' }}>{tr('ซ่อน')} {view.hidden} {tr('รายการที่อยู่นอกขอบเขตของคุณ')}</span>}
          </div>
        )}
      </div>

      {!busy && !fail && view && (<>
        {table(view.waiting, 'waiting')}
        {table(view.retro, 'retro')}
      </>)}

      {target && (
        <div role="dialog" aria-modal="true"
          style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => !saving && setTarget(null)}>
          <div onClick={e => e.stopPropagation()} style={{ ...card, marginBottom: 0, width: 'min(460px, 100%)', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 8 }}><Icon glyph={KIND[target.kind].icon} size="1em" /> {tr(KIND[target.kind].btn)}</div>
            <div style={{ fontSize: 12, lineHeight: 1.7, marginBottom: 10 }}>
              <div>{tr('ไลน์')}: <b>{target.row.production_sessions?.line_name || '—'}</b> · {target.row.dr_downtime_types?.name_th || '—'}</div>
              {target.row.machine_no && <div>{tr('เครื่องจักร')}: {target.row.machine_no}</div>}
              <div>{tr('ในนาม')}: <b>{fullName || '—'}</b> (QA)</div>
              <div style={{ color: 'var(--muted)' }}>
                {target.kind === 'waiting' ? tr('ผลที่จะเกิด: ไลน์ปิดดาวไทม์รายการนี้ได้ (ผลิตต่อได้)') : tr('ผลที่จะเกิด: รายการนี้ออกจากคิวตรวจย้อนหลัง')}
              </div>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>{tr('หมายเหตุ (บังคับ)')}</label>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} autoFocus
              placeholder={tr('เช่น ตรวจชิ้นงานแล้วปกติ / ยืนยันแก้ไขแล้ว')}
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, fontSize: 13, padding: 8, borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)' }} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button onClick={() => setTarget(null)} disabled={saving}
                style={{ fontSize: 12, padding: '6px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg2)', color: 'var(--text)', cursor: 'pointer' }}>
                {tr('ยกเลิก')}
              </button>
              <BusyButton bare onClick={save} busy={saving} busyLabel={tr('กำลังบันทึก…')} disabled={!note.trim()}
                style={{ fontSize: 12, fontWeight: 800, padding: '6px 14px', borderRadius: 'var(--r-md)', border: 'none', color: '#fff',
                         background: note.trim() ? KIND[target.kind].color : 'var(--muted)', cursor: saving || !note.trim() ? 'not-allowed' : 'pointer' }}>
                {tr(KIND[target.kind].btn)}
              </BusyButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
