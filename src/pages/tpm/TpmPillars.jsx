/* ══ 🏛️ TPM — ภาพรวม 8 เสาหลัก + เจาะลึกรายเสา (/tpm?tab=overview · ?tab=pillar&p=<เสา>) · 2026-12-09 ══
   คำสั่ง user: "หน้าหลักควรเป็นการ์ด 8 เสาหลัก" + "เจาะลึกแต่ละเสาว่ามีกี่ step ขาดอะไรบ้าง"
   🔴 เสา/ขั้น/สถานะ มาจาก `utils/tpmPillars.js` ที่เดียว · ตัวนับจาก `lib/tpmLoad.js` — หน้านี้แค่วาด
   🔴 สีการ์ด = "ระบบรองรับขั้นของเสานี้แค่ไหน" ไม่ใช่ผลเทียบเป้า (TPM ยังไม่มีเป้าในระบบ) — จอต้องเขียนบอก
   🔴 อ่านไม่ได้ = เทา + เขียนเหตุผล · ไม่รู้ = "—" ห้ามโชว์ 0 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import KpiTile from '../../components/KpiTile';
import NoticeBar from '../../components/NoticeBar';
import Icon from '../../components/Icon';
import useIsMobile from '../../utils/useIsMobile';
import { loadTpmSignals } from '../../lib/tpmLoad';
import {
  PILLARS, STEP_STATE, STEP_STATE_ORDER, pillarByKey, pillarSummary, pillarHead,
  amStepDistribution, AM_STEP_MAX,
} from '../../utils/tpmPillars';
import { toneVar, toneDim, toneLine } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';

const panel = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', background: 'var(--card-surf)', padding: 16 };
const muted = { fontSize: 12, color: 'var(--muted)' };
const grid = (min) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 12, alignContent: 'start' });

/** โหลดตัวนับครั้งเดียวต่อการเข้าหน้า (ไม่ใช่จอสด — ตัวนับเป็นรายวัน/รายเดือน) · ล้ม = คงค่าเดิม */
export function useTpmSignals(enabled) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);
  const reload = useCallback(async () => {
    const id = ++req.current;
    setLoading(true);
    try {
      const d = await loadTpmSignals();
      if (id === req.current) { setData(d); setError(''); }
    } catch (e) {
      if (id === req.current) setError(e?.message || String(e));
    } finally { if (id === req.current) setLoading(false); }
  }, []);
  const started = useRef(false);
  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    reload();
  }, [enabled, reload]);
  useEffect(() => () => { req.current += 1; }, []);   // ออกจากหน้า = ทิ้งผลที่ตามมาทีหลัง
  return { data, loading, error, reload };
}

function Chip({ tone = 'none', children, title }) {
  return (
    <span title={title} style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)',
      whiteSpace: 'nowrap', color: toneVar(tone), background: toneDim(tone), border: `1px solid ${toneLine(tone)}` }}>{children}</span>
  );
}

/** แถบขั้น — 1 ช่อง = 1 ขั้น สีตามสถานะ (อ่านได้ว่า "ขาดตรงไหน" โดยไม่ต้องเปิดดู) */
function StepStrip({ steps }) {
  return (
    <div style={{ display: 'flex', gap: 3 }} aria-hidden="true">
      {steps.map(s => (
        <span key={s.n} title={`${tr('ขั้น')} ${s.n} · ${tr(s.label)} — ${tr(STEP_STATE[s.state].short)}`}
          style={{ flex: 1, height: 8, borderRadius: 'var(--r-xs)', background: s.state === 'unknown' ? 'var(--bg3)' : toneVar(STEP_STATE[s.state].tone) }} />
      ))}
    </div>
  );
}

function LoadNotice({ t }) {
  if (t.error) return <NoticeBar tone="bad">{tr('โหลดตัวนับ TPM ไม่สำเร็จ')}: {t.error}</NoticeBar>;
  if (!t.data) return <div style={muted}>{tr('กำลังโหลดตัวนับของ 8 เสา…')}</div>;
  if (t.data.errors?.length) {
    return (
      <NoticeBar tone="warn" action={{ label: tr('โหลดใหม่'), onClick: t.reload }}>
        <b>{tr('อ่านข้อมูลไม่ได้')} {t.data.errors.length} {tr('รายการ')}</b> — {tr('ขั้นที่เกี่ยวข้องขึ้นสีเทา "อ่านไม่ได้" (ไม่นับว่าไม่มีข้อมูล)')}
        <div style={{ ...muted, marginTop: 4 }}>{t.data.errors.slice(0, 4).join(' · ')}{t.data.errors.length > 4 ? ' …' : ''}</div>
      </NoticeBar>
    );
  }
  return null;
}

