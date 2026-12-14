/* 📐 แม่แบบกรุ๊ป — จอของ super user (ระบบกรุ๊ป · 18/12)
   แก้ "ค่ากรุ๊ป" ของตารางค่าตั้งต่อไซต์ (grp.config_tables · E4) ทั้งฐาน Main + DR และเลือกโรงงานที่ปฏิทินเป็นแม่แบบ (D4)
   · ไซต์ที่ "ทับค่าไว้" ไม่เปลี่ยนตาม — จอบอกว่าไซต์ไหนทับอยู่ (แก้แม่แบบ = มีผลกับไซต์ที่ยังใช้ค่ากรุ๊ปเท่านั้น)
   · ด่านจริงอยู่ RPC ฝั่งฐาน (grp_cfg_template_* / grp_calendar_template_* · super user เท่านั้น) — จอแค่วาด + ส่ง
   · ทะเบียนเอกสาร (doc_forms) / สิทธิ์ role มีจอของตัวเองแล้ว (/doc-forms · /permissions ช่อง "ตั้งให้: แม่แบบกรุ๊ป")
   migration: inet/migrations/group/20261218a_grp_template_admin_both.sql */
import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import NoticeBar from '../../components/NoticeBar';
import { checkWrite } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fmtDateTime } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { templateEditableCols, templatePatch, TEMPLATE_TABLE_LABEL, TEMPLATE_COL_LABEL } from '../../utils/groupTemplates';

const DBS = [
  { key: 'main', client: supabase, label: 'ฐาน Main' },
  { key: 'dr', client: supabaseDR, label: 'ฐาน DR' },
];

function TemplateRow({ db, t, row, siteName, onSaved }) {
  const cols = useMemo(() => templateEditableCols(t.cols), [t.cols]);
  const [draft, setDraft] = useState(() => Object.fromEntries(cols.map(c => [c.name, row[c.name]])));
  const [busy, setBusy] = useState(false);
  const id = String(row[t.id_col]);
  const ov = (t.overrides || []).find(o => o.id === id)?.sites || [];
  const patch = templatePatch(cols, row, draft);
  const changed = Object.keys(patch).filter(k => k !== 'updated_at');
  const save = async () => {
    if (!changed.length) return;
    const confirmTitle = tr('บันทึกค่ากรุ๊ป');
    const confirmMsg = `${tr(TEMPLATE_TABLE_LABEL[t.table] || t.why)} — ${changed.map(k => tr(TEMPLATE_COL_LABEL[k] || k)).join(', ')}\n`
      + (ov.length ? `${tr('ไซต์ที่ทับค่าไว้จะไม่เปลี่ยนตาม')}: ${ov.map(siteName).join(', ')}` : tr('ทุกไซต์ใช้ค่ากรุ๊ปอยู่ — มีผลทุกไซต์ทันที'));
    if (!await askConfirm({ title: confirmTitle, message: confirmMsg, okLabel: tr('บันทึก') })) return;
    setBusy(true);
    const res = await db.client.rpc('grp_cfg_template_save', { p_table: t.table, p_id: id, p_patch: patch });
    setBusy(false);
    if (!checkWrite(res, confirmTitle)) return;
    toast.success(tr('บันทึกค่ากรุ๊ปแล้ว'));
    onSaved();
  };
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 8 }}>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {cols.map(c => (
          <label key={c.name} style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
            {tr(TEMPLATE_COL_LABEL[c.name] || c.name)}
            {c.kind === 'bool'
              ? <input type="checkbox" checked={!!draft[c.name]} onChange={e => setDraft(d => ({ ...d, [c.name]: e.target.checked }))} />
              : <input type={c.kind === 'num' ? 'number' : 'text'} value={draft[c.name] ?? ''} step="any"
                  onChange={e => setDraft(d => ({ ...d, [c.name]: e.target.value }))} />}
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <span style={{ flex: 1, fontSize: 12, color: 'var(--muted)' }}>
          {cols.length === 0 ? tr('ตารางนี้ไม่มีช่องที่แก้ได้')
            : ov.length ? `${tr('ไซต์ที่ทับค่านี้ (ไม่เปลี่ยนตามแม่แบบ)')}: ${ov.map(siteName).join(', ')}`
              : tr('ยังไม่มีไซต์ไหนทับ — ทุกไซต์ใช้ค่านี้')}
        </span>
        <button className="pg-btn primary" disabled={!changed.length || busy} onClick={save}>{busy ? tr('กำลังบันทึก…') : tr('บันทึก')}</button>
      </div>
    </div>
  );
}

function CalendarTemplate() {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.rpc('grp_calendar_template_info').then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr(error.message); return; }
      setErr(''); setInfo(data); setPick(data?.template || '');
    });
    return () => { alive = false; };
  }, []);
  if (err) return <NoticeBar tone="bad">{tr('อ่านปฏิทินแม่แบบไม่ได้')}: {err}</NoticeBar>;
  if (!info) return <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>;
  const plants = info.plants || [];
  const cur = plants.find(p => p.id === info.template);
  const save = async () => {
    const to = plants.find(p => p.id === pick);
    if (!to || to.id === info.template) return;
    const confirmTitle = tr('เปลี่ยนปฏิทินแม่แบบ');
    const confirmMsg = `${cur?.name || '—'} → ${to.name}\n${tr('ไซต์ที่ยังไม่มีปฏิทินของตัวเองจะเห็นวันหยุดของ')} ${to.name} ${tr('แทน · ไซต์ที่มีปฏิทินแล้วไม่กระทบ')}`;
    if (!await askConfirm({ title: confirmTitle, message: confirmMsg, okLabel: confirmTitle })) return;
    setBusy(true);
    const res = await supabase.rpc('grp_calendar_template_set', { p_plant: to.id });
    setBusy(false);
    if (!checkWrite(res, confirmTitle)) return;
    setInfo(res.data);
    toast.success(tr('เปลี่ยนปฏิทินแม่แบบแล้ว'));
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 13 }}>
        {tr('ตอนนี้')}: <b>{cur ? cur.name : tr('ยังไม่ได้ตั้ง')}</b>
        {cur ? <span style={{ color: 'var(--muted)' }}> · {cur.days} {tr('วัน')}{cur.last ? ` · ${tr('ถึง')} ${cur.last}` : ''}</span> : null}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={pick} onChange={e => setPick(e.target.value)} style={{ minWidth: 220 }}>
          {plants.map(p => (
            <option key={p.id} value={p.id} disabled={!p.days}>{p.name} · {p.days ? `${p.days} ${tr('วัน')}` : tr('ยังไม่มีปฏิทิน')}</option>
          ))}
        </select>
        <button className="pg-btn primary" disabled={busy || !pick || pick === info.template} onClick={save}>{busy ? tr('กำลังบันทึก…') : tr('ใช้เป็นแม่แบบ')}</button>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('โรงงานที่ยังไม่มีปฏิทินเลือกไม่ได้ (แม่แบบว่าง = ทุกวัน จ-ศ เป็นวันทำงานเงียบๆ)')}</div>
    </div>
  );
}

