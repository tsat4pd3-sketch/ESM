/* ══ 🏛️ /group-admin — ศูนย์ผู้ดูแลระบบกรุ๊ป (ขั้น E1 · 12/12/2026) · เฉพาะ build INET (`IS_GROUP`) ══════════════
   แท็บแรก (ตอนนี้แท็บเดียว) = "ผู้ดูแล": ใครเป็น super user · ใครเป็น admin ไซต์ไหน · มอบ/ถอด
   · "ไซต์" = โหนดบริษัทหรือโรงงาน **ศักดิ์เท่ากัน** (user 11/12) — admin TSAT ไม่ได้คุม P4
   · admin ไซต์มอบ admin ได้เฉพาะคนในไซต์ตัวเอง · super user มอบได้ทุกไซต์ (D3)
   🔴 ทุกการตัดสินอยู่ฐาน (RPC `grp_*` → ทะเบียนสดใน schema grp) — จอนี้แค่วาด + ส่งคำขอ · ห้ามซ่อนปุ่มแทนด่าน
   · รายชื่อคนมาจาก RPC (ไม่ใช่ <PersonSelect>) เพราะ super user ต้องเห็นคนทุกโรงงาน แต่ RLS ของ profiles ให้เห็นแค่โรงงานบ้าน
   📄 docs/GROUP-ADMIN-DESIGN.md §1 §6 · inet/migrations/group/20261212b_grp_site_admin_main.sql */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { toast } from '../components/Toast';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import NoticeBar from '../components/NoticeBar';
import SearchSelect from '../components/SearchSelect';
import { checkWrite } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { fmtDate } from '../utils/dateFormat';
import { tr } from '../utils/i18n';

const KIND_LABEL = { company: 'บริษัท', plant: 'โรงงาน' };
const siteLabel = (s) => (s ? `${s.name}${s.code ? ` (${s.code})` : ''}` : '');

/** รายชื่อคนที่มอบได้ของไซต์หนึ่ง (โหลดตอนเปิดฟอร์มเท่านั้น) */
function usePeople(siteId, open) {
  const [state, setState] = useState({ rows: [], loading: false, err: '' });
  useEffect(() => {
    if (!open || !siteId) return undefined;
    let alive = true;
    setState(s => ({ ...s, loading: true, err: '' }));
    supabase.rpc('grp_site_people', { p_site: siteId, p_q: null }).then(({ data, error }) => {
      if (!alive) return;
      setState({ rows: Array.isArray(data) ? data : [], loading: false, err: error ? error.message : '' });
    });
    return () => { alive = false; };
  }, [siteId, open]);
  return state;
}

function PersonPick({ siteId, value, onChange, open }) {
  const { rows, loading, err } = usePeople(siteId, open);
  const options = useMemo(() => rows.map(r => ({ id: r.id, label: r.full_name || r.id })), [rows]);
  if (err) return <NoticeBar tone="bad">{tr('โหลดรายชื่อไม่ได้')}: {err}</NoticeBar>;
  return (
    <SearchSelect value={value} options={options} maxRows={40}
      placeholder={loading ? tr('กำลังโหลดรายชื่อ…') : tr('ค้นชื่อคน…')}
      emptyText={tr('ไม่พบชื่อนี้ในไซต์')}
      onChange={({ id, opt }) => onChange(id ? { id, name: opt?.label || '' } : null)} />
  );
}

