/* 📦 FourMTab ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useMemo } from 'react';
import BoardPager from '../../components/BoardPager';
import useFitHeight from '../../utils/useFitHeight';
import { packPages, clampPage } from '../../utils/boardPager';
import { fourMStatus, FOUR_M } from '../../utils/manpowerBoard';
import { tr as trI18n } from '../../utils/i18n';
import { RoleTag, useAutoPage, useWidth } from './shared';

/* ═════════════════════════ 🚦 ป้ายสถานะ 4M ═════════════════════════ */
/* โหมด TV: การ์ดสูงคงที่ (แถวละ 1 บรรทัดรายละเอียด + "+N") ⇒ นับได้ว่าหน้าหนึ่งลงกี่ใบ */
const FOURM_CARD_W = 420, FOURM_CARD_H = 330, FOURM_GAP = 12;

function FourMCard({ d, logs, tv }) {
  const st = fourMStatus(d.lines, logs);
  const descMax = tv ? 1 : 3;
  return (
    <div className="card" style={{ padding: 12, ...(tv ? { height: FOURM_CARD_H, overflow: 'hidden' } : null) }}>
      <div style={{ marginBottom: 8 }}><RoleTag>{trI18n('ป้ายแจ้งสถานะ')} {d.name}</RoleTag>
        <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>{trI18n('สถานะการเปลี่ยนแปลงวันนี้ ·')} {d.lines.length} {trI18n('ไลน์')}</span>
      </div>
      {!d.lines.length && <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 6 }}>{trI18n('⚠️ แผนกนี้ยังไม่ผูกไลน์ผลิต — ตัดสิน 4M ไม่ได้')}</div>}
      <div style={{ display: 'grid', gap: 6 }}>
        {FOUR_M.map(m => {
          const s = st[m.key];
          const bad = s.abnormal;
          const tone = !d.lines.length ? 'var(--muted)' : bad ? 'var(--red)' : 'var(--green)';
          return (
            <div key={m.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(88px, 112px) 1fr', gap: 8, alignItems: 'stretch' }}>
              <div style={{ background: m.color, color: m.key === 'machine' ? 'var(--text)' : 'var(--accent-ink)', fontWeight: 800, fontSize: 13, borderRadius: 'var(--r-md)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 4px', textAlign: 'center' }}>{trI18n(m.label)}</div>
              <div style={{ border: `2px solid ${tone}`, borderRadius: 'var(--r-md)', padding: '6px 10px', minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: tone }}>
                  {!d.lines.length ? trI18n("ไม่รู้") : bad ? `${trI18n("ผิดปกติ")} · ${s.rows.length} ${trI18n("ใบ")}` : trI18n("ปกติ")}
                  {bad && s.pending > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginLeft: 6 }}>{trI18n('(รออนุมัติ')} {s.pending})</span>}
                </div>
                {s.rows.slice(0, descMax).map(r => (
                  <div key={r.id} style={{ fontSize: 12, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} data-tip={r.description}>
                    · {r.line_name} — {r.description || trI18n("(ไม่มีรายละเอียด)")}
                  </div>
                ))}
                {s.rows.length > descMax && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('+ อีก')} {s.rows.length - descMax} {trI18n('ใบ')}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FourMTab({ depts, logs, tv }) {
  if (!depts.length) return <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('ไม่มีแผนกให้แสดง')}</div>;
  if (tv) return <FourMTv depts={depts} logs={logs} />;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))', gap: 12, alignItems: 'start' }}>
      {depts.map(d => <FourMCard key={d.key} d={d} logs={logs} />)}
    </div>
  );
}

function FourMTv({ depts, logs }) {
  const [ref, fitH] = useFitHeight(48, 320);
  const w = useWidth(ref);
  const cols = Math.max(1, Math.floor((w + FOURM_GAP) / (FOURM_CARD_W + FOURM_GAP)));
  const rows = fitH ? Math.max(1, Math.floor((fitH + FOURM_GAP) / (FOURM_CARD_H + FOURM_GAP))) : 1;
  const pages = useMemo(() => packPages(depts, cols * rows), [depts, cols, rows]);
  const [page, setPage] = useAutoPage(pages.length);
  const cur = pages[clampPage(page, pages.length)] || [];
  return (
    <>
      <div ref={ref} style={{ height: fitH || undefined, overflow: 'clip', display: 'grid', alignContent: 'start',
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: FOURM_GAP }}>
        {cur.map(d => <FourMCard key={d.key} d={d} logs={logs} tv />)}
      </div>
      <BoardPager page={clampPage(page, pages.length)} count={pages.length} onPage={setPage} labels={pages.map(pg => pg.map(d => d.name).join(' · '))} />
    </>
  );
}
