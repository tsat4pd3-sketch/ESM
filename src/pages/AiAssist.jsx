import { useState, useEffect, useMemo, useContext, useCallback } from 'react';
import PageHeader from '../components/PageHeader';
import Page from '../components/Page';
import useTabParam from '../utils/useTabParam';
import InfoMore from '../components/InfoMore';
import { supabaseDR } from '../supabaseClient';
import fetchAllRows from '../utils/fetchAllRows';
import { tr, trMissing, enOverlaySize } from '../utils/i18n';
import { toast } from '../components/Toast';
import { askConfirm } from '../utils/askConfirm';
import { UserContext } from '../App';
import { canAiFull } from '../utils/permissions';
import { teamsForUser, canWriteTeam, deptNameOf } from '../utils/mtnTeams';
import { AI_LIMITS, AI_PRIVACY_NOTE, AI_BADGE, translateQueue, enLines, duplicateInput, asList, splitBroadGroups } from '../utils/aiAssist';
import { MERGE_REGS, planMerge, mergeConfirmText, suggestKeep } from '../utils/labelMerge';
import { loadMergeData, runMerge, loadMergeLog, undoMerge } from '../lib/labelMerge';
import { saveEnOverrides, listEnOverrides } from '../lib/i18nOverrides';
import { aliasMap, planAliases, dropResolvedGroups } from '../utils/labelAlias';
import { loadAliases, saveAliases, removeAlias } from '../lib/labelAlias';
import { aiAssist } from '../lib/aiAssist';
import { useCanAi } from '../components/AiDraftButton';
import BusyButton from '../components/BusyButton';
import CopyButton from '../components/CopyButton';
import { fmtDateTime } from '../utils/dateFormat';

/* ── 🤖 ผู้ช่วย AI (admin · 2026-12-15 · คำสั่ง user "1+2+3+6 ลุยเลย") ──
   หน้าเครื่องมือของคนดูแลระบบ 2 แท็บ — AI "เสนอ" แล้ว **คนกดลงมือต่อได้ในหน้าเดียว** (16/12 · user
   "แนะนำและทำอะไรต่อได้จะดีกว่าแค่แนะนำ"):
   · แปลคำที่ขาด: AI แปล → คนแก้คำได้ → กด "บันทึก ใช้งานเลย" ลงตาราง `i18n_overrides` (Main)
     ทุกเครื่องที่เปิดโหมด EN ใช้ได้โดยไม่ต้อง deploy (`utils/i18n.js` ชั้นคำแปลเสริม · en.js ชนะเสมอ)
   · ป้ายที่อาจซ้ำ: AI ชี้กลุ่ม → คนเลือกป้ายที่จะเก็บ → กด "รวม" = แก้ทะเบียน + ใบเก่าเปลี่ยนตาม
     (`utils/labelMerge.js` · จดประวัติก่อนเขียน ย้อนได้ทั้งก้อนจากประวัติท้ายแท็บ)
   สิทธิ์: `ai:assist` (admin) = ทุกอย่าง · `ai:assist_mtn` (หัวหน้าช่าง 21/12) = เฉพาะแท็บป้ายซ้ำ ไม่มีประเภท Downtime · ย้อน/ยกเลิกได้เฉพาะที่ตัวเองทำ
   · รวมป้ายทะเบียนปัญหา MO ต้องแก้ได้ทุกทีมที่โดน (`canWriteTeam`) · 📄 docs/modules/ai-assist.md */

const TABS = [
  { key: 'translate', label: 'แปลคำที่ขาด (EN)' },
  { key: 'duplicates', label: 'ป้ายทะเบียนที่อาจซ้ำ' },
];

/* ทะเบียนที่ให้ AI ตรวจ (DR) — เพิ่มทะเบียน = เพิ่ม 1 แถวที่นี่ + 1 แถวใน MERGE_REGS (utils/labelMerge.js)
   splitBroad: ไม่ให้ AI จับคู่ป้ายกว้าง ("...มีปัญหา") กับป้ายชัด — ป้ายกว้างแยกไปอีกรายการ (17/12 คำสั่ง user · เฉพาะลักษณะปัญหา) */
