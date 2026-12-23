/* 🔐 แผง Authorization + Responsible ของบัญชีที่กำลังแก้ (ระบบกรุ๊ป · 24/12 · คำสั่ง user "ต้องแยกไห้ชัด role / position / authorization / responsible")
 *
 * 4 แกนของผู้ใช้ — ห้ามแกนหนึ่งให้ผลแทนอีกแกน (📄 docs/modules/group-platform.md §4 แกน)
 *   Role (กดอะไรได้) · Position (เป็นใคร · ไม่ให้สิทธิ์) · **Authorization (ทำที่ไหน ระดับไหน)** · **Responsible (รับผิดชอบ/อนุมัติอะไร)**
 * แผงนี้ = 2 แกนหลัง · อ่าน/เขียนผ่าน RPC `grp_user_access*` เท่านั้น (ตัดสินฝั่งฐาน · จอแค่โชว์ตามที่ฐานตอบ)
 *   · ระดับ view ⊂ edit ⊂ admin · โรงงานบ้าน = แก้อัตโนมัติ · Responsible ตั้งที่ /org-setup (ที่นี่อ่านอย่างเดียว)
 *   · อ่านไม่ได้ = เขียนบนจอว่าอ่านไม่ได้ (ห้ามโชว์ว่า "ไม่มีสิทธิ์เข้าถึง")
 * มีเฉพาะ IS_GROUP (ระบบเดิมไม่มี RPC ชุดนี้) — ผู้เรียกต้องเช็ค IS_GROUP เอง */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';
import NoticeBar from '../../components/NoticeBar';
import SearchSelect from '../../components/SearchSelect';
import Segmented from '../../components/Segmented';
import { kindLabel as assignKindLabel } from '../../utils/orgAssignments';
import { askConfirm } from '../../utils/askConfirm';
import { labelSt } from './shared';

export const ACCESS_LEVELS = Object.freeze([
  { value: 'view',  label: 'ดู',       hint: 'เห็นข้อมูล แก้ไม่ได้' },
  { value: 'edit',  label: 'แก้',      hint: 'เห็น + แก้ข้อมูลงาน' },
  { value: 'admin', label: 'ผู้ดูแล',  hint: 'แก้ + จัดการผู้ใช้/สิทธิ์ทับ/ค่าตั้งของไซต์' },
]);
const levelLabel = (v) => ACCESS_LEVELS.find((l) => l.value === v)?.label || v;
const KIND_TH = { company_group: 'กลุ่ม', spg: 'SPG', company: 'บริษัท', plant: 'โรงงาน', section: 'ส่วนงาน', department: 'แผนก', line: 'กลุ่ม' };
const kindIcon = (k) => (k === 'plant' ? '🏭' : k === 'company' ? '🏢' : '🌐');
const LEVEL_TONE = { view: 'var(--muted)', edit: 'var(--accent2)', admin: 'var(--amber)' };

const sectionHead = { fontSize: 12, fontWeight: 800, color: 'var(--accent2)', borderBottom: '1px solid var(--border)', paddingBottom: 5, marginTop: 4 };
const rowSt = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto auto', gap: 8, alignItems: 'center',
  padding: '6px 10px', borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', border: '1px solid var(--border2)', fontSize: 12.5 };

