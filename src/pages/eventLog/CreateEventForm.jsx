/* 📦 ฟอร์มบันทึกเหตุการณ์ (CreateEventForm) ของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ของร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import { useMemo } from 'react';
import { supabase } from '../../supabaseClient';
import { getLineFamilyNames, getLineFamilyIds } from '../../utils/lineHierarchy';
import LineSelect from '../../components/LineSelect';
import MachineSelect from '../../components/MachineSelect';
import PersonSelect from '../../components/PersonSelect';
import useColumnHistory from '../../utils/useColumnHistory';
import { tint } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';
import { CAT_META, ROLE_META } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ─── TimeInput24 — native time picker (spinner arrows + clock UI) ─── */
function TimeInput24({ value = '', onChange, style = {} }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input type="time" value={value || ''} step="60"
        onChange={e => onChange?.({ target: { value: e.target.value } })}
        style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 14, flex: '1 1 auto', minWidth: 0,
          background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)',
          borderRadius: 'var(--ctl-r)', padding: '5px 8px', ...style }} />
      <button type="button" title={tr('ใช้เวลาปัจจุบัน')}
        onClick={() => onChange?.({ target: { value: new Date().toTimeString().slice(0,5) } })}
        style={{ fontSize: 12, fontWeight: 700, padding: '5px 8px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', color: 'var(--text)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {tr("ตอนนี้")}
      </button>
    </div>
  );
}