const REGISTRIES = [
  { key: 'mtn_char', label: 'ลักษณะปัญหา (ใบแจ้งซ่อม)', cols: 'characteristic, is_active', pick: r => r.characteristic, splitBroad: true },
  { key: 'mtn_group', label: 'กลุ่มปัญหา (ใบแจ้งซ่อม)', cols: 'group_name, is_active', pick: r => r.group_name },
  { key: 'dt_type', label: 'ประเภท Downtime', cols: 'name_th, is_active', pick: r => r.name_th, fullOnly: true },
];
const REG_LABEL = { ...Object.fromEntries(REGISTRIES.map(r => [r.key, r.label])), mo_classify: 'จัดหมวดใบซ่อมตามที่ AI เดา (/mtn-analysis)' };
/* ทะเบียนที่ "รวม" = นับรวมเฉพาะในกราฟ (ตาราง label_alias) ไม่เปลี่ยนชื่อจริง — 17/12 user เลือก "รวมเฉพาะในกราฟ"
   ใบซ่อม/ช่องเลือกคงชื่อเดิม · ทะเบียนอื่นยังรวมแบบเปลี่ยนชื่อ (label_merge_log) เหมือนเดิม */
const ALIAS_REGS = new Set(['mtn_char']);

const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 14, background: 'var(--card-surf)', display: 'grid', gap: 10 };
const ta = { width: '100%', minHeight: 90, padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box', fontFamily: 'inherit' };
const inp = { width: '100%', padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 12.5, boxSizing: 'border-box' };
const smallBtn = { padding: '3px 10px', fontSize: 12 };

function TranslatePanel() {
  const { fullName } = useContext(UserContext);
  const [pasted, setPasted] = useState('');
  const [fromApp, setFromApp] = useState(() => trMissing());
  const [res, setRes] = useState([]);          // [{ th, en, edited, saved }]
  const [err, setErr] = useState('');
  const queue = useMemo(() => translateQueue([...fromApp, ...pasted.split('\n')]), [fromApp, pasted]);
  const done = useMemo(() => new Set(res.map(r => r.th)), [res]);
  const todo = queue.filter(t => !done.has(t)).slice(0, AI_LIMITS.translateTexts);
  const unsaved = res.filter(r => !r.saved && String(r.en || '').trim());

  const run = async () => {
    if (!todo.length) return;
    setErr('');
    const r = await aiAssist('translate', { texts: todo });
    if (!r.ok) { setErr(r.error); return; }
    setRes(prev => [...prev, ...asList(r.result).filter(x => x?.th && x?.en).map(x => ({ th: x.th, en: x.en }))]);
  };
  const edit = (th, en) => setRes(prev => prev.map(r => (r.th === th ? { ...r, en, edited: true, saved: false } : r)));
  const save = async () => {
    const out = await saveEnOverrides(unsaved, fullName);
    if (out.n) {
      const ok = new Set(out.saved);
      setRes(prev => prev.map(r => (ok.has(r.th) ? { ...r, saved: true } : r)));
      toast.success(`${tr('บันทึกคำแปลแล้ว')} ${out.n} ${tr('คำ — เครื่องนี้ใช้ได้ทันที · เครื่องอื่นที่เปิดโหมด EN เห็นตอนเปิดแอปครั้งถัดไป')}`);
    }
    if (out.error) toast.error(`${tr('บันทึกคำแปล')}: ${out.error}`);
  };
  const copyMsg = {
    okMsg: tr('คัดลอกแล้ว — วางใน src/i18n/en.js หลังตรวจ'),
    failMsg: tr('คัดลอกไม่ได้ — เลือกข้อความในกล่องด้านล่างแล้วคัดลอกเอง'),
  };
  const allSavedText = async () => {
    const r = await listEnOverrides();
    if (r.error) { toast.error(`${tr('อ่านคำแปลเสริมไม่ได้')}: ${r.error}`); return null; }
    if (!r.rows.length) { toast.info(tr('ยังไม่มีคำแปลเสริมในฐาน')); return null; }
    return enLines(r.rows);
  };

  return (
    <div style={box}>
      <div style={{ fontSize: 13, color: 'var(--text2)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {tr('คำที่ยังไม่มีคำแปล ที่ระบบเก็บได้ตั้งแต่เปิดแอป')}: <b>{fromApp.length}</b>
        <button type="button" className="pg-btn" style={smallBtn} onClick={() => setFromApp(trMissing())}>{tr('อ่านใหม่')}</button>
        <InfoMore label={tr('คำที่ขาดมาจากไหน')}>
          {tr('ระบบจดคำไทยที่ยังไม่มีคำแปล เฉพาะตอนเปิดหน้าต่างๆ ในโหมดภาษาอังกฤษ — สลับเป็น EN แล้วเดินหน้าที่ต้องการก่อน แล้วกลับมากด "อ่านใหม่"')}
          <br />{tr('หรือวางคำไทยเอง บรรทัดละ 1 คำ ในกล่องด้านล่าง')}
        </InfoMore>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>
          {tr('คำแปลเสริมที่ใช้อยู่ในเครื่องนี้')}: {enOverlaySize()}
        </span>
        <CopyButton style={smallBtn} text={allSavedText} {...copyMsg}>{tr('คัดลอกคำแปลเสริมทั้งหมดเป็นโค้ด en.js')}</CopyButton>
        <InfoMore label={tr('คำแปลเสริมคืออะไร')}>
          {tr('คำที่บันทึกจากหน้านี้เก็บในฐาน (MAIN · i18n_overrides) แล้วใช้ต่อจากพจนานุกรมในโค้ด — ไม่ต้อง deploy · คำที่มีในโค้ดแล้ว ในโค้ดชนะเสมอ')}
          <br />{tr('นักพัฒนาย้ายลงไฟล์ en.js ถาวรได้ด้วยปุ่มคัดลอกนี้ แล้วลบแถวที่ย้ายแล้วออกจากตาราง')}
        </InfoMore>
      </div>
      <textarea style={ta} value={pasted} onChange={e => setPasted(e.target.value)} placeholder={tr('วางคำไทยที่อยากแปล บรรทัดละ 1 คำ (ไม่บังคับ)')} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
        <BusyButton size="sm" onClick={run} disabled={!todo.length} busyLabel={tr('AI กำลังแปล…')}>
          🤖 {`${tr('AI แปล')} ${todo.length} ${tr('คำ')}`}
        </BusyButton>
        <span style={{ color: 'var(--muted)' }}>{tr('รอคิวทั้งหมด')} {queue.length} · {tr('ครั้งละไม่เกิน')} {AI_LIMITS.translateTexts}</span>
        <InfoMore label={tr('ส่งอะไรออกไป')}>{tr(AI_PRIVACY_NOTE)}<br />{tr('ที่ส่ง')}: {tr('ข้อความป้ายภาษาไทยในคิวเท่านั้น')}</InfoMore>
        {err && <span style={{ color: 'var(--amber)' }}>⚠ {err}</span>}
      </div>
      {res.length > 0 && <>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {tr(AI_BADGE)} {res.length} {tr('คำ')} — {tr('ตรวจ/แก้คำแปลในช่องได้ก่อนบันทึก')}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <BusyButton size="sm" onClick={save} disabled={!unsaved.length} busyLabel={tr('กำลังบันทึก…')}>
              {`${tr('บันทึก ใช้งานเลย')} ${unsaved.length} ${tr('คำ')}`}
            </BusyButton>
            <CopyButton style={smallBtn} text={() => enLines(res)} {...copyMsg}>{tr('คัดลอกเป็นโค้ด en.js')}</CopyButton>
          </span>
        </div>
        <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr>
            <th style={{ textAlign: 'left', padding: 4 }}>{tr('ไทย')}</th>
            <th style={{ textAlign: 'left', padding: 4 }}>{tr('อังกฤษ (แก้ได้)')}</th>
            <th style={{ textAlign: 'left', padding: 4, width: 90 }}>{tr('สถานะ')}</th>
          </tr></thead>
          <tbody>{res.map(r => (
            <tr key={r.th} style={{ borderTop: '1px solid var(--border)' }}>
              <td style={{ padding: 4 }}>{r.th}</td>
              <td style={{ padding: 4 }}><input style={inp} value={r.en} onChange={e => edit(r.th, e.target.value)} /></td>
              <td style={{ padding: 4, fontSize: 12, color: r.saved ? 'var(--green)' : 'var(--muted)' }}>
                {r.saved ? `✓ ${tr('บันทึกแล้ว')}` : r.edited ? tr('แก้แล้ว') : tr('ยังไม่บันทึก')}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </>}
    </div>
  );
}

/* ── กลุ่มป้ายที่ AI ชี้ 1 กลุ่ม — เลือกป้ายที่เก็บ + ติ๊กป้ายที่จะรวม แล้วกดรวม ── */
function MergeGroup({ regKey, group, usage, canTeam, actor, onMerged, alias = null, limited = false }) {
  const labels = group.labels;
  const [keep, setKeep] = useState(() => suggestKeep(labels, usage));
  const [pick, setPick] = useState(() => new Set(labels));
  const [blocks, setBlocks] = useState([]);
  const [doneMsg, setDoneMsg] = useState('');
  const merged = labels.filter(l => l !== keep && pick.has(l));

  const runAlias = async () => {
    const plan = planAliases(keep, merged, alias.map);
    if (!plan.add.length) { setBlocks(plan.skip.map(x => `${x.label}: ${tr(x.why)}`)); return; }
    if (limited) {   // หัวหน้าช่าง: ป้าย/ใบของทีมอื่น = ห้ามเปลี่ยนการนับในกราฟของเขา (กฎเดียวกับการรวมแบบเปลี่ยนชื่อ)
      const data = await loadMergeData(regKey, [keep, ...merged]);
      if (data.error) { toast.error(`${tr('อ่านข้อมูลก่อนรวมไม่ได้ — ยังไม่ได้แก้อะไร')}: ${data.error}`); return; }
      const chk = planMerge(regKey, keep, merged, data, canTeam);
      if (chk.blocks.length) { setBlocks(chk.blocks); return; }
    }
    if (!await askConfirm(`${tr('นับรวมในกราฟ/สรุป')}: ${plan.add.join(', ')} → "${plan.main}"\n\n`
      + tr('ใบแจ้งซ่อมและช่องเลือกตอนแจ้งซ่อมยังใช้ชื่อเดิม ไม่มีอะไรถูกเปลี่ยนชื่อ · ยกเลิกได้จากรายการนับรวมท้ายแท็บ'))) return;
    const out = await saveAliases(regKey, plan, actor);
    if (out.ok) {
      toast.success(`${tr('นับรวมในกราฟแล้ว')} ${out.added} ${tr('ป้าย')}`);
      setDoneMsg(`✓ ${tr('นับรวมกับ')} "${plan.main}" ${tr('ในกราฟแล้ว')} (${out.added} ${tr('ป้าย')})`);
    } else toast.error(`${tr('บันทึกการนับรวมไม่ครบ')}: ${out.error || ''}`);
    onMerged();
  };

  const run = async () => {
    setBlocks([]);
    if (alias) return runAlias();
    const data = await loadMergeData(regKey, [keep, ...merged]);
    if (data.error) { toast.error(`${tr('อ่านข้อมูลก่อนรวมไม่ได้ — ยังไม่ได้แก้อะไร')}: ${data.error}`); return; }
    const plan = planMerge(regKey, keep, merged, data, canTeam);
    if (plan.blocks.length) { setBlocks(plan.blocks); return; }
    if (!await askConfirm(mergeConfirmText(tr(REG_LABEL[regKey]), keep, merged, plan, { teamName: deptNameOf }))) return;
    const out = await runMerge(regKey, keep, merged, plan, actor);
    const msg = `${tr('ทะเบียน')} ${out.done?.reg || 0} · ${tr('ใบซ่อม')} ${out.done?.orders || 0}${out.done?.maps ? ` · ${tr('สัญญาณเครื่อง')} ${out.done.maps}` : ''}`;
    if (out.ok) { toast.success(`${tr('รวมป้ายแล้ว')} — ${msg}`); setDoneMsg(`✓ ${tr('รวมเป็น')} "${keep}" ${tr('แล้ว')} (${msg})`); }
    else toast.error(`${tr('รวมป้ายไม่ครบ')}: ${out.error || ''} (${msg})`);
    onMerged();
  };

  return (
    <div style={{ borderLeft: '3px solid var(--accent)', padding: '6px 10px', fontSize: 13, display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {labels.map(l => {
          const isKeep = l === keep;
          return (
            <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 999,
              background: isKeep ? 'var(--accent-dim)' : 'var(--bg2)', border: `1px solid ${isKeep ? 'var(--accent)' : 'var(--border)'}` }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }} title={tr('เก็บป้ายนี้')}>
                <input type="radio" name={`keep-${labels.join('|')}`} checked={isKeep} disabled={!!doneMsg} onChange={() => setKeep(l)} />
                {l}
              </label>
              {usage[l] ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{usage[l]} {tr('แถว')}</span> : null}
              {!isKeep && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, color: 'var(--text2)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={pick.has(l)} disabled={!!doneMsg}
                    onChange={e => setPick(prev => { const n = new Set(prev); if (e.target.checked) n.add(l); else n.delete(l); return n; })} />
                  {tr('รวม')}
                </label>
              )}
            </span>
          );
        })}
      </div>
      {group.reason && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{group.reason}</div>}
      {doneMsg
        ? <div style={{ fontSize: 12, color: 'var(--green)' }}>{doneMsg}</div>
        : <div>
          <BusyButton size="sm" onClick={run} disabled={!keep || !merged.length || !!alias?.error} busyLabel={tr('กำลังรวม…')}>
            {alias
              ? `${tr('นับรวม')} ${merged.length} ${tr('ป้ายกับ')} "${keep}" ${tr('ในกราฟ')}`
              : `${tr('รวม')} ${merged.length} ${tr('ป้ายเข้า')} "${keep}"`}
          </BusyButton>
        </div>}
      {blocks.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--amber)', display: 'grid', gap: 2 }}>
          {blocks.map(b => <div key={b}>⚠ {b}</div>)}
          <div style={{ color: 'var(--muted)' }}>{tr('ยังไม่ได้แก้อะไร')}</div>
        </div>
      )}
    </div>
  );
}

/** หัวหน้าช่างย้อน/ยกเลิกได้เฉพาะรายการที่ตัวเองทำ (ของคนอื่นอาจเป็นของทีมอื่น) · admin ได้ทุกแถว */
const canUndoRow = (r, actor, limited) => !limited || (!!actor.name && r.by_name === actor.name);

/* ── ป้ายที่นับรวมเฉพาะในกราฟ (label_alias) — ยกเลิกได้ทีละคู่ ── */
function AliasList({ alias, actor, onChanged, limited }) {
  if (alias.error) {
    return (
      <div style={{ fontSize: 12, color: 'var(--amber)' }}>
        ⚠ {tr('ยังอ่านตารางนับรวมในกราฟไม่ได้ (ต้องลง migration label_alias ก่อน) — ปุ่มนับรวมใช้ไม่ได้ กราฟนับเหมือนเดิม')}: {alias.error}
      </div>
    );
  }
  if (!alias.rows.length) return null;
  const drop = async (r) => {
    if (!await askConfirm(`${tr('ยกเลิกการนับรวม')} "${r.alias}" → "${r.main}"\n\n${tr('กราฟ/สรุปจะกลับไปนับแยกเหมือนเดิม ใบแจ้งซ่อมไม่ถูกแตะ')}`)) return;
    const out = await removeAlias(r.id, actor);
    if (out.ok) toast.success(tr('ยกเลิกการนับรวมแล้ว'));
    else toast.error(`${tr('ยกเลิกไม่สำเร็จ')}: ${out.error}`);
    onChanged();
  };
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)' }}>
        {tr('ป้ายที่นับรวมในกราฟ')} ({alias.rows.length}) — {tr('ใบแจ้งซ่อมยังแสดงชื่อเดิมที่คนแจ้งเลือก')}
      </div>
      {alias.rows.map(r => (
        <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, padding: '4px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ color: 'var(--muted)' }}>{fmtDateTime(r.created_at)}</span>
          <span>{r.alias}</span> → <b>{r.main}</b>
          <span style={{ color: 'var(--muted)' }}>{r.by_name || ''}</span>
          <span style={{ marginLeft: 'auto' }}>{canUndoRow(r, actor, limited) && <BusyButton size="sm" onClick={() => drop(r)} busyLabel={tr('กำลังยกเลิก…')}>{tr('ยกเลิก')}</BusyButton>}</span>
        </div>
      ))}
    </div>
  );
}

