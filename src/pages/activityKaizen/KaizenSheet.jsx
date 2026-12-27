/* ══ 💡 Kaizen — ใบ Kaizen แบบอ่านอย่างเดียว (ด้านหน้า + ผลประเมิน) · ใช้ในหน้าประเมิน + การ์ดผลงาน · 06/12 ══
   รูปก่อน/หลัง 16:9 วางคู่กันเหมือนฟอร์มกระดาษ FM-QSM-039 · กดขยายด้วย <AttachImage> (ของกลาง) */
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { CATEGORIES, EVAL_METHODS, INELIGIBLE, KINDS, STATUS, unitLabel } from './kaizen.js';
import { tint } from '../../utils/statusTone';

const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 10, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 };
const cap = { fontSize: 12, fontWeight: 700, color: 'var(--text2)' };
const txt = { fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };
const money = (v) => (v == null || v === '' ? '-' : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));
const labelOf = (list, v) => list.find(x => x.value === v)?.label ?? v ?? '';

export function StatusChip({ status }) {
  const s = STATUS[status] || { label: status, color: 'var(--muted)' };
  return <span className="st-badge" style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 'var(--r-pill)', background: tint(s.color, 'dim'), color: s.color, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(s.label)}</span>;
}

function Photo({ url, path, title }) {
  if (!path) return <div style={{ aspectRatio: '16 / 9', display: 'grid', placeItems: 'center', background: 'var(--bg3)', borderRadius: 'var(--r-md)', fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีรูป')}</div>;
  if (!url) return <div style={{ aspectRatio: '16 / 9', display: 'grid', placeItems: 'center', background: 'var(--bg3)', borderRadius: 'var(--r-md)', fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลดรูป…')}</div>;
  return <AttachImage url={url} maxHeight={200} title={title} />;
}

/** @param {{ k: any, urls: Record<string,string>, compact?: boolean }} p */
export default function KaizenSheet({ k, urls, compact = false }) {
  const cats = (k.categories || []).map(c => (c === 'O' ? `${tr('อื่นๆ')}: ${k.category_other || ''}` : tr(labelOf(CATEGORIES, c)).split(' : ')[0]));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{k.title}</span>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          {k.reg_no && <span style={{ fontSize: 12, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text2)' }}>{k.reg_no}</span>}
          <StatusChip status={k.status} />
        </span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>
        {k.employee_name} ({k.employee_code}) · {unitLabel(k)} · {fmtDate(k.kaizen_date)} · {tr(labelOf(KINDS, k.kind))}
        {k.kind !== 'individual' && (k.members || []).length > 0 && ` · ${(k.members || []).map(m => m.name || m.code).join(', ')}`}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 10 }}>
        <div style={box}>
          <span style={cap}>{tr('สภาพก่อนปรับปรุง')}</span>
          <Photo url={urls[k.before_path]} path={k.before_path} title={`${k.title} · ${tr('ก่อน')}`} />
          <span style={txt}>{k.before_text}</span>
        </div>
        <div style={box}>
          <span style={cap}>{tr('สภาพหลังปรับปรุง')}</span>
          <Photo url={urls[k.after_path]} path={k.after_path} title={`${k.title} · ${tr('หลัง')}`} />
          <span style={txt}>{k.after_text}</span>
        </div>
      </div>
      {!compact && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 10 }}>
          <div style={box}>
            <span style={cap}>{tr('ประเภทของ Kaizen')}</span>
            <span style={txt}>{cats.join(' · ') || '-'}</span>
          </div>
          <div style={box}>
            <span style={cap}>{tr('ผลที่คิดเป็นเงินได้')}</span>
            <span style={txt}>{tr('เงินที่ใช้ปรับปรุง')} {money(k.cost_baht)} {tr('บาท')} · {tr('ผลตอบแทน')} {money(k.return_baht)} {tr('บาท')} · {tr('คืนทุน')} {money(k.payback_months)} {tr('เดือน')}</span>
          </div>
          <div style={box}>
            <span style={cap}>{tr('ผลที่คิดเป็นเงินไม่ได้')}</span>
            <span style={txt}>{k.non_money_result || '-'}</span>
          </div>
        </div>
      )}
      {k.checked_at && (
        <div style={{ ...box, borderLeft: `4px solid ${k.check_ok ? 'var(--green)' : 'var(--border2)'}` }}>
          <span style={cap}>{tr('ผลตรวจหัวหน้างาน')} · {k.checked_by_name || '-'} · {fmtDate(k.checked_at)}</span>
          <span style={txt}>{k.check_ok ? tr('เข้าหลักเกณฑ์') : k.check_ok === false ? tr('ไม่เข้าหลักเกณฑ์') : tr('ส่งกลับแก้ไข')}
            {k.check_ok && ` · ${k.implemented_on ? `${tr('ปฏิบัติแล้วเมื่อ')} ${fmtDate(k.implemented_on)}` : tr('ยังไม่ปฏิบัติ')}`}</span>
          {k.check_ok === false && (k.ineligible_reasons || []).length > 0 && (
            <span style={txt}>{tr('ไม่เข้าข่าย')}: {(k.ineligible_reasons || []).map(n => `${n}. ${tr(labelOf(INELIGIBLE, n))}`).join(' · ')}</span>
          )}
          {k.check_note && <span style={txt}>{k.check_note}</span>}
        </div>
      )}
      {(k.status === 'approved' || k.status === 'rejected' || k.status === 'returned') && (k.reviewed_at !== k.checked_at) && (
        <div style={{ ...box, borderLeft: `4px solid ${STATUS[k.status]?.color || 'var(--border2)'}` }}>
          <span style={cap}>{tr('ผลพิจารณา ผจก.ต้นสังกัด')} · {k.reviewed_by_name || '-'} {k.reviewed_at ? `· ${fmtDate(k.reviewed_at)}` : ''}</span>
          {k.status === 'approved' && (
            <span style={txt}>
              {tr('เกรด')} <b>{k.grade}</b> · {tr('รางวัล')} <b>{money(k.reward_baht)}</b> {tr('บาท')} · {tr(labelOf(EVAL_METHODS, k.eval_method))}
              {k.eval_method === 'hours' && ` (${money(k.hours_saved)} ${tr('ชม./ปี')})`}
              {k.eval_method === 'baht' && ` (${money(k.baht_saved)} ${tr('บาท')})`}
              {k.eval_method === 'score' && ` (${k.score_total} ${tr('คะแนน')})`}
              {' · '}{k.implemented_on ? `${tr('ปฏิบัติแล้วเมื่อ')} ${fmtDate(k.implemented_on)}` : tr('ยังไม่ปฏิบัติ')}
            </span>
          )}
          {k.status === 'rejected' && (k.ineligible_reasons || []).length > 0 && (
            <span style={txt}>{tr('ไม่เข้าข่าย')}: {(k.ineligible_reasons || []).map(n => `${n}. ${tr(labelOf(INELIGIBLE, n))}`).join(' · ')}</span>
          )}
          {k.review_note && <span style={txt}>{k.review_note}</span>}
        </div>
      )}
    </div>
  );
}
