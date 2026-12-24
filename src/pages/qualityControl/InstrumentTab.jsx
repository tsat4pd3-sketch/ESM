/* 📦 InstrumentTab ของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useContext, useMemo, useState, useCallback, useEffect, useImperativeHandle } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { qaWriteCtx } from '../../utils/qaViewScope';
import { canWriteLine, writeBlockText } from '../../utils/writeScope';
import LineSelect from '../../components/LineSelect';
import SelectOrFree from '../../components/SelectOrFree';
import { invalidateInstruments } from '../../utils/useInstruments';
import { useOrgSections, useOrgDepts } from '../../utils/useOrgSections';
import StdFilterBar from '../../components/StdFilterBar';
import SearchInput from '../../components/SearchInput';
import { RegSortTh } from '../../components/RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../../utils/tableSort';
import Segmented from '../../components/Segmented';
import { calState, isCalOverdue, isCalSoon, nextCalDue } from '../../utils/qaBacklog';
import { tr as trI18n } from '../../utils/i18n';
import { Chip, Field, Modal, btnSt, cardSt, fmtD, ghostBtn, inputSt, tdSt, thSt } from './shared';
import Icon from '../../components/Icon';
import { useFieldCheck } from '../../components/Field';

const INST_RULES = { code: { required: true }, name: { required: true }, cal_freq_months: { int: true, min: 1 } };

/* ════════════════════════════════════════════════════════════════════════
   TAB 5 — ทะเบียนเครื่องมือวัด + กำหนดสอบเทียบ
   ════════════════════════════════════════════════════════════════════════ */
const EMPTY_INST = { code: '', name: '', inst_type: '', brand: '', serial_no: '', range_spec: '', resolution: '', location: '', line_name: '', cal_freq_months: 12, last_calibrated: '', cal_by: '', cert_no: '', status: 'active', remark: '' };