function MergeHistory({ version, actor, onUndone, limited }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    loadMergeLog().then(r => { if (!alive) return; setRows(r.rows); setErr(r.error || ''); });
    return () => { alive = false; };
  }, [version]);
  const undo = async (r) => {
    if (!await askConfirm(`${tr('ย้อนการรวมป้าย')} "${r.keep_label}" ← ${(r.merged_labels || []).join(', ')}\n\n`
      + tr('ทะเบียน/ใบซ่อม/สัญญาณเครื่องที่ถูกแก้ตอนรวม จะกลับเป็นค่าเดิม (แถวที่ถูกแก้ต่อหลังจากนั้นไม่โดนทับ)'))) return;
    const out = await undoMerge(r.id, actor);
    if (out.ok) toast.success(`${tr('ย้อนแล้ว')} — ${tr('ทะเบียน')} ${out.done.reg} · ${tr('ใบซ่อม')} ${out.done.orders}`);
    else toast.error(`${tr('ย้อนไม่สำเร็จ')}: ${out.error}`);
    onUndone();
  };
  if (err) return <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠ {tr('อ่านประวัติการรวมไม่ได้')}: {err}</div>;
  if (!rows?.length) return null;
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)' }}>{tr('ประวัติการรวมป้าย')}{limited ? ` — ${tr('ย้อนได้เฉพาะที่คุณทำเอง')}` : ''}</div>
      {rows.map(r => (
        <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, padding: '4px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ color: 'var(--muted)' }}>{fmtDateTime(r.created_at)}</span>
          <span>{tr(REG_LABEL[r.registry] || r.registry)}:</span>
          <b>"{r.keep_label}"</b> ← {(r.merged_labels || []).join(', ')}
          <span style={{ color: 'var(--muted)' }}>{r.by_name || ''}</span>
          {r.status === 'partial' && <span style={{ color: 'var(--amber)' }}>⚠ {tr('แก้ไม่ครบ')}</span>}
          {r.undone_at
            ? <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{tr('ย้อนแล้ว')} {fmtDateTime(r.undone_at)}</span>
            : <span style={{ marginLeft: 'auto' }}>{canUndoRow(r, actor, limited) && <BusyButton size="sm" onClick={() => undo(r)} busyLabel={tr('กำลังย้อน…')}>{tr('ย้อน')}</BusyButton>}</span>}
        </div>
      ))}
    </div>
  );
}

