import { useState, useEffect, useMemo } from 'react';
import PageHeader from '../components/PageHeader';
import Page from '../components/Page';
import useTabParam from '../utils/useTabParam';
import InfoMore from '../components/InfoMore';
import { supabaseDR } from '../supabaseClient';
import fetchAllRows from '../utils/fetchAllRows';
import { tr, trMissing } from '../utils/i18n';
import { toast } from '../components/Toast';
import { AI_LIMITS, AI_PRIVACY_NOTE, AI_BADGE, translateQueue, enLines, duplicateInput, asList } from '../utils/aiAssist';
import { aiAssist } from '../lib/aiAssist';
import { useCanAi } from '../components/AiDraftButton';
import BusyButton from '../components/BusyButton';

/* ── 🤖 ผู้ช่วย AI (admin · 2026-12-15 · คำสั่ง user "1+2+3+6 ลุยเลย") ──
   หน้าเครื่องมือของคนดูแลระบบ 2 แท็บ — ทั้งคู่ "เสนอ" อย่างเดียว ไม่เขียนฐาน/ไฟล์เอง:
   · แปลคำที่ขาด: คำไทยที่ยังไม่มีใน src/i18n/en.js (สะสมจาก trMissing() ตอนเปิดหน้าต่างๆ ในโหมด EN หรือวางเอง)
     → AI แปล → คัดลอกเป็นบรรทัดโค้ดให้นักพัฒนาตรวจแล้ววางใน en.js (พจนานุกรมเป็นไฟล์โค้ด ไม่มีตารางในฐาน)
   · ป้ายที่อาจซ้ำ: อ่านทะเบียนปัญหา/ประเภท downtime (DR) → AI ชี้กลุ่มที่น่าจะเป็นเรื่องเดียวกัน
     → คนในโรงงานตัดสินแล้วไปแก้ที่ทะเบียนเอง (mtn-problem-analysis §รอบ 3: AI ห้ามตั้ง/ยุบหมวดเอง)
   สิทธิ์: เข้าหน้า = `page:/ai-assist` (ไม่ seed = admin) · ปุ่ม AI = `ai:assist` · 📄 docs/modules/ai-assist.md */

const TABS = [
  { key: 'translate', label: 'แปลคำที่ขาด (EN)' },
  { key: 'duplicates', label: 'ป้ายทะเบียนที่อาจซ้ำ' },
];

/* ทะเบียนที่ให้ AI ตรวจ (DR · อ่านอย่างเดียว) — เพิ่มทะเบียน = เพิ่ม 1 แถว */
const REGISTRIES = [
  { key: 'mtn_char', label: 'ลักษณะปัญหา (ใบแจ้งซ่อม)', src: 'mtn_problem_types', cols: 'characteristic', pick: r => r.characteristic,
    fix: '/mtn-repair › ข้อมูลหลัก › ลักษณะปัญหา' },
  { key: 'mtn_group', label: 'กลุ่มปัญหา (ใบแจ้งซ่อม)', src: 'mtn_problem_types', cols: 'group_name', pick: r => r.group_name,
    fix: '/mtn-repair › ข้อมูลหลัก › ลักษณะปัญหา' },
  { key: 'dt_type', label: 'ประเภท Downtime', src: 'dr_downtime_types', cols: 'name_th', pick: r => r.name_th,
    fix: '/daily-report › ตั้งค่า › ประเภท Downtime' },
];

const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 14, background: 'var(--card-surf)', display: 'grid', gap: 10 };
const ta = { width: '100%', minHeight: 90, padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box', fontFamily: 'inherit' };

function TranslatePanel() {
  const [pasted, setPasted] = useState('');
  const [fromApp, setFromApp] = useState(() => trMissing());
  const [res, setRes] = useState([]);
  const [err, setErr] = useState('');
  const queue = useMemo(() => translateQueue([...fromApp, ...pasted.split('\n')]), [fromApp, pasted]);
  const done = useMemo(() => new Set(res.map(r => r.th)), [res]);
  const todo = queue.filter(t => !done.has(t)).slice(0, AI_LIMITS.translateTexts);

  const run = async () => {
    if (!todo.length) return;
    setErr('');
    const r = await aiAssist('translate', { texts: todo });
    if (!r.ok) { setErr(r.error); return; }
    setRes(prev => [...prev, ...asList(r.result).filter(x => x?.th && x?.en)]);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(enLines(res)); toast(tr('คัดลอกแล้ว — วางใน src/i18n/en.js หลังตรวจ'), 'success'); }
    catch { toast(tr('คัดลอกไม่ได้ — เลือกข้อความในกล่องด้านล่างแล้วคัดลอกเอง'), 'error'); }
  };

  return (
    <div style={box}>
      <div style={{ fontSize: 13, color: 'var(--text2)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {tr('คำที่ยังไม่มีคำแปล ที่ระบบเก็บได้ตั้งแต่เปิดแอป')}: <b>{fromApp.length}</b>
        <button type="button" className="pg-btn" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => setFromApp(trMissing())}>{tr('อ่านใหม่')}</button>
        <InfoMore label={tr('คำที่ขาดมาจากไหน')}>
          {tr('ระบบจดคำไทยที่ยังไม่มีคำแปล เฉพาะตอนเปิดหน้าต่างๆ ในโหมดภาษาอังกฤษ — สลับเป็น EN แล้วเดินหน้าที่ต้องการก่อน แล้วกลับมากด "อ่านใหม่"')}
          <br />{tr('หรือวางคำไทยเอง บรรทัดละ 1 คำ ในกล่องด้านล่าง')}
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
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)', display: 'flex', gap: 8, alignItems: 'center' }}>
          {tr(AI_BADGE)} {res.length} {tr('คำ')} — {tr('ตรวจก่อนวาง · ห้ามแก้คีย์ไทย (ต้องตรงกับในโค้ดเป๊ะ)')}
          <button type="button" className="pg-btn" style={{ marginLeft: 'auto', padding: '3px 10px', fontSize: 12 }} onClick={copy}>{tr('คัดลอกเป็นโค้ด en.js')}</button>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr><th style={{ textAlign: 'left', padding: 4 }}>{tr('ไทย')}</th><th style={{ textAlign: 'left', padding: 4 }}>{tr('อังกฤษ (AI)')}</th></tr></thead>
          <tbody>{res.map(r => (
            <tr key={r.th} style={{ borderTop: '1px solid var(--border)' }}><td style={{ padding: 4 }}>{r.th}</td><td style={{ padding: 4 }}>{r.en}</td></tr>
          ))}</tbody>
        </table>
        <textarea readOnly style={{ ...ta, fontFamily: 'monospace', fontSize: 12 }} value={enLines(res)} />
      </>}
    </div>
  );
}

