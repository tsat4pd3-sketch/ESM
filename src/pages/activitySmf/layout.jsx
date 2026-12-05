/* ══ 🏭 Smart Factory → Dashboard → Layout โรงงาน (05/12 · loop smf01 · user เลือก "ต่อยอดผังโรงงานเดิม") ══
   ผังรวมโรงงาน (รูป/กรอบไลน์ชุดเดียวกับ /factory-map) + หมุดจุดโปรเจค OEE · TPM · VISION … (act03_site)
   · กดหมุด = Dashboard ย่อยของจุดนั้น (`?site=<id>` · Monitor | Action — siteBoard.jsx)
   · ผู้มีสิทธิ์ (act_smf:manage) วางหมุด: เลือกจุด → คลิกบนผัง · จุดที่ยังไม่วาง = ลิสต์ "ยังไม่วางบนผัง" (ห้ามหายเงียบ)
   · ทะเบียนจุด (ชื่อ · โครงการ · ไลน์ · KPI) เพิ่ม/แก้ที่ Setting → จุดโปรเจค */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from '../../components/Toast';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { checkWriteRows } from '../../utils/dbWrite';
import { getWorkDate } from '../../utils/workDate';
import { stamp } from '../activity5s/sections';
import { labelOf } from './labels.js';
import { SITE_STATUS, actionSummary, latestKpi, pinState, projectIcon } from './sites.js';
import { useFactoryMapImage, useLayoutData } from './layoutData.js';
import SiteMap from './siteMap';
import SiteBoard from './siteBoard';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16 };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const LEGEND = [
  { tone: 'green', label: 'ใช้งานจริง · ปกติ' },
  { tone: 'blue', label: 'วางแผน / ติดตั้ง' },
  { tone: 'amber', label: 'Action เกินกำหนด' },
  { tone: 'red', label: 'หยุด / KPI ไม่ถึงเป้า' },
];