/* ─── Create Form ──────────────────────────────────────────────── */
export function CreateEventForm({ form, setForm, groupedEvents, lines, matrix, checkItems, eventDefs, onSubmit, submitting }) {
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));
  // ครอบครัวไลน์ที่เลือก (แม่+ลูก) — ให้เครื่อง/พนักงานของไลน์นี้ขึ้นก่อนใน picker (ไม่ตัดไลน์อื่น · 2026-09-07)
  const famNames = useMemo(() => (form.line_name ? getLineFamilyNames(lines, form.line_name) : []), [lines, form.line_name]);
  const famIds = useMemo(() => (form.line_name ? [...getLineFamilyIds(lines, form.line_name)] : []), [lines, form.line_name]);
  // 📜 ค่าที่เคยบันทึกใน cqi15_event_logs (Main) — สถานีที่ยังไม่ลง /machines / ชื่อพนักงานที่พ้นทะเบียน ยังเลือกซ้ำได้ ไม่หายเงียบ (2026-09-07)
  const stationHist = useColumnHistory(supabase, 'cqi15_event_logs', 'station_number', { upper: true });
  const operatorHist = useColumnHistory(supabase, 'cqi15_event_logs', 'weld_cell_operator');

  const selectedEvent = eventDefs.find(d => d.event_no === parseInt(form.event_no));
  const eventChecks = selectedEvent
    ? matrix.filter(m => m.event_no === selectedEvent.event_no)
    : [];

  // Group checks by role
  const checksByRole = {};
  eventChecks.forEach(ch => {
    const roles = ch.responsible.split('/').map(r => r.replace('*','').trim());
    roles.forEach(rk => {
      if (!checksByRole[rk]) checksByRole[rk] = [];
      const item = checkItems.find(c => c.check_no === ch.check_no);
      if (item) checksByRole[rk].push({ ...item, is_critical: ch.is_critical });
    });
  });

  const catMeta = selectedEvent ? CAT_META[selectedEvent.category] : null;

  return (
    <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
      {/* Left: Form fields */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{tr('ข้อมูล Event')}</div>

        <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('วันที่')}</label>
            <input type="date" value={form.work_date} onChange={e => f('work_date', e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('เวลา')}</label>
            <TimeInput24 value={form.event_time} onChange={e => f('event_time', e.target.value)} />
          </div>
        </div>

        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('ไลน์ผลิต *')}</label>
          <LineSelect lines={lines} value={form.line_name} placeholder={tr('-- เลือกไลน์ --')}
            onChange={v => f('line_name', v)} />
        </div>

        <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Station Number</label>
            {/* station = เลขเครื่อง (SP-67) จากทะเบียน machines (DR) — ออกรายงาน CQI-15 ให้ลูกค้าตรวจ ต้องสะกดตรงทะเบียน (2026-09-07) */}
            <MachineSelect value={form.station_number || ''} lines={famNames} allowFree history={stationHist} freeHint={tr("สถานีที่ยังไม่มีในทะเบียนเครื่อง /machines")}
              placeholder={tr('เช่น SP-67')} onChange={r => f('station_number', r.machine_no)} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Weld Cell Operator</label>
            {/* พนักงานจากทะเบียน employees — คนในครอบครัวไลน์ที่เลือกขึ้นก่อน · เก็บชื่อ snapshot เหมือนเดิม (2026-09-07) */}
            <PersonSelect source="employees" value={form.weld_cell_operator || ''} lineIds={famIds} history={operatorHist}
              placeholder={tr('ชื่อพนักงาน')} onChange={r => f('weld_cell_operator', r.name)} />
          </div>
        </div>

        {/* Event selector */}
        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Event *</label>
          <select value={form.event_no} onChange={e => f('event_no', e.target.value)}>
            <option value="">{tr('-- เลือก Event --')}</option>
            {Object.entries(groupedEvents).map(([cat, evs]) => (
              <optgroup key={cat} label={`Category ${cat}: ${tr(CAT_META[cat].labelTh)}`}>
                {evs.map(ev => (
                  <option key={ev.event_no} value={ev.event_no}>
                    #{ev.event_no} {ev.name_th || ev.name_en}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {catMeta && (
          <div style={{ padding: '10px 14px', borderRadius: 'var(--r-md)', background: catMeta.bg, border: `1px solid ${tint(catMeta.color, 'line')}`, display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 20 }}><Icon glyph={catMeta.icon} size="1em" /></span>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: catMeta.color }}>Category {selectedEvent.category} · {catMeta.labelTh}</div>
              <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>{selectedEvent.name_th}</div>
            </div>
          </div>
        )}

        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Issue / สาเหตุ')}</label>
          <textarea rows={3} placeholder={tr('อธิบายปัญหาที่เกิดขึ้น...')} value={form.issue_description}
            onChange={e => f('issue_description', e.target.value)}
            style={{ resize: 'vertical' }} />
        </div>

        {/* Qty */}
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8, fontWeight: 700 }}>{tr('จำนวนชิ้นงาน')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(64px, 1fr))', gap: 8 }}>
            {[
              { k: 'qty_total',  label: tr("ทั้งหมด"), color: 'var(--blue)' },
              { k: 'qty_ok',     label: 'OK',       color: 'var(--green)' },
              { k: 'qty_ng',     label: 'NG',        color: 'var(--red)' },
              { k: 'qty_rework', label: 'Rework',   color: 'var(--amber)' },
              { k: 'qty_scrap',  label: 'Scrap',    color: 'var(--blue)' },
            ].map(q => (
              <div key={q.k} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: q.color, marginBottom: 4 }}>{tr(q.label)}</div>
                <input type="number" min={0} value={form[q.k]}
                  onChange={e => f(q.k, e.target.value)}
                  style={{ textAlign: 'center', padding: '6px 4px', fontSize: 14, fontWeight: 700 }} />
              </div>
            ))}
          </div>
        </div>

        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Remark</label>
          <input type="text" value={form.remark} onChange={e => f('remark', e.target.value)} placeholder={tr('หมายเหตุเพิ่มเติม (ถ้ามี)')} />
        </div>

        <BusyButton bare
          onClick={onSubmit}
          busy={submitting} busyLabel={tr('กำลังบันทึก...')}
          disabled={!form.line_name || !form.event_no}
          style={{ padding: '12px 0', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontWeight: 800, fontSize: 15, cursor: 'pointer', marginTop: 4 }}>
          {tr('บันทึก Event & ส่ง Notification')}
        </BusyButton>
      </div>

      {/* Right: Checklist preview */}
      <div className="card">
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 16 }}>
          Checklist {tr("ตาม")} Matrix
          {selectedEvent && <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400, marginLeft: 8 }}>Event #{selectedEvent.event_no} · {eventChecks.length} {tr('รายการ')}</span>}
        </div>

        {!selectedEvent ? (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)', fontSize: 13 }}>
            {tr("เลือก Event เพื่อดู")} Checklist
          </div>
        ) : Object.keys(checksByRole).length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)', fontSize: 13 }}>
            {tr("ไม่มี Checklist สำหรับ Event นี้")}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {Object.entries(checksByRole).map(([rk, items]) => {
              const rm = ROLE_META[rk] || { label: rk, color: '#aaa', bg: 'rgba(128,128,128,0.1)' };
              return (
                <div key={rk}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: rm.bg, color: rm.color, border: `1px solid ${tint(rm.color, 'line')}` }}>
                      {rk} · {tr(rm.label)}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{items.length} {tr('รายการ')}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {items.map(item => (
                      <div key={item.check_no} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 10px', borderRadius: 'var(--r-md)', background: 'var(--bg3)', borderLeft: `3px solid ${rm.color}` }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: rm.color, minWidth: 20, marginTop: 1 }}>#{item.check_no}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: 'var(--text)', lineHeight: 1.4 }}>{item.name_th}</div>
                          {item.is_critical && (
                            <span style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700 }}>{tr('⚠ ต้องตรวจสอบชิ้นงานหลัง event')}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
