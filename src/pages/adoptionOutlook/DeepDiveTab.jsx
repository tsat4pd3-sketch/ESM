/* 📦 แท็บเจาะปัญหา 1 กะ (DeepDiveTab) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { rint, pick } from '../../utils/seededRandom';
import { groupLean } from '../../utils/oee';
import { tr } from '../../utils/i18n';
import { Badge, cardSt } from './shared';
import { EQUIP_SYN, fourMOf } from './deepDiveData';
import { fmtNum } from './data';
import Icon from '../../components/Icon';

/* ── หน้าหลัก ─────────────────────────────────────────────────────────────────────────── */
/* ── 🔬 เจาะปัญหา 1 กะจริง ─────────────────────────────────────────────────────────────── */
const StepHead = ({ n, icon, title, sub, tone }) => (
  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
    <div style={{
      width: 28, height: 28, borderRadius: 'var(--r-pill)', flexShrink: 0, display: 'grid', placeItems: 'center',
      background: tone || 'var(--accent)', color: tone ? '#08120a' : 'var(--accent-ink)', fontWeight: 800, fontSize: 13,
    }}>{n}</div>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}><Icon glyph={icon} size="1em" /> {title}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, lineHeight: 1.55 }}>{sub}</div>}
    </div>
  </div>
);

