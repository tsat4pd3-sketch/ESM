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
import { AttachImage } from '../components/ImageLightbox';
import { acceptImageFile } from '../utils/acceptImageFile';
import { compressLogoImage } from '../utils/layoutImage';
import { uploadOpts } from '../utils/storageUpload';
import GroupTemplates from './groupAdmin/GroupTemplates';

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

/* 🏢 ข้อมูลไซต์ (ขั้น E5 · 15/12) — หัวกระดาษ/โลโก้ของใบพิมพ์ทุกใบของไซต์นี้ (grp.site_profile)
   บริษัทกับโรงงานกรอกแยก ไม่ตกทอด · ลำดับโลโก้บนใบ = ใบที่ไซต์ทับ → ไซต์ → แม่แบบ (src/utils/siteConfig.js pickDocLogo)
   ด่านอยู่ RPC (super user / admin ไซต์นั้น) — จอนี้แค่ส่งช่องที่แก้ */
const PROFILE_FIELDS = [
  { k: 'name_th', label: 'ชื่อไทย (หัวเอกสาร)' },
  { k: 'name_en', label: 'ชื่ออังกฤษ' },
  { k: 'short_name', label: 'ชื่อย่อ' },
  { k: 'tax_id', label: 'เลขประจำตัวผู้เสียภาษี' },
  // 19/12: ขึ้นต้นเลขที่ใบ (เช่น TSAT4-PDX 0001/12-26) · ห้ามซ้ำข้ามไซต์ (ด่านฝั่ง DB) · ว่าง = ไซต์นี้ออกเลขที่ใบรายงานของเสียไม่ได้
  { k: 'doc_code', label: 'รหัสเอกสาร (ขึ้นต้นเลขที่ใบ เช่น TSAT4 · A-Z/0-9 2–12 ตัว)', upper: true, max: 12 },
  { k: 'address', label: 'ที่อยู่', wide: true },
  { k: 'logo_url', label: 'โลโก้ (URL รูป)', wide: true, logo: true },
  { k: 'logo_mono_url', label: 'โลโก้ขาวดำ (URL รูป · ไม่บังคับ)', wide: true, logo: true },
];
/* อัปโลโก้ (16/12): bucket สาธารณะ employee-photos (ลิงก์สาธารณะ = ทุกไซต์/ใบพิมพ์เปิดได้ ไม่ติดด่านโรงงาน 10e)
   บีบเป็น PNG ≤600px (compressLogoImage — ห้าม WebP: Excel/PDF ฝังไม่ได้) · อัปแล้วแค่เติมช่อง ต้องกดบันทึกเอง */
const LOGO_BUCKET = 'employee-photos';

