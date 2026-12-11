import { useContext, useRef, useState } from 'react';
import SwimlaneMap from './SwimlaneMap';
import { Link } from 'react-router-dom';
import { UserContext } from '../../App';
import { canAccessPage } from '../../utils/permissions';
import Segmented from '../../components/Segmented';
import { tr } from '../../utils/i18n';
import {
  ESM_TAGLINE, PILLARS, MODULES, WORKFLOWS, DEPARTMENTS, STORY_FLOWS,
} from './esmStory';

/* ══ ขั้น ① ESM คืออะไร · ทำอะไรได้ · ทำงานยังไง · แผนกไหนใช้ (2026-12-11 · คำสั่ง user) ══
   ผัง = swimlane "Workflow แยกตาม Loop" (`SwimlaneMap.jsx` · ตามภาพที่ user ส่ง 11/12) + ขั้นตอน 8 ขั้นต่อโมดูล
   · อ่านอย่างเดียว ไม่ยิง DB · เนื้อหาอยู่ `esmStory.js` ที่เดียว
   · ลิงก์ไปจอจริงโผล่เฉพาะหน้าที่ผู้ดูมีสิทธิ์ (`canAccessPage`) — ไม่มีสิทธิ์ = ป้ายเฉยๆ ไม่ใช่ลิงก์ตาย */

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 14, boxShadow: 'var(--shadow-sm)' };
const h2 = { fontSize: 17, fontWeight: 800, color: 'var(--text)', margin: '4px 0 2px' };
const sub = { fontSize: 13, color: 'var(--muted)', marginBottom: 10 };

function PageChip({ to, label, role }) {
  const ok = canAccessPage(to, role);
  const st = { fontSize: 12, padding: '2px 8px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border2)', whiteSpace: 'nowrap' };
  return ok
    ? <Link to={to} style={{ ...st, color: 'var(--accent)', borderColor: 'var(--accent)', textDecoration: 'none' }}>{tr(label)} ↗</Link>
    : <span style={{ ...st, color: 'var(--muted)' }} title={tr('บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้')}>{tr(label)}</span>;
}

