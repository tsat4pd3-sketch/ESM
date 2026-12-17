/* <MoPastFixes> — เคสเดิมของเครื่องนี้ + เตือนเสียซ้ำ ในใบแจ้งซ่อม MO (2026-12-17 · คำสั่ง user)
   ใช้ 2 ที่ใน `/mtn-repair`: ฟอร์มแจ้งซ่อม (หลังเลือกเครื่อง+อาการ) · ใบที่เปิดดู (กล่องขั้น 1)
   · ตรรกะทั้งหมดอยู่ `utils/moPastFixes.js` (pure · เทส) ห้ามคิดในไฟล์นี้
   · ดึงใบผ่าน RPC `mtn_orders_by_machine` (DR · มีอยู่แล้ว 19/10) เลือกเฉพาะคอลัมน์ที่ใช้ (egress)
     โหลดใหม่ทุกครั้งที่แผงเปิด/เปลี่ยนเครื่อง (ไม่แคชข้ามการเปิด — ใบที่เพิ่งซ่อมเสร็จต้องเห็นทันที · review 17/12)
     เปลี่ยนอาการไปมาในแผงเดิม = ไม่ยิงซ้ำ
   · ขอ CAP+1 แถวเพื่อรู้ว่าถูกตัด (RPC คืนใบล่าสุดตาม report_at) ⇒ ถูกตัด = ขึ้นป้ายว่านับไม่ครบ ห้ามบอก "ไม่มีเคสเดิม"
   · 🔴 โหลดไม่ได้ = เขียนบนจอ (ห้ามโชว์ "ไม่มีเคสเดิม" ทั้งที่อ่านไม่ได้) · ไม่เขียนฐาน · ไม่ส่งข้อมูลออกนอกระบบ */