function SiteProfilePanel({ site }) {
  const [row, setRow] = useState(null);
  const [draft, setDraft] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);
  const [upKey, setUpKey] = useState('');
  useEffect(() => {
    let alive = true;
    supabase.rpc('grp_site_profile', { p_site: site.id }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr(error.message); setRow(null); return; }
      setErr(''); setRow(data || {});
      setDraft(Object.fromEntries(PROFILE_FIELDS.map(f => [f.k, data?.[f.k] || ''])));
    });
    return () => { alive = false; };
  }, [site.id, rev]);
  if (err) return <NoticeBar tone="bad">{tr('อ่านข้อมูลไซต์ไม่ได้')}: {err}</NoticeBar>;
  if (!row) return <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>{tr('กำลังโหลด...')}</div>;
  const changed = PROFILE_FIELDS.filter(f => (draft[f.k] || '') !== (row[f.k] || ''));
  const save = async () => {
    if (!changed.length) return;
    setBusy(true);
    const patch = Object.fromEntries(changed.map(f => [f.k, (draft[f.k] || '').trim()]));
    const res = await supabase.rpc('grp_site_profile_save', { p_site: site.id, p_patch: patch });
    setBusy(false);
    if (!checkWrite(res, tr('บันทึกข้อมูลไซต์'))) return;
    toast.success(tr('บันทึกแล้ว — ใบพิมพ์ที่เปิดใหม่ใช้ค่านี้'));
    setRev(r => r + 1);
  };
  const uploadLogo = async (k, e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    const f = await acceptImageFile(picked, { allowGif: false });
    if (!f) return;
    setUpKey(k);
    try {
      const { blob, ext } = await compressLogoImage(f);
      const path = `site-logos/${site.id}/${k}-${Date.now()}.${ext}`;
      const up = await supabase.storage.from(LOGO_BUCKET).upload(path, blob, uploadOpts({ contentType: blob.type || 'image/png' }));
      if (up.error) { toast.error(`${tr('อัปโหลดโลโก้ไม่สำเร็จ')}: ${up.error.message}`); return; }
      const url = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
      setDraft(d => ({ ...d, [k]: url }));
      toast.success(tr('อัปโหลดแล้ว — กด "บันทึก" เพื่อใช้โลโก้นี้'));
    } catch (err) {
      toast.error(`${tr('เตรียมรูปโลโก้ไม่ได้')}: ${err?.message || err}`);
    } finally { setUpKey(''); }
  };
  return (
    <div style={{ marginTop: 10, display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
      {PROFILE_FIELDS.map(f => (
        <label key={f.k} style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--muted)', gridColumn: f.wide ? '1 / -1' : undefined }}>{tr(f.label)}
          <span style={{ display: 'flex', gap: 6 }}>
            <input style={{ flex: 1, minWidth: 0 }} value={draft[f.k] || ''} maxLength={f.max || (f.k === 'address' ? 400 : 300)} disabled={!row.can_edit}
              onChange={e => setDraft(d => ({ ...d, [f.k]: f.upper ? e.target.value.toUpperCase() : e.target.value }))} />
            {f.logo && row.can_edit && (
              <span className="pg-btn" role="button" aria-disabled={!!upKey} style={{ position: 'relative', whiteSpace: 'nowrap' }}>
                {upKey === f.k ? tr('กำลังอัป…') : tr('📤 อัปรูป')}
                <input type="file" accept="image/*" disabled={!!upKey}
                  onChange={e => uploadLogo(f.k, e)}
                  style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
              </span>
            )}
          </span>
          {f.logo && draft[f.k] && draft[f.k] !== (row[f.k] || '') && (
            <span style={{ marginTop: 2 }}><AttachImage url={draft[f.k]} title={tr('โลโก้ใหม่ (ยังไม่บันทึก)')} maxHeight={48} /></span>
          )}
        </label>
      ))}
      {row.logo_url && (
        <div style={{ gridColumn: '1 / -1' }}>
          <AttachImage url={row.logo_url} title={tr('โลโก้ของไซต์')} maxHeight={56} />
        </div>
      )}
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ flex: 1, fontSize: 12, color: 'var(--muted)' }}>
          {tr('ใบพิมพ์ทุกใบของไซต์นี้ใช้โลโก้นี้ เว้นแต่ใบนั้นตั้งโลโก้เฉพาะใบที่หน้าทะเบียนเอกสาร')}
        </span>
        {row.can_edit && <button className="pg-btn primary" disabled={!changed.length || busy} onClick={save}>{busy ? tr('กำลังบันทึก…') : tr('บันทึก')}</button>}
      </div>
    </div>
  );
}

/* 🧩 โมดูลของไซต์ (ขั้น E3 · 16/12) — สวิตช์ 2 ชั้น: "สิทธิ์ใช้" (super user) + "เปิดใช้" (admin ไซต์) · เปิดจริง = ครบทั้งคู่
   ปิดแล้ว: เมนูหาย · เข้าทาง URL = จอ "โมดูลนี้ปิดอยู่" · has_perm ฝั่งฐานตอบ false (ทุก role) · ข้อมูลไม่ลบ
   ด่านอยู่ RPC grp_module_set — จอนี้แค่วาด + ส่งคำขอ · ทะเบียนโมดูล = src/utils/modules.js (ตรงกับ grp.modules) */
