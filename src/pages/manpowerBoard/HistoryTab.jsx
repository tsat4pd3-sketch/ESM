/* 📦 HistoryTab ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useState, useEffect, useMemo } from 'react';
import SortTable from '../../components/SortTable';
import { supabase } from '../../supabaseClient';
import TimeRangeBar from '../../components/TimeRangeBar';
import useTimeRange from '../../utils/useTimeRange';
import { fetchAllPages } from '../../utils/fetchByIds';
import { addDaysStr } from '../../utils/workDate';
import { ALL } from '../../utils/filterLabels';
import { SLOT_AUDIT_TABLES, lineFamilyOf, describeSlotChanges, summarizeSlotChanges, SLOT_KIND_META } from '../../utils/manpowerBoard';
import { dateLocale, tr as trI18n } from '../../utils/i18n';

/* ═════════════════════════ 📜 ประวัติการเปลี่ยนช่อง ═════════════════════════
   อ่าน audit_log ของ 3 ตารางค่าตั้งบอร์ด (ไม่มีตารางประวัติแยก) · ตัดตามส่วนงานที่เลือก ·
   แปลเป็นภาษาคน + สรุปรายเดือนผ่าน describeSlotChanges/summarizeSlotChanges (manpowerBoard.js · มีเทส)
   รายงานย้อนหลัง ⇒ โหลดเมื่อเปลี่ยนช่วง/ส่วนงานเท่านั้น ไม่ poll ไม่ realtime */
/* 🔴 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน"): เลิกเพดาน 3,000 แถว — เดิมเรียง id เก่า→ใหม่
   แล้วหยุดที่ 3,000 ⇒ ช่วงยาว "ของใหม่ล่าสุด" หายไปทั้งที่อยู่ในช่วงที่เลือก (สรุปรายเดือนเดือนท้ายเป็น 0)
   ดึงครบทุกหน้า (ยอมช้า) · เพดานหน้าใหญ่ไว้กันวนไม่จบเท่านั้น (ชนจริง = ป้ายเตือนข้างล่าง) */