/* ══ ภาพรวม 8 เสา ══════════════════════════════════════════════════════ */
export function TpmOverview({ data: t, onPillar }) {
  const d = t.data;
  const sums = PILLARS.map(p => ({ p, sum: pillarSummary(p, d?.signals), head: pillarHead(p.key, d || {}) }));
  const stepsTotal = sums.reduce((a, x) => a + x.sum.total, 0);
  const stepsOk = sums.reduce((a, x) => a + x.sum.count.ok, 0);
  const stepsMissing = sums.reduce((a, x) => a + x.sum.count.missing, 0);
  const stepsEmpty = sums.reduce((a, x) => a + x.sum.count.empty + x.sum.count.thin, 0);
  const am = d?.head?.am;
  return (
    <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
      <LoadNotice t={t} />
      <div style={grid(190)}>
        <KpiTile hero label={tr('ขั้นที่ระบบรองรับแล้ว')} value={d ? `${stepsOk} / ${stepsTotal}` : null}
          note={d ? `${tr('ยังไม่มีที่เก็บ')} ${stepsMissing} · ${tr('มีที่เก็บแต่ข้อมูลน้อย/ยังไม่ใช้')} ${stepsEmpty}` : ''}
          tone={d ? (stepsMissing ? 'bad' : stepsEmpty ? 'warn' : 'ok') : undefined} />
        <KpiTile label={tr('AM ตรวจแล้ว กะนี้')} value={am?.pct == null ? null : Math.round(am.pct)} unit="%"
          note={am == null ? tr('อ่านบอร์ด AM ไม่ได้') : am.total ? `${am.checked}/${am.total} ${tr('เครื่อง')}` : tr('ยังไม่มีไลน์ที่เปิดกะ')} />
        <KpiTile label={tr('F-Tag ค้าง')} value={d?.head?.ftagOpen ?? null} unit={tr('ใบ')} note={tr('แท็กที่ยังไม่ปิด (รวมที่อยู่ในใบซ่อม)')} />
        <KpiTile label={tr('ใบซ่อมค้าง')} value={d?.head?.moOpen ?? null} unit={tr('ใบ')} note={tr('ใบ MO ที่ยังไม่ปิด')} />
        <KpiTile label={tr('แผน PM เลยกำหนด')} value={d?.head?.pm?.overdue ?? null} unit={tr('แผน')}
          note={d?.head?.pm ? `${tr('ไม่เคยตรวจ')} ${d.head.pm.never} · ${tr('ไม่รู้รอบ')} ${d.head.pm.no_cycle}` : ''}
          tone={d?.head?.pm?.overdue ? 'warn' : undefined} />
      </div>
      <div style={{ ...muted, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <span>{tr('สีการ์ด = ระบบรองรับขั้นของเสานั้นแล้วแค่ไหน (ไม่ใช่ผลเทียบเป้า — ยังไม่ได้ตั้งเป้า TPM ในระบบ)')}</span>
        {STEP_STATE_ORDER.map(k => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 'var(--r-xs)', background: k === 'unknown' ? 'var(--bg3)' : toneVar(STEP_STATE[k].tone), border: '1px solid var(--border)' }} />
            {tr(STEP_STATE[k].short)}
          </span>
        ))}
      </div>
      <div style={grid(290)}>
        {sums.map(({ p, sum, head }, i) => (
          <div key={p.key} style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 250, borderTop: `3px solid ${toneVar(d ? sum.tone : 'none')}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 36, height: 36, borderRadius: 'var(--r-md)', display: 'grid', placeItems: 'center', flexShrink: 0,
                background: 'var(--accent-dim)', color: 'var(--accent)' }}><Icon glyph={p.glyph} size={19} /></span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>{i + 1}. {tr(p.th)}</div>
                <div style={muted}>{p.en}</div>
              </div>
              {d && <Chip tone={sum.tone}>{tr('พร้อม')} {sum.ready}/{sum.total} {tr('ขั้น')}</Chip>}
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr(head.label)}</div>
              <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>
                {head.value == null ? <span style={{ color: 'var(--muted)' }}>—</span> : head.value.toLocaleString()}
                {head.value != null && <small style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500, marginLeft: 4 }}>{tr(head.unit)}</small>}
              </div>
              {head.note && <div style={{ ...muted, marginTop: 2 }}>{tr(head.note)}</div>}
            </div>
            {d && <StepStrip steps={sum.steps} />}
            <div style={{ display: 'grid', gap: 3 }}>
              {head.extra && <div style={{ fontSize: 12, color: 'var(--text2)' }}>· {tr(head.extra)}</div>}
              {d && (sum.count.missing + sum.count.empty) > 0 && (
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                  · {tr('ขาด')} {sum.count.missing} {tr('ขั้น')}{sum.count.empty ? ` · ${tr('ยังไม่มีใครบันทึก')} ${sum.count.empty} ${tr('ขั้น')}` : ''}
                </div>
              )}
            </div>
            <div style={{ marginTop: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="pg-btn sm" onClick={() => onPillar(p.key)}>{tr('ดูทีละขั้น')} →</button>
              <Link to={p.go.to} className="pg-btn sm" style={{ textDecoration: 'none' }}>{tr(p.go.label)}</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ══ เจาะลึกรายเสา ═════════════════════════════════════════════════════ */
export function TpmPillar({ data: t, pillarKey, onPillar }) {
  const isMobile = useIsMobile();
  const d = t.data;
  const p = pillarByKey(pillarKey) || PILLARS[0];
  const sum = pillarSummary(p, d?.signals);
  const head = pillarHead(p.key, d || {});
  const gaps = sum.steps.filter(s => s.state === 'missing' || s.state === 'empty' || s.state === 'thin');
  return (
    <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
      <LoadNotice t={t} />
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(220px, 260px) minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
        {/* รายชื่อเสา — "คุณอยู่ตรงนี้" แบบเดียวกับเมนู (พื้น accent-dim + แถบซ้าย + aria-current) */}
        <nav aria-label={tr('8 เสาหลัก')} style={{ ...panel, padding: 6, display: 'grid', gap: 2 }}>
          {PILLARS.map((x, i) => {
            const s = pillarSummary(x, d?.signals);
            const on = x.key === p.key;
            return (
              <button key={x.key} type="button" aria-current={on ? 'page' : undefined} onClick={() => onPillar(x.key)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', textAlign: 'left', cursor: 'pointer',
                  borderRadius: 'var(--r-md)', font: 'inherit', fontSize: 13, color: 'var(--text)',
                  background: on ? 'var(--accent-dim)' : 'transparent', boxShadow: on ? 'inset 3px 0 0 var(--accent)' : 'none' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: d ? toneVar(s.tone) : 'var(--bg3)' }} />
                <span style={{ flex: 1, fontWeight: on ? 700 : 500 }}>{i + 1}. {tr(x.th)}</span>
                {d && <span style={{ ...muted, fontVariantNumeric: 'tabular-nums' }}>{s.ready}/{s.total}</span>}
              </button>
            );
          })}
        </nav>

        <div style={{ display: 'grid', gap: 14, alignContent: 'start', minWidth: 0 }}>
          <div style={{ ...panel, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ width: 44, height: 44, borderRadius: 'var(--r-md)', display: 'grid', placeItems: 'center', flexShrink: 0,
              background: 'var(--accent-dim)', color: 'var(--accent)' }}><Icon glyph={p.glyph} size={22} /></span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{tr(p.th)}</div>
              <div style={muted}>{p.en} · {sum.total} {tr('ขั้น')}</div>
            </div>
            {d && STEP_STATE_ORDER.filter(k => sum.count[k]).map(k => (
              <Chip key={k} tone={STEP_STATE[k].tone}>{tr(STEP_STATE[k].short)} {sum.count[k]}</Chip>
            ))}
            <Link to={p.go.to} className="pg-btn sm" style={{ textDecoration: 'none' }}>{tr('ไปที่')} {tr(p.go.label)} →</Link>
          </div>

          <div style={grid(200)}>
            <KpiTile label={tr(head.label)} value={head.value} unit={tr(head.unit)} note={tr(head.note || '')} />
            <KpiTile label={tr('ขั้นที่ระบบรองรับแล้ว')} value={d ? `${sum.ready} / ${sum.total}` : null}
              note={d ? `${tr('ขาด')} ${sum.count.missing} · ${tr('ข้อมูลน้อย/ยังไม่ใช้')} ${sum.count.thin + sum.count.empty}` : ''}
              tone={d ? ({ good: 'ok', warn: 'warn', bad: 'bad' }[sum.tone]) : undefined} />
            {p.key === 'am' && <AmStepTile d={d} />}
          </div>

          {d && gaps.length > 0 && (
            <div style={{ ...panel, borderLeft: '3px solid var(--amber)' }}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{tr('ขาดอะไรบ้าง')} ({gaps.length} {tr('ขั้น')})</div>
              <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 13 }}>
                {gaps.map(s => (
                  <li key={s.n} value={s.n}>
                    <b>{tr(s.label)}</b> — <span style={{ color: 'var(--text2)' }}>{gapText(s)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div style={{ ...panel, padding: 0 }}>
            {sum.steps.map((s, i) => {
              const meta = STEP_STATE[s.state];
              return (
                <div key={s.n} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) auto', gap: 12, alignItems: 'start',
                  padding: '12px 16px', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <span style={{ width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14,
                    color: toneVar(meta.tone), background: toneDim(meta.tone), border: `1px solid ${toneLine(meta.tone)}` }}>{s.n}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{tr(s.label)}</div>
                    {s.hint && <div style={{ ...muted, marginTop: 2 }}>{tr(s.hint)}</div>}
                    <div style={{ fontSize: 12.5, marginTop: 6, color: 'var(--text2)' }}>{evidenceText(s, d)}</div>
                  </div>
                  <Chip tone={meta.tone} title={tr(meta.label)}>{tr(meta.short)}</Chip>
                </div>
              );
            })}
          </div>
          <div style={muted}>
            {tr('เกณฑ์ "พร้อม" = มีข้อมูลในระบบถึงจำนวนขั้นต่ำของขั้นนั้น · วัดความพร้อมของระบบ ไม่ได้วัดว่าโรงงานทำ TPM ขั้นนั้นสำเร็จ')}
          </div>
        </div>
      </div>
    </div>
  );
}

/** หลักฐานของขั้น (ข้อความเดียว) — ตัวเลขจริง + เกณฑ์ · หรือ "ขาดอะไร" */
function evidenceText(s, d) {
  if (s.state === 'missing') return `${tr('ขาด')}: ${tr(s.missing || 'ระบบยังไม่มีที่เก็บ')}`;
  const sig = s.sig;
  if (s.state === 'unknown') return d ? `${tr(sig?.label || '')}: ${tr('อ่านไม่ได้')} — ${d.signals?.[s.signal]?.error || ''}` : tr('กำลังโหลด…');
  return `${tr(sig.label)} (${tr(sig.win)}): ${s.val.toLocaleString()} ${tr(sig.unit)} · ${tr('เกณฑ์พร้อม')} ≥ ${s.min.toLocaleString()}`;
}
function gapText(s) {
  if (s.state === 'missing') return tr(s.missing || 'ระบบยังไม่มีที่เก็บ');
  if (s.state === 'empty') return `${tr('มีที่เก็บแล้ว แต่ยังไม่มีใครบันทึก')} (${tr(s.sig?.label || '')})`;
  return `${tr('มีข้อมูล')} ${s.val} ${tr(s.sig?.unit || '')} ${tr('— ต้องถึง')} ${s.min}`;
}

/** การ์ดขั้น AM เฉลี่ย + กราฟแท่งเล็ก "กี่เครื่องอยู่ขั้นไหน" (เฉพาะเสา AM) */
function AmStepTile({ d }) {
  if (!d) return <KpiTile label={tr('ขั้น AM รายเครื่อง')} value={null} />;
  if (!d.amRowsByMachine) {
    return <KpiTile label={tr('ขั้น AM รายเครื่อง')} value={null}
      note={d.amTableMissing ? tr('ยังไม่ได้ลงตาราง tpm_am_steps') : tr('อ่านผลตรวจขั้น AM ไม่ได้')} tone="warn" />;
  }
  const dist = amStepDistribution(d.amRowsByMachine);
  return (
    <KpiTile label={tr('ขั้น AM เฉลี่ย')} value={dist.avg == null ? null : Math.round(dist.avg * 10) / 10} unit={`/ ${AM_STEP_MAX}`}
      note={dist.machines ? `${dist.machines} ${tr('เครื่องที่ตรวจรับรองแล้ว')} · ${tr('ขั้น 7')}: ${dist.dist[AM_STEP_MAX]}` : tr('ยังไม่มีเครื่องที่ตรวจรับรอง — บันทึกที่แท็บ "ขั้น AM รายเครื่อง"')} />
  );
}