export function InstrumentTab({ newRef, lineObjs, canManage }) {
  /* 🔐 เครื่องมือวัดมี "ไลน์ประจำ" ⇒ แก้รอบ calibration/สถานะ ได้เฉพาะไลน์ส่วนงานตัวเอง (audit 15/10)
     เครื่องมือที่ไม่ผูกไลน์ (ของกลาง/ห้อง cal) = ตัดสินไม่ได้ ⇒ ไม่บล็อก */
  const { role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const instCtx = useMemo(() => qaWriteCtx({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx }, lineObjs),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, lineObjs]);
  // ตำแหน่ง/แผนกของเครื่องมือ = หน่วยงานในผังองค์กร (org_nodes) — เดิมพิมพ์เอง (2026-09-07)
  const orgSections = useOrgSections();
  const deptsOf = useOrgDepts();
  const orgUnits = useMemo(() => [...new Set([...orgSections, ...deptsOf('')])], [orgSections, deptsOf]);
  const [list, setList] = useState([]);
  const [modal, setModal] = useState(null);
  const fc = useFieldCheck(modal, INST_RULES);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('');   // '' | 'soon' | 'overdue'
  const [sort, setSort] = useState(NO_SORT);
  /* ปุ่ม "เพิ่ม" อยู่บน Tool Bar ของหน้าแม่ (UI §6.69) — หน้าแม่เรียก `newRef.current.open()` */
  useImperativeHandle(newRef, () => ({ open: () => setModal({ ...EMPTY_INST }) }), []);

  const load = useCallback(async () => {
    const { data } = await supabase.from('qa_instruments').select('*').order('code');
    setList(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const f = modal;
    if (!fc.attempt()) return;
    const payload = {
      code: f.code.trim(), name: f.name.trim(), inst_type: f.inst_type.trim() || null,
      brand: f.brand.trim() || null, serial_no: f.serial_no.trim() || null,
      range_spec: f.range_spec.trim() || null, resolution: f.resolution.trim() || null,
      location: f.location.trim() || null, line_name: f.line_name || null,
      cal_freq_months: parseInt(f.cal_freq_months) || 12,
      last_calibrated: f.last_calibrated || null, cal_by: f.cal_by.trim() || null,
      cert_no: f.cert_no.trim() || null, status: f.status, remark: f.remark.trim() || null,
    };
    const wi = canWriteLine(instCtx, f.line_name, lineObjs);
    if (!wi.ok) { toast.info(writeBlockText(wi, { what: trI18n("เครื่องมือวัดของไลน์นี้") })); return; }
    const { error } = f.id
      ? await supabase.from('qa_instruments').update(payload).eq('id', f.id)
      : await supabase.from('qa_instruments').insert(payload);
    if (error) { toast.error(`${trI18n("บันทึกไม่สำเร็จ")}: ${error.message}`); return; }
    invalidateInstruments(); // cache ทะเบียนเครื่องมือกลาง (useInstruments) — ให้ <InstrumentSelect> หน้าอื่นเห็นของใหม่
    toast.success(trI18n("บันทึกแล้ว ✓"));
    setModal(null);
    load();
  };

  const soonN = list.filter(isCalSoon).length, overN = list.filter(isCalOverdue).length;
  const rangeText = (i) => `${i.range_spec || ''}${i.resolution ? ` / ${i.resolution}` : ''}`;
  const placeText = (i) => [i.location, i.line_name].filter(Boolean).join(' · ');
  const statusText = (i) => trI18n(calState(i).label);
  const shown = sortRows(
    list.filter(i => (show === 'soon' ? isCalSoon(i) : show === 'overdue' ? isCalOverdue(i) : true)
      && matchesSearch(search, [i.code, i.name, i.serial_no, i.inst_type, rangeText(i), placeText(i), i.last_calibrated && fmtD(i.last_calibrated), nextCalDue(i) && fmtD(nextCalDue(i)), statusText(i)])),
    sort,
    { code: i => i.code, name: i => i.name, type: i => i.inst_type, range: rangeText, place: placeText,
      last: i => i.last_calibrated, due: nextCalDue, status: statusText });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* แถวเดียวตาม ui-standard §5 (24/12) · การ์ดตัวนับอยู่ที่ Dashboard คุณภาพ (`QaBacklog`) สูตรเดียวกัน */}
      <StdFilterBar crumbs={[{ label: 'เครื่องมือวัด' }]}>
        <SearchInput value={search} onChange={setSearch} fields={trI18n('ทุกคอลัมน์ในตาราง')} />
        <span className="filter-count">{shown.length} {trI18n('ตัว')}</span>
        <Segmented label={trI18n('สถานะสอบเทียบ')} value={show} onChange={setShow} options={[
          { value: '', label: 'ทั้งหมด' },
          { value: 'soon', label: `${trI18n('ใกล้ครบกำหนด')} (${soonN})` },
          { value: 'overdue', label: `${trI18n('เกินกำหนด')} (${overN})` },
        ]} />
      </StdFilterBar>

      <div className="table-sticky" style={{ ...cardSt, padding: 0, overflowX: 'auto' }}>
        <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
          <thead><tr>
            <RegSortTh k="code" sort={sort} onSort={setSort}>{trI18n('รหัส')}</RegSortTh><RegSortTh k="name" sort={sort} onSort={setSort}>{trI18n('ชื่อเครื่องมือ')}</RegSortTh><RegSortTh k="type" sort={sort} onSort={setSort}>{trI18n('ชนิด')}</RegSortTh><RegSortTh k="range" sort={sort} onSort={setSort}>Range / Res.</RegSortTh>
            <RegSortTh k="place" sort={sort} onSort={setSort}>{trI18n('ตำแหน่ง')}</RegSortTh><RegSortTh k="last" sort={sort} onSort={setSort}>{trI18n('สอบเทียบล่าสุด')}</RegSortTh><RegSortTh k="due" sort={sort} onSort={setSort}>{trI18n('ครบกำหนด')}</RegSortTh><RegSortTh k="status" sort={sort} onSort={setSort}>{trI18n('สถานะ')}</RegSortTh>
            {canManage && <th style={thSt}></th>}
          </tr></thead>
          <tbody>
            {shown.map(i => {
              const s = calState(i);
              return (
                <tr key={i.id}>
                  <td style={{ ...tdSt, fontWeight: 700 }}>{i.code}</td>
                  <td className="tbl-grow" style={tdSt}>{i.name}{i.serial_no ? <span style={{ color: 'var(--muted)', fontSize: 11 }}> · S/N {i.serial_no}</span> : ''}</td>
                  <td style={tdSt}>{i.inst_type || '—'}</td>
                  <td style={tdSt}>{i.range_spec || '—'}{i.resolution ? ` / ${i.resolution}` : ''}</td>
                  <td style={tdSt}>{[i.location, i.line_name].filter(Boolean).join(' · ') || '—'}</td>
                  <td style={{ ...tdSt, whiteSpace: 'nowrap' }}>{fmtD(i.last_calibrated)}</td>
                  <td style={{ ...tdSt, whiteSpace: 'nowrap', fontWeight: 700, color: s.color }}>{fmtD(nextCalDue(i))}</td>
                  <td style={tdSt}><Chip label={trI18n(s.label)} color={s.color} /></td>
                  {canManage && <td style={tdSt}>
                    <button className="tbtn" style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13 }} onClick={() => setModal({
                      ...EMPTY_INST, ...i,
                      inst_type: i.inst_type || '', brand: i.brand || '', serial_no: i.serial_no || '',
                      range_spec: i.range_spec || '', resolution: i.resolution || '', location: i.location || '',
                      line_name: i.line_name || '', last_calibrated: i.last_calibrated || '', cal_by: i.cal_by || '',
                      cert_no: i.cert_no || '', remark: i.remark || '',
                    })}><Icon glyph="✏️" size="1em" /></button>
                  </td>}
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td style={tdSt} colSpan={9}><span style={{ color: 'var(--muted)' }}>{list.length ? `${trI18n('ไม่พบเครื่องมือที่ตรงกับที่เลือก')} (${trI18n('จากทั้งหมด')} ${list.length} ${trI18n('ตัว')})` : trI18n('ไม่มีเครื่องมือวัดในทะเบียน')}</span></td></tr>}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={modal.id ? `${modal.code}` : trI18n("เพิ่มเครื่องมือวัด")} onClose={() => setModal(null)} width={620}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <Field label={trI18n('รหัส')} fc={fc} name="code"><input style={inputSt} value={modal.code} onChange={e => setModal(f => ({ ...f, code: e.target.value }))} /></Field>
            <Field label={trI18n('ชื่อเครื่องมือ')} fc={fc} name="name"><input style={inputSt} value={modal.name} onChange={e => setModal(f => ({ ...f, name: e.target.value }))} /></Field>
            <Field label={trI18n('ชนิด')}><input style={inputSt} placeholder="caliper / micrometer / torque" value={modal.inst_type} onChange={e => setModal(f => ({ ...f, inst_type: e.target.value }))} /></Field>
            <Field label={trI18n('ยี่ห้อ')}><input style={inputSt} value={modal.brand} onChange={e => setModal(f => ({ ...f, brand: e.target.value }))} /></Field>
            <Field label="Serial No."><input style={inputSt} value={modal.serial_no} onChange={e => setModal(f => ({ ...f, serial_no: e.target.value }))} /></Field>
            <Field label="Range"><input style={inputSt} placeholder="0-150 mm" value={modal.range_spec} onChange={e => setModal(f => ({ ...f, range_spec: e.target.value }))} /></Field>
            <Field label="Resolution"><input style={inputSt} placeholder="0.01 mm" value={modal.resolution} onChange={e => setModal(f => ({ ...f, resolution: e.target.value }))} /></Field>
            <Field label={trI18n('ตำแหน่ง/แผนก')}>
              <SelectOrFree value={modal.location} options={orgUnits} placeholder={trI18n('— เลือกจากผังองค์กร —')} freePlaceholder={trI18n("ระบุเอง เช่น ห้อง CMM")} style={inputSt}
                onChange={v => setModal(f => ({ ...f, location: v }))} />
            </Field>
            <Field label={trI18n('ไลน์')}>
              <LineSelect lines={lineObjs} value={modal.line_name || ''} placeholder={trI18n('— ไม่ระบุ —')} style={inputSt}
                onChange={v => setModal(f => ({ ...f, line_name: v }))} />
            </Field>
            <Field label={trI18n('รอบสอบเทียบ (เดือน)')} fc={fc} name="cal_freq_months"><input type="number" min="1" style={inputSt} value={modal.cal_freq_months} onChange={e => setModal(f => ({ ...f, cal_freq_months: e.target.value }))} /></Field>
            <Field label={trI18n('สอบเทียบล่าสุด')}><input type="date" style={inputSt} value={modal.last_calibrated} onChange={e => setModal(f => ({ ...f, last_calibrated: e.target.value }))} /></Field>
            <Field label={trI18n('หน่วยงานสอบเทียบ')}><input style={inputSt} value={modal.cal_by} onChange={e => setModal(f => ({ ...f, cal_by: e.target.value }))} /></Field>
            <Field label={trI18n('เลขที่ Certificate')}><input style={inputSt} value={modal.cert_no} onChange={e => setModal(f => ({ ...f, cert_no: e.target.value }))} /></Field>
            <Field label={trI18n('สถานะ')}>
              <select style={inputSt} value={modal.status} onChange={e => setModal(f => ({ ...f, status: e.target.value }))}>
                <option value="active">{trI18n('ใช้งาน')}</option><option value="repair">{trI18n('ส่งซ่อม')}</option><option value="retired">{trI18n('ยกเลิกใช้')}</option>
              </select>
            </Field>
            <Field label={trI18n('หมายเหตุ')} span><input style={inputSt} value={modal.remark} onChange={e => setModal(f => ({ ...f, remark: e.target.value }))} /></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button style={ghostBtn} onClick={() => setModal(null)}>{trI18n('ยกเลิก')}</button>
            <button style={btnSt()} onClick={() => save()}>{trI18n('บันทึก')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