const HISTORY_MAX_PAGES = 1000;
export function HistoryTab({ section, dept, deptParam, nodes, lines, stations, employees, lineFam = [] }) {
  const tr = useTimeRange();
  const [rows, setRows] = useState([]);
  const [state, setState] = useState({ loading: true, error: '', truncated: false });
  const from = tr.from, to = tr.to;

  useEffect(() => {
    let alive = true;
    setState(s0 => ({ ...s0, loading: true }));
    // ขอบช่วงเป็นวันไทย — แปลงเป็นเวลา +07:00 เอง (ห้าม toISOString ของวันที่ท้องถิ่น)
    fetchAllPages(() => supabase.from('audit_log')
      .select('id, table_name, action, actor, old_data, new_data, changed_at')
      .in('table_name', SLOT_AUDIT_TABLES)
      .gte('changed_at', `${from}T00:00:00+07:00`).lt('changed_at', `${addDaysStr(to, 1)}T00:00:00+07:00`),
    { orderBy: 'id', maxPages: HISTORY_MAX_PAGES })
      .then(({ rows: r, error, truncated }) => {
        if (!alive) return;
        setRows(r || []);
        setState({ loading: false, error: error || '', truncated });
      });
    return () => { alive = false; };
  }, [from, to]);

  const scoped = useMemo(() => {
    if (!section) return { items: [], unattributed: 0 };
    const kids = new Map();
    for (const n of nodes) if (n.parent_id) (kids.get(n.parent_id) || kids.set(n.parent_id, []).get(n.parent_id)).push(n);
    const subOf = (rootId) => {
      const set = new Set([rootId]);
      for (const stack = [rootId]; stack.length;) for (const c of kids.get(stack.pop()) || []) { set.add(c.id); stack.push(c.id); }
      return set;
    };
    const sub = subOf(section.id);
    const refs = nodes.filter(n => sub.has(n.id) && n.kind === 'line' && n.ref_line_id != null).map(n => n.ref_line_id);
    const famIds = new Set(lineFamilyOf(lines, refs).map(l => String(l.id)));
    // 🏷️ กรองแผนก (?dept=) — ทีม = ใต้ต้นไม้แผนกนั้น · จุดงาน/ช่าง = ไลน์ในกลุ่มไลน์ของแผนก (ชุดเดียวกับที่บอร์ดใช้ `dept.lines`)
    //   แผนกที่เลือกไม่อยู่ในส่วนงานนี้แล้ว (dept=null) = ไม่มีอะไรตรง ห้ามถอยไปโชว์ทั้งส่วนงานเงียบๆ
    const deptSub = deptParam && dept?.node ? subOf(dept.node.id) : new Set();
    const deptLineIds = new Set((dept?.lines || []).map(l => String(l.id)));
    let unattributed = 0, teamHidden = 0;
    const lineIdSet = new Set(lineFam.map(l => String(l.id)));
    const inSection = ({ kind, nodeId, lineId }) => (kind === 'team' ? sub.has(nodeId) : lineId == null || famIds.has(String(lineId)));
    const out = describeSlotChanges(rows, {
      nodeById: new Map(nodes.map(n => [n.id, n])),
      stationById: new Map(stations.map(st => [String(st.id), st])),
      lineById: new Map(lines.map(l => [String(l.id), l])),
      empById: new Map(employees.map(e => [e.id, e])),
      // จุดงานที่ถูกลบไปแล้ว (lineId ไม่รู้) = โชว์ไว้ก่อน — ประวัติห้ามหาย ดีกว่าตัดทิ้งเพราะสืบส่วนงานไม่ได้
      inScope: (c) => {
        if (!inSection(c)) return false;
        // 🧩 กรองถึงไลน์ — ช่องรายทีม (ตั้งที่โหนดทีม) แยกลงไลน์ไม่ได้ = ไม่แสดง แต่นับบอกบนจอ
        if (lineIdSet.size) {
          if (c.kind === 'team') { teamHidden += 1; return false; }
          if (c.lineId == null) { unattributed += 1; return false; }
          return lineIdSet.has(String(c.lineId));
        }
        if (!deptParam) return true;
        if (c.kind === 'team') return deptSub.has(c.nodeId);
        // จุดงานที่ถูกลบไปแล้ว สืบแผนกไม่ได้ — ไม่ใส่ในแผนกไหน แต่นับไว้บอกบนจอ (ห้ามหายเงียบ)
        if (c.lineId == null) { unattributed += 1; return false; }
        return deptLineIds.has(String(c.lineId));
      },
    });
    return { items: out, unattributed, teamHidden };
  }, [rows, section, dept, deptParam, nodes, lines, stations, employees, lineFam]);
  const list = scoped.items;
  const months = useMemo(() => summarizeSlotChanges(list), [list]);

  const th = {
    textAlign: 'left', fontSize: 12, fontWeight: 700, padding: '9px 10px', color: 'var(--text2)',
    background: 'var(--core-head)', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 2,
    boxShadow: 'inset -1px 0 0 var(--core-grid), inset 0 -1px 0 var(--core-head-line)',
  };
  const td = { padding: '7px 10px', fontSize: 13, borderTop: '1px solid var(--border)', boxShadow: 'inset -1px 0 0 var(--core-grid)', verticalAlign: 'top' };
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  const fmtAt = (t) => new Date(t).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
  const monthTh = (ym) => { const [y, m] = ym.split('-'); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(dateLocale(), { month: 'short', year: 'numeric' }); };
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <TimeRangeBar scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView}
        note={`${trI18n("ส่วนงาน")} ${section?.name || '–'}${deptParam ? ` · ${trI18n("แผนก")} ${dept?.name || trI18n('(ไม่อยู่ในส่วนงานนี้)')}` : ''} · ${trI18n("ช่องต่อทีม · คนต่อกะของจุดงาน · ช่างประจำไลน์ (จากบันทึกการแก้ไขของระบบ")})`} />
      {state.error && <div className="card" style={{ padding: 10, borderLeft: '4px solid var(--red)', fontSize: 13 }}>{trI18n('⚠️ โหลดประวัติไม่สำเร็จ —')} {state.error}</div>}
      {state.truncated && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{trI18n('⚠️ แสดงได้ไม่เกิน')} {(HISTORY_MAX_PAGES * 1000).toLocaleString()} {trI18n('รายการ — ช่วงนี้มีมากกว่านั้น ให้ย่อช่วงวันที่')}</div>}
      {!state.loading && scoped.teamHidden > 0 && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>🧩 {trI18n('กรองถึงไลน์ — ซ่อนการเปลี่ยนช่องรายทีม')} {scoped.teamHidden} {trI18n('รายการ (ช่องตำแหน่งตั้งรายทีม แยกลงไลน์ไม่ได้ · ล้างการกรองไลน์เพื่อดู)')}</div>
      )}
      {!state.loading && scoped.unattributed > 0 && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ℹ️ อีก')} {scoped.unattributed} {trI18n("รายการเป็นจุดงานที่ถูกลบไปแล้ว สืบไม่ได้ว่าเป็นของแผนกไหน — ไม่ได้แสดงในตัวกรองแผนก (เลือก")} "{ALL.dept}" {trI18n("เพื่อดู")})</div>
      )}
      {state.loading ? <div style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('กำลังโหลด…')}</div> : !list.length ? (
        <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('ไม่มีการเปลี่ยนช่อง/คนต่อกะ/ช่างประจำไลน์ของ')}{deptParam ? trI18n("แผนก") : trI18n("ส่วนงาน")}{trI18n('นี้ในช่วงที่เลือก')}</div>
      ) : (
        <>
          <div className="card" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid var(--border)' }}>{trI18n('สรุปรายเดือน')}</div>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{trI18n('เดือน')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('แก้ (ครั้ง)')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ช่องต่อทีม สุทธิ')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('คน/กะของจุด สุทธิ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ช่าง เข้า / ออก')}</th><th style={th}>{trI18n('คนแก้')}</th>
              </tr></thead>
              <tbody>
                {months.map(m => (
                  <tr key={m.month}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{monthTh(m.month)}</td>
                    <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{m.count}</td>
                    <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{signed(m.teamDelta)}</td>
                    <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{signed(m.stationDelta)}</td>
                    <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>+{m.techIn} / −{m.techOut}</td>
                    <td style={{ ...td, color: 'var(--text2)' }}>{m.actors.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
            <div style={{ padding: '6px 12px 10px', fontSize: 12, color: 'var(--muted)' }}>
              {trI18n("สุทธิ = ผลรวมของ (ค่าใหม่ − ค่าเดิม) · ล้างค่า = ลดเท่าค่าเดิม (บอร์ดกลับไปใช้ค่าถัดไปในลำดับ: ช่องต่อทีม → จุดงาน")} → std)
            </div>
          </div>
          <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{trI18n('เวลา')}</th><th style={th}>{trI18n('คนแก้')}</th><th style={th}>{trI18n('เรื่อง')}</th><th style={th}>{trI18n('ที่ไหน')}</th>
                <th style={th}>{trI18n('ทีม')}</th><th style={th}>{trI18n('เปลี่ยนเป็น')}</th>
              </tr></thead>
              <tbody>
                {list.map(c => (
                  <tr key={c.id}>
                    <td style={{ ...td, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmtAt(c.at)}</td>
                    <td style={td}>{c.actor}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{SLOT_KIND_META[c.kind].icon} {trI18n(SLOT_KIND_META[c.kind].label)}</td>
                    <td style={{ ...td, maxWidth: 560 }}>{c.where}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{c.kind === 'team' ? (c.team ? `${trI18n("ทีม")} ${c.team}` : trI18n("ไม่ระบุทีม")) : '–'}</td>
                    {/* ไม่ใส่สีเขียว/แดง — ช่องเพิ่มไม่ได้แปลว่า "ดี" (UI §6.17 สี = ความหมาย) */}
                    <td style={{ ...td, fontWeight: 700, maxWidth: 480 }}>{c.text}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
          </div>
        </>
      )}
    </div>
  );
}
