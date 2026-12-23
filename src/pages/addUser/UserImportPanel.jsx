/* 📥 นำเข้าบัญชีผู้ใช้จาก CSV — 1 ไฟล์ต่อบริษัท (ระบบกรุ๊ป · 2026-12-24 · คำสั่ง user)
   user เคาะ: "ให้ระบบสุ่มรหัส และต้องมีในทะเบียนพนักงานก่อน"
   ① อ่านไฟล์ → ② ตรวจทีละแถว (`planUserImport` · ยังไม่เขียนอะไร) → ③ กดยืนยัน = เขียนเฉพาะแถวที่ผ่าน
   → ④ ไฟล์ผล (อีเมล + รหัสผ่านที่สุ่ม · โชว์ครั้งเดียว) ให้ admin บริษัทแจกเอง (ระบบไม่ส่งอีเมล)
   กฎทั้งหมดอยู่ `src/utils/userImport.js` · สร้างบัญชีผ่าน edge `create-user` ตัวเดิม (ด่านโรงงาน grp_user_target อยู่ฝั่ง server)
   📄 docs/modules/group-platform.md §นำเข้าบัญชีผู้ใช้ */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import NoticeBar from '../../components/NoticeBar';
import { ImportButton, ImportInfo, WrongFileNote } from '../../components/ImportKit';
import { whichImport } from '../../utils/importRegistry';
import { readUserImport, planUserImport, planSummary, genPassword, cryptoRand, parseCsvRows, USER_IMPORT_HEADERS } from '../../utils/userImport';
import { fetchByIds } from '../../utils/fetchByIds';
import { syncPatch } from '../../utils/identitySync';
import { positionKeyOf, positionsSync, positionLabel } from '../../utils/positions';
import { ROLE_OPTIONS, roleLabel } from '../../utils/roleMeta';
import { downloadCsvDoc, csvText, csvDocName } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import { orgChainOf } from '../../utils/userPlant';
import { getWorkDate } from '../../utils/workDate';

const ACT = {
  create: { label: 'สร้างใหม่', color: 'var(--green)' },
  update: { label: 'แก้', color: 'var(--blue)' },
  same:   { label: 'ไม่เปลี่ยน', color: 'var(--muted)' },
  error:  { label: 'ผิด · ข้าม', color: 'var(--red)' },
};
const ROLE_VALUES = ROLE_OPTIONS.map(r => r.value);