/* ── ผังโมดูล (SVG) — ผลิตอยู่กลาง · เส้น = ทางที่ข้อมูลส่งข้ามโมดูลเอง · วงส้ม = เลขจุดส่งต่อ ── */
export default function WhatIsEsm() {
  const { role } = useContext(UserContext);
  const [mod, setMod] = useState('production');
  const [loop, setLoop] = useState(null);
  const wfRef = useRef(null);
  const wf = WORKFLOWS[mod];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* ── 1.1 คืออะไร ── */}
      <section style={{ ...card, background: 'var(--card-surf)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', letterSpacing: 0.5 }}>ESM · Enterprise Shopfloor Management</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', margin: '4px 0 6px', lineHeight: 1.35 }}>{tr(ESM_TAGLINE)}</div>
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          {tr('ระบบเดียวที่เชื่อมทุกแผนกในโรงงาน · บัญชีเดียว · ใช้ได้ทั้ง PC มือถือ และจอ TV · แต่ละคนเห็นเฉพาะจอของตัวเอง')}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginTop: 12, alignContent: 'start' }}>
          {PILLARS.map(p => (
            <div key={p.key} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 10, background: 'var(--card)' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--green)', marginBottom: 4 }}>{tr(p.title)}</div>
              {p.items.map(t => <div key={t} style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.6 }}>✓ {tr(t)}</div>)}
            </div>
          ))}
        </div>
      </section>

      {/* ── 1.2 ทำงานยังไง — Workflow แยกตาม Loop (swimlane ข้ามแผนก · ภาพจาก session ก่อน 11/12) ── */}
      <section style={card}>
        <div style={h2}>{tr('ทำงานยังไง — Workflow แยกตาม Loop')}</div>
        <div style={sub}>{tr('1 กล่อง = 1 งาน · เส้นคือจุดที่งานส่งต่อให้อีกแผนก · กดกล่อง = ดูขั้นตอนละเอียดของ Loop นั้นด้านล่าง')}</div>
        <SwimlaneMap loop={loop} setLoop={setLoop} role={role}
          onPickLoop={(k) => { setMod(k); wfRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
      </section>

      {/* ── 1.3 workflow รายโมดูล (8 ขั้น) ── */}
      <section ref={wfRef} style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div>
            <div style={h2}>{wf ? tr(wf.title) : tr('วิศวกรรม (PE)')}</div>
            <div style={{ ...sub, marginBottom: 0 }}>{wf ? tr(wf.sub) : tr('รับข้อมูลจากคุณภาพและซ่อมบำรุง (จุด 12–13) แล้วแก้ PFC · PFMEA · Control Plan ที่เดียว')}</div>
          </div>
          <Segmented value={mod} onChange={(v) => setMod(v)} label={tr('เลือกโมดูล')}
            options={MODULES.filter(m => WORKFLOWS[m.key]).map(m => ({ value: m.key, label: m.name }))} />
        </div>
        {wf ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, marginTop: 12, alignContent: 'start' }}>
            {wf.steps.map((s, i) => (
              <div key={s.h} style={{ border: '1px solid var(--border)', borderTop: `3px solid ${s.xs.length ? 'var(--amber)' : 'var(--green)'}`, borderRadius: 'var(--r-md)', padding: 10, background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--amber)' }}>{String(i + 1).padStart(2, '0')}</span>
                  <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{tr(s.h)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(s.page)}</div>
                {s.bullets.map(b => <div key={b} style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.5 }}>• {tr(b)}</div>)}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>{tr('โมดูลนี้ไม่มี workflow รายวัน — ดูจุดส่งต่อ 12 และ 13 ในตารางด้านบน')}</div>
        )}
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('ขอบบนส้ม = ขั้นที่ส่งข้อมูลไปโมดูลอื่น')}</div>
      </section>

      {/* ── 1.4 เหตุการณ์เดียว วิ่งผ่านทุกแผนก ── */}
      <section style={card}>
        <div style={h2}>{tr('เหตุการณ์เดียวที่หน้างาน วิ่งผ่านทุกแผนกเอง')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
          {STORY_FLOWS.map((f, fi) => (
            <div key={f.key}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent)', marginBottom: 6 }}>{fi + 1}. {tr(f.title)}</div>
              <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                {f.steps.map((s, i) => {
                  const [head, tail] = s.split(' — ');
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 0 150px' }}>
                      <div style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 10px', background: 'var(--bg2)', minHeight: 62 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{tr(head)}</div>
                        {tail && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(tail)}</div>}
                      </div>
                      {i < f.steps.length - 1 && <span style={{ color: 'var(--green)', fontWeight: 800, fontSize: 16 }}>›</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>
            {tr('เลขใบผลิตเดียว สอบกลับได้ทั้งเส้น: ไลน์ไหน กะไหน ใครทำ เครื่องหยุดกี่ครั้ง ของเสีย การซ่อม จนถึงบรรทัด PFMEA ที่เกี่ยวข้อง')}
            {' '}<PageChip to="/order-trace" label="สอบกลับ Order (Trace)" role={role} />
          </div>
        </div>
      </section>

      {/* ── 1.5 แผนกไหนใช้อะไร ── */}
      <section>
        <div style={h2}>{tr('แผนกไหนใช้อะไร')} · {DEPARTMENTS.length} {tr('แผนกในระบบเดียว')}</div>
        <div style={sub}>{tr('ทุกแผนกทำงานในระบบเดียวกัน แต่ละคนเห็นเฉพาะจอของตัวเอง · ป้ายสีน้ำเงิน = กดเปิดจอจริงได้')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12, alignContent: 'start' }}>
          {DEPARTMENTS.map(d => (
            <div key={d.key} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{tr(d.name)}</div>
              <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 700 }}>{tr(d.tag)}</div>
              <div>{d.can.map(c => <div key={c} style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.55 }}>• {tr(c)}</div>)}</div>
              <div style={{ borderTop: '1px dashed var(--border2)', paddingTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginBottom: 2 }}>{tr('เชื่อมกับแผนก')}</div>
                {d.links.map(l => <div key={l} style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>↔ {tr(l)}</div>)}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                {d.pages.map(p => <PageChip key={p.to + p.label} to={p.to} label={p.label} role={role} />)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
