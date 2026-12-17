/* 📦 แท็บมิติ (DimensionTab) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useState, useMemo } from 'react';
import { allOf } from '../../utils/filterLabels';
import { tr } from '../../utils/i18n';
import TabBar from '../../components/TabBar';   // แถบเลือกมุมมอง = แท็บเส้นใต้มาตรฐาน (UI §6.36 ข้อ 0)
import { DIMENSIONS, lv, makeDemo } from './definitions';
import { Badge, cardSt } from './shared';
import Icon from '../../components/Icon';

/* ป้ายระดับความสามารถ — ใช้ทั้งแท็บมิติและแท็บบันได ห้ามวาดเองซ้ำ */
function LevelPill({ n, dim }) {
  const L = lv(n);
  const col = ['#94a3b8', '#38bdf8', '#a78bfa', '#22c55e'][n - 1] || 'var(--muted)';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700,
      color: dim ? 'var(--muted)' : col, border: `1px solid ${dim ? 'var(--border2)' : col}`,
      borderRadius: 'var(--r-pill)', padding: '2px 9px', whiteSpace: 'nowrap', opacity: dim ? 0.75 : 1,
    }}><Icon glyph={L.icon} size="1em" /> {tr(L.name)}</span>
  );
}

/* ── แท็บ: มิติที่มองเห็นได้เมื่อข้อมูลเชื่อมกัน ─────────────────────────────────────────── */
export function DimensionTab({ c, ents, demoOn, day, navigate, isMobile }) {
  const [only, setOnly] = useState('all');
  const dims = only === 'all' ? DIMENSIONS : DIMENSIONS.filter(d => d.key === only);
  const D = useMemo(() => makeDemo(ents || {}, day), [ents, day]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <TabBar size="sm" value={only} onChange={setOnly}
        tabs={[{ key: 'all', label: allOf('มิติ') }, ...DIMENSIONS].map(d => ({ key: d.key, label: d.label }))} />

      {dims.map(dim => (
        <div key={dim.key} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, marginTop: 2 }}><Icon glyph={dim.icon} size="1em" /> {tr(dim.label)}</div>
          {dim.qs.map((q, qi) => {
            const missing = q.chain.filter(s => !s.have(c)).length;
            const gained = q.full > q.now;
            return (
              <div key={qi} style={{ ...cardSt, borderLeft: `4px solid ${gained ? 'var(--accent2)' : 'var(--accent)'}` }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.45, marginBottom: 9 }}>“{tr(q.q)}”</div>

                {/* สายข้อมูล — หัวใจของหน้านี้: ให้เห็นว่าคำตอบต้องต่อจากหลายแผนก และขาดตรงไหน */}
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 5 }}>
                  {tr("ต้องต่อข้อมูลจาก")} {q.chain.length} {tr('จุด')}{missing > 0 && <b style={{ color: 'var(--amber)' }}> {tr('· ยังขาด')} {missing}</b>}
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginBottom: 11 }}>
                  {q.chain.map((s, si) => {
                    const ok = s.have(c);
                    /* โหมดสาธิต: จุดที่ยังไม่มีข้อมูลจริง แสดงเป็น "ต่อติดแบบจำลอง" (ม่วง)
                       — ห้ามทำให้ดูเหมือนเขียวของจริง ไม่งั้นคนดูแยกไม่ออกว่าอันไหนมีจริง */
                    const sim = !ok && demoOn;
                    const col = ok ? 'var(--green)' : sim ? 'var(--blue)' : 'var(--muted)';
                    return (
                      <span key={si} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {si > 0 && <span style={{ color: 'var(--muted)', fontSize: 12 }}>→</span>}
                        <span title={`${tr("ข้อมูลจาก")}: ${tr(s.d)}${sim ? tr(' (จำลองในโหมดสาธิต)') : ''}`} style={{
                          fontSize: 11.5, fontWeight: 600, borderRadius: 'var(--r-md)', padding: '3px 8px', whiteSpace: 'nowrap',
                          color: col,
                          background: ok ? 'var(--green-dim)' : sim ? 'var(--blue-dim)' : 'transparent',
                          border: `1px ${ok ? 'solid' : 'dashed'} ${ok ? 'var(--green-line)' : sim ? 'var(--blue)' : 'var(--border2)'}`,
                        }}>
                          {ok ? '✓' : sim ? <><Icon glyph="🧪" size="1em" /></> : '○'} {tr(s.l)}
                          <span style={{ opacity: 0.65, marginLeft: 4 }}>· {tr(s.d)}</span>
                        </span>
                      </span>
                    );
                  })}
                </div>

                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : '1fr 1fr', alignContent: 'start' }}>
                  <div style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px' }}>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginBottom: 5 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700 }}>{tr('วันนี้')}</span>
                      <LevelPill n={q.now} /><Badge tone="real">{tr('วัดจริง')}</Badge>
                    </div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--text2)' }}>{tr(q.nowTxt)}</div>
                  </div>
                  <div style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px' }}>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginBottom: 5 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700 }}>{tr('เมื่อข้อมูลเชื่อมครบ')}</span>
                      <LevelPill n={q.full} /><Badge tone="guess">{tr('คาดการณ์')}</Badge>
                    </div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{tr(q.fullTxt)}</div>
                  </div>
                </div>

                {/* ── ตัวอย่างคำตอบ (โหมดสาธิต) — ม่วง+ขอบประ ให้แยกออกจากของจริงทันทีที่เห็น ── */}
                {demoOn && q.demo && (() => {
                  const dm = q.demo(D);
                  const tc = dm.tone === 'bad' ? '#ef4444' : dm.tone === 'warn' ? '#f59e0b' : '#22c55e';
                  return (
                    <div style={{
                      marginTop: 11, borderRadius: 'var(--r-md)', padding: '10px 12px',
                      background: 'var(--blue-dim)', border: '1px dashed var(--blue)',
                    }}>
                      <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginBottom: 7 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--blue)' }}>{tr('ตัวอย่างคำตอบเมื่อข้อมูลครบ')}</span>
                        <span style={{
                          fontSize: 11, fontWeight: 700, color: 'var(--blue)',
                          border: '1px dashed var(--blue)', borderRadius: 'var(--r-xs)', padding: '1px 6px',
                        }}>{tr('ตัวเลขจำลอง · ชื่อไลน์/เครื่อง/ลูกค้าเป็นของจริง')}</span>
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: tc, lineHeight: 1.45, marginBottom: 7 }}>{dm.head}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {dm.lines.map((t, li) => (
                          <div key={li} style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--text2)' }}>{t}</div>
                        ))}
                      </div>
                      {dm.note && (
                        <div style={{
                          marginTop: 8, paddingTop: 7, borderTop: '1px solid var(--border)',
                          fontSize: 12, lineHeight: 1.55, fontStyle: 'italic',
                        }}>{dm.note}</div>
                      )}
                    </div>
                  );
                })()}

                {q.need?.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)' }}>
                    <b style={{ color: 'var(--amber)' }}>{tr('ต้องเติมอะไรถึงจะไปถึง:')}</b> {q.need.map(x => tr(x)).join(' · ')}
                    <button onClick={() => navigate(q.to)} style={{
                      marginLeft: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                      color: 'var(--accent)', fontSize: 12, fontWeight: 700, textDecoration: 'underline',
                    }}>{tr('เปิดหน้าที่เกี่ยวข้อง →')}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
