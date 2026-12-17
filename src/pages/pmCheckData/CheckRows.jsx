/* 📦 CheckRows ของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { getSpcStatus, STATUS_COLOR } from '../../lib/spc';
import { categoryColor } from '../../lib/pmTaxonomy';
import { PointThumb } from '../../components/inspect/PointZoom';
import { tr } from '../../utils/i18n';
import useIsMobile from '../../utils/useIsMobile';
import { askConfirm } from '../../utils/askConfirm';
import { S, SafetyDeviceChip, fmt, getPublicUrl, measureStatus, measureStdText } from './shared';
import Icon from '../../components/Icon';
import { cpReadingsAvg, readingSlotsOf, isXyCp } from '../../utils/cpReadings';   // 📏 ①②③ หรือ X,Y (15/12)

function CpImage({ cp }) {
  return <PointThumb url={cp.image_path ? getPublicUrl(cp.image_path) : null} label={null} color={categoryColor(cp.category)}
    name={cp.name} description={cp.description} />
}

// ─── Variable Row ───────────────────────────────────────────────────────────
export function VariableRow({ cp, idx, r, onChange, methodIndex, calcText, onSpc = null }) {
  const avg = cpReadingsAvg(cp, r)
  const status = getSpcStatus(avg, cp)
  const c = status ? STATUS_COLOR[status] : null
  const method = methodIndex?.[cp.checking_method]
  return (
    <div style={S.cpRow(status)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {/* 🔢 เลขข้อต้องขึ้นเสมอ (2026-11-10) — เดิมผูกกับ `x_pos` ⇒ เครื่องที่ยังไม่ปักหมุด
            ทุกแถวไม่มีเลขเลย ทั้งที่ชิป "ยังไม่ตรวจ" ด้านบน · สูตรคำนวณ ("ข้อ N") · ปุ่มข้อก่อน/ถัดไป
            อ้างเลขนี้ทั้งหมด ⇒ จับคู่ไม่ได้ว่าแถวไหนคือข้อไหน (user: "เห็นปนกันไปหมด")
            หมุดบนรูปเป็นคนละเรื่อง — ไม่ปักก็ยังเป็นข้อที่ N ของใบอยู่ดี */}
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: categoryColor(cp.category), color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</span>
        {method && <span title={tr(method.label)} style={{ fontSize: 13, flexShrink: 0 }}><Icon glyph={method.icon} size="1em" /></span>}
        <p style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{cp.name}{cp.axis && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 'var(--r-xs)', padding: '0 4px' }}>{cp.axis}</span>}<SafetyDeviceChip cp={cp} /></p>
        <CpImage cp={cp} />
        {onSpc && cp.spc_enabled !== false && <button type="button" onClick={onSpc} title={tr('ดูกราฟ SPC ของข้อนี้')} aria-label={tr('ดูกราฟ SPC ของข้อนี้')} style={{ fontSize: 13, padding: '1px 6px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'transparent', cursor: 'pointer', flexShrink: 0 }}><Icon glyph="📈" size="1em" /></button>}
        {c && <span style={{ fontSize: 11, fontWeight: 700, color: c.text }}>{status === 'pass' ? '●' : status === 'warning' ? '⚠' : '✕'}</span>}
      </div>
      {calcText && (
        <div style={{ fontSize: 11.5, color: 'var(--blue)', fontWeight: 700 }}>{tr("ค่า")} = {calcText} {tr('· ระบบคิดให้จากค่าที่วัด ไม่ต้องกรอก')}</div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {readingSlotsOf(cp).map(({ k, label }) => (
          <div key={k}>
            <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 2 }}>{label}</div>
            {/* จุดคำนวณ = อ่านอย่างเดียว (ค่ามาจากจุด A − B) */}
            <input type="number" value={r[k]} readOnly={!!calcText} tabIndex={calcText ? -1 : undefined}
              onChange={e => { if (!calcText) onChange({ ...r, [k]: e.target.value }) }} placeholder={calcText ? '…' : '—'}
              style={calcText ? { ...S.input, borderStyle: 'dashed', color: 'var(--text2)' } : S.input} />
          </div>
        ))}
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 2 }}>{isXyCp(cp) ? tr('เฉลี่ย X,Y') : 'Avg'}</div>
          <div style={{ ...S.input, padding: '6px 0', borderRadius: 'var(--r-md)', border: `1px solid ${c?.border ?? 'var(--border)'}`, color: c?.text ?? 'var(--muted)', fontWeight: 700 }}>{avg != null ? fmt(avg) : '—'}</div>
        </div>
        {cp.unit && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{cp.unit}</span>}
        <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>
          {cp.nominal != null && <>N:{fmt(cp.nominal)} </>}
          {cp.lsl != null && <span style={{ color: 'var(--red)' }}>L:{fmt(cp.lsl)} </span>}
          {cp.usl != null && <span style={{ color: 'var(--red)' }}>U:{fmt(cp.usl)}</span>}
        </span>
      </div>
    </div>
  )
}

