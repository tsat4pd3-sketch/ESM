import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserContext } from '../../App';
import { canAccessPage } from '../../utils/permissions';
import { tr } from '../../utils/i18n';
import { TSG, TSG_FONT, TSG_FOOT_FONT, SLIDE_W, SLIDE_H, pt, fitFs } from '../../lib/tsgDeckTheme';
import { SwimlaneSvg, SWIM_VIEW } from './SwimlaneMap';
import {
  ESM_TAGLINE, PILLARS, SWIM_LOOPS, EWF_DECK, DASH_DECK,
} from './esmStory';
import tsLogo from '../../assets/tsg/ts-logo-r01.png';
import titleA from '../../assets/tsg/title-a.jpg';
import titleB from '../../assets/tsg/title-b.jpg';
import titleC from '../../assets/tsg/title-c.jpg';
import titleD from '../../assets/tsg/title-d.jpg';

/* ══ ขั้น ① ESM คืออะไร — สไลด์ธีม TSG Revision 01 (2026-12-13 · คำสั่ง user
   "ใช้เทมเพลท TSG version ที่อัพเดทล่าสุดมาทำเป็นรูปแบบนำเสนอ พาร์ท ESM คืออะไร") ═══════════════════════
   · 1 สไลด์ = SVG viewBox 1333×750 (13.333×7.5 นิ้ว · 1 หน่วย = 1/100 นิ้ว) ⇒ ย่อ/ขยายตามจอได้เป๊ะ เต็มจอได้
     ตำแหน่ง/ขนาด/สีตามสเปค R01 ชุดเดียวกับ PPTX (`src/lib/tsgDeckTheme.js` · `monthlyReviewPptx.js`)
   · เนื้อหาทุกคำมาจาก `esmStory.js` ที่เดียว (ห้ามแต่งข้อความในไฟล์นี้) · ลำดับสไลด์ = `SLIDES`
   · ลิงก์ไปจอจริงในสไลด์โผล่เฉพาะหน้าที่ผู้ดูเปิดได้ (`canAccessPage`) — ไม่มีสิทธิ์ = ป้ายเฉยๆ
   · คุมด้วยปุ่ม ◀ ▶ · ลูกศรคีย์บอร์ด · เลขสไลด์ · ปุ่มเต็มจอ
   📄 docs/modules/esm-overview.md */

const NS = 'http://www.w3.org/1999/xhtml';
const STRIP = [titleA, titleB, titleC, titleD];

/* ── ชิ้นส่วนสไลด์ ─────────────────────────────────────────────────────────────────────── */
function Fo({ x, y, w, h, style, children }) {
  return (
    <foreignObject x={x} y={y} width={w} height={h}>
      <div xmlns={NS} style={{ width: '100%', height: '100%', overflow: 'hidden', fontFamily: TSG_FONT, color: TSG.ink, ...style }}>{children}</div>
    </foreignObject>
  );
}
/* หัวเรื่อง (0.28,0.28) 36 Bold + subtitle (0.42,1.05) 20 Bold · ย่อให้จบบรรทัดเดียวเสมอ (กฎ template) */
function Head({ title, sub }) {
  const t = title, s = sub || '';   // ผู้เรียกส่งข้อความที่ผ่าน tr() มาแล้ว
  return (
    <>
      <Fo x={28} y={28} w={1154} h={71} style={{ fontSize: fitFs(t, 1134, pt(36), 20), fontWeight: 700, color: TSG.green, whiteSpace: 'nowrap', lineHeight: 1.3 }}>{t}</Fo>
      {s && <Fo x={42} y={105} w={1230} h={44} style={{ fontSize: fitFs(s, 1210, pt(20), 15), fontWeight: 700, color: TSG.green, whiteSpace: 'nowrap', lineHeight: 1.3 }}>{s}</Fo>}
    </>
  );
}
/* footer ตาม master R01: โลโก้ (0.273,7.052 0.26) + THAI SUMMIT GROUP (0.505,6.948) 20 Bold + เลขหน้า (ขวา 12pt) */
function Footer({ n }) {
  return (
    <g>
      <image href={tsLogo} x={27.3} y={705.2} width={26} height={26} />
      <text x={58} y={727} fontFamily={TSG_FOOT_FONT} fontSize={pt(20)} fontWeight="700" fill={TSG.green}>THAI SUMMIT GROUP</text>
      {n != null && <text x={1321} y={727} textAnchor="end" fontFamily={TSG_FONT} fontSize={pt(12)} fill={TSG.green}>{n}</text>}
    </g>
  );
}
function HeadlineBox({ x, y, w, h = 52, text }) {
  const t = tr(text);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={TSG.greenDark} />
      <Fo x={x + 8} y={y} w={w - 16} h={h} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fitFs(t, w - 24, pt(20), 15), fontWeight: 700, color: TSG.white, whiteSpace: 'nowrap' }}>{t}</Fo>
    </g>
  );
}
function PageLink({ to, label, role, size = 15 }) {
  const st = { fontSize: size, padding: '1px 8px', borderRadius: 4, whiteSpace: 'nowrap', display: 'inline-block', marginRight: 6, marginTop: 4 };
  if (!canAccessPage(to.split('?')[0], role)) return <span style={{ ...st, border: `1px solid ${TSG.tint}`, color: TSG.ink }} title={tr('บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้')}>{tr(label)}</span>;
  return <Link to={to} style={{ ...st, border: `1px solid ${TSG.green}`, color: TSG.green, textDecoration: 'none' }}>{tr(label)} ↗</Link>;
}