import { useEffect, useMemo, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { machineKey } from '../utils/machineNo';
import { pastFixes, repeatsOf, REPEAT_DAYS } from '../utils/moPastFixes';
import { fmtDate } from '../utils/dateFormat';
import { tr } from '../utils/i18n';
import Icon from './Icon';

const COLS = 'id, mo_no, machine_no, line_name, problem_characteristic, status, is_sample, report_at, repair_done_at, root_cause, solution';
const CAP = 300;
function loadHistory(machineNo) {
  const k = machineKey(machineNo);
  return supabaseDR.rpc('mtn_orders_by_machine', { p_machine_no: machineNo, p_limit: CAP + 1 }).select(COLS)
    .then(({ data, error }) => {
      if (error) return { rows: [], cut: false, err: error.message || String(error) };
      // ด่านชั้นสองเหมือน MachineRepairHistory — RPC คืนเกิน/เปลี่ยน = ใบเครื่องอื่นห้ามปน
      const all = (data || []).filter(o => machineKey(o.machine_no) === k);
      const cut = all.length > CAP;
      return { rows: cut ? all.slice(0, CAP) : all, cut, err: null };
    }, (e) => ({ rows: [], cut: false, err: e?.message || String(e) }));
}

const box = (c) => ({
  marginTop: 6, padding: '7px 9px', borderRadius: 'var(--r-md)', fontSize: 12,
  border: `1.5px solid var(--${c}-line)`, background: `var(--${c}-dim)`,
});

/** machineNo · characteristic · refAt (ms/ISO = เวลาที่ใบนี้แจ้ง · ฟอร์มใหม่ = ตอนเปิดฟอร์ม) · excludeId · lineNames */
export default function MoPastFixes({ machineNo, characteristic, refAt, excludeId = null, lineNames = null }) {
  const key = machineKey(machineNo);
  const [st, setSt] = useState({ key: '', rows: [], cut: false, err: null, loading: false });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    setSt({ key, rows: [], cut: false, err: null, loading: true });
    loadHistory(machineNo).then(r => { if (alive) setSt({ key, rows: r.rows, cut: r.cut, err: r.err, loading: false }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const famKey = Array.isArray(lineNames) ? lineNames.join('|') : '';
  const q = useMemo(() => ({ machineNo, characteristic, refAt, excludeId, lineNames: famKey ? famKey.split('|') : null }),
    [machineNo, characteristic, refAt, excludeId, famKey]);
  const ready = st.key === key && !st.loading && !st.err;
  const fixes = useMemo(() => (ready ? pastFixes(st.rows, q) : null), [ready, st.rows, q]);
  const reps = useMemo(() => (ready ? repeatsOf(st.rows, q) : []), [ready, st.rows, q]);

  if (!key || !String(characteristic || '').trim()) return null;
  if (st.key !== key || st.loading) return <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>{tr("กำลังดูเคสเดิมของเครื่องนี้…")}</div>;
  if (st.err) return <div style={{ fontSize: 11.5, color: 'var(--amber)', marginTop: 6 }}>{tr("โหลดประวัติเครื่องไม่ได้ — ยังบอกเคสเดิมไม่ได้")}: {st.err}</div>;

  const cutNote = st.cut
    ? <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 3 }}>{tr("เครื่องนี้มีใบมากกว่า")} {CAP} {tr("ใบ — นับเฉพาะ")} {CAP} {tr("ใบล่าสุด ใบเก่ากว่านั้นไม่ได้นับ")}</div>
    : null;

  return (
    <div>
      {reps.length > 0 && (
        <div style={box('red')}>
          <div style={{ fontWeight: 800, color: 'var(--red)', display: 'flex', gap: 5, alignItems: 'center' }}>
            <Icon name="Repeat" size={14} />
            {tr("เสียซ้ำ: อาการนี้เคยซ่อมที่เครื่องนี้แล้วภายใน")} {REPEAT_DAYS} {tr("วัน")} ({reps.length} {tr("ใบ")})
          </div>
          {reps.slice(0, 3).map(o => (
            <div key={o.id} style={{ color: 'var(--text2)', marginTop: 3 }}>
              <b style={{ color: 'var(--text)' }}>{o.mo_no || tr('(ยังไม่ออกเลข)')}</b>
              {' · '}{o._daysBefore === 0 ? tr('วันเดียวกัน') : `${o._daysBefore} ${tr("วันก่อน")}`}
              {o.root_cause ? ` · ${tr("สาเหตุ")}: ${o.root_cause}` : ''}{o.solution ? ` · ${tr("วิธีแก้")}: ${o.solution}` : ''}
            </div>
          ))}
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{tr("ซ่อมแล้วกลับมาอีก — ควรหาสาเหตุจริงมากกว่าแก้แบบเดิม · ระบบเตือนเท่านั้น ไม่บล็อก")}</div>
        </div>
      )}
      {fixes && fixes.causes.length > 0 ? (
        <div style={box('blue')}>
          <div style={{ fontWeight: 800, display: 'flex', gap: 5, alignItems: 'center' }}>
            <Icon name="Wrench" size={14} />
            {fixes.broad
              ? `${tr("เคสเดิมของเครื่องนี้ (ทุกอาการ)")} ${fixes.total} ${tr("ใบ")}`
              : `${tr("เครื่องนี้ อาการนี้ เคยซ่อม")} ${fixes.total} ${tr("ครั้ง")}`}
          </div>
          {fixes.broad && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 2 }}>{tr("อาการที่เลือกกว้าง ระบบจึงนับทุกใบของเครื่องนี้ — อาจเป็นคนละเรื่อง · เลือกหัวข้อย่อยที่ตรงกว่าจะแม่นขึ้น")}</div>}
          {fixes.causes.map(c => (
            <div key={c.cause} style={{ color: 'var(--text2)', marginTop: 3 }}>
              <b style={{ color: 'var(--text)' }}>{c.count}×</b> {tr("สาเหตุ")}: {c.cause}
              {c.fix ? <> · {tr("แก้บ่อยสุด")}: <b style={{ color: 'var(--text)' }}>{c.fix}</b>{c.fixCount < c.count ? ` (${c.fixCount}/${c.count})` : ''}</> : null}
              {c.lastAt ? <span style={{ color: 'var(--muted)' }}> · {tr("ล่าสุด")} {fmtDate(c.lastAt)}{c.lastMo ? ` ${c.lastMo}` : ''}</span> : null}
            </div>
          ))}
          {fixes.noCause > 0 && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{tr("ไม่ได้ลงสาเหตุ")} {fixes.noCause} {tr("ใบ (ไม่นับ)")}</div>}
          {cutNote}
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{tr("นับจากใบซ่อมจริงในระบบ ไม่ได้ส่งข้อมูลออกนอกระบบ")}</div>
        </div>
      ) : (
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>
          {st.cut
            ? tr("ไม่เจอเคสเดิมใน 300 ใบล่าสุดของเครื่องนี้ — ใบเก่ากว่านั้นไม่ได้นับ")
            : (fixes?.broad ? tr("ยังไม่มีเคสเดิมที่ลงสาเหตุไว้ของเครื่องนี้") : tr("ยังไม่มีเคสเดิมของเครื่องนี้ อาการนี้"))}
        </div>
      )}
    </div>
  );
}