function AddAdminForm({ site, onDone }) {
  const [who, setWho] = useState(null);
  const [ends, setEnds] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!who) return;
    const confirmTitle = tr('มอบ admin ไซต์');
    const confirmMsg = `${tr('ให้')} ${who.name} ${tr('เป็น admin ของ')} ${siteLabel(site)}${ends ? ` ${tr('ถึงวันที่')} ${fmtDate(ends)}` : ''}\n${tr('ตั้งค่าได้เฉพาะไซต์นี้ · ไม่ได้เห็นข้อมูลงานเพิ่ม')}`;
    const ok = await askConfirm({ title: confirmTitle, message: confirmMsg, okLabel: tr('มอบ') });
    if (!ok) return;
    setBusy(true);
    const res = await supabase.rpc('grp_site_admin_add', { p_site: site.id, p_profile: who.id, p_starts: null, p_ends: ends || null, p_note: note.trim() || null });
    setBusy(false);
    if (!checkWrite(res, tr('มอบ admin ไซต์'))) return;
    toast.success(tr('มอบแล้ว — มีผลเมื่อผู้นั้น login ใหม่ หรือภายใน ~1 ชม.'));
    onDone();
  };
  return (
    <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr) minmax(0,2fr) auto', alignItems: 'end', marginTop: 10 }}>
      <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--muted)' }}>{tr('คน')}
        <PersonPick siteId={site.id} open value={who?.id || ''} onChange={setWho} />
      </label>
      <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--muted)' }}>{tr('ถึงวันที่ (ว่าง = ไม่มีกำหนด)')}
        <input type="date" value={ends} onChange={e => setEnds(e.target.value)} />
      </label>
      <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--muted)' }}>{tr('หมายเหตุ')}
        <input value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
      </label>
      <button className="pg-btn primary" disabled={!who || busy} onClick={save}>{busy ? tr('กำลังบันทึก…') : tr('มอบ')}</button>
    </div>
  );
}