export default function UserImportPanel({ users, nodes, allowedPlantIds, onClose, onDone }) {
  const fileRef = useRef(null);
  const [plan, setPlan] = useState(null);       // [{…แถว, action, reason, emp, plant, patch}]
  const [fileName, setFileName] = useState('');
  const [readErr, setReadErr] = useState(null);
  const [wrong, setWrong] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState(null); // [{ rowNo, email, name, action, ok, msg, password }]

  useEffect(() => { loadDocForms(); }, []);

  const template = () => downloadCsvDoc('csv_user_import_template', 'user-import-template',
    csvText(USER_IMPORT_HEADERS, [['2109001', 'ชื่อ สกุล (ไม่ใช้ตัดสิน)', 'name.s@company', '', 'supervisor']]));

  const read = async (file) => {
    if (!file) return;
    setReadErr(null); setWrong(null); setPlan(null); setResults(null); setFileName(file.name);
    const text = await file.text();
    const parsed = readUserImport(text);
    if (parsed.error) {
      const k = whichImport([{ name: file.name, rows: parseCsvRows(text).slice(0, 60) }], 'user_accounts');
      if (k) setWrong(k); else setReadErr(parsed.error);
      return;
    }
    if (!parsed.rows.length) { setReadErr(tr('ไฟล์ไม่มีแถวข้อมูล (มีแต่หัวคอลัมน์)')); return; }
    const codes = [...new Set(parsed.rows.map(r => r.empCode).filter(Boolean))];
    const { rows: emps, errors } = await fetchByIds(codes, (part) => supabase.from('employees')
      .select('id, employee_id_code, name, team, line_id, section, position, org_node_id')
      .eq('is_active', true).in('employee_id_code', part));
    // 🔴 อ่านทะเบียนพนักงานไม่ครบ = ห้ามตัดสิน (ทุกแถวจะกลายเป็น "ไม่มีในทะเบียน" = จอโกหก)
    if (errors?.length) { setReadErr(`${tr('อ่านทะเบียนพนักงานไม่สำเร็จ')}: ${errors[0]}`); return; }
    const pos = positionsSync();
    setPlan(planUserImport(parsed.rows, {
      employees: emps, users, roles: ROLE_VALUES, nodes,
      allowedPlants: allowedPlantIds ? new Set(allowedPlantIds.map(String)) : null,
      positionKeyOf, positionKeys: new Set(pos.map(p => p.key)),
    }));
  };

  const sum = plan ? planSummary(plan) : null;
  const todo = plan ? plan.filter(p => p.action === 'create' || p.action === 'update') : [];

  const run = async () => {
    if (!todo.length) return;
    setBusy(true); setProgress(0);
    const { data: { session } } = await supabase.auth.getSession();
    const out = [];
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i];
      const base = { rowNo: p.rowNo, email: p.email, name: p.emp?.name || '', action: p.action, ok: false, msg: '', password: '' };
      try {
        if (p.action === 'create') {
          const password = genPassword(cryptoRand, 10);
          const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
            body: JSON.stringify({
              email: p.email, password, role: p.role, full_name: p.emp.name || null,
              position: p.patch.position, section: p.emp.section || null, sections: [],
              team: p.emp.team || null, line_id: p.emp.line_id || null, org_node_id: p.emp.org_node_id,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          base.password = password;
          // ผูกกับพนักงาน + สังกัดตามทะเบียน (syncPatch เขียนเฉพาะช่องที่ทะเบียนมีค่า) — ล้ม = บอก ห้ามเงียบ
          const link = await supabase.from('profiles')
            .update({ employee_id: p.emp.id, account_kind: 'person', ...syncPatch(p.emp) })
            .eq('id', data.user?.id).select('id');
          if (link.error || !link.data?.length) {
            base.ok = true;
            base.msg = `${tr('สร้างบัญชีแล้ว แต่ผูกกับพนักงานไม่สำเร็จ — ผูกเองในหน้าแก้ไข')}${link.error ? `: ${link.error.message}` : ''}`;
          } else { base.ok = true; base.msg = tr('สร้างแล้ว'); }
        } else {
          const upd = await supabase.from('profiles')
            .update({ ...p.patch, ...syncPatch(p.emp) }).eq('id', p.user.id).select('id');
          if (upd.error) throw new Error(upd.error.message);
          if (!upd.data?.length) throw new Error(tr('ไม่มีสิทธิ์แก้บัญชีนี้ หรือบัญชีถูกลบไปแล้ว (0 แถว)'));
          base.ok = true; base.msg = tr('แก้แล้ว');
        }
      } catch (e) {
        base.msg = e.message || String(e);
      }
      out.push(base);
      setProgress(i + 1);
    }
    setResults(out);
    setBusy(false);
    onDone?.();
  };

  const downloadResult = () => {
    if (!results) return;
    downloadCsvDoc('csv_user_import_result', `user-import-result_${getWorkDate()}`,
      csvText(['แถว', 'อีเมล login', 'ชื่อ', 'ผล', 'รหัสผ่านตั้งต้น', 'หมายเหตุ'],
        results.map(r => [r.rowNo, r.email, r.name, r.ok ? tr(ACT[r.action].label) : tr('ล้มเหลว'), r.password, r.msg])));
  };
  const nCreated = results ? results.filter(r => r.ok && r.password).length : 0;

  return (
    <Modal title={tr('อัพโหลด บัญชีผู้ใช้')} sub={tr('1 ไฟล์ต่อบริษัท · ตรวจก่อน แล้วค่อยยืนยัน')} width={1100}
      dirty={!!plan && !results} busy={busy} onClose={onClose}
      confirmText={results && nCreated ? tr('ปิดหน้าต่างนี้?\nรหัสผ่านที่สุ่มจะไม่แสดงอีก — ดาวน์โหลดไฟล์ผลแล้วหรือยัง') : undefined}
      footer={<>
        <button type="button" className="pg-btn" onClick={onClose} disabled={busy}>{tr('ปิด')}</button>
        {!results && (
          <BusyButton variant="primary" onClick={run} busy={busy} disabled={!todo.length}
            busyLabel={`${tr('กำลังนำเข้า')} ${progress}/${todo.length}…`}>
            {`${tr('นำเข้า')} ${todo.length} ${tr('แถวที่ผ่าน')}`}
          </BusyButton>
        )}
        {results && <button type="button" className="pg-btn primary" onClick={downloadResult}>{tr('ดาวน์โหลดไฟล์ผล (มีรหัสผ่าน)')}</button>}
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ImportInfo k="user_accounts" sample={{ label: 'ดาวน์โหลดไฟล์ต้นแบบ', onClick: template }} />
        <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6 }}>
          {tr('สังกัด (บริษัท / ส่วนงาน / แผนก / ไลน์ / ทีมกะ) มาจากทะเบียนพนักงานเท่านั้น — พนักงานต้องมีในทะเบียนก่อน · รหัสผ่านระบบสุ่มให้ (เข้าครั้งแรกต้องเปลี่ยน) · admin ตั้งผ่านไฟล์ไม่ได้ · สิทธิ์เข้าถึงข้ามบริษัท / หัวหน้า-รักษาการ ไม่อยู่ในไฟล์นี้')}
          <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', columnGap: 12, rowGap: 2 }}>
            <span>{tr('รหัสชุดสิทธิ์')}:</span>
            {ROLE_OPTIONS.filter(r => r.value !== 'admin').map(r => <span key={r.value} style={{ whiteSpace: 'nowrap' }}><code>{r.value}</code> = {roleLabel(r.value)}</span>)}
          </div>
        </div>
        {!results && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <ImportButton k="user_accounts" onClick={() => fileRef.current?.click()} disabled={busy} />
            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; read(f); }} />
            {fileName && <span style={{ fontSize: 12, color: 'var(--text2)' }}>{fileName}</span>}
          </div>
        )}
        {wrong && <WrongFileNote k={wrong} here="user_accounts" onGo={onClose} />}
        {readErr && <NoticeBar tone="bad">{readErr}</NoticeBar>}

        {plan && !results && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['create', 'update', 'error', 'same'].map(k => (
                <span key={k} style={{ fontSize: 13, fontWeight: 700, padding: '4px 12px', borderRadius: 'var(--r-md)',
                  border: '1px solid var(--border2)', color: ACT[k].color }}>{tr(ACT[k].label)} {sum[k]}</span>
              ))}
              <span style={{ fontSize: 12, color: 'var(--muted)', alignSelf: 'center' }}>{tr('ยังไม่ได้เขียนอะไร — กดนำเข้าด้านล่างเพื่อยืนยัน')}</span>
            </div>
            <div style={{ overflow: 'auto', maxHeight: '50vh' }}>
              <table style={{ minWidth: 900 }}>
                <thead><tr>
                  <th>{tr('แถว')}</th><th>{tr('ผล')}</th><th>{tr('ชื่อ / อีเมล')}</th><th>{tr('ตำแหน่ง')}</th><th>{tr('ชุดสิทธิ์')}</th>
                  <th>SPG</th><th>{tr('บริษัท')}</th><th>{tr('ส่วนงาน')}</th><th>{tr('แผนก')}</th><th>{tr('ทีม')}</th>
                </tr></thead>
                <tbody>
                  {plan.map(p => {
                    if (p.action === 'error') return (
                      <tr key={p.rowNo}>
                        <td>{p.rowNo}</td>
                        <td style={{ color: ACT.error.color, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(ACT.error.label)}</td>
                        <td>{p.emp?.name || p.name || p.empCode}<div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.email}</div></td>
                        <td colSpan={7} style={{ color: 'var(--red)', fontWeight: 600 }}>{tr(p.reason)}</td>
                      </tr>
                    );
                    const ch = orgChainOf({ org_node_id: p.emp.org_node_id }, nodes);
                    const posKey = p.patch?.position || p.user?.position || p.emp.position;
                    return (
                      <tr key={p.rowNo}>
                        <td>{p.rowNo}</td>
                        <td style={{ color: ACT[p.action].color, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(ACT[p.action].label)}</td>
                        <td>{p.emp.name}<div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.email}</div></td>
                        <td>{posKey ? positionLabel(posKey) : '—'}</td>
                        <td>{roleLabel(p.role)}{p.user && p.user.role !== p.role && <div style={{ fontSize: 11, color: 'var(--blue)' }}>← {tr('เดิม')} {roleLabel(p.user.role)}</div>}</td>
                        <td>{ch.spg || '—'}</td><td>{ch.plant || ch.company || '—'}</td>
                        <td>{p.emp.section || '—'}</td><td>{ch.department || '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{p.emp.team ? `Team ${p.emp.team}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {results && (
          <>
            <NoticeBar tone={results.every(r => r.ok) ? 'ok' : 'warn'}>
              {`${tr('นำเข้าเสร็จ')} ${results.filter(r => r.ok).length}/${results.length} ${tr('แถว')}`}
              {nCreated > 0 && ` · ${tr('สร้างบัญชีใหม่')} ${nCreated} — ${tr('รหัสผ่านแสดงครั้งนี้ครั้งเดียว ดาวน์โหลดไฟล์ผลแล้วแจกให้เจ้าตัว (เข้าครั้งแรกต้องเปลี่ยนรหัส)')}`}
            </NoticeBar>
            <div style={{ overflow: 'auto', maxHeight: '50vh' }}>
              <table>
                <thead><tr><th>{tr('แถว')}</th><th>{tr('อีเมล login')}</th><th>{tr('ผล')}</th><th>{tr('รหัสผ่านตั้งต้น')}</th><th>{tr('หมายเหตุ')}</th></tr></thead>
                <tbody>
                  {results.map(r => (
                    <tr key={r.rowNo}>
                      <td>{r.rowNo}</td><td>{r.email}</td>
                      <td style={{ color: r.ok ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>{r.ok ? tr(ACT[r.action].label) : tr('ล้มเหลว')}</td>
                      <td><code>{r.password || '—'}</code></td>
                      <td style={{ color: r.ok ? 'var(--text2)' : 'var(--red)' }}>{r.msg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ชื่อไฟล์ผล')}: {csvDocName('csv_user_import_result', `user-import-result_${getWorkDate()}`)}</div>
          </>
        )}
      </div>
    </Modal>
  );
}
