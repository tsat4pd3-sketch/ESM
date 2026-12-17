import { SWIM_LANES, SWIM_NODES, SWIM_EDGES } from './esmStory';
import { tr } from '../../utils/i18n';

/* ══ ESM — Workflow แยกตาม Loop (swimlane ข้ามแผนก) · 2026-12-11 ═════════════════════════════════════
   หน้าตาตามภาพที่ user ส่ง (ทำโดย session ก่อน) · ข้อมูลอยู่ esmStory.js (SWIM_*)
   · 13/12 — เหลือเป็น "ตัววาดผัง" อย่างเดียว ฝังในสไลด์ TSG R01 ของขั้น ① (`WhatIsEsm.jsx`)
     `loop` = ไฮไลต์เฉพาะกล่องของ Loop นั้น (กล่องอื่นจาง) · กดกล่อง = `onPickLoop(loopKey)`
     · `deck` = ตัวอักษรใหญ่ขึ้นสำหรับสไลด์ (ผังถูกย่อลงในกรอบสไลด์) และไม่วาดบรรทัด "ดูขั้นตอน"
     · สีทั้งหมดเป็น token ⇒ สไลด์ตั้ง data-theme="light" ให้ผังเป็นโทนสว่างบนพื้นขาว */

const W = 1146, HEAD = 56, H = 800;
const NODE_W = 118;

function box(n) {
  const w = n.w || NODE_W, h = n.h || 50;
  return { x: n.x - w / 2, y: HEAD + n.y - h / 2, w, h, cx: n.x, cy: HEAD + n.y };
}
function port(b, side, d = 0) {
  if (side === 't') return { x: b.cx + d, y: b.y, nx: 0, ny: -1 };
  if (side === 'b') return { x: b.cx + d, y: b.y + b.h, nx: 0, ny: 1 };
  if (side === 'l') return { x: b.x, y: b.cy + d, nx: -1, ny: 0 };
  return { x: b.x + b.w, y: b.cy + d, nx: 1, ny: 0 };
}

function edgePath(e, byId) {
  const a = port(box(byId[e.from]), e.fs, e.fd), b = port(box(byId[e.to]), e.ts, e.td);
  /* ออกด้านซ้ายทั้ง 2 ปลาย (ผลิต → 4M/ปิดกะ) = เส้นอ้อมขอบซ้ายของเลน */
  if (e.fs === 'l' && e.ts === 'l') {
    const gx = Math.min(a.x, b.x) - 16 - (e.fd || 0) * 0.3;
    return { d: `M${a.x},${a.y} C${gx},${a.y} ${gx},${a.y} ${gx},${(a.y + b.y) / 2} S${gx},${b.y} ${b.x},${b.y}`, mx: gx, my: (a.y + b.y) / 2 };
  }
  const k = Math.max(30, Math.min(120, Math.hypot(b.x - a.x, b.y - a.y) * 0.45));
  const c1 = { x: a.x + a.nx * k, y: a.y + a.ny * k };
  const c2 = { x: b.x + b.nx * k, y: b.y + b.ny * k };
  /* ออกขวาแล้วลงด้านบน (ส่งต่อข้ามเลน) = วิ่งแนวนอนก่อน แล้วเลี้ยวลงเข้าหัวกล่อง */
  if (e.fs === 'r' && e.ts === 't') {
    const yRun = a.y;
    const d = `M${a.x},${a.y} L${b.x - 40},${yRun} Q${b.x},${yRun} ${b.x},${yRun + 40} L${b.x},${b.y}`;
    return { d, mx: (a.x + b.x - 40) / 2 + (e.label === 'ของเสีย' ? -40 : 0), my: yRun };
  }
  const mx = 0.125 * a.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * b.x;
  const my = 0.125 * a.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * b.y;
  return { d: `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`, mx, my };
}

/* ป้ายบนเส้นที่ออกจากกล่องเดียวกันแนวเดียวกัน — วางกระจายตามตำแหน่งปลายทาง ไม่ให้ซ้อนกัน */
function labelPos(e, p, byId) {
  if (e.fs === 'r' && e.ts === 't') {
    const t = box(byId[e.to]);
    return { x: t.cx - 95, y: p.my };
  }
  if (e.fs === 'l' && e.ts === 'l') {
    const t = box(byId[e.to]);
    return { x: t.cx, y: t.y - 12 };
  }
  return { x: p.mx, y: p.my };
}

export const SWIM_VIEW = { W, H };

