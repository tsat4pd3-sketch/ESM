/* 📦 แท็บ ROI (RoiTab) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useMemo, useState, useEffect } from 'react';
import { RATE_COMPONENTS, fmtBaht } from '../../utils/costSaving';
import { rnd } from '../../utils/seededRandom';
import { tr } from '../../utils/i18n';
import { DEFAULT_CUT_PCT, DEFAULT_RATE, WINDOW_DAYS, fmtNum } from './data';
import { Badge, cardSt } from './shared';
import Icon from '../../components/Icon';

/* ── แท็บ 2: เงินที่ประหยัดได้ ──────────────────────────────────────────────────────────── */
export function RoiTab({ c, loss, rates, demoOn, day, navigate, isMobile }) {
  /* rate จริงจากระบบถ้ามี (เฉลี่ยทุก cost center) — ไม่มีค่อยให้กรอกสมมติฐาน */
  const realRate = useMemo(() => {
    if (!rates?.length) return null;
    const per = rates.map(r => RATE_COMPONENTS.reduce((a, k) => a + (Number(r[k.field]) || 0), 0)).filter(v => v > 0);
    return per.length ? per.reduce((a, b) => a + b, 0) / per.length : null;
  }, [rates]);

  const [rate, setRate] = useState(DEFAULT_RATE);
  const [cut, setCut] = useState(DEFAULT_CUT_PCT);
  useEffect(() => { if (realRate) setRate(Math.round(realRate)); }, [realRate]);

  const dtHours = loss.unplannedMin / 60;
  const dtBaht = dtHours * rate;
  const cutBaht = dtBaht * (cut / 100);
  const noNgCost = !c.partsWithCost;          // ไม่มีต้นทุน/ชิ้น = คิดเงินของเสียไม่ได้

  const Fact = ({ label, value, unit, sub }) => (
    <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '10px 12px' }}>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</div>
      <div style={{ fontSize: 23, fontWeight: 800, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
        {value}{unit && <span style={{ fontSize: 13, fontWeight: 700 }}> {unit}</span>}
      </div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 1) ข้อเท็จจริงที่วัดได้ */}
      <div style={cardSt}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 3 }}>
          <span style={{ fontSize: 14.5, fontWeight: 700 }}>{tr('① ความสูญเสียที่ระบบวัดได้แล้ว')}</span>
          <Badge tone="real">{tr('วัดจริง')}</Badge>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>
          {WINDOW_DAYS} {tr('วันล่าสุด (')}{loss.from} → {loss.to}) · {fmtNum(loss.sessWin)} {tr("กะ")}
        </div>
        <div style={{ display: 'grid', gap: 9, gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(auto-fit, minmax(min(190px,100%),1fr))', alignContent: 'start' }}>
          <Fact label={tr('เครื่องหยุด นอกแผน')} value={fmtNum(dtHours)} unit={tr("ชม.")} sub={`${fmtNum(loss.unplannedMin)} ${tr("นาที")}`} />
          <Fact label={tr('หยุดตามแผน')} value={fmtNum(loss.plannedMin / 60)} unit={tr("ชม.")} sub={tr('ไม่นับเป็นความสูญเสีย')} />
          <Fact label={tr('ของเสีย + สงสัย')} value={fmtNum(loss.ngQty)} unit={tr("ชิ้น")} sub={`${tr("จาก")} ${fmtNum(c.sessWithNg)} ${tr("กะที่มีการบันทึก")}`} />
          <Fact label={tr('ใบซ่อมที่เปิดตามมา')} value={fmtNum(c.mo)} unit={tr("ใบ")} sub={tr('ทั้งระบบตั้งแต่เริ่มใช้')} />
        </div>
      </div>

      {/* 2) สมมติฐานที่ผู้ใช้ปรับเอง — ต้องแยกให้ขาดจากข้อเท็จจริงข้างบน */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--amber)' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 14.5, fontWeight: 700 }}>{tr('② สมมติฐาน — ปรับได้')}</span>
          {realRate ? <Badge tone="real">{tr('rate จากระบบ')}</Badge> : <Badge tone="guess">{tr('ยังไม่มี rate จริงในระบบ')}</Badge>}
        </div>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : '1fr 1fr', alignContent: 'start' }}>
          <label style={{ fontSize: 12.5 }}>
            {tr('ต้นทุนเวลาเดินไลน์ (บาท/ชม.)')}
            <input type="number" min={0} value={rate} onChange={e => setRate(Math.max(0, +e.target.value || 0))}
              style={{ width: 130, marginLeft: 8, padding: '4px 8px', fontSize: 13 }} />
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
              {realRate
                ? <>{tr('ค่าเฉลี่ยจาก')} <b>cost_center_rates</b> {tr('ในระบบ (DL+OH+DP)')}</>
                : <>{tr('ยังไม่มีใครกรอก Activity Rate — ตัวเลขนี้จึงเป็น')}<b style={{ color: 'var(--amber)' }}>{tr('สมมติฐาน')}</b> ·{' '}
                  <button onClick={() => navigate('/org-setup')} style={{
                    background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                    color: 'var(--accent)', fontSize: 11.5, fontWeight: 700, textDecoration: 'underline',
                  }}>{tr('กรอกค่าจริงที่ผังองค์กร →')}</button> {tr('แล้วตัวเลขนี้จะกลายเป็นของจริงทันที')}</>}
            </div>
          </label>
          <label style={{ fontSize: 12.5 }}>
            {tr('คาดว่าจะลดเวลาหยุดได้')} <b>{cut}%</b>
            <input type="range" min={0} max={60} value={cut} onChange={e => setCut(+e.target.value)}
              style={{ width: '100%', marginTop: 6 }} />
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {tr('ระบบ')}<b>{tr('ไม่รับประกัน')}</b>{tr('ตัวเลขนี้ — เลื่อนเพื่อดูว่าถ้าลดได้เท่านี้ จะเป็นเงินเท่าไหร่')}
            </div>
          </label>
        </div>
      </div>

      {/* 3) ผลลัพธ์ */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--accent)' }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 10 }}>{tr('③ เป็นเงินเท่าไหร่')}</div>
        <div style={{ display: 'grid', gap: 9, gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'repeat(auto-fit, minmax(min(210px,100%),1fr))', alignContent: 'start' }}>
          <Fact label={`${tr("มูลค่าเวลาที่หยุดนอกแผน")} / ${WINDOW_DAYS} ${tr("วัน")}`} value={fmtBaht(dtBaht)} unit={tr("บาท")} sub={`${fmtNum(dtHours)} ${tr("ชม.")} × ${fmtNum(rate)} ${tr("บาท")}`} />
          <Fact label={`${tr("ถ้าลดได้")} ${cut}%`} value={fmtBaht(cutBaht)} unit={tr("บาท/เดือน")} sub={`≈ ${fmtBaht(cutBaht * 12)} ${tr("บาท/ปี")}`} />
          {/* โหมดสาธิต: สมมติต้นทุน/ชิ้น เพื่อให้เห็นว่าช่องนี้จะตอบอะไรเมื่อกรอกต้นทุนแล้ว */}
          {noNgCost && demoOn ? (
            <div style={{ background: 'var(--blue-dim)', border: '1px dashed var(--blue)', borderRadius: 'var(--r-md)', padding: '10px 12px' }}>
              <div style={{ fontSize: 12, color: 'var(--blue)', fontWeight: 700 }}>{tr('ของเสียคิดเป็นเงิน (จำลอง)')}</div>
              <div style={{ fontSize: 23, fontWeight: 800, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
                {fmtBaht(loss.ngQty * (60 + rnd(`${day}|ngcost`) * 120))}<span style={{ fontSize: 13, fontWeight: 700 }}> {tr('บาท')}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                {tr("สมมติต้นทุน")} ~{Math.round(60 + rnd(`${day}|ngcost`) * 120)} {tr('บาท/ชิ้น ×')} {fmtNum(loss.ngQty)} {tr("ชิ้น")}
              </div>
            </div>
          ) : (
            <Fact label={tr('ของเสียคิดเป็นเงิน')} value={noNgCost ? 'ยังคิดไม่ได้' : '—'} unit={noNgCost ? '' : 'บาท'}
              sub={noNgCost ? `${tr("พาร์ท")} ${fmtNum(c.partsAll)} ${tr("รายการยังไม่มีต้นทุน/ชิ้น")}` : ''} />
          )}
        </div>
        {noNgCost && !demoOn && (
          <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 10 }}>
            ⚠ {tr("ของเสีย")} {fmtNum(loss.ngQty)} {tr('ชิ้นแปลงเป็นบาทไม่ได้ เพราะยังไม่มีต้นทุนต่อชิ้นใน Material Master ·')}{' '}
            <button onClick={() => navigate('/products')} style={{
              background: 'none', border: 'none', padding: 0, cursor: 'pointer',
              color: 'var(--accent)', fontSize: 12, fontWeight: 700, textDecoration: 'underline',
            }}>{tr('ไปกรอกต้นทุน →')}</button>
          </div>
        )}
      </div>

      {/* 4) ทำไมวันนี้ยังไม่ได้เงินก้อนนี้ — ผูกกลับไปที่ช่องว่างที่วัดได้ */}
      <div style={{ ...cardSt, borderLeft: '4px solid var(--red)' }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 3 }}>{tr('④ ทำไมวันนี้ยังไม่ได้เงินก้อนนี้')}</div>
        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 10 }}>
          {tr("ระบบ")}<b style={{ color: 'var(--text)' }}>{tr('วัดความสูญเสียได้แล้ว')}</b> {tr("แต่ขั้นตอนที่จะแปลงเป็นการแก้จริงยังขาด")}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {[
            { icon: '🔧', t: `${tr("เครื่องหยุดนอกแผน")} ${fmtNum(loss.unplannedMin / 60)} ${tr("ชม. แต่มีใบซ่อมทั้งระบบ")} ${fmtNum(c.mo)} ${tr("ใบ")}`, d: 'ไม่มีใบซ่อม = ไม่มีใครถูกมอบหมายให้แก้ต้นเหตุ', to: '/mtn-repair' },
            { icon: '💡', t: `${tr("โปรเจคปรับปรุง")} (Kaizen) ${fmtNum(c.improvements)} ${tr("โปรเจค")}`, d: 'ไม่มีโปรเจค = ไม่มีการวัดผลก่อน-หลัง จึงพิสูจน์เงินที่ประหยัดไม่ได้', to: '/improvements' },
            { icon: '💰', t: `Activity Rate ${fmtNum(rates?.length || 0)} cost center`, d: 'ไม่มี rate = ทุกตัวเลขบาทในระบบเป็นสมมติฐาน', to: '/org-setup' },
            { icon: '🚫', t: `${tr("บันทึกของเสีย")} ${fmtNum(c.sessWithNg)} ${tr("จาก")} ${fmtNum(loss.sessWin)} ${tr("กะ")}`, d: 'ของเสียที่ไม่ถูกบันทึก = ต้นทุนที่มองไม่เห็น', to: '/daily-report' },
          ].map((x, i) => (
            <button key={i} onClick={() => navigate(x.to)} style={{
              display: 'flex', gap: 9, alignItems: 'flex-start', textAlign: 'left', cursor: 'pointer', width: '100%',
              background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '8px 11px', color: 'var(--text)',
            }}>
              <span style={{ fontSize: 15 }}><Icon glyph={x.icon} size="1em" /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{x.t}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)' }}>{tr(x.d)}</span>
              </span>
              <span style={{ fontSize: 12, color: 'var(--accent)', whiteSpace: 'nowrap' }}>→</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