// ─── Attribute / Note Row ────────────────────────────────────────────────────
export function AttrRow({ cp, idx, value, note, onChangeAttr, onChangeNote, methodIndex,
  /* 🚩 19/11 — NG ต้องมีเหตุผล · `carry` = ของเก่าที่ยกมาได้ (null = ไม่มี) */
  reason = '', onChangeReason, carry = null, accepted = false, onAccept, okWarn = null }) {
  const method = methodIndex?.[cp.checking_method]
  // 📱 มือถือ: แตะปุ่มเดิมซ้ำ (ถุงมือแตะเบิ้ล) = ล้างคำตอบเงียบๆ ⇒ ถามก่อน · จอคอมเหมือนเดิม (2026-10-20)
  const isMobile = useIsMobile()
  const pickAttr = async (v) => {
    if (v === value) { if (isMobile && !await askConfirm(`${tr("ล้างคำตอบ")} ${v.toUpperCase()} ${tr("ของข้อนี้")}?`)) return; onChangeAttr(''); return }
    onChangeAttr(v)
  }
  return (
    <div style={S.cpRow(null)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {/* 🔢 เลขข้อต้องขึ้นเสมอ (2026-11-10) — เดิมผูกกับ `x_pos` ⇒ เครื่องที่ยังไม่ปักหมุด
            ทุกแถวไม่มีเลขเลย ทั้งที่ชิป "ยังไม่ตรวจ" ด้านบน · สูตรคำนวณ ("ข้อ N") · ปุ่มข้อก่อน/ถัดไป
            อ้างเลขนี้ทั้งหมด ⇒ จับคู่ไม่ได้ว่าแถวไหนคือข้อไหน (user: "เห็นปนกันไปหมด")
            หมุดบนรูปเป็นคนละเรื่อง — ไม่ปักก็ยังเป็นข้อที่ N ของใบอยู่ดี */}
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: categoryColor(cp.category), color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</span>
        {method && <span title={tr(method.label)} style={{ fontSize: 13, flexShrink: 0 }}><Icon glyph={method.icon} size="1em" /></span>}
        <p style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{cp.name}<SafetyDeviceChip cp={cp} /></p>
        <CpImage cp={cp} />
        <div style={{ display: 'flex', gap: 4 }}>
          {['ok', 'ng'].map(v => (
            <button key={v} onClick={async () => await pickAttr(v)} style={{
              padding: '3px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
              // 📱 มือถือ: ปุ่ม OK/NG = คำตอบหลักของใบตรวจ → ใหญ่พอใส่ถุงมือกด (เดิมสูง ~22px · 22/10) · จอคอมเท่าเดิม
              ...(isMobile ? { minHeight: 44, minWidth: 58, fontSize: 14, borderRadius: 'var(--r-md)' } : null),
              border: `1px solid ${value === v ? (v === 'ok' ? 'var(--accent)' : '#e05c4a') : 'var(--border)'}`,
              background: value === v ? (v === 'ok' ? 'var(--accent)' : '#e05c4a') : 'var(--bg3)',
              color: value === v ? '#fff' : 'var(--muted)',
            }}>{v.toUpperCase()}</button>
          ))}
        </div>
      </div>
      {cp.description && (
        <p style={{ fontSize: 11.5, color: 'var(--text2)', whiteSpace: 'pre-line', margin: '0 0 0 24px', lineHeight: 1.5 }}>
          {cp.description}
        </p>
      )}
      {cp.type === 'note' && <input value={note} onChange={e => onChangeNote(e.target.value)} placeholder={tr('หมายเหตุ (ถ้ามี)...')} />}
      {/* 🚩 ติ๊ก NG ต้องมีเหตุผล (19/11 · คำสั่ง user "เกิดการกดผิดและพนักงานไม่รู้ตัว")
          วัดจริง 90 วัน: NG 43 จุด มีเหตุผลแค่ 8 ⇒ 81% ไม่มีเหตุผลเลย
          🔴 ของที่ยกมา **ต้องกดยืนยัน** ห้ามเติมเงียบ — เติมเงียบ = คนกดผิดได้เหตุผลติดมาเอง
             ดูเหมือนตั้งใจ ซึ่งแย่กว่าไม่มีเหตุผล (ตัดสินที่ `utils/ngReason.js`) */}
      {value === 'ng' && (
        <div style={{ margin: '4px 0 0 24px' }}>
          {carry && !accepted && !reason.trim() && (
            <div style={{ fontSize: 11.5, color: 'var(--amber)', marginBottom: 3, lineHeight: 1.6 }}>
              <Icon glyph="↩️" size="1em" /> {tr(carry.why)}
              <button type="button" onClick={onAccept}
                style={{ marginLeft: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer',
                         borderRadius: 'var(--r-xs)', border: '1px solid var(--amber)', background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                {tr('ใช้เหตุผลเดิม')}: {carry.text}
              </button>
            </div>
          )}
          <input value={reason} onChange={e => onChangeReason(e.target.value)}
            placeholder={tr('เหตุผลที่ NG (บังคับ) — เจออะไร/ผิดปกติยังไง')}
            style={{ width: '100%', borderColor: (reason.trim() || accepted) ? undefined : 'var(--amber)' }} />
        </div>
      )}
      {/* 🔴 ติ๊ก OK ทั้งที่ใบซ่อมยังไม่เสร็จ = **เตือน ไม่บล็อก** (ช่างอาจเพิ่งแก้เสร็จแต่ยังไม่ปิดใบ) */}
      {value === 'ok' && okWarn && (
        <div data-warn="1" style={{ margin: '4px 0 0 24px', fontSize: 11.5, color: 'var(--amber)', lineHeight: 1.6 }}>⚠ {tr(okWarn)}</div>
      )}
    </div>
  )
}

// ─── Measure Row (ค่าวัดเครื่องจักร — อ่านค่าเดียว auto OK/NG) ─────────────────
export function MeasureRow({ cp, idx, r, onChange, methodIndex, onSpc = null }) {
  const status = measureStatus(r.mval, cp) // 'pass'|'fail'|null
  const c = status ? STATUS_COLOR[status] : null
  const method = methodIndex?.[cp.checking_method]
  return (
    <div style={S.cpRow(status)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {/* 🔢 เลขข้อต้องขึ้นเสมอ (2026-11-10) — เดิมผูกกับ `x_pos` ⇒ เครื่องที่ยังไม่ปักหมุด
            ทุกแถวไม่มีเลขเลย ทั้งที่ชิป "ยังไม่ตรวจ" ด้านบน · สูตรคำนวณ ("ข้อ N") · ปุ่มข้อก่อน/ถัดไป
            อ้างเลขนี้ทั้งหมด ⇒ จับคู่ไม่ได้ว่าแถวไหนคือข้อไหน (user: "เห็นปนกันไปหมด")
            หมุดบนรูปเป็นคนละเรื่อง — ไม่ปักก็ยังเป็นข้อที่ N ของใบอยู่ดี */}
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: categoryColor(cp.category), color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</span>
        {method && <span title={tr(method.label)} style={{ fontSize: 13, flexShrink: 0 }}><Icon glyph={method.icon} size="1em" /></span>}
        <p style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{cp.name}<SafetyDeviceChip cp={cp} /></p>
        <CpImage cp={cp} />
        {onSpc && cp.spc_enabled !== false && <button type="button" onClick={onSpc} title={tr('ดูกราฟ SPC ของข้อนี้')} aria-label={tr('ดูกราฟ SPC ของข้อนี้')} style={{ fontSize: 13, padding: '1px 6px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'transparent', cursor: 'pointer', flexShrink: 0 }}><Icon glyph="📈" size="1em" /></button>}
        {c && <span style={{ fontSize: 11, fontWeight: 700, color: c.text }}>{status === 'pass' ? '● OK' : '✕ NG'}</span>}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input type="number" value={r.mval ?? ''} onChange={e => onChange({ ...r, mval: e.target.value })} placeholder={tr('อ่านค่า')}
          style={{ width: 110, textAlign: 'center', fontFamily: 'monospace', border: `1px solid ${c?.border ?? 'var(--border)'}` }} />
        {cp.unit && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{cp.unit}</span>}
        <span style={{ fontSize: 11.5, color: 'var(--muted)', marginLeft: 'auto' }}>{tr('เกณฑ์:')} <b style={{ color: 'var(--text2)' }}>{measureStdText(cp)}</b></span>
      </div>
    </div>
  )
}