export function SwimlaneSvg({ loop, onPickLoop, deck = false, ...svgProps }) {
  const byId = Object.fromEntries(SWIM_NODES.map(n => [n.id, n]));
  const lit = (n) => !loop || n.loop === loop;
  const edgeLit = (e) => !loop || (byId[e.from].loop === loop || byId[e.to].loop === loop);
  const pick = (key) => onPickLoop && onPickLoop(key);
  const nodeFs = deck ? 15 : 12, laneFs = deck ? 17 : 13, edgeFs = deck ? 13 : 11;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('Workflow แยกตาม Loop')} {...svgProps}>
      <defs>
        <marker id="esm-swim-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" style={{ fill: 'var(--muted)' }} />
        </marker>
      </defs>
      {SWIM_LANES.map((l, i) => (
        <g key={l.key}>
          <rect x={l.x} y={0} width={l.w} height={H} style={{ fill: l.bg }} />
          {i > 0 && <line x1={l.x} y1={0} x2={l.x} y2={H} style={{ stroke: 'var(--border)', strokeWidth: 1 }} />}
          <text x={l.x + l.w / 2} y={l.sub ? 24 : 32} textAnchor="middle" fontSize={laneFs} fontWeight="800" style={{ fill: 'var(--text)' }}>{tr(l.name)}</text>
          {l.sub && <text x={l.x + l.w / 2} y={43} textAnchor="middle" fontSize={deck ? 12 : 11} style={{ fill: 'var(--muted)' }}>{tr(l.sub)}</text>}
        </g>
      ))}
      <line x1={0} y1={HEAD} x2={W} y2={HEAD} style={{ stroke: 'var(--border)', strokeWidth: 1 }} />

      {SWIM_EDGES.map((e, i) => (
        <path key={i} d={edgePath(e, byId).d} markerEnd="url(#esm-swim-arr)"
          style={{ opacity: edgeLit(e) ? 1 : 0.18, fill: 'none', stroke: 'var(--muted)', strokeWidth: 1.6, strokeDasharray: e.dash ? '5 4' : undefined }} />
      ))}
      {/* ป้ายวาดทีหลังเส้นทั้งหมด — เส้นอื่นห้ามวิ่งทับป้าย */}
      {SWIM_EDGES.filter(e => e.label).map((e, i) => {
        const lp = labelPos(e, edgePath(e, byId), byId);
        const t = tr(e.label);
        const cw = edgeFs * 0.62;
        return (
          <g key={i} style={{ opacity: edgeLit(e) ? 1 : 0.18 }}>
            <rect x={lp.x - (t.length * cw / 2 + 8)} y={lp.y - edgeFs * 0.85} width={t.length * cw + 16} height={edgeFs * 1.7} rx={4}
              style={{ fill: 'var(--card)', stroke: 'var(--border2)', strokeWidth: 1 }} />
            <text x={lp.x} y={lp.y + edgeFs * 0.36} textAnchor="middle" fontSize={edgeFs} style={{ fill: 'var(--text2)' }}>{t}</text>
          </g>
        );
      })}

      {SWIM_NODES.map(n => {
        const b = box(n);
        const on = lit(n);
        const start = n.kind === 'start', end = n.kind === 'end';
        return (
          <g key={n.id} onClick={() => pick(n.loop)} style={{ cursor: onPickLoop ? 'pointer' : undefined, opacity: on ? 1 : 0.22 }}
            role={onPickLoop ? 'button' : undefined} tabIndex={onPickLoop ? 0 : undefined}
            onKeyDown={(ev) => { if (ev.key === 'Enter') pick(n.loop); }}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={start ? b.h / 2 : 8}
              style={{ fill: start ? 'var(--text)' : end ? 'var(--green-dim)' : 'var(--card)',
                stroke: end ? 'var(--green)' : start ? 'var(--text)' : 'var(--border2)', strokeWidth: end ? 1.5 : 1 }} />
            <foreignObject x={b.x + 3} y={b.y + 2} width={b.w - 6} height={b.h - 4}>
              <div xmlns="http://www.w3.org/1999/xhtml" style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                textAlign: 'center', fontSize: nodeFs, lineHeight: 1.25, color: start ? 'var(--bg)' : 'var(--text)', fontWeight: start || end ? 800 : 600 }}>
                <span>{tr(n.label)}</span>
                {!deck && <span style={{ fontSize: 11, fontWeight: 800, color: start ? 'var(--bg)' : 'var(--green)', textDecoration: start ? 'underline' : undefined }}>{tr('ดูขั้นตอน')} ›</span>}
              </div>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
}