export default function SmfLayout({ year, yearPick, tick, projects, canEdit, reload }) {
  const [sp, setSp] = useSearchParams();
  const map = useFactoryMapImage();
  const data = useLayoutData(year, tick);
  const today = getWorkDate();
  const [proj, setProj] = useState('');
  const [placeId, setPlaceId] = useState('');
  const [busy, setBusy] = useState(false);

  const projName = (code) => projects.find(p => p.code === code)?.name || code;
  const rows = useMemo(() => {
    if (!data) return [];
    const acts = new Map(); const kp = new Map();
    for (const a of data.actions) { if (!acts.has(a.act_site)) acts.set(a.act_site, []); acts.get(a.act_site).push(a); }
    for (const k of data.kpis) { if (!kp.has(k.act_site)) kp.set(k.act_site, []); kp.get(k.act_site).push(k); }
    return data.sites.map(s => {
      const actions = acts.get(s.act_site) || [];
      const kpis = kp.get(s.act_site) || [];
      const sum = actionSummary(actions, today);
      return { site: s, actions, kpis, sum, pin: pinState(s, sum, latestKpi(kpis)) };
    });
  }, [data, today]);

  const siteId = sp.get('site');
  const open = rows.find(r => r.site.act_site === siteId) || null;
  const go = (id) => { const n = new URLSearchParams(sp); if (id) n.set('site', id); else { n.delete('site'); n.delete('view'); } setSp(n); };

  if (open) {
    return <SiteBoard site={open.site} projectName={projName(open.site.project_code)} actions={open.actions} kpis={open.kpis}
      canEdit={canEdit} today={today} year={year} reload={reload} onBack={() => go(null)} />;
  }

  const shown = rows.filter(r => !proj || r.site.project_code === proj);
  const placed = shown.filter(r => r.site.x != null);
  const unplaced = shown.filter(r => r.site.x == null);
  const pins = placed.map(r => ({ id: r.site.act_site, x: Number(r.site.x), y: Number(r.site.y), label: r.site.name, code: r.site.project_code,
    sub: [projName(r.site.project_code), tr(labelOf(SITE_STATUS, r.site.status)), r.pin.reason && tr(r.pin.reason)].filter(Boolean).join(' · '),
    tone: r.pin.tone, active: r.site.act_site === placeId }));

  const place = async ({ x, y }) => {
    const r = rows.find(z => z.site.act_site === placeId);
    if (!r) return;
    setBusy(true);
    const res = await supabase.from('act03_site').update({ x, y, ...stamp() }).eq('act_site', placeId).select('act_site');
    setBusy(false);
    if (!checkWriteRows(res, tr('วางหมุด'))) return;
    toast.success(`${tr('วางหมุด')} ${r.site.name} ${tr('แล้ว')}`);
    setPlaceId(''); reload();
  };
  const unplace = async () => {
    const r = rows.find(z => z.site.act_site === placeId);
    if (!r) return;
    setBusy(true);
    const res = await supabase.from('act03_site').update({ x: null, y: null, ...stamp() }).eq('act_site', placeId).select('act_site');
    setBusy(false);
    if (!checkWriteRows(res, tr('เอาหมุดออกจากผัง'))) return;
    toast.success(`${tr('เอาหมุดออกจากผัง')} ${r.site.name} ${tr('แล้ว')}`);
    setPlaceId(''); reload();
  };
  const placing = canEdit && !!placeId && !busy;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...panel, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '10px 16px' }}>
        {yearPick}
        <select style={sel} value={proj} onChange={e => setProj(e.target.value)} aria-label={tr('โครงการ')}>
          <option value="">{tr('ทุกโครงการ')}</option>
          {projects.map(p => <option key={p.code} value={p.code}>{projectIcon(p.code)} {p.name}</option>)}
        </select>
        {canEdit && (
          <>
            <select style={sel} value={placeId} onChange={e => setPlaceId(e.target.value)} aria-label={tr('วางหมุด')}>
              <option value="">📍 {tr('วางหมุด… (เลือกจุด)')}</option>
              {shown.map(r => <option key={r.site.act_site} value={r.site.act_site}>{r.site.name}{r.site.x == null ? ` — ${tr('ยังไม่วาง')}` : ''}</option>)}
            </select>
            {placeId && <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>{tr('คลิกบนผังตรงตำแหน่งของจุดนี้')}</span>}
            {placeId && rows.find(z => z.site.act_site === placeId)?.site.x != null && <button className="pg-btn" onClick={unplace} disabled={busy}>{tr('เอาออกจากผัง')}</button>}
            {placeId && <button className="pg-btn" onClick={() => setPlaceId('')}>{tr('ยกเลิก')}</button>}
          </>
        )}
        <div style={{ flex: 1 }} />
        {LEGEND.map(l => (
          <span key={l.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--text2)' }}>
            <span style={{ width: 11, height: 11, borderRadius: '50%', border: `3px solid var(--${l.tone})` }} />{tr(l.label)}
          </span>
        ))}
      </div>

      {!data && <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>}
      {data?.err && <div style={{ ...panel, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr('โหลดจุดโปรเจคไม่สำเร็จ — ผังด้านล่างอาจไม่ครบ')}: {data.err}</div>}
      {data && !data.err && !rows.length && (
        <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('ปีนี้ยังไม่มีจุดโปรเจค — เพิ่มที่ Setting → จุดโปรเจค แล้วกลับมาวางหมุดบนผัง')}</div>
      )}

      <div style={panel}>
        <SiteMap map={map} pins={pins} placing={placing} onPick={go} onPlace={place} />
      </div>

      {unplaced.length > 0 && (
        <div style={panel}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>{tr('ยังไม่วางบนผัง')} ({unplaced.length})</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {unplaced.map(r => (
              <button key={r.site.act_site} className="pg-btn" onClick={() => go(r.site.act_site)} title={tr('เปิด Dashboard ย่อย')}>
                {projectIcon(r.site.project_code)} {r.site.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
