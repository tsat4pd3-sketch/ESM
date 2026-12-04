/* 📋 แท็บ `StaleTab` ของหน้า /daily-report (แยกจาก `src/pages/DailyReport.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บ Live + สลับแท็บอยู่ที่ DailyReport.jsx */
import { useContext, useState } from 'react';
import InfoMore from '../../components/InfoMore';   // ⓘ คำอธิบายยาวพับไว้ (UI §6.10)
import { supabaseDR } from '../../supabaseClient';
import { UserContext } from '../../App';
import { fmtDate } from '../../utils/dateFormat';
import { toast } from '../../components/Toast';
import { isSharedAccount, can } from '../../utils/permissions';
import { fetchByIds } from '../../utils/fetchByIds';
import SearchInput from '../../components/SearchInput';
import { STALE_SESSION_DAYS, ballSideText } from '../../utils/staleSessions';
import { cleanVoidReason, SESSION_VOID, SESSION_STATUSES_REAL } from '../../utils/sessionStatus';
import { tr } from '../../utils/i18n';
import { saveBtnStyle } from './shared';

/* ═══════════════════════════════════════════════════════════════
   ⏰ STALE TAB — ไล่ปิดกะที่ค้าง (2026-08-26 · คำสั่ง user)
   แยกออกจาก Live เพราะเป็นงานคนละจังหวะ: Live = กะที่กำลังเดินอยู่ตอนนี้ ·
   แท็บนี้ = ตามเก็บงานค้างของหัวหน้าแผนก (คิวที่ต้องเคลียร์ให้หมด)
   ⚠️ อ่านอย่างเดียว + พาไปที่กะนั้นในแท็บ Live — **ห้ามใส่ปุ่มปิด/อนุมัติรวบทีเดียวที่นี่**
      ปิดกะต้องยืนยันยอดผลิต/OEE รายกะ (modal ปิดกะ) · กดรวบ = stamp ตัวเลขที่ไม่มีคนดู
═══════════════════════════════════════════════════════════════ */
export function StaleTab({ stale, onOpenSession, role }) {
  const { fullName } = useContext(UserContext);   // ชื่อคนที่ทำโมฆะ — เก็บไว้กับใบ (voided_by_name)
  const rows = stale?.rows || [];
  const [q, setQ] = useState('');
  const [side, setSide] = useState('all');   // all | sv (รอ SV อนุมัติ) | leader (ยังไม่ขอปิด)

  /* 🧹 เคลียร์ "กะเปล่า" ทีเดียว — ส่วนหนึ่งของกะค้างคือกะที่เปิดผิด/เปิดทิ้งไว้ ไม่มีข้อมูลเลย
     แล้วไม่มีใครกล้าแตะเพราะต้องเข้าไปกดทีละกะ
     🔴 19/10 (QC audit ข้อ ③): เปลี่ยนจาก `delete` เป็น **โมฆะ** — เก็บแถวไว้ ประกาศว่าไม่ใช่กะจริง
        ⇒ ยังตอบได้ว่าไลน์ไหนเปิดผิดบ่อย (ซึ่งคือต้นเหตุที่ควรแก้) · กฎ §production_sessions.status
     ⚠️ ทำได้เฉพาะกะที่ "ไม่มี Order/Downtime/ของเสีย เลย" — กะเปล่าไม่ได้สร้างข้อมูลเท็จอะไร
        ต่างจาก auto-close ที่ต้อง stamp OEE จากยอดที่ไม่มีคนยืนยัน (ยังห้ามทำตามกฎเดิม)
     ⚠️ ยิงคิวรีเฉพาะตอนกดปุ่ม ไม่ใช่ตอนเปิดแท็บ (กฎ egress)
     ⚠️ ผ่าน fetchByIds เสมอ · error/truncated ห้ามกลืน — โหลดไม่ครบแล้วเดาว่า "เปล่า" = ลบกะที่มีข้อมูลทิ้ง */
  const [emptyScan, setEmptyScan] = useState(null);   // null=ยังไม่ตรวจ · { busy, ids, err }
  const scanEmpty = async () => {
    const ids = rows.map(o => o.id);
    if (!ids.length) return;
    setEmptyScan({ busy: true, ids: [], err: null });
    const has = new Set();
    for (const t of ['prod_orders', 'downtime_logs', 'defect_logs']) {
      const r = await fetchByIds(ids, chunk =>
        supabaseDR.from(t).select('session_id').in('session_id', chunk).order('session_id'));
      if (r.error || r.truncated) { setEmptyScan({ busy: false, ids: [], err: r.error?.message || tr('โหลดข้อมูลไม่ครบ') }); return; }
      (r.rows || []).forEach(x => has.add(x.session_id));
    }
    setEmptyScan({ busy: false, ids: ids.filter(id => !has.has(id)), err: null });
  };
  const voidEmpty = async () => {
    const ids = emptyScan?.ids || [];
    if (!ids.length) return;
    const names = rows.filter(o => ids.includes(o.id))
      .map(o => `• ${o.line_name} · ${o.shift === 'day' ? tr('กะเช้า') : tr('กะดึก')} · ${fmtDate(o.work_date)}`);
    const reason = cleanVoidReason(window.prompt(
      `${tr("ทำกะเปล่าที่ค้าง")} ${ids.length} ${tr("กะเป็นโมฆะ\\n(ไม่มี Order / Downtime / ของเสีย เลยสักรายการ")})\n\n`
      + `${names.slice(0, 12).join('\n')}${names.length > 12 ? `\n… ${tr("และอีก")} ${names.length - 12} ${tr("กะ")}` : ''}\n\n`
      + (tr('ระบุเหตุผล (บังคับ — จะถูกเก็บไว้กับทุกใบที่ทำโมฆะรอบนี้') + '):'), 'เปิดกะผิด/เปิดทิ้งไว้ ไม่มีการผลิต'));
    if (!reason) { toast.info(tr("ยกเลิก — ใบโมฆะต้องมีเหตุผล")); return; }
    setEmptyScan(e => ({ ...e, busy: true }));
    /* 🔴 นับแถวที่เขียนจริง — RLS/trigger ปฏิเสธ = "สำเร็จ 0 แถว ไม่มี error" (กฎเหล็ก DB ข้อ 2)
       และถ้าเขียนได้ไม่ครบ ต้องบอกว่าได้กี่กะจากกี่กะ ห้ามขึ้นเขียวว่าครบ */
    const res = await supabaseDR.from('production_sessions')
      .update({ status: SESSION_VOID, void_reason: reason, voided_by_name: fullName })
      .in('id', ids).in('status', SESSION_STATUSES_REAL).select('id');
    const done = (res.data || []).length;
    setEmptyScan(e => ({ ...e, busy: false }));
    if (res.error) { toast.error((tr('ทำโมฆะไม่สำเร็จ') + ': ') + res.error.message); return; }
    if (!done) { toast.error(tr("ทำโมฆะไม่สำเร็จ — ไม่มีแถวถูกแก้เลย (ไม่มีสิทธิ์ หรือกะมีข้อมูลแล้ว)")); return; }
    if (done < ids.length) toast.warn(`${tr("ทำโมฆะได้")} ${done} ${tr("จาก")} ${ids.length} ${tr("กะ — ที่เหลือมีข้อมูลแล้วหรือไม่มีสิทธิ์ (กดตรวจใหม่อีกครั้ง")})`);
    else toast.success(`${tr("ทำกะเปล่าที่ค้าง")} ${done} ${tr("กะเป็นโมฆะเรียบร้อย — ยังสืบย้อนได้ว่าเคยเปิดผิด")}`);
    setEmptyScan(null);
    stale.reload?.();
  };

  const shown = rows.filter(o => {
    if (side === 'sv' && o.status !== 'pending_close') return false;
    if (side === 'leader' && o.status === 'pending_close') return false;
    const k = q.trim().toLowerCase();
    return !k || `${o.line_name} ${o.group || ''} ${o.close_requested_by_name || ''}`.toLowerCase().includes(k);
  });
  const over = rows.filter(o => o.age > STALE_SESSION_DAYS);
  const waitSv = rows.filter(o => o.status === 'pending_close');
  const waitLeader = rows.length - waitSv.length;

  if (stale?.loading) return <div style={{ color: 'var(--muted)', textAlign: 'center', padding: 40 }}>{tr('กำลังโหลด...')}</div>;
  // โหลดไม่สำเร็จ ต้องบอกตรงๆ ห้ามโชว์ "ไม่มีกะค้าง" (0 กับ อ่านไม่ได้ คนละเรื่อง)
  if (stale?.error) return (
    <div style={{ background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', padding: '14px 18px', color: 'var(--red)', fontSize: 13, fontWeight: 700 }}>
      ⚠ {tr("โหลดรายการกะค้างไม่สำเร็จ")} — {stale.error.message || tr("ไม่ทราบสาเหตุ")}
      <button onClick={() => stale.reload?.()} style={{ marginLeft: 12, ...saveBtnStyle, padding: '4px 12px', fontSize: 12 }}>{tr('ลองใหม่')}</button>
    </div>
  );

  const chip = (on, label, onClick) => (
    <button onClick={onClick} style={{ fontSize: 12, fontWeight: 700, padding: '5px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer',
      border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'var(--accent-dim)' : 'var(--bg3)', color: on ? 'var(--accent)' : 'var(--text2)' }}>{label}</button>
  );

  return (
    <div>
      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: '14px 18px', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{tr('กะค้างยังไม่ปิด')} {rows.length} {tr('กะ')}</div>
          {over.length > 0 && (
            <span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 10px', borderRadius: 'var(--r-md)', background: 'var(--red-dim)', color: 'var(--red)', border: '1px solid var(--red-line)' }}>
              {tr("เกินเป้า")} {STALE_SESSION_DAYS} {tr('วัน')} {over.length} {tr('กะ · เก่าสุด')} {rows[0]?.age} {tr("วัน")}
            </span>
          )}
          <button onClick={() => stale.reload?.()} style={{ marginLeft: 'auto', fontSize: 12, padding: '4px 10px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg3-surf)', color: 'var(--text2)', cursor: 'pointer' }}>{tr('รีเฟรช')}</button>
        </div>
        {/* ข้อเท็จจริง (แดง) เห็นตลอด · คำอธิบายที่เหลือพับหลัง ⓘ (UI §6.10 · 04/11) */}
        <InfoMore id="dr-stale-why" size={11.5}
          lead={<span style={{ color: 'var(--red)' }}>{tr("กะที่ไม่ปิด = OEE/ยอดผลิตของวันนั้น")}<b>{tr('หายจากรายงานเดือน')}</b></span>}>
          {tr("ระบบนับเฉพาะกะที่ปิดแล้ว · เป้าหมาย: เคลียร์ภายใน")} {STALE_SESSION_DAYS} {tr("วัน · เริ่มกะใหม่ของวันนี้ได้ตามปกติ ไม่ต้องรอเคลียร์")}
        </InfoMore>

        {/* 🧹 กะเปล่า = เปิดผิด/เปิดทิ้งไว้ ลบทิ้งได้โดยไม่กระทบรายงาน — กะที่มีข้อมูลจริงยังต้องให้คนปิดเองเสมอ */}
        {!isSharedAccount() && can('daily_report', 'delete_session', role) && rows.length > 0 && (
          <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px dashed var(--border2)', display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            {!emptyScan ? (
              <>
                <button onClick={scanEmpty}
                  style={{ fontSize: 12, fontWeight: 700, padding: '5px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text2)' }}>
                  {tr('ตรวจหากะเปล่า')}
                </button>
                <InfoMore id="dr-stale-empty" size={11} lead={tr("กะเปล่า = เปิดผิด/เปิดทิ้งไว้")}>
                  {tr("กะที่ไม่มี Order / Downtime / ของเสีย เลย — ทำโมฆะทีเดียวได้ ไม่ต้องไล่ทีละกะ (เก็บประวัติไว้ ไม่ได้ลบ")})
                </InfoMore>
              </>
            ) : emptyScan.busy ? (
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('⏳ กำลังตรวจ…')}</span>
            ) : emptyScan.err ? (
              /* โหลดไม่ครบ = ห้ามบอกว่า "ไม่มีกะเปล่า" (จะกลายเป็นตีกะที่มีข้อมูลว่าเปล่าแล้วลบทิ้ง) */
              <span style={{ fontSize: 12, color: 'var(--amber)' }}>
                ⚠ {tr("ตรวจไม่สำเร็จ")} — {emptyScan.err} · {tr("ยังทำโมฆะไม่ได้")}
                <button onClick={() => setEmptyScan(null)} style={{ marginLeft: 8, fontSize: 11.5, padding: '3px 9px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text2)' }}>{tr('ลองใหม่')}</button>
              </span>
            ) : emptyScan.ids.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>
                ✓ {tr("ไม่มีกะเปล่า — ทั้ง")} {rows.length} {tr("กะมีข้อมูลจริง ต้องปิด/อนุมัติเอง")}
              </span>
            ) : (
              <>
                <button onClick={voidEmpty}
                  title={tr('ทำเป็นโมฆะ = เก็บแถวไว้แต่ไม่ถูกนับเป็นกะจริง (ไม่ได้ลบ) — ช่องกะว่างให้เปิดใบใหม่ได้')}
                  style={{ fontSize: 12, fontWeight: 800, padding: '5px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--bg3-surf)', border: '1px solid var(--muted)', color: 'var(--muted)' }}>
                  {tr('ทำโมฆะ')} {emptyScan.ids.length} {tr('กะ')}
                </button>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {tr("อีก")} {rows.length - emptyScan.ids.length} {tr("กะมีข้อมูลจริง — ต้องปิด/อนุมัติเอง (ระบบไม่ปิดให้")})
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {chip(side === 'all', `${tr("ทั้งหมด")} ${rows.length}`, () => setSide('all'))}
        {chip(side === 'sv', `⏳ ${tr("รอ SV อนุมัติ")} ${waitSv.length}`, () => setSide('sv'))}
        {chip(side === 'leader', `✏️ ${tr("หัวหน้ากลุ่มยังไม่ขอปิด")} ${waitLeader}`, () => setSide('leader'))}
        <SearchInput value={q} onChange={setQ} fields={tr("ไลน์ / ชื่อผู้ขอปิด")} grow={false} style={{ width: 240 }} />
        {shown.length !== rows.length && (
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('แสดง')} {shown.length} {tr('จาก')} {rows.length} {tr('กะ')}</span>
        )}
      </div>

      {rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--muted)' }}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>✅</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{tr('ไม่มีกะค้าง — ปิดครบทุกกะแล้ว')}</div>
        </div>
      ) : shown.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีกะที่ตรงกับตัวกรอง')}</div>
      ) : (
        <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
          {shown.map(o => {
            const late = o.age > STALE_SESSION_DAYS;
            return (
              <button key={o.id} onClick={() => onOpenSession(o.id)}
                title={tr('เปิดกะนี้ในแท็บ Live เพื่อปิด/อนุมัติ')}
                style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', width: '100%', textAlign: 'left', cursor: 'pointer',
                  background: 'var(--card-surf)', border: `1px solid ${late ? 'var(--red-line)' : 'var(--border2)'}`, borderLeft: `4px solid ${late ? 'var(--red)' : 'var(--amber)'}`,
                  borderRadius: 'var(--r-md)', padding: '11px 14px' }}>
                <span style={{ fontSize: 12, fontWeight: 900, minWidth: 78, color: late ? 'var(--red)' : 'var(--amber)', fontVariantNumeric: 'tabular-nums' }}>{tr('ค้าง')} {o.age} {tr('วัน')}</span>
                <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{o.line_name}</span>
                {o.group && o.group !== o.line_name && <span style={{ fontSize: 11, color: 'var(--muted)' }}>({o.group})</span>}
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{o.shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} · {fmtDate(o.work_date)}</span>
                {/* ลูกบอลอยู่ฝั่งใคร — ไม่บอก คนก็โทษกันไปมา */}
                <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 'var(--r-md)', whiteSpace: 'nowrap',
                  background: o.status === 'pending_close' ? 'var(--amber-dim)' : 'var(--bg3)',
                  color: o.status === 'pending_close' ? 'var(--amber)' : 'var(--text2)' }}>
                  {o.status === 'pending_close' ? ' ' : ' '}{ballSideText(o)}
                </span>
                {/* เคยถูกตีกลับ = หัวหน้ากลุ่มต้องกลับไปแก้ก่อน ไม่ใช่ SV ดอง */}
                {o.status === 'open' && o.close_reject_at && (
                  <span title={`${tr("ถูกตีกลับโดย")} ${o.close_reject_by_name || '—'}${o.close_reject_reason ? ` — "${o.close_reject_reason}"` : ''}`}
                    style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 'var(--r-md)', background: 'var(--red-dim)', color: 'var(--red)', border: '1px solid var(--red-line)' }}>{tr('↩ เคยถูกตีกลับ')}</span>
                )}
                <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 800, color: 'var(--accent)' }}>{tr('เปิดกะนี้ →')}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
