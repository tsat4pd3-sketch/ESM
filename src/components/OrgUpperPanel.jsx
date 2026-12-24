/* 🌐 แผง "ชั้นบน" ของแท็บจัดการหน่วยงาน — กลุ่มบริษัท → SPG → บริษัท → โรงงาน (2026-12-22)
 *
 * ที่มา (user 22/12): แท็บนี้เคยเริ่มที่ส่วนงาน ⇒ admin เห็นแค่ส่วนลงไป ทั้งที่มีสิทธิ์ org:manage และ RLS เปิดให้ครบ
 *   · กดแถว = กรองส่วนงานในคอลัมน์ถัดไป (จำนวนที่ซ่อนเขียนไว้ที่คอลัมน์นั้น) · กดซ้ำ = เลิกกรอง
 *   · แถว "ยังไม่ลงผัง" มาจากทะเบียนบริษัท/Cost Center (orgUpper.registryGaps) — ➕ เปิดโมดัลเดิมพร้อมเติมชื่อ/รหัสให้
 *   · iNet: ชั้นบนเพิ่ม/แก้ได้เฉพาะ super user ของกลุ่ม (ฐานตัดสินซ้ำ · 20261225a) ⇒ คนอื่นไม่เห็นปุ่ม (`registry.seesAll`)
 *   · เพิ่ม/แก้/ปิด/ลบ ใช้ตัวจัดการชุดเดียวกับชั้นหน่วย (ส่งเข้ามาเป็น props) ห้ามเขียน DB เองในไฟล์นี้
 */
import { useMemo, useState } from 'react';
import { upperRows, upperChildKinds, isRegistryGap, ORG_LEVEL_META } from '../utils/orgUpper.js';
import { registryFailText } from '../utils/useMasterRows.js';
import { tr } from '../utils/i18n';
import Icon from './Icon';
import NoticeBar from './NoticeBar';
import Switch from './Switch';

/** ป้ายชั้น + เลเวล — หน้าตาเดียวกันทุกแท็บ */
export function LevelTag({ kind }) {
  const m = ORG_LEVEL_META[kind];
  if (!m) return null;
  return (
    <span style={{ fontSize: 11, fontWeight: 700, padding: '0 6px', borderRadius: 'var(--r-xs)', whiteSpace: 'nowrap',
      color: 'var(--purple)', border: '1px solid var(--purple)' }}>
      {tr(m.th)} · {tr("เลเวล")} {m.level}
    </span>
  );
}

/** ป้าย "ยังไม่ลงผัง" — แถวจากทะเบียน ไม่ใช่โหนดจริง */
export function GapTag() {
  return <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber)', whiteSpace: 'nowrap' }}>{tr('ยังไม่ลงผัง')}</span>;
}

export default function OrgUpperPanel({ nodes, registry, selected, onSelect, canManage: canOrg, sectionCountOf, onAdd, renderActions }) {
  const [showGaps, setShowGaps] = useState(true);
  const { gaps, failed, reload, seesAll } = registry;
  const canManage = canOrg && seesAll;
  const rows = useMemo(() => upperRows(showGaps ? [...nodes, ...gaps] : nodes), [nodes, gaps, showGaps]);
  const realCount = rows.filter(r => !isRegistryGap(r.node)).length;

  return (
    <div className="card" style={{ flexBasis: '100%', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{tr('ชั้นบน · กลุ่มบริษัท → SPG → บริษัท → โรงงาน (')}{realCount})</strong>
        {gaps.length > 0 && <Switch checked={showGaps} onChange={setShowGaps}>{tr('โชว์ที่ยังไม่ลงผัง (')}{gaps.length})</Switch>}
        {selected && (
          <button type="button" className="tbtn" onClick={() => onSelect(null)} style={{ fontSize: 12, padding: '3px 10px' }}>
            {tr('ดูส่วนงานทุกโรงงาน')}
          </button>
        )}
        <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>{tr('กดแถวเพื่อดูเฉพาะส่วนงานใต้หน่วยนั้น')}</span>
      </div>
      {!seesAll && (
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{tr('เห็นเฉพาะสายโรงงานของคุณ · ชั้นบนเพิ่ม/แก้ได้โดย super user ของกลุ่ม')}</div>
      )}
      {failed && (
        <NoticeBar tone="warn" style={{ marginBottom: 8 }} action={{ label: 'โหลดใหม่', onClick: reload }}>
          {tr(registryFailText('ทะเบียนบริษัท/โรงงาน'))}
        </NoticeBar>
      )}
      <div style={{ maxHeight: 340, overflowY: 'auto' }}>
        {rows.map(({ node: n, depth }) => {
          const gap = isRegistryGap(n);
          const on = !gap && selected === n.id;
          const parentGap = gap && isRegistryGap({ id: n.parent_id });
          return (
            <div key={n.id} onClick={() => !gap && onSelect(on ? null : n.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', padding: '6px 10px', marginLeft: depth * 20,
                marginBottom: 3, borderRadius: 'var(--r-md)', cursor: gap ? 'default' : 'pointer',
                background: on ? 'var(--blue-dim)' : gap ? 'transparent' : 'var(--bg2)',
                border: `1px ${gap ? 'dashed' : 'solid'} ${on ? 'var(--accent)' : 'var(--border2)'}` }}>
              <Icon glyph={ORG_LEVEL_META[n.kind].icon} size="1em" />
              <span style={{ fontSize: 13, fontWeight: 700, color: gap || n.is_active === false ? 'var(--muted)' : 'var(--text)',
                textDecoration: n.is_active === false ? 'line-through' : 'none' }}>{n.name}</span>
              {n.code && n.code !== n.name && <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>({n.code})</span>}
              <LevelTag kind={n.kind} />
              {gap ? <GapTag /> : (
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{sectionCountOf(n.id)} {tr('ส่วนงาน')}</span>
              )}
              {canManage && (
                <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                  {gap ? (
                    parentGap
                      ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('เพิ่มชั้นที่อยู่เหนือก่อน')}</span>
                      : <button type="button" className="tbtn" onClick={() => onAdd(n.kind, n.parent_id, n)}
                          style={{ fontSize: 11, padding: '2px 8px' }}><Icon glyph="➕" size="1em" /> {tr('เพิ่มเข้าผัง')}</button>
                  ) : (
                    <>
                      {n.is_active !== false && upperChildKinds(n.kind).map(k => (
                        <button key={k} type="button" className="tbtn" onClick={() => onAdd(k, n.id)}
                          style={{ fontSize: 11, padding: '2px 8px' }}><Icon glyph="➕" size="1em" /> {tr(ORG_LEVEL_META[k].th)}</button>
                      ))}
                      {renderActions(n)}
                    </>
                  )}
                </span>
              )}
            </div>
          );
        })}
        {!rows.length && <div style={{ fontSize: 12, color: 'var(--muted)', padding: 8 }}>{tr('ยังไม่มีชั้นบนในผัง')}
          {canManage && <button type="button" className="tbtn" onClick={() => onAdd('company_group', null)}
            style={{ fontSize: 11, padding: '2px 8px', marginLeft: 8 }}><Icon glyph="➕" size="1em" /> {tr('กลุ่มบริษัท')}</button>}</div>}
      </div>
    </div>
  );
}
