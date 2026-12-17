/* 📦 โมดัลรายละเอียดเหตุการณ์ (EventDetailModal) ของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ของร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import { checkWrite } from '../../utils/dbWrite';
import { useContext, useState, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { fmtDate } from '../../utils/dateFormat';
import { can, canDelete as canDeleteUtil } from '../../utils/permissions';
import { tint } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';
import { CAT_META, ROLE_META, STATUS_META, calcDuration, fmtTime } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ─── Event Detail Modal ─────────────────────────────────────── */
export function EventDetailModal({ log, matrix, checkItems, eventDefs, role: roleProp, onClose, onRefresh }) {
  const { fullName, role: roleCtx } = useContext(UserContext);
  const role = roleCtx || roleProp;
  const [approvals, setApprovals]       = useState(log.cqi15_event_approvals || []);
  const [completions, setCompletions]   = useState([]);
  const [loadingChecks, setLoadingChecks] = useState(true);
  const [approvingRole, setApprovingRole] = useState(null);
  const [rejectNote, setRejectNote]     = useState('');
  const [showReject, setShowReject]     = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting]         = useState(false);

  const def  = log.cqi15_event_definitions;
  const cat  = def?.category;
  const cm   = cat ? CAT_META[cat] : null;
  const sm   = STATUS_META[log.overall_status] || STATUS_META.pending;

  // Action-level permission gates (role_permissions table via src/utils/permissions.js)
  const canActForCqiRole = (cqiRole) => can('event_log', `approve_${cqiRole.toLowerCase()}`, role);
  /* 🖥️🔴 ต้องผ่าน `canDelete()` ของกลาง (utils/permissions.js) — เดิมประกาศตัวแปรชื่อ `canDelete`
     ทับ util แล้วเรียกแค่ `can(...)` ⇒ อ่านโค้ดเหมือนมีด่าน แต่ **ด่าน "บัญชีกลางห้ามลบ" ไม่ทำงาน**
     (ออดิท 13/10 เจอแบบนี้ 5 หน้า) · เปลี่ยนชื่อตัวแปรเป็น `mayDelete` + เรียก util ผ่าน alias
     ⚠️ ห้ามตั้งชื่อตัวแปรท้องถิ่นว่า `canDelete` อีก — มีด่าน `no-shadow-candelete` */
  const mayDelete = canDeleteUtil('event_log', 'create', role);

  useEffect(() => {
    const loadData = async () => {
      setLoadingChecks(true);
      const [{ data: appData }, { data: chkData }] = await Promise.all([
        supabase.from('cqi15_event_approvals').select('*, profiles(full_name)').eq('event_log_id', log.id),
        supabase.from('cqi15_check_completions').select('*, profiles(full_name)').eq('event_log_id', log.id),
      ]);
      setApprovals(appData || []);
      setCompletions(chkData || []);
      setLoadingChecks(false);
    };
    loadData();
  }, [log.id]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const { error } = await supabase.from('cqi15_event_logs').delete().eq('id', log.id);
      if (error) throw error;
      toast.success(tr("ลบ Event Log สำเร็จ"));
      onRefresh();
    } catch (err) {
      toast.error((tr('ลบไม่สำเร็จ') + ': ') + err.message);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleApprove = async (roleKey, status) => {
    setApprovingRole(roleKey);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      /* RLS ปฏิเสธ UPDATE = "สำเร็จ 0 แถว ไม่มี error" ⇒ ต้องนับแถว (กฎเขียน DB ข้อ 2 · QC 05/10)
         เดิม toast เขียว "อนุมัติสำเร็จ" ทั้งที่ไม่มีอะไรถูกบันทึก */
      const { data: upd, error } = await supabase.from('cqi15_event_approvals')
        .update({ status, approved_by: user.id, approved_at: new Date().toISOString(), notes: rejectNote || null })
        .eq('event_log_id', log.id)
        .eq('role_key', roleKey)
        .select('id');
      if (error) throw error;
      if (!upd?.length) throw new Error(`ไม่มีรายการอนุมัติ [${roleKey}] ถูกบันทึก — ไม่มีสิทธิ์หรือไม่พบรายการ`);

      // Refresh approvals
      const { data: newApprovals, error: eReload } = await supabase
        .from('cqi15_event_approvals').select('*, profiles(full_name)').eq('event_log_id', log.id);
      if (eReload) throw new Error(`บันทึกผลอนุมัติแล้ว แต่โหลดสถานะรวมไม่สำเร็จ (${eReload.message}) — สถานะใบอาจยังไม่อัพเดท เปิดใบใหม่อีกครั้ง`);
      setApprovals(newApprovals || []);

      // Check if all approved → update log status
      const all = newApprovals || [];
      const allApproved = all.length > 0 && all.every(a => a.status === 'approved');
      const anyRejected = all.some(a => a.status === 'rejected');
      if (allApproved || anyRejected) {
        const finalUpdate = { overall_status: anyRejected ? 'rejected' : 'approved' };
        if (allApproved) finalUpdate.approved_at = new Date().toISOString();
        const { data: fin, error: eFin } = await supabase.from('cqi15_event_logs')
          .update(finalUpdate)
          .eq('id', log.id)
          .select('id');
        if (eFin || !fin?.length) {
          throw new Error(`บันทึกผลอนุมัติ [${roleKey}] แล้ว แต่ปิดสถานะใบไม่สำเร็จ${eFin ? ` (${eFin.message})` : ' (ไม่มีสิทธิ์/ไม่พบใบ)'} — ใบยังค้างสถานะเดิม แจ้ง admin`);
        }
        toast.success(status === 'approved' ? tr("อนุมัติสำเร็จ") : tr("ปฏิเสธแล้ว"));
        onRefresh();
      } else {
        toast.success(status === 'approved' ? `${tr("อนุมัติ")} [${roleKey}] ${tr("สำเร็จ")}` : `${tr("ปฏิเสธ")} [${roleKey}]`);
      }
      // Send Telegram + in-app notification for every approval action (partial or final)
      try {
        await supabase.functions.invoke('send-cqi15-notification', {
          body: { event: 'approval_update', log_id: log.id, role_key: roleKey, status, approver: fullName },
        });
      } catch (_) {}
      setShowReject(null);
      setRejectNote('');
    } catch (e) {
      toast.error((tr('เกิดข้อผิดพลาด') + ': ') + e.message);
    } finally {
      setApprovingRole(null);
    }
  };

  const handleCheckResult = async (checkNo, result) => {
    const { data: { user } } = await supabase.auth.getUser();
    // เดิมไม่อ่าน error — บันทึกผลตรวจล้มแล้วจอไม่บอก (QC 05/10 · กฎเขียน DB ข้อ 1)
    if (!checkWrite(await supabase.from('cqi15_check_completions')
      .upsert({ event_log_id: log.id, check_no: checkNo, result, completed_by: user.id, completed_at: new Date().toISOString() },
               { onConflict: 'event_log_id,check_no' }), `${tr("บันทึกผลตรวจข้อ")} ${checkNo} `)) return;
    const { data } = await supabase.from('cqi15_check_completions')
      .select('*, profiles(full_name)').eq('event_log_id', log.id);
    setCompletions(data || []);
  };

  // Checks for this event grouped by role
  const eventChecks = matrix.filter(m => m.event_no === def?.event_no);
  const checksByRole = {};
  eventChecks.forEach(ch => {
    ch.responsible.split('/').map(r => r.replace('*','').trim()).forEach(rk => {
      if (!checksByRole[rk]) checksByRole[rk] = [];
      const item = checkItems.find(c => c.check_no === ch.check_no);
      if (item && !checksByRole[rk].find(x => x.check_no === item.check_no)) {
        checksByRole[rk].push({ ...item, is_critical: ch.is_critical });
      }
    });
  });

  // Check if all checklist items for a role are done (ok/ng/na — not pending)
  const isChecklistDone = (roleKey) => {
    const items = checksByRole[roleKey] || [];
    if (items.length === 0) return true;
    return items.every(item => {
      const comp = completions.find(c => c.check_no === item.check_no);
      return comp && comp.result !== 'pending';
    });
  };

  // Get final approved_at from fresh approvals state (not stale log prop)
  const finalApprovedAt = (() => {
    if (log.approved_at) return log.approved_at;
    const allDone = approvals.length > 0 && approvals.every(a => a.status === 'approved');
    if (!allDone) return null;
    const times = approvals.filter(a => a.approved_at).map(a => a.approved_at);
    return times.length > 0 ? times.reduce((a, b) => (a > b ? a : b)) : null;
  })();

  return (
    <div className="overlay" style={{ zIndex: 2000, alignItems: 'flex-start', overflowY: 'auto', padding: '24px 16px' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 28,
          width: 'min(95vw,860px)', boxShadow: 'var(--shadow-lg)', marginTop: 20, marginBottom: 20 }}>

        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              {cm && <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: cm.bg, color: cm.color }}><Icon glyph={cm.icon} size="1em" /> Category {cat} · {cm.labelTh}</span>}
              <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: sm.bg, color: sm.color }}>{tr(sm.label)}</span>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>Event #{def?.event_no} · {def?.name_th}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{log.line_name} · {log.station_number || tr("ไม่ระบุ Station")} · {fmtDate(log.work_date)} {log.event_time || ''}</div>
            {(() => {
              const approvedAt = finalApprovedAt;
              if (!approvedAt) return null;
              const dur = calcDuration(log.work_date, log.event_time, approvedAt);
              const approvedTime = fmtTime(new Date(approvedAt));
              return (
                <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700, background: 'var(--green-dim)', padding: '3px 10px', borderRadius: 'var(--r-pill)' }}>
                    ✓ {tr("อนุมัติสำเร็จ")} {approvedTime} {tr("น.")}
                  </span>
                  {dur && (
                    <span style={{ fontSize: 11, color: 'var(--blue)', fontWeight: 700, background: 'var(--blue-dim)', padding: '3px 10px', borderRadius: 'var(--r-pill)' }}>
                      ⏱ {tr("รวมเวลา")} {dur}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mayDelete && !confirmDelete && (
              <button onClick={() => setConfirmDelete(true)}
                style={{ background: 'var(--red)', color: '#fff', border: 'none', borderRadius: 'var(--r-md)', padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                {tr('ลบ')}
              </button>
            )}
            {mayDelete && confirmDelete && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--red)', fontWeight: 700 }}>{tr('ยืนยันลบ?')}</span>
                <BusyButton bare onClick={handleDelete} busy={deleting}
                  style={{ background: 'var(--red)', color: '#fff', border: 'none', borderRadius: 'var(--r-md)', padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: deleting ? 'not-allowed' : 'pointer', opacity: deleting ? 0.6 : 1 }}>
                  {tr('ยืนยัน')}
                </BusyButton>
                <button onClick={() => setConfirmDelete(false)}
                  style={{ background: 'var(--bg2-surf)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '5px 10px', fontSize: 12, cursor: 'pointer' }}>
                  {tr('ยกเลิก')}
                </button>
              </div>
            )}
            <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--muted)', padding: '0 4px' }}>✕</button>
          </div>
        </div>

        {/* Info row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10, marginBottom: 20 }}>
          {[
            { label: tr("Qty ทั้งหมด"), value: log.qty_total, color: 'var(--blue)' },
            { label: 'OK',          value: log.qty_ok,    color: 'var(--green)' },
            { label: 'NG',          value: log.qty_ng,    color: 'var(--red)' },
            { label: 'Rework',      value: log.qty_rework, color: 'var(--amber)' },
            { label: 'Scrap',       value: log.qty_scrap, color: 'var(--blue)' },
          ].map(q => (
            <div key={q.label} style={{ background: 'var(--card-surf)', borderRadius: 'var(--r-md)', padding: '10px 14px', textAlign: 'center', border: `1px solid ${tint(q.color, 'dim')}` }}>
              <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>{tr(q.label)}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: q.color, fontFamily: 'var(--font-display)' }}>{q.value}</div>
            </div>
          ))}
        </div>

        {log.issue_description && (
          <div style={{ padding: '10px 14px', background: 'var(--card)', borderRadius: 'var(--r-md)', marginBottom: 20, borderLeft: '3px solid var(--amber)' }}>
            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, marginBottom: 4 }}>ISSUE</div>
            <div style={{ fontSize: 13, color: 'var(--text)' }}>{log.issue_description}</div>
          </div>
        )}

        {/* Approval section */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>
            ✅ {tr("การอนุมัติตาม")} Role
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
            {approvals.map(appr => {
              const rm = ROLE_META[appr.role_key] || { label: appr.role_key, color: '#aaa', bg: 'rgba(128,128,128,0.1)' };
              const canApprove = canActForCqiRole(appr.role_key) && appr.status === 'pending';
              const checklistDone = isChecklistDone(appr.role_key);
              const checklistItems = checksByRole[appr.role_key] || [];
              const doneCount = checklistItems.filter(item => {
                const comp = completions.find(c => c.check_no === item.check_no);
                return comp && comp.result !== 'pending';
              }).length;
              return (
                <div key={appr.role_key} style={{ background: 'var(--card-surf)', borderRadius: 'var(--r-md)', padding: '14px 16px', border: `1px solid ${appr.status === 'approved' ? rm.color + '40' : appr.status === 'rejected' ? 'var(--red)40' : 'var(--border)'}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: rm.color }}>{appr.role_key}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-pill)',
                      background: appr.status === 'approved' ? rm.bg : appr.status === 'rejected' ? 'var(--red-dim)' : 'var(--bg3)',
                      color: appr.status === 'approved' ? rm.color : appr.status === 'rejected' ? 'var(--red)' : 'var(--muted)' }}>
                      {appr.status === 'approved' ? tr("✓ อนุมัติ") : appr.status === 'rejected' ? tr("✗ ปฏิเสธ") : tr("⋯ รอ")}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10 }}>{tr(rm.label)}</div>
                  {appr.status !== 'pending' && appr.profiles?.full_name && (
                    <div style={{ fontSize: 11, color: 'var(--text2)', marginBottom: 6 }}>{tr('โดย:')} {appr.profiles.full_name}</div>
                  )}
                  {appr.notes && (
                    <div style={{ fontSize: 11, color: 'var(--red)', marginBottom: 6, fontStyle: 'italic' }}>{tr('หมายเหตุ:')} {appr.notes}</div>
                  )}
                  {/* Checklist progress for this role */}
                  {canApprove && checklistItems.length > 0 && (
                    <div style={{ fontSize: 11, marginBottom: 8, color: checklistDone ? 'var(--green)' : 'var(--amber)', fontWeight: 600 }}>
                      {checklistDone
                        ? `✓ Checklist ${tr("ครบ")} (${doneCount}/${checklistItems.length})`
                        : `⚠ ${tr("ต้องทำ Checklist ก่อน")} (${doneCount}/${checklistItems.length} ${tr("เสร็จ")})`}
                    </div>
                  )}
                  {canApprove && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <BusyButton bare
                        disabled={approvingRole === appr.role_key || !checklistDone}
                        onClick={() => handleApprove(appr.role_key, 'approved')}
                        title={!checklistDone ? tr('ต้องทำ Checklist ให้ครบก่อนอนุมัติ') : ''}
                        style={{ flex: 1, padding: '6px 0', borderRadius: 'var(--r-md)', border: 'none',
                          background: checklistDone ? rm.bg : 'var(--bg3)',
                          color: checklistDone ? rm.color : 'var(--muted)',
                          fontWeight: 700, fontSize: 11,
                          cursor: checklistDone ? 'pointer' : 'not-allowed',
                          opacity: checklistDone ? 1 : 0.5 }}>
                        {tr('อนุมัติ')}
                      </BusyButton>
                      <button
                        disabled={approvingRole === appr.role_key}
                        onClick={() => setShowReject(appr.role_key)}
                        style={{ flex: 1, padding: '6px 0', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'transparent', color: 'var(--red)', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                        {tr('ปฏิเสธ')}
                      </button>
                    </div>
                  )}
                  {showReject === appr.role_key && (
                    <div style={{ marginTop: 8 }}>
                      <input type="text" placeholder={tr('เหตุผลที่ปฏิเสธ...')} value={rejectNote}
                        onChange={e => setRejectNote(e.target.value)}
                        style={{ fontSize: 12, marginBottom: 6 }} />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <BusyButton bare onClick={() => handleApprove(appr.role_key, 'rejected')}
                          style={{ flex: 1, padding: '5px 0', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--red-dim)', color: 'var(--red)', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                          {tr('ยืนยันปฏิเสธ')}
                        </BusyButton>
                        <button onClick={() => setShowReject(null)}
                          style={{ flex: 1, padding: '5px 0', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'transparent', color: 'var(--muted)', fontSize: 11, cursor: 'pointer' }}>
                          {tr('ยกเลิก')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Checklist */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>
            Checklist ({completions.filter(c => c.result !== 'pending').length}/{eventChecks.length} {tr("รายการเสร็จ")})
          </div>
          {loadingChecks ? (
            <div style={{ color: 'var(--muted)', fontSize: 12 }}>{tr('กำลังโหลด...')}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {Object.entries(checksByRole).map(([rk, items]) => {
                const rm = ROLE_META[rk] || { label: rk, color: '#aaa', bg: 'rgba(128,128,128,0.1)' };
                const canCheck = canActForCqiRole(rk);
                return (
                  <div key={rk}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: rm.bg, color: rm.color, border: `1px solid ${tint(rm.color, 'line')}` }}>
                        {rk} · {tr(rm.label)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {items.map(item => {
                        const comp = completions.find(c => c.check_no === item.check_no);
                        const result = comp?.result || 'pending';
                        return (
                          <div key={item.check_no} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 'var(--r-md)',
                            background: result === 'ok' ? 'var(--green-dim)' : result === 'ng' ? 'var(--red-dim)' : result === 'na' ? 'rgba(128,128,128,0.06)' : 'var(--card)',
                            border: `1px solid ${result === 'ok' ? 'var(--green)30' : result === 'ng' ? 'var(--red)30' : 'var(--border)'}` }}>
                            <span style={{ fontSize: 11, fontWeight: 800, color: rm.color, minWidth: 22 }}>#{item.check_no}</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 12, color: 'var(--text)', lineHeight: 1.4 }}>{item.name_th}</div>
                              {item.is_critical && <div style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700 }}>{tr('⚠ ตรวจสอบชิ้นงานหลัง event')}</div>}
                              {comp?.profiles?.full_name && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{tr('โดย:')} {comp.profiles.full_name}</div>}
                            </div>
                            {canCheck ? (
                              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                {[['ok','✓','var(--green)'],['ng','✗','var(--red)'],['na','N/A','#aaa']].map(([r,lbl,c]) => (
                                  <button key={r} onClick={() => handleCheckResult(item.check_no, r)}
                                    style={{ padding: '4px 8px', borderRadius: 'var(--r-md)', border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                      background: result === r ? `${tint(c, 'dim')}` : 'var(--bg3)',
                                      color: result === r ? c : 'var(--muted)',
                                      outline: result === r ? `2px solid ${c}` : 'none' }}>
                                    {lbl}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span style={{ fontSize: 11, fontWeight: 700, color: result === 'ok' ? 'var(--green)' : result === 'ng' ? 'var(--red)' : 'var(--muted)', flexShrink: 0 }}>
                                {result === 'ok' ? '✓' : result === 'ng' ? '✗' : result === 'na' ? 'N/A' : '—'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