/* ── สไลด์แต่ละแบบ ─────────────────────────────────────────────────────────────────────── */
function CoverSlide() {
  const title = 'ESM — ENTERPRISE SHOPFLOOR MANAGEMENT';
  const declTh = tr('“ผมจะไม่รับ, ไม่ทำและไม่ส่งมอบงานที่ไม่มีคุณภาพ”');
  const POS = [{ x: 230, y: 610, w: 209.7, h: 127.2 }, { x: 452.9, y: 610.3, w: 203.1, h: 126.3 },
    { x: 667.7, y: 607.2, w: 202.2, h: 129.6 }, { x: 882.6, y: 607.2, w: 202.2, h: 127.2 }];
  return (
    <g>
      <image href={tsLogo} x={592} y={28} width={125} height={125} />
      <Fo x={164.6} y={172.3} w={1004} h={77.4} style={{ textAlign: 'center', fontSize: fitFs(title, 984, pt(40), 24), fontWeight: 700, color: TSG.green, whiteSpace: 'nowrap', lineHeight: 1.3 }}>{title}</Fo>
      <Fo x={203} y={262} w={927} h={95} style={{ textAlign: 'center', fontSize: pt(18), color: TSG.green, lineHeight: 1.45 }}>{tr(ESM_TAGLINE)}</Fo>
      <Fo x={507} y={433} w={316} h={40} style={{ textAlign: 'center', fontSize: pt(18), fontWeight: 700, fontStyle: 'italic', color: TSG.green }}>My Quality Declaration</Fo>
      <Fo x={230} y={510} w={912} h={40} style={{ textAlign: 'center', fontSize: pt(18), color: TSG.green }}>“I will not accept, produce and deliver non-quality work”</Fo>
      <Fo x={278} y={564} w={778} h={40} style={{ textAlign: 'center', fontSize: fitFs(declTh, 758, pt(18), 15), color: TSG.green, whiteSpace: 'nowrap' }}>{declTh}</Fo>
      {STRIP.map((src, i) => (
        <image key={i} href={src} x={POS[i].x} y={POS[i].y} width={POS[i].w} height={POS[i].h} preserveAspectRatio="xMidYMid slice" />
      ))}
    </g>
  );
}

function AgendaSlide({ items, go }) {
  return (
    <g>
      <Head title={tr("ESM คืออะไร")} sub={tr("Agenda")} />
      <Fo x={90} y={175} w={1150} h={500} style={{ fontSize: pt(22), color: TSG.green, lineHeight: 1.55 }}>
        {items.map((a, i) => (
          <div key={a.label} onClick={() => go(a.to)} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') go(a.to); }}
            style={{ display: 'flex', gap: 18, padding: '6px 0', cursor: 'pointer' }}>
            <span style={{ fontWeight: 700, minWidth: 34 }}>{i + 1}.</span>
            <span><b>{tr(a.label)}</b>{a.sub && <span style={{ color: TSG.ink, fontSize: pt(16) }}> — {tr(a.sub)}</span>}</span>
          </div>
        ))}
      </Fo>
    </g>
  );
}