export default function GroupTemplates({ sites = [] }) {
  const [lists, setLists] = useState({});
  const [logs, setLogs] = useState([]);
  const [rev, setRev] = useState(0);
  const nameOf = useMemo(() => {
    const m = new Map(sites.map(s => [s.id, s.name]));
    return (id) => m.get(id) || String(id).slice(0, 8);
  }, [sites]);
  useEffect(() => {
    let alive = true;
    Promise.all(DBS.map(async (d) => {
      const [l, g] = await Promise.all([d.client.rpc('grp_cfg_template_list'), d.client.rpc('grp_cfg_template_log', { p_limit: 20 })]);
      return [d.key, l, (g.data || []).map(x => ({ ...x, db: d.label }))];
    })).then((res) => {
      if (!alive) return;
      setLists(Object.fromEntries(res.map(([k, l]) => [k, l.error ? { err: l.error.message } : { tables: l.data?.tables || [] }])));
      setLogs(res.flatMap(([, , g]) => g).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 20));
    });
    return () => { alive = false; };
  }, [rev]);
  const reload = () => setRev(r => r + 1);
  const loading = DBS.some(d => !lists[d.key]);
  return (
    <div className="card" style={{ padding: 14, display: 'grid', gap: 12, alignContent: 'start' }}>
      <div>
        <b style={{ fontSize: 15 }}>📐 {tr('แม่แบบกรุ๊ป')}</b>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
          {tr('ค่าที่ทุกไซต์ใช้ จนกว่าไซต์นั้นจะตั้งของตัวเอง · ไซต์ที่ทับค่าไว้ไม่เปลี่ยนตาม · สิทธิ์ role แก้ที่หน้า "สิทธิ์" (ตั้งให้: แม่แบบกรุ๊ป) · ทะเบียนเอกสารแก้ที่หน้าทะเบียนเอกสาร')}
        </div>
      </div>
      {loading && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>}
      {!loading && DBS.map(d => {
        const l = lists[d.key];
        if (l.err) return <NoticeBar key={d.key} tone="bad">{tr(d.label)}: {tr('อ่านแม่แบบไม่ได้')} — {l.err}</NoticeBar>;
        return l.tables.map(t => (
          <div key={`${d.key}:${t.table}`} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14 }}>{tr(TEMPLATE_TABLE_LABEL[t.table] || t.why)}</b>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(d.label)} · {t.table}</span>
            </div>
            {t.rows.length === 0
              ? <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>{tr('ยังไม่มีค่ากรุ๊ปของตารางนี้')}</div>
              : t.rows.map(r => (
                <TemplateRow key={`${String(r[t.id_col])}:${rev}`} db={d} t={t} row={r} siteName={nameOf} onSaved={reload} />
              ))}
          </div>
        ));
      })}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
        <b style={{ fontSize: 14 }}>📅 {tr('ปฏิทินแม่แบบ')}</b>
        <div style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 8px' }}>{tr('ไซต์ที่ยังไม่มีปฏิทินของตัวเอง เห็นวันหยุดของโรงงานนี้ (อ่านอย่างเดียว) จนกว่าจะกด "เริ่มปฏิทินของไซต์"')}</div>
        <CalendarTemplate />
      </div>
      {logs.length > 0 && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
          <b style={{ fontSize: 14 }}>🕘 {tr('ประวัติการแก้แม่แบบ')}</b>
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginTop: 6 }}>
            <tbody>
              {logs.map(g => (
                <tr key={`${g.db}:${g.id}`} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '4px', whiteSpace: 'nowrap', color: 'var(--muted)' }}>{fmtDateTime(g.at)}</td>
                  <td style={{ padding: '4px' }}>{tr(TEMPLATE_TABLE_LABEL[g.table_name] || g.table_name)}</td>
                  <td style={{ padding: '4px' }}>
                    {Object.keys(g.after || {}).filter(k => k !== 'updated_at').map(k => (
                      <div key={k}>{tr(TEMPLATE_COL_LABEL[k] || k)}: {String(g.before?.[k] ?? '—')} → <b>{String(g.after[k] ?? '—')}</b></div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