export default function UserAccessPanel({ profileId }) {
  const [data, setData] = useState(null);       // คำตอบของ grp_user_access
  const [loadErr, setLoadErr] = useState(null);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(false);
  const [node, setNode] = useState('');
  const [level, setLevel] = useState('view');
  const [ends, setEnds] = useState('');

  useEffect(() => {
    if (!profileId) return undefined;
    let alive = true;
    setLoadErr(null);
    supabase.rpc('grp_user_access', { p_profile: profileId }).then(({ data: d, error }) => {
      if (!alive) return;
      if (error) { setData(null); setLoadErr(error.message || String(error)); return; }
      setData(d || null);
    });
    return () => { alive = false; };
  }, [profileId, rev]);

  const add = async () => {
    if (!node || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('grp_user_access_set', {
      p_profile: profileId, p_node: node, p_level: level, p_starts: null, p_ends: ends || null, p_note: null,
    });
    setBusy(false);
    if (error) { toast.error(`${tr('ตั้งสิทธิ์เข้าถึงไม่สำเร็จ')}: ${error.message}`); return; }
    toast.success(tr('ตั้งสิทธิ์เข้าถึงแล้ว — มีผลเมื่อเจ้าของบัญชี login ใหม่'));
    setNode(''); setEnds(''); setRev((r) => r + 1);
  };

  const remove = async (row) => {
    if (busy) return;
    if (!(await askConfirm(`${tr('ถอดสิทธิ์เข้าถึง')} "${tr(levelLabel(row.level))}" ${tr('ที่')} ${row.name}?`))) return;
    setBusy(true);
    const { error } = await supabase.rpc('grp_user_access_remove', { p_id: row.id });
    setBusy(false);
    if (error) { toast.error(`${tr('ถอดไม่สำเร็จ')}: ${error.message}`); return; }
    toast.success(tr('ถอดแล้ว — มีผลเมื่อเจ้าของบัญชี login ใหม่'));
    setRev((r) => r + 1);
  };

  const levelOpts = (() => {
    const k = (data?.options || []).find((o) => o.id === node)?.kind;
    // edit/admin ผูกได้ที่บริษัท/โรงงานเท่านั้น (ฐานตรวจซ้ำ) — เหนือขึ้นไป = ดูอย่างเดียว
    return ACCESS_LEVELS.map((l) => ({ ...l, disabled: !!k && l.value !== 'view' && !['company', 'plant'].includes(k) }));
  })();

  return (
    <>
      <div style={{ gridColumn: '1 / -1', ...sectionHead }}>
        <Icon glyph="🔐" size="1em" /> {tr('สิทธิ์เข้าถึง (Authorization) — ทำที่ไหน ระดับไหน')}
        <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {tr('ไม่เกี่ยวกับชุดสิทธิ์ (Role) และตำแหน่งงาน (Position)')}</span>
      </div>
      <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {loadErr && <NoticeBar tone="bad">{tr('อ่านสิทธิ์เข้าถึงไม่ได้')}: {loadErr}</NoticeBar>}
        {!loadErr && !data && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>}
        {data && (
          <>
            {data.super && (
              <NoticeBar tone="info">{tr('บัญชีนี้เป็น super user — เห็นและแก้ได้ทุกโรงงาน (ตั้งที่หน้าผู้ดูแลกรุ๊ป)')}</NoticeBar>
            )}
            <div style={rowSt}>
              <span><Icon glyph="🏭" size="1em" /> <b>{data.home?.name || tr('ไม่รู้โรงงาน')}</b> <span style={{ color: 'var(--muted)' }}>({tr('โรงงานบ้าน — จากหน่วยที่สังกัด')})</span></span>
              <b style={{ color: LEVEL_TONE.edit }}>{tr('แก้')}</b>
              <span style={{ color: 'var(--muted)' }}>{tr('ถาวร')}</span>
              <span />
            </div>
            {(data.rows || []).map((r) => (
              <div key={r.id} style={{ ...rowSt, opacity: r.active ? 1 : 0.55 }}>
                <span><Icon glyph={kindIcon(r.kind)} size="1em" /> <b>{r.name}</b> <span style={{ color: 'var(--muted)' }}>({tr(KIND_TH[r.kind] || r.kind)})</span></span>
                <b style={{ color: LEVEL_TONE[r.level] || 'var(--text)' }}>{tr(levelLabel(r.level))}</b>
                <span style={{ color: r.active ? 'var(--muted)' : 'var(--amber)', whiteSpace: 'nowrap' }}>
                  {r.active ? (r.ends_on ? `${tr('ถึง')} ${r.ends_on}` : tr('ถาวร')) : tr('ยังไม่มีผล/หมดอายุ')}
                </span>
                {r.editable
                  ? <BusyButton size="sm" disabled={busy} onClick={() => remove(r)}>{tr('ถอด')}</BusyButton>
                  : <span />}
              </div>
            ))}
            {data.can_edit ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'end' }}>
                <div>
                  <label style={labelSt}>{tr('เพิ่มสิทธิ์เข้าถึงที่')}</label>
                  <SearchSelect value={node}
                    options={(data.options || []).map((o) => ({ id: o.id, label: `${tr(KIND_TH[o.kind] || o.kind)} · ${o.name}${o.code ? ` (${o.code})` : ''}`, keywords: o.code || '' }))}
                    placeholder={tr('พิมพ์ค้นกลุ่ม / SPG / บริษัท / โรงงาน…')}
                    onChange={({ id }) => { setNode(id || ''); setLevel('view'); }} />
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Segmented value={level} onChange={setLevel} options={levelOpts} label={tr('ระดับ')} />
                  <input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} style={{ width: 'auto' }} aria-label={tr('ถึงวันที่ (ว่าง = ถาวร)')} />
                  <BusyButton disabled={!node} busy={busy} busyLabel={tr('กำลังบันทึก...')} onClick={add}>{tr('เพิ่ม')}</BusyButton>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('แก้สิทธิ์เข้าถึงได้เฉพาะผู้ดูแลไซต์ / super user (แก้ของตัวเองไม่ได้)')}</div>
            )}
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {ACCESS_LEVELS.map((l) => `${tr(l.label)} = ${tr(l.hint)}`).join(' · ')} · {tr('เปลี่ยนแล้วมีผลเมื่อเจ้าของบัญชี login ใหม่')}
            </div>
          </>
        )}
      </div>

      <div style={{ gridColumn: '1 / -1', ...sectionHead }}>
        <Icon glyph="📌" size="1em" /> {tr('ความรับผิดชอบ (Responsible) — หัวหน้า/รักษาการของหน่วยไหน')}
        <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {tr('ตั้งที่หน้าผังองค์กร (/org-setup) · ได้สิทธิ์ "แก้" หน่วยนั้นอัตโนมัติ')}</span>
      </div>
      <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data && (data.responsible || []).length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่ได้รับผิดชอบหน่วยใดเพิ่ม (นอกจากหน่วยที่สังกัด)')}</div>
        )}
        {data && (data.responsible || []).map((a) => (
          <div key={a.id} style={{ ...rowSt, gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
            <span><b>{a.name || tr('ไม่รู้หน่วย')}</b> <span style={{ color: 'var(--muted)' }}>({tr(KIND_TH[a.node_kind] || a.node_kind || '')})</span></span>
            <b>{tr(assignKindLabel(a.kind))}</b>
            <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{a.ends_on ? `${tr('ถึง')} ${a.ends_on}` : tr('ถาวร')}</span>
          </div>
        ))}
      </div>
    </>
  );
}