function PillarsSlide() {
  const cw = (1213 - 3 * 24) / 4;
  return (
    <g>
      <Head title={tr("ESM คืออะไร")} sub={tr("Enterprise Shopfloor Management")} />
      <HeadlineBox x={60} y={168} w={1213} h={58} text={ESM_TAGLINE} />
      <Fo x={60} y={236} w={1213} h={40} style={{ textAlign: 'center', fontSize: pt(15), color: TSG.ink }}>
        {tr('ระบบเดียวที่เชื่อมทุกแผนกในโรงงาน · บัญชีเดียว · ใช้ได้ทั้ง PC มือถือ และจอ TV · แต่ละคนเห็นเฉพาะจอของตัวเอง')}
      </Fo>
      {PILLARS.map((p, i) => {
        const x = 60 + i * (cw + 24);
        return (
          <g key={p.key}>
            <rect x={x} y={292} width={cw} height={385} fill={TSG.white} stroke={TSG.greenDark} strokeWidth={1} />
            <rect x={x} y={292} width={cw} height={6} fill={TSG.orange} />
            <Fo x={x + 18} y={310} w={cw - 36} h={360}>
              <div style={{ fontSize: pt(22), fontWeight: 700, color: TSG.green, marginBottom: 14 }}>{tr(p.title)}</div>
              {p.items.map(t => (
                <div key={t} style={{ display: 'flex', gap: 10, fontSize: pt(15), lineHeight: 1.45, marginBottom: 14 }}>
                  <span style={{ color: TSG.green, fontWeight: 700 }}>✓</span><span>{tr(t)}</span>
                </div>
              ))}
            </Fo>
          </g>
        );
      })}
    </g>
  );
}

