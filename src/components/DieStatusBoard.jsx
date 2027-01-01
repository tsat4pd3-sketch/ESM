/* ═══ DieStatusBoard — สถานะแม่พิมพ์ (แท็บใน /die-registry) — 2026-08-19 ═══════════════
   บอร์ดติดตามสถานะแม่พิมพ์ทั้งทะเบียน: สรุปตัวนับต่อสถานะ + ตารางไล่ดู/เปลี่ยนสถานะรายตัว
   • สถานะ manual (die_status) เปลี่ยนได้จาก select ในแถว (สิทธิ์ machines:edit)
   • "มีใบซ่อม MO ค้าง" derive สดจาก mtn_orders — คอลัมน์นี้ทำงานได้แม้ยังไม่ apply migration
   • ยังไม่ระบุสถานะ = worklist (ตัวนับส้ม + กรองดูเฉพาะได้) ห้ามซ่อน                      */
import { useState, useMemo } from 'react';
import { toast } from './Toast';
import StdFilterBar from './StdFilterBar';
import Segmented from './Segmented';
import { RegSortTh } from './RegistryTable';
import SearchInput from './SearchInput';
import { NO_SORT, sortRows, matchesSearch } from '../utils/tableSort';
import {
  DIE_STATUSES, DIE_STATUS_UNSET, dieStatusMeta, buildOpenMoMap, countDieStatus, openMosOf,
  regrindOver, saveDieStatus, MIGRATION_HINT,
} from '../utils/dieStatus';
import { tr, dateLocale } from '../utils/i18n';
import { moStatusLabel } from '../utils/mtnStepPerm';
import Icon from './Icon';   // ป้ายสถานะใบ MO (แยกรอ QA / รอรับมอบ)
import BusyButton from './BusyButton';

const inp = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const warnBox = { background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 10, padding: '10px 14px', fontSize: 12.5, color: 'var(--text)' };
const tdStyle = { padding: '6px 8px', fontSize: 12, verticalAlign: 'top' };