function DuplicatesPanel({ limited }) {
  const { role, sections, mtnTeams, allUnits, fullName } = useContext(UserContext);
  const [regKey, setRegKey] = useState(REGISTRIES[0].key);
  const reg = REGISTRIES.find(r => r.key === regKey);
  const regs = REGISTRIES.filter(r => !(limited && r.fullOnly));
  const [labels, setLabels] = useState(null);   // null = กำลังโหลด
  const [usage, setUsage] = useState({});       // ป้าย → จำนวนแถวในทะเบียน (ใช้เสนอป้ายที่เก็บ)
  const [loadErr, setLoadErr] = useState('');
  const [groups, setGroups] = useState(null);
  const [broad, setBroad] = useState([]);       // ป้ายกว้างที่ AI จับคู่กับป้ายชัด → พิจารณาแยกเป็นหัวข้อย่อย (ไม่ให้รวม)
  const [err, setErr] = useState('');
  const [ver, setVer] = useState(0);
  const aliasMode = ALIAS_REGS.has(reg.key);
  const [alias, setAlias] = useState({ rows: [], error: null, map: new Map() });   // นับรวมในกราฟ (เฉพาะ ALIAS_REGS)

  const userTeams = useMemo(() => teamsForUser(mtnTeams, sections), [mtnTeams, sections]);
  const canTeam = useCallback(t => canWriteTeam(userTeams, t, { role, allUnits }).ok, [userTeams, role, allUnits]);
  const actor = useMemo(() => ({ name: fullName || null }), [fullName]);

  useEffect(() => {
    let alive = true;
    setLabels(null); setLoadErr(''); setErr('');
    fetchAllRows(supabaseDR, MERGE_REGS[reg.key].src, reg.cols).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setLoadErr(error.message || String(error)); setLabels([]); return; }
      const active = (data || []).filter(r => r.is_active !== false);
      const u = {};
      for (const r of active) { const l = String(reg.pick(r) ?? '').trim(); if (l) u[l] = (u[l] || 0) + 1; }
      setUsage(u);
      setLabels(duplicateInput(active.map(reg.pick)));
    });
    return () => { alive = false; };
  }, [reg, ver]);
  useEffect(() => { setGroups(null); setBroad([]); }, [reg]);
  useEffect(() => {
    if (!aliasMode) return undefined;
    let alive = true;
    loadAliases(reg.key).then(r => { if (alive) setAlias({ ...r, map: aliasMap(r.rows) }); });
    return () => { alive = false; };
  }, [reg, ver, aliasMode]);
  // กลุ่มที่นับรวมกันในกราฟหมดแล้ว = ไม่ต้องให้ AI ชี้ซ้ำ
  const skipResolved = r => (aliasMode && r.ok ? { ...r, result: dropResolvedGroups(asList(r.result), alias.map) } : r);

  const run = async () => {
    if (!labels?.length) return;
    setErr('');
    const r = skipResolved(await aiAssist('duplicates', { labels }));
    if (!r.ok) { setErr(r.error); return; }
    const found = asList(r.result).filter(g => Array.isArray(g?.labels) && g.labels.length >= 2);
    if (!reg.splitBroad) { setGroups(found); setBroad([]); return; }
    const split = splitBroadGroups(found);
    setGroups(split.groups); setBroad(split.broad);
  };
  const reload = () => setVer(v => v + 1);

  return (
    <div style={box}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
        <select value={regKey} onChange={e => setRegKey(e.target.value)} style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }}>
          {regs.map(r => <option key={r.key} value={r.key}>{tr(r.label)}</option>)}
        </select>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
          {labels == null ? tr('กำลังโหลด…') : loadErr ? '' : `${labels.length} ${tr('ป้าย')}${labels.length >= AI_LIMITS.duplicateLabels ? ` (${tr('ส่งได้ไม่เกิน')} ${AI_LIMITS.duplicateLabels})` : ''}`}
        </span>
        <BusyButton size="sm" onClick={run} disabled={!labels?.length} busyLabel={tr('AI กำลังตรวจ…')}>
          🤖 {tr('ให้ AI ชี้ป้ายที่อาจซ้ำ')}
        </BusyButton>
        <InfoMore label={tr('ส่งอะไรออกไป')}>{tr(AI_PRIVACY_NOTE)}<br />{tr('ที่ส่ง')}: {tr('ชื่อป้ายในทะเบียนที่เลือกเท่านั้น')}</InfoMore>
        <InfoMore label={tr('รวมป้ายแล้วเกิดอะไรขึ้น')}>
          {tr('ลักษณะปัญหา: นับรวมเฉพาะในกราฟ/สรุป (พาเรโตรวมเป็นแท่งเดียว) · ใบแจ้งซ่อม ทะเบียน และช่องเลือกตอนแจ้งซ่อมยังใช้ชื่อเดิม · ยกเลิกได้จากรายการท้ายแท็บ')}
          <br />{tr('กลุ่มปัญหา: เปลี่ยนชื่อในทะเบียน + ใบแจ้งซ่อมเก่าที่ใช้ชื่อเดิมเปลี่ยนตาม (พาเรโตรวมเป็นแท่งเดียว) · แถวที่ซ้ำเป๊ะกับป้ายที่เก็บถูกปิดใช้')}
          {!limited && <><br />{tr('ประเภท Downtime: แถวที่รวมถูกเปลี่ยนชื่อ + ปิดใช้ (ไม่แตะรายการ downtime เดิม — ประวัติยังใช้ค่าตั้งของแถวเดิม) · สัญญาณเครื่องที่ผูกไว้ย้ายไปป้ายที่เก็บ')}</>}
          <br />{tr('ทุกครั้งจดไว้ในประวัติท้ายแท็บนี้ — กดย้อนได้')}
        </InfoMore>
        {err && <span style={{ color: 'var(--amber)', fontSize: 12 }}>⚠ {err}</span>}
      </div>
      {loadErr && <div style={{ color: 'var(--red)', fontSize: 12 }}>⚠ {tr('อ่านทะเบียนไม่ได้')}: {loadErr}</div>}
      {groups && (groups.length === 0
        ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('AI ไม่พบกลุ่มที่น่าจะซ้ำ')}</div>
        : <>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)' }}>
            {tr(AI_BADGE)} {groups.length} {tr('กลุ่ม')} — {tr('เลือกป้ายที่จะเก็บ (◉) ติ๊กป้ายที่จะรวม แล้วกดรวม · ไม่ใช่เรื่องเดียวกันก็ข้ามไป')}
          </div>
          {groups.map(g => (
            <MergeGroup key={`${regKey}:${g.labels.join('|')}`} regKey={regKey} group={g} usage={usage}
              canTeam={canTeam} actor={actor} onMerged={reload} alias={aliasMode ? alias : null} limited={limited} />
          ))}
        </>)}
      {groups && broad.length > 0 && (
        <div style={{ border: '1px dashed var(--amber-line)', borderRadius: 'var(--r-md)', padding: 10, background: 'var(--amber-dim)', display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--amber)' }}>
            {tr('ป้ายกว้าง')} {broad.length} {tr('ป้าย')} — {tr('บอกแค่ว่ามีปัญหา ไม่บอกว่าปัญหาอะไร · ไม่รวมกับป้ายที่ระบุชัด ควรพิจารณาแยกเป็นหัวข้อย่อย')}
          </div>
          {broad.map(b => (
            <div key={b.label} style={{ fontSize: 13, display: 'grid', gap: 2 }}>
              <div style={{ fontWeight: 700 }}>
                {b.label}{usage[b.label] ? <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}> · {usage[b.label]} {tr('แถว')}</span> : null}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('AI เห็นว่าใกล้กับ')}: {b.near.join(' · ')}</div>
            </div>
          ))}
        </div>
      )}
      <MergeHistory version={ver} actor={actor} onUndone={reload} limited={limited} />
      {aliasMode && <AliasList alias={alias} actor={actor} onChanged={reload} limited={limited} />}
    </div>
  );
}

export default function AiAssist() {
  const ok = useCanAi();
  const { role } = useContext(UserContext);
  const limited = !canAiFull(role);   // หัวหน้าช่าง: ไม่มีแท็บแปลคำ (เปลี่ยนให้ทุกคน · ฐานรับเฉพาะ ai:assist)
  const tabs = limited ? TABS.filter(t => t.key !== 'translate') : TABS;
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0].key);
  return (
    <Page width="form">
      <PageHeader title={tr('ผู้ช่วย AI (ต้นแบบ)')} icon="🤖"
        tabs={tabs} tab={tab} onTab={setTab} />
      {!ok
        ? <div style={{ ...box, color: 'var(--amber)', fontSize: 13 }}>⚠ {tr('บัญชีนี้ยังไม่มีสิทธิ์ใช้ผู้ช่วย AI (ai:assist) — ตั้งได้ที่ /permissions')}</div>
        : tab === 'duplicates' ? <DuplicatesPanel limited={limited} /> : <TranslatePanel />}
    </Page>
  );
}