function SwimSlide({ loop, setLoop }) {
  /* ผังเต็มความสูงพื้นที่เนื้อหา (ใต้หัวเรื่อง → เหนือ footer) · คอลัมน์ขวา = Loop ทั้ง 5 */
  const h = 570, w = h * SWIM_VIEW.W / SWIM_VIEW.H;
  return (
    <g>
      <Head title={tr("ทำงานยังไง — Workflow แยกตาม Loop")} />
      <rect x={28} y={112} width={w} height={h} fill="none" stroke={TSG.border} strokeWidth={1} />
      <SwimlaneSvg deck loop={loop} onPickLoop={setLoop} x={28} y={112} width={w} height={h} />
      <Fo x={w + 48} y={112} w={1305 - (w + 48)} h={575}>
        <div style={{ fontSize: pt(11), color: TSG.ink, marginBottom: 8, lineHeight: 1.4 }}>
          {tr('1 กล่อง = 1 งาน · เส้นทึบ = เส้นหลัก · เส้นประ = ทางแยก/แจ้งเตือน/ย้อนกลับ · กดกล่องหรือรายการด้านขวา = ไฮไลต์ Loop นั้น')}
        </div>
        {[{ key: null, name: 'ภาพกว้าง', sub: 'ทุก Loop' }, ...SWIM_LOOPS].map(l => {
          const on = loop === l.key;
          return (
            <div key={l.key || 'all'} onClick={() => setLoop(l.key)} role="button" tabIndex={0} aria-pressed={on}
              onKeyDown={(e) => { if (e.key === 'Enter') setLoop(l.key); }}
              style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '8px 12px', marginBottom: 8,
                background: on ? TSG.tint : TSG.white, borderLeft: `6px solid ${on ? TSG.orange : TSG.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: pt(15), fontWeight: 700, color: TSG.green }}>{tr(l.name)}</div>
                <div style={{ fontSize: pt(11), color: TSG.ink }}>{tr(l.sub)}</div>
              </div>
            </div>
          );
        })}
      </Fo>
    </g>
  );
}

/* 4 ขั้นเรียงซ้าย→ขวา มีลูกศรส้มคั่น (ใช้ทั้งสไลด์ e-Workflow และ Dashboard) */
function StepRow({ steps, y, h }) {
  const n = steps.length, gap = 30, sw = (1213 - (n - 1) * gap) / n;
  return (
    <g>
      {steps.map((st, i) => {
        const x = 60 + i * (sw + gap);
        return (
          <g key={st.h}>
            <rect x={x} y={y} width={sw} height={h} fill={i % 2 ? TSG.tint : TSG.white} stroke={TSG.border} strokeWidth={1} />
            <rect x={x} y={y} width={sw} height={6} fill={TSG.orange} />
            <Fo x={x + 14} y={y + 16} w={sw - 28} h={h - 24}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: pt(22), fontWeight: 700, color: TSG.orange, lineHeight: 1 }}>{i + 1}</span>
                <span style={{ fontSize: pt(16), fontWeight: 700, color: TSG.green, lineHeight: 1.3 }}>{tr(st.h)}</span>
              </div>
              <div style={{ fontSize: pt(15), lineHeight: 1.5, marginTop: 10 }}>{tr(st.t)}</div>
            </Fo>
            {i < n - 1 && <path d={`M${x + sw + 8},${y + h / 2 - 12} l14,12 l-14,12 z`} fill={TSG.orange} />}
          </g>
        );
      })}
    </g>
  );
}
/* กล่อง "ระบบคุมให้" + ลิงก์ไปจอจริง */
function GuardBox({ y, h, guards, pages, role }) {
  return (
    <g>
      <rect x={60} y={y} width={1213} height={h} fill={TSG.white} stroke={TSG.greenDark} strokeWidth={1} />
      <rect x={60} y={y} width={8} height={h} fill={TSG.green} />
      <Fo x={84} y={y + 12} w={1175} h={h - 20}>
        <div style={{ fontSize: pt(15), fontWeight: 700, color: TSG.green, marginBottom: 6 }}>{tr('ระบบคุมให้')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 28, rowGap: 4 }}>
          {guards.map(g => (
            <div key={g} style={{ display: 'flex', gap: 8, fontSize: pt(13), lineHeight: 1.4 }}>
              <span style={{ color: TSG.green, fontWeight: 700 }}>✓</span><span>{tr(g)}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 6 }}>{pages.map(pg => <PageLink key={pg.to} to={pg.to} label={pg.label} role={role} size={pt(12)} />)}</div>
      </Fo>
    </g>
  );
}

function EwfSlide({ role }) {
  return (
    <g>
      <Head title={tr(EWF_DECK.title)} sub={tr(EWF_DECK.sub)} />
      <StepRow steps={EWF_DECK.steps} y={180} h={230} />
      <GuardBox y={440} h={200} guards={EWF_DECK.guards} pages={EWF_DECK.pages} role={role} />
    </g>
  );
}

function DashSlide({ role }) {
  const g = DASH_DECK.groups, gap = 20, cw = (1213 - (g.length - 1) * gap) / g.length;
  const flow = DASH_DECK.steps.map(st => `${tr(st.h)} (${tr(st.t)})`).join('  →  ');
  return (
    <g>
      <Head title={tr(DASH_DECK.title)} sub={tr(DASH_DECK.sub)} />
      <HeadlineBox x={60} y={162} w={1213} h={48} text={flow} />
      {g.map((grp, i) => {
        const x = 60 + i * (cw + gap);
        return (
          <g key={grp.h}>
            <rect x={x} y={226} width={cw} height={236} fill={TSG.white} stroke={TSG.greenDark} strokeWidth={1} />
            <rect x={x} y={226} width={cw} height={6} fill={TSG.orange} />
            <Fo x={x + 16} y={242} w={cw - 32} h={214}>
              <div style={{ fontSize: pt(16), fontWeight: 700, color: TSG.green, marginBottom: 10 }}>{tr(grp.h)}</div>
              {grp.items.map(t => <div key={t} style={{ fontSize: pt(13), lineHeight: 1.45, marginBottom: 6 }}>• {tr(t)}</div>)}
            </Fo>
          </g>
        );
      })}
      <GuardBox y={482} h={192} guards={DASH_DECK.guards} pages={DASH_DECK.pages} role={role} />
    </g>
  );
}

/* ลำดับสไลด์ (14/12 · คำสั่ง user "เนื้อหาเยอะไป อยากให้จบ 4-5 หน้า ไม่รวมปก/วาระ · ตัดหน้าสุดท้าย")
   เนื้อหา 4 หน้า = 4 เสา · Workflow แยกตาม Loop · e-Workflow · Dashboard Customize */
const SLIDES = [
  { key: 'cover', kind: 'cover' },
  { key: 'agenda', kind: 'content' },
  { key: 'what', kind: 'content', label: 'ESM คืออะไร' },
  { key: 'swim', kind: 'content', label: 'Workflow แยกตาม Loop' },
  { key: 'ewf', kind: 'content', label: 'e-Workflow' },
  { key: 'dash', kind: 'content', label: 'Dashboard Customize' },
];
const AGENDA = [
  { label: 'ESM คืออะไร', sub: '4 เสาของระบบ', to: 'what' },
  { label: 'ทำงานยังไง — Workflow แยกตาม Loop', sub: '6 แผนก 5 Loop บนผังเดียว', to: 'swim' },
  { label: 'e-Workflow', sub: 'ใบงานออนไลน์ที่หน่วยงานสร้างเอง', to: 'ewf' },
  { label: 'Dashboard Customize', sub: 'สร้างแดชบอร์ดเองแบบลากวาง', to: 'dash' },
];

export default function WhatIsEsm() {
  const { role } = useContext(UserContext);
  const [idx, setIdx] = useState(0);
  const [loop, setLoop] = useState(null);
  const [fs, setFs] = useState(false);
  const boxRef = useRef(null);
  const last = SLIDES.length - 1;

  const go = useCallback((keyOrIdx) => {
    const i = typeof keyOrIdx === 'number' ? keyOrIdx : SLIDES.findIndex(s => s.key === keyOrIdx);
    if (i >= 0) setIdx(Math.max(0, Math.min(last, i)));
  }, [last]);

  /* คีย์บอร์ด: → / PageDown / Space = ถัดไป · ← / PageUp = ก่อนหน้า · Home / End (ข้ามเมื่อพิมพ์อยู่ในช่องกรอก) */
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); setIdx(i => Math.min(last, i + 1)); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); }
      else if (e.key === 'Home') setIdx(0);
      else if (e.key === 'End') setIdx(last);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);
  useEffect(() => {
    const onFs = () => setFs(document.fullscreenElement === boxRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else boxRef.current?.requestFullscreen?.().catch(() => {});
  };

  const s = SLIDES[idx];
  const body = (() => {
    switch (s.key) {
      case 'cover': return <CoverSlide />;
      case 'agenda': return <AgendaSlide items={AGENDA} go={go} />;
      case 'what': return <PillarsSlide />;
      case 'swim': return <SwimSlide loop={loop} setLoop={setLoop} />;
      case 'ewf': return <EwfSlide role={role} />;
      case 'dash': return <DashSlide role={role} />;
      default: return null;
    }
  })();

  const navBtn = { fontSize: 13, padding: '5px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border2)', background: 'var(--card)', color: 'var(--text)', cursor: 'pointer' };
  return (
    <div ref={boxRef} style={fs
      ? { width: '100vw', height: '100vh', background: TSG.white, display: 'flex', flexDirection: 'column' }
      : { display: 'flex', flexDirection: 'column', gap: 10 }}>
      <svg viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`} data-theme="light" role="img" aria-label={`${tr('สไลด์')} ${idx + 1} / ${SLIDES.length}`}
        preserveAspectRatio="xMidYMid meet"
        style={fs ? { flex: 1, width: '100%', minHeight: 0, display: 'block' }
          : { width: '100%', height: 'auto', display: 'block', background: TSG.white, border: '1px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
        <rect x={0} y={0} width={SLIDE_W} height={SLIDE_H} fill={TSG.white} />
        {body}
        {s.kind === 'content' && <Footer n={idx + 1} />}
      </svg>
      <div data-theme={fs ? 'light' : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center', padding: fs ? '6px 0 10px' : 0 }}>
        <button type="button" style={navBtn} onClick={() => go(idx - 1)} disabled={idx === 0} aria-label={tr('สไลด์ก่อนหน้า')}>◀</button>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
          {SLIDES.map((sl, i) => (
            <button key={sl.key} type="button" onClick={() => go(i)} aria-current={i === idx ? 'true' : undefined}
              title={sl.label ? tr(sl.label) : undefined}
              style={{ ...navBtn, padding: '3px 0', width: 30, fontWeight: i === idx ? 800 : 500,
                background: i === idx ? 'var(--green-dim)' : 'var(--card)', borderColor: i === idx ? 'var(--green)' : 'var(--border2)' }}>{i + 1}</button>
          ))}
        </div>
        <button type="button" style={navBtn} onClick={() => go(idx + 1)} disabled={idx === last} aria-label={tr('สไลด์ถัดไป')}>▶</button>
        <button type="button" style={navBtn} onClick={toggleFs}>{fs ? tr('ออกจากเต็มจอ') : tr('เต็มจอ')}</button>
        {!fs && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ปุ่มลูกศร ← → เปลี่ยนสไลด์')}</span>}
      </div>
    </div>
  );
}
