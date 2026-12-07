/* 📦 ของกลางของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { tr } from '../../utils/i18n';

/* ─── Constants ──────────────────────────────────────────────── */
export const CAT_META = {
  A: { label: 'Normal Process',      labelTh: 'กระบวนการปกติ',            color: 'var(--green)', bg: 'var(--green-dim)',   icon: '🔄' },
  B: { label: 'Intentional Stop',    labelTh: 'หยุดโดยตัดสินใจก่อน',    color: 'var(--amber)', bg: 'var(--amber-dim)', icon: '🔧' },
  C: { label: 'Unplanned / Accident',labelTh: 'อุบัติเหตุ / ไม่ได้วางแผน', color: 'var(--red)', bg: 'var(--red-dim)',  icon: '🚨' },
};

export const STATUS_META = {
  pending:     { label: 'รอดำเนินการ', color: '#aaa',     bg: 'rgba(128,128,128,0.12)' },
  in_progress: { label: 'กำลังดำเนินการ', color: 'var(--amber)', bg: 'var(--amber-dim)' },
  approved:    { label: 'อนุมัติแล้ว',   color: 'var(--green)', bg: 'var(--green-dim)'  },
  rejected:    { label: 'ปฏิเสธ',        color: 'var(--red)', bg: 'var(--red-dim)'  },
};

export const ROLE_META = {
  O:   { label: 'Operator / Production', color: 'var(--blue)', bg: 'var(--blue-dim)'  },
  QT:  { label: 'Quality Technician',    color: 'var(--blue)', bg: 'var(--blue-dim)'  },
  JME: { label: 'JIG Maintenance',       color: 'var(--amber)', bg: 'var(--amber-dim)'  },
  ME:  { label: 'Manufacturing Eng.',    color: 'var(--green)', bg: 'var(--green-dim)'   },
};


// Compute duration from event start (work_date + event_time) to approved_at
export function calcDuration(workDate, eventTime, approvedAt) {
  if (!approvedAt || !workDate) return null;
  const timeStr = (eventTime || '00:00').slice(0, 5); // ensure HH:MM only
  const start = new Date(`${workDate}T${timeStr}:00`);
  const end = new Date(approvedAt);
  const diffMs = end - start;
  if (diffMs < 0) return null;
  const totalMin = Math.round(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} ${tr("ชม.")} ${m} ${tr("นาที")}` : `${m} ${tr("นาที")}`;
}

// Get effective approved_at: from log field or fallback to max approval timestamp
export function getApprovedAt(log) {
  if (log.approved_at) return log.approved_at;
  if (log.overall_status !== 'approved') return null;
  const approvals = log.cqi15_event_approvals || [];
  const times = approvals
    .filter(a => a.status === 'approved' && a.approved_at)
    .map(a => a.approved_at);
  return times.length > 0 ? times.reduce((a, b) => (a > b ? a : b)) : null;
}

export function fmtTime(isoOrTime) {
  if (!isoOrTime) return '';
  // If it's an ISO string (contains 'T'), parse as date
  if (isoOrTime.includes('T')) {
    return fmtTime(new Date(isoOrTime));
  }
  // Otherwise it's already HH:MM
  return isoOrTime.slice(0, 5);
}