function SiteCard({ site, onChanged }) {
  const [adding, setAdding] = useState(false);
  const remove = async (a) => {
    const ok = await askConfirm({ title: tr('ถอด admin ไซต์'), message: `${a.full_name} ${tr('จะไม่เป็น admin ของ')} ${siteLabel(site)} ${tr('อีก')}`, okLabel: tr('ถอด'), danger: true });
    if (!ok) return;
    if (!checkWrite(await supabase.rpc('grp_site_admin_remove', { p_id: a.id }), tr('ถอด admin ไซต์'))) return;
    toast.success(tr('ถอดแล้ว'));
    onChanged();
  };
  return (
    <div className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>{siteLabel(site)}</b>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(KIND_LABEL[site.kind] || site.kind)}{site.parent ? ` · ${tr('ใต้')} ${site.parent}` : ''}</span>
        <span style={{ flex: 1 }} />
        <button className="pg-btn sm" onClick={() => setAdding(v => !v)}>{adding ? tr('ปิด') : `＋ ${tr('มอบ admin')}`}</button>
      </div>
      {site.admins.length === 0
        ? <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>{tr('ยังไม่มี admin ไซต์นี้')}</div>
        : (
          <table style={{ width: '100%', marginTop: 8, fontSize: 13, borderCollapse: 'collapse' }}>
            <tbody>
              {site.admins.map(a => (
                <tr key={a.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '6px 4px' }}>{a.full_name}</td>
                  <td style={{ padding: '6px 4px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {a.starts_on ? fmtDate(a.starts_on) : ''}{a.starts_on || a.ends_on ? ' → ' : ''}{a.ends_on ? fmtDate(a.ends_on) : (a.starts_on ? tr('ไม่มีกำหนด') : '')}
                  </td>
                  <td style={{ padding: '6px 4px', color: 'var(--muted)' }}>{a.note || ''}</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                    <button className="pg-btn sm danger" onClick={() => remove(a)}>{tr('ถอด')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {adding && <AddAdminForm site={site} onDone={() => { setAdding(false); onChanged(); }} />}
    </div>
  );
}

function SuperCard({ supers, anySite, onChanged }) {
  const [who, setWho] = useState(null);
  const add = async () => {
    if (!who) return;
    const ok = await askConfirm({ title: tr('เพิ่ม super user'), message: `${who.name} ${tr('จะแก้ทะเบียนกลางและมอบ admin ได้ทุกไซต์ของกรุ๊ป')}`, okLabel: tr('เพิ่ม') });
    if (!ok) return;
    if (!checkWrite(await supabase.rpc('grp_super_add', { p_profile: who.id, p_note: null }), tr('เพิ่ม super user'))) return;
    toast.success(tr('เพิ่มแล้ว'));
    setWho(null);
    onChanged();
  };
  const remove = async (s) => {
    const ok = await askConfirm({ title: tr('ถอด super user'), message: s.full_name, okLabel: tr('ถอด'), danger: true });
    if (!ok) return;
    if (!checkWrite(await supabase.rpc('grp_super_remove', { p_profile: s.profile_id }), tr('ถอด super user'))) return;
    toast.success(tr('ถอดแล้ว'));
    onChanged();
  };
  return (
    <div className="card" style={{ padding: 14 }}>
      <b style={{ fontSize: 15 }}>{tr('super user ทั้งกรุ๊ป')}</b>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{tr('แก้แม่แบบกรุ๊ป + ทะเบียนกลาง · มอบ admin ได้ทุกไซต์ · ข้อมูลงานยังเห็นแค่โรงงานบ้าน · ถอดคนสุดท้ายไม่ได้')}</div>
      {supers.map(s => (
        <div key={s.profile_id} style={{ display: 'flex', gap: 8, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '6px 0', marginTop: 6, fontSize: 13 }}>
          <span style={{ flex: 1 }}>{s.full_name}{s.note ? <span style={{ color: 'var(--muted)' }}> · {s.note}</span> : null}</span>
          <button className="pg-btn sm danger" onClick={() => remove(s)}>{tr('ถอด')}</button>
        </div>
      ))}
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0,1fr) auto', marginTop: 10 }}>
        <PersonPick siteId={anySite} open value={who?.id || ''} onChange={setWho} />
        <button className="pg-btn primary" disabled={!who} onClick={add}>{tr('เพิ่ม')}</button>
      </div>
    </div>
  );
}

export default function GroupAdmin() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev(r => r + 1), []);
  useEffect(() => {
    let alive = true;
    supabase.rpc('grp_admin_overview').then(({ data: d, error }) => {
      if (!alive) return;
      if (error) { setErr(error.message); setData(null); return; }
      setErr(''); setData(d);
    });
    return () => { alive = false; };
  }, [rev]);

  const me = data?.me;
  const sites = data?.sites || [];
  const isAdmin = !!me && (me.su || (me.sites || []).length > 0);
  return (
    <Page width="form">
      <PageHeader icon="🏛️" title={tr('ผู้ดูแลกรุ๊ป')}
        sub={tr('super user ทั้งกรุ๊ป · admin ต่อไซต์ (บริษัทหรือโรงงาน ศักดิ์เท่ากัน)')} />
      {err && <NoticeBar tone="bad">{tr('อ่านทะเบียนผู้ดูแลไม่ได้')}: {err}</NoticeBar>}
      {!err && !data && <div style={{ color: 'var(--muted)', padding: 24, textAlign: 'center' }}>{tr('กำลังโหลด...')}</div>}
      {data && (
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {data.supers_empty && (
            <NoticeBar tone="info">{tr('ยังไม่มี super user — ทะเบียนกลางยังแก้ได้ตามกติกานำร่อง (คนที่แก้โรงงานเดิมได้) จนกว่าจะลงชื่อคนแรกด้วย grp.super_seed() บนฐาน')}</NoticeBar>
          )}
          {!isAdmin && (
            <NoticeBar tone="warn">{tr('คุณไม่ได้เป็นผู้ดูแลไซต์ไหน — ติดต่อ super user หรือ admin ของไซต์คุณ')}</NoticeBar>
          )}
          {isAdmin && (
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {tr('คุณเป็น')}: {me.su ? 'super user' : ''}{me.su && me.sites.length ? ' · ' : ''}
              {me.sites.length ? `admin ${sites.filter(s => me.sites.includes(s.id)).map(siteLabel).join(', ')}` : ''}
              {' · '}{tr('สิทธิ์ที่เพิ่งมอบมีผลเมื่อผู้นั้น login ใหม่ หรือภายใน ~1 ชม.')}
            </div>
          )}
          {me?.su && Array.isArray(data.supers) && (
            <SuperCard supers={data.supers} anySite={me.my_site || sites[0]?.id} onChanged={reload} />
          )}
          {sites.map(s => <SiteCard key={s.id} site={s} onChanged={reload} />)}
          {isAdmin && sites.length === 0 && <NoticeBar tone="warn">{tr('ไม่พบไซต์ที่ใช้งานอยู่ในผัง')}</NoticeBar>}
        </div>
      )}
    </Page>
  );
}