/* แถบ A/P/Q — ตัวที่ต่ำสุดคือตัวฉุด ต้องเห็นทันทีว่าควรไปแก้ฝั่งไหน */
const ApqBar = ({ label, val, hint, worst }) => {
  const v = val == null ? null : +val;
  const col = v == null ? 'var(--muted)' : v >= 85 ? '#22c55e' : v >= 60 ? '#f59e0b' : '#ef4444';
  return (
    <div style={{
      background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px',
      border: worst ? '1px solid var(--red)' : '1px solid var(--border)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700 }}>{label}</span>
        <span style={{ fontSize: 17, fontWeight: 800, color: col }}>{v == null ? '—' : `${v.toFixed(0)}%`}</span>
      </div>
      <div style={{ height: 5, background: 'var(--bg2)', borderRadius: 'var(--r-pill)', overflow: 'hidden', margin: '5px 0 4px' }}>
        <div style={{ width: `${v == null ? 0 : Math.max(0, Math.min(100, v))}%`, height: '100%', background: col }} />
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>{hint}</div>
      {worst && <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--red)', marginTop: 3 }}>{tr('◀ ตัวฉุดหลักของกะนี้')}</div>}
    </div>
  );
};

export function DeepDiveTab({ dd, err, demoOn, navigate, isMobile }) {
  if (err) return <div style={{ ...cardSt, borderLeft: '4px solid var(--red)', fontSize: 13 }}>{tr('โหลดข้อมูลกะไม่สำเร็จ:')} {err}</div>;
  if (!dd) return <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังหากะที่ควรเอามาเจาะ…')}</div>;
  if (dd.empty) return (
    <div style={{ ...cardSt, fontSize: 13, lineHeight: 1.7 }}>
      {tr("ยังไม่มีกะที่ปิดแล้วในช่วง")} {dd.from} – {dd.to} {tr("จึงยังไม่มีอะไรให้เจาะ")}
      <div style={{ color: 'var(--muted)', marginTop: 4 }}>{tr('แท็บนี้จะมีข้อมูลเองเมื่อมีการปิดกะพร้อมค่า OEE')}</div>
    </div>
  );

  const S = dd.sess;
  const seed = `${S.id}`;
  const D = { n: (s, lo, hi) => rint(`${seed}|${s}`, lo, hi), p: (s, arr) => pick(arr, `${seed}|${s}`, arr[0]) };

  /* ── ชั้น 1: กะนี้เสียหายเท่าไหร่ ── */
  const apq = [
    { k: 'A', v: S.oee_a, label: 'A · เดินเครื่องได้', hint: 'เวลาที่ตั้งใจเดิน เดินจริงกี่ %' },
    { k: 'P', v: S.oee_p, label: 'P · ความเร็ว', hint: 'เดินแล้วเร็วตามมาตรฐานมั้ย' },
    { k: 'Q', v: S.oee_q, label: 'Q · ของดี', hint: 'ที่ผลิตออกมา เป็นของดีกี่ %' },
  ];
  const worstK = apq.filter(x => x.v != null).sort((a, b) => +a.v - +b.v)[0]?.k;

  const tgt = dd.orders.reduce((a, o) => a + (+o.qty_target || +o.qty || 0), 0);
  const act = dd.orders.reduce((a, o) => a + (o.status === 'confirmed' ? (+o.qty_ok || +o.qty || 0) : (+o.qty_actual || 0)), 0);
  const ct = dd.orders.find(o => o.prod?.cycle_time_sec)?.prod?.cycle_time_sec || null;

  /* ── ชั้น 2: เสียไปกับ 4M ตัวไหน ── */
  const dtUnplanned = dd.dt.filter(d => d.category !== 'planned');
  const dtPlanned = dd.dt.filter(d => d.category === 'planned');
  const dtMinAll = dd.dt.reduce((a, d) => a + d.min, 0);
  const ngTotal = dd.def.reduce((a, f) => a + f.qty, 0);

  /* จัดกลุ่มด้วย 6 Big Losses จาก **master ที่หัวหน้าตั้งเอง** (dr_downtime_types.six_big_loss)
     ไม่ใช่การเดาจากข้อความ → ตรงกว่า และผูกกับ A/P/Q ได้ตรงตัว
     ใช้ groupLean() จาก utils/oee.js — ห้ามเขียนตัวจัดกลุ่มเอง */
  const lean = groupLean({
    axis: 'six_big_loss', downtimes: dd.rawDt, defects: dd.rawDef,
    ctSecFn: () => ct, includePlanned: true,
  });
  const known = lean.filter(g => g.meta);
  const unknownLoss = lean.find(g => !g.meta) || null;
  /* เวลาที่อธิบาย A ได้ = breakdown + setup — ใช้เชื่อมกลับชั้น 1 ให้เห็นว่าทำไม A ถึงตก */
  const minOf = (k) => (lean.find(g => g.key === k)?.min) || 0;
  const aMin = minOf('breakdown') + minOf('setup');

  /* 4M ยังใช้อยู่ แต่เฉพาะ "หาสาเหตุฝั่งคุณภาพ" (ดูชั้นของเสีย) ไม่ใช่จัดประเภทเวลา */
  const byM = {};
  dd.dt.forEach(d => { const k = fourMOf(d); if (k) (byM[k] ||= []).push(d); });

  /* เครื่องที่ "เสีย" ซ้ำในกะเดียว = สัญญาณว่าเป็นเรื่องสภาพเครื่อง ไม่ใช่อุบัติเหตุรายครั้ง
     ⚠️ นับเฉพาะแถวที่เป็น Machine จริงๆ — ถ้านับ unplanned ทั้งหมด "รอ Material" จะถูกเหมาว่าเครื่องเสียด้วย */
  const machRows = byM.machine || [];
  const machCount = {};
  machRows.forEach(d => { if (d.machine_no) machCount[d.machine_no] = (machCount[d.machine_no] || 0) + 1; });
  const topFails = [...dtUnplanned].sort((a, b) => b.min - a.min).slice(0, 3);
  const topDef = [...dd.def].sort((a, b) => b.qty - a.qty)[0] || null;

  /* ของเสีย ↔ เครื่องที่เสีย: ข้อความพูดถึงอุปกรณ์ตัวเดียวกันมั้ย
     (เจอบ่อยว่า A-loss กับ Q-loss มาจากต้นเหตุเดียวกัน แต่ถูกบันทึกแยกคนละที่จนไม่มีใครเห็น) */
  const machTxt = machRows.map(r => `${r.dt_type || ''} ${r.description || ''}`.toLowerCase()).join(' ');
  const machEquip = EQUIP_SYN.filter(g => g.w.some(w => machTxt.includes(w)));
  const linkedDefs = dd.def.map(f => {
    const t = `${f.def_type || ''} ${f.description || ''}`.toLowerCase();
    const g = machEquip.find(g => g.w.some(w => t.includes(w)));
    return g ? { f, equip: tr(g.name) } : null;
  }).filter(Boolean);

  const shiftTh = S.shift === 'night' ? tr("กะดึก") : tr("กะเช้า");
  const gcol = (n) => ({ display: 'grid', gap: 10, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : `repeat(${n}, 1fr)` });

  /* ── ชั้น 3: เอกสารออกแบบของ "พาร์ทนี้" — มีชุดแล้วหรือยัง ── */
  const peSet = dd.pe.set;
  const peReady = !!peSet && (dd.pe.fmea || 0) > 0;
  const peLink = peSet ? `/pe-docs?set=${peSet.id}&tab=fmea` : '/pe-docs';
  const DOCS = [
    {
      icon: '📄', name: 'Process Flow (PFC)', n: dd.pe.proc,
      q: 'ขั้นตอนที่เกิดปัญหา อยู่ในผังกระบวนการมั้ย · เครื่องตัวนี้อยู่ OP ไหน',
      demo: () => ({
        verdict: 'ok', head: `${tr("อยู่ในผัง")} — OP${D.n('op', 20, 60)} ${D.p('pn', ['ขึ้นรูป Hydroform', tr("เชื่อมประกอบ"), 'เจาะรู'])}`,
        lines: [`${tr("เครื่องที่ใช้")}: ${topFails[0]?.machine_no || S.line_name} · special characteristic: ${D.p('sc', ['SC', '—'])}`],
      }),
    },
    {
      icon: '⚠️', name: 'FMEA', n: dd.pe.fmea,
      q: 'อาการที่เกิดวันนี้ เคยถูกคาดไว้มั้ย · ถ้าเคย ทำไมยังหลุด',
      demo: () => ({
        verdict: 'warn',
        head: `2 ${tr("ใน 3 อาการเคยคาดไว้ — แต่ค่า Detection สูง (ตรวจไม่เจอจนกว่าเครื่องจะหยุด")})`,
        lines: [
          topFails[0] ? `✅ “${topFails[0].dt_type}” มีใน FMEA · S=${D.n('s1', 6, 8)} O=${D.n('o1', 3, 5)} D=${D.n('d1', 7, 9)} → RPN ${D.n('r1', 150, 280)} (เกินเกณฑ์ 100)` : null,
          topDef ? `✅ “${topDef.def_type}” มีใน FMEA · แต่ action ที่เขียนไว้ยัง “ยังไม่ดำเนินการ”` : null,
          topFails[2] ? `“${topFails[2].dt_type}” ${'—'} ไม่มีใน FMEA เลย = ต้อง revise เพิ่ม failure mode ใหม่` : null,
        ].filter(Boolean),
      }),
    },
    {
      icon: '🛡️', name: 'Control Plan', n: dd.pe.cp,
      q: 'มีอะไรดักไว้ · ความถี่พอมั้ย · เกิดแล้วให้ทำอะไร (reaction plan)',
      demo: () => ({
        verdict: 'bad',
        head: `control ${tr("ที่เขียนไว้ “ตรวจด้วยสายตาทุก")} ${D.n('f1', 50, 200)} ${tr("ชิ้น” — ดักอาการนี้ไม่ทัน")}`,
        lines: [
          `${tr("หน้างานจริงกะนี้: หยุดรอ")} QA ${dtPlanned.length} ${tr("ครั้ง รวม")} ${fmtNum(dtPlanned.reduce((a, d) => a + d.min, 0))} ${tr("นาที = ตรวจถี่กว่าที่ CP เขียน")}`,
          `reaction plan ${tr("ปัจจุบัน: “แจ้งหัวหน้า” — ไม่ได้ระบุว่าต้องกันของที่ผลิตไปแล้วกี่ชิ้น")}`,
        ],
      }),
    },
  ];

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* ── กะที่ถูกเลือก ── */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--red)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              {S.line_name} · {S.work_date} · {shiftTh}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3, lineHeight: 1.6 }}>
              {tr("กะที่")} <b>{tr('OEE ต่ำสุดและมีเนื้อให้เจาะ')}</b> {tr('ในช่วง')} {dd.from} – {dd.to} —
              {tr("ระบบเลือกให้เองทุกครั้งที่เปิดหน้า ไม่ได้ล็อกไว้")}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Badge tone="real">{tr('วัดจริง')}</Badge>
            <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--red)', lineHeight: 1 }}>
              {S.oee == null ? '—' : `${(+S.oee).toFixed(0)}%`}
            </div>
          </div>
        </div>
      </div>

      {/* ── ชั้น 1 ── */}
      <div style={cardSt}>
        <StepHead n="1" icon="📉" title={tr('กะนี้เสียหายไปเท่าไหร่')}
          sub={tr('OEE ตัวเดียวบอกแค่ว่าแย่ — ต้องแตกเป็น A/P/Q ก่อนถึงจะรู้ว่าไปแก้ฝั่งไหน')} />
        <div style={gcol(3)}>
          {apq.map(x => <ApqBar key={x.k} label={tr(x.label)} val={x.v} hint={tr(x.hint)} worst={x.k === worstK} />)}
        </div>
        <div style={{ ...gcol(3), marginTop: 10 }}>
          {[
            { l: 'เป้าจากใบผลิต', v: tgt ? `${fmtNum(tgt)} ${tr("ชิ้น")}` : '—' },
            { l: 'ทำได้จริง', v: `${fmtNum(act || S.actual_qty)} ${tr("ชิ้น")}`, c: tgt && act < tgt ? 'var(--red)' : undefined },
            { l: 'เวลาหยุดรวม', v: `${fmtNum(dtMinAll)} ${tr("นาที")}`, s: `${tr("นอกแผน")} ${fmtNum(dtUnplanned.reduce((a, d) => a + d.min, 0))} · ${tr("ตามแผน")} ${fmtNum(dtPlanned.reduce((a, d) => a + d.min, 0))}` },
          ].map((x, i) => (
            <div key={i} style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '9px 11px' }}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{x.l}</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: x.c }}>{x.v}</div>
              {x.s && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{x.s}</div>}
            </div>
          ))}
        </div>
        {tgt > 0 && act < tgt && (
          <div style={{ marginTop: 9, fontSize: 12.5, lineHeight: 1.6 }}>
            {tr("ขาดเป้า")} <b style={{ color: 'var(--red)' }}>{fmtNum(tgt - act)} {tr('ชิ้น')}</b>
            {ct ? <> {tr('· ที่ CT')} {ct} {tr("วิ/ชิ้น = เวลาที่หายไปราว")} <b>{fmtNum((tgt - act) * ct / 60)} {tr('นาที')}</b></> : null}
          </div>
        )}
      </div>

      {/* ── ชั้น 2 ── */}
      <div style={cardSt}>
        <StepHead n="2" icon="🧩" title={tr('เวลาที่หายไป เป็นความสูญเสียประเภทไหน')} tone="var(--amber)"
          sub={tr('6 Big Losses (TPM) — แกนที่ออกแบบมาสำหรับ “เวลาที่หายไป” โดยเฉพาะ และผูกกลับไปที่ A/P/Q ได้ตรงตัว')} />

        <div style={{
          fontSize: 11.5, lineHeight: 1.6, color: 'var(--text2)', background: 'var(--bg3)',
          borderRadius: 'var(--r-md)', padding: '8px 10px', marginBottom: 10,
        }}>
          ✅ {tr("จัดกลุ่มจาก")}<b>{tr('ค่าที่หัวหน้าตั้งไว้เองใน master')}</b> ({tr("ประเภท")} Downtime → 6 Big Losses)
          <b> {tr('ไม่ใช่การเดาจากข้อความ')}</b> — {tr("แก้การจัดหมวดได้ที่ Daily Report → ตั้งค่า")}
        </div>

        <div style={gcol(isMobile ? 1 : 2)}>
          {known.map(g => (
            <div key={g.key} style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '10px 11px', borderLeft: `3px solid ${g.meta.color}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800 }}><Icon glyph={g.meta.icon} size="1em" /> {tr(g.meta.label)}</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: g.meta.color }}>
                  {g.min > 0 ? `${fmtNum(g.min)} ${tr("นาที")}` : `${fmtNum(g.qty)} ${tr("ชิ้น")}`}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '3px 0 6px', flexWrap: 'wrap' }}>
                <span style={{
                  fontSize: 11, fontWeight: 800, color: '#08120a', background: g.meta.color,
                  borderRadius: 'var(--r-xs)', padding: '1px 7px',
                }}>{tr('ทำให้')} {g.meta.oee} {tr('ตก')}</span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {g.count} {tr('รายการ')}{dtMinAll && g.min ? ` · ${Math.round(g.min / dtMinAll * 100)}% ${tr("ของเวลาหยุด")}` : ''}
                </span>
              </div>
              <div style={{ display: 'grid', gap: 3 }}>
                {g.types.slice(0, 4).map((t, i) => (
                  <div key={i} style={{ fontSize: 11.5, lineHeight: 1.5, display: 'flex', gap: 6 }}>
                    <span style={{ color: g.meta.color, fontWeight: 700, minWidth: 50 }}>
                      {t.min > 0 ? `${fmtNum(t.min)} ${tr("น.")}` : `${fmtNum(t.qty)} ${tr("ชิ้น")}`}
                    </span>
                    <span style={{ minWidth: 0 }}>{t.name}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 7, lineHeight: 1.55, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                {tr("แนวทางแก้")}: {g.meta.fix}
              </div>
            </div>
          ))}
        </div>

        {/* ยังไม่จัดหมวด — ห้ามซ่อน ถ้าก้อนนี้ใหญ่ แปลว่าภาพข้างบนยังไม่ครบ */}
        {unknownLoss && (
          <div style={{
            marginTop: 9, fontSize: 11.5, lineHeight: 1.6, background: 'var(--bg3-surf)',
            border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)', padding: '8px 10px', color: 'var(--muted)',
          }}>
            ⚪ <b style={{ color: 'var(--text2)' }}>{tr('ยังไม่จัดหมวด')} {fmtNum(unknownLoss.min)} {tr('นาที')}</b> ({unknownLoss.count} {tr('รายการ:')}{' '}
            {unknownLoss.types.map(t => `“${t.name}”`).join(' · ')}) —
            {tr("ไปติ๊ก 6 Big Losses ให้ประเภทนี้ที่ ตั้งค่า แล้วภาพข้างบนจะครบขึ้นเอง")}
          </div>
        )}

        {/* เชื่อมกลับชั้น 1 — นี่คือประโยชน์ที่ 4M ให้ไม่ได้ */}
        {aMin > 0 && (
          <div style={{
            marginTop: 9, fontSize: 12.5, lineHeight: 1.6, background: 'rgba(245,154,63,.09)',
            border: '1px solid var(--accent2)', borderRadius: 'var(--r-md)', padding: '8px 10px',
          }}>
            <Icon glyph="🔗" size="1em" /> <b>{tr('ต่อกลับชั้นที่ 1 ได้ทันที')}</b> — A {tr("ที่ตกไป อธิบายได้ด้วยเครื่องเสีย + ตั้งเครื่อง รวม")} <b>{fmtNum(aMin)} {tr('นาที')}</b> · {tr("ส่วน P กับ Q มีก้อนของตัวเองแยกกันชัดเจน")}
          </div>
        )}

        {/* จุดที่ข้อมูลจริงมักผูกกันเอง — เครื่องเดียวเสียซ้ำ */}
        {Object.entries(machCount).filter(([, n]) => n >= 2).map(([m, n]) => (
          <div key={m} style={{
            marginTop: 9, fontSize: 12.5, lineHeight: 1.6, background: 'var(--red-dim)',
            border: '1px solid var(--red)', borderRadius: 'var(--r-md)', padding: '8px 10px',
          }}>
            <Icon glyph="🔎" size="1em" /> <b>{m} {tr('เสีย')} {n} {tr('ครั้งในกะเดียว')}</b> {tr('— คนละอาการกัน (')}{machRows.filter(d => d.machine_no === m).map(d => d.description?.trim() || d.dt_type).join(' / ')})
            <div style={{ color: 'var(--muted)', marginTop: 3 }}>
              {tr("เสียหลายจุดในกะเดียว = มักเป็นเรื่องสภาพเครื่องโดยรวม ไม่ใช่อุบัติเหตุรายครั้ง — นี่คือจุดที่ควรถามต่อว่า “เคยคาดไว้ใน FMEA มั้ย")}”
            </div>
          </div>
        ))}

      </div>

      {/* ── ชั้นคุณภาพ: 4M เป็นแกน "หาสาเหตุ" ไม่ใช่แกนจัดประเภทเวลา ── */}
      <div style={cardSt}>
        <StepHead n="3" icon="🚫" title={tr('ฝั่งคุณภาพ — ของเสียเกิดจากอะไร (4M)')} tone="#ec4899"
          sub={tr('4M คือแกนหาสาเหตุของปัญหาคุณภาพ (คน/เครื่อง/วิธี/วัสดุ) — คนละงานกับ 6 Big Losses ที่ใช้จัดประเภทเวลาที่หาย')} />

        {dd.def.length > 0 ? (
          <div style={{ display: 'grid', gap: 5 }}>
            {dd.def.map((f, i) => (
              <div key={i} style={{
                background: 'var(--bg3)', borderLeft: '3px solid #ec4899', borderRadius: 'var(--r-md)',
                padding: '8px 11px', fontSize: 12.5, lineHeight: 1.55,
              }}>
                <b style={{ color: '#ec4899' }}>{fmtNum(f.qty)} {tr('ชิ้น')}</b> · {f.def_type}
                {f.description ? <span style={{ color: 'var(--text2)' }}> — “{f.description.trim()}”</span> : null}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{tr('กะนี้ไม่มีการบันทึกของเสีย')}</div>
        )}

        {/* A-loss กับ Q-loss ชี้ไปที่อุปกรณ์ตัวเดียวกัน — Machine ใน 4M */}
        {linkedDefs.map(({ f, equip }, i) => (
          <div key={i} style={{
            marginTop: 9, fontSize: 12.5, lineHeight: 1.6, background: 'rgba(236,72,153,0.08)',
            border: '1px solid #ec4899', borderRadius: 'var(--r-md)', padding: '8px 10px',
          }}>
            <Icon glyph="🔗" size="1em" /> <b>{tr('4M · Machine — เวลาที่หาย กับ ของเสีย ชี้ไปที่ “')}{equip}{tr('” ตัวเดียวกัน')}</b>
            <div style={{ marginTop: 3 }}>
              {tr("ฝั่งเครื่องหยุด")}: “{machRows.map(r => r.description?.trim()).filter(Boolean)[0] || machRows[0]?.dt_type}” ·
              {tr("ฝั่งของเสีย")}: “{(f.description || f.def_type || '').trim()}” ({fmtNum(f.qty)} {tr("ชิ้น")})
            </div>
            <div style={{ color: 'var(--muted)', marginTop: 3 }}>
              {tr("จับคู่จาก")}<b>{tr('ข้อความที่พนักงานพิมพ์')}</b> {tr("ไม่ใช่ความสัมพันธ์ที่ระบบยืนยัน — แต่ถ้าจริง แปลว่า A กับ Q ของกะนี้มี")}<b>{tr('ต้นเหตุเดียวกัน')}</b> {tr("แก้จุดเดียวได้ทั้งสองฝั่ง")}
            </div>
          </div>
        ))}

        {/* 4M ที่ "เปลี่ยนวันนั้น" — Changing Point คือ 4M ตัวจริงที่โรงงานใช้ */}
        <div style={{ marginTop: 11 }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 5 }}>{tr('4M ที่เปลี่ยนในวันนั้น (Changing Point)')}</div>
          {dd.fourM.length > 0 ? (
            <div style={{ display: 'grid', gap: 4 }}>
              {dd.fourM.slice(0, 6).map((m, i) => (
                <div key={i} style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text2)' }}>
                  <b style={{ color: 'var(--text)' }}>{m.category}</b> — {m.description}
                  <span style={{ color: 'var(--muted)' }}> · {m.status === 'approved' ? tr("อนุมัติแล้ว") : m.status}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              {tr("ไม่มีการบันทึก 4M ของไลน์นี้ในวันนั้น")} — <b>{tr('ไม่ได้แปลว่าไม่มีอะไรเปลี่ยน')}</b> {tr("อาจแปลว่ายังไม่ได้ลงบันทึก")}
            </div>
          )}
        </div>
      </div>

      {/* ── ชั้น 4 ── */}
      <div style={cardSt}>
        <StepHead n="4" icon="📐" title={tr('ย้อนกลับไปถามเอกสารออกแบบ — เคยคาดไว้มั้ย')} tone="var(--blue)"
          sub={tr('รู้ว่าเกิดอะไรแล้ว คำถามถัดไปคือ ตอนออกแบบกระบวนการ เราเคยคาดอาการนี้ไว้หรือเปล่า และที่ดักไว้มันพอมั้ย')} />

        {/* สถานะเอกสารของพาร์ทนี้ — แยก "ยังไม่มีของพาร์ทนี้" ออกจาก "ทั้งระบบยังไม่มีอะไรเลย" */}
        {peSet ? (
          <div style={{
            ...cardSt, background: 'var(--bg3)', borderLeft: '4px solid var(--green)', marginBottom: 10, fontSize: 12.5, lineHeight: 1.7,
          }}>
            <b style={{ color: 'var(--green)' }}>{tr('พาร์ทนี้มีชุดเอกสารแล้ว')}</b> — {peSet.part_no}
            {peSet.part_name ? ` · ${peSet.part_name}` : ''} ({peSet.line_name || '—'})
            <button onClick={() => navigate(peLink)} style={{
              marginLeft: 8, fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-md)',
              cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none',
            }}>{tr('เปิดดู →')}</button>
          </div>
        ) : !demoOn && (
          <div style={{
            ...cardSt, background: 'var(--bg3)', borderLeft: '4px solid var(--amber)', marginBottom: 10, fontSize: 12.5, lineHeight: 1.7,
          }}>
            <b style={{ color: 'var(--amber)' }}>{tr('พาร์ทที่ผลิตในกะนี้ยังไม่มีชุดเอกสาร')}</b> — {tr("จึงยังย้อนกลับไปถามไม่ได้ว่า อาการที่เกิดวันนี้")} <b>{tr('เคยถูกคาดไว้ตอนออกแบบกระบวนการหรือเปล่า')}</b>
            <div style={{ marginTop: 6, color: 'var(--muted)' }}>
              {tr("โมดูล")} Flow / PFMEA / Control Plan <b>{tr('มีหน้าจอให้กรอกแล้ว')}</b> {tr('และตอนนี้ลงไปแล้ว')} {fmtNum(dd.pe.totalSets)} {tr("พาร์ท — ยังไม่ครอบคลุมพาร์ทนี้ · ตราบใดที่ยังไม่ลง เราจะ")}<b>{tr('วัดความสูญเสียได้ละเอียด แต่เทียบกลับไปที่เจตนาการออกแบบไม่ได้')}</b>
              {tr("คือตอบไม่ได้ว่า “เคยรู้อยู่แล้วแต่ปล่อย” หรือ “ไม่เคยคิดถึงเลย")}”
            </div>
            <button onClick={() => navigate('/pe-docs')} style={{
              marginTop: 8, fontSize: 11.5, fontWeight: 700, padding: '5px 12px', borderRadius: 'var(--r-md)',
              cursor: 'pointer', background: 'var(--bg2-surf)', color: 'var(--text)', border: '1px solid var(--border2)',
            }}>{tr('ไปลงเอกสารพาร์ทนี้')}</button>
          </div>
        )}

        <div style={gcol(3)}>
          {DOCS.map(d => {
            const has = (d.n || 0) > 0;
            const sim = !has && demoOn ? d.demo() : null;
            const vc = sim ? (sim.verdict === 'ok' ? '#22c55e' : sim.verdict === 'warn' ? '#f59e0b' : '#ef4444') : null;
            return (
              <div key={d.name} style={{
                background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '10px 11px',
                border: sim ? '1px dashed var(--blue)' : '1px solid var(--border)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}><Icon glyph={d.icon} size="1em" /> {d.name}</span>
                  {d.n == null ? <Badge>{tr('โหลดไม่ได้')}</Badge>
                    : has ? <Badge tone="real">{fmtNum(d.n)} {tr('แถว')}</Badge>
                      : sim ? <Badge tone="sim">{<><Icon glyph="🧪" size="1em" /> {tr('จำลอง')}</>}</Badge> : <Badge tone="guess">{tr('0 แถว')}</Badge>}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', margin: '5px 0 7px', lineHeight: 1.55 }}>{tr(d.q)}</div>

                {sim ? (
                  <>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: vc, lineHeight: 1.55 }}>{sim.head}</div>
                    <div style={{ display: 'grid', gap: 3, marginTop: 5 }}>
                      {sim.lines.map((l, i) => (
                        <div key={i} style={{ fontSize: 11.5, lineHeight: 1.55, color: 'var(--text2)' }}>{l}</div>
                      ))}
                    </div>
                  </>
                ) : has ? (
                  <button onClick={() => navigate(peLink)} style={{
                    fontSize: 12, color: 'var(--accent)', background: 'none', border: 'none',
                    padding: 0, cursor: 'pointer', textAlign: 'left', fontWeight: 700,
                  }}>{tr('เปิดดูรายตัวของพาร์ทนี้ →')}</button>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {peSet ? tr("ชุดนี้ยังไม่ได้ลงหัวข้อนี้") : tr("พาร์ทนี้ยังไม่มีเอกสาร")} — {tr("ตอบคำถามนี้ไม่ได้")}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {demoOn && !peReady && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
            {tr("ทั้ง 3 การ์ดข้างบนเป็น")}<b>{tr('ตัวอย่างคำตอบ')}</b> — {tr("ชื่อเครื่อง/อาการ/ประเภทของเสีย เป็นของจริงจากกะนี้ แต่ค่า S-O-D · RPN · ความถี่ใน Control Plan เป็น")}<b>{tr('ตัวเลขสมมติ')}</b>
          </div>
        )}
      </div>

      {/* ── ชั้น 4 ── */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--accent)' }}>
        <StepHead n="5" icon="🎯" title={tr('สรุป — กะนี้บอกอะไร และต้องไปทำอะไรต่อ')} />
        <div style={{ display: 'grid', gap: 7, fontSize: 12.5, lineHeight: 1.65 }}>
          <div>
            <b>{tr('ตัวฉุดหลัก:')}</b> {worstK ? `${worstK} (${(+apq.find(a => a.k === worstK).v).toFixed(0)}%)` : '—'}
            {known[0] ? <> {tr('· ความสูญเสียหลักคือ')} <b><Icon glyph={known[0].meta.icon} size="1em" /> {tr(known[0].meta.label)}</b> ({fmtNum(known[0].min)} {tr("นาที")})</> : null}
          </div>
          {ngTotal > 0 && <div><b>{tr('ฝั่งคุณภาพ:')}</b> {tr('ของเสีย')} {fmtNum(ngTotal)} {tr('ชิ้น —')} {dd.def.map(f => f.def_type).join(' · ')}</div>}
          <div style={{ color: 'var(--muted)' }}>
            {tr("ทั้งหมดข้างบนนี้ระบบ")}<b>{tr('ตอบได้แล้ววันนี้')}</b> {tr("จากข้อมูลที่หน้างานกรอกเองทุกกะ")}
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 7 }}>
            <b>{tr('ที่ยังตอบไม่ได้')}</b> {tr("คือชั้น 3 — ต้องมี 2 อย่าง")}:
            <div style={{ marginTop: 4, display: 'grid', gap: 3, color: 'var(--text2)' }}>
              <div>{tr('① เพิ่ม')}<b>{tr('ช่อง 4M ที่ประเภท Downtime')}</b> {tr('เพื่อเลิกเดาจากข้อความ (แก้ที่ Daily Report → ตั้งค่า)')}</div>
              <div>
                ② {tr("ลง")}<b>{tr('เอกสาร Flow / PFMEA / Control Plan')}</b> {tr("ให้ครอบคลุมพาร์ทที่ผลิตจริง — หน้าจอมีแล้วที่")} <b>/pe-docs</b> {tr('ตอนนี้ลงไป')} {fmtNum(dd.pe.totalSets)} {tr("พาร์ท")}
                {peSet ? tr(" (รวมพาร์ทของกะนี้แล้ว)") : tr(" แต่ยังไม่มีพาร์ทของกะนี้")}
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 11 }}>
          {[
            { l: 'เปิดกะนี้ใน Daily Report', to: '/daily-report' },
            { l: 'ดู OEE ย้อนหลังไลน์นี้', to: '/oee-analytics' },
            { l: 'วิเคราะห์สาเหตุ (Lean)', to: '/oee-analytics?tab=insight' },
            { l: 'Flow / PFMEA / Control Plan', to: peLink },
            { l: 'ใบแจ้งซ่อม', to: '/mtn-repair' },
          ].map(b => (
            <button key={b.to} onClick={() => navigate(b.to)} style={{
              fontSize: 12, fontWeight: 700, padding: '7px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer',
              background: 'var(--bg3-surf)', color: 'var(--text)', border: '1px solid var(--border2)',
            }}>{b.l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