function SiteModulesPanel({ site }) {
  const [mx, setMx] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    let alive = true;
    supabase.rpc('grp_module_matrix', { p_site: site.id }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr(error.message); setMx(null); return; }
      // รูปคำตอบไม่ตรง (ฐานยังไม่ลง 16a / RPC เวอร์ชันอื่น) = บอกบนจอ ห้ามจอขาว
      if (!Array.isArray(data?.modules)) { setErr(tr('คำตอบจากฐานไม่มีรายการโมดูล — ฐานยังไม่ได้ลง E3 (20261216a)?')); setMx(null); return; }
      setErr(''); setMx(data);
    });
    return () => { alive = false; };
  }, [site.id]);
  if (err) return <NoticeBar tone="bad">{tr('อ่านโมดูลของไซต์ไม่ได้')}: {err}</NoticeBar>;
  if (!mx) return <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>{tr('กำลังโหลด...')}</div>;
  const flip = async (m, field, value) => {
    if (!value) {
      const confirmTitle = tr('ปิดโมดูล');
      const confirmMsg = `${tr('ปิด')} "${tr(m.label)}" ${tr('ที่')} ${siteLabel(site)}\n${tr('ทุกคนในไซต์นี้ (รวม admin) จะเข้าหน้า/กดปุ่มของโมดูลนี้ไม่ได้ · ข้อมูลเดิมไม่ถูกลบ เปิดกลับได้')}`;
      const ok = await askConfirm({ title: confirmTitle, message: confirmMsg, okLabel: confirmTitle, danger: true });
      if (!ok) return;
    }
    setBusy(m.key);
    const res = await supabase.rpc('grp_module_set', {
      p_site: site.id, p_module: m.key,
      p_licensed: field === 'licensed' ? value : null, p_enabled: field === 'enabled' ? value : null, p_note: null,
    });
    setBusy('');
    if (!checkWrite(res, tr('ตั้งโมดูลของไซต์'))) return;
    setMx(res.data);
    toast.success(tr('บันทึกแล้ว — ฝั่งฐานมีผลทันที · หน้าจอของแต่ละคนเปลี่ยนเมื่อเปิดแอปใหม่'));
  };
  return (
    <div style={{ marginTop: 10 }}>
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ color: 'var(--muted)', textAlign: 'left' }}>
            <th style={{ padding: '4px' }}>{tr('โมดูล')}</th>
            <th style={{ padding: '4px', whiteSpace: 'nowrap' }}>{tr('สิทธิ์ใช้ (super user)')}</th>
            <th style={{ padding: '4px', whiteSpace: 'nowrap' }}>{tr('เปิดใช้ (admin ไซต์)')}</th>
            <th style={{ padding: '4px' }}>{tr('สถานะ')}</th>
          </tr>
        </thead>
        <tbody>
          {mx.modules.map(m => {
            const on = m.licensed && m.enabled;
            return (
              <tr key={m.key} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={{ padding: '6px 4px' }}>{tr(m.label)}</td>
                <td style={{ padding: '6px 4px' }}>
                  <input type="checkbox" checked={m.licensed} disabled={!mx.can_license || busy === m.key}
                    aria-label={`${tr('สิทธิ์ใช้')} ${m.label}`} onChange={e => flip(m, 'licensed', e.target.checked)} />
                </td>
                <td style={{ padding: '6px 4px' }}>
                  <input type="checkbox" checked={m.enabled} disabled={busy === m.key}
                    aria-label={`${tr('เปิดใช้')} ${m.label}`} onChange={e => flip(m, 'enabled', e.target.checked)} />
                </td>
                <td style={{ padding: '6px 4px', color: on ? 'var(--green)' : 'var(--muted)', whiteSpace: 'nowrap' }}>
                  {on ? tr('เปิด') : !m.licensed ? tr('ปิด · ไม่ได้รับสิทธิ์ใช้') : tr('ปิด · ไซต์ปิดเอง')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
        {tr('จัดกลุ่มตาม business flow · หน้าที่ไม่อยู่ในรายการ (วางแผน · ผลิต · Daily Report · เช็คชื่อ · e-Workflow · ผู้ใช้/สิทธิ์ · ผังองค์กร ฯลฯ) = แกนระบบ เปิดเสมอ')}
      </div>
    </div>
  );
}

function SiteCard({ site, onChanged }) {
  const [adding, setAdding] = useState(false);
  const [profile, setProfile] = useState(false);
  const [mods, setMods] = useState(false);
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
        <button className="pg-btn sm" onClick={() => setMods(v => !v)}>{mods ? tr('ปิดรายการโมดูล') : `🧩 ${tr('โมดูล')}`}</button>
        <button className="pg-btn sm" onClick={() => setProfile(v => !v)}>{profile ? tr('ปิดข้อมูลไซต์') : `🏢 ${tr('ข้อมูลไซต์ / โลโก้')}`}</button>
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
      {mods && <SiteModulesPanel site={site} />}
      {profile && <SiteProfilePanel site={site} />}
      {adding && <AddAdminForm site={site} onDone={() => { setAdding(false); onChanged(); }} />}
    </div>
  );
}

const KIND_TH = { company_group: 'กลุ่ม', spg: 'SPG', company: 'บริษัท', plant: 'โรงงาน' };

/* 👁 ผู้บริหารดูภาพรวม (ขั้น E6 · 20261220a): super ผูก director/EVP/SVP ไว้ที่โหนดชั้นบน
   = เห็นข้อมูลงานทุกโรงงานใต้โหนดนั้น "ดูอย่างเดียว" (แก้ไม่ได้) · ฐานยังไม่ลง 20261220a = ซ่อนการ์ดนี้
   user 17/12: "ที่เหนือ gm หมายถึง director evp,svp" · super เองแก้ได้ทุกโรงงานอยู่แล้ว ไม่ต้องผูก */
function ExecOverviewCard({ sites, defaultSite }) {
  const [ov, setOv] = useState(null);
  const [rev, setRev] = useState(0);
  const [site, setSite] = useState(defaultSite || '');
  const [who, setWho] = useState(null);
  const [node, setNode] = useState('');
  useEffect(() => {
    let alive = true;
    supabase.rpc('grp_overview_list').then(({ data, error }) => { if (alive) setOv(error ? { err: error.message } : data); });
    return () => { alive = false; };
  }, [rev]);
  if (!ov || ov.err) return null;
  const nodeName = (id) => { const n = (ov.nodes || []).find(x => x.id === id); return n ? `${KIND_TH[n.kind] || n.kind} ${n.name}${n.code ? ` (${n.code})` : ''}` : id; };
  const setOverview = async (profileId, name, nodeId, on) => {
    if (!profileId || !nodeId) return;
    const ok = await askConfirm({
      title: on ? tr('ผูกดูภาพรวม') : tr('ถอดภาพรวม'),
      message: on ? `${name} ${tr('จะเห็นข้อมูลงานทุกโรงงานใต้')} ${nodeName(nodeId)} ${tr('แบบดูอย่างเดียว (แก้ไม่ได้)')}` : `${name} · ${nodeName(nodeId)}`,
      okLabel: on ? tr('ผูก') : tr('ถอด'), danger: !on,
    });
    if (!ok) return;
    if (!checkWrite(await supabase.rpc('grp_overview_set', { p_profile: profileId, p_node: nodeId, p_on: on, p_note: null }), tr('ภาพรวม'))) return;
    toast.success(on ? tr('ผูกแล้ว · มีผลเมื่อ login ใหม่ หรือภายใน ~1 ชม.') : tr('ถอดแล้ว'));
    if (on) { setWho(null); setNode(''); }
    setRev(r => r + 1);
  };
  const bindings = ov.bindings || [];
  return (
    <div className="card" style={{ padding: 14 }}>
      <b style={{ fontSize: 15 }}>{tr('ผู้บริหารดูภาพรวม (director / EVP / SVP)')}</b>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{tr('ผูกคนไว้ที่กลุ่ม SPG บริษัท หรือโรงงาน = เห็นข้อมูลงานทุกโรงงานใต้นั้นแบบดูอย่างเดียว · แก้ข้อมูลไม่ได้ · ยังแก้ได้เฉพาะงานตามสิทธิ์เดิมของตัวเอง')}</div>
      {bindings.length === 0
        ? <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>{tr('ยังไม่มีผู้บริหารที่ผูกไว้')}</div>
        : bindings.map(b => (
          <div key={`${b.profile_id}-${b.node_id}`} style={{ display: 'flex', gap: 8, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '6px 0', marginTop: 6, fontSize: 13 }}>
            <span style={{ flex: 1 }}>{b.full_name || b.profile_id} <span style={{ color: 'var(--muted)' }}>· {nodeName(b.node_id)}</span></span>
            <button className="pg-btn sm danger" onClick={() => setOverview(b.profile_id, b.full_name || '', b.node_id, false)}>{tr('ถอด')}</button>
          </div>
        ))}
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0,1fr)', marginTop: 10 }}>
        <select value={site} onChange={e => { setSite(e.target.value); setWho(null); }}>
          {sites.map(x => <option key={x.id} value={x.id}>{tr('คนในไซต์')} {siteLabel(x)}</option>)}
        </select>
        <PersonPick siteId={site} open value={who?.id || ''} onChange={setWho} />
        <select value={node} onChange={e => setNode(e.target.value)}>
          <option value="">{tr('เลือกโหนดที่จะดูภาพรวม…')}</option>
          {(ov.nodes || []).map(n => <option key={n.id} value={n.id}>{nodeName(n.id)}</option>)}
        </select>
        <button className="pg-btn primary" disabled={!who || !node} onClick={() => setOverview(who.id, who.name, node, true)}>{tr('ผูกดูภาพรวม')}</button>
      </div>
    </div>
  );
}

function SuperCard({ supers, anySite, onChanged }) {
  const [who, setWho] = useState(null);
  const add = async () => {
    if (!who) return;
    const ok = await askConfirm({ title: tr('เพิ่ม super user'), message: `${who.name} ${tr('จะเห็นและแก้ข้อมูลงานได้ทุกโรงงาน แก้ทะเบียนกลาง และมอบ admin ได้ทุกไซต์ของกรุ๊ป')}`, okLabel: tr('เพิ่ม') });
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
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{tr('ทำได้ทุกอย่าง: เห็นและแก้ข้อมูลงานได้ทุกโรงงาน · แก้แม่แบบกรุ๊ป + ทะเบียนกลาง · มอบ admin ได้ทุกไซต์ · ถอดคนสุดท้ายไม่ได้')}</div>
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
          {me?.su && <ExecOverviewCard sites={sites} defaultSite={me.my_site || sites[0]?.id} />}
          {me?.su && <GroupTemplates sites={sites} />}
          {sites.map(s => <SiteCard key={s.id} site={s} onChanged={reload} />)}
          {isAdmin && sites.length === 0 && <NoticeBar tone="warn">{tr('ไม่พบไซต์ที่ใช้งานอยู่ในผัง')}</NoticeBar>}
        </div>
      )}
    </Page>
  );
}
