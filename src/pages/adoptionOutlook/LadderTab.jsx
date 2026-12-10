/* 📦 แท็บบันได (LadderTab) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { tr } from '../../utils/i18n';
import { DIMENSIONS, LEVELS } from './definitions';
import { Badge, cardSt } from './shared';
import Icon from '../../components/Icon';

/* ── แท็บ: 4 ระดับความสามารถ ────────────────────────────────────────────────────────────
   ตอบคำถาม "predictive / prescriptive ต้องมีอะไรก่อน" ด้วยการนับคำถามจริงในแท็บมิติ */
export function LadderTab({ c, navigate, isMobile }) {
  const all = DIMENSIONS.flatMap(d => d.qs.map(q => ({ ...q, dim: d })));
  const col = ['#94a3b8', '#38bdf8', '#a78bfa', '#22c55e'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...cardSt, fontSize: 12.5, lineHeight: 1.65 }}>
        {tr("ระดับที่สูงขึ้น")} <b>{tr('ไม่ได้มาจากซอฟต์แวร์เก่งขึ้น')}</b> {tr('แต่มาจาก')} <b>{tr('ข้อมูลครบขึ้นและเชื่อมกัน')}</b> ·
        {tr("ตัวเลขด้านล่างนับจาก")} {all.length} {tr("คำถามในแท็บ “มิติที่มองเห็นได้")}”
      </div>

      {LEVELS.map(L => {
        const nowAt = all.filter(q => q.now === L.n);
        const fullAt = all.filter(q => tr(q.full) === L.n);
        const c0 = col[L.n - 1];
        return (
          <div key={L.n} style={{ ...cardSt, borderLeft: `4px solid ${c0}` }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 3 }}>
              <span style={{ fontSize: 22 }}><Icon glyph={L.icon} size="1em" /></span>
              <span style={{ fontSize: 16, fontWeight: 800 }}>{tr('ระดับ')} {L.n} · {tr(L.name)}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{L.en}</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 10 }}>{tr(L.desc)}</div>

            <div style={{ display: 'grid', gap: 10, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : '1fr 1fr', alignContent: 'start' }}>
              <div style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>
                  {tr("วันนี้อยู่ระดับนี้")} <span style={{ color: c0, fontSize: 15 }}>{nowAt.length}</span> {tr('คำถาม')} <Badge tone="real">{tr('วัดจริง')}</Badge>
                </div>
                {nowAt.length
                  ? <ul style={{ margin: 0, paddingLeft: 17, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {nowAt.map((q, i) => <li key={i} style={{ fontSize: 11.5, lineHeight: 1.5 }}><Icon glyph={q.dim.icon} size="1em" /> {tr(q.q)}</li>)}
                  </ul>
                  : <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('— ยังไม่มีคำถามไหนอยู่ระดับนี้')}</div>}
              </div>
              <div style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>
                  {tr("จะขึ้นมาอยู่ระดับนี้")} <span style={{ color: c0, fontSize: 15 }}>{fullAt.length}</span> {tr('คำถาม')} <Badge tone="guess">{tr('เมื่อข้อมูลครบ')}</Badge>
                </div>
                {fullAt.length
                  ? <ul style={{ margin: 0, paddingLeft: 17, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {fullAt.map((q, i) => <li key={i} style={{ fontSize: 11.5, lineHeight: 1.5 }}><Icon glyph={q.dim.icon} size="1em" /> {tr(q.q)}</li>)}
                  </ul>
                  : <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>—</div>}
              </div>
            </div>
          </div>
        );
      })}

      {/* กุญแจที่ปลดล็อกได้เยอะที่สุด — นับว่าข้อมูลชิ้นไหนถูกใช้ในหลายคำถามที่สุด แล้วยังไม่มี */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--red)' }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 3 }}>{tr('ข้อมูลชิ้นไหนปลดล็อกได้เยอะที่สุด')}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
          {tr("นับจากสายข้อมูลของทุกคำถาม — ชิ้นที่ยังไม่มี และถูกใช้ในหลายคำถามที่สุด ควรทำก่อน")}
        </div>
        {(() => {
          const tally = {};
          all.forEach(q => q.chain.forEach(s => {
            if (s.have(c)) return;
            const k = `${tr(s.l)}|${s.d}`;
            (tally[k] ||= { l: tr(s.l), d: s.d, n: 0 }).n++;
          }));
          const list = Object.values(tally).sort((a, b) => b.n - a.n);
          if (!list.length) return <div style={{ fontSize: 13, color: 'var(--green)' }}>{tr('✅ สายข้อมูลครบทุกจุดแล้ว')}</div>;
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {list.map((x, i) => (
                <div key={i} style={{
                  display: 'flex', gap: 9, alignItems: 'center',
                  background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '7px 11px',
                }}>
                  <span style={{
                    fontSize: 13, fontWeight: 800, color: x.n >= 3 ? 'var(--red)' : x.n === 2 ? 'var(--amber)' : 'var(--muted)',
                    minWidth: 58, whiteSpace: 'nowrap',
                  }}>{x.n} {tr('คำถาม')}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}>
                    <b>{tr(x.l)}</b><span style={{ color: 'var(--muted)' }}> · {tr(x.d)}</span>
                  </span>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