function DuplicatesPanel() {
  const [regKey, setRegKey] = useState(REGISTRIES[0].key);
  const reg = REGISTRIES.find(r => r.key === regKey);
  const [labels, setLabels] = useState(null);   // null = กำลังโหลด
  const [loadErr, setLoadErr] = useState('');
  const [groups, setGroups] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    setLabels(null); setLoadErr(''); setGroups(null); setErr('');
    fetchAllRows(supabaseDR, reg.src, reg.cols).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setLoadErr(error.message || String(error)); setLabels([]); return; }
      setLabels(duplicateInput((data || []).map(reg.pick)));
    });
    return () => { alive = false; };
  }, [reg]);

  const run = async () => {
    if (!labels?.length) return;
    setErr('');
    const r = await aiAssist('duplicates', { labels });
    if (!r.ok) { setErr(r.error); return; }
    setGroups(asList(r.result).filter(g => Array.isArray(g?.labels) && g.labels.length >= 2));
  };

  return (
    <div style={box}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
        <select value={regKey} onChange={e => setRegKey(e.target.value)} style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }}>
          {REGISTRIES.map(r => <option key={r.key} value={r.key}>{tr(r.label)}</option>)}
        </select>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
          {labels == null ? tr('กำลังโหลด…') : loadErr ? '' : `${labels.length} ${tr('ป้าย')}${labels.length >= AI_LIMITS.duplicateLabels ? ` (${tr('ส่งได้ไม่เกิน')} ${AI_LIMITS.duplicateLabels})` : ''}`}
        </span>
        <BusyButton size="sm" onClick={run} disabled={!labels?.length} busyLabel={tr('AI กำลังตรวจ…')}>
          🤖 {tr('ให้ AI ชี้ป้ายที่อาจซ้ำ')}
        </BusyButton>
        <InfoMore label={tr('ส่งอะไรออกไป')}>{tr(AI_PRIVACY_NOTE)}<br />{tr('ที่ส่ง')}: {tr('ชื่อป้ายในทะเบียนที่เลือกเท่านั้น')}</InfoMore>
        {err && <span style={{ color: 'var(--amber)', fontSize: 12 }}>⚠ {err}</span>}
      </div>
      {loadErr && <div style={{ color: 'var(--red)', fontSize: 12 }}>⚠ {tr('อ่านทะเบียนไม่ได้')}: {loadErr}</div>}
      {groups && (groups.length === 0
        ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('AI ไม่พบกลุ่มที่น่าจะซ้ำ')}</div>
        : <>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)' }}>
            {tr(AI_BADGE)} {groups.length} {tr('กลุ่ม')} — {tr('เป็นแค่ข้อสังเกต · คนในโรงงานตัดสินแล้วไปแก้ที่')} {tr(reg.fix)}
          </div>
          {groups.map((g, i) => (
            <div key={i} style={{ borderLeft: '3px solid var(--accent)', padding: '4px 10px', fontSize: 13 }}>
              <div>{g.labels.map(l => <span key={l} style={{ display: 'inline-block', margin: '2px 6px 2px 0', padding: '1px 8px', borderRadius: 999, background: 'var(--bg2)' }}>{l}</span>)}</div>
              {g.reason && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{g.reason}</div>}
            </div>
          ))}
        </>)}
    </div>
  );
}

export default function AiAssist() {
  const ok = useCanAi();
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), 'translate');
  return (
    <Page width="form">
      <PageHeader title={tr('ผู้ช่วย AI (ต้นแบบ)')} icon="🤖"
        tabs={TABS} tab={tab} onTab={setTab} />
      {!ok
        ? <div style={{ ...box, color: 'var(--amber)', fontSize: 13 }}>⚠ {tr('บัญชีนี้ยังไม่มีสิทธิ์ใช้ผู้ช่วย AI (ai:assist) — ตั้งได้ที่ /permissions')}</div>
        : tab === 'duplicates' ? <DuplicatesPanel /> : <TranslatePanel />}
    </Page>
  );
}