export default function DieStatusBoard({
  dies, setsById, areas, openMos, products = [], canEdit, fullName, ready, patchDieExt, onShowOnMap,
}) {
  const [fStatus, setFStatus] = useState('');   // '' | key | 'unset' | 'mo' | 'regrind'
  const [sort, setSort] = useState(NO_SORT);
  const [q, setQ] = useState('');
  const [savingId, setSavingId] = useState(null);

  const moMap = useMemo(() => buildOpenMoMap(openMos), [openMos]);
  const activeDies = useMemo(() => dies.filter(d => d.is_active), [dies]);
  const areaNameOf = (id) => areas.find(a => a.id === id)?.name || null;
  const setNameOf = (d) => setsById[d.ext?.die_set_id]?.part_name || null;
  // 🏭 link แม่พิมพ์ ↔ ไลน์ผลิต: ชุด → MAT → dr_products.line_name (ไลน์ที่ใช้พาร์ทของชุดนี้)
  const matLine = useMemo(() => {
    const m = {};
    products.forEach(p => { if (p.mat_no && p.line_name) m[p.mat_no] = p.line_name; });
    return m;
  }, [products]);
  const feedLineOf = (d) => { const s = setsById[d.ext?.die_set_id]; return s?.mat_no ? matLine[s.mat_no] || null : null; };

  const counts = useMemo(() => countDieStatus(activeDies, moMap), [activeDies, moMap]);

  const rows = useMemo(() => {
    const statusOrder = Object.fromEntries(DIE_STATUSES.map((s, i) => [s.key, i]));
    const list = activeDies
      .filter(d => {
        if (!fStatus) return true;
        if (fStatus === 'unset') return !d.ext?.die_status;
        if (fStatus === 'mo') return openMosOf(d, moMap).length > 0;
        return regrindOver(d.ext);
      })
      .filter(d => matchesSearch(q, [tr(dieStatusMeta(d.ext?.die_status).label), d.ext?.status_note, d.machine_no, d.machine_name, setNameOf(d), feedLineOf(d), d.line_name,
        d.ext?.tonnage_ton, ...openMosOf(d, moMap).flatMap(o => [o.mo_no, moStatusLabel(o)]), areaNameOf(d.ext?.area_id), d.ext?.status_updated_by_name]))
      .sort((a, b) => {
        const am = openMosOf(a, moMap).length ? 0 : 1, bm = openMosOf(b, moMap).length ? 0 : 1;
        if (am !== bm) return am - bm;                                        // มีใบซ่อมค้างขึ้นบนสุด
        const ao = a.ext?.die_status ? (statusOrder[a.ext.die_status] ?? 90) : 99;
        const bo = b.ext?.die_status ? (statusOrder[b.ext.die_status] ?? 90) : 99;
        if (ao !== bo) return ao - bo;
        return (a.line_name || '').localeCompare(b.line_name || '') || (a.machine_no || '').localeCompare(b.machine_no || '');
      });
    return sortRows(list, sort, {
      status: d => (d.ext?.die_status ? tr(dieStatusMeta(d.ext.die_status).label) : null),
      no: d => d.machine_no, line: d => d.line_name,
      ton: d => (d.ext?.tonnage_ton == null ? null : Number(d.ext.tonnage_ton)),
      shot: d => Number(d.ext?.shot_total || 0), regrind: d => Number(d.ext?.regrind_count || 0),
      mo: d => openMosOf(d, moMap)[0]?.mo_no,
      area: d => (d.ext?.pos_x != null ? areaNameOf(d.ext?.area_id) : null),
      updated: d => d.ext?.status_updated_at,
    });
  }, [activeDies, fStatus, sort, q, moMap, areas, setsById, matLine]);    // eslint-disable-line react-hooks/exhaustive-deps

  const changeStatus = async (d, key) => {
    setSavingId(d.id);
    const { error } = await saveDieStatus({ machineId: d.id, status: key, note: d.ext?.status_note, byName: fullName });
    setSavingId(null);
    if (error) {
      const miss = error.code === '42703' || error.code === '42P01';
      return toast.error(miss ? MIGRATION_HINT : (tr('บันทึกสถานะไม่สำเร็จ') + ': ') + error.message);
    }
    patchDieExt(d.id, {
      die_status: key || null,
      status_updated_at: new Date().toISOString(), status_updated_by_name: fullName || null,
    });
    toast.success(`${tr("อัพเดทสถานะแล้ว")}`);
  };
  const editNote = async (d) => {
    const v = prompt('หมายเหตุสถานะ (เช่น ซ่อมคมตัด OP20 / ส่งบริษัท xxx)', d.ext?.status_note || '');
    if (v === null) return;
    const { error } = await saveDieStatus({ machineId: d.id, status: d.ext?.die_status, note: v, byName: fullName });
    if (error) {
      const miss = error.code === '42703' || error.code === '42P01';
      return toast.error(miss ? MIGRATION_HINT : (tr('บันทึกไม่สำเร็จ') + ': ') + error.message);
    }
    patchDieExt(d.id, { status_note: v.trim() || null, status_updated_at: new Date().toISOString(), status_updated_by_name: fullName || null });
    toast.success(tr("บันทึกหมายเหตุแล้ว"));
  };

  return (
    <div>
      {!ready && (
        <div data-page-note="1" style={{ ...warnBox, marginBottom: 12 }}>
          <b>{tr('⚠️ สถานะ manual ยังใช้ไม่ได้')}</b> — {MIGRATION_HINT}
          <div style={{ marginTop: 3, color: 'var(--muted)' }}>{tr("คอลัมน์ \"ใบซ่อม MO ค้าง\" ยังแสดงได้ปกติ (อ่านจากระบบแจ้งซ่อมโดยตรง")})</div>
        </div>
      )}

      {/* แถวเดียวตาม ui-standard §5 (24/12) — ตัวนับรายสถานะอยู่แท็บภาพรวม · ไลน์/สถานะอื่นหาด้วยช่องค้นหาหรือเรียงที่หัวคอลัมน์ */}
      <StdFilterBar crumbs={[{ label: 'แม่พิมพ์ (DIE)' }, { label: 'สถานะ' }]}>
        <SearchInput value={q} onChange={setQ} fields={tr('ทุกคอลัมน์ในตาราง')} />
        <span className="filter-count">{tr('แสดง')} {rows.length} {tr('ตัว')}</span>
        <Segmented value={fStatus} onChange={setFStatus} label={tr('สถานะ')} options={[
          { value: '', label: 'ทั้งหมด' },
          { value: 'mo', label: `${tr('มีใบซ่อมค้าง')} (${counts.mo})` },
          { value: 'unset', label: `${tr('ยังไม่ระบุ')} (${counts.unset})` },
          { value: 'regrind', label: `${tr('เจียรครบ')} (${counts.regrind})` },
        ]} />
      </StdFilterBar>

      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
        <div className="table-sticky" style={{ maxHeight: 'calc(100vh - 340px)' }}>
          <table className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
            <thead>
              <tr>
                <RegSortTh k="status" sort={sort} onSort={setSort}>{tr('สถานะ')}</RegSortTh>
                <RegSortTh k="no" sort={sort} onSort={setSort}>{tr('เลขแม่พิมพ์ / ชุด')}</RegSortTh>
                <RegSortTh k="line" sort={sort} onSort={setSort}>{tr('ไลน์')}</RegSortTh>
                <RegSortTh k="ton" sort={sort} onSort={setSort} align="right">{tr('ตัน')}</RegSortTh>
                <RegSortTh k="shot" sort={sort} onSort={setSort} align="right">{tr('shot สะสม')}</RegSortTh>
                <RegSortTh k="regrind" sort={sort} onSort={setSort} align="right">{tr('เจียร')}</RegSortTh>
                <RegSortTh k="mo" sort={sort} onSort={setSort}>{tr('ใบซ่อม MO ค้าง')}</RegSortTh>
                <RegSortTh k="area" sort={sort} onSort={setSort}>{tr('ตำแหน่งจัดเก็บ')}</RegSortTh>
                <RegSortTh k="updated" sort={sort} onSort={setSort}>{tr('อัพเดทสถานะล่าสุด')}</RegSortTh>
              </tr>
            </thead>
            <tbody>
              {rows.map(d => {
                const e = d.ext || {};
                const mos = openMosOf(d, moMap);
                const meta = dieStatusMeta(e.die_status);
                const placed = e.area_id && e.pos_x != null;
                return (
                  <tr key={d.id} style={{ borderTop: '1px solid var(--border)', background: mos.length ? 'rgba(239,68,68,0.05)' : 'transparent' }}>
                    <td style={{ ...tdStyle, minWidth: 190 }}>
                      {canEdit && ready ? (
                        <select value={e.die_status || ''} disabled={savingId === d.id}
                          onChange={ev => changeStatus(d, ev.target.value)}
                          style={{ ...inp, width: '100%', padding: '5px 7px', fontSize: 12, borderColor: meta.color, color: meta.color, fontWeight: 700 }}>
                          <option value="">{tr('❔ ยังไม่ระบุสถานะ')}</option>
                          {DIE_STATUSES.map(s => <option key={s.key} value={s.key}>{tr(s.label)}</option>)}
                        </select>
                      ) : (
                        <span style={{
                          fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 'var(--r-pill)',
                          color: meta.color, background: meta.bg, border: `1px solid ${meta.color}`, whiteSpace: 'nowrap',
                        }}><Icon glyph={meta.icon} size="1em" /> {tr(meta.label)}</span>
                      )}
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, display: 'flex', gap: 4, alignItems: 'baseline' }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.status_note || ''}>
                          {e.status_note ? `${e.status_note}` : ''}
                        </span>
                        {canEdit && ready && (
                          <BusyButton bare onClick={() => editNote(d)} title={tr('แก้หมายเหตุสถานะ')}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--muted)', padding: 0 }}>✎</BusyButton>
                        )}
                      </div>
                    </td>
                    <td style={{ ...tdStyle, maxWidth: 330 }}>
                      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.machine_no}>{d.machine_no}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {setNameOf(d) || '—'}{e.op_seq != null ? ` · OP${e.op_seq}` : ''}
                        {feedLineOf(d) ? <> {tr('· ป้อนไลน์')} <b style={{ color: 'var(--text2)' }}>{feedLineOf(d)}</b></> : null}
                      </div>
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{d.line_name || '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>{e.tonnage_ton ?? '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--muted)' }}>{Number(e.shot_total || 0).toLocaleString()}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: regrindOver(e) ? '#ef4444' : 'var(--text)', fontWeight: regrindOver(e) ? 800 : 400 }}>
                      {e.regrind_count || 0}{e.regrind_limit ? `/${e.regrind_limit}` : ''}{regrindOver(e) ? ' ⚠️' : ''}
                    </td>
                    <td className="tbl-grow" style={{ ...tdStyle, width: '16%' }}>
                      {mos.length ? mos.map(o => (
                        <div key={o.id} style={{ fontSize: 11.5, color: 'var(--red)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {o.mo_no || tr("(ยังไม่ออกเลข MO)")} <span style={{ fontWeight: 400 }}>· {moStatusLabel(o)}</span>
                        </div>
                      )) : <span style={{ color: 'var(--muted)' }}>—</span>}
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                      {placed ? (
                        <button onClick={() => onShowOnMap(d)} title={tr('ดูตำแหน่งบนผังจัดเก็บ')}
                          style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '3px 9px', fontSize: 11.5, color: 'var(--text)', cursor: 'pointer' }}>
                          {areaNameOf(e.area_id) || tr('ดูบนผัง')}
                        </button>
                      ) : (
                        <span style={{ fontSize: 11.5, color: 'var(--amber)' }} title={tr('ไปวางที่แท็บผังจัดเก็บ')}>{tr('ยังไม่วางบนผัง')}</span>
                      )}
                    </td>
                    <td style={{ ...tdStyle, fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                      {e.status_updated_at
                        ? <>{new Date(e.status_updated_at).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' })}
                          {e.status_updated_by_name ? <div>{e.status_updated_by_name}</div> : null}</>
                        : '—'}
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={9} style={{ ...tdStyle, textAlign: 'center', color: 'var(--muted)', padding: 24 }}>{tr('ไม่พบแม่พิมพ์ตามเงื่อนไข')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8, lineHeight: 1.7 }}>
        • "{tr("ใบซ่อม MO ค้าง\" อ่านสดจากระบบแจ้งซ่อม (/mtn-repair) — ปิด MO แล้วหายจากบอร์ดเอง ไม่ต้องมาแก้สถานะซ้ำ")}<br />
        • {tr("ประวัติว่าใครเปลี่ยนสถานะ/ค่าไหน ดูได้จาก audit log ของตาราง equipment_die (ข้อมูลตั้งต้น → ประวัติการแก้ไข ใน")} /mtn-repair)
      </div>
    </div>
  );
}
