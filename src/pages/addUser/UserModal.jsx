/* ฟอร์มเพิ่ม/แก้ผู้ใช้ (Modal) ของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { tr } from '../../utils/i18n';
import { STAFF_KINDS, STAFF_SUPPORT } from '../../utils/staffKind';
import { ORPHAN_SECTION, ORPHAN_SECTION_LABEL, deptOptionsFor } from '../../utils/sectionScope';
import { staffKindHint } from '../../utils/employeeIdentity';
import { positionOptionsWith, POSITION_LEVELS, levelOfPosition, levelMeta, maintenanceKindOfPosition, positionLabel } from '../../utils/positions';
import { pmTeamsSync } from '../../utils/pmTeams';
import { can } from '../../utils/permissions';
import { accessSummaryForRole } from '../../App';
import { recommendScopeDepth } from '../../utils/derivedScope';
import { getWorkDate } from '../../utils/workDate';   // 🔭 ② แนะนำจาก "อยู่ตรงไหนของผัง × เลเวล" (ค่ามือชนะเสมอ)
import { depthForLevel, isWiderThan, SCOPE_DEPTHS, SCOPE_DEPTH_META } from '../../utils/scopeDepth';
import { kindLabel as assignKindLabel } from '../../utils/orgAssignments';
import { divisionLabel as divisionLabelSafe, divisionOfNode } from '../../utils/orgDivisions';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { SCOPE_KIND_META } from '../../utils/orgScope';
import { deptNameOf, teamKeyOf } from '../../utils/mtnTeams';
import Modal from '../../components/Modal';
import Icon from '../../components/Icon';
import { IS_GROUP } from '../../appPlatform';   // 🏭 ช่องเลือกโรงงานตอนสร้างบัญชี (ระบบกรุ๊ป · ขั้น E6)
import LineSelect from '../../components/LineSelect';
import SearchInput from '../../components/SearchInput';
import SearchSelect from '../../components/SearchSelect';
import InfoMore from '../../components/InfoMore';
import UserAccessPanel from './UserAccessPanel';   // 🔐 4 แกน: Authorization + Responsible (ระบบกรุ๊ป · 24/12)
import { labelSt, isMtnTeamRole, DEPT_ADMIN_ELIGIBLE, posOpts, TEAM_DESC, nzThai, REF_LABEL, RoleOptGroups } from './shared';

export function renderUserModal({ handleCreate, handleUpdate, setShowModal, setResetPw, handleResetPassword, resetPw, resetPwBusy, setEmpSearch, emps, setForm, empMatches, empSearchMissed, empSearch, newEmp, orgNodes, addEmployee, newEmpSaving, setNewEmp, newPos, setNewPos, addPosition, newPosSaving, sectionOpts, orphanDeptOpts, empById, teamOpts, lines, linkedEmp, orgAllNodes, myAssignments, nodesById, legacyUnmapped, homeSectionForSave, ccFromEmp, ccReady, ccSearch, setCcSearch, ccCov, ccRows, effSections, ccUnknown, toggleCc, form, setF, error, modalMode, users, editingId, deleteBlock, setReassignTo, handleDelete, reassignTo, loading, grpSites, grpSite, setGrpSite, grpMoveTo = '', setGrpMoveTo = () => {}, editPlantName = null, editPlantId = null }) {
  /* จอ desktop: ขยายกว้าง 2 คอลัมน์ ห้ามทรงแคบสูงจนล้นจอ (UI-CONVENTIONS "ขยายกว้างก่อนยอมสูงเกินจอ") */
  return (
    <Modal title={modalMode === 'create' ? tr("เพิ่มผู้ใช้ใหม่") : tr("แก้ไขข้อมูลผู้ใช้")}
          width={920} busy={loading} onClose={() => setShowModal(false)}
          footer={<>
                {modalMode === 'edit' && form.role !== 'admin' && (
                  <button type="button" onClick={() => handleDelete()} disabled={loading}
                    title={tr('ลบบัญชีถาวร (ลบตัวเอง/บัญชี admin ไม่ได้)')}
                    style={{ padding: '12px 16px', background: 'var(--red-dim)', color: 'var(--red)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', fontWeight: 700, fontSize: 13, cursor: loading ? 'default' : 'pointer' }}>
                    {tr('ลบผู้ใช้')}
                  </button>
                )}
                <button
                  onClick={modalMode === 'create' ? handleCreate : handleUpdate}
                  disabled={loading}
                  style={{ flex: 2, padding: 12, background: loading ? 'var(--muted)' : 'var(--amber)', color: '#fff', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: 14, cursor: loading ? 'default' : 'pointer' }}
                >
                  {loading ? tr('กำลังบันทึก...') : modalMode === 'create' ? tr('สร้าง Account') : tr('บันทึก')}
                </button>
                <button
                  onClick={() => setShowModal(false)}
                  style={{ flex: 1, padding: 12, background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', cursor: 'pointer' }}
                >
                  {tr('ยกเลิก')}
                </button>
          </>}>

            <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 13, alignItems: 'start' }}>
              {/* โซน 1: ตัวตน (ตำแหน่ง = แสดงผล) แยกชัดจากโซน 2: สิทธิ์ — เคยปนกันจน user งงว่าตำแหน่งคือสิทธิ์ */}
              <div style={{ gridColumn: '1 / -1', fontSize: 12, fontWeight: 800, color: 'var(--accent)', borderBottom: '1px solid var(--border)', paddingBottom: 5 }}>
                {tr("ข้อมูลบัญชี & ตัวตน")}
              </div>
              {modalMode === 'create' ? (
                <>
                  <div>
                    <label style={labelSt}>{tr('อีเมล')}</label>
                    <input type="email" placeholder="user@company.com" value={form.email} onChange={e => setF('email', e.target.value)} />
                  </div>
                  <div>
                    <label style={labelSt}>{tr('รหัสผ่าน (อย่างน้อย 6 ตัว)')}</label>
                    <input type="password" placeholder="••••••" value={form.password} onChange={e => setF('password', e.target.value)} />
                  </div>
                  {IS_GROUP && grpSites?.list?.length > 0 && (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={labelSt}>{tr('โรงงานของบัญชีนี้')}</label>
                      {/* 📐 UI STD: ใช้ SearchSelect แทนช่องเลือกดิบ · ไม่เลือก/ล้างช่อง = โรงงานของฉัน (ค่าเดิม) */}
                      <SearchSelect value={grpSite}
                        options={grpSites.list.map(x => ({ id: x.id, label: `${x.name}${x.code ? ` (${x.code})` : ''}`, keywords: x.code || '' }))}
                        placeholder={tr('โรงงานของฉัน (ค่าเดิม) · พิมพ์ค้นโรงงานอื่น…')}
                        onChange={({ id }) => setGrpSite(id || '')} />
                      {grpSite && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                          {tr('สร้างให้โรงงานอื่น: ใส่อีเมล รหัสผ่าน ชื่อ และชุดสิทธิ์ (เช่น admin คนแรกของโรงงาน) · ส่วนงาน/ไลน์/ทีมด้านล่างเป็นของโรงงานคุณ ระบบจะไม่บันทึก — ให้ admin ของโรงงานนั้นตั้งต่อ')}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ padding: '8px 12px', background: 'var(--bg3)', borderRadius: 'var(--r-md)', fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon glyph="📧" size="1em" /> <span style={{ color: 'var(--text)' }}>{form.email}</span>
                  </div>
                  {/* 🏭 ระบบกรุ๊ป (23/12) — โรงงานของบัญชี + ย้ายโรงงาน · โชว์เมื่อผู้แก้ดูแลได้มากกว่า 1 โรงงาน
                      ย้าย = ล้างส่วนงาน/ไลน์/ทีม/Cost Center (ของโรงงานเดิม) ให้ admin โรงงานใหม่ตั้งต่อ */}
                  {IS_GROUP && (grpSites?.all || []).filter(x => x.id !== editPlantId).length > 0 && (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={labelSt}>{tr('โรงงานของบัญชีนี้')}: <b style={{ color: editPlantName ? 'var(--text)' : 'var(--amber)' }}>{editPlantName || tr('ไม่รู้โรงงาน')}</b></label>
                      <SearchSelect value={grpMoveTo}
                        options={(grpSites.all || []).filter(x => x.id !== editPlantId).map(x => ({ id: x.id, label: `${x.name}${x.code ? ` (${x.code})` : ''}`, keywords: x.code || '' }))}
                        placeholder={tr('ไม่ย้าย (คงโรงงานเดิม) · พิมพ์ค้นโรงงานที่จะย้ายไป…')}
                        onChange={({ id }) => setGrpMoveTo(id || '')} />
                      {grpMoveTo && (
                        <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>
                          {tr('ย้ายโรงงาน: ส่วนงาน / ไลน์ / ทีม / Cost Center ที่ตั้งไว้จะถูกล้างตอนบันทึก — ให้ admin โรงงานใหม่ตั้งต่อ · ชุดสิทธิ์ (role) คงเดิม')}
                        </div>
                      )}
                    </div>
                  )}
                  {form.role !== 'admin' && (
                    <div>
                      <label style={labelSt}>{tr('ตั้งรหัสผ่านใหม่ (กรณีลืมรหัส / login ไม่ได้)')}</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {/* input ใน flex row ต้องกำหนด width เอง (กฎ F5 — index.css default 100%) */}
                        <input type="text" placeholder={tr('รหัสใหม่ อย่างน้อย 6 ตัว...')} value={resetPw}
                          onChange={e => setResetPw(e.target.value)}
                          autoComplete="off"
                          style={{ flex: 1, width: 'auto', minWidth: 0 }} />
                        <button type="button" onClick={handleResetPassword}
                          disabled={resetPwBusy || resetPw.length < 6}
                          style={{ padding: '8px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                            cursor: (resetPwBusy || resetPw.length < 6) ? 'not-allowed' : 'pointer',
                            background: 'var(--amber-dim)', color: 'var(--amber)', border: '1px solid var(--amber-line)',
                            opacity: (resetPwBusy || resetPw.length < 6) ? 0.5 : 1 }}>
                          {resetPwBusy ? tr('กำลังตั้ง...') : tr('รีเซ็ตรหัส')}
                        </button>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                        {tr("รหัสเดิมใช้ไม่ได้ทันที — แจ้งรหัสใหม่ให้เจ้าตัว แล้วแนะนำให้ไปเปลี่ยนเองที่เมนูเปลี่ยนรหัสผ่าน")}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <label style={labelSt}>{tr('ประเภทบัญชี')}</label>
                {/* ⚠️ บัญชีของคน ต้องผูกตัวตนจากฐานพนักงาน — ทีม/ไลน์/ส่วนงาน อ่านจากที่นั่นที่เดียว
                    บัญชีหน่วยงาน/อุปกรณ์ (maintenance/warehouse1/Display) ไม่มีตัวตนใน employees และไม่ควรมี */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  {[
                    { k: 'person', icon: '👤', label: tr("บัญชีของคน"), desc: tr("ผูกกับพนักงานในฐานข้อมูล") },
                    /* ⚠️ 2026-09-21 เปลี่ยนคำจาก "บัญชีหน่วยงาน/อุปกรณ์" — คำเดิมอ่านแล้วเหมือน
                       "บัญชีของหน่วยงานนั้น" เลยถูกเลือกให้คนจริง 32 ใบ (QC/หัวหน้าแผนก/วิศวกร) */
                    { k: 'shared', icon: '🖥️', label: tr("บัญชีกลาง (ไม่ใช่คน)"), desc: tr("จอ TV · บัญชีประจำกะ/เครื่อง") },
                  ].map(o => (
                    <button key={o.k} type="button"
                      onClick={() => { setF('accountKind', o.k); if (o.k === 'shared') setF('employeeId', ''); }}
                      style={{
                        flex: '1 1 190px', width: 'auto', textAlign: 'left', cursor: 'pointer', padding: '8px 10px',
                        borderRadius: 'var(--r-md)', fontSize: 12,
                        border: `1px solid ${form.accountKind === o.k ? 'var(--accent)' : 'var(--border2)'}`,
                        background: form.accountKind === o.k ? 'var(--green-dim)' : 'var(--bg2)',
                        color: form.accountKind === o.k ? 'var(--text)' : 'var(--text2)',
                      }}>
                      <div style={{ fontWeight: 700 }}><Icon glyph={o.icon} size="1em" /> {tr(o.label)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr(o.desc)}</div>
                    </button>
                  ))}
                </div>
                {!form.accountKind && (
                  <div style={{ fontSize: 11, color: 'var(--amber)', marginBottom: 6 }}>
                    ⚠️ {tr("บัญชีนี้ยังไม่ได้ระบุประเภท — เลือกให้ถูก แล้วระบบจะรู้ว่าต้องผูกตัวตนไหม")}
                  </div>
                )}
                {/* 🔴 กันซ้ำรอย: 32 บัญชีของคนจริงเคยถูกติดป้าย "ไม่ใช่คน" เพราะหาชื่อในฐานไม่เจอ
                    ชื่อที่เป็น "คำไทย 2 คำขึ้นไป" = แทบจะเป็นชื่อคนเสมอ → เตือนไว้ก่อน (ไม่บล็อก) */}
                {form.accountKind === 'shared' && /^[\u0E00-\u0E7F]+\s+[\u0E00-\u0E7F]+/.test((form.fullName || '').trim()) && (
                  <div style={{ fontSize: 11, color: 'var(--amber)', marginBottom: 6, lineHeight: 1.5 }}>
                    ⚠️ {tr("ชื่อ")} "{form.fullName}" {tr("ดูเป็นชื่อคน — ถ้าเป็นคนจริงให้เลือก")} <b>{tr('บัญชีของคน')}</b> {tr("แล้วผูกตัวตน (ไม่มีในฐานพนักงานก็กดเพิ่มได้จากตรงนั้นเลย) · บัญชีกลางไว้ใช้กับ")} <b>{tr('จอ TV / บัญชีประจำเครื่อง')}</b> {tr("เท่านั้น")}
                    <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                      {tr("ติดป้ายผิด = ระบบตอบไม่ได้ว่าเขาอยู่แผนกไหน ⇒ ตัวกรอง \"แผนก\" ของการแจ้งเตือนใช้กับเขาไม่ได้")}
                    </div>
                  </div>
                )}

                {form.accountKind === 'person' ? (
                  <>
                    <label style={labelSt}>{tr('พนักงาน (ตัวตนของบัญชีนี้)')} <span style={{ color: 'var(--red)' }}>*</span></label>
                    <input type="text" placeholder={tr('ค้นด้วยรหัส / ชื่อ')} value={empSearch}
                      onChange={e => setEmpSearch(e.target.value)} style={{ marginBottom: 6 }} />
                    <select value={form.employeeId}
                      onChange={e => {
                        const emp = emps.find(x => x.id === e.target.value);
                        setF('employeeId', e.target.value);
                        // ตัวตนมาจากฐานพนักงาน — เติมให้ครบในจังหวะเดียว admin ไม่ต้องเดา
                        if (emp) setForm(f => ({
                          ...f, employeeId: emp.id, fullName: emp.name || '',
                          team: emp.team || '', lineId: emp.line_id ? String(emp.line_id) : '',
                          /* ขอบเขต "เห็น" ตั้งต้นจากส่วนงานของเขา (แก้ทีหลังได้) ·
                             บ้านจริงตามทะเบียนพนักงาน (ช่องนี้อ่านอย่างเดียว) */
                          sections: emp.section ? [emp.section] : f.sections,
                          homeSection: emp.section || f.homeSection,
                          position: emp.position || f.position,
                        }));
                      }}>
                      <option value="">{tr('— เลือกพนักงาน —')}</option>
                      {empMatches
                        .slice(0, 300)
                        .map(e2 => (
                          <option key={e2.id} value={e2.id}>
                            {e2.employee_id_code} · {e2.name}{e2.team ? ` · ${tr("ทีม")} ${e2.team}` : ''}{e2.section ? ` · ${e2.section}` : ''}
                          </option>
                        ))}
                    </select>
                    {empSearchMissed && (
                      <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4, lineHeight: 1.5 }}>
                        {tr("ไม่พบชื่อที่ตรงกับ")} "{empSearch.trim()}" — <b>{tr('แสดงรายชื่อทั้งหมดไว้ให้เลือกแทน')}</b>
                        <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                          {tr("ชื่อในฐานอาจสะกดต่างเล็กน้อย (เช่นไม่มี ์ ท้ายคำ) · ลองค้นด้วย")}<b>{tr('รหัสพนักงาน')}</b>{tr("หรือคำสั้นๆ ก่อนกดเพิ่มคนใหม่ — เพิ่มซ้ำแล้วจะมีคนเดียวกัน 2 แถวในฐาน")}
                        </div>
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                      {tr("ทีม / ไลน์ / ส่วนงาน จะมาจากฐานพนักงานอัตโนมัติ — หัวหน้าแผนกแก้ที่นั่นแล้วถือเป็นค่าจริง")}
                    </div>

                    {/* ➕ ไม่มีชื่อเขาในฐาน = เพิ่มจากตรงนี้ได้เลย ไม่ต้องไปหน้าอื่น (2026-09-21)
                        คนสายสนับสนุน (QA/PE/ธุรการ/สโตร์) ไม่เคยถูกลงทะเบียนไว้ — เดิมทางออกเดียว
                        คือกดเป็น "บัญชีหน่วยงาน" ซึ่งทำให้ระบบตอบไม่ได้ว่าเขาอยู่แผนกไหน */}
                    {!form.employeeId && !newEmp && (
                      <button type="button"
                        onClick={() => setNewEmp({ name: (empSearch.trim() || form.fullName || ''), employee_id_code: '', department: '', section: '', staff_kind: STAFF_SUPPORT })}
                        style={{ marginTop: 8, width: 'auto', padding: '7px 12px', borderRadius: 'var(--r-md)', border: '1px dashed var(--accent)',
                          background: 'transparent', color: 'var(--accent)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        {tr('＋ ไม่มีชื่อในฐานพนักงาน — เพิ่มคนนี้เข้าฐาน')}
                      </button>
                    )}

                    {newEmp && (
                      <div style={{ marginTop: 8, padding: 10, background: 'var(--bg3-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', display: 'grid', gap: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{<><Icon glyph="➕" size="1em" /> {tr('เพิ่มคนนี้เข้าฐานพนักงาน')}</>}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 8 }}>
                          <div>
                            <label style={labelSt}>{tr('ชื่อ - นามสกุล')} <span style={{ color: 'var(--red)' }}>*</span></label>
                            <input type="text" autoFocus value={newEmp.name}
                              onChange={e => setNewEmp(v => ({ ...v, name: e.target.value }))} />
                          </div>
                          <div>
                            <label style={labelSt}>{tr('รหัสพนักงาน')} <span style={{ color: 'var(--red)' }}>*</span></label>
                            <input type="text" placeholder={tr('เช่น 12345')} value={newEmp.employee_id_code}
                              onChange={e => setNewEmp(v => ({ ...v, employee_id_code: e.target.value }))} />
                          </div>
                        </div>

                        <div>
                          <label style={labelSt}>{tr('ประเภทพนักงาน')}</label>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {STAFF_KINDS.map(k => (
                              <button key={k.key} type="button" onClick={() => setNewEmp(v => ({ ...v, staff_kind: k.key }))}
                                style={{ flex: '1 1 190px', width: 'auto', textAlign: 'left', cursor: 'pointer', padding: '7px 10px', borderRadius: 'var(--r-md)', fontSize: 12,
                                  border: `1px solid ${newEmp.staff_kind === k.key ? 'var(--accent)' : 'var(--border2)'}`,
                                  background: newEmp.staff_kind === k.key ? 'var(--green-dim)' : 'var(--bg2)',
                                  color: newEmp.staff_kind === k.key ? 'var(--text)' : 'var(--text2)' }}>
                                <div style={{ fontWeight: 700 }}>{tr(k.label)}</div>
                                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr(k.desc)}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 🔴 23/09 — เดิมบังคับ "สายสนับสนุน = ขึ้นตรงฝ่าย" (ส่วนงานถูกล็อกว่าง) ซึ่งผิดกับของจริง:
                            ธุรการ/QC ที่ประจำส่วนงานมีอยู่จริง (ชญาดา = clerk สังกัด PD3) และการปล่อยส่วนงานว่าง
                            มีผลข้างเคียงกับ**การแจ้งเตือน** — `notify_recipients()` ปล่อยคนที่ไม่มีส่วนงานเลย
                            (ทั้งฝั่งบัญชีและฝั่งพนักงาน) ผ่านตัวกรองทุกส่วนงาน ⇒ เด้งหาเขาทุกใบทั้งโรงงาน
                            ⇒ เลือกส่วนงานได้ทั้ง 2 ประเภท · "ขึ้นตรงฝ่าย" เป็น**ตัวเลือกหนึ่ง** ไม่ใช่ค่าบังคับ
                            แผนก cascade ตามส่วนงาน (ใช้ deptOptionsFor เดียวกับหน้าลงทะเบียนพนักงาน) */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div>
                            <label style={labelSt}>{tr('ส่วนงาน (Section)')}</label>
                            <select value={newEmp.section}
                              onChange={e => setNewEmp(v => ({ ...v, section: e.target.value, department: '' }))}>
                              <option value="">{tr('— ไม่ระบุ —')}</option>
                              <option value={ORPHAN_SECTION}>{tr(ORPHAN_SECTION_LABEL)}</option>
                              {sectionOpts.map(sc => <option key={sc} value={sc}>{tr(sc)}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={labelSt}>{tr('แผนก')}</label>
                            <select value={newEmp.department} onChange={e => setNewEmp(v => ({ ...v, department: e.target.value }))}>
                              <option value="">{newEmp.section ? tr('— ไม่ระบุ —') : tr('— เลือกส่วนงานก่อน —')}</option>
                              {deptOptionsFor(newEmp.section, orgNodes.sections, orgNodes.depts)
                                .map(d => <option key={d.id} value={d.code || d.name}>{d.code || d.name}</option>)}
                            </select>
                          </div>
                        </div>

                        {/* 🔔 ไม่มีส่วนงานทั้ง 2 ฝั่ง = ตัวกรองส่วนงานของการแจ้งเตือนใช้กับเขาไม่ได้ */}
                        {!newEmp.section && form.sections.length === 0 && (
                          <div style={{ fontSize: 11, color: 'var(--amber)', lineHeight: 1.5 }}>
                            {tr("ไม่ได้ระบุส่วนงาน และบัญชีนี้ก็ยังไม่ได้ติ๊กขอบเขตส่วนงาน")}
                            ⇒ <b>{tr('เขาจะได้รับแจ้งเตือนของทุกส่วนงาน')}</b> ({tr("ระบบถือว่า \"ไม่จำกัดขอบเขต")}")
                            <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                              {tr("ถ้าเขาดูแลเฉพาะบางส่วนงาน ให้ติ๊ก \"ขอบเขตส่วนงาน\" ข้างล่างด้วย")}
                            </div>
                          </div>
                        )}

                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {staffKindHint(newEmp.staff_kind)}
                          {' · '}{tr("ไลน์ · ทีม · วันเริ่มงาน · รูป ไปเติมต่อที่หน้าพนักงาน")} (/operator)
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <button type="button" onClick={addEmployee} disabled={newEmpSaving}
                            style={{ width: 'auto', padding: '8px 14px', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: newEmpSaving ? 0.6 : 1 }}>
                            {newEmpSaving ? tr('กำลังบันทึก...') : tr('บันทึกเข้าฐานพนักงาน + ผูกกับบัญชีนี้')}
                          </button>
                          <button type="button" onClick={() => setNewEmp(null)}
                            style={{ width: 'auto', padding: '8px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text2)', fontSize: 12, cursor: 'pointer' }}>
                            {tr('ยกเลิก')}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <label style={labelSt}>{tr('ชื่อ - นามสกุล')}</label>
                    <input type="text" placeholder={tr('ชื่อเต็ม')} value={form.fullName} onChange={e => setF('fullName', e.target.value)} />
                  </>
                )}
              </div>

              <div>
                <label style={labelSt}>{tr('ตำแหน่งงาน (Position)')}</label>
                {/* 2026-09-07: เลิกช่อง "อื่นๆ (พิมพ์เอง)" — ตำแหน่งนอก master ไม่มีระดับงาน (คำเตือน AM/PM เงียบ)
                    ตำแหน่งใหม่ให้เพิ่มเข้าทะเบียน positions ก่อนแล้วเลือก · ค่าเก่าที่เคยพิมพ์ไว้ยังโชว์ (positionOptionsWith) ไม่หายตอนบันทึก */}
                <div style={{ display: 'flex', gap: 6 }}>
                  <select value={form.position} onChange={e => setF('position', e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                    <option value="">{tr('— ไม่ระบุ —')}</option>
                    {positionOptionsWith(form.position).map(p => (
                      <option key={p.value} value={p.value}>{tr(p.label)}{p.level == null && !posOpts().some(o => o.value === p.value) ? tr(" ⚠ นอกทะเบียน") : ''}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => setNewPos(v => (v ? null : { key: '', label_th: '', level: 'staff' }))}
                    style={{ whiteSpace: 'nowrap', padding: '0 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                    {newPos ? tr('ยกเลิก') : tr('+ เพิ่มตำแหน่งใหม่')}
                  </button>
                </div>
                {newPos && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr auto', gap: 6, marginTop: 6, alignItems: 'center', padding: 8, background: 'var(--bg3-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)' }}>
                    <input type="text" autoFocus placeholder={tr('key (a-z/_) เช่น asst_head')} value={newPos.key}
                      onChange={e => setNewPos(p => ({ ...p, key: e.target.value }))} style={{ fontFamily: 'monospace' }} />
                    <input type="text" placeholder={tr('ชื่อตำแหน่ง (ไทย) เช่น ผู้ช่วยหัวหน้าแผนก')} value={newPos.label_th}
                      onChange={e => setNewPos(p => ({ ...p, label_th: e.target.value }))} />
                    <select value={newPos.level} onChange={e => setNewPos(p => ({ ...p, level: e.target.value }))} title={tr('ระดับงาน — ใช้ตัดสินว่าใครทำ AM ใครทำ PM')}>
                      {POSITION_LEVELS.map(l => <option key={l.key} value={l.key}>{tr(l.label)}</option>)}
                    </select>
                    <button type="button" onClick={addPosition} disabled={newPosSaving}
                      style={{ whiteSpace: 'nowrap', padding: '8px 12px', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: newPosSaving ? 0.6 : 1 }}>
                      {newPosSaving ? '...' : tr('บันทึกตำแหน่ง')}
                    </button>
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  {tr("ตำแหน่งจริงในโรงงาน — ใช้แสดงตัวตน/รายงาน/ลายเซ็น")} <b>{tr('ไม่มีผลต่อสิทธิ์')}</b>
                  {(() => {
                    const lv = levelOfPosition(form.position);
                    return lv ? <> {tr('· ระดับงาน:')} <b style={{ color: 'var(--text2)' }}>{levelMeta(lv)?.label}</b></> : null;
                  })()}
                </div>
                {/* ⚠️ คำเตือน "ระดับงานไม่ตรงกับสิทธิ์ที่ให้" — แนะนำเท่านั้น ไม่บล็อก (หน้างานมีข้อยกเว้นเสมอ)
                    เคสจริงที่จับได้: ธุรการ (ระดับสนับสนุน) ที่ role ซ่อมบำรุง ได้สิทธิ์อนุมัติ PM เต็ม */}
                {(() => {
                  const kind = maintenanceKindOfPosition(form.position);   // 'am' | 'pm' | 'both' | null
                  if (!form.position || !levelOfPosition(form.position)) return null;
                  const hasPm = can('pm', 'record', form.role) || can('pm', 'approve', form.role);
                  const hasAm = can('am', 'record', form.role);
                  const msgs = [];
                  if (kind === null && (hasPm || hasAm))
                    msgs.push(`${tr("ตำแหน่งนี้เป็นสายสนับสนุน แต่ชุดสิทธิ์ที่เลือกให้บันทึก/อนุมัติผลตรวจได้ — ตรวจอีกครั้งว่าตั้งใจ")}`);
                  if (kind === 'am' && hasPm)
                    msgs.push(`${tr("ตำแหน่งนี้เป็นระดับหน้างาน (AM) แต่ชุดสิทธิ์ให้ทำงาน PM ของช่างได้ด้วย")}`);
                  if (kind === 'pm' && !hasPm)
                    msgs.push(`${tr("ตำแหน่งนี้เป็นช่าง (PM) แต่ชุดสิทธิ์ที่เลือกยังบันทึกผลตรวจ PM ไม่ได้")}`);
                  if (!msgs.length) return null;
                  return (
                    <div style={{ marginTop: 6, padding: '6px 9px', borderRadius: 'var(--r-md)', fontSize: 11, lineHeight: 1.5,
                      background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--text)' }}>
                      ⚠️ {msgs.join(' · ')}
                      <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                        {tr("เป็นแค่คำแนะนำ — สิทธิ์จริงคุมที่ จัดการสิทธิ์ (ปรับได้ตามหน้างาน")})
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 🏠 บ้านจริง — "สังกัดหน่วยไหน" (คนละคำถามกับ ② เห็นข้อมูลของใคร · 20/10)
                  🔴 บัญชีของคน: **อ่านจากทะเบียนพนักงานอย่างเดียว** ห้ามให้กรอกซ้ำที่นี่
                     (กรอก 2 ที่ = ค่าขัดกันเงียบ — เคสจริง QC 13 บัญชี ทะเบียนว่า QA แต่บัญชีกลายเป็น PD3) */}
              {(() => {
                const emp = form.accountKind === 'person' && form.employeeId ? empById[form.employeeId] : null;
                const empLink = emp
                  ? `/operator?q=${encodeURIComponent(emp.employee_id_code || emp.name || '')}`
                  : '/operator';
                if (form.accountKind === 'person') {
                  return (
                    <div>
                      <label style={labelSt}>
                        {tr('ส่วนงานที่สังกัด')}
                        <span style={{ color: 'var(--muted)', fontWeight: 400 }}> {tr('· จากฐานพนักงาน')}</span>
                      </label>
                      <div style={{ padding: '8px 12px', background: 'var(--bg3-surf)', borderRadius: 'var(--r-md)', fontSize: 12.5,
                        color: emp?.section ? 'var(--text)' : 'var(--amber)', border: '1px solid var(--border2)' }}>
                        {!emp ? tr("— ยังไม่ได้เลือกพนักงาน —")
                              : emp.section
                                ? <><Icon glyph="🏠" size="1em" /> <b>{emp.section}</b>{emp.department ? <span style={{ color: 'var(--muted)' }}> · {emp.department}</span> : null}</>
                                : tr("⚠ ทะเบียนพนักงานยังไม่ระบุส่วนงาน — ไปกรอกที่ฐานพนักงานก่อน")}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
                        {tr("ใช้ตอบว่า")} <b>{tr('“แก้ข้อมูลของใครได้”')}</b> ({tr("ชั้นสิทธิ์ที่ 3) — ไม่ใช่ช่อง ② ข้างล่างที่ตอบว่า “เห็นข้อมูลของใคร")}”
                        {emp && <> {tr('· แก้ค่านี้ที่')} <a href={empLink} style={{ color: 'var(--accent)', fontWeight: 600 }}>{tr('ฐานข้อมูลพนักงาน →')}</a></>}
                      </div>
                    </div>
                  );
                }
                /* บัญชีกลาง (จอ TV / ประจำเครื่อง) ไม่มีตัวตนในทะเบียน — เลือกเองได้ 1 ส่วนงาน */
                return (
                  <div>
                    <label style={labelSt}>{tr('ส่วนงานที่สังกัด')}</label>
                    <select value={form.homeSection} onChange={e => setF('homeSection', e.target.value)}>
                      <option value="">{tr('— ไม่ผูกส่วนงาน —')}</option>
                      {[...new Set([...sectionOpts, ...orphanDeptOpts, ...(form.homeSection ? [form.homeSection] : [])])]
                        .map(sec => <option key={sec} value={sec}>{tr(sec)}</option>)}
                    </select>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                      {tr("ใช้ตอบว่า")} <b>{tr('“แก้ข้อมูลของใครได้”')}</b> — {tr("ไม่ผูก = แก้อะไรไม่ได้นอกจากที่ชุดสิทธิ์เปิดให้ทั้งโรงงาน")}
                    </div>
                  </div>
                );
              })()}

              {/* บัญชีของคนที่ผูกพนักงานแล้ว → ทีม/ไลน์ มาจากฐานพนักงาน ล็อกไม่ให้ admin กรอกทับ
                  (ต้นเหตุเดิมของ "ทีมสลับกัน" คือช่องพวกนี้ให้กรอกเองได้) */}
              {(() => {
                const linked = form.accountKind === 'person' && !!form.employeeId;
                /* 🔴 ช่องที่ล็อก ต้องโชว์ "ค่าที่มีผลจริง" ไม่ใช่ค่าที่ค้างในบัญชี (25/09 · feedback user)
                   เกิดจริง: ตีรณา — ฐานพนักงาน team='A' แต่ `profiles.team` เป็น null ⇒ ช่องขึ้น
                   "— เลือก —" ทั้งที่ป้ายเขียนว่า "จากฐานพนักงาน" = จอโกหก แล้วกดแก้ก็ไม่ได้เพราะล็อกไว้
                   ตัวตัดสินจริงอยู่ที่ App.jsx: `emp.team ?? profiles.team` (ฐานพนักงานชนะเมื่อมีค่า)
                   ⇒ ที่นี่ต้องคิดด้วยสูตรเดียวกัน ห้ามอ่าน form.team เฉยๆ ตอน linked */
                const emp = linked ? empById[form.employeeId] : null;
                const effTeam = linked ? (emp?.team ?? form.team ?? '') : form.team;
                const effLine = linked ? (emp?.line_id ?? form.lineId ?? '') : form.lineId;
                /* ลิงก์ออกจากทางตัน — ช่องที่แก้ที่นี่ไม่ได้ ต้องบอกว่าไปแก้ที่ไหน และพาไปถึงตัวคน
                   (เดิมบอกไว้ใน `title` อย่างเดียว = ต้องเอาเมาส์ไปจ่อถึงจะเห็น มือถือไม่มีทางรู้เลย) */
                const empLink = emp
                  ? `/operator?q=${encodeURIComponent(emp.employee_id_code || emp.name || '')}`
                  : '/operator';
                const fixHint = linked && (
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    {tr("แก้ค่านี้ที่")} <a href={empLink} style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      {tr("ฐานข้อมูลพนักงาน")} →</a> ({tr("หัวหน้าแผนกเป็นคนดูแล")})
                  </div>
                );
                return (<>
                  <div>
                    <label style={labelSt}>
                      Team {form.role === 'leader' && !linked && <span style={{ color: 'var(--red)' }}>{tr('* จำเป็น')}</span>}
                      {linked && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> {tr('· จากฐานพนักงาน')}</span>}
                    </label>
                    <select value={effTeam} disabled={linked}
                      title={linked ? tr('แก้ที่ฐานข้อมูลพนักงาน (หน้าพนักงาน) — ที่นี่แสดงค่าจริงเท่านั้น') : undefined}
                      onChange={e => setF('team', e.target.value)}>
                      <option value="">{tr('— เลือก —')}</option>
                      {teamOpts.map(t => <option key={t} value={t}>Team {t} {TEAM_DESC[t] || ''}</option>)}
                    </select>
                    {/* Team ของบัญชีไม่ได้บอกแค่ "เข้ากะไหน" แต่คุม "เห็นใครบ้าง" ในหน้าเช็คชื่อด้วย
                        ต้องเขียนไว้ตรงนี้ ไม่งั้น admin เลือก A/B ให้หัวหน้าที่ดูแลทั้งไลน์แล้วเขาเห็นคนไม่ครบ */}
                    {form.role === 'leader' && (
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
                        Team {tr("คุม")}<b>{tr('ขอบเขตการมองเห็น')}</b>{tr("ในหน้าเช็คชื่อด้วย ไม่ใช่แค่กะ")} —
                        {' '}<b>A / B</b> = {tr("เห็นเฉพาะคนทีมเดียวกันในไลน์ตัวเอง")} ·
                        {' '}<b style={{ color: 'var(--text2)' }}>C</b> = {tr("ไม่หมุนกะ")} <b>{tr('เห็นคนทั้งไลน์ทุกทีม')}</b> ({tr("สำหรับหัวหน้าที่ไม่ได้ยืนประจำกะ")})
                      </div>
                    )}
                    {fixHint}
                  </div>

                  {/* ใช้ <LineSelect> ตัวกลาง (มีลำดับชั้น/scope/ไลน์ปลดระวาง) + ล็อกเมื่อผูกพนักงาน */}
                  <div title={linked ? tr('แก้ที่ฐานข้อมูลพนักงาน (หน้าพนักงาน) — ที่นี่แสดงค่าจริงเท่านั้น') : undefined}>
                    <label style={labelSt}>
                      {tr('ไลน์ผลิต / Group')} {form.role === 'leader' && !linked && <span style={{ color: 'var(--red)' }}>{tr('* จำเป็น')}</span>}
                      {linked && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> {tr('· จากฐานพนักงาน')}</span>}
                    </label>
                    <LineSelect lines={lines} value={effLine} valueKey="id" includeSupport
                      disabled={linked} onChange={v => setF('lineId', v)} />
                    {fixHint}
                  </div>
                </>);
              })()}

              <div style={{ gridColumn: '1 / -1', fontSize: 12, fontWeight: 800, color: 'var(--accent2)', borderBottom: '1px solid var(--border)', paddingBottom: 5, marginTop: 4 }}>
                {tr("สิทธิ์การใช้งานในระบบ (ไม่เกี่ยวกับตำแหน่งงานข้างบน")})
              </div>
              {/* 🧭 3 ช่องข้างล่างตอบคนละคำถาม — เขียนไว้ตรงนี้ที่เดียว (15/10 · คำสั่ง user
                  "ตอนตั้งสิทธิ์ก็ดูจะคลุมเครือ สรุปช่องนี้คือสิทธิ์ หรือส่วนงาน") */}
              <div style={{ gridColumn: '1 / -1', fontSize: 11.5, lineHeight: 1.75, color: 'var(--muted)',
                background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '8px 10px' }}>
                <div><b style={{ color: 'var(--text2)' }}>{tr('① ชุดสิทธิ์ (Role)')}</b> = <b>{tr('กดอะไรได้')}</b> {tr('— เปิดหน้า/ปุ่มไหนบ้าง ·')} <u>{tr('ไม่ได้บอกว่าสังกัดหน่วยไหน')}</u></div>
                <div><b style={{ color: 'var(--text2)' }}>{tr('② ขอบเขตการมองเห็น')}</b> = <b>{tr('เห็นข้อมูลของใคร')}</b> {tr('— กว้าง/แคบ')}</div>
                <div><b style={{ color: 'var(--text2)' }}>{tr('③ หน่วยที่ดูแล (ตามผังองค์กร)')}</b> = <b>{tr('เห็น + แก้ข้อมูลของใครได้')}</b> — {tr("ติ๊กที่ต้นไม้ Cost Center ที่เดียว · ติ๊กชั้นส่วนงาน = ได้ทุกแผนก/ไลน์ใต้ลงไป")} · <b>{tr('เห็น')}</b> = {tr("ส่วนงานของหน่วยที่ติ๊ก (ระบบเติมให้เอง")}) · <b>{tr('แก้')}</b> = {tr("เฉพาะหน่วยที่ติ๊ก")}
                  {' · '}<span style={{ color: 'var(--text2)' }}>{tr("ไม่ติ๊กเลย = เห็นทุกส่วนงาน แต่แก้ได้แค่")} <b>{tr('ส่วนงานที่สังกัด')}</b> {tr('(จากทะเบียนพนักงาน)')}</span></div>
              </div>

              <div>
                <label style={labelSt}>{tr('① ชุดสิทธิ์การใช้งาน (Role) —')} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>"{tr("กดอะไรได้\" ไม่ใช่ \"สังกัดหน่วยไหน")}"</span></label>
                <select value={form.role} onChange={e => setF('role', e.target.value)}>
                  <RoleOptGroups withDesc />
                </select>
                {/* สรุปหน้าเข้าได้จริงของ role ที่เลือก — อ่านสดจากตารางสิทธิ์ ไม่ hardcode */}
                {(() => {
                  const sum = accessSummaryForRole(form.role);
                  return (
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 5, lineHeight: 1.5 }}>
                      {sum.all
                        ? tr("✅ role นี้เข้าได้ทุกหน้า")
                        : sum.total === 0
                          ? tr("⚠️ role นี้ยังไม่ถูกเปิดสิทธิ์หน้าไหนเลย — ไปเปิดที่เมนู จัดการสิทธิ์")
                          : <>{tr('เข้าได้')} <b>{sum.total} {tr('หน้า')}</b> {tr('ในหมวด:')} {sum.groups.join(' · ')} {tr('— ปรับรายหน้าได้ที่เมนู จัดการสิทธิ์')}</>}
                    </div>
                  );
                })()}
                {/* 13/11: ใบผ่านข้ามหน่วยเป็นของ "บัญชี" ไม่ใช่ของ role — ดูช่อง 🌐 ใต้ Cost Center */}
                <div style={{ fontSize: 11, marginTop: 4, lineHeight: 1.5, color: 'var(--muted)' }}>
                  <Icon glyph="🔒" size="1em" /> role {tr("นี้แก้ได้เฉพาะหน่วยที่บัญชีดูแล (ช่อง ④ ข้างล่าง) — ของหน่วยอื่นดูได้ แต่แก้ไม่ได้ · ยกเว้นติ๊กใบผ่าน")} <Icon glyph="🌐" size="1em" />
                </div>
              </div>

              {/* 🔭 ความกว้างของการมองเห็น — คนละแกนกับ role (role = ทำอะไรได้ · อันนี้ = เห็นกว้างแค่ไหน)
                  ที่มา user: "job level manager มองได้หมด ซึ่งความจริงต้องดูว่าอยู่แผนกไหน ส่วนงานไหน"
                  🔴 ค่าเริ่มต้นต้องแคบเสมอ — "ทั้งโรงงาน" ต้องเป็นการเลือกที่เห็นได้ ไม่ใช่ผลของการเว้นว่าง
                     (deny by default · docs/ACCESS-CONTROL-STANDARDS.md §2) */}
              <div style={{ gridColumn: '1 / -1' }}>
                {(() => {
                  const lvl = levelOfPosition(form.position);
                  const emp = linkedEmp();
                  const orgReco = emp && orgAllNodes
                    ? recommendScopeDepth(emp, nodesById, { level: lvl, divisionOf: (id) => divisionOfNode(id, orgAllNodes),
                        assignments: myAssignments, today: getWorkDate() })
                    : null;
                  const suggested = orgReco?.depth || depthForLevel(lvl);
                  const recoNode = orgReco?.scope?.scopeNodeId != null ? nodesById[String(orgReco.scope.scopeNodeId)] : null;
                  const asgNode = orgReco?.assignment ? nodesById[String(orgReco.assignment.org_node_id)] : null;
                  const recoWhy = !orgReco ? null
                    : (orgReco.reason === 'acting' || orgReco.reason === 'assignment')
                      ? `${assignKindLabel(orgReco.assignment?.kind)}${asgNode ? (' ' + tr('คุม') + ' ') + asgNode.name : ''}${orgReco.assignment?.ends_on ? (' ' + tr('ถึง') + ' ') + orgReco.assignment.ends_on : ''} (${tr("ฐาน")} HR = ${positionLabel(emp?.position) || emp?.position || '-'})`
                    : orgReco.reason === 'cross_cutting' ? `${tr("สายงาน")} ${divisionLabelSafe(orgReco.division)} ${tr("เป็นงานตัดขวางทั้งโรงงาน")}`
                    : orgReco.reason === 'production_head' ? `${tr("เป็นหัวของ")} ${recoNode?.name || tr('หน่วย')} (${tr("จากตำแหน่ง")} ${positionLabel(emp?.position) || emp?.position || '-'})`
                    : orgReco.reason === 'production_member' ? `${tr("ตำแหน่งในทะเบียน")} = ${positionLabel(emp?.position) || emp?.position || '-'} (${tr("สมาชิกของ")} ${recoNode?.name || tr('หน่วย')})`
                    : orgReco.reason === 'division_unknown' ? `${tr("ผังยังไม่ระบุฝ่ายของ")} ${recoNode?.name || tr('หน่วยนี้')} — ${tr("ตั้งที่ /org-setup แล้วระบบจะแนะนำได้")}`
                    : null;
                  const recoNarrower = orgReco?.depth && isWiderThan(form.scopeDepth || 'unit', orgReco.depth);
                  return (
                    <>
                      <label style={labelSt}>{tr('② ขอบเขตการมองเห็น —')} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>"{tr("เห็นข้อมูลของใคร")}"</span></label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {SCOPE_DEPTHS.map(d => {
                          const m = SCOPE_DEPTH_META[d];
                          const on = (form.scopeDepth || 'unit') === d;
                          const wide = d === 'all';
                          const col = wide ? 'var(--amber)' : 'var(--blue)';
                          return (
                            <button key={d} type="button" title={tr(m.desc)}
                              onClick={() => setF('scopeDepth', d)}
                              style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700,
                                cursor: 'pointer', background: on ? `${tint(col, 'dim')}` : 'var(--bg2)',
                                border: `1px solid ${on ? col : 'var(--border2)'}`,
                                color: on ? col : 'var(--text2)' }}>
                              <Icon glyph={m.icon} size="1em" /> {tr(m.label)}
                              {d === suggested && <span style={{ fontSize: 11, opacity: 0.75 }}> {tr('· แนะนำ')}</span>}
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                        {tr(SCOPE_DEPTH_META[form.scopeDepth || 'unit'].desc)}
                        {orgReco?.depth
                          ? <> {tr('· ผังแนะนำ “')}{tr(SCOPE_DEPTH_META[orgReco.depth].label)}” — {recoWhy} · <b>{tr('ตั้งต่างได้')}</b></>
                          : lvl ? <> {tr('· ระดับ')} <b>{levelMeta(lvl)?.label || lvl}</b> {tr("ปกติใช้")}
                              “{tr(SCOPE_DEPTH_META[suggested].label)}” — <b>{tr('ตั้งต่างจากที่แนะนำได้')}</b> {tr('ของจริงมีข้อยกเว้นเสมอ')}</>
                            : <> {tr('· ยังไม่ได้เลือกตำแหน่ง — เลือกแล้วระบบจะแนะนำความกว้างที่เหมาะให้')}</>}
                        {orgReco && !orgReco.depth && recoWhy && <> · ⚠️ {recoWhy}</>}
                        {recoNarrower && (
                          <div style={{ color: 'var(--amber)', marginTop: 2 }}>
                            ⚠️ {tr("ตั้งไว้กว้างกว่าที่ผัง+ตำแหน่ง HR แนะนำ (ตำแหน่ง")} = {positionLabel(emp?.position) || emp?.position}) — {tr("ไม่ผิด แต่ถ้าคนนี้")}<b>{tr('รักษาการ/รับผิดชอบเพิ่ม')}</b>{tr('จริง ให้ลงที่')} <code>/org-setup</code> › {tr("มอบหมายหน่วย (มีวันหมดอายุ")})
                            <b>{tr('ไม่ต้องแก้ตำแหน่ง HR')}</b> {tr('— ระบบ')}<b>{tr('ไม่')}</b>{tr("บีบขอบเขตให้เอง")}
                          </div>
                        )}
                      </div>
                      {form.scopeDepth === 'all' && (
                        <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4, lineHeight: 1.5 }}>
                          ⚠️ <b>{tr('เห็นทุกส่วนงานทั้งโรงงาน')}</b> — {tr("รวมถึงได้รับแจ้งเตือนของทุกฝ่ายด้วย")}
                          <br />{tr("ให้เฉพาะคนที่ต้องดูข้ามฝ่ายจริงๆ (ผู้บริหาร · QA · ช่างที่ดูแลทั้งโรงงาน")})
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* 🧩 ③ เดิม (ช่องติ๊กส่วนงาน) ถูกยุบเข้าต้นไม้ CC ข้างล่างแล้ว (2026-11-02 · คำสั่ง user
                  "3 กับ 4 ควรรวมกัน · เลือก 4 มันครอบคลุมอยู่แล้ว มันตามผังองค์กร")
                  ตรงนี้เหลือแค่ "สรุปผลที่ระบบ derive" ให้แอดมินเห็นว่าบัญชีนี้จะเห็นส่วนงานไหน
                  🔴 ห้ามเอาช่องติ๊กส่วนงานกลับมา — 2 ช่องที่ตอบคำถามเดียวกันคือต้นเหตุของ "ตั้งแล้วขัดกัน" */}
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelSt}>
                  {tr('③ หน่วยที่ดูแล —')} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>"{tr("เห็น + แก้ข้อมูลของใครได้\" (ติ๊กที่ต้นไม้ข้างล่าง")})</span>
                  {form.role === 'supervisor' && <span style={{ color: 'var(--red)' }}> {tr('* จำเป็นอย่างน้อย 1')}</span>}
                </label>
                <div style={{ fontSize: 11.5, lineHeight: 1.7, padding: '7px 10px', borderRadius: 'var(--r-md)',
                  background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text2)' }}>
                  <Icon glyph="👁️" size="1em" /> <b>{tr('เห็นข้อมูลของ:')}</b>{' '}
                  {effSections.length
                    ? effSections.map(sec => (
                        <span key={sec} style={{ display: 'inline-block', margin: '1px 4px 1px 0', padding: '1px 8px', borderRadius: 'var(--r-md)',
                          fontSize: 11.5, fontWeight: 700, background: 'var(--blue-dim)', color: 'var(--blue)',
                          border: `1px ${legacyUnmapped.includes(sec) ? 'dashed' : 'solid'} var(--blue-line)` }}
                          title={legacyUnmapped.includes(sec) ? tr('ค่าเดิมที่ไม่มีรหัส CC ในผัง — ยังใช้อยู่ · กด ✕ เพื่อถอด') : tr('มาจากหน่วยที่ติ๊กด้านล่าง')}>
                          {sec}
                          {legacyUnmapped.includes(sec) && (
                            <button type="button" onClick={() => setF('sections', form.sections.filter(x => x !== sec))}
                              style={{ marginLeft: 5, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}>✕</button>
                          )}
                        </span>))
                    : <b>{tr('ทุกส่วนงาน')}</b>}
                  <span style={{ color: 'var(--muted)' }}>
                    {' '}· <Icon glyph="✏️" size="1em" /> <b>{tr('แก้ได้:')}</b> {form.respCcs.length
                      ? <>{tr('เฉพาะ')} {form.respCcs.length} {tr('หน่วยที่ติ๊ก (ตามลำดับชั้น)')}</>
                      : <>{tr('เฉพาะ ส่วนงานที่สังกัด')}{homeSectionForSave() ? <> ({homeSectionForSave()})</> : <> — <b style={{ color: 'var(--amber)' }}>{tr('ยังไม่มี → แก้ข้อมูลไม่ได้เลย')}</b></>}</>}
                  </span>
                  {legacyUnmapped.length > 0 && (
                    <div style={{ color: 'var(--muted)', marginTop: 3 }}>
                      ⚠️ {tr("กรอบประ = ค่าเดิมที่ยังไม่มีรหัส CC ในผัง (ระบบยังใช้ให้เหมือนเดิม) — ไปผูกรหัสที่")} <code>/org-setup</code> {tr("แล้วค่าจะย้ายมาที่ต้นไม้เอง")}
                    </div>
                  )}
                </div>
              </div>

              {/* ④ 💰 Cost Center ที่รับผิดชอบ — ชั้นสิทธิ์ที่ 3 "แกนใหม่" (16/10 · คำสั่ง user
                  "เซ็ตได้ว่า user ไหน response กับ cost center ไหน **ตามลำดับชั้น** ถ้า response
                   ชั้นส่วน 46 ก็ response ได้ทั้งหมดลงไป")
                  🔴 จอนี้ไม่ใช่ด่าน — ด่านจริงคือ `canWriteScope()` ในฟังก์ชันที่เขียน DB */}
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelSt}>
                  {tr('ติ๊กหน่วยที่ดูแล (Cost Center · ตามผังองค์กร) —')} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>“{tr("ติ๊กแม่ = ได้ทั้งกิ่ง")}”</span>
                </label>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 5, lineHeight: 1.6 }}>
                  {tr("ติ๊ก")}<b>{tr('ชั้นส่วนงาน')}</b> = {tr("ได้ทุกแผนก/ไลน์/ทีมที่อยู่")}<b>{tr('ใต้ลงไป')}</b>{tr("ทั้งหมด — ไม่ต้องติ๊กลูกทีละตัว · ติ๊กแล้ว \"เห็นข้อมูลของ\" ข้างบนจะเติมส่วนงานให้เอง")} · <b>{tr("ไม่ติ๊กเลย = เห็นทุกส่วนงาน แต่แก้ได้แค่ส่วนงานที่สังกัด")}</b>
                  <br />{tr('🔴 ลำดับชั้นมาจาก')}<b>{tr('ผังองค์กร')}</b> {tr('ไม่ใช่ตัวเลขรหัส — ลูกของ')} <code>2140461000</code> {tr('(PD1) คือ')} <code>2140561001</code> {tr("หลักที่ 5 เปลี่ยน")} 4→5
                  {' · '}{tr('รหัสของแต่ละหน่วยตั้งที่')} <code>/org-setup</code>
                </div>

                {/* 💡 ค่าที่ระบบอ่านได้เองจากพนักงานที่ผูกไว้ — กันคนตั้งค่าเดารหัสผิด */}
                {ccFromEmp && (
                  <div style={{ fontSize: 11, lineHeight: 1.6, marginBottom: 5, padding: '6px 9px', borderRadius: 'var(--r-md)',
                    background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', color: 'var(--text)' }}>
                    {tr("พนักงานที่ผูกกับบัญชีนี้สังกัดหน่วยที่")} CC <code>{ccFromEmp.cc}</code>
                    {ccFromEmp.from ? <> ({ccFromEmp.from}{ccFromEmp.inherited ? tr(" · ตกทอดจากหน่วยแม่") : ''})</> : null}
                    {!form.respCcs.includes(ccFromEmp.cc) && (
                      <button type="button" onClick={() => toggleCc(ccFromEmp.cc)}
                        style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700,
                          cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }}>
                        {tr('＋ ใช้รหัสนี้')}
                      </button>
                    )}
                  </div>
                )}

                {!ccReady && <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('กำลังโหลดผังองค์กร…')}</div>}
                {/* 🔴 โหลดแล้วแต่ไม่มีรหัสเลย = ผังยังไม่ได้ผูก CC — ต้องเขียนบอก ห้ามโชว์กล่องว่างเฉยๆ */}
                {ccReady && ccRows.length === 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--amber)', lineHeight: 1.6 }}>
                    ⚠️ {tr("ผังองค์กรยังไม่มีหน่วยไหนผูกรหัส Cost Center เลย — ไปกรอกที่")} <code>/org-setup</code> {tr("ก่อน จึงจะตั้งช่องนี้ได้ (ระหว่างนี้บัญชีเก่ายังใช้ค่า \"เห็นข้อมูลของ\" เดิม")})
                  </div>
                )}

                {ccReady && ccRows.length > 0 && (() => {
                  const kw = nzThai(ccSearch.trim());
                  const shown = kw
                    ? ccRows.filter(r => nzThai(`${r.cc} ${r.name} ${r.pathText}`).includes(kw))
                    : ccRows;
                  const hiddenByKw = ccRows.length - shown.length;
                  return (
                    <>
                      <div style={{ marginBottom: 5 }}>
                        <SearchInput value={ccSearch} onChange={setCcSearch} placeholder={tr('ค้นรหัส / ชื่อหน่วยงาน…')} />
                      </div>
                      <div style={{ maxHeight: 260, overflowY: 'auto', padding: '6px 8px', background: 'var(--bg3-surf)',
                        borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', display: 'grid', gap: 3, alignContent: 'start' }}>
                        {shown.length === 0 && <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('ไม่พบรหัสที่ค้น')}</span>}
                        {shown.map((r) => {
                          const on  = form.respCcs.includes(r.cc);
                          const nCov = (ccCov.covers[r.cc] || []).length;
                          const red  = ccCov.redundant[r.cc];
                          const meta = SCOPE_KIND_META[r.kind];
                          return (
                            <label key={r.cc} title={r.pathText}
                              style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 7, cursor: 'pointer', userSelect: 'none',
                                padding: '4px 8px', borderRadius: 'var(--r-md)', fontSize: 12,
                                /* เยื้องตามชั้นเพื่อให้อ่านออกว่าใครอยู่ใต้ใคร — เพดาน 3 ชั้นไม่ให้ล้นจอแคบ
                                   (ชั้นลึกกว่านั้นยังบอกที่อยู่เต็มใน tooltip `pathText`) */
                                marginLeft: Math.min(r.depth, 3) * 12,
                                background: on ? 'var(--green-dim)' : 'var(--bg2)',
                                border: `1px ${r.orphan ? 'dashed' : 'solid'} ${on ? 'var(--green-line)' : 'var(--border2)'}` }}>
                              <input type="checkbox" checked={on} onChange={() => toggleCc(r.cc)} style={{ margin: 0, width: 'auto' }} />
                              <span style={{ fontWeight: 700, color: on ? 'var(--green)' : 'var(--text2)' }}>
                                <Icon glyph={meta?.icon || '•'} size="1em" /> {r.name}
                              </span>
                              <code style={{ fontSize: 11, color: 'var(--muted)' }}>{r.cc}</code>
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr(meta?.short) || r.kind}</span>
                              {on && nCov > 0 && (
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)' }}>{tr('⤵ ครอบอีก')} {nCov} {tr('หน่วย')}</span>
                              )}
                              {red && (
                                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('⊂ ซ้ำซ้อน — อยู่ใต้')} {red} {tr('ที่ติ๊กไว้แล้ว')}</span>
                              )}
                              {r.orphan && (
                                <span style={{ fontSize: 11, color: 'var(--amber)' }}>{tr('หน่วยแม่ไม่ได้ใช้งาน')}</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                      {/* 🔴 กรองแถวออกแล้วต้องบอกว่าซ่อนไปกี่รายการ (กฎความซื่อสัตย์ของจอ) */}
                      {hiddenByKw > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
                          {tr("ซ่อนอยู่")} {hiddenByKw} {tr('รหัสเพราะคำค้น — ล้างช่องค้นเพื่อดูทั้งหมด')} {ccRows.length} {tr("รหัส")}
                        </div>
                      )}
                    </>
                  );
                })()}

                {/* สรุปผล + รหัสที่ผังไม่รู้จัก (ห้ามซ่อนค่าที่ตั้งไว้แล้ว) */}
                <div style={{ fontSize: 11, marginTop: 5, lineHeight: 1.6, color: 'var(--muted)' }}>
                  {form.respCcs.length === 0
                    ? <>{tr('ยังไม่ติ๊ก —')} {form.sections.length ? <>{tr('ใช้ค่าเดิม:')} <b>{form.sections.join(' · ')}</b></> : <>{tr('เห็นทุกส่วนงาน · แก้ได้แค่ส่วนงานที่สังกัด')}</>}</>
                    : <>{tr('ติ๊กไว้')} <b style={{ color: 'var(--green)' }}>{form.respCcs.length} {tr('หน่วย')}</b> {tr('— เห็น')} {effSections.length} {tr('ส่วนงาน · แก้ได้ตามลำดับชั้นของหน่วยที่ติ๊ก')}</>}
                </div>
                {/* 🌐 ใบผ่านข้ามหน่วย รายคน (13/11) — แทนคีย์ scope:all_units ของ role ที่ถอดไปแล้ว */}
                {form.role !== 'admin' && (
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', marginTop: 8, padding: '10px 12px', borderRadius: 8,
                    background: form.allUnits ? 'var(--amber-dim)' : 'var(--bg3)', border: `1px solid ${form.allUnits ? 'var(--amber-line)' : 'var(--border2)'}` }}>
                    <input type="checkbox" checked={!!form.allUnits} onChange={e => setF('allUnits', e.target.checked)} style={{ margin: '3px 0 0', width: 'auto' }} />
                    <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                      <b style={{ color: form.allUnits ? 'var(--amber)' : 'var(--text)' }}><Icon glyph="🌐" size="1em" /> {tr("ใบผ่านข้ามหน่วย — แก้ข้อมูลได้ทั้งโรงงาน")}</b>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        {tr("ให้เฉพาะคนที่งานเป็นงานทั้งโรงงานจริง (คลัง/จัดส่ง · วางแผน · วิศวกรรม) · ไม่ติ๊ก = แก้ได้ตาม Cost Center ที่ติ๊ก / ส่วนงานที่สังกัด")}
                        · <b>role {tr("ไม่ได้ให้สิทธิ์นี้อีกแล้ว")}</b> (manager ≠ {tr("แก้ข้ามแผนก) · ค่าที่ติ๊กข้างบนยังเก็บไว้ เผื่อถอดใบผ่านทีหลัง")}
                      </div>
                    </div>
                  </label>
                )}
                {ccUnknown.length > 0 && (
                  <div style={{ fontSize: 11, marginTop: 4, padding: '6px 9px', borderRadius: 'var(--r-md)', lineHeight: 1.6,
                    background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--text)' }}>
                    ⚠️ {tr("รหัสที่ตั้งไว้แต่")}<b>{tr('ไม่มีในผังองค์กรแล้ว')}</b>: {ccUnknown.map(cc => <code key={cc} style={{ marginRight: 6 }}>{cc}</code>)}
                    <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                      {tr("ระบบหาหน่วยเจ้าของไม่ได้")} ⇒ <b>{tr('ใช้ตัดสินสิทธิ์ไม่ได้')}</b> ({tr("ตกเป็น “ไม่รู้” = แก้ไม่ได้) — ติ๊กรหัสที่ถูกต้องเพิ่ม แล้วถอดรหัสนี้ออก")}
                      {ccUnknown.map(cc => (
                        <button key={cc} type="button" onClick={() => toggleCc(cc)}
                          style={{ marginLeft: 6, padding: '2px 8px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700,
                            cursor: 'pointer', background: 'var(--bg2-surf)', color: 'var(--text2)', border: '1px solid var(--border2)' }}>
                          {tr('ถอด')} {cc}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ทีมช่างซ่อม — แยกคิวใบแจ้งซ่อม MO (โผล่เฉพาะ role งานซ่อม) · แยกจาก Section ไม่กระทบ scope ข้อมูลผลิต */}
              {isMtnTeamRole(form.role) && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelSt}>{tr('ทีมช่างซ่อม (แยกคิวใบแจ้งซ่อม MO + บอกว่าอยู่ฝั่งช่าง)')}</label>
                  {/* 🔒 ช่องนี้ตัดสิน "ฝั่ง" ของด่านล็อกช่องเซ็นขั้น 6/7/8 ด้วย — ต้องเขียนบอกคนตั้งค่า
                      ไม่งั้น ผจก.ช่างที่ไม่ได้ติ๊กจะกดช่องของตัวเองไม่ได้ แล้วหาสาเหตุไม่เจอ */}
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', margin: '-2px 0 6px', lineHeight: 1.6 }}>
                    {tr("ติ๊ก")} = <b>{tr('ฝั่งซ่อมบำรุง')}</b> ({tr("กดช่องเซ็น “หัวหน้าแผนกช่าง” / “ผจก.ช่าง” ในใบ MO ได้) · ไม่ติ๊ก")} = <b>{tr('ฝั่งผู้แจ้ง')}</b> ({tr("กดช่อง “ผจก.ฝ่ายที่แจ้ง อนุมัติปิดใบ” ได้")})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 10px', background: 'var(--bg3-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)' }}>
                    {/* 2026-09-07: วนทีมจาก mtn_teams (pmTeamsSync — data-driven) แทน MTN_TEAMS hardcode · ค่าที่เก็บ = key เสมอ */}
                    {pmTeamsSync().map(team => {
                      const t = team.key;
                      const checked = (form.mtnTeams || []).some(x => teamKeyOf(x) === t);
                      return (
                        <label key={t} style={{
                          display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer',
                          padding: '4px 10px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 600, userSelect: 'none',
                          background: checked ? 'var(--amber-dim)' : 'var(--bg2)',
                          border: `1px solid ${checked ? 'var(--amber-line)' : 'var(--border2)'}`,
                          color: checked ? 'var(--accent2)' : 'var(--text2)',
                        }}>
                          <input type="checkbox" checked={checked}
                            onChange={() => setF('mtnTeams', checked ? form.mtnTeams.filter(x => teamKeyOf(x) !== t) : [...form.mtnTeams, t])}
                            style={{ margin: 0 }} />
                          {team.icon ? `` : ''}{deptNameOf(t)}
                        </label>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
                    {tr("เลือกทีมที่ user คนนี้สังกัด — หน้าแจ้งซ่อม (MO) จะ")}<b>{tr('โชว์คิวของทีมนี้ก่อน')}</b> {tr('+ เดาหน่วยงานปลายทางตอนแจ้ง · ช่างฝ่ายผลิตที่ first-response เลือก')} <b>PRODUCTION</b> · {tr("ไม่ติ๊กเลย = เห็นคิวทุกทีม")}
                    {/* ช่องนี้เป็น "ครึ่งหนึ่ง" ของการตั้งช่างฝ่ายผลิต — ต้องบอกอีกครึ่งไว้ตรงนี้ด้วย
                        ไม่งั้น admin ติ๊กทีมแล้วงงว่าทำไมเขายังกดรับงานไม่ได้ (ข้อความอีกชุดอยู่ในใบซ่อม ซึ่ง admin ไม่ได้เปิด) */}
                    <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                      <Icon glyph="🔧" size="1em" /> <b style={{ color: 'var(--text2)' }}>{tr('ช่างของฝ่ายผลิต')}</b> — {tr("ไม่มี role เฉพาะ ใช้ role ตามขอบเขตที่ดูแล (ระดับไลน์ / ระดับส่วน) แล้วติ๊กทีมที่นี่ · ให้เขา")}<b>{tr('รับงาน-ซ่อม-ตรวจ (ขั้น 2-4) ของใบทีมตัวเอง')}</b>{tr('ได้ ต้องเปิดคีย์')} <code>mtn_repair:service_own_team</code> {tr('ให้ role นั้นที่')} <b>/permissions</b> {tr("ด้วย")}
                      <b> {tr('(ต้องครบทั้ง 2 อย่าง)')}</b>
                    </div>
                  </div>
                </div>
              )}

              {/* แอดมินหน่วยงาน — ชั้น 2 (แก้/ตั้งค่า/อนุมัติ เฉพาะหน่วยงานตัวเอง) ซ้อนบน role เดิม · โผล่ทุก role ยกเว้น admin/display */}
              {DEPT_ADMIN_ELIGIBLE(form.role) && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '10px 12px', borderRadius: 'var(--r-md)',
                    background: form.deptAdmin ? 'var(--amber-dim)' : 'var(--bg3)', border: `1px solid ${form.deptAdmin ? 'var(--amber-line)' : 'var(--border2)'}` }}>
                    <input type="checkbox" checked={!!form.deptAdmin} onChange={e => setF('deptAdmin', e.target.checked)} style={{ margin: 0, width: 'auto' }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: form.deptAdmin ? 'var(--amber)' : 'var(--text)' }}>{tr('เป็นแอดมินหน่วยงาน')}</span>
                  </label>
                  <InfoMore size={11} style={{ marginTop: 4 }} id="au_deptadmin"
                    lead={<>{tr('ให้สิทธิ์')} <b>{tr('แก้ข้อมูล master/ตั้งค่า/อนุมัติ')}</b> {tr("เฉพาะหน่วยงานของตัวเอง · ไม่ติ๊ก = ใช้งานได้อย่างเดียว")}</>}>
                    {tr("ครอบเฉพาะหน้าที่ role นี้เข้าถึงได้อยู่แล้ว")} — <b>{tr('ไม่ใช่ admin ระบบ')}</b>
                    ({tr("ไม่ได้จัดการสิทธิ์ / ผังองค์กร / เพิ่ม user ทั้งระบบ")})
                    <br />{tr("ปรับว่า \"แอดมินหน่วยงานทำอะไรได้\" ที่หน้าจัดการสิทธิ์ คอลัมน์")} <Icon glyph="🛡️" size="1em" />
                  </InfoMore>
                </div>
              )}


              {(form.role === 'supervisor' || form.role === 'leader') && (
                <div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--muted)', padding: '8px 10px', background: 'var(--bg3)', borderRadius: 'var(--r-md)', lineHeight: 1.5 }}>
                  ⚠️ {form.role === 'supervisor'
                    ? tr("สิทธิ์ระดับส่วน เห็นเฉพาะข้อมูลใน Section ที่ติ๊กไว้ — ถ้าไม่กำหนดจะเห็นทุกส่วนงานแบบไม่จำกัด")
                    : tr("สิทธิ์ระดับไลน์ เห็นเฉพาะข้อมูลในไลน์+Team ที่กำหนด — ถ้าไม่กำหนดจะเห็นทุกไลน์แบบไม่จำกัด")}
                </div>
              )}

              {/* ⚠️ ช่อง "📬 Notify Email" ถูกถอดออก 2026-08-17 (คำสั่ง user "เราไม่ได้มีระบบ email")
                  ระบบไม่มีการส่งอีเมลเลย — ไม่มี provider ใดๆ ในโปรเจค (resend/sendgrid/smtp/nodemailer = 0 จุด)
                  แจ้งเตือนทั้งหมดไป Telegram (notification_rules) + in-app (notifications) + Web Push
                  ของเดิมเขียนว่า "รับการแจ้งเตือนจากระบบ (4M Changes, ขาดงาน ฯลฯ)" = คำสัญญาที่ระบบทำไม่ได้
                  แอดมินที่กรอกจะเชื่อว่าคนนั้นได้เมล ทั้งที่ไม่มีอะไรถูกส่ง (ตอนถอด: กรอกไว้ 0 จาก 64 คน)
                  คอลัมน์ `profiles.notify_email` **ยังอยู่** (ไม่ drop — ไม่มีข้อมูล ไม่รีบ และเผื่อวันหน้าทำระบบเมลจริง)
                  ถ้าจะเปิดใช้ ต้องมีตัวส่งเมลจริงก่อน แล้วค่อยเอาช่องนี้กลับมา */}

              {/* 🔐 4 แกนของผู้ใช้ (24/12 · user "ต้องแยกไห้ชัด role / position / authorization / responsible") — ระบบกรุ๊ปเท่านั้น */}
              {IS_GROUP && modalMode === 'edit' && editingId && <UserAccessPanel profileId={editingId} />}

              {error && (
                <div style={{ gridColumn: '1 / -1', padding: '8px 12px', background: 'var(--red-dim)', border: '1px solid var(--red-dim)', borderRadius: 'var(--r-md)', color: 'var(--red)', fontSize: 13 }}>
                  ❌ {error}
                </div>
              )}

              {/* 🗑️ ลบแล้วติดประวัติ — เขียนให้เห็นว่าติดอะไรกี่แถว แล้วให้เลือกบัญชีรับโอน (คนเดียวกันเท่านั้น) */}
              {modalMode === 'edit' && deleteBlock && (() => {
                const total = deleteBlock.blockers.reduce((s, b) => s + Number(b.n || 0), 0);
                const others = users.filter(u => u.id !== editingId && u.role !== 'display');
                return (
                  <div style={{ gridColumn: '1 / -1', padding: '10px 12px', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', fontSize: 12, lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 700, color: 'var(--amber)', fontSize: 13 }}>
                      ⛔ {tr("ลบไม่ได้ — บัญชีนี้มีประวัติผูกอยู่")} {total} {tr("รายการ")}
                    </div>
                    <ul style={{ margin: '4px 0 6px', paddingLeft: 18, color: 'var(--text2)' }}>
                      {deleteBlock.blockers.map(b => (
                        <li key={`${b.tbl}.${b.col}`}>{REF_LABEL[`${b.tbl}.${b.col}`] || `${b.tbl}.${b.col}`} <b>{b.n}</b> {tr('รายการ')}</li>
                      ))}
                    </ul>
                    <div style={{ color: 'var(--text2)' }}>
                      {tr("ถ้าใบนี้เป็น")}<b>{tr('บัญชีซ้ำของคนเดียวกัน')}</b> {tr("ให้โอนประวัติไปบัญชีที่ใช้จริงแล้วค่อยลบ — ประวัติ \"ใครตรวจ/ใครสร้าง\" จะไม่หาย · ถ้าเป็นคนละคน")} <b>{tr('อย่าโอน')}</b> {tr("ให้เปลี่ยนรหัสผ่าน/ลดสิทธิ์แทนการลบ")}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                      <select value={reassignTo} onChange={e => setReassignTo(e.target.value)} style={{ flex: 1, minWidth: 220 }}>
                        <option value="">{tr('— เลือกบัญชีที่จะรับโอนประวัติ —')}</option>
                        {others.map(u => (
                          <option key={u.id} value={u.id}>{u.full_name || tr("(ไม่มีชื่อ)")} · {u.email}</option>
                        ))}
                      </select>
                      <button type="button" disabled={!reassignTo || loading} onClick={() => handleDelete(reassignTo)}
                        style={{ padding: '8px 12px', background: reassignTo ? 'var(--red-dim)' : 'var(--bg3)', color: reassignTo ? 'var(--red)' : 'var(--muted)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', fontWeight: 700, fontSize: 12, cursor: reassignTo && !loading ? 'pointer' : 'default' }}>
                        {<><Icon glyph="🔀" size="1em" /> {tr('โอนประวัติแล้วลบ')}</>}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
        </Modal>
  );
}
