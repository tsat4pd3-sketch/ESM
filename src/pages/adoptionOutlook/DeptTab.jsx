/* 📦 แท็บรายแผนก (DeptTab) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { tr } from '../../utils/i18n';
import { fmtNum, pct } from './data';
import { DEPTS } from './definitions';
import { Badge, cardSt } from './shared';
import Icon from '../../components/Icon';

/* แถบความครบ 1 ตัวชี้วัด — ไม่มีตัวหาร (total=null) ก็ยังบอกจำนวนได้ ห้ามซ่อน */
function SignalRow({ s, navigate }) {
  const p = s.total ? pct(s.now ?? 0, s.total) : null;
  const failed = s.now == null;
  const col = failed ? 'var(--muted)' : p == null ? 'var(--text2)' : p >= 90 ? '#22c55e' : p >= 40 ? '#f59e0b' : '#ef4444';
  return (
    <div style={{ padding: '7px 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ flex: 1, minWidth: 140, fontSize: 12.5 }}>{tr(s.label)}</span>
        <span style={{ fontSize: 13.5, fontWeight: 800, color: col, fontVariantNumeric: 'tabular-nums' }}>
          {failed ? tr("โหลดไม่ได้") : fmtNum(s.now)}{s.total ? <span style={{ color: 'var(--muted)', fontWeight: 600 }}> / {fmtNum(s.total)}</span> : null}
          <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}> {s.unit}</span>
        </span>
        {p != null && <span style={{ fontSize: 12, fontWeight: 800, color: col, minWidth: 42, textAlign: 'right' }}>{p.toFixed(0)}%</span>}
      </div>
      {p != null && (
        <div style={{ height: 5, background: 'var(--bg3)', borderRadius: 'var(--r-pill)', overflow: 'hidden', marginTop: 4 }}>
          <div style={{ width: `${p}%`, height: '100%', background: col, borderRadius: 'var(--r-pill)' }} />
        </div>
      )}
      {s.gap && !failed && (
        <div style={{ fontSize: 11.5, color: 'var(--amber)', marginTop: 4 }}>
          ⚠ {s.gap}
          {s.gapTo && <button onClick={() => navigate(s.gapTo)} style={{
            marginLeft: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer',
            color: 'var(--accent)', fontSize: 11.5, fontWeight: 700, textDecoration: 'underline',
          }}>{tr('ไปจัดการ →')}</button>}
        </div>
      )}
    </div>
  );
}

/* ── แท็บ: ก่อน-หลัง รายแผนก ───────────────────────────────────────────────────────────── */
export function DeptTab({ c, navigate, isMobile }) {
  const rows = DEPTS.map(d => {
    const sigs = d.signals(c);
    const scored = sigs.filter(s => s.total && s.now != null);
    const ready = scored.length ? scored.reduce((a, s) => a + (pct(s.now, s.total) || 0), 0) / scored.length : null;
    return { ...d, sigs, ready };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* สรุปความพร้อมรวม — เรียงแผนกที่ห่างเป้าที่สุดขึ้นก่อน (ชี้เป้าให้ลงมือ) */}
      <div style={{ ...cardSt }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 9 }}>{tr('ความครบของข้อมูล — เทียบกันทุกแผนก')}</div>
        <div style={{ display: 'grid', gap: 9, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'repeat(auto-fit, minmax(min(220px,100%),1fr))', alignContent: 'start' }}>
          {[...rows].sort((a, b) => (a.ready ?? 999) - (b.ready ?? 999)).map(r => {
            const col = r.ready == null ? 'var(--muted)' : r.ready >= 80 ? '#22c55e' : r.ready >= 40 ? '#f59e0b' : '#ef4444';
            return (
              <button key={r.key} onClick={() => navigate(r.to)} style={{
                textAlign: 'left', cursor: 'pointer', background: 'var(--bg3-surf)',
                border: `1px solid var(--border2)`, borderLeft: `4px solid ${col}`, borderRadius: 'var(--r-md)', padding: '9px 11px', color: 'var(--text)',
              }}>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}><Icon glyph={r.icon} size="1em" /> {tr(r.label)}</div>
                <div style={{ fontSize: 25, fontWeight: 800, color: col, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
                  {r.ready == null ? '—' : `${r.ready.toFixed(0)}%`}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ข้อมูลที่ระบบต้องใช้ ครบแล้วเท่านี้')}</div>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 9 }}>
          % = {tr("ค่าเฉลี่ยของตัวชี้วัดที่มีตัวหารชัดเจนในแผนกนั้น")} · <b>{tr('วัดความครบของข้อมูล ไม่ได้วัดคุณภาพของข้อมูล')}</b>
        </div>
      </div>

      {/* การ์ดรายแผนก: ซ้าย = วันนี้ (วัดจริง) · ขวา = เมื่อใช้ครบ (ภาพคาดการณ์) */}
      {rows.map(r => (
        <div key={r.key} style={cardSt}>
          <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
            <span style={{ fontSize: 15.5, fontWeight: 700 }}><Icon glyph={r.icon} size="1em" /> {tr(r.label)}</span>
            <button onClick={() => navigate(r.to)} style={{
              fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer',
              background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text)',
            }}>{tr('เปิด Dashboard →')}</button>
          </div>
          <div style={{ display: 'grid', gap: 14, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : '1fr 1fr', alignContent: 'start' }}>
            <div>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', marginBottom: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{tr('วันนี้')}</span><Badge tone="real">{tr('วัดจริงจากฐานข้อมูล')}</Badge>
              </div>
              {r.sigs.map((s, i) => <SignalRow key={i} s={s} navigate={navigate} />)}
            </div>
            <div>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{tr('เมื่อใช้ครบทั้งแผนก')}</span><Badge tone="guess">{tr('ภาพคาดการณ์')}</Badge>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {r.unlocks.map((u, i) => <li key={i} style={{ fontSize: 12.5, lineHeight: 1.5 }}>{tr(u)}</li>)}
              </ul>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
